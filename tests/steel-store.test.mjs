import assert from "node:assert/strict";
import test from "node:test";
import { createSteelStore } from "../principle_catalog/static/steel-store.js";

// A second tab can still see a local entry after the first tab has saved it.
function staleTab(t, remoteValue, local = {}, remote = {}) {
  const owner = "a".repeat(64);
  const record = { id: "same", key: "architect-steel-notes:v1:item:Q1", value: "memo",
    at: "2026-12-01T00:00:00.000Z", parents: [], ...local };
  const key = `architect-steel-sync:v1:${owner}:pending`;
  const entries = new Map([[key, JSON.stringify([record])]]);
  const calls = [];
  const store = createSteelStore({
    device: {
      get length() { return entries.size; },
      key: () => key, getItem: k => entries.get(k), removeItem: k => entries.delete(k),
    },
    async request(endpoint) {
      calls.push(endpoint);
      const acknowledged = endpoint === "steel/sync" ? [record.id] : [];
      return { owner, operations: [{ ...record, value: remoteValue, ...remote }], acknowledged };
    },
    notify() {},
  });
  t.after(() => store.disconnect());
  store.connect({ owner, operations: [] }, new AbortController().signal);
  return { store, entries, calls, record };
}

test("a stale local queue is cleared without resending a saved operation", async t => {
  const { store, entries, calls, record } = staleTab(t, "memo");
  await store.refresh();
  assert.deepEqual(calls, ["steel/state"]);
  assert.equal(entries.size, 0);
  assert.equal(store.storage.getItem(record.key), record.value);
});

test("a reused operation ID cannot silently discard a different pending edit", async t => {
  const { store, entries, calls } = staleTab(t, "different");
  await assert.rejects(store.refresh(), /操作ID/);
  assert.deepEqual(calls, ["steel/state"]);
  assert.equal(entries.size, 1);
});

test("session parent changes require explicit acknowledgement after a lost response", async t => {
  const value = JSON.stringify({ version: 1, createdAt: "2026-12-01T00:00:00.000Z", day: "2026-12-01",
    tier: 1, mode: "mixed", index: 0, items: [{ itemId: "Q1", revision: "v1", kind: "new" }], done: [] });
  const { store, entries, calls, record } = staleTab(t, value,
    { key: "architect-steel-study-session:v1", value, parents: ["copy"] }, { parents: ["original"] });
  await store.refresh();
  assert.deepEqual(calls, ["steel/state", "steel/sync"]);
  assert.equal(entries.size, 0);
  assert.deepEqual(store.parents(record.key), ["same"]);
});

test("a different subject's local queue is neither submitted nor removed", async t => {
  const { store, entries, calls } = staleTab(t, "memo");
  const [key, value] = [...entries][0];
  const incoming = createSteelStore({
    route: "construction", notify() {},
    device: { get length() { return entries.size; }, key: () => key, getItem: () => value },
    async request(path) { calls.push(path); return { owner: "a".repeat(64), operations: [] }; },
  });
  t.after(() => incoming.disconnect());
  incoming.connect({ owner: "a".repeat(64), operations: [] }, new AbortController().signal);
  await incoming.refresh();
  assert.deepEqual(calls, ["construction/state"]);
  assert.equal(entries.size, 1);
  await store.refresh();
  assert.equal(entries.size, 0);
});
