import { CATALOG_HEADERS } from "./sheet-schema.ts";

type Row = Record<string, unknown>;
type CatalogTab = keyof typeof CATALOG_HEADERS;
export type CatalogRows = Record<CatalogTab, unknown>;

const statuses = ["draft", "reviewed", "published", "retired"] as const;
const subjects = ["planning", "environment", "law", "structure", "construction"] as const;
const choiceIds = ["true", "false"] as const;
const stableId = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;

function assert(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new Error(`Invalid catalog: ${reason}`);
}

function readRows(values: unknown, headers: readonly string[]): Row[] {
  assert(Array.isArray(values) && Array.isArray(values[0]), "missing headers");
  const [actual, ...data] = values;
  assert(actual.length === headers.length && headers.every((key, i) => actual[i] === key), "incorrect headers");
  return data.map((row) => {
    assert(Array.isArray(row) && row.length <= headers.length && row.some((cell) => !blank(cell)), "invalid data row");
    return Object.fromEntries(headers.map((header, i) => [header, row[i]]));
  });
}

function blank(value: unknown): boolean {
  return value === undefined || value === null || value === "";
}

function text(value: unknown, maxLength = 50_000): string {
  assert(typeof value === "string" && value.trim() && value.length <= maxLength, "expected text");
  return value;
}

function optionalText(value: unknown): string | null {
  return blank(value) ? null : text(value);
}

function id(value: unknown): string {
  assert(typeof value === "string" && stableId.test(value), "invalid identifier");
  return value;
}

function oneOf<T extends string>(value: unknown, values: readonly T[]): T {
  const match = values.find((choice) => choice === value);
  assert(match !== undefined, "unexpected enum value");
  return match;
}

function integer(value: unknown, min = 1, max = Number.MAX_SAFE_INTEGER): number {
  assert(typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max, "invalid integer");
  return value;
}

function jsonArray(value: unknown): unknown[] {
  const parsed: unknown = JSON.parse(text(value));
  assert(Array.isArray(parsed), "expected JSON array");
  return parsed;
}

function ids(value: unknown): string[] {
  const parsed = jsonArray(value).map(id);
  assert(new Set(parsed).size === parsed.length, "duplicate reference");
  return parsed;
}

function date(value: unknown): string | null {
  if (blank(value)) return null;
  const input = text(value, 30);
  const timestamp = /^\d{4}-\d{2}-\d{2}$/.test(input) ? `${input}T00:00:00Z` : input;
  assert(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(timestamp), "expected UTC date or timestamp");
  const parsed = new Date(timestamp);
  assert(Number.isFinite(parsed.getTime()), "invalid date");
  const normalized = parsed.toISOString();
  assert(normalized === timestamp || normalized.replace(".000Z", "Z") === timestamp, "invalid date");
  return normalized;
}

function readSource(row: Row) {
  return {
    sourceId: id(row.source_id),
    title: text(row.title),
    locator: text(row.locator),
    sourceType: text(row.source_type, 100),
    licenseNote: optionalText(row.license_note),
    verifiedAt: date(row.verified_at),
  };
}

function readTopic(row: Row) {
  return {
    topicId: id(row.topic_id),
    subject: oneOf(row.subject, subjects),
    parentId: blank(row.parent_id) ? null : id(row.parent_id),
    title: text(row.title),
    summary: optionalText(row.summary),
    prerequisiteIds: ids(row.prerequisite_ids_json),
    examWeight: integer(row.exam_weight, 1, 5),
    status: oneOf(row.status, statuses),
    sortOrder: integer(row.sort_order, 0),
  };
}

function readLesson(row: Row) {
  return {
    lessonId: id(row.lesson_id),
    revision: integer(row.revision),
    topicId: id(row.topic_id),
    title: text(row.title),
    bodyMarkdown: text(row.body_markdown),
    diagramKey: blank(row.diagram_key) ? null : id(row.diagram_key),
    estimatedMinutes: integer(row.estimated_minutes),
    sourceIds: ids(row.source_ids_json),
    status: oneOf(row.status, statuses),
  };
}

function readQuestion(row: Row) {
  const choices = jsonArray(row.choices_json).map((value) => {
    assert(typeof value === "object" && value !== null && "id" in value && "text" in value, "invalid choice");
    return { id: oneOf(value.id, choiceIds), text: text(value.text, 2000) };
  });
  assert(choices.length === 2 && choices[0].id !== choices[1].id, "choices must be true and false");
  const validFrom = date(row.valid_from);
  const validUntil = date(row.valid_until);
  assert(!validFrom || !validUntil || validFrom < validUntil, "invalid publishing interval");
  return {
    questionId: id(row.question_id),
    revision: integer(row.revision),
    topicId: id(row.topic_id),
    format: oneOf(row.format, ["true_false"] as const),
    stem: text(row.stem),
    choices,
    correctChoiceId: oneOf(row.correct_choice_id, choiceIds),
    explanationMarkdown: text(row.explanation_markdown),
    difficulty: blank(row.difficulty) ? null : integer(row.difficulty, 1, 5),
    examYear: blank(row.exam_year) ? null : integer(row.exam_year),
    examItem: optionalText(row.exam_item),
    sourceIds: ids(row.source_ids_json),
    validFrom,
    validUntil,
    status: oneOf(row.status, statuses),
  };
}

