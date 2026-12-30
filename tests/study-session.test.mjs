import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const context = {};
for (const name of ["answer-history", "study-session"]) {
  vm.runInNewContext(readFileSync(new URL(`../principle_catalog/static/${name}.js`, import.meta.url), "utf8"), context);
}
const history = context.ArchitectAnswerHistory;
const sessions = context.ArchitectStudySession;
const clean = (value) => JSON.parse(JSON.stringify(value));
const DAY = "2026-10-15";
const item = (number, overrides = {}) => ({ itemId: `steel.item-${number}`, revision: "rev1", tier: 1,
  order: number, group: `group-${number % 3}`, section: `section-${number % 4}`, ...overrides });
const items = Array.from({ length: 20 }, (_, index) => item(index + 1));
let serial = 0;
function event(item, { day = "2026-10-14", type = "answer", correct = false, independent = true, ...overrides } = {}) {
  const id = `event-${++serial}`;
  return { version: 1, type, id, itemId: item.itemId, revision: item.revision,
    at: `${day}T10:00:00.000Z`, day, offsetMinutes: 0, sessionId: "test-session",
    ...(type === "answer" ? { attemptId: `attempt-${id}`, choice: correct ? "A" : "B", correctChoice: "A", correct, independent } : {}),
    ...overrides };
}
const select = (overrides = {}) => sessions.selectItems({ items, events: [], tier: 1, day: DAY, ...overrides });
const ranked = (n, tier, learningPriority, section = "shared", prereqs = []) =>
  item(n, { tier, learningPriority, section, prerequisites: prereqs.map((id) => item(id).itemId) });
const ids = (selection) => Array.from(selection, ({ itemId }) => Number(itemId.split("-").pop()));
const create = (overrides = {}) => sessions.createSession({ items: select(), tier: 1, now: new Date("2026-10-15T10:00:00.000Z"), ...overrides });

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

test("new sets use ten existing introduction-order items and cumulative tier scope", () => {
  const mixedItems = [item(3, { tier: 3 }), item(2, { tier: 2 }), item(1)];
  assert.deepEqual(clean(select({ items: mixedItems })).map((value) => value.itemId), ["steel.item-1"]);
  assert.deepEqual(clean(select({ items: mixedItems, tier: 2 })).map((value) => value.itemId), ["steel.item-1", "steel.item-2"]);
  assert.equal(select({ tier: 3 }).length, 10);
  assert.equal(select().every((value) => value.kind === "new"), true);
});

test("a rating synced ahead of its answer does not hide today's new or due items", () => {
  const earlier = event(items[0]);
  const rating = event(items[0], { day: DAY, type: "rating", answerId: "pending", rating: 4, sequence: 1 });
  assert.deepEqual(select({ events: [rating] }), select());
  assert.deepEqual(select({ events: [earlier, rating] }), select({ events: [earlier] }));
});

test("all tiers are eligible by default, while explicitly chosen scopes still limit new sets", () => {
  const pool = [ranked(1, 1, "S"), ranked(2, 2, "A"), ranked(3, 3, "S"), ranked(4, 1, "B")];
  const chosen = sessions.selectItems({ items: pool, events: [], day: DAY });
  assert.deepEqual(ids(chosen), [1, 2, 3, 4]);
  assert.equal(sessions.createSession({ items: chosen }).tier, 3);
  assert.deepEqual(ids(select({ items: pool, tier: 1 })), [1, 4]);
  assert.deepEqual(ids(select({ items: pool, tier: 2 })), [1, 2, 4]);
});

test("missing introduction order and tied order have a stable input-order fallback", () => {
  const unordered = [item(9, { order: undefined }), item(8, { order: undefined }), item(7, { order: undefined })];
  assert.deepEqual(clean(select({ items: unordered })).map((value) => value.itemId), unordered.map((value) => value.itemId));
  assert.deepEqual(clean(select({ items: unordered.map((value) => ({ ...value, order: 1 })) })).map((value) => value.itemId), unordered.map((value) => value.itemId));
});

