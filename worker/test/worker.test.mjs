import assert from "node:assert/strict";
import test from "node:test";
import { SignJWT } from "jose";
import { createWorker } from "../src/index.ts";
import { JOURNAL_HEADERS } from "../src/sheet-schema.ts";
import { planJournal } from "../../scripts/init-sheets.mjs";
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
  const method = await send(worker, env, "/api/v1/steel/state", { method: "POST" });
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
    const rejected = await send(worker, google.env, "/api/v1/steel/state", { token: credential });
    assert.equal(rejected.status, expected);
    if (expected === 401) assert.equal(rejected.headers.get("WWW-Authenticate"), "Bearer");
  }
  assert.equal(google.counters.token, 0);
  assert.equal(google.counters.sheets, 0);
});

test("browser sessions require Google sign-in, expire and allow only same-origin writes", async () => {
  const google = await googleMock();
  const worker = createWorker(google.fetch);
  const host = "https://local.example.invalid";
  const credential = await google.sign();
  const session = "/api/v1/auth/session";
  const me = "/api/v1/me";
  const sync = "/api/v1/steel/sync";
  const request = (path, headers = {}, method = "GET", env = google.env, origin = host) =>
    worker.fetch(new Request(origin + path, { method, headers }), env);
  const login = { Origin: host, Authorization: `Bearer ${credential}` };
  assert.equal((await request(session, { Authorization: login.Authorization }, "POST")).status, 403);
  assert.equal((await request(session, { ...login, Origin: "https://different.example.invalid" }, "POST")).status, 403);
  assert.equal((await request(session, login, "POST", { ...google.env, SESSION_SIGNING_KEY: "" })).status, 503);
  assert.equal((await request(session, { Origin: host }, "POST")).status, 401);
  const created = await request(session, login, "POST");
  assert.equal(created.status, 200);
  assert.equal(created.headers.get("Cache-Control"), "no-store");
  const [issued] = created.headers.getSetCookie();
  assert.match(issued, /^__Host-architect-session=[\w.-]+; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict$/);
  assert.ok(!issued.includes(credential));
  const cookie = { Cookie: issued.split(";")[0] };
  assert.deepEqual(await (await request(me, cookie)).json(), { userId: "owner" });
  assert.equal((await request(me, cookie, "GET", { ...google.env, ALLOWED_GOOGLE_SUB: "someone-else" })).status, 401);
  assert.equal((await request(me, cookie, "GET", google.env, "https://different.example.invalid")).status, 401);
  assert.equal((await request(me, { ...cookie, Authorization: "Bearer invalid" })).status, 401);
  assert.equal((await request(me, { Cookie: `${cookie.Cookie}invalid` })).status, 401);
  const expired = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256", typ: "architect-session+jwt" })
    .setIssuer(host).setAudience(google.env.GOOGLE_OAUTH_CLIENT_ID).setSubject(google.env.ALLOWED_GOOGLE_SUB)
    .setIssuedAt().setExpirationTime("-1s").sign(new TextEncoder().encode(google.env.SESSION_SIGNING_KEY));
  assert.equal((await request(me, { Cookie: `__Host-architect-session=${expired}` })).status, 401);
  assert.equal((await request(session, { Origin: host, ...cookie }, "POST")).status, 401);
  assert.equal((await request(sync, cookie, "POST")).status, 403);
  assert.equal((await request(sync, { ...cookie, Origin: "https://different.example.invalid" }, "POST")).status, 403);
  assert.equal(google.counters.sheets, 0);
  assert.equal((await request(session, cookie, "DELETE")).status, 403);
  const cleared = await request(session, { ...cookie, Origin: host }, "DELETE");
  assert.equal(cleared.status, 200);
  assert.match(cleared.headers.getSetCookie()[0], /^__Host-architect-session=; Path=\/; Max-Age=0; HttpOnly; Secure; SameSite=Strict$/);
  assert.equal((await request(me)).status, 401);
});

