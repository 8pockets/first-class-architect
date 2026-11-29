import { dailyPlan, deriveLearning, jstDay } from "../../principle_catalog/static/adaptive-learning.js";
import { publishedCatalog, type Catalog } from "./catalog.ts";
import {
  attemptRow, DAILY_MINUTES, InputError, eventId, lessonRow, materializeAttempts, materializeLessonEvents,
  materializeState, parseAttempt, parseBatch, parseLearningRows, parseLessonEvent, parseSettings, settingsRow,
  type Attempt, type AttemptInput, type LessonEvent, type LessonInput,
} from "./learning-data.ts";
import { LEARNING_HEADERS } from "./sheet-schema.ts";
import { SheetsError, type createCatalogReader, type SheetsClient } from "./sheets.ts";

const MAX_BODY_BYTES = 256 * 1024;
const LEARNING_TABS = Object.keys(LEARNING_HEADERS);
const MAX_FUTURE_MS = 5 * 60_000;

export class PayloadTooLarge extends InputError {}

export async function readRequestBody(request: Request): Promise<unknown> {
  if (!request.body || !/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type") ?? "")) {
    throw new InputError("JSON is required");
  }
  if (Number(request.headers.get("Content-Length")) > MAX_BODY_BYTES) throw new PayloadTooLarge();
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new PayloadTooLarge();
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return JSON.parse(chunks.join(""));
  } catch (error) {
    if (error instanceof PayloadTooLarge) throw error;
    throw new InputError("Invalid JSON");
  } finally {
    reader.releaseLock();
  }
}

function gradeAttempt(event: AttemptInput, catalog: Catalog, receivedAt: string): Attempt | string {
  const revision = catalog.questions.get(`${event.questionId}/${event.questionRevision}`);
  if (!revision) {
    return [...catalog.questions.values()].some((question) => question.questionId === event.questionId)
      ? "invalid_revision" : "unknown_question";
  }
  if (!["published", "retired"].includes(revision.status)
      || (revision.validFrom && event.answeredAt < revision.validFrom)
      || (revision.validUntil && event.answeredAt >= revision.validUntil)) return "invalid_revision";
  const { correctChoiceId, topicId } = revision;
  return { event, topicId, correctChoiceId, isCorrect: event.selectedChoiceId === correctChoiceId, receivedAt };
}

function confirmLesson(event: LessonInput, catalog: Catalog, receivedAt: string): LessonEvent | string {
  const revision = catalog.lessons.get(`${event.lessonId}/${event.lessonRevision}`);
  if (!revision || !["published", "retired"].includes(revision.status)) return "invalid_lesson_revision";
  return { event, receivedAt };
}

type Input = { eventId: string };
type Stored<T extends Input> = { event: T };
type StoredEvent = Attempt | LessonEvent;
type Acknowledgement = { eventId: string | null; status: "accepted" | "duplicate" | "rejected"; reason?: string;
  isCorrect?: boolean; correctChoiceId?: string };

function ack(record: StoredEvent, status: "accepted" | "duplicate"): Acknowledgement {
  const result: Acknowledgement = { eventId: record.event.eventId, status };
  if ("isCorrect" in record) {
    result.isCorrect = record.isCorrect;
    result.correctChoiceId = record.correctChoiceId;
  }
  return result;
}

function rejected(id: string | null, reason: string): Acknowledgement {
  return { eventId: id, status: "rejected", reason };
}

function samePayload<T extends Input>(stored: Stored<T>, event: T): boolean {
  return JSON.stringify(stored.event) === JSON.stringify(event);
}