test("a new chapter introduces S/A by layer before B and C within the learner's scope", () => {
  const pool = [ranked(1, 1, "C"), ranked(2, 2, "B"), ranked(3, 3, "S"), ranked(4, 1, "A"),
    ranked(5, 2, "A"), ranked(6, 1, "S"), ranked(7, 1, "B"), ranked(8, 2, "S"), ranked(9, 1, "A")];
  const original = JSON.stringify(pool);
  assert.deepEqual(ids(select({ items: pool, tier: 3 })), [6, 4, 9, 8, 5, 3, 7, 2, 1]);
  assert.deepEqual(ids(select({ items: pool, tier: 2 })), [6, 4, 9, 8, 5, 7, 2, 1]);
  assert.deepEqual(ids(select({ items: pool })), [6, 4, 9, 7, 1]);
  assert.equal(JSON.stringify(pool), original);
});

test("explicit dependencies are recursive, shared, and also count as a section introduction", () => {
  const pool = [ranked(1, 2, "S", "a", [3]), ranked(2, 1, "B", "a"), ranked(3, 1, "C", "a", [4]),
    ranked(4, 1, "B", "other"), ranked(5, 2, "A", "a", [3]), ranked(6, 1, "C", "unused")];
  assert.deepEqual(ids(select({ items: pool, tier: 2 })), [4, 3, 1, 5, 2, 6]);
  const events = [event(pool[2], { day: DAY, correct: null, choice: "unknown" })];
  assert.deepEqual(ids(select({ items: pool, events, tier: 2 })), [1, 5, 2, 4, 6]);
  const viewed = [event(pool[2], { day: DAY, type: "view" })];
  assert.deepEqual(ids(select({ items: pool, events: viewed, tier: 2 })), [2, 4, 6]);
});

test("each existing lower layer contributes one introduction, with no lock for absent layers", () => {
  const pool = [ranked(1, 3, "S"), ranked(2, 1, "C"), ranked(3, 1, "B"), ranked(4, 2, "C"),
    ranked(5, 3, "A", "no-base"), ranked(6, 2, "C", "no-base"), ranked(7, 3, "A", "no-lower")];
  assert.deepEqual(ids(select({ items: pool, tier: 3 })), [3, 4, 1, 6, 5, 7, 2]);
  const viewed = [event(pool[2], { day: DAY, type: "view" })];
  assert.deepEqual(ids(select({ items: pool, tier: 3, events: viewed })), [2, 4, 1, 6, 5, 7]);
  const attempted = [event(pool[1], { day: DAY })];
  assert.deepEqual(ids(select({ items: pool, tier: 3, events: attempted })), [4, 1, 6, 5, 7, 3]);
});

test("a prerequisite can take the last slot without forcing its dependent into the set", () => {
  const pool = [ranked(1, 2, "S", "target", [2]), ranked(2, 1, "C", "target"), ...items.slice(2, 11)];
  const events = pool.slice(2).map((it) => event(it));
  const chosen = select({ items: pool, tier: 2, events });
  assert.equal(chosen.length, 10);
  assert.equal(chosen.at(-1).itemId, pool[1].itemId);
  assert.equal(chosen.at(-1).kind, "new");
  assert.deepEqual(chosen, sessions.summarizeProgress({ items: pool, tier: 2, events, day: DAY }).nextItems);
  const full = select({ items: pool, tier: 2, events: [...events, event(pool[1])] });
  assert.equal(full.length, 10);
  assert.ok(full.every((value) => value.kind === "review"));
  const tomorrow = pool.slice(1).map(it => event(it, { day: DAY, correct: true }));
  assert.deepEqual(ids(select({ items: pool, tier: 2, events: tomorrow, day: "2026-10-16" })), [1]);
});

test("review urgency dominates rank, which breaks ties in both modes and within first-attempt slots", () => {
  const pool = [ranked(1, 1, "B"), ranked(2, 1, "S"), ranked(3, 1, "C"), ranked(4, 1, "S")];
  const events = [event(pool[0]), event(pool[1]), event(pool[2], { day: "2026-10-12" })];
  assert.deepEqual(ids(select({ items: pool, events })), [3, 2, 1, 4]);
  assert.deepEqual(ids(select({ items: pool, events, mode: "review" })), [3, 2, 1]);
  const assisted = pool.slice(0, 2).flatMap(it => [event(it, { type: "view" }), event(it, { independent: false })]);
  assert.deepEqual(ids(select({ items: pool, events: [...assisted, events[2]] })), [2, 3, 1, 4]);
});