test("active study sessions renew past the original expiry, but logged-out or expired sessions do not", async (t) => {
  const google = await googleMock();
  const worker = createWorker(google.fetch);
  const host = "https://local.example.invalid";
  const auth = "/api/v1/auth/session";
  const state = "/api/v1/steel/state";
  const day = 86_400_000;
  const start = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const request = (path, headers, method = "GET") =>
    worker.fetch(new Request(host + path, { method, headers }), google.env);
  const legacyToken = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256", typ: "architect-session+jwt" })
    .setIssuer(host).setAudience(google.env.GOOGLE_OAUTH_CLIENT_ID).setSubject(google.env.ALLOWED_GOOGLE_SUB)
    .setIssuedAt().setExpirationTime("7d").sign(new TextEncoder().encode(google.env.SESSION_SIGNING_KEY));
  const legacy = { Cookie: `__Host-architect-session=${legacyToken}`, "Sec-Fetch-Site": "same-origin" };
  t.mock.timers.setTime(start + 6 * day);
  const renewed = await request(state, legacy);
  assert.equal(renewed.status, 200);
  const renewedCookie = renewed.headers.get("Set-Cookie");
  assert.match(renewedCookie, /Max-Age=2592000/);
  const active = { ...legacy, Cookie: renewedCookie.split(";")[0] };
  assert.equal((await request(state, active)).headers.has("Set-Cookie"), false);
  assert.equal((await request(state, { ...legacy, "Sec-Fetch-Site": "same-site" })).headers.has("Set-Cookie"), false);
  t.mock.timers.setTime(start + 8 * day);
  assert.equal((await request(state, active)).status, 200);
  const expired = await request(state, legacy);
  assert.equal(expired.status, 401);
  assert.equal(expired.headers.has("Set-Cookie"), false);

  const cleared = await request(auth, { ...active, Origin: host }, "DELETE");
  const logout = cleared.headers.getSetCookie().find((cookie) => cookie.startsWith("__Host-architect-signed-out="));
  assert.ok(logout);
  const signedOut = { ...active, Cookie: `${active.Cookie}; ${logout.split(";")[0]}` };
  const lateRenewal = await request(state, signedOut);
  assert.equal(lateRenewal.status, 401);
  assert.equal(lateRenewal.headers.has("Set-Cookie"), false);
  const relogin = await request(auth, { Origin: host, Cookie: signedOut.Cookie,
    Authorization: `Bearer ${await google.sign()}` }, "POST");
  assert.equal(relogin.status, 200);
  assert.ok(relogin.headers.getSetCookie().some((cookie) => /^__Host-architect-signed-out=; .*Max-Age=0/.test(cookie)));
  t.mock.timers.setTime(start + 37 * day);
  assert.equal((await request(state, active)).status, 401);
  assert.equal(google.writes.length, 0);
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

test("retired routes return 404 before authentication and never read or write Sheets", async () => {
  const google = await googleMock();
  const worker = createWorker(google.fetch);
  const token = await google.sign();
  for (const [name, method] of [["catalog", "GET"], ["state", "GET"], ["daily-plan", "GET"],
    ["attempts:sync", "POST"], ["lesson-events:sync", "POST"], ["settings", "PUT"]]) {
    const response = await send(worker, google.env, "/api/v1/" + name, { token, method });
    assert.equal(response.status, 404, name);
    assert.equal((await response.json()).error.code, "not_found");
  }
  assert.deepEqual(google.counters, { jwks: 0, token: 0, sheets: 0 });
  assert.deepEqual(google.writes, []);
});

test("journal reads refresh the service-account token once after 401 and reuse it", async () => {
  const google = await googleMock({ journalStatuses: [401, 200] });
  const worker = createWorker(google.fetch);
  const token = await google.sign();
  for (let i = 0; i < 2; i++) {
    const response = await send(worker, google.env, "/api/v1/steel/state", { token });
    assert.equal(response.status, 200);
    const raw = await response.text();
    assert.doesNotMatch(raw, /fixture-access-token|private_key/);
    assert.deepEqual(JSON.parse(raw).operations, []);
  }
  assert.deepEqual(google.counters, { jwks: 1, token: 2, sheets: 3 });
});

test("Sheets outages and invalid journal headers return generic JSON errors", async () => {
  for (const [options, expected, calls] of [
    [{ journalStatuses: [401, 401, 200] }, 502, 2],
    [{ journalStatuses: [302] }, 502, 1],
    [{ journalStatuses: [429] }, 503, 1],
    [{ journalStatuses: [503] }, 503, 1],
    [{ steel: [["incorrect_example_header"]] }, 502, 1],
    [{ journalTitle: "別の表" }, 502, 0],
  ]) {
    const google = await googleMock(options);
    const response = await send(createWorker(google.fetch), google.env, "/api/v1/steel/state", { token: await google.sign() });
    assert.equal(response.status, expected);
    assert.doesNotMatch(await response.text(), /journal unavailable|incorrect_example_header|fixture-learning/);
    assert.equal(google.counters.sheets, calls);
  }
});

test("the setup plan only initializes the journal and prefers its current title", () => {
  const snapshot = { 学習記録: [JOURNAL_HEADERS], 問題別成績: [], SteelJournal: [["other"]] };
  const before = structuredClone(snapshot);
  assert.deepEqual(planJournal(), { tab: "学習記録", action: "create", headers: JOURNAL_HEADERS });
  assert.deepEqual(planJournal(snapshot), { tab: "学習記録", action: "keep", headers: JOURNAL_HEADERS });
  assert.equal(planJournal({ 学習記録: [] }).action, "initialize");
  assert.equal(planJournal({ 学習記録: [["other"]] }).action, "conflict");
  assert.equal(planJournal({ 学習記録: null }).action, "conflict");
  assert.deepEqual(planJournal({ SteelJournal: [JOURNAL_HEADERS] }),
    { tab: "SteelJournal", action: "keep", headers: JOURNAL_HEADERS });
  assert.deepEqual(snapshot, before);
});
