import assert from "node:assert/strict";
import test from "node:test";
import { DAY, dailyPlan, deriveLearning, diagnosticQuestions, jstDay } from "../../principle_catalog/static/adaptive-learning.js";
import { createWorker } from "../src/index.ts";
import { googleMock } from "./mock-google.mjs";

const now = Date.parse("2026-11-29T15:00:00.000Z");
const topic = (topicId, prerequisiteIds = [], examWeight = 3) => ({ topicId, prerequisiteIds, examWeight });
const question = (questionId, topicId = "basics", revision = 2) => ({ questionId, topicId, revision });
const lesson = (lessonId, topicId, estimatedMinutes, revision = 1) => ({ lessonId, topicId, estimatedMinutes, revision });
const attempt = (questionId, ageMs, fields = {}) => ({
  eventId: `${questionId}-${ageMs}`, questionId, questionRevision: 2, isCorrect: true, confidence: "certain",
  elapsedMs: null, answeredAt: new Date(now - ageMs).toISOString(), ...fields,
});
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.00001, `${actual} differs from ${expected}`);

test("diagnostic draws at most 20 questions, balances topics and ignores input order", () => {
  const candidates = ["a", "b", "c", "d"].flatMap((topic) =>
    Array.from({ length: 15 }, (_, i) => question(`${topic}-${i}`, topic)));
  const selection = diagnosticQuestions(candidates);
  assert.equal(selection.length, 20);
  assert.equal(new Set(selection.map((item) => item.questionId)).size, 20);
  assert.deepEqual(Object.values(Object.groupBy(selection, (item) => item.topicId)).map((items) => items.length), [5, 5, 5, 5]);
  assert.deepEqual(selection, diagnosticQuestions([...candidates].reverse()));
  assert.equal(diagnosticQuestions(candidates.slice(0, 7)).length, 7);
  assert.deepEqual(diagnosticQuestions([]), []);
});

test("mastery normalizes recent weights, coverage excludes old editions and accuracy uses all current attempts", () => {
  const catalog = { topics: [topic("basics"), topic("empty"), topic("unknown")],
    questions: [question("a"), question("b"), question("c", "unknown")], lessons: [] };
  const answers = [
    attempt("a", 1, { confidence: "unsure" }), attempt("a", 2, { confidence: "guess" }),
    attempt("a", 3), attempt("a", 4, { isCorrect: false }), attempt("b", 1, { isCorrect: false }),
    attempt("c", 1, { questionRevision: 1 }),
  ];
  const derived = deriveLearning(catalog, answers, now);
  assert.deepEqual(derived.mastery.map((row) => [row.topicId, row.coverage, row.attempts, row.accuracy, row.misconceptions]),
    [["basics", 1, 5, 0.6, 1], ["empty", null, 0, null, 0], ["unknown", 0, 0, null, 0]]);
  close(derived.mastery[0].mastery, (0.6 * 0.6 + 0.3 * 0.3 + 0.1) / 2 * 100);
  assert.equal(derived.mastery[1].mastery, null);
  assert.equal(derived.mastery[2].mastery, null);
  assert.deepEqual(derived.reviewQueue.map((row) => row.questionId), ["b", "a"]);
  assert.deepEqual(derived, deriveLearning(catalog, [...answers].reverse(), now));

  const partial = deriveLearning(catalog, answers.slice(0, 1), now).mastery[0];
  close(partial.mastery, 60);
  assert.equal(partial.coverage, 0.5);
});

test("review replays late arrivals, tracks a confident error and changes at the precise due instant", () => {
  const catalog = { topics: [topic("basics")], lessons: [], questions: [question("a"), question("b"), question("c")] };
  const answers = [
    attempt("a", 600_000, { isCorrect: false }), attempt("a", DAY),
    attempt("b", DAY, { confidence: "guess" }), attempt("c", 5 * DAY), attempt("c", 6 * DAY),
  ];
  const reviews = new Map(deriveLearning(catalog, answers, now).reviewQueue.map((row) => [row.questionId, row]));
  assert.equal(reviews.get("a").dueAt, new Date(now).toISOString());
  assert.equal(reviews.get("a").due, true);
  assert.equal(reviews.get("a").misconception, true);
  assert.equal(reviews.get("a").streak, 0);
  assert.equal(reviews.get("b").streak, 0);
  assert.equal(reviews.get("b").dueAt, new Date(now).toISOString());
  assert.equal(reviews.get("c").dueAt, new Date(now - 2 * DAY).toISOString());
  assert.equal(deriveLearning(catalog, answers, now - 1).reviewQueue.find((row) => row.questionId === "a").due, false);

  for (const [length, interval] of [[1, 1], [2, 3], [3, 7], [4, 14], [5, 30], [8, 30]]) {
    const streak = Array.from({ length }, (_, i) => attempt("a", i * DAY));
    const [row] = deriveLearning(catalog, streak, now).reviewQueue;
    assert.equal(row.streak, length);
    assert.equal(row.dueAt, new Date(now + interval * DAY).toISOString());
  }
});

