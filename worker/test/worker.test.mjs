import assert from "node:assert/strict";
import test from "node:test";
import { createWorker } from "../src/index.ts";
import { parseCatalog, publishedCatalog } from "../src/catalog.ts";
import { CATALOG_HEADERS } from "../src/sheet-schema.ts";
import { planTabs } from "../../scripts/init-sheets.mjs";
import { catalogRows } from "./fixture.mjs";
import { googleMock } from "./mock-google.mjs";

function send(worker, env, path, { token, method = "GET" } = {}) {
  const headers = { Origin: "https://different.example.invalid" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return worker.fetch(new Request(`https://local.example.invalid${path}`, { method, headers }), env);
}

test("health, public login setting, API errors and static fallback use distinct routes", async () => {
  const worker = createWorker(() => assert.fail("Public routes must not contact Google"));
  const env = { ASSETS: { fetch: (request) => new Response(new URL(request.url).pathname) } };
  for (const path of ["/api", "/api/", "/api/v1/unknown"]) {
    const response = await send(worker, env, path);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    const { error } = await response.json();
    assert.equal(error.code, "not_found");
    assert.match(error.requestId, /^[\da-f-]{36}$/);
  }
  const method = await send(worker, env, "/api/v1/catalog", { method: "POST" });
  assert.equal(method.status, 405);
  assert.equal(method.headers.get("Allow"), "GET");
  const health = await send(worker, env, "/api/v1/health");
  assert.deepEqual(await health.json(), { status: "ok", apiVersion: "v1" });
  assert.equal(health.headers.has("Access-Control-Allow-Origin"), false);
  assert.deepEqual(await (await send(worker, env, "/api/v1/auth-config")).json(), { googleClientId: null });
  assert.equal(await (await send(worker, env, "/research/")).text(), "/research/");
});

test("signed Google ID tokens are checked for issuer, audience, expiration, signature, presenter and owner", async () => {
  const google = await googleMock();
  const worker = createWorker(google.fetch);
  const token = await google.sign();
  const response = await send(worker, google.env, "/api/v1/me", { token });
  assert.deepEqual(await response.json(), { userId: "owner" });
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  const cases = [
    [undefined, 401],
    [await google.sign({ invalidSignature: true }), 401],
    [await google.sign({ claims: { iss: "https://different.example.invalid" } }), 401],
    [await google.sign({ claims: { aud: "other-client" } }), 401],
    [await google.sign({ expiration: "-1m" }), 401],
    [await google.sign({ issuedAt: Math.floor(Date.now() / 1000) + 180 }), 401],
    [await google.sign({ claims: { azp: "other-presenter" } }), 401],
    [await google.sign({ claims: { sub: "another-google-user" } }), 403],
  ];
  for (const [credential, expected] of cases) {
    const rejected = await send(worker, google.env, "/api/v1/catalog", { token: credential });
    assert.equal(rejected.status, expected);
    if (expected === 401) assert.equal(rejected.headers.get("WWW-Authenticate"), "Bearer");
  }
  assert.equal(google.counters.token, 0);
  assert.equal(google.counters.sheets, 0);
});

test("missing configuration and a JWKS outage fail closed", async () => {
  const google = await googleMock({ failedJwks: true });
  const worker = createWorker(google.fetch);
  const token = await google.sign();
  const incomplete = { ...google.env, ALLOWED_GOOGLE_SUB: "" };
  const missing = await send(worker, incomplete, "/api/v1/me", { token });
  assert.equal(missing.status, 503);
  assert.equal(google.counters.jwks, 0);
  const failed = await send(worker, google.env, "/api/v1/me", { token });
  assert.equal(failed.status, 503);
  assert.doesNotMatch(await failed.text(), /private upstream error/);
  assert.equal(google.counters.sheets, 0);
});

test("catalog reads with a service-account assertion, refreshes 401 once, and serves published current data", async () => {
  const google = await googleMock({ sheetStatuses: [401, 200] });
  const worker = createWorker(google.fetch);
  const token = await google.sign();
  const response = await send(worker, google.env, "/api/v1/catalog", { token });
  assert.equal(response.status, 200);
  const raw = await response.text();
  assert.doesNotMatch(raw, /非公開|期限切れ|将来|廃止|fixture-access-token|private_key/);
  const catalog = JSON.parse(raw);
  assert.equal(catalog.catalogVersion, "fixture-1");
  assert.equal(catalog.topics.length, 1);
  assert.deepEqual(catalog.lessons.map((lesson) => lesson.revision), [1]);
  assert.deepEqual(catalog.questions.map((question) => [question.revision, question.correctChoiceId]), [[2, "true"]]);
  assert.equal(catalog.sources.length, 1);
  const second = await send(worker, google.env, "/api/v1/catalog", { token });
  assert.deepEqual(await second.json(), catalog);
  assert.deepEqual(google.counters, { jwks: 1, token: 2, sheets: 2 });
});

test("Sheets outages and invalid catalog data return generic JSON errors", async () => {
  const invalidRows = catalogRows();
  invalidRows.Questions[0][0] = "incorrect_example_header";
  for (const [options, expected, calls] of [
    [{ sheetStatuses: [401, 401, 200] }, 502, 2],
    [{ sheetStatuses: [302] }, 502, 1],
    [{ sheetStatuses: [429] }, 503, 1],
    [{ sheetStatuses: [503] }, 503, 1],
    [{ rows: invalidRows }, 502, 1],
  ]) {
    const google = await googleMock(options);
    const response = await send(createWorker(google.fetch), google.env, "/api/v1/catalog", { token: await google.sign() });
    assert.equal(response.status, expected);
    assert.doesNotMatch(await response.text(), /private upstream error|incorrect_example_header|fixture-catalog/);
    assert.equal(google.counters.sheets, calls);
  }
});

test("catalog validates references, published sources, revision uniqueness and real UTC dates", () => {
  const mutations = [
    (rows) => { rows.Topics[1][5] = '["structure.steel.sample"]'; },
    (rows) => { rows.Topics[1][2] = "structure.steel.draft"; },
    (rows) => { rows.Lessons[1][7] = "[]"; },
    (rows) => { rows.Sources[1][5] = "2026-02-30"; },
    (rows) => { rows.Questions.push([...rows.Questions[1]]); },
    (rows) => { rows.Questions[1][5] = '[{"id":"true","text":"A"},{"id":"true","text":"B"}]'; },
    (rows) => { rows.Questions[1][11] = '["unknown-source"]'; },
  ];
  for (const mutate of mutations) {
    const rows = catalogRows();
    mutate(rows);
    assert.throws(() => parseCatalog(rows), /Invalid catalog/);
  }
  const catalog = parseCatalog(catalogRows());
  assert.deepEqual(publishedCatalog(catalog, new Date("2020-01-01T00:00:00Z")).questions.map((row) => row.revision), [2]);
  assert.deepEqual(publishedCatalog(catalog, new Date("2099-01-01T00:00:00Z")).questions.map((row) => row.revision), [3]);
});

test("initialization plans new and empty tabs and detects headers that cannot be overwritten", () => {
  const snapshot = { Meta: [["key", "value"], ["schema_version", 1]], Topics: [], Lessons: [["other"]] };
  const before = structuredClone(snapshot);
  const plan = planTabs(CATALOG_HEADERS, snapshot);
  assert.deepEqual(plan.map(({ action }) => action), ["keep", "initialize", "conflict", "create", "create"]);
  assert.deepEqual(snapshot, before);
});
