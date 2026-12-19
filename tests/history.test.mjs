import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const context = {};
vm.runInNewContext(readFileSync(new URL("../principle_catalog/static/answer-history.js", import.meta.url), "utf8"), context);
const history = context.ArchitectAnswerHistory;
const clean = (value) => JSON.parse(JSON.stringify(value));

export class MemoryStorage {
  values = new Map();
  get length() { return this.values.size; }
  key(index) { return [...this.values.keys()][index] ?? null; }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
}

function boot({ storage = new MemoryStorage(), sessionId = "session1" } = {}) {
  let count = 0;
  let date = new Date(2026, 9, 6, 12);
  const store = history.createStore({ storage, sessionId, now: () => date,
    uuid: () => `${sessionId}-event-${++count}` });
  return { store, storage, day: (day) => { date = new Date(2026, 9, day, 12); },
    at: (value) => { date = value; },
    answer: (choice, attemptId = `${sessionId}-attempt-${++count}`, revision = "rev1") =>
      store.answer({ itemId: "structure.steel.test", revision, attemptId, choice, correctChoice: "A" }),
    summary: (revision = "rev1") => history.summarize(store.read(), "structure.steel.test", revision),
  };
}

test("mastery follows displayed stability, including day rounding and overdue answers", () => {
  assert.equal(history.masteryLevel(null), 0);
  for (const [stability, expected] of [[0.212, 1], [1.49, 1], [1.5, 2], [1.89, 2], [6.49, 2],
    [6.5, 3], [29.49, 3], [29.5, 4], [89.49, 4], [89.5, 5], [36500, 5]]) {
    assert.equal(history.masteryLevel({ stability }), expected);
  }
  const app = boot();
  for (const [day, level] of [[1, 2], [3, 3], [14, 4], [60, 5]]) {
    app.day(day);
    app.answer("A");
    assert.equal(app.summary().level, level);
  }
  assert.equal(history.summarize(app.store.read(), "structure.steel.test", "rev1", "2030-01-01").level, 5);
  app.day(223);
  app.answer("B");
  assert.equal(app.summary().previousLevel, 5);
  assert.equal(app.summary().level, 2);
  assert.equal(app.summary("rev2").level, 0);
});

test("all four first ratings take full effect and practice never creates a level", () => {
  const app = boot();
  const answer = app.answer("A");
  for (const [rating, expected] of [[4, 3], [1, 1], [2, 1], [3, 2]]) {
    app.store.rate({ ...answer, answerId: answer.id, rating });
    assert.equal(app.summary().level, expected);
    assert.equal(app.summary().previousLevel, 0);
  }
  const practice = boot();
  practice.store.view("structure.steel.test", "rev1");
  practice.answer("A");
  assert.equal(practice.summary().level, 0);
  assert.deepEqual(clean(history.masteryStats([180, 0, 0, 0, 0, 0])), { total: 180, measured: 0, average: null });
  assert.deepEqual(clean(history.masteryStats([162, 0, 0, 0, 18, 0])), { total: 180, measured: 18, average: 4 });
});

test("first choice is immutable for its attempt and repeated clicks do not count", () => {
  const app = boot();
  const first = app.answer("B", "attempt1");
  const second = app.answer("A", "attempt1");
  assert.equal(first.id, second.id);
  assert.equal(second.choice, "B");
  assert.equal(app.summary().answers.length, 1);
  assert.equal(app.summary().review, true);
});

test("viewing answers does not record an answer and later choices are assisted", () => {
  const app = boot();
  app.store.view("structure.steel.test", "rev1");
  assert.equal(app.summary().answers.length, 0);
  assert.equal(app.summary().unanswered, true);
  assert.equal(app.answer("B").independent, false);
  assert.equal(app.summary().review, false);
  assert.equal(app.summary().wrongStreak, 0);
});

