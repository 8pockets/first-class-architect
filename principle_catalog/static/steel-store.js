import { projectJournal, recordKind, sessionIdentity, validateOperation } from "./steel-journal.js";

const QUEUE_PREFIX = "architect-steel-sync:v1:";
const encoder = new TextEncoder();
const MAX_BATCH_BYTES = 240_000;
const empty = () => projectJournal([]);
const changed = (left, right) => left.size !== right.size ||
  [...left].some(([key, value]) => right.get(key) !== value);

export function createSteelStore({ request, notify, device = {
  get length() { return window.localStorage.length; },
  key: (index) => window.localStorage.key(index),
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
  removeItem: (key) => window.localStorage.removeItem(key),
} }) {
  let active;
  let projection = empty();
  let keys = [];

  function queueKey(session) { return QUEUE_PREFIX + session.owner + ":"; }

  function groups(session) {
    const entries = new Map();
    for (let index = 0; index < device.length; index++) {
      const key = device.key(index);
      if (!key?.startsWith(queueKey(session))) continue;
      const raw = device.getItem(key);
      if (raw !== null) entries.set(key, JSON.parse(raw).map(validateOperation));
    }
    return entries;
  }

  function queued(session) {
    const operations = [...groups(session).values()].flat().filter(({ id }) => !session.acknowledged.has(id));
    const remaining = new Map(operations.map((operation) => [operation.id, operation]));
    const ordered = [];
    function visit(operation) {
      if (!remaining.delete(operation.id)) return;
      for (const parent of operation.parents) if (remaining.has(parent)) visit(remaining.get(parent));
      ordered.push(operation);
    }
    for (const operation of operations) visit(operation);
    return ordered;
  }

  function rebuild(session, reason) {
    const pending = session ? queued(session) : [];
    const next = session ? projectJournal([...session.operations, ...pending]) : empty();
    const valuesChanged = changed(projection.values, next.values) || changed(projection.favoriteDates, next.favoriteDates);
    projection = next;
    keys = [...next.values.keys()];
    notify({ reason, valuesChanged, pending: pending.length, conflicts: projection.conflicts, connected: !!session });
  }

  function adopt(session, data) {
    if (active !== session || data.owner !== session.owner || !Array.isArray(data.operations)) {
      throw new Error("同期の応答を確認できませんでした。");
    }
    const operations = data.operations.map(validateOperation);
    const received = new Map(operations.map(record => [record.id, record]));
    const acknowledged = new Set(data.acknowledged);
    for (const [key, records] of groups(session)) {
      for (const record of records) {
        const stored = received.get(record.id);
        if (stored && JSON.stringify(stored) !== JSON.stringify(record)) {
          // A saved session may refer to the first copy of an identical parent.
          // After a lost response, let the server verify the original parent IDs
          // again before removing the local operation.
          if (recordKind(record.key) !== "session" ||
              JSON.stringify({ ...stored, parents: record.parents }) !== JSON.stringify(record)) {
            throw new Error("同じ操作IDで内容が異なるため、端末の記録を残しました。");
          }
          if (!acknowledged.has(record.id)) continue;
        }
        if (stored || acknowledged.has(record.id)) session.acknowledged.add(record.id);
      }
      if (records.every(({ id }) => session.acknowledged.has(id))) {
        device.removeItem(key);
        for (const { id } of records) session.acknowledged.delete(id);
      }
    }
    session.operations = operations;
  }

  function schedule(delay) {
    const session = active;
    if (!session) return;
    clearTimeout(session.timer);
    if (!navigator.onLine) return;
    session.timer = setTimeout(() => void refresh().catch(() => {}), delay);
  }

  async function sync(session) {
    // A tab can acquire the lock before it sees the previous tab's storage
    // removal. Reconcile with Sheets first. Each POST returns the full state.
    adopt(session, await request("steel/state", { signal: session.signal }));
    while (active === session) {
      const pending = queued(session);
      if (!pending.length) return;
      const operations = [];
      let bytes = 0;
      for (const operation of pending.slice(0, 40)) {
        bytes += encoder.encode(JSON.stringify(operation)).length + 1;
        if (bytes > MAX_BATCH_BYTES) break;
        operations.push(operation);
      }
      if (!operations.length) throw new Error("学習記録が同期できるサイズを超えています。");
      const data = await request("steel/sync", { method: "POST", body: { operations }, signal: session.signal });
      if (!Array.isArray(data.acknowledged) || operations.some(({ id }) => !data.acknowledged.includes(id))) {
        throw new Error("保存の確認を受け取れませんでした。");
      }
      adopt(session, data);
    }
  }

  async function refresh() {
    const session = active;
    if (!session) throw new Error("Googleログインが必要です。");
    if (session.flight) return session.flight;
    clearTimeout(session.timer);
    session.flight = (async () => {
      try {
        if (navigator.locks?.request) {
          await navigator.locks.request(queueKey(session), { signal: session.signal }, () => sync(session));
        } else {
          await sync(session);
        }
        if (active !== session) return;
        session.failures = 0;
        rebuild(session, "sync");
        if (queued(session).length) schedule(250);
      } catch (error) {
        if (active === session) {
          session.failures++;
          rebuild(session, error.status === 401 || error.status === 403 ? "auth" : "error");
          if (!error.status || error.status >= 500) {
            schedule(Math.max(Math.min(60_000, 1000 * 2 ** Math.min(session.failures, 6)), error.retryAfter || 0));
          }
        }
        throw error;
      } finally {
        session.flight = undefined;
      }
    })();
    return session.flight;
  }

  function enqueue(changes, reason = "queue") {
    const session = active;
    if (!session) throw new Error("Googleログインが必要です。");
    if (!changes.length) return;
    const at = new Date().toISOString();
    const records = changes.map(({ key, value, parents, revision }) => {
      const record = validateOperation({
        key, value, at, revision, id: crypto.randomUUID(), parents: parents ?? projection.parents.get(key) ?? [],
      });
      if (encoder.encode(JSON.stringify(record)).length + 1 > MAX_BATCH_BYTES) throw new Error("学習記録が同期できるサイズを超えています。");
      return record;
    });
    device.setItem(queueKey(session) + crypto.randomUUID(), JSON.stringify(records));
    rebuild(session, reason);
    schedule(350);
  }

  function write(key, value, parents, revision) {
    const kind = recordKind(key);
    if (kind === "note" && projection.conflicts.has(key)) {
      throw new Error("先に理解メモの競合を選んでください。");
    }
    if (projection.values.get(key) === value && !projection.conflicts.has(key)) return;
    if (kind === "session" && projection.conflicts.has(key)) {
      const alternatives = projection.conflicts.get(key);
      const matching = alternatives.filter((record) => sessionIdentity(record.value) === sessionIdentity(value));
      if (!matching.length) throw new Error("先に途中セットの競合を解決してください。");
      parents = matching.flatMap(({ ids }) => ids);
    }
    enqueue([{ key, value, parents, revision }]);
  }

  const storage = {
    get length() { return keys.length; },
    key(index) { return keys[index] ?? null; },
    getItem(key) { return projection.values.get(key) ?? null; },
    setItem(key, value) { write(key, value); },
    removeItem(key) { write(key, null); },
  };

  return {
    storage,
    get signedIn() { return !!active; },
    get owner() { return active?.owner; },
    get favoriteDates() { return projection.favoriteDates; },
    get conflicts() { return projection.conflicts; },
    parents(key) { return projection.parents.get(key) ?? []; },
    write, enqueue, refresh,
    connect({ owner, operations }, signal) {
      if (!/^[a-f0-9]{64}$/.test(owner)) throw new Error("本人確認ができませんでした。");
      const session = { owner, signal, operations: operations.map(validateOperation), acknowledged: new Set(), failures: 0 };
      const pending = queued(session);
      active = session;
      rebuild(active, "login");
      if (pending.length) schedule(0);
    },
    disconnect() {
      clearTimeout(active?.timer);
      active = undefined;
      rebuild(undefined, "logout");
    },
    online() {
      if (active) rebuild(active, "connection");
      schedule(0);
    },
    storageChanged(event) {
      if (active && (event.key === null || event.key.startsWith(queueKey(active)))) {
        rebuild(active, "storage");
        schedule(250);
      }
    },
  };
}
