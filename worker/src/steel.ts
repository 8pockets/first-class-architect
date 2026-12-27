import { chapterSubject, routes, sheetId, type Subject } from "./subjects.ts";
import { inspectValue, recordKind, validateOperation } from "../../principle_catalog/static/steel-journal.js";
import { InputError, readRequestBody } from "./request.ts";
import { JOURNAL_HEADERS as HEADERS } from "./sheet-schema.ts";
import { SheetsError, type SheetsClient } from "./sheets.ts";

type Operation = { id: string; key: string; value: string | null; at: string; parents: string[]; revision?: string };
type Alias = [string, string];
export type JournalWrite = (known: Alias[]) => Promise<Alias[]>;
const sessionKey = (op: Operation) => JSON.stringify([op.key, op.parents, op.value]);

function parseOperation(input: unknown): Operation {
  try { return validateOperation(input); }
  catch { throw new InputError("Invalid steel journal operation"); }
}

// History keys contain an event ID. Use the validated item ID to check the route,
// including deletions and secondary items nested in a session.
function belongs(record: Operation, subject: Subject) {
  const { itemId, session } = inspectValue(record.key, record.value);
  const matches = (id: string) => subject === "structure"
    ? !id.includes(".") || (routes.get(id.split(".")[0]) ?? "structure") === "structure"
    : id.startsWith(subject + ".");
  if (itemId) return matches(itemId);
  const chapter = record.key.split(":")[2] ?? "steel";
  return chapterSubject(chapter) === subject &&
    (!session || session.items.every(({ itemId }: { itemId: string }) => matches(itemId)));
}

function rowFor(owner: string, record: Operation) {
  const { kind, event, itemId, revision } = inspectValue(record.key, record.value);
  return [owner, record.id, kind, itemId ?? "", revision ?? record.revision ?? "", event?.at ?? record.at,
    event?.day ?? "", event?.choice ?? "", event?.correct ?? "", event?.independent ?? "",
    record.key, record.value ?? "", record.value === null, record.at, JSON.stringify(record.parents)];
}

// Instantiated once per owner's Durable Object. Network awaits in one write
// must not let the next writer read the old sheet before the append lands.
export function createJournalQueue(storage: Pick<SyncKvStorage, "get" | "put">) {
  let tail = Promise.resolve();
  return (write: JournalWrite, ids: string[]) => {
    const current = tail.then(async () => {
      // A later offline batch can name a coalesced operation as its parent.
      // Only ID pairs cross into storage, and only after a successful append.
      const known: Alias[] = [];
      for (const id of new Set(ids)) {
        const saved = storage.get<string>(id);
        if (saved) known.push([id, saved]);
      }
      for (const [id, saved] of await write(known)) storage.put(id, saved);
    });
    tail = current.catch(() => {});
    return current;
  };
}