test("retry, page reload, and another tab cannot turn today's disclosure into independent success", () => {
  const app = boot();
  app.answer("B");
  assert.equal(app.answer("A").independent, false);
  const reload = boot({ storage: app.storage, sessionId: "session2" });
  assert.equal(reload.answer("A").independent, false);
  assert.equal(reload.summary().review, true);
  assert.equal(reload.summary().wrongStreak, 1);
  assert.equal(reload.summary().recoveryDays, 0);
});

test("two independent wrong attempts make priority; two later distinct local days clear it", () => {
  const app = boot();
  app.answer("B");
  app.day(7); app.answer("B");
  assert.equal(app.summary().priority, true);
  assert.equal(app.summary().wrongStreak, 2);
  app.day(8); app.answer("A");
  assert.equal(app.summary().priority, true);
  assert.equal(app.summary().improving, true);
  assert.equal(app.summary().review, true);
  assert.equal(app.summary().recoveryDays, 1);
  app.answer("A");
  assert.equal(app.summary().review, true);
  app.day(9); app.answer("A");
  assert.equal(app.summary().review, false);
  assert.equal(app.summary().answers.length, 5);
});

test("a new independent error resets the recovery days", () => {
  const app = boot();
  app.answer("B");
  app.day(7); app.answer("A");
  app.day(8); app.answer("B");
  assert.equal(app.summary().recoveryDays, 0);
  app.day(9); app.answer("A");
  assert.equal(app.summary().review, true);
});

test("assisted errors do not add to an independent error streak", () => {
  const app = boot();
  app.answer("B");
  app.answer("B");
  assert.equal(app.summary().wrongStreak, 1);
  assert.equal(app.summary().priority, false);
});

test("an unknown answer schedules tomorrow without scoring or carrying a wrong streak", () => {
  const app = boot();
  app.answer("B");
  app.day(7);
  const skipped = app.answer(history.UNKNOWN_CHOICE);
  assert.equal(skipped.correct, null);
  assert.equal(skipped.independent, true);
  assert.equal(app.summary().wrongStreak, 0);
  assert.equal(app.summary().review, true);
  assert.equal(app.summary().nextReviewDay, "2026-10-08");
  assert.equal(app.answer("A").independent, false);
  assert.equal(app.summary().latestIndependent.id, skipped.id);
  assert.equal(app.summary().nextReviewDay, "2026-10-08");
  assert.equal(history.parseBackup(app.store.exportBackup()).find(({ id }) => id === skipped.id).correct, null);
  assert.throws(() => history.validateEvent({ ...skipped, correct: false }), /採点データ/);
});

// Day-based reference vectors from ts-fsrs 5.4.2, next_state + next_interval:
// default parameters, enable_short_term=false, enable_fuzz=false, ratings Good/Again.
test("FSRS-6 replays elapsed days, including early reviews, late reviews and a lapse", () => {
  const app = boot();
  for (const [day, choice, stability, difficulty, due] of [
    [6, "A", 2.3065, 2.11810397, "2026-10-08"],
    [7, "A", 7.31530068, 2.11121424, "2026-10-14"],
    [9, "A", 16.12727185, 2.1043314, "2026-10-25"],
    [18, "A", 47.33578119, 2.09745544, "2026-12-04"],
    [32, "A", 92.18293456, 2.09058635, "2027-02-01"],
    [62, "A", 177.22087968, 2.08372413, "2027-05-27"],
    [122, "A", 329.0676699, 2.07686878, "2027-12-25"],
    [123, "B", 5.10082874, 7.38094902, "2027-02-05"],
    [124, "A", 7.06957723, 7.36879644, "2027-02-08"],
    [127, "A", 12.18484163, 7.35665601, "2027-02-16"],
  ]) {
    app.day(day);
    app.answer(choice);
    const state = app.summary();
    assert.equal(state.memory.stability, stability);
    assert.equal(state.memory.difficulty, difficulty);
    assert.equal(state.nextReviewDay, due);
  }
});

