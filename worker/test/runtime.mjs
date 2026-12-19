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

  const post = operations => runtime.dispatchFetch("http://localhost/api/v1/steel/sync", {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ operations }),
  });
  const at = "2026-12-01T12:00:00.000Z";
  const sync = value => post([{ id: "shared-operation", key: "architect-steel-notes:v1:item:Q1", value, parents: [], at }]);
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
  const key = "architect-steel-study-session:v1";
  const set = { version: 1, createdAt: at, day: "2026-12-01", tier: 1, mode: "mixed", index: 0,
    items: [{ itemId: "Q1", revision: "v1", kind: "new" }], done: [] };
  const tabs = ["tab-a", "tab-b"];
  const saves = await Promise.all(tabs.map(id => post([{ id, key, at, value: JSON.stringify(set), parents: [] }])));
  for (const [i, save] of saves.entries()) {
    assert.equal(save.status, 200);
    assert.deepEqual((await save.json()).acknowledged, [tabs[i]]);
  }
  assert.equal(google.steel.length, 3);
  const stored = google.steel[2][1];
  const next = { id: "next", key, at, value: JSON.stringify({ ...set, done: ["Q1"], index: 1 }),
    parents: tabs.filter(id => id !== stored) };
  assert.equal((await post([next])).status, 200);
  assert.equal((await post([next])).status, 200);
  assert.equal(google.steel.length, 4);
  assert.deepEqual(JSON.parse(google.steel[3][14]), [stored]);
  console.log("workerd: owner verification, journal state, append replay and concurrent writes passed");
} finally {
  await runtime.dispose();
}
