import assert from "node:assert/strict";
import { googleMock } from "./mock-google.mjs";
import { startMockSite } from "./mock-runtime.mjs";

const google = await googleMock({ beforeAppend: () => new Promise(resolve => setTimeout(resolve, 25)) });
const runtime = startMockSite(google);

try {
  const send = (route, token) => runtime.dispatchFetch(`http://localhost/api/v1/${route}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  assert.equal((await send("catalog")).status, 404);
  assert.equal((await send("steel/state")).status, 401);
  assert.equal((await send("me", await google.sign({ claims: { sub: "another-google-user" } }))).status, 403);
  assert.equal((await send("me", await google.sign({ invalidSignature: true }))).status, 401);
  const token = await google.sign();
  assert.deepEqual(await (await send("me", token)).json(), { userId: "owner" });
  const response = await send("steel/state", token);
  assert.equal(response.status, 200, `Upstream calls before failure: ${JSON.stringify(google.counters)}`);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual((await response.json()).operations, []);
  assert.deepEqual(google.counters, { jwks: 1, token: 1, sheets: 1 });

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
  const state = await (await send("steel/state", token)).json();
  assert.deepEqual(state.operations.map(op => [op.id, op.value]), [["shared-operation", "shared"]]);
  assert.equal(google.writes.length, 1);
  console.log("workerd: owner verification, journal state, append replay and concurrent writes passed");
} finally {
  await runtime.dispose();
}