test("the four previews and edits use the same pre-answer state (ts-fsrs 5.4.2, no fuzz or short steps)", () => {
  const app = boot();
  app.day(1); app.answer("A");
  app.day(3); app.answer("A");
  app.day(14); app.answer("B");
  app.day(16);
  const answer = app.answer("A");
  const rate = rating => app.store.rate({ ...answer, answerId: answer.id, rating });
  const original = app.summary();
  assert.equal(rate(3), undefined);
  assert.equal(app.store.read().length, 4);
  assert.equal(original.previousMemory.stability, 1.5383372);
  for (const [grade, difficulty, stability, due] of [
    [1, 9.12807478, 0.44298041, "2026-10-17"],
    [2, 8.25407453, 3.54576395, "2026-10-20"],
    [4, 6.50607402, 7.78993274, "2026-10-24"],
    [3, 7.38007427, 4.87625996, "2026-10-21"],
  ]) {
    rate(grade);
    assert.equal(rate(grade), undefined);
    const summary = app.summary();
    assert.equal(summary.ratingByAnswer.get(answer.id).rating, grade);
    assert.deepEqual(clean(history.ratingIntervals(summary)), [1, 4, 5, 8]);
    assert.equal(summary.memory.stability, stability);
    assert.equal(summary.memory.difficulty, difficulty);
    assert.equal(summary.nextReviewDay, due);
    assert.equal(summary.statusLabel, "要復習");
    assert.equal(summary.recoveryDays, grade === 1 ? 0 : 1);
    assert.deepEqual(summary.answers, original.answers);
    assert.equal(summary.correct, 3);
    assert.equal(summary.wrong, 1);
  }
  assert.deepEqual(app.summary().memory, original.memory);
});

test("a lucky guess stays correct but interrupts recovery and survives a history transfer", () => {
  const app = boot();
  app.answer("B");
  app.day(7); app.answer("unknown");
  app.day(8); app.answer("A");
  app.day(9);
  const answer = app.answer("A");
  assert.equal(app.summary().statusLabel, "克服");
  app.store.rate({ ...answer, answerId: answer.id, rating: 1 });
  const reload = boot({ sessionId: "restore" });
  const backup = app.store.exportBackup();
  assert.equal(reload.store.importBackup(backup), 5);
  assert.equal(reload.store.importBackup(backup), 0);
  assert.equal(reload.summary().statusLabel, "苦手");
  assert.equal(reload.summary().guesses, 1);
  assert.equal(reload.summary().correct, 2);
  assert.equal(reload.summary().latest.correct, true);
  assert.equal(reload.summary().independentAnswers.length, 4);
  assert.equal(reload.summary("rev2").memory, null);
  reload.day(10); reload.answer("A");
  assert.equal(reload.summary().statusLabel, "改善中");
  reload.day(11); reload.answer("A");
  assert.equal(reload.summary().statusLabel, "克服");
});

test("only today's independent correct answer can be rated, even after late sync", () => {
  const app = boot();
  const rate = (answer, rating) => app.store.rate({ ...answer, answerId: answer.id, rating });
  assert.throws(() => rate(app.answer("B"), 4), /手応え/);
  app.day(7);
  assert.throws(() => rate(app.answer("unknown"), 3), /手応え/);
  app.day(8);
  const correct = app.answer("A");
  assert.throws(() => rate(correct, 0), /手応え/);
  assert.throws(() => rate(correct, "4"), /手応え/);
  const edit = rate(correct, 4);
  const practice = app.answer("A");
  assert.throws(() => rate(practice, 4), /手応え/);
  assert.throws(() => rate(correct, 2), /手応え/);
  app.day(9);
  const next = app.answer("A");
  app.day(10);
  assert.throws(() => rate(next, 2), /手応え/);
  const replay = events => history.summarize(events, correct.itemId, correct.revision);
  assert.equal(replay([edit]).memory, null);
  assert.equal(replay([edit, correct]).memory.stability, 8.2956);
  assert.equal(replay([correct, { ...edit, revision: "rev2" }]).memory.stability, 2.3065);
  assert.equal(replay([correct, { ...edit, day: next.day }]).memory.stability, 2.3065);
  const view = { ...edit, type: "view", id: "late-view" };
  assert.equal(replay([correct, edit, view]).memory, null);
  assert.equal(replay([correct, edit, view]).ratingByAnswer.size, 0);
});

