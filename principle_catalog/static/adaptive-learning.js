// @ts-check

/** @typedef {ReturnType<typeof import("../../worker/src/catalog.ts").publishedCatalog>} Catalog */
/** @typedef {ReturnType<typeof import("../../worker/src/learning-data.ts").materializeState>} State */
/** @typedef {State["attempts"][number]} Attempt */
/** @typedef {Catalog["questions"][number]} Question */
/** @typedef {Catalog["topics"][number]} Topic */
/** @typedef {{topicId: string, questionId: string, revision: number, dueAt: string, due: boolean, streak: number, misconception: boolean, reason: "incorrect" | "uncertain" | "scheduled", priority: number}} Review */
/** @typedef {{kind: "review" | "lesson" | "practice", topicId: string, id: string, revision: number, minutes: number, priority: number}} PlanItem */

export const ALGORITHM_VERSION = 1;
export const DAY = 86_400_000;
const MINUTE = 60_000;
const JST_OFFSET = 9 * 60 * MINUTE;
const REVIEW_DAYS = [1, 3, 7, 14, 30];
const SCORE = { certain: 1, unsure: 0.6, guess: 0.3 };
const RECENCY = [0.6, 0.3, 0.1];

/** @param {string} a @param {string} b */
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

/** @param {number} ms */
export const jstDay = (ms) => new Date(ms + JST_OFFSET).toISOString().slice(0, 10);

/** @param {Attempt} a @param {Attempt} b */
const orderAttempts = (a, b) => compare(a.answeredAt, b.answeredAt) || compare(a.eventId, b.eventId);

/** @template T @param {T[]} items @param {{seed: number}} rng */
function shuffle(items, rng) {
  for (let i = items.length - 1; i > 0; i--) {
    rng.seed = (Math.imul(rng.seed, 1_664_525) + 1_013_904_223) >>> 0;
    const next = Math.floor((rng.seed / 2 ** 32) * (i + 1));
    [items[i], items[next]] = [items[next], items[i]];
  }
  return items;
}

/** @param {Question[]} questions */
export function diagnosticQuestions(questions) {
  const rng = { seed: 738_271 };
  /** @type {Map<string, Question[]>} */
  const topics = new Map();
  for (const question of [...questions].sort((a, b) => compare(a.questionId, b.questionId))) {
    const bucket = topics.get(question.topicId) ?? [];
    bucket.push(question);
    topics.set(question.topicId, bucket);
  }
  const buckets = shuffle([...topics.keys()].sort(compare), rng).map((id) => shuffle(topics.get(id) ?? [], rng));
  const result = [];
  for (let round = 0; result.length < Math.min(20, questions.length); round++) {
    for (const bucket of buckets) {
      if (bucket[round]) result.push(bucket[round]);
      if (result.length === 20) break;
    }
  }
  return result;
}

/** @param {number[]} durations */
function estimatedMinutes(durations) {
  if (!durations.length) return 2;
  durations.sort((a, b) => a - b);
  const middle = Math.floor(durations.length / 2);
  const median = (durations[middle] + durations[Math.floor((durations.length - 1) / 2)]) / 2;
  return Math.max(1, Math.ceil(median / MINUTE));
}

/** @param {Attempt[]} attempts */
function replayQuestion(attempts) {
  // Sheet events can be appended out of order. Normally state is already sorted.
  if (attempts.some((attempt, i) => i > 0 && orderAttempts(attempts[i - 1], attempt) > 0)) {
    attempts.sort(orderAttempts);
  }
  let streak = 0;
  let correct = 0;
  const durations = [];
  for (const attempt of attempts) {
    if (attempt.isCorrect) correct++;
    streak = attempt.isCorrect && attempt.confidence === "certain" ? streak + 1 : 0;
    if (attempt.elapsedMs !== null) durations.push(attempt.elapsedMs);
  }
  let weighted = 0;
  let totalWeight = 0;
  for (let i = 0; i < Math.min(attempts.length, 3); i++) {
    const attempt = attempts[attempts.length - 1 - i];
    totalWeight += RECENCY[i];
    if (attempt.isCorrect) weighted += RECENCY[i] * SCORE[attempt.confidence];
  }
  const last = attempts.at(-1);
  /** @type {Review["reason"]} */
  const reason = !last?.isCorrect ? "incorrect" : streak ? "scheduled" : "uncertain";
  const interval = reason === "incorrect" ? 10 * MINUTE : (REVIEW_DAYS[Math.min(streak, REVIEW_DAYS.length) - 1] ?? 1) * DAY;
  return {
    score: totalWeight ? weighted / totalWeight : null,
    dueTime: last ? Date.parse(last.answeredAt) + interval : null,
    mistake: last?.isCorrect === false && last.confidence === "certain",
    correct, streak, minutes: estimatedMinutes(durations), reason,
  };
}