export function createSteelService(sheets: SheetsClient) {
  async function journal(env: Env, owner: string, subject: Subject, batch?: Operation[], aliases = new Map<string, string>()) {
    const account = env.GOOGLE_SERVICE_ACCOUNT_JSON;
    const sheet = sheetId(env, subject);
    if (!account || !sheet) throw new SheetsError(503);
    const operations = new Map<string, Operation>();
    const histories = new Map<string, string>();
    const attempts = new Map<string, string>();
    const sessions = new Map<string, string>();
    const checkSessions = batch?.some(op => recordKind(op.key) === "session");
    function remember(record: Operation) {
      if (!belongs(record, subject)) throw new SheetsError(502);
      if (operations.has(record.id)) return;
      const kind = recordKind(record.key);
      if (kind === "history") {
        if (histories.has(record.key)) return;
        const { event } = inspectValue(record.key, record.value);
        if (event?.attemptId && attempts.has(event.attemptId)) return;
        histories.set(record.key, record.value!);
        if (event?.attemptId) attempts.set(event.attemptId, record.key);
      } else if (checkSessions && kind === "session") {
        // Index the first copy without dropping legacy rows or their references.
        const key = sessionKey(record);
        if (!sessions.has(key)) sessions.set(key, record.id);
      }
      operations.set(record.id, record);
    }
    let journalTitle: string | undefined;
    for await (const { title, rows } of sheets.journalPages(account, sheet)) {
      if (!journalTitle) {
        const header = rows.shift();
        if (!Array.isArray(header) || header.length !== HEADERS.length ||
            HEADERS.some((column, index) => header[index] !== column)) throw new SheetsError(502);
        journalTitle = title;
      }
      try {
        for (const [key, id, kind, , revision, , , , , , path, value, deleted, at, parents] of rows) {
          if (key !== owner) continue;
          remember(parseOperation({ id, key: path, value: deleted === true ? null : value ?? "", at,
            parents: JSON.parse(parents), revision: kind === "note" && revision ? revision : undefined }));
        }
      } catch { throw new SheetsError(502); }
    }

    if (!journalTitle) throw new SheetsError(502);
    if (!batch) return { operations: [...operations.values()] };

    const added: Operation[] = [];
    const acknowledged: string[] = [];
    for (const input of batch) {
      const kind = recordKind(input.key);
      const isSession = kind === "session";
      const record = isSession && aliases.size ? { ...input,
        parents: [...new Set(input.parents.map(id => aliases.get(id) ?? id))].sort() } : input;
      const existing = operations.get(record.id);
      const alias = aliases.get(record.id);
      if (existing) {
        if (JSON.stringify(existing) !== JSON.stringify(record)) throw new InputError("Journal ID reused");
      } else if (alias) {
        const saved = operations.get(alias);
        if (!isSession || !saved || sessionKey(saved) !== sessionKey(record)) throw new InputError("Journal ID reused");
      } else {
        if (record.parents.some((id) => operations.get(id)?.key !== record.key)) {
          throw new InputError("Invalid journal parent");
        }
        const duplicate = isSession && sessions.get(sessionKey(record));
        if (duplicate) {
          aliases.set(record.id, duplicate);
          acknowledged.push(record.id);
          continue;
        }
        if (kind === "history") {
          const prior = histories.get(record.key);
          if (prior !== undefined) {
            if (prior !== record.value) throw new InputError("History ID reused");
            acknowledged.push(record.id);
            continue;
          }
          const { event } = inspectValue(record.key, record.value);
          if (event?.attemptId && attempts.has(event.attemptId)) throw new InputError("Attempt ID reused");
        }
        remember(record);
        added.push(record);
      }
      acknowledged.push(record.id);
    }
    if (added.length) await sheets.appendJournal(account, sheet, journalTitle, added.map((record) => rowFor(owner, record)));
    return { acknowledged, operations: [...operations.values()] };
  }

  return async function steel(endpoint: string, request: Request, env: Env, owner: string, subject: Subject = "structure") {
    if (endpoint === "/steel/state") return journal(env, owner, subject);
    const body = await readRequestBody(request);
    if (!body || typeof body !== "object" || !("operations" in body) || !Array.isArray(body.operations) ||
        body.operations.length === 0 || body.operations.length > 40) throw new InputError("Invalid steel journal batch");
    const batch = body.operations.map(parseOperation);
    if (!batch.every(op => belongs(op, subject))) throw new InputError("Wrong subject");

    // Keep the full history and typed validation/Sheets errors in this Worker.
    // Resolve aliases inside the queue so concurrent requests see the previous write.
    let result: ReturnType<typeof journal> | undefined;
    const ids = batch.flatMap(op => recordKind(op.key) === "session" ? [op.id, ...op.parents] : [op.id]);
    await env.JOURNAL_LOCK.getByName(subject === "structure" ? owner : subject + ":" + owner).run(async known => {
      const aliases = new Map(known);
      result = journal(env, owner, subject, batch, aliases);
      return result.then(() => [...aliases].slice(known.length), () => []);
    }, ids);
    if (!result) throw new SheetsError(503);
    return result;
  };
}
