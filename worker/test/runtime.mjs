import assert from "node:assert/strict";
import { googleMock } from "./mock-google.mjs";
import { startMockSite } from "./mock-runtime.mjs";

const google = await googleMock({ beforeAppend: () => new Promise(resolve => setTimeout(resolve, 25)) });
const runtime = startMockSite(google);

try {
  const send = (route, token) => runtime.dispatchFetch(`http://localhost/api/v1/${route}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  assert.equal((await send("catalog")).status, 401);
  assert.equal((await send("me", await google.sign({ claims: { sub: "another-google-user" } }))).status, 403);
  assert.equal((await send("me", await google.sign({ invalidSignature: true }))).status, 401);
  const token = await google.sign();
  assert.deepEqual(await (await send("me", token)).json(), { userId: "owner" });
  const response = await send("catalog", token);
  assert.equal(response.status, 200, `Upstream calls before failure: ${JSON.stringify(google.counters)}`);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  const data = await response.json();
  assert.deepEqual(data.questions.map(({ questionId, revision }) => [questionId, revision]), [["question-sample", 2]]);
  assert.deepEqual(google.counters, { jwks: 1, token: 1, sheets: 1 });

  const events = [{ eventId: "a4105c42-1a29-40b6-9df9-a32cb55c8801", questionId: "question-sample",
    questionRevision: 2, mode: "practice", selectedChoiceId: "true", confidence: "guess", elapsedMs: null,
    answeredAt: "2021-01-02T03:00:00Z" }];
  const post = () => runtime.dispatchFetch("http://localhost/api/v1/attempts:sync", {
    method: "POST", body: JSON.stringify({ events }), headers: {
      Authorization: `Bearer ${token}`, "Content-Type": "application/json", Origin: "http://localhost",
    },
  });
  const accepted = await post();
  assert.equal(accepted.status, 200);
  assert.equal((await accepted.json()).results[0].status, "accepted");
  assert.equal((await (await post()).json()).results[0].status, "duplicate");
  const state = await (await send("state", token)).json();
  assert.equal(state.attempts.length, 1);
  assert.equal(state.attempts[0].confidence, "guess");
  assert.equal(google.writes.length, 1);
  const sync = value => runtime.dispatchFetch("http://localhost/api/v1/steel/sync", {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ operations: [{
      id: "shared-operation", key: "architect-steel-notes:v1:item:Q1", value, parents: [], at: "2026-12-01T12:00:00.000Z",
    }] }),
  });
  const concurrent = await Promise.all([sync("shared"), sync("shared")]);
  for (const result of concurrent) {
    assert.equal(result.status, 200);
    assert.deepEqual((await result.json()).acknowledged, ["shared-operation"]);
  }
  assert.equal(google.steel.length, 2);
  assert.equal((await sync("different")).status, 400);
  assert.equal((await sync("shared")).status, 200);
  assert.equal(google.steel.length, 2);
  console.log("workerd: owner verification, catalog, append replay and concurrent journal writes passed");
} finally {
  await runtime.dispose();
}