test("daily plan respects all budgets, prefers due review, orders prerequisite lessons and excludes finished work", () => {
  const catalog = {
    topics: [topic("advanced", ["fundamental"], 5), topic("fundamental", ["basics"]), topic("basics")],
    questions: [question("due", "advanced"), question("new", "advanced"), question("future", "advanced")],
    lessons: [lesson("advanced-lesson", "advanced", 6), lesson("fundamental-lesson", "fundamental", 3), lesson("basics-lesson", "basics", 3)],
  };
  const history = [attempt("due", DAY, { isCorrect: false, elapsedMs: 180_000 }),
    attempt("due", 2 * DAY, { elapsedMs: 60_000 }), attempt("future", 1000)];
  const progress = deriveLearning(catalog, history, now);
  const done = [{ lessonId: "fundamental-lesson", lessonRevision: 1 }];
  for (const minutes of [5, 15, 30, 60]) {
    const plan = dailyPlan(catalog, progress, done, minutes);
    assert.ok(plan.estimatedMinutes <= minutes);
    assert.equal(plan.overBudget, false);
    assert.ok(plan.items.some((row) => row.id === "due" && row.minutes === 2));
    assert.ok(plan.items.every((row) => !["fundamental-lesson", "future"].includes(row.id)));
    assert.deepEqual(plan.items.find((row) => row.id === "due").prerequisiteTopicIds, ["basics", "fundamental"]);
    if (minutes === 5) assert.equal(plan.items[0].id, "due");
    if (minutes >= 15) {
      const order = plan.items.map((row) => row.id);
      assert.ok(order.includes("advanced-lesson"));
      assert.ok(order.indexOf("basics-lesson") < order.indexOf("advanced-lesson"));
    }
  }
});

test("allocation fills unused shares, resolves ties by identifiers and handles no fitting candidate", () => {
  const catalog = { topics: [topic("z"), topic("a")], lessons: [lesson("long", "z", 10)],
    questions: [question("c", "z"), question("b", "a"), question("a", "a")] };
  const progress = deriveLearning(catalog, [], now);
  const plan = dailyPlan(catalog, progress, [], 5);
  assert.deepEqual(plan.items.map((item) => item.id), ["a", "b"]);
  const onlyLesson = { ...catalog, questions: [] };
  const over = dailyPlan(onlyLesson, deriveLearning(onlyLesson, [], now), [], 5);
  assert.deepEqual([over.estimatedMinutes, over.items[0].id, over.overBudget], [10, "long", true]);
  const empty = dailyPlan(onlyLesson, deriveLearning(onlyLesson, [], now), [{ lessonId: "long", lessonRevision: 1 }], 5);
  assert.deepEqual([empty.estimatedMinutes, empty.items.length, empty.overBudget], [0, 0, false]);
});

test("daily activity uses the JST midnight boundary and counts only measured answering time", () => {
  const catalog = { topics: [], lessons: [], questions: [] };
  const rows = [attempt("legacy", 1, { elapsedMs: 1300 }), attempt("legacy", 0)];
  const stats = deriveLearning(catalog, rows, now);
  assert.equal(jstDay(now - 1), "2026-11-29");
  assert.equal(jstDay(now), "2026-11-30");
  assert.deepEqual(stats.activity.slice(-2), [
    { day: "2026-11-29", attempts: 1, timedAttempts: 1, elapsedMs: 1300 },
    { day: "2026-11-30", attempts: 1, timedAttempts: 0, elapsedMs: 0 },
  ]);
});

test("worker serves private derived state and validates daily plan minutes before reading Sheets", async () => {
  const google = await googleMock();
  const worker = createWorker(google.fetch);
  const token = await google.sign();
  const request = (path, authorization = token) => worker.fetch(new Request(`https://staging.example.invalid/api/v1/${path}`,
    { headers: authorization ? { Authorization: `Bearer ${authorization}` } : {} }), google.env);
  assert.equal((await request("daily-plan", null)).status, 401);
  for (const invalid of ["0", "5.0", "45", "", "5&minutes=5"]) {
    assert.equal((await request(`daily-plan?minutes=${invalid}`)).status, 400);
  }
  assert.equal(google.counters.sheets, 0);
  const state = await (await request("state")).json();
  assert.equal(state.algorithmVersion, 1);
  assert.equal(state.catalogVersion, "fixture-1");
  assert.equal(state.mastery[0].mastery, null);
  assert.deepEqual(state.reviewQueue, []);
  for (const budget of [5, 15, 30, 60, undefined]) {
    const response = await request(budget === undefined ? "daily-plan" : `daily-plan?minutes=${budget}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    const plan = await response.json();
    assert.equal(plan.minutes, budget ?? 30);
    assert.equal(plan.estimatedMinutes, 5);
    assert.equal(plan.date, jstDay(Date.parse(plan.serverTime)));
    assert.equal(plan.algorithmVersion, state.algorithmVersion);
    assert.deepEqual(new Map(plan.items.map(({ id, revision }) => [id, revision])), new Map([["lesson-sample", 1], ["question-sample", 2]]));
  }
  assert.equal(google.counters.sheets, 1);
  assert.equal(google.writes.length, 0);
});