test("non-consecutive failures, improvement, recovery and relapse use only independent days", () => {
  const app = boot();
  for (const [day, choice, label] of [
    [1, "B", "要復習"], [2, "A", "要復習"], [3, "unknown", "苦手"],
    [4, "A", "改善中"], [5, "A", "克服"], [6, "unknown", "苦手"],
  ]) {
    app.day(day); app.answer(choice);
    const before = app.summary();
    app.answer("A");
    assert.equal(app.summary().statusLabel, label);
    assert.deepEqual(app.summary().memory, before.memory);
    assert.equal(history.matchesFilter(before, "improving"), label === "改善中");
    assert.equal(history.matchesFilter(before, "recovered"), label === "克服");
  }
  assert.equal(app.summary().wrong, 1);
  assert.equal(app.summary().unknown, 2);
  assert.equal(app.summary().correct, 3);
  assert.equal(app.summary("rev2").memory, null);
});

test("a question revision has fresh status without deleting or regrading the past", () => {
  const app = boot();
  app.answer("B");
  const old = app.store.read()[0];
  const fresh = app.summary("rev2");
  assert.equal(fresh.unanswered, true);
  assert.equal(fresh.review, false);
  assert.equal(fresh.oldAnswers.length, 1);
  assert.equal(fresh.hasHistory, true);
  assert.equal(app.answer("A", "new-attempt", "rev2").independent, true);
  assert.deepEqual(clean(app.store.read().find((event) => event.id === old.id)), clean(old));
});

test("two tabs append without overwriting each other's records", () => {
  const first = boot();
  const second = boot({ storage: first.storage, sessionId: "session2" });
  first.answer("B", "tab1-answer");
  second.answer("A", "tab2-answer");
  assert.equal(first.store.read().length, 2);
  assert.equal(second.store.read().length, 2);
  assert.equal(second.summary().independentAnswers.length, 1);
});

test("backup round trips, deduplicates and merges without replacing existing answers", () => {
  const first = boot(); first.answer("B");
  const second = boot({ sessionId: "session2" }); second.answer("A");
  assert.equal(second.store.importBackup(first.store.exportBackup()), 1);
  assert.equal(second.store.importBackup(first.store.exportBackup()), 0);
  assert.equal(second.store.read().length, 2);
  assert.deepEqual(clean(history.parseBackup(second.store.exportBackup())), clean(second.store.read()));
});

test("malformed backups and conflicting duplicate ids cause no writes", () => {
  const app = boot(); app.answer("B");
  const original = app.store.exportBackup();
  const changed = JSON.parse(original);
  changed.events[0].choice = "A"; changed.events[0].correct = true;
  assert.throws(() => app.store.importBackup(JSON.stringify(changed)), /同じ履歴ID/);
  assert.throws(() => app.store.importBackup("{bad"), /JSON/);
  assert.throws(() => app.store.importBackup('{"version":1,"events":[]}'), /バックアップではありません/);
  const invalid = JSON.parse(original); invalid.events[0].correct = true;
  assert.throws(() => app.store.importBackup(JSON.stringify(invalid)), /採点データ/);
  assert.equal(app.store.exportBackup(), original);
});

test("stored corruption fails visibly and is never replaced or deleted", () => {
  const app = boot();
  app.storage.setItem(history.PREFIX + "broken", "{bad");
  assert.throws(() => app.answer("A"), /読み取れません/);
  assert.equal(app.storage.getItem(history.PREFIX + "broken"), "{bad");
  assert.equal(app.storage.length, 1);
});

