import { LEARNING_HEADERS } from "./sheet-schema.ts";
import { SheetsError } from "./sheets.ts";

export const OWNER_ID = "owner";
export const MAX_BATCH = 50;
export const DAILY_MINUTES = [5, 15, 30, 60] as const;
const TIMEZONE = "Asia/Tokyo";
const MODES = ["diagnostic", "practice", "review"] as const;
const CONFIDENCE = ["certain", "unsure", "guess"] as const;
const CHOICES = ["true", "false"] as const;
const LESSON_TYPES = ["completed"] as const;
const STABLE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
const EVENT_ID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

export class InputError extends Error {}

function check(condition: unknown): asserts condition {
  if (!condition) throw new InputError("Invalid learning data");
}

function fieldObject(value: unknown, keys: readonly string[], optional: readonly string[] = []) {
  check(value !== null && typeof value === "object" && !Array.isArray(value));
  const fields = value as Record<string, unknown>;
  check(keys.every((key) => Object.hasOwn(fields, key)) && Object.keys(fields).every((key) => keys.includes(key) || optional.includes(key)));
  return fields;
}

function oneOf<T extends string | number>(value: unknown, options: readonly T[]): T {
  check(options.includes(value as T));
  return value as T;
}

function integer(value: unknown, min = 1): number {
  check(typeof value === "number" && Number.isSafeInteger(value) && value >= min);
  return value;
}

function stableId(value: unknown): string {
  check(typeof value === "string" && STABLE_ID.test(value));
  return value;
}

export function eventId(value: unknown): string | null {
  return typeof value === "string" && EVENT_ID.test(value) ? value.toLowerCase() : null;
}

function requiredEventId(value: unknown): string {
  const id = eventId(value);
  check(id);
  return id;
}

function timestamp(value: unknown): string {
  check(typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value));
  const iso = value.length === 20 ? value.slice(0, -1) + ".000Z" : value;
  const date = new Date(iso);
  check(Number.isFinite(date.getTime()) && date.toISOString() === iso);
  return iso;
}

function examDate(value: unknown): string | null {
  if (value === null) return null;
  check(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value));
  timestamp(`${value}T00:00:00Z`);
  return value;
}

export function parseBatch(body: unknown): unknown[] {
  const { events } = fieldObject(body, ["events"]);
  check(Array.isArray(events) && events.length > 0 && events.length <= MAX_BATCH);
  return events;
}

export function parseAttempt(value: unknown) {
  const raw = fieldObject(value, ["eventId", "questionId", "questionRevision", "mode", "selectedChoiceId", "confidence", "answeredAt"], ["elapsedMs"]);
  return normalizeAttempt(raw);
}

function normalizeAttempt(raw: Record<string, unknown>) {
  return {
    eventId: requiredEventId(raw.eventId),
    questionId: stableId(raw.questionId),
    questionRevision: integer(raw.questionRevision),
    mode: oneOf(raw.mode, MODES),
    selectedChoiceId: oneOf(raw.selectedChoiceId, CHOICES),
    confidence: oneOf(raw.confidence, CONFIDENCE),
    elapsedMs: raw.elapsedMs === null || raw.elapsedMs === undefined ? null : integer(raw.elapsedMs, 0),
    answeredAt: timestamp(raw.answeredAt),
  };
}

export function parseLessonEvent(value: unknown) {
  const raw = fieldObject(value, ["eventId", "lessonId", "lessonRevision", "eventType", "occurredAt"]);
  return {
    eventId: requiredEventId(raw.eventId),
    lessonId: stableId(raw.lessonId),
    lessonRevision: integer(raw.lessonRevision),
    eventType: oneOf(raw.eventType, LESSON_TYPES),
    occurredAt: timestamp(raw.occurredAt),
  };
}

export function parseSettings(value: unknown) {
  const raw = fieldObject(value, ["targetExamDate", "dailyMinutes"]);
  return { targetExamDate: examDate(raw.targetExamDate), dailyMinutes: oneOf(raw.dailyMinutes, DAILY_MINUTES) };
}

export type AttemptInput = ReturnType<typeof parseAttempt>;
export type LessonInput = ReturnType<typeof parseLessonEvent>;
type SettingsInput = ReturnType<typeof parseSettings>;
export type Attempt = {
  event: AttemptInput;
  topicId: string;
  correctChoiceId: (typeof CHOICES)[number];
  isCorrect: boolean;
  receivedAt: string;
};
export type LessonEvent = { event: LessonInput; receivedAt: string };
type Settings = SettingsInput & { timezone: typeof TIMEZONE; updatedAt: string | null };

function checkedRows(value: unknown, headers: readonly string[]): unknown[][] {
  check(Array.isArray(value) && Array.isArray(value[0]));
  const [actual, ...rows] = value;
  check(actual.length === headers.length && headers.every((header, i) => header === actual[i]));
  return rows.map((row) => {
    check(Array.isArray(row) && row.length <= headers.length);
    return row;
  });
}

