import assert from "node:assert/strict";
import test from "node:test";
import { jstDay, projectJournal, SESSION_KEY, TIER_KEY } from "../../principle_catalog/static/steel-journal.js";
import { createWorker } from "../src/index.ts";
import { googleMock } from "./mock-google.mjs";

const at = "2026-11-29T15:00:00.000Z";
const note = "architect-steel-notes:v1:item:Q1";
const favorite = "architect-steel-favorites:v1:item:Q1";
const historyKey = "architect-steel-history:v1:event:legacy-answer";
const operation = (id, key, value, parents = [], when = at) => ({ id, key, value, parents, at: when });
const session = (done = [], createdAt = at) => JSON.stringify({
  version: 1, createdAt, day: "2026-11-30", tier: 1, mode: "mixed", index: done.includes("Q1") ? 1 : 0,
  items: [{ itemId: "Q1", revision: "v1", kind: "new" }, { itemId: "Q2", revision: "v1", kind: "review" },
    { itemId: "Q3", revision: "v1", kind: "new" }], done,
});

async function fixture(options) {
  const google = await googleMock(options);
  const worker = createWorker(google.fetch);
  const credential = await google.sign();
  function request(path, { token = credential, operations, origin } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (origin) headers.Origin = origin;
    if (operations) headers["Content-Type"] = "application/json";
    return worker.fetch(new Request(`https://fixture.invalid${path}`, {
      headers, method: operations ? "POST" : "GET", body: operations && JSON.stringify({ operations }),
    }), google.env);
  }
  return { google, request, state: () => request("/api/v1/steel/state"), sync: (operations) => request("/api/v1/steel/sync", { operations }) };
}

test("steel state is private, verifies the owner and redirects the retired learning screen", async () => {
  const { google, request, state } = await fixture();
  assert.equal((await request("/api/v1/steel/state", { token: null })).status, 401);
  assert.equal((await request("/api/v1/steel/state", { token: await google.sign({ claims: { sub: "another-account" } }) })).status, 403);
  assert.equal((await request("/api/v1/steel/sync", { origin: "https://elsewhere.invalid", operations: [operation("s", TIER_KEY, "2")] })).status, 403);
  assert.equal(google.writes.length, 0);
  for (const path of ["/learning", "/learning/"]) {
    const response = await request(path);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("Location"), "/");
  }
  const response = await state();
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual((await response.json()).operations, []);
});

test("lost append acknowledgement is retryable and preserves legacy date, revision and worksheet values", async () => {
  const { google, state, sync } = await fixture({ appendOutcomes: ["timeout"], japaneseTabs: ["SteelJournal"] });
  const old = { version: 1, type: "answer", itemId: "Q1", revision: "old-revision", at,
    day: "2026-11-29", offsetMinutes: 0, sessionId: "legacy-session", id: "legacy-answer", attemptId: "legacy-attempt",
    choice: "A", correctChoice: "B", correct: false, independent: true };
  const skipped = { ...old, id: "skipped-answer", itemId: "Q2", revision: "v1", attemptId: "skipped-attempt",
    day: "2026-11-30", offsetMinutes: -540, choice: "unknown", correct: null };
  const skippedKey = historyKey.replace(old.id, skipped.id);
  const batch = [operation("import-answer", historyKey, JSON.stringify(old)), { ...operation("note-a", note, "=memo"), revision: "v1" },
    operation("favorite-a", favorite, "false"), operation("tier-a", TIER_KEY, "3"), operation("set-a", SESSION_KEY, session(["Q1"])),
    operation("import-skipped", skippedKey, JSON.stringify(skipped))];
  assert.equal((await sync(batch)).status, 503);
  const replay = await sync(batch);
  assert.equal(replay.status, 200);
  assert.deepEqual((await replay.json()).acknowledged, batch.map(({ id }) => id));
  const { operations } = await (await state()).json();
  assert.equal(operations.length, batch.length);
  assert.equal(google.writes.length, 1);
  const projection = projectJournal(operations);
  assert.deepEqual(JSON.parse(projection.values.get(historyKey)), old);
  assert.deepEqual(JSON.parse(projection.values.get(skippedKey)), skipped);
  assert.equal(projection.values.get(note), "=memo");
  assert.equal(projection.values.get(favorite), "false");
  assert.equal(projection.values.get(TIER_KEY), "3");
  assert.deepEqual(JSON.parse(projection.values.get(SESSION_KEY)).done, ["Q1"]);
  assert.deepEqual(google.steel[1].slice(2, 10), ["answer", "Q1", "old-revision", at, "2026-11-29", "A", false, true]);
  assert.deepEqual(google.steel[2].slice(2, 5), ["note", "Q1", "v1"]);
  assert.deepEqual(google.steel.at(-1).slice(2, 10), ["answer", "Q2", "v1", at, "2026-11-30", "unknown", "", true]);
  assert.equal((await sync([operation("delete-note", note, null, ["note-a"])])).status, 200);
  assert.equal(projectJournal((await (await state()).json()).operations).values.has(note), false);
  assert.equal((await sync([operation("invalid", favorite, "true", ["tier-a"])])).status, 400);
});

