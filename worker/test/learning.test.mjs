import assert from "node:assert/strict";
import test from "node:test";
import { createWorker } from "../src/index.ts";
import { googleMock } from "./mock-google.mjs";

const origin = "https://staging.example.invalid";
const firstId = "a4105c42-1a29-40b6-9df9-a32cb55c8801";
const secondId = "a4105c42-1a29-40b6-9df9-a32cb55c8802";
const thirdId = "a4105c42-1a29-40b6-9df9-a32cb55c8803";

export function attempt(overrides = {}) {
  return {
    eventId: firstId, questionId: "question-sample", questionRevision: 2, mode: "practice",
    selectedChoiceId: "true", confidence: "unsure", elapsedMs: 1200, answeredAt: "2021-01-04T12:00:00Z", ...overrides,
  };
}

async function setup(options) {
  const google = await googleMock(options);
  const worker = createWorker(google.fetch);
  const token = await google.sign();
  const request = (endpoint, { body, method = "GET", auth = token, requestOrigin = origin, env = google.env } = {}) =>
    worker.fetch(new Request(`${origin}/api/v1/${endpoint}`, {
      method, headers: {
        ...(auth && { Authorization: `Bearer ${auth}` }),
        Origin: requestOrigin,
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    }), env);
  const send = (events, options = {}) => request("attempts:sync", { method: "POST", body: { events }, ...options });
  return { google, request, send };
}

test("server grades by revision and sorts deduplicated attempts by occurrence time", async () => {
  const { google, request, send } = await setup();
  const lateArrival = attempt({ eventId: secondId, questionRevision: 1, answeredAt: "2019-04-01T00:00:00Z", selectedChoiceId: "false", elapsedMs: null });
  const posted = await send([attempt(), attempt(), lateArrival]);
  assert.equal(posted.status, 200);
  const { results } = await posted.json();
  assert.deepEqual(results.map(({ status, isCorrect }) => [status, isCorrect]), [["accepted", true], ["duplicate", true], ["accepted", false]]);
  assert.equal(google.writes.length, 1);
  assert.equal(google.writes[0].values.length, 2);
  assert.deepEqual(google.writes[0].values[0].slice(1, 12),
    ["owner", "question-sample", 2, "structure.steel.sample", "practice", "true", "true", true, "unsure", 1200, "2021-01-04T12:00:00.000Z"]);
  const data = await request("state");
  assert.equal(data.headers.get("Cache-Control"), "private, no-store");
  const state = await data.json();
  assert.deepEqual(state.attempts.map((row) => row.eventId), [secondId, firstId]);
  assert.equal(state.attempts[0].elapsedMs, null);
  assert.equal(state.settings.dailyMinutes, 30);
});

test("rejects untrusted fields, invalid revisions and future times without appending rows", async () => {
  const { google, send } = await setup();
  const { results } = await (await send([
    attempt({ userId: "anonymous" }), attempt({ isCorrect: true }), attempt({ questionRevision: 4 }),
    attempt({ questionRevision: 1 }), attempt({ questionId: "missing" }),
    attempt({ answeredAt: new Date(Date.now() + 360_000).toISOString() }), attempt({ confidence: "invalid" }),
  ].map((event, index) => ({ ...event, eventId: `${firstId.slice(0, -1)}${index}` })))).json();
  assert.deepEqual(results.map((entry) => entry.reason), ["invalid_event", "invalid_event", "invalid_revision", "invalid_revision", "unknown_question", "timestamp_in_future", "invalid_event"]);
  assert.equal(google.writes.length, 0);
});

test("write timeout after commit is safely retried with the original event ID", async () => {
  const { google, request, send } = await setup({ appendOutcomes: ["timeout"] });
  assert.equal((await send([attempt()])).status, 503);
  const { results } = await (await send([attempt()])).json();
  assert.equal(results[0].status, "duplicate");
  const conflict = await (await send([attempt({ confidence: "guess" })])).json();
  assert.equal(conflict.results[0].reason, "event_id_conflict");
  assert.equal(google.writes.length, 1);
  assert.equal((await (await request("state")).json()).attempts.length, 1);
});

test("parallel competing appends yield one canonical answer and indicate a conflict", async () => {
  let arrivals = 0;
  let ready;
  const both = new Promise((resolve) => { ready = resolve; });
  const { google, request, send } = await setup({ beforeAppend: async () => { if (++arrivals === 2) ready(); await both; } });
  const outcomes = await Promise.all([send([attempt()]), send([attempt({ selectedChoiceId: "false" })])]);
  const results = await Promise.all(outcomes.map((response) => response.json()));
  assert.deepEqual(results.map((data) => data.results[0].status).sort(), ["accepted", "rejected"]);
  assert.equal(results.find(({ results }) => results[0].status === "rejected").results[0].reason, "event_id_conflict");
  assert.equal(google.learning.Attempts.length, 3);
  assert.equal((await (await request("state")).json()).attempts.length, 1);
});

test("Sheets rate limit preserves Retry-After and never writes before retry", async () => {
  const { google, send } = await setup({ appendOutcomes: ["throttled"] });
  const res = await send([attempt()]);
  assert.equal(res.status, 503);
  assert.equal(res.headers.get("Retry-After"), "2");
  assert.equal(google.learning.Attempts.length, 1);
  assert.equal((await (await send([attempt()])).json()).results[0].status, "accepted");
});

test("lesson completion and settings use separate Learning tabs with mixed titles", async () => {
  const { google, request } = await setup({ japaneseTabs: ["Settings"] });
  const event = { eventId: thirdId, lessonId: "lesson-sample", lessonRevision: 1, eventType: "completed", occurredAt: "2021-01-02T03:00:00Z" };
  const send = () => request("lesson-events:sync", { method: "POST", body: { events: [event] } });
  assert.equal((await (await send()).json()).results[0].status, "accepted");
  assert.equal((await (await send()).json()).results[0].status, "duplicate");
  const invalid = await request("settings", { method: "PUT", body: { dailyMinutes: 15, targetExamDate: "2027-02-30" } });
  assert.equal(invalid.status, 400);
  const changed = await request("settings", { method: "PUT", body: { dailyMinutes: 15, targetExamDate: "2027-05-16" } });
  assert.equal(changed.status, 200);
  const state = await changed.json();
  assert.deepEqual([state.settings.dailyMinutes, state.settings.targetExamDate, state.settings.timezone], [15, "2027-05-16", "Asia/Tokyo"]);
  assert.equal(state.lessonEvents[0].eventId, thirdId);
  assert.deepEqual(google.writes.map(({ range }) => range), ["LessonEvents!A:G:append", "Settings!A2:E2"]);
});

test("a shared spreadsheet with Japanese tab titles serves the catalog and persists answers", async () => {
  const japaneseTabs = ["Meta", "Topics", "Lessons", "Questions", "Sources", "Settings", "Attempts", "LessonEvents", "SteelJournal"];
  const { google, request, send } = await setup({ sharedSpreadsheet: true, japaneseTabs });
  assert.equal(google.env.CATALOG_SPREADSHEET_ID, google.env.LEARNING_SPREADSHEET_ID);
  const catalog = await request("catalog");
  assert.equal(catalog.status, 200);
  assert.equal((await catalog.json()).catalogVersion, "fixture-1");
  const synced = await send([attempt()]);
  assert.equal(synced.status, 200);
  assert.equal((await synced.json()).results[0].status, "accepted");
  const state = await request("state");
  assert.equal(state.status, 200);
  assert.deepEqual((await state.json()).attempts.map(({ eventId }) => eventId), [firstId]);
  assert.equal((await request("daily-plan")).status, 200);
  assert.equal((await request("steel/state")).status, 200);
  assert.deepEqual(google.writes.map(({ range }) => range), ["Attempts!A:M:append"]);
});

test("refuses cross-origin, unauthenticated, oversized and misconfigured writes", async () => {
  const { google, send, request } = await setup();
  assert.equal((await send([attempt()], { auth: "" })).status, 401);
  assert.equal((await send([attempt()], { requestOrigin: "https://untrusted.example.invalid" })).status, 403);
  assert.equal((await send([attempt()], { env: { ...google.env, ALLOWED_ORIGINS: "https://elsewhere.example.invalid" } })).status, 403);
  assert.equal((await send(new Array(51).fill(attempt()))).status, 400);
  assert.equal((await request("attempts:sync", { method: "POST", body: " ".repeat(262145) })).status, 413);
  assert.equal((await send([attempt()], { env: { ...google.env, LEARNING_SPREADSHEET_ID: "" } })).status, 503);
  assert.equal(google.writes.length, 0);
});
