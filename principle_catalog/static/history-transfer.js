import "./answer-history.js";
import "./study-session.js";

const history = globalThis.ArchitectAnswerHistory;
const sessions = globalThis.ArchitectStudySession;
const FORMAT = "architect-steel-local-transfer";
const FAVORITES = "architect-steel-favorites:v1:item:";
const NOTES = "architect-steel-notes:v1:item:";
const LIMIT = history.MAX_IMPORT_BYTES;
const validId = (id) => typeof id === "string" && /^[A-Za-z0-9._:-]{1,200}$/.test(id);

function historyStore(storage) {
  return history.createStore({ storage, uuid: () => crypto.randomUUID(), sessionId: "transfer" });
}

function validatePairs(pairs, validValue) {
  if (!Array.isArray(pairs)) throw new Error("引き継ぎデータの形式が不正です。");
  const ids = new Set();
  return pairs.map((pair) => {
    if (!Array.isArray(pair) || pair.length !== 2 || !validId(pair[0]) || !validValue(pair[1]) || ids.has(pair[0])) {
      throw new Error("識別子や保存値が不正です。");
    }
    ids.add(pair[0]);
    return pair;
  });
}

function extract(storage, prefix, convert) {
  const result = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const value = storage.getItem(key);
    if (value !== null) result.push([key.slice(prefix.length), convert(value)]);
  }
  return result.sort(([a], [b]) => a.localeCompare(b));
}

export function exportTransfer(storage) {
  const rawSession = storage.getItem(sessions.STORAGE_KEY);
  const chapterSessions = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key || key === sessions.STORAGE_KEY) continue;
    const chapter = sessions.sessionChapter(key);
    const value = chapter ? storage.getItem(key) : null;
    if (value !== null) chapterSessions.push([chapter, sessions.validateChapterSession(JSON.parse(value), chapter)]);
  }
  chapterSessions.sort(([left], [right]) => left.localeCompare(right));
  const data = {
    format: FORMAT, version: chapterSessions.length ? 2 : 1, exportedAt: new Date().toISOString(),
    history: JSON.parse(historyStore(storage).exportBackup()),
    notes: extract(storage, NOTES, (value) => value),
    favorites: extract(storage, FAVORITES, (value) => value === "true" ? true : value === "false" ? false : value),
    session: rawSession === null ? null : sessions.validateSession(JSON.parse(rawSession)),
    ...(chapterSessions.length ? { chapterSessions } : {}),
  };
  const json = JSON.stringify(data, null, 2);
  parseTransfer(json);
  return json;
}

export function parseTransfer(raw) {
  if (typeof raw !== "string" || new TextEncoder().encode(raw).byteLength > LIMIT) {
    throw new Error("移行用ファイルは20 MB以下にしてください。");
  }
  let input;
  try { input = JSON.parse(raw); } catch { throw new Error("JSON ファイルを読み取れませんでした。"); }
  if (input?.format !== FORMAT) return { events: history.parseBackup(raw), notes: [], favorites: [], session: null };
  if (![1, 2].includes(input.version) || !Object.hasOwn(input, "session")) {
    throw new Error("引き継ぎデータの版が不明です。");
  }
  const chapterSessions = input.version === 2
    ? validatePairs(input.chapterSessions, (value) => value !== null).map(([chapter, session]) => {
      if (chapter === "steel") throw new Error("鉄骨の学習セットが重複しています。");
      sessions.sessionKey(chapter); // Use the same identifier validation as the study page and journal.
      return [chapter, sessions.validateChapterSession(session, chapter)];
    }) : [];
  return {
    events: history.parseBackup(JSON.stringify(input.history ?? null)),
    notes: validatePairs(input.notes, (value) => typeof value === "string"),
    favorites: validatePairs(input.favorites, (value) => typeof value === "boolean"),
    session: input.session === null ? null : sessions.validateSession(input.session),
    chapterSessions,
  };
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
}

export function planTransfer(storage, data) {
  const current = historyStore(storage).read();
  const expected = new Set(current.map(({ id }) => id));
  history.mergeEvents(current, data.events);
  const changes = [];
  const conflicts = [];
  const counts = { history: 0, notes: 0, favorites: 0, session: 0 };
  for (const event of data.events) {
    if (!expected.has(event.id)) {
      changes.push({ key: history.PREFIX + event.id, before: null, after: JSON.stringify(event) });
      counts.history++;
    }
  }

  function compare(key, after, kind, label, equal = (a, b) => a === b) {
    const before = storage.getItem(key);
    if (equal(before, after)) return;
    const change = { key, before, after };
    if (before === null) {
      changes.push(change);
      counts[kind]++;
    } else conflicts.push({ ...change, label });
  }

  for (const [id, note] of data.notes) compare(NOTES + id, note, "notes", `理解メモ ${id}`);
  for (const [id, selected] of data.favorites) compare(FAVORITES + id, String(selected), "favorites", `お気に入り ${id}`);
  const chapterSessions = [...(data.session === null ? [] : [["steel", data.session]]), ...(data.chapterSessions ?? [])];
  for (const [chapter, session] of chapterSessions) {
    const label = chapter === "steel" ? "途中の学習セット" : `途中の学習セット（${chapter}）`;
    compare(sessions.sessionKey(chapter), JSON.stringify(session), "session", label, (before, after) => {
      if (before === null) return false;
      try { return JSON.stringify(canonical(JSON.parse(before))) === JSON.stringify(canonical(JSON.parse(after))); }
      catch { return false; }
    });
  }
  return { changes, conflicts, counts };
}

export function applyTransfer(storage, data, preview, replace = new Set()) {
  const current = planTransfer(storage, data);
  if (JSON.stringify(current) !== JSON.stringify(preview)) {
    throw new Error("プレビュー以降に保存内容が変わりました。ファイルを選び直して確認してください。");
  }
  const changes = [...current.changes, ...current.conflicts.filter(({ key }) => replace.has(key))];
  const applied = [];
  try {
    for (const change of changes) {
      if (storage.getItem(change.key) !== change.before) throw new Error("同じ項目が別の画面で更新されました。");
      storage.setItem(change.key, change.after);
      applied.push(change);
    }
  } catch {
    for (const change of applied.reverse()) {
      try {
        if (storage.getItem(change.key) !== change.after) continue;
        if (change.before === null) storage.removeItem(change.key);
        else storage.setItem(change.key, change.before);
      } catch { /* Preserve changes made by any other tab or storage provider. */ }
    }
    throw new Error("取り込みを完了できませんでした。保存容量と現在の状態を確認してください。");
  }
  return changes.length;
}
