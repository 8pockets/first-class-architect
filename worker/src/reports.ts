import { analyzeItems, jstDay, masteryNames, masteryStats, projectEvents, NOTE, projectJournal, recordKind } from "../../principle_catalog/static/steel-journal.js";
import { chapterSubject, sheetId, type Subject } from "./subjects.ts";
import { sortedFavorites } from "../../principle_catalog/static/favorites.js";
import { REPORT_LAYOUT, SheetsError, type Report, type SheetsClient } from "./sheets.ts";

type Question = {
  archive?: string; manualOnly?: boolean;
  equivalent?: { itemId: string; revision: string }[];
  chapter: string; title: string; section: string; sectionTitle: string;
  itemId: string; revision: string; number: string; anchor: string; prompt: string;
};
type Operation = { id: string; key: string; value: string | null; at: string; parents: string[] };
const inJapan = (date: Date) => new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 19).replace("T", " ");
type Counts = { chapter: string; section: string; tried: number; weak: number; improving: number; recovered: number };
const PERFORMANCE = 152400001, GROUPS = 152400002, PLAN = 152400003, FAVORITES = 152400004, MASTERY = 152400005;

async function fingerprint(source: unknown) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(source)));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

// A late offline view can turn an independent answer into practice. Match
// answer-history.js: views precede answers when the timestamps are equal.
type HistoryEvent = { id: string; itemId: string; revision: string; day: string; type: string; at: string; independent?: boolean };
function answerInputs(events: HistoryEvent[]) {
  const first = new Map<string, HistoryEvent>();
  const key = (e: HistoryEvent) => [e.itemId, e.revision, e.day].join("|");
  for (const e of events) {
    if (e.type === "rating") continue;
    const prior = first.get(key(e));
    if (!prior || e.at < prior.at || (e.at === prior.at && e.type === "view")) first.set(key(e), e);
  }
  return events.filter(e => e.type !== "view").map(e =>
    e.type === "rating" ? [e.id] : [e.id, e.independent && first.get(key(e))?.type === "view"]);
}

export async function reviewReports(questions: Question[], operations: Operation[], now: Date, origin: string,
  current: ReadonlyMap<number, string> = new Map()): Promise<Report[]> {
  if (!Array.isArray(questions) || !questions.length) throw new Error("Missing question metadata");
  const catalog = await fingerprint([origin, questions]);
  const equivalents = Object.fromEntries(questions.flatMap(q =>
    (q.equivalent ?? []).map(old => [old.itemId, { fromRevision: old.revision, itemId: q.itemId, revision: q.revision }])));
  const events = projectEvents(
    operations.filter(op => recordKind(op.key) === "history").map(op => JSON.parse(op.value!)), equivalents,
  );
  const { favoriteDates } = projectJournal(operations.filter(op => recordKind(op.key) === "favorite"));
  const notes = operations.filter(op => op.key.startsWith(NOTE) && favoriteDates.has(op.key.slice(NOTE.length)));
  const study = REPORT_LAYOUT + await fingerprint([catalog, jstDay(now), answerInputs(events)]);
  const stars = REPORT_LAYOUT + await fingerprint([catalog, [...favoriteDates], notes.map(note => note.id)]);
  const reports: Report[] = [];
  if ([PERFORMANCE, GROUPS, PLAN, MASTERY].some(id => current.get(id) !== study)) {
    reports.push(...studyReports(questions.filter(q => !q.archive), events, now, origin, study).filter(r => current.get(r.id) !== study));
  }
  if (current.get(FAVORITES) !== stars) reports.push(favoritesReport(questions, favoriteDates, notes, origin, stars));
  return reports;
}