test("concurrent notes and sets retain both values and only explicit resolution replaces their heads", async () => {
  const { sync, state } = await fixture();
  assert.equal((await sync([operation("root-note", note, "original"), operation("root-set", SESSION_KEY, session())])).status, 200);
  await sync([operation("note-a", note, "PC", ["root-note"]), operation("set-a", SESSION_KEY, session(["Q1"]), ["root-set"]),
    operation("favorite-a", favorite, "true")]);
  await sync([operation("note-b", note, "phone", ["root-note"]), operation("set-b", SESSION_KEY, session(["Q2"]), ["root-set"]),
    operation("favorite-b", favorite, "false", [], "2026-11-29T15:00:01.000Z")]);
  let projection = projectJournal((await (await state()).json()).operations);
  assert.deepEqual(JSON.parse(projection.values.get(SESSION_KEY)).done, ["Q1", "Q2"]);
  assert.equal(JSON.parse(projection.values.get(SESSION_KEY)).index, 2);
  assert.deepEqual(projection.conflicts.get(note).map(({ value }) => value), ["PC", "phone"]);
  assert.equal(projection.values.get(favorite), "false");
  await sync([operation("set-other", SESSION_KEY, session([], "2026-11-29T15:01:00.000Z")),
    operation("note-picked", note, "phone", ["note-a", "note-b"])]);
  projection = projectJournal((await (await state()).json()).operations);
  assert.equal(projection.conflicts.get(SESSION_KEY).length, 2);
  assert.equal(projection.values.get(note), "phone");
  assert.equal(projection.conflicts.has(note), false);
  const parents = projection.parents.get(SESSION_KEY);
  await sync([operation("set-picked", SESSION_KEY, session(["Q1", "Q2"]), parents)]);
  projection = projectJournal((await (await state()).json()).operations);
  assert.equal(projection.conflicts.size, 0);
  assert.deepEqual(JSON.parse(projection.values.get(SESSION_KEY)).done, ["Q1", "Q2"]);
});

test("Japan study day crosses midnight regardless of host timezone", () => {
  assert.equal(jstDay(new Date("2026-11-29T14:59:59.999Z")), "2026-11-29");
  assert.equal(jstDay(new Date(at)), "2026-11-30");
});

test("chapter sets and tiers sync independently alongside the original steel keys", async () => {
  const { sync, state } = await fixture();
  const rcKey = "architect-structure-study-session:v1:rc";
  const rcTier = "architect-structure-tier:v1:rc";
  const rc = JSON.stringify({ ...JSON.parse(session()),
    items: [{ itemId: "structure.rc.beam-flexure-shear", revision: "v1", kind: "new" }] });
  assert.equal((await sync([
    operation("steel-set", SESSION_KEY, session(["Q1"])), operation("steel-tier", TIER_KEY, "2"),
    operation("rc-set", rcKey, rc), operation("rc-tier", rcTier, "1"),
  ])).status, 200);
  const projection = projectJournal((await (await state()).json()).operations);
  assert.equal(projection.conflicts.size, 0);
  assert.equal(projection.values.get(SESSION_KEY), session(["Q1"]));
  assert.equal(projection.values.get(TIER_KEY), "2");
  assert.equal(projection.values.get(rcKey), rc);
  assert.equal(projection.values.get(rcTier), "1");
  assert.equal((await sync([operation("foreign-item", rcKey, session(), ["rc-set"])])).status, 400);
  assert.equal((await sync([operation("foreign-parent", rcKey, rc, ["steel-set"])])).status, 400);
});