async function syncBatch<T extends Input, R extends Stored<T> & StoredEvent>({
  events, parse, read, materialize, append,
}: {
  events: unknown[];
  parse: (raw: unknown) => T;
  read: () => Promise<Map<string, R>>;
  materialize: (input: T, now: string) => Promise<R | string>;
  append: (rows: R[]) => Promise<void>;
}) {
  const now = new Date().toISOString();
  const latestAllowed = new Date(Date.parse(now) + MAX_FUTURE_MS).toISOString();
  const existing = await read();
  const staged = new Map<string, R>();
  const declined = new Map<string, { event: T; reason: string }>();
  const results: (Acknowledgement | { event: T; disposition: "accepted" | "duplicate" })[] = [];

  for (const raw of events) {
    let event: T;
    try { event = parse(raw); }
    catch {
      const id = raw && typeof raw === "object" && "eventId" in raw ? eventId(raw.eventId) : null;
      results.push(rejected(id, "invalid_event"));
      continue;
    }
    const { eventId: id } = event;
    const stored = existing.get(id);
    const pending = staged.get(id);
    const priorRejection = declined.get(id);
    if (priorRejection) {
      results.push(rejected(id, samePayload(priorRejection, event) ? priorRejection.reason : "event_id_conflict"));
      continue;
    }
    if (stored || pending) {
      const previous = stored ?? pending;
      if (previous && !samePayload(previous, event)) results.push(rejected(id, "event_id_conflict"));
      else if (stored) results.push(ack(stored, "duplicate"));
      else results.push({ event, disposition: "duplicate" });
      continue;
    }
    const occurredAt = "answeredAt" in event ? event.answeredAt : "occurredAt" in event ? event.occurredAt : null;
    if (typeof occurredAt !== "string" || occurredAt > latestAllowed) {
      declined.set(id, { event, reason: "timestamp_in_future" });
      results.push(rejected(id, "timestamp_in_future"));
      continue;
    }
    const record = await materialize(event, now);
    if (typeof record === "string") {
      declined.set(id, { event, reason: record });
      results.push(rejected(id, record));
    } else {
      staged.set(id, record);
      results.push({ event, disposition: "accepted" });
    }
  }

  let canonical = existing;
  if (staged.size) {
    await append([...staged.values()]);
    // Parallel requests can both append. Only the first physical row is authoritative.
    canonical = await read();
  }
  return {
    results: results.map((result) => {
      if ("status" in result) return result;
      const id = result.event.eventId;
      const persisted = canonical.get(id);
      if (!persisted) throw new SheetsError(502);
      return samePayload(persisted, result.event) ? ack(persisted, result.disposition) : rejected(id, "event_id_conflict");
    }),
    serverTime: new Date().toISOString(),
  };
}

export function createLearningService(sheets: SheetsClient, catalogs: ReturnType<typeof createCatalogReader>) {
  return async function route(endpoint: string, request: Request, env: Env) {
    const { GOOGLE_SERVICE_ACCOUNT_JSON: account, LEARNING_SPREADSHEET_ID: learning, CATALOG_SPREADSHEET_ID: catalogId } = env;
    if (!account || !learning || !catalogId || learning === catalogId) throw new SheetsError(503);
    const read = async () => parseLearningRows(await sheets.batchGet(account, learning, LEARNING_TABS));
    if (endpoint === "/state" || endpoint === "/daily-plan") {
      const query = new URL(request.url).searchParams.getAll("minutes");
      const requested = DAILY_MINUTES.find((minutes) => String(minutes) === query[0]);
      if (endpoint === "/daily-plan" && (query.length > 1 || (query.length && requested === undefined))) {
        throw new InputError("Unsupported learning time");
      }
      const [data, definition] = await Promise.all([read(), catalogs.definition(account, catalogId)]);
      const now = new Date();
      const catalog = publishedCatalog(definition, now);
      if (endpoint === "/state") {
        const state = materializeState(data, now);
        const { algorithmVersion, mastery, reviewQueue, activity } = deriveLearning(catalog, state.attempts, now.getTime());
        return { ...state, catalogVersion: catalog.catalogVersion, algorithmVersion, mastery, reviewQueue, activity };
      }
      const progress = deriveLearning(catalog, materializeAttempts(data), now.getTime());
      const plan = dailyPlan(catalog, progress, materializeLessonEvents(data), requested ?? data.settings.dailyMinutes);
      return { ...plan, catalogVersion: catalog.catalogVersion, algorithmVersion: progress.algorithmVersion,
        date: jstDay(now.getTime()), serverTime: now.toISOString() };
    }

    const body = await readRequestBody(request);
    if (endpoint === "/settings") {
      const settings = parseSettings(body);
      await read(); // Check the schema and the single settings row before changing any cells.
      const updatedAt = new Date().toISOString();
      await sheets.write(account, learning, "Settings!A2:E2", [settingsRow(settings, updatedAt)], "update");
      return materializeState(await read());
    }

    const events = parseBatch(body);
    let definition: Catalog | undefined;
    const freshCatalog = async () => definition ??= await catalogs.definition(account, catalogId, true);
    if (endpoint === "/attempts:sync") {
      return syncBatch({
        events, parse: parseAttempt, read: async () => (await read()).attempts,
        materialize: async (event, now) => gradeAttempt(event, await freshCatalog(), now),
        append: (rows) => sheets.write(account, learning, "Attempts!A:M", rows.map(attemptRow), "append"),
      });
    }
    return syncBatch({
      events, parse: parseLessonEvent, read: async () => (await read()).lessonEvents,
      materialize: async (event, now) => confirmLesson(event, await freshCatalog(), now),
      append: (rows) => sheets.write(account, learning, "LessonEvents!A:G", rows.map(lessonRow), "append"),
    });
  };
}
