import "./answer-history.js";
import "./study-session.js";
import { FAVORITE } from "./favorites.js";

const history = globalThis.ArchitectAnswerHistory;
const sessions = globalThis.ArchitectStudySession;
export const analyzeItems = sessions.analyze;
export const { masteryNames, masteryStats, projectEvents } = history;
export const NOTE = "architect-steel-notes:v1:item:";
export const TIER_KEY = "architect-steel-tier:v1";
export const SESSION_KEY = sessions.STORAGE_KEY;
const CHAPTER_TIER_PREFIX = "architect-structure-tier:v1:";

export function tierKey(chapter) {
  return chapter === "steel" ? TIER_KEY : CHAPTER_TIER_PREFIX + chapter;
}
export const JST_OFFSET = -540;
export const token = (value) => typeof value === "string" && /^[a-zA-Z0-9._:-]{1,200}$/.test(value);
export const jstDay = (date) => new Date(date.getTime() - JST_OFFSET * 60_000).toISOString().slice(0, 10);

export function recordKind(key) {
  if (sessions.sessionChapter(key)) return "session";
  if (key === TIER_KEY || (key.startsWith(CHAPTER_TIER_PREFIX) &&
      /^[a-z][a-z0-9-]{0,39}$/.test(key.slice(CHAPTER_TIER_PREFIX.length)) &&
      key !== CHAPTER_TIER_PREFIX + "steel")) return "tier";
  for (const [prefix, kind] of [[history.PREFIX, "history"], [NOTE, "note"], [FAVORITE, "favorite"]]) {
    if (key.startsWith(prefix) && token(key.slice(prefix.length))) return kind;
  }
  throw new Error("学習記録の識別子が不正です。");
}

export function inspectValue(key, value) {
  const kind = recordKind(key);
  switch (kind) {
    case "history": {
      const event = history.validateEvent(JSON.parse(value));
      if (history.PREFIX + event.id !== key) throw new Error("履歴IDが一致しません。");
      return { kind: event.type, itemId: event.itemId, revision: event.revision, event };
    }
    case "note":
      if (value !== null && (typeof value !== "string" || value.length > 50_000)) throw new Error("メモは50,000文字以内で保存してください。");
      return { kind, itemId: key.slice(NOTE.length) };
    case "favorite":
      if (value !== "true" && value !== "false") throw new Error("お気に入りの保存値が不正です。");
      return { kind, itemId: key.slice(FAVORITE.length) };
    case "tier":
      if (!["1", "2", "3"].includes(value)) throw new Error("出題範囲が不正です。");
      return { kind };
    case "session":
      return { kind, session: sessions.validateChapterSession(JSON.parse(value), sessions.sessionChapter(key)) };
    default:
      throw new Error("学習記録の種別が不正です。");
  }
}

export function validateOperation(input) {
  if (!input || typeof input !== "object" || !token(input.id) || typeof input.key !== "string" ||
      (input.value !== null && typeof input.value !== "string") ||
      typeof input.at !== "string" || !Number.isFinite(Date.parse(input.at)) ||
      new Date(input.at).toISOString() !== input.at || !Array.isArray(input.parents) ||
      input.parents.length > 100 || !input.parents.every(token) || input.parents.includes(input.id) ||
      new Set(input.parents).size !== input.parents.length) {
    throw new Error("学習記録の形式が不正です。");
  }
  const { event } = inspectValue(input.key, input.value);
  const kind = recordKind(input.key);
  if (kind === "history" && input.parents.length) throw new Error("履歴の変更はできません。");
  if (input.revision !== undefined && (kind !== "note" || !token(input.revision))) throw new Error("問題の改訂IDが不正です。");
  const value = event ? JSON.stringify(Object.fromEntries(Object.entries(event).sort(([a], [b]) => a.localeCompare(b)))) : input.value;
  return { id: input.id, key: input.key, value, at: input.at, parents: [...input.parents].sort(),
    ...(input.revision === undefined ? {} : { revision: input.revision }) };
}

function mergeSession(heads) {
  const states = heads.map(({ value }) => JSON.parse(value));
  const latest = states.at(-1);
  const done = latest.items.filter(({ itemId, revision }) => states.some((state) => state.done.includes(itemId) &&
    state.items.some((item) => item.itemId === itemId && item.revision === revision))).map(({ itemId }) => itemId);
  const ended = states.some((state) => state.index === state.items.length &&
    (state.done.length < state.items.length || JSON.stringify(state.items) === JSON.stringify(latest.items)));
  const first = latest.items.findIndex(({ itemId }) => !done.includes(itemId));
  return JSON.stringify({ ...latest, done, index: ended || first < 0 ? latest.items.length : first });
}

export function sessionIdentity(value) {
  return sessions.sessionIdentity(JSON.parse(value));
}

export function projectJournal(operations) {
  const byKey = new Map();
  for (const operation of operations) {
    if (!byKey.has(operation.key)) byKey.set(operation.key, new Map());
    const group = byKey.get(operation.key);
    if (!group.has(operation.id)) group.set(operation.id, operation);
  }

  const values = new Map();
  const parents = new Map();
  const conflicts = new Map();
  const favoriteDates = new Map();
  for (const [key, group] of byKey) {
    const records = [...group.values()];
    const kind = recordKind(key);
    if (kind === "history") {
      values.set(key, records[0].value);
      continue;
    }
    const replaced = new Set(records.flatMap((operation) => operation.parents));
    const heads = records.filter(({ id }) => !replaced.has(id));
    heads.sort((left, right) => left.at.localeCompare(right.at) || left.id.localeCompare(right.id));
    if (!heads.length) continue;
    parents.set(key, heads.map(({ id }) => id));
    const alternatives = [...new Map(heads.map((operation) => [operation.value, operation])).values()];
    let value = heads.at(-1).value;
    if (alternatives.length > 1 && kind === "session") {
      const sets = new Map();
      for (const operation of heads) {
        const identity = sessionIdentity(operation.value);
        if (!sets.has(identity)) sets.set(identity, []);
        sets.get(identity).push(operation);
      }
      const candidates = [...sets.values()].map((branches) => ({
        ...branches.at(-1), value: mergeSession(branches), ids: branches.map(({ id }) => id),
      }));
      if (candidates.length > 1) conflicts.set(key, candidates);
      value = candidates[0].value;
    } else if (alternatives.length > 1 && kind === "note") {
      conflicts.set(key, alternatives);
      value = alternatives[0].value;
    }
    if (value !== null) values.set(key, value);
    // Use the winning edit, even if a parent arrived later or its clock was ahead.
    if (kind === "favorite" && value === "true") {
      favoriteDates.set(key.slice(FAVORITE.length), heads.at(-1).at);
    }
  }
  return { values, parents, conflicts, favoriteDates };
}