/** @param {Topic} topic @param {number | null} mastery @param {number} coverageGap @param {boolean} misconception @param {number} dueUrgency */
function priority(topic, mastery, coverageGap, misconception, dueUrgency) {
  return 0.35 * dueUrgency + 0.25 * (mastery === null ? 0.5 : 1 - mastery / 100)
    + 0.20 * ((topic.examWeight - 1) / 4) + 0.10 * Number(misconception) + 0.10 * coverageGap;
}

/** @param {Catalog} catalog @param {Attempt[]} attempts @param {number} now */
export function deriveLearning(catalog, attempts, now) {
  const current = new Map(catalog.questions.map((question) => [question.questionId, question]));
  /** @type {Map<string, Attempt[]>} */
  const history = new Map();
  const firstDay = Math.floor((now + JST_OFFSET) / DAY) - 13;
  const days = Array.from({ length: 14 }, (_, i) => ({
    day: new Date((firstDay + i) * DAY).toISOString().slice(0, 10), attempts: 0, timedAttempts: 0, elapsedMs: 0,
  }));
  const cutoff = new Date(firstDay * DAY - JST_OFFSET).toISOString();
  for (const attempt of attempts) {
    if (attempt.answeredAt >= cutoff) {
      const daily = days[Math.floor((Date.parse(attempt.answeredAt) + JST_OFFSET) / DAY) - firstDay];
      if (daily) {
        daily.attempts++;
        if (attempt.elapsedMs !== null) {
          daily.timedAttempts++;
          daily.elapsedMs += attempt.elapsedMs;
        }
      }
    }
    if (current.get(attempt.questionId)?.revision !== attempt.questionRevision) continue;
    const previous = history.get(attempt.questionId);
    if (previous) previous.push(attempt);
    else history.set(attempt.questionId, [attempt]);
  }
  const questions = catalog.questions.map((question) => {
    const answers = history.get(question.questionId) ?? [];
    return { question, attempts: answers.length, ...replayQuestion(answers) };
  });
  const totals = new Map(catalog.topics.map((topic) => [topic.topicId,
    { topic, published: 0, answered: 0, scores: 0, attempts: 0, correct: 0, misconceptions: 0 }]));
  for (const row of questions) {
    const total = totals.get(row.question.topicId);
    if (!total) continue;
    total.published++;
    if (row.score !== null) {
      total.answered++;
      total.scores += row.score;
      total.attempts += row.attempts;
      total.correct += row.correct;
      total.misconceptions += Number(row.mistake);
    }
  }
  const mastery = [...totals.values()].sort((a, b) => compare(a.topic.topicId, b.topic.topicId)).map((total) => ({
    topicId: total.topic.topicId,
    mastery: total.answered ? total.scores / total.answered * 100 : null,
    coverage: total.published ? total.answered / total.published : null,
    answered: total.answered, published: total.published, attempts: total.attempts,
    accuracy: total.attempts ? total.correct / total.attempts : null, misconceptions: total.misconceptions,
  }));
  const stats = new Map(mastery.map((topic) => [topic.topicId, topic]));
  const priorities = new Map(catalog.topics.map((topic) => {
    const data = stats.get(topic.topicId);
    return [topic.topicId, priority(topic, data?.mastery ?? null, data?.coverage == null ? 0 : 1 - data.coverage,
      Boolean(data?.misconceptions), 0)];
  }));
  /** @type {Review[]} */
  const reviewQueue = [];
  for (const { question, dueTime, streak, mistake, reason } of questions) {
    if (dueTime === null) continue;
    const due = dueTime <= now;
    const urgency = due ? Math.min(1, 0.5 + (now - dueTime) / DAY / 14) : 0;
    reviewQueue.push({
      topicId: question.topicId, questionId: question.questionId, revision: question.revision,
      dueAt: new Date(dueTime).toISOString(), due, streak, misconception: mistake, reason,
      priority: (priorities.get(question.topicId) ?? 0) + 0.35 * urgency,
    });
  }
  reviewQueue.sort((a, b) => compare(a.dueAt, b.dueAt) || compare(a.topicId, b.topicId) || compare(a.questionId, b.questionId));
  return { algorithmVersion: ALGORITHM_VERSION, mastery, reviewQueue, activity: days, questions, priorities };
}

