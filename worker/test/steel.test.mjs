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
  const { google, state, sync } = await fixture({ appendOutcomes: ["timeout"] });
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

test("two concurrent syncs acknowledge one shared operation and save both distinct edits", async () => {
  const { google, sync, state } = await fixture();
  const shared = operation("one", note, "shared");
  const responses = await Promise.all([
    sync([shared, operation("star", favorite, "true")]),
    sync([shared, operation("scope", TIER_KEY, "2")]),
  ]);
  for (const [i, response] of responses.entries()) {
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).acknowledged, ["one", i ? "scope" : "star"]);
  }
  assert.deepEqual(google.steel.slice(1).map(row => row[1]).sort(), ["one", "scope", "star"]);
  assert.equal((await (await state()).json()).operations.length, 3);
});

test("identical progress from two tabs coalesces, and the offline child and its retry keep the stored parent", async () => {
  const { google, sync, state } = await fixture();
  const first = operation("first", SESSION_KEY, session());
  const copy = { ...first, id: "copy", at: "2026-11-29T15:00:00.019Z" };
  const child = operation("continued", SESSION_KEY, session(["Q1"]), ["copy", "first"]);
  assert.equal((await sync([first])).status, 200);
  const response = await sync([copy, child]);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).acknowledged, ["copy", "continued"]);
  assert.equal((await sync([copy, child])).status, 200);
  assert.equal((await sync([{ ...child, parents: [] }])).status, 400);
  assert.equal((await sync([{ ...copy, value: child.value }])).status, 400);
  assert.equal((await sync([operation("copy", note, "unrelated")])).status, 400);
  const later = operation("later", SESSION_KEY, first.value, ["continued"]);
  assert.equal((await sync([later])).status, 200);
  const { operations } = await (await state()).json();
  assert.deepEqual(operations.map(op => [op.id, op.parents]), [
    ["first", []], ["continued", ["first"]], ["later", ["continued"]],
  ]);
  assert.equal(projectJournal(operations).values.get(SESSION_KEY), first.value);
  assert.equal(google.steel.length, 4);
});

test("legacy duplicate rows remain addressable and parent order does not create a new session", async () => {
  const { google, sync, state } = await fixture();
  const root = operation("old-a", SESSION_KEY, session());
  await sync([root]);
  const copy = [...google.steel[1]];
  copy[1] = "old-b";
  google.steel.push(copy);
  const original = structuredClone(google.steel);
  const first = operation("new-a", SESSION_KEY, session(["Q1"]), ["old-a", "old-b"]);
  const duplicate = { ...first, id: "new-b", parents: ["old-b", "old-a"] };
  const branch = { ...first, id: "branch", parents: ["old-b"] };
  assert.equal((await sync([first, duplicate, branch])).status, 200);
  assert.deepEqual(google.steel.slice(0, 3), original);
  const { operations } = await (await state()).json();
  assert.deepEqual(operations.map(op => op.id), ["old-a", "old-b", "new-a", "branch"]);
  assert.deepEqual(projectJournal(operations).parents.get(SESSION_KEY), ["branch", "new-a"]);
});

test("a rejected batch publishes no alias and a lost append reply can be retried", async () => {
  const outcomes = ["throttled", "timeout"];
  const { google, sync } = await fixture({ appendOutcomes: outcomes });
  const first = operation("one", SESSION_KEY, session());
  const copy = { ...first, id: "two" };
  const child = operation("child", SESSION_KEY, session(["Q1"]), ["two"]);
  assert.equal((await sync([first, copy])).status, 503);
  assert.equal(google.steel.length, 1);
  assert.equal((await sync([first, copy, child])).status, 503);
  assert.equal((await sync([copy, child])).status, 200);
  assert.equal(google.steel.length, 3);
  assert.deepEqual(JSON.parse(google.steel[2][14]), ["one"]);
});

test("a simultaneous edit cannot reuse an operation ID with a different value", async () => {
  const { google, sync } = await fixture();
  const results = await Promise.all(["first", "second"].map(value => sync([operation("same", note, value)])));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 400]);
  assert.equal(google.steel.length, 2);
  assert.equal((await sync([operation("next", note, "third", ["same"])])).status, 200);
});

test("an 8 MiB journal of long notes still loads, accepts a child and deduplicates retries", async () => {
  const { google, state, sync } = await fixture();
  const text = "字".repeat(49_000);
  assert.equal((await sync([operation("n0", note, text)])).status, 200);
  for (let i = 1; i < 60; i++) {
    const row = [...google.steel[1]];
    row[1] = "n" + i;
    row[14] = JSON.stringify(["n" + (i - 1)]);
    google.steel.push(row);
  }
  assert.ok(Buffer.byteLength(JSON.stringify(google.steel)) > 8 * 1024 * 1024);
  const loaded = await state();
  assert.equal(loaded.status, 200);
  assert.equal((await loaded.json()).operations.length, 60);
  const batch = [operation("n0", note, text), operation("n60", note, "最新版", ["n59"])];
  for (let i = 0; i < 2; i++) {
    const response = await sync(batch);
    assert.equal(response.status, 200);
    const { operations, acknowledged } = await response.json();
    assert.deepEqual(acknowledged, ["n0", "n60"]);
    assert.equal(projectJournal(operations).values.get(note), "最新版");
  }
  assert.equal(google.steel.length, 62);
});