function indexBy<T>(items: T[], key: (item: T) => string): Map<string, T> {
  const indexed = new Map<string, T>();
  for (const item of items) {
    const value = key(item);
    assert(!indexed.has(value), "duplicate identifier or revision");
    indexed.set(value, item);
  }
  return indexed;
}

function assertAcyclic<T>(indexed: Map<string, T>, dependencies: (item: T) => string[]) {
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const visit = (key: string) => {
    if (visited.has(key)) return;
    assert(!visiting.has(key), "cyclic topic references");
    const item = indexed.get(key);
    assert(item, "unknown topic reference");
    visiting.add(key);
    for (const dependency of dependencies(item)) visit(dependency);
    visiting.delete(key);
    visited.add(key);
  };
  for (const key of indexed.keys()) visit(key);
}

export function parseCatalog(rows: CatalogRows) {
  const meta = indexBy(readRows(rows.Meta, CATALOG_HEADERS.Meta), (row) => id(row.key));
  const schemaVersion = meta.get("schema_version")?.value;
  assert(schemaVersion === 1 || schemaVersion === "1", "unsupported schema version");
  const version = meta.get("catalog_version")?.value;
  const catalogVersion = id(typeof version === "number" ? String(integer(version)) : version);
  const topics = indexBy(readRows(rows.Topics, CATALOG_HEADERS.Topics).map(readTopic), (topic) => topic.topicId);
  const sources = indexBy(readRows(rows.Sources, CATALOG_HEADERS.Sources).map(readSource), (source) => source.sourceId);
  const lessons = indexBy(readRows(rows.Lessons, CATALOG_HEADERS.Lessons).map(readLesson),
    (lesson) => `${lesson.lessonId}/${lesson.revision}`);
  const questions = indexBy(readRows(rows.Questions, CATALOG_HEADERS.Questions).map(readQuestion),
    (question) => `${question.questionId}/${question.revision}`);
  assertAcyclic(topics, (topic) => topic.parentId ? [topic.parentId] : []);
  assertAcyclic(topics, (topic) => topic.prerequisiteIds);
  for (const topic of topics.values()) {
    if (topic.status !== "published") continue;
    for (const dependency of [topic.parentId, ...topic.prerequisiteIds]) {
      assert(!dependency || topics.get(dependency)?.status === "published", "published topic depends on unpublished topic");
    }
  }
  for (const item of [...lessons.values(), ...questions.values()]) {
    const topic = topics.get(item.topicId);
    assert(topic, "unknown item topic");
    for (const sourceId of item.sourceIds) assert(sources.has(sourceId), "unknown source");
    if (item.status === "published") {
      assert(topic.status === "published", "published item references unpublished topic");
      assert(item.sourceIds.length && item.sourceIds.every((sourceId) => sources.get(sourceId)?.verifiedAt), "unverified published source");
    }
  }
  return { schemaVersion: 1, catalogVersion, topics, sources, lessons, questions };
}

export type Catalog = ReturnType<typeof parseCatalog>;

function latest<T extends { revision: number }>(items: T[], key: (item: T) => string): T[] {
  const selected = new Map<string, T>();
  for (const item of items) {
    const current = selected.get(key(item));
    if (!current || current.revision < item.revision) selected.set(key(item), item);
  }
  return [...selected.values()];
}

export function publishedCatalog(catalog: Catalog, now: Date) {
  const date = now.toISOString();
  const topics = [...catalog.topics.values()].filter((topic) => topic.status === "published")
    .sort((left, right) => left.sortOrder - right.sortOrder || left.topicId.localeCompare(right.topicId));
  const lessons = latest([...catalog.lessons.values()].filter((lesson) => lesson.status === "published"), (lesson) => lesson.lessonId);
  const questions = latest([...catalog.questions.values()].filter((question) =>
    question.status === "published" && (!question.validFrom || question.validFrom <= date)
    && (!question.validUntil || date < question.validUntil)), (question) => question.questionId);
  const sourceIds = new Set([...lessons, ...questions].flatMap((item) => item.sourceIds));
  return {
    schemaVersion: catalog.schemaVersion, catalogVersion: catalog.catalogVersion, topics, lessons, questions,
    sources: [...catalog.sources.values()].filter((source) => sourceIds.has(source.sourceId)),
  };
}