function studyReports(questions: Question[], events: HistoryEvent[], now: Date, origin: string, version: string): Report[] {
  const day = jstDay(now);
  const timestamp = inJapan(now);
  const items = questions.map(q => ({ ...q, group: q.chapter, tier: 1 }));
  const entries = analyzeItems(items, events, day);
  const levelColumns = ["習熟度レベル", "習熟度名"];
  const performance: Report = { id: PERFORMANCE, title: "問題別成績", version, timestamp, legacyWidth: 15, v2Width: 13,
    columnWidths: [160, 204, 232, 134, 100, 64, 64, 108, 64, 120, 142, 340, 366, 126, 136], rows: [[
    "問題番号", "チャプター", "小項目", "状態", "独力の試行", "正解", "誤答", "分からない", "練習",
    "最終独力日", "直近の独力結果", "学習ID", "問題の版", ...levelColumns,
  ]] };
  const columns = ["苦手（改善中含む）", "独力で試した問題数", "うち改善中", "克服"];
  const groups: Report = { id: GROUPS, title: "苦手分野", version, timestamp, legacyWidth: 7,
    columnWidths: [204, 232, 170, 166, 110, 80],
    rows: [["チャプター", "区分・小項目", ...columns]] };
  const plan: Report = { id: PLAN, title: "復習予定", version, timestamp, legacyWidth: 10, v2Width: 8,
    columnWidths: [160, 204, 232, 136, 134, 182, 120, 90, 126, 136], rows: [[
    "復習予定日", "チャプター", "小項目", "問題番号", "状態", "思い出せる確率（%）", "安定度（日）",
    "難易度", ...levelColumns,
  ]] };
  const mastery: Report = { id: MASTERY, title: "習熟度", version, timestamp, legacyWidth: 0,
    columnWidths: [204, 100, 100, 120, 126, 140, 150, 126, 112, 138],
    rows: [["チャプター", "問題数", "判定済み", "平均習熟度",
      ...masteryNames.map((name: string, level: number) => `Lv.${level} ${name}`)]] };
  const overall = Array<number>(masteryNames.length).fill(0);
  const levelsByChapter = new Map<string, number[]>();
  const chapters = new Map<string, Counts>(), sections = new Map<string, Counts>();
  for (const { item, status } of entries) {
    const { title, sectionTitle, number, itemId, revision, chapter, anchor } = item;
    const question = { text: number, uri: new URL(`/chapters/${chapter}/#${anchor}`, origin).href };
    const last = status.latestIndependent;
    const result = last ? last.correct === null ? "分からない" : last.correct ? "正解" : "誤答" : "";
    const tries = status.independentAnswers.length;
    const levels = levelsByChapter.get(chapter) ?? Array<number>(masteryNames.length).fill(0);
    levels[status.level]++;
    levelsByChapter.set(chapter, levels);
    overall[status.level]++;
    const level = [status.level, masteryNames[status.level]];
    performance.rows.push([question, title, sectionTitle, status.statusLabel, tries, status.correct, status.wrong,
      status.unknown, status.answers.length - tries, last?.day ?? "", result, itemId, revision, ...level]);
    for (const [counts, id, section] of [[chapters, chapter, "章全体"],
      [sections, chapter + "/" + item.section, sectionTitle]] as const) {
      const row = counts.get(id) ?? { chapter: title, section, tried: 0, weak: 0, improving: 0, recovered: 0 };
      row.tried += Number(tries > 0);
      row.weak += Number(status.priority);
      row.improving += Number(status.improving);
      row.recovered += Number(status.recovered);
      counts.set(id, row);
    }
    if (!item.manualOnly && status.nextReviewDay) {
      const memory = status.memory;
      plan.rows.push([status.nextReviewDay, title, sectionTitle, question, status.statusLabel,
        memory ? Math.round(status.retrievability * 1000) / 10 : "",
        memory ? Math.round(memory.stability * 1000) / 1000 : "",
        memory ? Math.round(memory.difficulty * 100) / 100 : "", ...level]);
    }
  }
  function addDistribution(label: string, counts: number[]) {
    const { total, measured, average } = masteryStats(counts);
    mastery.rows.push([label, total, measured, average ?? "", ...counts]);
  }
  addDistribution("全章", overall);
  for (const [id, counts] of levelsByChapter) addDistribution(chapters.get(id)!.chapter, counts);
  // Keep only the detail counts numeric so SUM(C:C) counts each question once.
  for (const row of chapters.values()) {
    const summary = [row.weak, row.tried, row.improving, row.recovered].map(n => n + "問");
    groups.rows.push([row.chapter, row.section, ...summary]);
  }
  groups.detailHeader = groups.rows.length;
  groups.rows.push(["チャプター", "小項目別の内訳", ...columns]);
  for (const row of sections.values()) {
    groups.rows.push([row.chapter, row.section, row.weak, row.tried, row.improving, row.recovered]);
  }
  const [header, ...scheduled] = plan.rows;
  plan.rows = [header, ...scheduled.sort((a, b) => String(a[0]).localeCompare(String(b[0])))];
  return [performance, groups, plan, mastery];
}

