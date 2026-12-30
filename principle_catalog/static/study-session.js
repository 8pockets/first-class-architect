/* Small, resumable study sets. Answer history remains the source of truth. */
((scope) => {
  "use strict";

  const STORAGE_KEY = "architect-steel-study-session:v1";
  const CHAPTER_SESSION_PREFIX = "architect-structure-study-session:v1:";
  const CHAPTER_ID = /^[a-z][a-z0-9-]{0,39}$/;
  const MAX_ITEMS = 10;
  const DAILY_NEW = 10;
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
    const prefix = /^(construction|planning|law|environment)-/.test(chapter)
      ? chapter.replace("-", ".") + "." : "structure." + chapter + ".";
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

  function itemStatus(item, events, day) {
    const related = events.get(item.itemId) ?? [];
    const summary = historyApi().summarize(related, item.itemId, item.revision, day);
    const exposedToday = related.some((event) => event.type !== "rating" && event.revision === item.revision && event.day === day);
    const completedToday = summary.answers.some((answer) => answer.day === day);
    // An answer reschedules its card. Rebuild the earlier deadline to distinguish
    // today's reviews from early practice, including after a reload or sync.
    const deadline = completedToday && summary.answers[0].day < day
      ? historyApi().summarize(related.filter(event => event.day < day), item.itemId, item.revision, day).nextReviewDay
      : summary.nextReviewDay;
    const dueAtStart = deadline !== null && deadline <= day;
    return {
      ...summary,
      exposedToday,
      dueAtStart,
      due: dueAtStart && !exposedToday,
      completedToday,
      answeredToday: related.some(event => event.type === "answer" && event.day === day && event.correct !== null),
    };
  }

  function analyze(items, events, day) {
    checkDay(day);
    const api = historyApi();
    const history = api.groupByItem(api.mergeEvents(events));
    return catalogItems(items).map((item) => ({ item, status: itemStatus(item, history, day) }));
  }

  const rank = (item) => ({ S: 0, A: 1, B: 2, C: 3 })[item.learningPriority] ?? 4;
  const band = (item) => Math.max(1, rank(item)); // S and A share the first pass.
  const byPriority = (a, b) => rank(a) - rank(b) || a.order - b.order;

  function compareDue(a, b) {
    return a.status.nextReviewDay.localeCompare(b.status.nextReviewDay) || byPriority(a.item, b.item);
  }

  // Used both for the learner's available slots and the all-new Sheets projection.
  // An attempted card or an earlier slot suffices. Correctness only affects review.
  function newQuestionOrder(items, limit = Infinity) {
    if (limit <= 0) return [];
    const byId = new Map(items.map((item) => [item.itemId, item]));
    const introduced = new Set(items.filter((item) => item.attempted).map((item) => item.itemId));
    const ordered = [...items].sort((a, b) =>
      (a.planOrder ?? 0) - (b.planOrder ?? 0) || band(a) - band(b) || a.tier - b.tier || byPriority(a, b));
    const sections = new Map();
    for (const item of ordered) {
      if (!sections.has(item.section)) sections.set(item.section, [[], [], []]);
      sections.get(item.section)[item.tier - 1].push(item);
    }
    const result = [];
    const visiting = new Set();
    function introduce(item) {
      if (!item) return false;
      if (introduced.has(item.itemId)) return true;
      if (item.unavailable || result.length >= limit || visiting.has(item.itemId)) return false;
      visiting.add(item.itemId);
      try {
        for (const key of item.prerequisites ?? []) {
          if (!introduce(byId.get(key))) return false;
        }
        const layers = sections.get(item.section);
        // A curated path already orders its explicit prerequisites. A section's
        // generic representative may belong to an optional set much later.
        for (let i = 0; !item.planOrder && i < item.tier - 1; i++) {
          const lower = layers[i];
          if (lower.length && !lower.some((other) => introduced.has(other.itemId)) &&
              !lower.some(introduce)) return false;
        }
        if (result.length >= limit) return false;
        introduced.add(item.itemId);
        result.push(item);
        return true;
      } finally {
        visiting.delete(item.itemId);
      }
    }
    for (const item of ordered) {
      if (result.length >= limit) break;
      introduce(item);
    }
    return result;
  }

  function dailyPlan(statuses, tier, day, session) {
    checkSettings(tier, "mixed");
    statuses = statuses.filter(({ item }) => !item.manualOnly);
    statuses.sort((a, b) => a.item.order - b.item.order || a.item.inputIndex - b.item.inputIndex);
    // A saved set stays answerable even if its explanations have been opened.
    const pending = new Set(session && session.index < session.items.length
      ? session.items.filter(({ itemId }) => !session.done.includes(itemId)).map(({ itemId }) => itemId) : []);
    const due = [];
    const pool = [];
    let newDone = 0;
    let reviewDone = 0;
    for (const { item, status } of statuses) {
      const reserved = pending.has(item.itemId);
      if (item.tier <= tier || reserved) {
        pool.push({ ...item, attempted: !status.unanswered, unavailable: status.exposedToday && !reserved });
      }
      if (status.completedToday) {
        if (status.answers[0].day === day) newDone++;
        else if (status.dueAtStart) reviewDone++;
      } else if ((item.tier <= tier && status.due) || (reserved && status.dueAtStart)) {
        due.push({ item, status });
      }
    }
    const ranked = due.filter(({ status }) => !status.awaitingFirst).sort((a, b) =>
      a.status.retrievability - b.status.retrievability || compareDue(a, b));
    const waiting = due.filter(({ status }) => status.awaitingFirst).sort(compareDue);
    // Reconstruct today's allocation even after reloading or switching devices.
    const used = statuses.some(({ status }) => status.completedToday && status.answers[0].day < day &&
      (!status.latestIndependent || status.independentAnswers[0].day === day));
    const reserveCount = used ? 0 : 1;
    const reviews = [...waiting.slice(0, reserveCount), ...ranked, ...waiting.slice(reserveCount)]
      .slice(0, MAX_ITEMS)
      .map(({ item }) => ({ itemId: item.itemId, revision: item.revision, kind: "review" }));
    const fresh = newQuestionOrder(pool, Math.max(DAILY_NEW, MAX_ITEMS))
      .map(({ itemId, revision }) => ({ itemId, revision, kind: "new" }));
    const newLeft = Math.min(fresh.length, Math.max(0, DAILY_NEW - newDone));
    const remaining = due.length + newLeft;
    const reviewTotal = reviewDone + due.length;
    const newTotal = Math.min(DAILY_NEW, newDone + newLeft);
    return {
      dueCount: due.length,
      daily: { total: reviewTotal + newTotal, remaining, reviews: reviewTotal, fresh: newTotal,
        extra: Math.max(0, newDone - DAILY_NEW) },
      // Only offer an optional set after the last (possibly short) required set.
      nextItems: remaining ? [...reviews, ...fresh.slice(0, newLeft)].slice(0, MAX_ITEMS) : fresh.slice(0, MAX_ITEMS),
    };
  }

  function selectItems({ items, events, tier = 3, mode = "mixed", day = historyApi().localDay(new Date()) }) {
    checkSettings(tier, mode);
    const { nextItems } = dailyPlan(analyze(items, events, day), tier, day);
    return mode === "review" ? nextItems.filter(({ kind }) => kind === "review") : nextItems;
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

  function createSession({ items, tier = 3, mode = "mixed", now = () => new Date(), day = historyApi().localDay }) {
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

  function summarizeProgress({ items, events, tier, session, day = historyApi().localDay(new Date()) }) {
    const entries = analyze(items, events, day);
    const emptyCounts = () => ({ total: 0, unanswered: 0, importantTotal: 0, importantStarted: 0, review: 0, priority: 0,
      tried: 0, improving: 0, recovered: 0, todayAnswered: 0, todayReview: 0 });
    const result = { ...emptyCounts(), levels: historyApi().masteryNames.map(() => 0),
      byTier: { 1: emptyCounts(), 2: emptyCounts(), 3: emptyCounts() },
      bySection: Object.create(null) };
    for (const { item, status } of entries) {
      result.levels[status.level]++;
      const important = item.learningPriority === "S" || item.learningPriority === "A";
      if (!result.bySection[item.section]) result.bySection[item.section] = { ...emptyCounts(), group: item.group };
      for (const counts of [result, result.byTier[item.tier], result.bySection[item.section]]) {
        counts.total += 1;
        counts.unanswered += Number(status.unanswered);
        counts.importantTotal += Number(important);
        counts.importantStarted += Number(important && !status.unanswered);
        counts.tried += Number(!!status.latestIndependent);
        counts.improving += Number(status.improving);
        counts.recovered += Number(status.recovered);
        counts.review += Number(status.review);
        counts.priority += Number(status.priority);
        counts.todayAnswered += Number(status.answeredToday);
        counts.todayReview += Number(!item.manualOnly && status.due);
      }
    }
    if (tier !== undefined) Object.assign(result, dailyPlan(entries, tier, day, session));
    return result;
  }

  function renderProgress(container, counts) {
    container.hidden = !counts;
    if (!counts) return;
    function update(row, started, total) {
      row.hidden = total === 0;
      if (!total) return;
      row.querySelector("strong").textContent = started;
      row.querySelector("[data-total]").textContent = total;
      const bar = row.querySelector("progress");
      bar.max = total;
      bar.value = started;
    }
    update(container.querySelector("[data-all]"), counts.total - counts.unanswered, counts.total);
    update(container.querySelector("[data-important]"), counts.importantStarted, counts.importantTotal);
  }

  function formatMastery(average) {
    return average === null ? "—" : `Lv.${average.toFixed(1)}`;
  }

  function renderMastery(panel, counts, linkLevel) {
    if (!panel) return;
    panel.hidden = !counts;
    const list = panel.querySelector("[data-level-bars]");
    const title = panel.querySelector("strong");
    const coverage = panel.querySelector("[data-measured]");
    if (!counts) {
      panel.open = false;
      list.replaceChildren();
      title.textContent = coverage.textContent = "";
      return;
    }
    const { average, measured, total } = historyApi().masteryStats(counts);
    title.textContent = `平均習熟度 ${formatMastery(average)}`;
    coverage.textContent = `判定済み ${measured} / ${total}問`;
    const rows = counts.map((count, level) => {
      const row = document.createElement(count ? "a" : "span");
      row.className = "mastery-row";
      row.dataset.level = level;
      const label = document.createElement("span");
      label.textContent = `Lv.${level} ${historyApi().masteryNames[level]}`;
      const bar = document.createElement("progress");
      bar.setAttribute("aria-hidden", "true");
      bar.max = total || 1;
      bar.value = count;
      const amount = document.createElement("strong");
      amount.textContent = `${count}問`;
      row.append(label, bar, amount);
      if (count) linkLevel(row, level);
      return row;
    });
    list.replaceChildren(...rows.reverse());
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

  const api = Object.freeze({ STORAGE_KEY, MAX_ITEMS, newQuestionOrder, selectItems, createSession, validateSession,
    sessionIdentity, sessionKey, sessionChapter, validateChapterSession, setIndex, markDone, reconcileSession,
    analyze, summarizeProgress, renderProgress, renderMastery, formatMastery, createStore });
  scope.ArchitectStudySession = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
