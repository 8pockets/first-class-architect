/* Small, resumable study sets. Answer history remains the source of truth. */
((scope) => {
  "use strict";

  const STORAGE_KEY = "architect-steel-study-session:v1";
  const CHAPTER_SESSION_PREFIX = "architect-structure-study-session:v1:";
  const CHAPTER_ID = /^[a-z][a-z0-9-]{0,39}$/;
  const MAX_ITEMS = 10;
  const MODES = ["mixed", "review"];
  const validToken = (value) => typeof value === "string" && /^[a-zA-Z0-9._:-]{1,200}$/.test(value);
  const validLabel = (value) => typeof value === "string" && value.length > 0 && value.length <= 200;
  const validTier = (value) => Number.isInteger(value) && value >= 1 && value <= 3;
  const ownKeys = (value, keys) => value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));

  function sessionKey(chapter = "steel") {
    if (typeof chapter !== "string" || !CHAPTER_ID.test(chapter)) {
      throw new Error("チャプターの識別子が不正です。");
    }
    return chapter === "steel" ? STORAGE_KEY : CHAPTER_SESSION_PREFIX + chapter;
  }

  function sessionChapter(key) {
    if (key === STORAGE_KEY) return "steel";
    if (!key.startsWith(CHAPTER_SESSION_PREFIX)) return undefined;
    const chapter = key.slice(CHAPTER_SESSION_PREFIX.length);
    return chapter !== "steel" && CHAPTER_ID.test(chapter) ? chapter : undefined;
  }

  function validateChapterSession(value, chapter) {
    const session = validateSession(value);
    const prefix = "structure." + chapter + ".";
    if (chapter !== "steel" && session.items.some(({ itemId }) => !itemId.startsWith(prefix))) {
      throw new Error("学習セットに別のチャプターの問題が含まれています。");
    }
    return session;
  }

  function historyApi() {
    if (!scope.ArchitectAnswerHistory) throw new Error("回答履歴の機能を読み込めないため、学習セットを作成できません。");
    return scope.ArchitectAnswerHistory;
  }

  function checkDay(day) {
    if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        !Number.isFinite(Date.parse(`${day}T00:00:00.000Z`)) ||
        new Date(`${day}T00:00:00.000Z`).toISOString().slice(0, 10) !== day) {
      throw new Error("学習日が不正です。");
    }
    return day;
  }

  function checkSettings(tier, mode) {
    if (!validTier(tier) || !MODES.includes(mode)) throw new Error("学習セットの範囲・種類が不正です。");
  }

  function catalogItems(items) {
    if (!Array.isArray(items)) throw new Error("学習問題の一覧が不正です。");
    const seen = new Set();
    return items.map((item, index) => {
      if (!item || !validToken(item.itemId) || !validToken(item.revision) || !validTier(item.tier) ||
          !validLabel(item.group) || !validLabel(item.section) ||
          (item.order !== undefined && (!Number.isSafeInteger(item.order) || item.order < 0)) || seen.has(item.itemId)) {
        throw new Error("学習問題の識別子・分類・導入順が不正です。");
      }
      seen.add(item.itemId);
      return { ...item, order: item.order ?? index + 1, inputIndex: index };
    });
  }

  function indexedEvents(events) {
    const result = new Map();
    for (const event of historyApi().mergeEvents(events)) {
      if (!result.has(event.itemId)) result.set(event.itemId, []);
      result.get(event.itemId).push(event);
    }
    return result;
  }

  function itemStatus(item, events, day) {
    const related = events.get(item.itemId) ?? [];
    const summary = historyApi().summarize(related, item.itemId, item.revision, day);
    const exposedToday = related.some((event) => event.revision === item.revision && event.day === day);
    const todayAnswers = related.filter((event) => event.type === "answer" && event.day === day);
    return {
      ...summary,
      exposedToday,
      due: summary.nextReviewDay !== null && summary.nextReviewDay <= day && !exposedToday,
      completedToday: todayAnswers.length > 0,
      answeredToday: todayAnswers.some((event) => event.correct !== null),
    };
  }

  function analyze(items, events, day) {
    checkDay(day);
    const history = indexedEvents(events);
    return catalogItems(items).map((item) => ({ item, status: itemStatus(item, history, day) }));
  }

  function compareReviews(a, b) {
    return a.status.retrievability - b.status.retrievability ||
      a.status.nextReviewDay.localeCompare(b.status.nextReviewDay);
  }

  function selectItems({ items, events, tier = 1, mode = "mixed", day = historyApi().localDay(new Date()) }) {
    checkSettings(tier, mode);
    const statuses = analyze(items, events, day)
      .sort((a, b) => a.item.order - b.item.order || a.item.inputIndex - b.item.inputIndex);
    const completed = statuses.filter(({ status }) => status.completedToday).length;
    const limit = mode === "review" ? MAX_ITEMS : MAX_ITEMS - completed;
    if (limit <= 0) return [];
    const eligible = statuses.filter(({ item, status }) => item.tier <= tier && !status.exposedToday);
    const due = eligible.filter(({ status }) => status.due);
    const ranked = due.filter(({ status }) => !status.awaitingFirst).sort(compareReviews);
    const waiting = due.filter(({ status }) => status.awaitingFirst)
      .sort((a, b) => a.status.nextReviewDay.localeCompare(b.status.nextReviewDay));
    // Reconstruct today's allocation even after reloading or switching devices.
    const used = statuses.some(({ status }) => status.answers[0]?.day < day &&
      (!status.latestIndependent || status.independentAnswers[0].day === day) &&
      status.answers.some((answer) => answer.day === day));
    const reserveCount = used ? 0 : 1;
    const reviews = [...waiting.slice(0, reserveCount), ...ranked, ...waiting.slice(reserveCount)]
      .slice(0, limit)
      .map(({ item }) => ({ itemId: item.itemId, revision: item.revision, kind: "review" }));
    if (mode === "review") return reviews;
    const fresh = eligible.filter(({ status }) => status.unanswered)
      .slice(0, limit - reviews.length)
      .map(({ item }) => ({ itemId: item.itemId, revision: item.revision, kind: "new" }));
    return [...reviews, ...fresh];
  }

  function validateSelection(items) {
    if (!Array.isArray(items) || items.length > MAX_ITEMS) throw new Error("学習セットの問題数が不正です。");
    const seen = new Set();
    return items.map((item) => {
      if (!ownKeys(item, ["itemId", "revision", "kind"]) || !validToken(item.itemId) ||
          !validToken(item.revision) || !["review", "new"].includes(item.kind) || seen.has(item.itemId)) {
        throw new Error("学習セットの問題データが不正です。");
      }
      seen.add(item.itemId);
      return { ...item };
    });
  }

  function validateSession(state) {
    if (!ownKeys(state, ["version", "tier", "mode", "createdAt", "day", "items", "index", "done"]) || state.version !== 1) {
      throw new Error("保存済み学習セットの形式が不正です。");
    }
    checkSettings(state.tier, state.mode);
    checkDay(state.day);
    const date = new Date(state.createdAt);
    if (typeof state.createdAt !== "string" || !Number.isFinite(date.getTime()) || date.toISOString() !== state.createdAt) {
      throw new Error("保存済み学習セットの日時が不正です。");
    }
    const items = validateSelection(state.items);
    if (!Number.isInteger(state.index) || state.index < 0 || state.index > items.length ||
        !Array.isArray(state.done) || new Set(state.done).size !== state.done.length ||
        state.done.some((id) => !items.some((item) => item.itemId === id))) {
      throw new Error("保存済み学習セットの途中位置・完了状態が不正です。");
    }
    return { ...state, items, done: [...state.done] };
  }

  function createSession({ items, tier = 1, mode = "mixed", now = () => new Date(), day = historyApi().localDay }) {
    const date = new Date(typeof now === "function" ? now() : now);
    if (!Number.isFinite(date.getTime())) throw new Error("学習セットの作成日時が不正です。");
    return validateSession({ version: 1, tier, mode, createdAt: date.toISOString(),
      day: day(date), items, index: 0, done: [] });
  }

  function setIndex(state, index) {
    return validateSession({ ...validateSession(state), index });
  }

  function sessionIdentity({ createdAt, day, tier, mode }) {
    return [createdAt, day, tier, mode].join("/");
  }

  function markDone(state, itemId) {
    const value = validateSession(state);
    return validateSession({ ...value, done: [...new Set([...value.done, itemId])] });
  }

  function reconcileSession(state, items) {
    const value = validateSession(state);
    const current = new Map(catalogItems(items).map((item) => [item.itemId, item]));
    let changed = false;
    const done = new Set(value.done);
    const selected = value.items.flatMap((item) => {
      const latest = current.get(item.itemId);
      if (!latest || latest.tier > value.tier) {
        changed = true;
        done.delete(item.itemId);
        return [];
      }
      if (latest.revision !== item.revision) {
        changed = true;
        done.delete(item.itemId);
        return [{ ...item, revision: latest.revision, kind: "new" }];
      }
      return [item];
    });
    const firstPending = selected.findIndex((item) => !done.has(item.itemId));
    const index = changed ? (firstPending === -1 ? selected.length : firstPending) : value.index;
    return validateSession({ ...value, items: selected, done: [...done], index });
  }

  function summarizeProgress({ items, events, day = historyApi().localDay(new Date()) }) {
    const entries = analyze(items, events, day);
    const emptyCounts = () => ({ total: 0, unanswered: 0, review: 0, priority: 0,
      tried: 0, improving: 0, recovered: 0, todayAnswered: 0, todayReview: 0 });
    const result = { ...emptyCounts(), byTier: { 1: emptyCounts(), 2: emptyCounts(), 3: emptyCounts() },
      bySection: Object.create(null) };
    for (const { item, status } of entries) {
      if (!result.bySection[item.section]) result.bySection[item.section] = { ...emptyCounts(), group: item.group };
      for (const counts of [result, result.byTier[item.tier], result.bySection[item.section]]) {
        counts.total += 1;
        counts.unanswered += Number(status.unanswered);
        counts.tried += Number(!!status.latestIndependent);
        counts.improving += Number(status.improving);
        counts.recovered += Number(status.recovered);
        counts.review += Number(status.review);
        counts.priority += Number(status.priority);
        counts.todayAnswered += Number(status.answeredToday);
        counts.todayReview += Number(status.due);
      }
    }
    return result;
  }

  function createStore({ storage, chapter = "steel" }) {
    const key = sessionKey(chapter);
    function read() {
      try {
        const raw = storage.getItem(key);
        return raw === null ? null : validateChapterSession(JSON.parse(raw), chapter);
      } catch (error) {
        throw new Error(`保存済み学習セットを読み取れません。データは消去していません。${error.message}`);
      }
    }
    function write(state) {
      const value = validateChapterSession(state, chapter);
      read(); // Never replace unreadable saved data, including from another tab.
      try { storage.setItem(key, JSON.stringify(value)); }
      catch { throw new Error("学習セットを保存できません。ブラウザの保存制限・空き容量を確認してください。今回の変更は未保存です。"); }
      return value;
    }
    function clear() {
      try { storage.removeItem(key); }
      catch { throw new Error("学習セットを削除できません。保存済みデータは変更していません。"); }
    }
    return { read, write, clear };
  }

  const api = Object.freeze({ STORAGE_KEY, MAX_ITEMS, selectItems, createSession, validateSession,
    sessionIdentity, sessionKey, sessionChapter, validateChapterSession, setIndex, markDone, reconcileSession,
    analyze, summarizeProgress, createStore });
  scope.ArchitectStudySession = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