/** @param {Catalog} catalog @param {ReturnType<typeof deriveLearning>} progress @param {State["lessonEvents"]} lessonEvents @param {number} minutes */
export function dailyPlan(catalog, progress, lessonEvents, minutes) {
  const topics = new Map(catalog.topics.map((topic) => [topic.topicId, topic]));
  const stats = new Map(progress.mastery.map((row) => [row.topicId, row.mastery]));
  const due = new Map(progress.reviewQueue.filter((row) => row.due).map((row) => [row.questionId, row.priority]));
  const completed = new Set(lessonEvents.map((event) => `${event.lessonId}/${event.lessonRevision}`));
  /** @type {PlanItem[]} */
  const reviews = [];
  /** @type {PlanItem[]} */
  const practice = [];
  /** @type {PlanItem[]} */
  const lessons = [];
  for (const { question, attempts, minutes } of progress.questions) {
    const common = { topicId: question.topicId, id: question.questionId, revision: question.revision, minutes };
    const reviewPriority = due.get(question.questionId);
    if (reviewPriority !== undefined) reviews.push({ kind: "review", ...common, priority: reviewPriority });
    else if (!attempts) practice.push({ kind: "practice", ...common, priority: progress.priorities.get(question.topicId) ?? 0 });
  }
  for (const lesson of catalog.lessons) {
    if (!completed.has(`${lesson.lessonId}/${lesson.revision}`)) lessons.push({
      kind: "lesson", topicId: lesson.topicId, id: lesson.lessonId, revision: lesson.revision,
      minutes: lesson.estimatedMinutes, priority: progress.priorities.get(lesson.topicId) ?? 0,
    });
  }
  /** @param {PlanItem} a @param {PlanItem} b */
  const byPriority = (a, b) => b.priority - a.priority || compare(a.topicId, b.topicId) || compare(a.id, b.id);
  reviews.sort(byPriority);
  practice.sort(byPriority);
  lessons.sort(byPriority);

  /** @type {PlanItem[]} */
  const items = [];
  const picked = new Set();
  const lessonTopics = new Set();
  /** @type {Map<string, string[]>} */
  const requirements = new Map();
  const prerequisites = (/** @type {string} */ id) => {
    const cached = requirements.get(id);
    if (cached) return cached;
    /** @type {Set<string>} */
    const visited = new Set();
    /** @type {string[]} */
    const result = [];
    function visit(/** @type {string} */ candidate) {
      if (visited.has(candidate) || (stats.get(candidate) ?? 0) >= 60) return;
      visited.add(candidate);
      for (const prerequisite of topics.get(candidate)?.prerequisiteIds ?? []) visit(prerequisite);
      result.push(candidate);
    }
    for (const prerequisite of topics.get(id)?.prerequisiteIds ?? []) visit(prerequisite);
    requirements.set(id, result);
    return result;
  };
  let remaining = minutes;
  const key = (/** @type {PlanItem} */ item) => `${item.kind}/${item.id}`;
  function add(/** @type {PlanItem} */ item) {
    picked.add(key(item));
    if (item.kind === "lesson") lessonTopics.add(item.topicId);
    items.push(item);
    remaining -= item.minutes;
  }
  function available(/** @type {PlanItem} */ item, /** @type {number} */ budget) {
    return !picked.has(key(item)) && item.minutes <= Math.min(budget, remaining);
  }
  function fill(/** @type {PlanItem[]} */ list, /** @type {number} */ budget) {
    for (const item of list) {
      if (!available(item, budget)) continue;
      for (const prerequisite of prerequisites(item.topicId)) {
        if (lessonTopics.has(prerequisite)) continue;
        const lesson = lessons.find((row) => row.topicId === prerequisite && available(row, budget - item.minutes));
        if (lesson) { add(lesson); budget -= lesson.minutes; }
      }
      if (available(item, budget)) { add(item); budget -= item.minutes; }
      if (budget <= 0 || remaining <= 0) break;
    }
  }

  if (minutes === 5) {
    const initial = reviews.find((item) => item.minutes <= remaining) ?? practice.find((item) => item.minutes <= remaining);
    if (initial) add(initial);
  }
  fill(reviews, Math.floor(minutes * 0.5));
  fill(lessons, Math.floor(minutes * 0.3));
  fill(practice, Math.ceil(minutes * 0.2));
  fill(reviews, remaining);
  fill(lessons, remaining);
  fill(practice, remaining);

  if (!items.length) {
    const shortest = [...reviews, ...lessons, ...practice].sort((a, b) => a.minutes - b.minutes || byPriority(a, b))[0];
    if (shortest) add(shortest);
  }
  return {
    minutes, estimatedMinutes: minutes - remaining, overBudget: remaining < 0,
    items: items.map((item) => ({ ...item, prerequisiteTopicIds: prerequisites(item.topicId) })),
  };
}