test("a failed later page stops sync, and empty pages do not hide a legacy journal's last row", async () => {
  const journalStatuses = [];
  const { google, state, sync } = await fixture({ journalStatuses });
  assert.equal((await sync([operation("start", note, "開始")])).status, 200);
  const last = [...google.steel[1]];
  last[1] = "end";
  last[11] = "末尾";
  last[14] = '["start"]';
  while (google.steel.length < 4000) google.steel.push([]);
  google.steel.push(last);
  journalStatuses.push(200, 429);
  const batch = [operation("next", note, "次", ["end"])];
  const failed = await sync(batch);
  assert.equal(failed.status, 503);
  assert.equal(failed.headers.get("Retry-After"), "3");
  assert.equal(google.writes.length, 1);
  last[14] = "invalid parent data";
  assert.equal((await sync(batch)).status, 502);
  assert.equal(google.writes.length, 1);
  last[14] = '["start"]';
  assert.equal((await sync(batch)).status, 200);
  const { operations } = await (await state()).json();
  assert.deepEqual(operations.map(({ id }) => id), ["start", "end", "next"]);
  assert.equal(projectJournal(operations).conflicts.size, 0);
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

test("read and append use the same journal title without any other worksheets", async () => {
  for (const journalTitle of ["学習記録", "SteelJournal"]) {
    const { google, sync, state } = await fixture({ journalTitle });
    assert.equal((await sync([operation("op", note, "memo")])).status, 200);
    assert.deepEqual(google.writes.map(w => w.range), [journalTitle + "!A:O:append"]);
    assert.deepEqual((await (await state()).json()).operations.map(op => op.value), ["memo"]);
  }
});

test("journal writes reject unauthenticated, malformed, oversized and misconfigured requests", async () => {
  const { google, request, sync } = await fixture();
  const batch = [operation("op", note, "memo")];
  assert.equal((await request("/api/v1/steel/sync", { operations: batch, origin: "https://fixture.invalid", token: null })).status, 401);
  assert.equal((await sync(Array(41).fill(batch[0]))).status, 400);
  assert.equal((await sync([operation("big", note, "a".repeat(256 * 1024))])).status, 413);
  google.env.ALLOWED_ORIGINS = "https://elsewhere.invalid";
  assert.equal((await request("/api/v1/steel/sync", { operations: batch, origin: "https://fixture.invalid" })).status, 403);
  google.env.LEARNING_SPREADSHEET_ID = "";
  assert.equal((await sync(batch)).status, 503);
  assert.equal(google.writes.length, 0);
});

test("throttled appends preserve Retry-After and can be retried", async () => {
  const { google, sync } = await fixture({ appendOutcomes: ["throttled"] });
  const batch = [operation("op", note, "memo")];
  const response = await sync(batch);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Retry-After"), "2");
  assert.equal(google.steel.length, 1);
  assert.equal((await sync(batch)).status, 200);
  assert.equal(google.steel.length, 2);
});

test("subject journals fail closed and reject misrouted batches without a partial append", async () => {
  const { google, request, sync, state } = await fixture();
  const send = (...operations) => request("/api/v1/construction/sync", { operations });
  const tier = operation("c-tier", "architect-structure-tier:v1:construction-planning", "2");
  const memo = operation("c-memo", "architect-steel-notes:v1:item:construction.planning.test", "施工");
  const regular = operation("s-tier", TIER_KEY, "3");
  assert.equal((await send(tier, regular)).status, 400);
  assert.equal((await sync([regular, memo])).status, 400);
  assert.equal(google.writes.length, 0);
  assert.equal((await send(tier, memo)).status, 200);
  assert.equal(google.construction.length, 3);
  assert.deepEqual((await (await state()).json()).operations, []);
  assert.equal((await sync([regular])).status, 200);
  assert.equal(google.steel.length, 2);
  const read = () => request("/api/v1/construction/state");
  assert.deepEqual((await (await read()).json()).operations, [tier, memo]);
  google.env.CONSTRUCTION_SPREADSHEET_ID = google.env.LEARNING_SPREADSHEET_ID;
  assert.equal((await read()).status, 503);
  delete google.env.CONSTRUCTION_SPREADSHEET_ID;
  assert.equal((await send(tier)).status, 503);
  assert.equal((await state()).status, 200);
  assert.equal(google.steel.length, 2);
});
