/* Browser-local, append-only answer history. No server or repository writes. */
((scope) => {
  "use strict";

  const PREFIX = "architect-steel-history:v1:event:";
  const FORMAT = "architect-steel-answer-history";
  const MAX_EVENTS = 100000;
  const MAX_IMPORT_BYTES = 20 * 1024 * 1024;
  const UNKNOWN_CHOICE = "unknown";
  const AGAIN = 1, HARD = 2, GOOD = 3, EASY = 4;
  const ratings = [AGAIN, HARD, GOOD, EASY];
  const DAY_MS = 86_400_000;
  const validToken = (value) =>
    typeof value === "string" && /^[a-zA-Z0-9._:-]{1,200}$/.test(value);
  const localDay = (date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const grade = (choice, correctChoice) => choice === UNKNOWN_CHOICE ? null : choice === correctChoice;
  const daysAfter = (day, days) =>
    new Date(Date.parse(`${day}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);
  // Clock precision is one millisecond: a rapid assisted retry must not sort ahead
  // of the independent first answer simply because its random UUID is smaller.
  const order = (a, b) => a.at.localeCompare(b.at) ||
    (a.type === "view" ? 0 : 1) - (b.type === "view" ? 0 : 1) ||
    Number(Boolean(b.independent)) - Number(Boolean(a.independent)) || a.id.localeCompare(b.id);
  const canonical = (event) => JSON.stringify(Object.fromEntries(
    Object.entries(event).sort(([a], [b]) => a.localeCompare(b)),
  ));

  function validateEvent(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("回答履歴の形式が不正です。");
    }
    const baseKeys = ["version", "type", "id", "itemId", "revision", "at", "day", "offsetMinutes", "sessionId"];
    const answerKeys = ["attemptId", "choice", "correctChoice", "correct", "independent"];
    const keys = value.type === "answer" ? [...baseKeys, ...answerKeys] :
      value.type === "rating" ? [...baseKeys, "answerId", "rating", "sequence"] : baseKeys;
    const date = new Date(value.at);
    const offsetValid = Number.isInteger(value.offsetMinutes) && Math.abs(value.offsetMinutes) <= 840;
    const recordedDay = offsetValid && Number.isFinite(date.getTime())
      ? new Date(date.getTime() - value.offsetMinutes * 60000).toISOString().slice(0, 10)
      : null;
    if (value.version !== 1 || !["view", "answer", "rating"].includes(value.type) ||
        ![value.id, value.itemId, value.revision, value.sessionId].every(validToken) ||
        typeof value.at !== "string" || !Number.isFinite(date.getTime()) || date.toISOString() !== value.at ||
        !offsetValid || value.day !== recordedDay ||
        Object.keys(value).length !== keys.length || keys.some((key) => !Object.hasOwn(value, key))) {
      throw new Error("回答履歴の識別子・日時・形式が不正です。");
    }
    if (value.type === "answer" &&
        (!validToken(value.attemptId) || !["A", "B", UNKNOWN_CHOICE].includes(value.choice) ||
         !["A", "B"].includes(value.correctChoice) || typeof value.independent !== "boolean" ||
         value.correct !== grade(value.choice, value.correctChoice))) {
      throw new Error("回答履歴の採点データが不正です。");
    }
    if (value.type === "rating" &&
        (!validToken(value.answerId) || value.answerId === value.id || !ratings.includes(value.rating) ||
         !Number.isSafeInteger(value.sequence) || value.sequence < 1 || value.sequence > MAX_EVENTS)) {
      throw new Error("回答の手応えの記録が不正です。");
    }
    return { ...value };
  }

  function mergeEvents(...collections) {
    const indexed = new Map();
    const attempts = new Map();
    for (const values of collections) {
      if (!Array.isArray(values) || values.length > MAX_EVENTS) throw new Error("回答履歴の件数が上限を超えています。");
      for (const value of values) {
        const event = validateEvent(value);
        const old = indexed.get(event.id);
        if (old && canonical(old) !== canonical(event)) throw new Error("同じ履歴IDの内容が異なります。既存の履歴は変更しません。");
        if (event.type === "answer") {
          const priorAttempt = attempts.get(event.attemptId);
          if (priorAttempt && canonical(priorAttempt) !== canonical(event)) throw new Error("同じ回答試行に複数の記録があります。既存の履歴は変更しません。");
          attempts.set(event.attemptId, event);
        }
        indexed.set(event.id, event);
      }
    }
    if (indexed.size > MAX_EVENTS) throw new Error("回答履歴の件数が上限を超えています。");
    return [...indexed.values()].sort(order);
  }

  function parseBackup(json) {
    if (typeof json !== "string" || json.length > MAX_IMPORT_BYTES) throw new Error("履歴ファイルは20 MB以下にしてください。");
    let backup;
    try { backup = JSON.parse(json); } catch { throw new Error("履歴ファイルをJSONとして読み取れません。"); }
    if (!backup || backup.format !== FORMAT || backup.version !== 1 || !Array.isArray(backup.events)) {
      throw new Error("このサイトの回答履歴バックアップではありません。");
    }
    return mergeEvents(backup.events);
  }

  // FSRS-6, default parameters and 90% retention. Both clients run this
  // day-based subset (no short-term steps or random fuzz).
  // See docs/adr/0002-review-history-and-fsrs.md for the equations and reference version.
  const weights = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001,
    1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542];
  const round = (n) => Math.round(n * 1e8) / 1e8;
  const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
  const factor = round(0.9 ** (-1 / weights[20]) - 1);
  const initialDifficulty = (rating) => round(weights[4] - Math.exp((rating - 1) * weights[5]) + 1);
  function recall(memory, day) {
    const elapsed = Math.max(0, (Date.parse(day) - Date.parse(memory.day)) / DAY_MS);
    return round((1 + factor * elapsed / memory.stability) ** -weights[20]);
  }

  function updateMemory(previous, day, rating) {
    const w = weights;
    if (!previous) return { day, stability: w[rating - 1], difficulty: clamp(initialDifficulty(rating), 1, 10) };
    const { stability: s, difficulty: d } = previous;
    const forgotten = 1 - recall(previous, day);
    const adjusted = d + round(w[6] * (3 - rating) * (10 - d) / 9);
    const difficulty = clamp(round(w[7] * initialDifficulty(4) + (1 - w[7]) * adjusted), 1, 10);
    const bonus = rating === HARD ? w[15] : rating === EASY ? w[16] : 1;
    const stability = rating !== AGAIN
      ? s * (1 + Math.exp(w[8]) * (11 - d) * s ** -w[9] * (Math.exp(w[10] * forgotten) - 1) * bonus)
      : Math.min(s, w[11] * d ** -w[12] * ((s + 1) ** w[13] - 1) * Math.exp(w[14] * forgotten));
    return { day, difficulty, stability: round(clamp(stability, 0.001, 36500)) };
  }

  const interval = (memory) => Math.max(1, Math.round(memory.stability));
  // Use the same rounded stability as the card. Elapsed time affects recall and
  // review priority, but never changes the level between independent answers.
  const masteryNames = Object.freeze(["未判定", "学習開始", "定着し始め", "定着中", "定着", "長期定着"]);
  function masteryLevel(memory) {
    if (!memory) return 0;
    const days = interval(memory);
    return days >= 90 ? 5 : days >= 30 ? 4 : days >= 7 ? 3 : days >= 2 ? 2 : 1;
  }

  function masteryStats(counts) {
    const total = counts.reduce((sum, n) => sum + n, 0);
    const measured = total - counts[0];
    const sum = counts.reduce((score, n, level) => score + n * level, 0);
    return { total, measured, average: measured ? Math.round(sum * 10 / measured) / 10 : null };
  }

  function ratingIntervals({ previousMemory, latestIndependent }) {
    if (!latestIndependent?.correct) return [];
    return ratings.map(rating => interval(updateMemory(previousMemory, latestIndependent.day, rating)));
  }

  // Group an already validated journal once for all cards in a list.
  // Never rewrite journal entries or backup files. Only exact, reviewed
  // source revisions can participate in a current question's statistics.
  const transitions = JSON.parse(scope.document?.getElementById?.("steel-history")?.textContent || "{}");
  function projectEvents(events, equivalents = transitions.equivalents) {
    if (!equivalents) return events;
    return events.map(event => {
      const route = equivalents[event.itemId];
      if (route?.fromRevision !== event.revision) return event;
      return { ...event, itemId: route.itemId, revision: route.revision };
    });
  }

  function groupByItem(events) {
    const byItem = new Map();
    for (const event of events) {
      if (!byItem.has(event.itemId)) byItem.set(event.itemId, []);
      byItem.get(event.itemId).push(event);
    }
    return byItem;
  }

  function summarize(events, itemId, revision, day = localDay(new Date())) {
    const related = events.filter((event) => event.itemId === itemId);
    const current = related.filter((event) => event.revision === revision).sort(order);
    const answers = current.filter((event) => event.type === "answer");
    const oldAnswers = related.filter((event) => event.type === "answer" && event.revision !== revision).sort(order);
    const exposedDays = new Set();
    const independentAnswers = [];
    const edits = new Map();
    for (const event of current) {
      // Edits can arrive before their answers. They never expose a question.
      // For concurrent edits of the same sequence, fall back to event order.
      if (event.type === "rating") {
        const key = event.day + "/" + event.answerId;
        if (event.sequence >= (edits.get(key)?.sequence ?? 0)) edits.set(key, event);
        continue;
      }
      if (event.type === "answer" && event.independent && !exposedDays.has(event.day)) independentAnswers.push(event);
      exposedDays.add(event.day);
    }
    const ratingByAnswer = new Map();
    let memory = null;
    let previousMemory = null;
    let wrongStreak = 0;
    let recoveryDays = 0;
    let wrong = 0;
    let unknown = 0;
    let guesses = 0;
    for (const answer of independentAnswers) {
      const edit = answer.correct && edits.get(answer.day + "/" + answer.id);
      if (edit) ratingByAnswer.set(answer.id, edit);
      const rating = answer.correct ? edit?.rating ?? GOOD : AGAIN;
      previousMemory = memory;
      memory = updateMemory(previousMemory, answer.day, rating);
      wrongStreak = answer.correct === false ? wrongStreak + 1 : 0;
      if (answer.correct === false) wrong++;
      if (answer.correct === null) unknown++;
      if (answer.correct && rating === AGAIN) guesses++;
      recoveryDays = rating === AGAIN ? 0 : recoveryDays + 1;
    }
    const failures = wrong + unknown;
    // A lucky guess needs review without adding a wrong answer to the
    // score or an extra day of errors to the 苦手 threshold.
    const review = failures + guesses > 0 && recoveryDays < 2;
    const priority = review && failures >= 2;
    const improving = priority && recoveryDays === 1;
    const recovered = failures >= 2 && !review;
    const awaitingFirst = !memory && answers.length > 0;
    // Stability is the interval in days at the target retention of 90%.
    const nextReviewDay = memory ? daysAfter(memory.day, interval(memory))
      : awaitingFirst ? daysAfter(answers[0].day, 1) : null;
    const statusLabel = improving ? "改善中" : priority ? "苦手" : review ? "要復習" :
      recovered ? "克服" : awaitingFirst ? "独力で未挑戦" : memory ? "回答済み" : "未回答";
    const latest = answers.at(-1) ?? null;
    const latestIndependent = independentAnswers.at(-1) ?? null;
    const rateableAnswer = latest?.correct && latest === latestIndependent && latest.day === day ? latest : null;
    return {
      answers, oldAnswers, independentAnswers, ratingByAnswer, previousMemory, guesses,
      latest, latestIndependent, rateableAnswer,
      level: masteryLevel(memory), previousLevel: masteryLevel(previousMemory),
      nextReviewDay, memory, retrievability: memory ? recall(memory, day) : null,
      unanswered: answers.length === 0,
      hasHistory: answers.length + oldAnswers.length > 0,
      review, priority, improving, recovered, awaitingFirst, statusLabel,
      wrongStreak, wrong, unknown, correct: independentAnswers.length - failures,
      recoveryDays: review ? recoveryDays : 0,
    };
  }

  function matchesFilter(summary, filter) {
    if (filter === "unanswered") return summary.unanswered;
    if (filter === "review") return summary.review;
    if (filter === "priority") return summary.priority;
    if (filter === "improving") return summary.improving;
    if (filter === "recovered") return summary.recovered;
    if (filter === "history") return summary.hasHistory;
    return filter === "all";
  }

  function createStore({ storage, now = () => new Date(), uuid, sessionId, offset = (date) => date.getTimezoneOffset() }) {
    const makeId = uuid;
    if (typeof makeId !== "function" || !validToken(sessionId)) throw new Error("回答履歴を初期化できません。");
    function read() {
      const values = [];
      try {
        for (let i = 0; i < storage.length; i += 1) {
          const key = storage.key(i);
          if (!key?.startsWith(PREFIX)) continue;
          const raw = storage.getItem(key);
          if (raw === null) continue;
          const event = validateEvent(JSON.parse(raw));
          if (key !== PREFIX + event.id) throw new Error("履歴IDが一致しません。");
          values.push(event);
        }
        return mergeEvents(values);
      } catch (error) {
        throw new Error(`保存済みの回答履歴を読み取れません。データは消去していません。${error.message}`);
      }
    }
    function save(event) {
      validateEvent(event);
      const events = read(); // Every write sees other tabs' latest entries.
      const existing = events.find((candidate) => candidate.id === event.id);
      mergeEvents(events, [event]); // Detect ID conflicts before any mutation.
      if (existing) return existing;
      try { storage.setItem(PREFIX + event.id, JSON.stringify(event)); }
      catch { throw new Error("回答履歴を保存できません。ブラウザの保存制限・空き容量を確認してください。今回の記録は未保存です。"); }
      return event;
    }
    function base(type, itemId, revision) {
      const date = now();
      const offsetMinutes = offset(date);
      return { version: 1, type, id: makeId(), itemId, revision, at: date.toISOString(),
        day: new Date(date.getTime() - offsetMinutes * 60_000).toISOString().slice(0, 10), offsetMinutes, sessionId };
    }
    const exposure = (event) => entry => entry.type !== "rating" && entry.itemId === event.itemId &&
      entry.revision === event.revision && entry.day === event.day;
    function view(itemId, revision) {
      const event = base("view", itemId, revision);
      const existing = projectEvents(read()).find(exposure(event));
      return existing ?? save(event);
    }
    function answer({ itemId, revision, attemptId, choice, correctChoice }) {
      const event = base("answer", itemId, revision);
      const events = read();
      const existing = events.find((entry) => entry.type === "answer" && entry.attemptId === attemptId);
      if (existing) {
        if (existing.itemId !== itemId || existing.revision !== revision) throw new Error("回答試行IDが競合しています。");
        return existing;
      }
      const independent = !projectEvents(events).some(exposure(event));
      return save({ ...event, attemptId, choice, correctChoice, correct: grade(choice, correctChoice), independent });
    }
    function rate({ itemId, revision, answerId, rating }) {
      const event = base("rating", itemId, revision);
      const summary = summarize(projectEvents(read()), itemId, revision, event.day);
      if (!summary.rateableAnswer || summary.rateableAnswer.id !== answerId) {
        throw new Error("手応えは自力で正解した当日、解き直す前まで変更できます。");
      }
      const prior = summary.ratingByAnswer.get(answerId);
      if ((prior?.rating ?? GOOD) === rating) return;
      return save({ ...event, answerId, rating, sequence: (prior?.sequence ?? 0) + 1 });
    }
    function importBackup(json) {
      const incoming = parseBackup(json);
      const existing = read();
      mergeEvents(existing, incoming); // All validation happens before first write.
      const existingIds = new Set(existing.map((event) => event.id));
      let added = 0;
      for (const event of incoming) {
        if (!existingIds.has(event.id)) {
          try {
            // Per-event keys make this append safe across tabs without a quadratic full-store scan.
            const concurrent = storage.getItem(PREFIX + event.id);
            if (concurrent !== null) {
              if (canonical(validateEvent(JSON.parse(concurrent))) !== canonical(event)) throw new Error("同じ履歴IDの内容が異なります。");
            } else {
              storage.setItem(PREFIX + event.id, JSON.stringify(event));
              added += 1;
            }
          }
          catch (error) { throw new Error(`${added}件を追加した時点で復元を中断しました。既存の履歴は保持されています。${error.message}`); }
        }
      }
      return added;
    }
    return {
      read, view, answer, rate, importBackup,
      exportBackup: () => JSON.stringify({ format: FORMAT, version: 1, exportedAt: now().toISOString(), events: read() }, null, 2),
    };
  }

  scope.ArchitectAnswerHistory = Object.freeze({ PREFIX, MAX_IMPORT_BYTES, UNKNOWN_CHOICE, GOOD, createStore, validateEvent,
    masteryNames, masteryLevel, masteryStats, groupByItem, projectEvents,
    parseBackup, mergeEvents, summarize, ratingIntervals, matchesFilter, localDay, compareEvents: order });
})(globalThis);