function readAttempt(row: unknown[]): Attempt {
  const [eventId, owner, questionId, questionRevision, topicId, mode, selectedChoiceId, correctChoice,
    isCorrect, confidence, elapsedMs, answeredAt, receivedAt] = row;
  check(owner === OWNER_ID);
  const event = normalizeAttempt({ eventId, questionId, questionRevision, mode, selectedChoiceId, confidence,
    elapsedMs: elapsedMs === "" ? null : elapsedMs, answeredAt });
  const correctChoiceId = oneOf(correctChoice, CHOICES);
  check(typeof isCorrect === "boolean" && isCorrect === (event.selectedChoiceId === correctChoiceId));
  return { event, topicId: stableId(topicId), correctChoiceId, isCorrect, receivedAt: timestamp(receivedAt) };
}

function readLesson(row: unknown[]): LessonEvent {
  const [eventId, owner, lessonId, lessonRevision, eventType, occurredAt, receivedAt] = row;
  check(owner === OWNER_ID);
  return { event: parseLessonEvent({ eventId, lessonId, lessonRevision, eventType, occurredAt }), receivedAt: timestamp(receivedAt) };
}

function readSettings(rows: unknown[][]): Settings {
  if (!rows.length) return { targetExamDate: null, dailyMinutes: 30, timezone: TIMEZONE, updatedAt: null };
  check(rows.length === 1);
  const [owner, target, dailyMinutes, timezone, updatedAt] = rows[0];
  check(owner === OWNER_ID && timezone === TIMEZONE);
  return { ...parseSettings({ targetExamDate: target === "" ? null : target, dailyMinutes }), timezone, updatedAt: timestamp(updatedAt) };
}

function firstRows<T extends { event: { eventId: string } }>(rows: T[]): Map<string, T> {
  const indexed = new Map<string, T>();
  let conflictingRows = 0;
  for (const row of rows) {
    const previous = indexed.get(row.event.eventId);
    if (!previous) indexed.set(row.event.eventId, row);
    else if (JSON.stringify(previous.event) !== JSON.stringify(row.event)) conflictingRows++;
  }
  if (conflictingRows) console.warn({ route: "learning", conflictingRows });
  return indexed;
}

export function parseLearningRows(rows: Record<string, unknown>) {
  try {
    const meta = checkedRows(rows.Meta, LEARNING_HEADERS.Meta).filter(([key]) => key === "schema_version");
    check(meta.length === 1 && [1, "1"].includes(meta[0][1] as string | number));
    return {
      settings: readSettings(checkedRows(rows.Settings, LEARNING_HEADERS.Settings)),
      attempts: firstRows(checkedRows(rows.Attempts, LEARNING_HEADERS.Attempts).map(readAttempt)),
      lessonEvents: firstRows(checkedRows(rows.LessonEvents, LEARNING_HEADERS.LessonEvents).map(readLesson)),
    };
  } catch {
    throw new SheetsError(502);
  }
}

export function attemptRow({ event, topicId, correctChoiceId, isCorrect, receivedAt }: Attempt) {
  return [event.eventId, OWNER_ID, event.questionId, event.questionRevision, topicId, event.mode,
    event.selectedChoiceId, correctChoiceId, isCorrect, event.confidence, event.elapsedMs ?? "", event.answeredAt, receivedAt];
}

export function lessonRow({ event, receivedAt }: LessonEvent) {
  return [event.eventId, OWNER_ID, event.lessonId, event.lessonRevision, event.eventType, event.occurredAt, receivedAt];
}

export function settingsRow(settings: SettingsInput, updatedAt: string) {
  return [OWNER_ID, settings.targetExamDate ?? "", settings.dailyMinutes, TIMEZONE, updatedAt];
}

type LearningData = ReturnType<typeof parseLearningRows>;

export function materializeAttempts(data: LearningData) {
  return [...data.attempts.values()].map(({ event, topicId, correctChoiceId, isCorrect, receivedAt }) =>
    ({ ...event, topicId, correctChoiceId, isCorrect, receivedAt }));
}

export function materializeLessonEvents(data: LearningData) {
  return [...data.lessonEvents.values()].map(({ event, receivedAt }) => ({ ...event, receivedAt }));
}

const order = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

export function materializeState(data: LearningData, now = new Date()) {
  return {
    settings: data.settings,
    attempts: materializeAttempts(data).sort((a, b) => order(a.answeredAt, b.answeredAt) || order(a.eventId, b.eventId)),
    lessonEvents: materializeLessonEvents(data).sort((a, b) => order(a.occurredAt, b.occurredAt) || order(a.eventId, b.eventId)),
    serverTime: now.toISOString(),
  };
}