function favoritesReport(questions: Question[], favoriteDates: Map<string, string>, notes: Operation[], origin: string, version: string): Report {
  const favorites: Report = {
    id: FAVORITES, title: "お気に入り", version, legacyWidth: 7, columnWidths: [164, 148, 126, 176, 360, 320],
    rows: [["登録日時", "チャプター", "問題番号", "小項目", "問題文", "理解メモ"]],
  };
  const { values } = projectJournal(notes);
  const byId = new Map(questions.map(q => [q.itemId, q]));
  for (const [itemId, at] of sortedFavorites(favoriteDates)) {
    const q = byId.get(itemId);
    if (!q) continue;
    const path = q.archive ? q.chapter + "/" + q.archive : q.chapter;
    const question = { text: q.number, uri: new URL(`/chapters/${path}/#${q.anchor}`, origin).href };
    favorites.rows.push([inJapan(new Date(at)), q.title, question, q.sectionTitle, q.prompt, values.get(NOTE + itemId) ?? ""]);
  }
  return favorites;
}

// A slow write from another device can land after a newer one. Check the
// append-only history after publishing and converge without retrying any answers.
export async function refreshReports(env: Env, origin: string, sheets: SheetsClient, initial: Operation[],
  readLatest: () => Promise<Operation[]>, subject: Subject = "structure") {
  const asset = await env.ASSETS.fetch(new URL("/assets/review-items.json", origin));
  if (!asset.ok) throw new Error("Unavailable question metadata");
  const questions = (await asset.json<Question[]>()).filter(q => chapterSubject(q.chapter) === subject);
  if (questions.some(q => (q.chapter === "steel" && Number(/^K6-R(\d+) /.exec(q.number)?.[1]) >= 6) ||
      (q.chapter === "rc" && Number(/^K7-R(\d+) /.exec(q.number)?.[1]) >= 3))) {
    const archive = await env.ASSETS.fetch(new URL("/assets/archived-items.json", origin));
    if (!archive.ok) throw new Error("Unavailable question archive");
    questions.push(...(await archive.json<Question[]>()).filter(q => chapterSubject(q.chapter) === subject));
  }
  let operations = initial;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const updated = await sheets.replaceReports(env.GOOGLE_SERVICE_ACCOUNT_JSON, sheetId(env, subject),
        current => reviewReports(questions, operations, new Date(), origin, current));
      if (!updated) return;
    } catch (error) {
      // Concurrent initialization can reject one atomic addSheet batch.
      if (!(attempt === 0 && error instanceof SheetsError && error.upstreamStatus === 400)) throw error;
      operations = await readLatest();
      continue;
    }
    const latest = await readLatest();
    // Favorites and notes reuse their keys on every edit, but each operation has its own ID.
    const known = new Set(operations.map(op => op.id));
    if (!latest.some(op => !known.has(op.id) && ["history", "favorite", "note"].includes(recordKind(op.key)))) return;
    operations = latest;
  }
  throw new Error("History changed while updating review reports");
}