test("quota failure reports unsaved record and keeps old data", () => {
  const app = boot(); app.answer("B");
  app.storage.setItem = () => { throw new Error("QuotaExceededError"); };
  assert.throws(() => app.answer("A"), /未保存/);
  assert.equal(app.store.read().length, 1);
});

test("local day is retained with its offset, not reconstructed from UTC or another device zone", () => {
  const event = {
    version: 1, type: "answer", id: "e1", itemId: "i1", revision: "r1", sessionId: "s1",
    at: "2026-10-05T15:30:00.000Z", day: "2026-10-06", offsetMinutes: -540,
    attemptId: "a1", choice: "A", correctChoice: "A", correct: true, independent: true,
  };
  assert.equal(history.validateEvent(event).day, "2026-10-06");
  assert.throws(() => history.validateEvent({ ...event, day: "2026-10-05" }), /日時/);
  const app = boot();
  app.at(new Date(2026, 9, 6, 0, 1));
  assert.equal(app.answer("A").day, "2026-10-06");
});

test("simultaneous cross-tab independent flags only count one first exposure per local day", () => {
  const app = boot(); app.answer("B");
  const first = app.store.read()[0];
  const second = { ...first, id: "z-later", at: new Date(Date.parse(first.at) + 1000).toISOString(),
    attemptId: "other", choice: "A", correct: true, independent: true };
  const summary = history.summarize([first, second], first.itemId, first.revision);
  assert.equal(summary.independentAnswers.length, 1);
  assert.equal(summary.review, true);
});

test("a same-millisecond retry with a smaller random id cannot erase the first independent mistake", () => {
  const app = boot(); app.answer("B");
  const first = app.store.read()[0];
  const retry = { ...first, id: "aaa-retry", attemptId: "retry-attempt", choice: "A", correct: true, independent: false };
  const summary = history.summarize([retry, first], first.itemId, first.revision);
  assert.equal(summary.independentAnswers.length, 1);
  assert.equal(summary.review, true);
  assert.equal(summary.latest.id, "aaa-retry");
});

test("a backup cannot add a second answer record for one attempt under another event id", () => {
  const app = boot(); app.answer("B");
  const before = app.store.exportBackup();
  const backup = JSON.parse(before);
  backup.events[0].id = "copied-id";
  assert.throws(() => app.store.importBackup(JSON.stringify(backup)), /同じ回答試行/);
  assert.equal(app.store.exportBackup(), before);
});

test("a partly completed import preserves existing and successfully added entries on quota error", () => {
  const source = boot();
  source.answer("B"); source.day(7); source.answer("A");
  const target = boot({ sessionId: "target" });
  target.answer("B");
  const write = target.storage.setItem.bind(target.storage);
  let writes = 0;
  target.storage.setItem = (key, value) => {
    if (++writes > 1) throw new Error("QuotaExceededError");
    write(key, value);
  };
  assert.throws(() => target.store.importBackup(source.store.exportBackup()), /1件を追加した時点/);
  assert.equal(target.store.read().length, 2);
  assert.equal(target.store.read().some((event) => event.sessionId === "target"), true);
});

test("review filter predicates distinguish unanswered, review, priority and old history", () => {
  const app = boot();
  assert.equal(history.matchesFilter(app.summary(), "unanswered"), true);
  app.answer("B");
  assert.equal(history.matchesFilter(app.summary(), "review"), true);
  assert.equal(history.matchesFilter(app.summary(), "priority"), false);
  assert.equal(history.matchesFilter(app.summary(), "history"), true);
  assert.equal(history.matchesFilter(app.summary("rev2"), "history"), true);
  assert.equal(history.matchesFilter(app.summary("rev2"), "review"), false);
});
