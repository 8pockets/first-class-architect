import assert from "node:assert/strict";
import test from "node:test";
import { applyTransfer, exportTransfer, parseTransfer, planTransfer } from "../principle_catalog/static/history-transfer.js";

const base = { version: 1, itemId: "steel-item", revision: "old-edition", at: "2026-10-10T03:00:00.000Z",
  day: "2026-10-10", offsetMinutes: -540, sessionId: "old-session" };
const answer = { ...base, type: "answer", id: "old-answer", attemptId: "old-attempt", choice: "B", correctChoice: "A",
  correct: false, independent: true };
const view = { ...base, type: "view", id: "old-view" };
const historyKey = `architect-steel-history:v1:event:${answer.id}`;
const noteKey = "architect-steel-notes:v1:item:steel-item";
const favoriteKey = "architect-steel-favorites:v1:item:steel-item";
const sessionKey = "architect-steel-study-session:v1";
const session = { version: 1, tier: 1, mode: "mixed", createdAt: base.at, day: base.day,
  items: [{ itemId: base.itemId, revision: base.revision, kind: "new" }], index: 1, done: [base.itemId] };

function storage(entries) {
  const data = new Map(entries);
  return { data, get length() { return data.size; }, key: (i) => [...data.keys()][i] ?? null,
    getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key) };
}

function file() {
  return exportTransfer(storage([
    [historyKey, JSON.stringify(answer)], [`architect-steel-history:v1:event:${view.id}`, JSON.stringify(view)],
    [noteKey, "旧メモ\n2行目"], [favoriteKey, "true"], [sessionKey, JSON.stringify(session)],
    ["unrelated-secret-key", "not for transfer"],
  ]));
}

test("exports the legacy fields and preserves historical revisions and continuation without duplicating", () => {
  const backup = file();
  assert.doesNotMatch(backup, /unrelated-secret-key|not for transfer/);
  const data = parseTransfer(backup);
  const target = storage();
  const preview = planTransfer(target, data);
  assert.equal(target.length, 0);
  assert.deepEqual(preview.counts, { history: 2, notes: 1, favorites: 1, session: 1 });
  assert.equal(applyTransfer(target, data, preview), 5);
  assert.deepEqual(JSON.parse(target.getItem(historyKey)), answer);
  assert.equal(target.getItem(noteKey), "旧メモ\n2行目");
  assert.equal(target.getItem(favoriteKey), "true");
  assert.deepEqual(JSON.parse(target.getItem(sessionKey)), session);
  assert.equal(applyTransfer(target, data, planTransfer(target, data)), 0);
});

test("keeps current values by default and can accept specific conflicting notes or settings", () => {
  const targetSession = { ...session, index: 0, done: [] };
  const target = storage([[noteKey, "新しいメモ"], [favoriteKey, "false"], [sessionKey, JSON.stringify(targetSession)]]);
  const data = parseTransfer(file());
  const plan = planTransfer(target, data);
  assert.deepEqual(plan.conflicts.map(({ key }) => key), [noteKey, favoriteKey, sessionKey]);
  assert.equal(applyTransfer(target, data, plan, new Set([noteKey, sessionKey])), 4);
  assert.equal(target.getItem(noteKey), "旧メモ\n2行目");
  assert.equal(target.getItem(favoriteKey), "false");
  assert.deepEqual(JSON.parse(target.getItem(sessionKey)), session);
});

test("imports existing answer-only backups and refuses event conflicts or changed previews", () => {
  const data = parseTransfer(JSON.stringify({ format: "architect-steel-answer-history", version: 1, events: [answer] }));
  assert.deepEqual(data.notes, []);
  const target = storage();
  const initial = planTransfer(target, data);
  target.setItem(historyKey, JSON.stringify({ ...answer, choice: "A", correct: true }));
  assert.throws(() => planTransfer(target, data), /同じ履歴ID/);
  assert.throws(() => applyTransfer(target, data, initial), /同じ履歴ID/);
  assert.equal(JSON.parse(target.getItem(historyKey)).choice, "A");

  const all = parseTransfer(file());
  const second = storage([[noteKey, "既存"]]);
  const preview = planTransfer(second, all);
  second.setItem(noteKey, "別タブで編集");
  assert.throws(() => applyTransfer(second, all, preview, new Set([noteKey])), /プレビュー以降/);
  assert.equal(second.getItem(noteKey), "別タブで編集");
});

test("keeps the destination unchanged when an import write fails partway through", () => {
  const target = storage([[noteKey, "元の内容"]]);
  const previous = new Map(target.data);
  const original = target.setItem;
  target.setItem = (key, value) => {
    if (key === sessionKey) throw new Error("mock quota exceeded");
    original(key, value);
  };
  const data = parseTransfer(file());
  assert.throws(() => applyTransfer(target, data, planTransfer(target, data), new Set([noteKey])), /取り込みを完了/);
  assert.deepEqual(target.data, previous);
});

test("backs up the legacy steel session and a second chapter with independent restore choices", () => {
  const rcKey = "architect-structure-study-session:v1:rc";
  const itemId = "structure.rc.beam-flexure-shear";
  const rcSession = { ...session, index: 0, done: [],
    items: [{ itemId, revision: "first-revision", kind: "new" }] };
  const backup = exportTransfer(storage([[sessionKey, JSON.stringify(session)], [rcKey, JSON.stringify(rcSession)]]));
  const data = parseTransfer(backup);
  assert.equal(JSON.parse(backup).version, 2);
  const target = storage([[rcKey, JSON.stringify({ ...rcSession, index: 1, done: [itemId] })]]);
  const plan = planTransfer(target, data);
  assert.deepEqual(plan.changes.map(({ key }) => key), [sessionKey]);
  assert.deepEqual(plan.conflicts.map(({ key }) => key), [rcKey]);
  assert.equal(applyTransfer(target, data, plan, new Set([rcKey])), 2);
  assert.deepEqual(JSON.parse(target.getItem(sessionKey)), session);
  assert.deepEqual(JSON.parse(target.getItem(rcKey)), rcSession);
  assert.throws(() => parseTransfer(backup.replaceAll("structure.rc.", "structure.wood.")), /別のチャプター/);
});
