import { inspectValue, recordKind, validateOperation } from "../../principle_catalog/static/steel-journal.js";
import { InputError } from "./learning-data.ts";
import { readRequestBody } from "./learning.ts";
import { STEEL_HEADERS } from "./sheet-schema.ts";
import { SheetsError, type SheetsClient } from "./sheets.ts";

type Operation = { id: string; key: string; value: string | null; at: string; parents: string[]; revision?: string };
const TAB = "SteelJournal";
const HEADERS = STEEL_HEADERS[TAB];

function parseOperation(input: unknown): Operation {
  try { return validateOperation(input); }
  catch { throw new InputError("Invalid steel journal operation"); }
}

function rowFor(owner: string, record: Operation) {
  const { kind, event, itemId, revision } = inspectValue(record.key, record.value);
  return [owner, record.id, kind, itemId ?? "", revision ?? record.revision ?? "", event?.at ?? record.at,
    event?.day ?? "", event?.choice ?? "", event?.correct ?? "", event?.independent ?? "",
    record.key, record.value ?? "", record.value === null, record.at, JSON.stringify(record.parents)];
}

export function createSteelService(sheets: SheetsClient) {
  return async function steel(endpoint: string, request: Request, env: Env, owner: string) {
    const account = env.GOOGLE_SERVICE_ACCOUNT_JSON;
    const sheet = env.LEARNING_SPREADSHEET_ID;
    if (!account || !sheet) throw new SheetsError(503);
    const operations = new Map<string, Operation>();
    const histories = new Map<string, string>();
    const attempts = new Map<string, string>();
    function remember(record: Operation) {
      if (operations.has(record.id)) return;
      if (recordKind(record.key) === "history") {
        if (histories.has(record.key)) return;
        const { event } = inspectValue(record.key, record.value);
        if (event?.attemptId && attempts.has(event.attemptId)) return;
        histories.set(record.key, record.value!);
        if (event?.attemptId) attempts.set(event.attemptId, record.key);
      }
      operations.set(record.id, record);
    }
    let firstPage = true;
    for await (const rows of sheets.journalPages(account, sheet, TAB)) {
      if (firstPage) {
        const header = rows.shift();
        if (!Array.isArray(header) || header.length !== HEADERS.length ||
            HEADERS.some((column, index) => header[index] !== column)) throw new SheetsError(502);
        firstPage = false;
      }
      try {
        for (const [key, id, kind, , revision, , , , , , path, value, deleted, at, parents] of rows) {
          if (key !== owner) continue;
          remember(parseOperation({ id, key: path, value: deleted === true ? null : value ?? "", at,
            parents: JSON.parse(parents), revision: kind === "note" && revision ? revision : undefined }));
        }
      } catch { throw new SheetsError(502); }
    }

    if (endpoint === "/steel/state") return { operations: [...operations.values()] };
    const body = await readRequestBody(request);
    if (!body || typeof body !== "object" || !("operations" in body) || !Array.isArray(body.operations) ||
        body.operations.length === 0 || body.operations.length > 40) throw new InputError("Invalid steel journal batch");

    const added: Operation[] = [];
    const acknowledged: string[] = [];
    for (const raw of body.operations) {
      const record = parseOperation(raw);
      const existing = operations.get(record.id);
      if (existing) {
        if (JSON.stringify(existing) !== JSON.stringify(record)) throw new InputError("Journal ID reused");
      } else {
        if (record.parents.some((id) => operations.get(id)?.key !== record.key)) {
          throw new InputError("Invalid journal parent");
        }
        if (recordKind(record.key) === "history") {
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
    if (added.length) await sheets.write(account, sheet, TAB, "A:O", added.map((record) => rowFor(owner, record)), "append");
    return { acknowledged, operations: [...operations.values()] };
  };
}
