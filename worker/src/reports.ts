import { analyzeItems, jstDay, NOTE, projectJournal, recordKind } from "../../principle_catalog/static/steel-journal.js";
import { sortedFavorites } from "../../principle_catalog/static/favorites.js";
import { SheetsError, type Report, type SheetsClient } from "./sheets.ts";

type Question = {
  chapter: string; title: string; section: string; sectionTitle: string;
  itemId: string; revision: string; number: string; anchor: string; prompt: string;
};
type Operation = { id: string; key: string; value: string | null; at: string; parents: string[] };
const inJapan = (date: Date) => new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 19).replace("T", " ");
type Counts = { chapter: string; section: string; tried: number; weak: number; improving: number; recovered: number };

export function reviewReports(questions: Question[], operations: Operation[], now: Date, origin: string): Report[] {
  if (!Array.isArray(questions) || !questions.length) throw new Error("Missing question metadata");
  const day = jstDay(now);
  const timestamp = inJapan(now);
  const events = operations.filter(op => recordKind(op.key) === "history").map(op => JSON.parse(op.value!));
  const items = questions.map(q => ({ ...q, group: q.chapter, tier: 1 }));
  const entries = analyzeItems(items, events, day);
  const performance: Report = { id: 152400001, title: "問題別成績", rows: [[
    "問題番号", "チャプター", "小項目", "状態", "独力の試行", "正解", "誤答", "分からない", "練習",
    "最終独力日", "直近の独力結果", "集計時刻（JST）", "問題リンク", "問題ID", "問題の版",
  ]] };
  const groups: Report = { id: 152400002, title: "苦手分野", rows: [[
    "チャプター", "小項目", "苦手（改善中含む）", "独力で試した問題数", "うち改善中", "克服", "集計時刻（JST）",
  ]] };
  const plan: Report = { id: 152400003, title: "復習予定", rows: [[
    "復習予定日", "チャプター", "小項目", "問題番号", "状態", "思い出せる確率（%）", "安定度（日）",
    "難易度", "集計時刻（JST）", "問題リンク",
  ]] };
  const counts = new Map<string, Counts>();
  for (const { item, status } of entries) {
    const { title, sectionTitle, number, itemId, revision, chapter, anchor } = item;
    const link = new URL(`/chapters/${chapter}/#${anchor}`, origin).href;
    const last = status.latestIndependent;
    const result = last ? last.correct === null ? "分からない" : last.correct ? "正解" : "誤答" : "";
    const tries = status.independentAnswers.length;
    performance.rows.push([number, title, sectionTitle, status.statusLabel, tries, status.correct, status.wrong,
      status.unknown, status.answers.length - tries, last?.day ?? "", result, timestamp, link, itemId, revision]);
    for (const [id, section] of [[chapter, "章全体"], [chapter + "/" + item.section, sectionTitle]]) {
      const row = counts.get(id) ?? { chapter: title, section, tried: 0, weak: 0, improving: 0, recovered: 0 };
      row.tried += Number(tries > 0);
      row.weak += Number(status.priority);
      row.improving += Number(status.improving);
      row.recovered += Number(status.recovered);
      counts.set(id, row);
    }
    if (status.nextReviewDay) {
      const memory = status.memory;
      plan.rows.push([status.nextReviewDay, title, sectionTitle, number, status.statusLabel,
        memory ? Math.round(status.retrievability * 1000) / 10 : "",
        memory ? Math.round(memory.stability * 1000) / 1000 : "",
        memory ? Math.round(memory.difficulty * 100) / 100 : "", timestamp, link]);
    }
  }
  for (const row of counts.values()) {
    groups.rows.push([row.chapter, row.section, row.weak, row.tried, row.improving, row.recovered, timestamp]);
  }
  const [header, ...scheduled] = plan.rows;
  plan.rows = [header, ...scheduled.sort((a, b) => String(a[0]).localeCompare(String(b[0])))];
  const favorites: Report = {
    id: 152400004, title: "お気に入り", columnWidths: [164, 148, 126, 176, 360, 320, 228], linkColumn: 6,
    rows: [["登録日時", "チャプター", "問題番号", "小項目", "問題文", "理解メモ", "問題リンク"]],
  };
  const { favoriteDates, values } = projectJournal(operations.filter(op =>
    ["favorite", "note"].includes(recordKind(op.key))));
  const byId = new Map(questions.map(q => [q.itemId, q]));
  for (const [itemId, at] of sortedFavorites(favoriteDates)) {
    const q = byId.get(itemId);
    if (!q) continue;
    const link = new URL(`/chapters/${q.chapter}/#${q.anchor}`, origin).href;
    favorites.rows.push([inJapan(new Date(at)), q.title, q.number, q.sectionTitle, q.prompt, values.get(NOTE + itemId) ?? "", link]);
  }
  return [performance, groups, plan, favorites];
}

// A slow write from another device can land after a newer one. Check the
// append-only history after publishing and converge without retrying any answers.
export async function refreshReports(env: Env, origin: string, sheets: SheetsClient, initial: Operation[],
  readLatest: () => Promise<Operation[]>) {
  const asset = await env.ASSETS.fetch(new URL("/assets/review-items.json", origin));
  if (!asset.ok) throw new Error("Unavailable question metadata");
  const questions = await asset.json<Question[]>();
  let operations = initial;
  for (let attempt = 0; attempt < 3; attempt++) {
    const reports = reviewReports(questions, operations, new Date(), origin);
    try {
      await sheets.replaceReports(env.GOOGLE_SERVICE_ACCOUNT_JSON, env.LEARNING_SPREADSHEET_ID, reports);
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