test("changes to priority and prerequisites leave an in-progress set intact", () => {
  const saved = sessions.markDone(create(), items[0].itemId);
  const revised = items.map((it, index) => ({ ...it, learningPriority: index ? "S" : "C",
    prerequisites: index ? [] : [items[12].itemId] }));
  assert.deepEqual(clean(sessions.reconcileSession(saved, revised)), clean(saved));
});

test("a mixed set with three due reviews fills the remaining seven slots with new questions", () => {
  const events = items.slice(0, 3).map((value) => event(value));
  events.push(event(items[2], { day: "2026-10-13" }));
  const selected = select({ events });
  assert.equal(selected.length, 10);
  assert.equal(selected[0].itemId, items[2].itemId);
  assert.equal(selected.filter((value) => value.kind === "review").length, 3);
  assert.deepEqual(clean(selected.slice(3)).map((value) => value.itemId), items.slice(3, 10).map((value) => value.itemId));
});

test("after ten reviews a second set contains the remaining reviews and any available new questions", () => {
  const due = items.slice(0, 12);
  const events = due.map((value) => event(value));
  const selected = select({ events });
  assert.equal(selected.length, 10);
  assert.equal(selected.every((value) => value.kind === "review"), true);
  const afterSet = [...events, ...due.slice(0, 10).map((value, index) => event(value,
    index === 0 ? { day: DAY, choice: "unknown", correct: null } : { day: DAY, correct: true }))];
  const next = sessions.summarizeProgress({ items, events: afterSet, day: DAY, tier: 3 });
  assert.deepEqual(clean(next.daily), { total: 20, remaining: 10, reviews: 12, fresh: 8, extra: 0 });
  assert.deepEqual(ids(next.nextItems), [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  assert.equal(next.nextItems.filter(({ kind }) => kind === "new").length, 8);
  assert.deepEqual(Array.from(select({ events: afterSet, mode: "review" }), ({ itemId }) => itemId), due.slice(10).map(({ itemId }) => itemId));
  const tomorrow = select({ events: afterSet, mode: "review", day: "2026-10-16" });
  assert.deepEqual(Array.from(tomorrow, ({ itemId }) => itemId), [due[0], ...due.slice(10)].map(({ itemId }) => itemId));
});

test("fifteen due reviews and ten new questions take 10 + 10 + 5, then extras leave the goal unchanged", () => {
  const pool = Array.from({ length: 38 }, (_, i) => item(i + 1));
  const events = pool.slice(0, 15).map(it => event(it));
  const plan = () => sessions.summarizeProgress({ items: pool, events, day: DAY, tier: 3 });
  const done = new Set();
  for (const [remaining, reviews, fresh, extra] of [[25, 10, 0, 0], [15, 5, 5, 0], [5, 0, 5, 0],
    [0, 0, 10, 0], [0, 0, 3, 10], [0, 0, 0, 13]]) {
    const { daily, nextItems } = plan();
    assert.deepEqual(clean(daily), { total: 25, remaining, reviews: 15, fresh: 10, extra });
    assert.deepEqual(Array.from(nextItems, it => it.kind), [...Array(reviews).fill("review"), ...Array(fresh).fill("new")]);
    for (const it of nextItems) {
      assert.ok(!done.has(it.itemId));
      done.add(it.itemId);
      events.push(event(it, { day: DAY, choice: "unknown", correct: null }));
      events.push(event(it, { day: DAY, independent: false, correct: true }));
    }
  }
  assert.equal(done.size, pool.length);
});

test("only current questions count, with no credit for early reviews, retired editions or viewed answers", () => {
  const pool = [item(1), item(2), item(3), item(4), item(5, { tier: 3 }), item(6)];
  const events = [event(pool[0], { correct: true }), event(pool[0], { day: DAY }),
    event(pool[1], { day: DAY, revision: "old" }), event(pool[2], { day: DAY, type: "view" }),
    event(pool[3], { day: DAY, choice: "unknown", correct: null }), event(pool[4]), event(pool[5])];
  const plan = sessions.summarizeProgress({ items: pool, events, day: DAY, tier: 1 });
  assert.deepEqual(clean(plan.daily), { total: 3, remaining: 2, reviews: 1, fresh: 2, extra: 0 });
  assert.deepEqual(ids(plan.nextItems), [6, 2]);
  assert.equal(sessions.summarizeProgress({ items: pool, events, day: DAY, tier: 3 }).daily.total, 4);
});

test("review-only sets contain at most ten eligible reviews and never new items", () => {
  const events = items.slice(0, 15).map((value) => event(value));
  const selected = select({ events, mode: "review" });
  assert.equal(selected.length, 10);
  assert.equal(selected.every((value) => value.kind === "review"), true);
  assert.equal(select({ mode: "review" }).length, 0);
});

test("both set types rank by retrievability, with equal weight for unknown and wrong", () => {
  const events = [event(items[0], { day: "2026-10-12", correct: true }), event(items[1], { choice: "unknown", correct: null }),
    event(items[2]), event(items[3], { day: "2026-10-13" }), event(items[4], { day: "2026-10-06", correct: true }),
    event(items[4], { day: "2026-10-09", correct: true }), event(items[5], { day: DAY, choice: "unknown", correct: null })];
  const expected = [items[3], items[1], items[2], items[0]].map(({ itemId }) => itemId);
  const reviews = (mode) => Array.from(select({ events, mode }).filter(({ kind }) => kind === "review"), ({ itemId }) => itemId);
  assert.deepEqual(reviews("review"), expected);
  assert.deepEqual(reviews("mixed"), expected);
  assert.equal(select({ events, mode: "review", day: "2026-10-23" }).some(({ itemId }) => itemId === items[4].itemId), true);
  const progress = sessions.summarizeProgress({ items, events, day: DAY });
  assert.equal(progress.todayReview, expected.length);
  assert.equal(progress.todayAnswered, 0);
});

test("an assisted skip is offered as a review from the next day", () => {
  const events = [event(items[0], { type: "view" }), event(items[0], { choice: "unknown", correct: null, independent: false })];
  assert.equal(select({ events, mode: "review" }).length, 1);
  assert.equal(select({ events, day: "2026-10-14" }).some(({ itemId }) => itemId === items[0].itemId), false);
  assert.equal(select({ events })[0].itemId, items[0].itemId);
  assert.equal(select({ events })[0].kind, "review");
});

test("same-day answer and disclosure exclude both review and new items", () => {
  const events = [event(items[0]), event(items[0], { day: DAY, type: "view" }),
    event(items[1], { day: DAY, type: "view" }), event(items[2], { day: DAY })];
  const selected = select({ events });
  assert.equal(selected.some((value) => items.slice(0, 3).some((item) => item.itemId === value.itemId)), false);
  const tomorrow = select({ events, day: "2026-10-16" });
  assert.equal(tomorrow.some((value) => value.itemId === items[0].itemId && value.kind === "review"), true);
  assert.equal(tomorrow.some((value) => value.itemId === items[1].itemId && value.kind === "new"), true);
});

test("a mixed set uses all eligible reviews when fewer than ten main questions remain", () => {
  const short = items.slice(0, 7);
  const events = short.map((value) => event(value));
  assert.equal(select({ items: short, events }).length, 7);
  assert.equal(select({ items: short.slice(0, 2) }).length, 2);
  assert.equal(select({ items: [] }).length, 0);
});

test("revision changes reintroduce only the changed question without mutating old history", () => {
  const old = event(items[0], { day: DAY });
  const original = JSON.stringify(old);
  const selected = select({ items: [{ ...items[0], revision: "rev2" }, items[1]], events: [old] });
  assert.equal(selected[0].revision, "rev2");
  assert.equal(selected[0].kind, "new");
  assert.equal(JSON.stringify(old), original);
});

test("assisted mistakes get a first-try slot without changing performance", () => {
  const events = [event(items[0], { type: "view" }), event(items[0], { independent: false })];
  assert.equal(select({ events })[0].itemId, items[0].itemId);
  assert.equal(sessions.summarizeProgress({ items, events, day: DAY }).review, 0);
});

test("two later independent correct answers clear the weak-card flag and retain scheduled review", () => {
  const events = [event(items[0], { day: "2026-10-11" }), event(items[0], { day: "2026-10-12", correct: true }),
    event(items[0], { day: "2026-10-13", correct: true })];
  assert.equal(sessions.summarizeProgress({ items, events, day: DAY }).review, 0);
  assert.equal(select({ events, mode: "review", day: "2026-10-14" }).length, 0);
  assert.equal(select({ events, mode: "review", day: "2026-10-17" })[0].itemId, items[0].itemId);
});

test("saved sets retain item order, completion, and position across days and catalog reordering", () => {
  const storage = new MemoryStorage();
  const store = sessions.createStore({ storage });
  let state = create();
  state = sessions.markDone(state, items[0].itemId);
  state = sessions.setIndex(state, 3);
  store.write(state);
  const resumed = sessions.reconcileSession(store.read(), [...items].reverse());
  assert.deepEqual(clean(resumed), clean(state));
  assert.deepEqual(clean(sessions.createStore({ storage }).read()), clean(state));
  assert.notDeepEqual(clean(select({ day: "2026-10-16", events: [event(items[0], { day: DAY })] })), clean(state.items));
});

test("reconciliation clears completion only for revised or deleted items and resets to a pending item", () => {
  let state = create({ items: select({ items: items.slice(0, 3) }) });
  state = sessions.markDone(state, items[0].itemId);
  state = sessions.markDone(state, items[1].itemId);
  state = sessions.setIndex(state, 2);
  const latest = [{ ...items[0], revision: "rev2" }, items[1]];
  const updated = sessions.reconcileSession(state, latest);
  assert.equal(updated.items.length, 2);
  assert.equal(updated.items[0].revision, "rev2");
  assert.equal(updated.items[0].kind, "new");
  assert.deepEqual(clean(updated.done), [items[1].itemId]);
  assert.equal(updated.index, 0);
  assert.equal(state.items[0].revision, "rev1");
  assert.deepEqual(clean(state.done), [items[0].itemId, items[1].itemId]);
});

test("reconciliation removes cards moved above the selected tier without adding fresh replacements", () => {
  const state = create({ items: select({ items: items.slice(0, 2) }) });
  const revised = sessions.reconcileSession(state, items.map((value) => ({ ...value, tier: 2 })));
  assert.equal(revised.items.length, 0);
  assert.equal(revised.index, 0);
  assert.deepEqual(clean(revised.done), []);
});

test("marking a card done is idempotent and does not automatically advance", () => {
  const state = create();
  const done = sessions.markDone(sessions.markDone(state, items[0].itemId), items[0].itemId);
  assert.equal(done.done.length, 1);
  assert.equal(done.index, 0);
  assert.equal(state.done.length, 0);
});

test("terminal index is retained even with skipped items until a revised question requires rechecking", () => {
  const state = create({ items: select({ items: items.slice(0, 2) }) });
  const finished = sessions.setIndex(sessions.markDone(state, items[0].itemId), state.items.length);
  assert.equal(finished.index, 2);
  assert.equal(finished.done.length, 1);
  assert.equal(sessions.reconcileSession(finished, items).index, 2);
  const changed = sessions.reconcileSession(finished, items.map((value, index) => index === 0 ? { ...value, revision: "rev2" } : value));
  assert.equal(changed.index, 0);
  assert.equal(changed.done.length, 0);
});

test("strict saved-state validation rejects extra keys, duplicates, invalid dates and out-of-range positions", () => {
  const state = create();
  for (const bad of [{ ...state, extra: true }, { ...state, version: 2 }, { ...state, tier: 0 },
    { ...state, mode: "unknown" }, { ...state, createdAt: "not-a-date" }, { ...state, day: "2026-02-30" },
    { ...state, index: 11 }, { ...state, index: -1 }, { ...state, done: ["not-in-set"] },
    { ...state, done: [items[0].itemId, items[0].itemId] },
    { ...state, items: [state.items[0], state.items[0]] },
    { ...state, items: [{ ...state.items[0], extra: true }] }]) {
    assert.throws(() => sessions.validateSession(bad));
  }
  assert.throws(() => sessions.markDone(state, "not-in-set"));
});

test("corrupt stored data is reported and never silently reset or overwritten", () => {
  const storage = new MemoryStorage();
  storage.setItem(sessions.STORAGE_KEY, "{broken");
  const store = sessions.createStore({ storage });
  assert.throws(() => store.read(), /データは消去していません/);
  assert.throws(() => store.write(create()), /データは消去していません/);
  assert.equal(storage.getItem(sessions.STORAGE_KEY), "{broken");
});

test("storage failures report unsaved changes and preserve the last set", () => {
  const storage = new MemoryStorage();
  const store = sessions.createStore({ storage });
  const state = store.write(create());
  storage.setItem = () => { throw new Error("quota"); };
  assert.throws(() => store.write(sessions.setIndex(state, 2)), /未保存/);
  assert.deepEqual(clean(store.read()), clean(state));
  storage.getItem = () => { throw new Error("blocked"); };
  assert.throws(() => store.read(), /読み取れません/);
});

test("only an explicit clear removes the session and never touches answer events", () => {
  const storage = new MemoryStorage();
  const store = sessions.createStore({ storage });
  store.write(create());
  storage.setItem(`${history.PREFIX}keep`, "answer-data");
  store.clear();
  assert.equal(store.read(), null);
  assert.equal(storage.getItem(`${history.PREFIX}keep`), "answer-data");
});

test("personal counts exclude variants and retired cards, count each main question once today", () => {
  const values = [item(1), item(2, { tier: 2 }), item(3, { tier: 3 })];
  const events = [event(values[0], { day: "2026-10-13" }), event(values[0]),
    event(values[1], { day: DAY, correct: true }), event(values[1], { day: DAY, correct: true, independent: false }),
    event({ ...values[2], revision: "old" }, { day: DAY, correct: true }),
    event({ ...values[0], itemId: "variant.steel.item-1" }, { day: DAY }),
    event(item(99), { day: DAY })];
  const result = sessions.summarizeProgress({ items: values, events, day: DAY });
  assert.deepEqual(clean({ ...result, byTier: undefined, bySection: undefined }),
    { total: 3, unanswered: 1, importantTotal: 0, importantStarted: 0, review: 1, priority: 1,
      tried: 2, improving: 0, recovered: 0, todayAnswered: 2, todayReview: 1, levels: [1, 1, 1, 0, 0, 0] });
  assert.equal(result.byTier[1].priority, 1);
  assert.equal(result.byTier[2].todayAnswered, 1);
  assert.equal(result.byTier[3].unanswered, 1);
  assert.equal(result.bySection[values[0].section].group, values[0].group);
  assert.equal(result.bySection[values[0].section].total, 1);
  const exposed = sessions.summarizeProgress({ items: values, events: [...events, event(values[0], { type: "view", day: DAY })], day: DAY });
  assert.equal(exposed.review, 1);
  assert.equal(exposed.todayReview, 0);
  assert.equal(exposed.todayAnswered, 2);
});

test("S and A progress spans all tiers and counts current attempted questions, independently of weakness", () => {
  const pool = [ranked(1, 1, "S", "steel"), ranked(2, 3, "A", "steel"), ranked(3, 1, "B", "steel"),
    ranked(4, 2, "S", "rc"), ranked(5, 1, "C", "rc"), ranked(6, 1, "A", "rc")];
  const events = [event(pool[0], { choice: "unknown", correct: null }), event(pool[0], { day: DAY }),
    event(pool[1], { independent: false }), event(pool[2]), event(pool[3], { type: "view" }),
    event({ ...pool[5], revision: "previous" })];
  const totals = sessions.summarizeProgress({ items: pool, events, tier: 1, day: DAY });
  const counts = (c) => [c.total - c.unanswered, c.total, c.importantStarted, c.importantTotal];
  assert.deepEqual(counts(totals), [3, 6, 2, 4]);
  assert.deepEqual(counts(totals.bySection.steel), [3, 3, 2, 2]);
  assert.deepEqual(counts(totals.bySection.rc), [0, 3, 0, 2]);
  assert.equal(totals.priority, 1);
});

test("invalid input history is not silently ignored and duplicate catalog ids are rejected", () => {
  assert.throws(() => select({ events: [{}] }), /回答履歴/);
  assert.throws(() => select({ items: [items[0], items[0]] }), /識別子/);
  assert.throws(() => select({ tier: "1" }), /範囲/);
  assert.throws(() => select({ day: "2026-02-30" }), /学習日/);
});

test("module also exposes the same API through CommonJS", () => {
  const common = { module: { exports: {} } };
  vm.runInNewContext(readFileSync(new URL("../principle_catalog/static/study-session.js", import.meta.url), "utf8"), common);
  assert.equal(common.module.exports, common.ArchitectStudySession);
  assert.equal(typeof common.module.exports.selectItems, "function");
});

test("reserve one assisted question per day, then all dated reviews, waiting questions and new", () => {
  const pending = items.slice(15, 17).flatMap((x) => [event(x, { type: "view" }),
    event(x, { independent: false, correct: true })]);
  const due = items.slice(0, 12).map((x) => event(x));
  const events = [...due, ...pending];
  const first = select({ events });
  assert.equal(first.length, 10);
  assert.deepEqual(clean(first).map(x => x.itemId), [items[15], ...items.slice(0, 9)].map(x => x.itemId));
  const after = [...events, event(items[15], { day: DAY, correct: true })];
  assert.deepEqual(clean(select({ events: after })).map(x => x.itemId), items.slice(0, 10).map(x => x.itemId));
  const short = select({ events: [...due.slice(0, 3), ...pending] });
  assert.equal(short.filter(x => x.kind === "review").length, 5);
  assert.equal(short.filter(x => x.kind === "new").length, 5);
  const totals = sessions.summarizeProgress({ items, events: pending, day: DAY });
  assert.equal(totals.todayReview, 2);
  assert.equal(totals.tried, 0);
  assert.equal(totals.priority, 0);
});

test("a sufficiently overdue success outranks a more recent failure", () => {
  const events = [event(items[0]), event(items[1], { day: "2026-06-01", correct: true })];
  assert.equal(select({ events })[0].itemId, items[1].itemId);
});

test("review shortcut counts only eligible outstanding reviews, including reserved cards", () => {
  const pool = items.map((row, n) => ({ ...row, tier: n < 13 ? 1 : 2 }));
  const events = pool.map(row => event(row));
  events.push(event(pool[0], { day: DAY }), event(pool[1], { day: DAY, type: "view" }));
  const session = create({ tier: 2, items: [{ ...select()[0], itemId: pool[14].itemId }] });
  const totals = sessions.summarizeProgress({ items: pool, events, day: DAY, tier: 1, session });
  assert.equal(totals.dueCount, 12);
  assert.equal(totals.daily.reviews, 13);
  assert.equal(totals.nextItems.length, 10);
  assert.ok(totals.nextItems.every(row => row.kind === "review"));
});

test("manual themes keep mastery without consuming automatic new or review slots", () => {
  const first = item(1, { tier: 2, planOrder: 1, learningPriority: "B" });
  const additional = item(2, { planOrder: 2, learningPriority: "S" });
  const manual = item(3, { planOrder: 3, manualOnly: true });
  const pool = [manual, additional, first];
  const events = [event(manual, { day: "2026-10-01" })];
  const totals = sessions.summarizeProgress({ items: pool, events, day: DAY, tier: 3 });
  assert.equal(totals.total, 3);
  assert.equal(totals.tried, 1);
  assert.equal(totals.daily.reviews, 0);
  assert.equal(totals.daily.fresh, 2);
  assert.deepEqual(ids(totals.nextItems), [1, 2]);
  assert.deepEqual(ids(select({ items: pool, tier: 1 })), [2]);
  const state = create({ items: [{ itemId: manual.itemId, revision: manual.revision, kind: "review" }] });
  assert.deepEqual(ids(sessions.reconcileSession(state, pool).items), [3]);
});
