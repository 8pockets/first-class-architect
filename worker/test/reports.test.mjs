import assert from "node:assert/strict";
import test from "node:test";
import { createWorker } from "../src/index.ts";
import { refreshReports, reviewReports } from "../src/reports.ts";
import { googleMock } from "./mock-google.mjs";

const origin = "https://fixture.invalid";
const questions = ["steel", "rc"].map((chapter, index) => ({
  chapter, title: ["鉄骨構造", "RC造"][index], section: "beam", sectionTitle: "梁",
  prompt: `問題${index}`, itemId: index ? "structure.rc.beam" : "S-K6-BEAM", revision: "v1", number: "Q00" + (index + 1), anchor: "structure." + chapter + ".beam",
}));
function attempt(id, day, choice, item = questions[0], independent = true) {
  const at = day + "T03:00:00.000Z";
  const data = { version: 1, type: "answer", id, itemId: item.itemId, revision: item.revision, at, day,
    offsetMinutes: -540, sessionId: "mock", attemptId: id, correctChoice: "A", choice,
    correct: choice === "unknown" ? null : choice === "A", independent };
  return { id, key: "architect-steel-history:v1:event:" + id, value: JSON.stringify(data), at, parents: [] };
}

const wrong = attempt("first", "2026-10-01", "B");
const skip = attempt("second", "2026-10-02", "unknown");
const right = attempt("third", "2026-10-03", "A");
const recovered = attempt("fourth", "2026-10-04", "A");

test("reports separate chapter summaries from numeric detail, and retain assisted practice", async () => {
  const [performance, groups, plan, mastery] = await reviewReports(questions, [
    wrong, wrong, skip, right, attempt("same", "2026-10-03", "B", questions[0], false),
    attempt("old", "2026-09-01", "A", { ...questions[0], revision: "old" }),
    attempt("assisted", "2026-10-01", "A", questions[1], false),
  ], new Date("2026-10-04T15:01:00Z"), origin);
  assert.deepEqual(performance.rows[1].slice(3, 11), ["改善中", 3, 1, 1, 1, 1, "2026-10-03", "正解"]);
  assert.equal(performance.rows[2][3], "独力で未挑戦");
  const question = { text: "Q002", uri: origin + "/chapters/rc/#structure.rc.beam" };
  assert.deepEqual(performance.rows[2][0], question);
  for (const report of [performance, groups, plan, mastery]) {
    assert.equal(report.timestamp, "2026-10-05 00:01:00");
    assert.ok(report.rows.every(row => row.length === report.columnWidths.length && !row.includes(report.timestamp)));
  }
  assert.deepEqual(performance.rows[0].slice(11), ["学習ID", "問題の版", "習熟度レベル", "習熟度名"]);
  assert.deepEqual(performance.rows[2].slice(11), [questions[1].itemId, questions[1].revision, 0, "未判定"]);
  assert.deepEqual(plan.rows[1].slice(-2), [0, "未判定"]);
  assert.deepEqual(plan.rows[2].slice(-2), performance.rows[1].slice(-2));
  assert.deepEqual(mastery.rows[3], ["RC造", 1, 0, "", 1, 0, 0, 0, 0, 0]);
  assert.deepEqual(mastery.rows[1].slice(0, 5), ["全章", 2, 1, performance.rows[1][13], 1]);
  assert.equal(groups.detailHeader, 3);
  assert.deepEqual(groups.rows.slice(1, 3).map(row => row.slice(0, 6)), [
    ["鉄骨構造", "章全体", "1問", "1問", "1問", "0問"], ["RC造", "章全体", "0問", "0問", "0問", "0問"],
  ]);
  assert.equal(groups.rows[3][1], "小項目別の内訳");
  assert.deepEqual(groups.rows.slice(4).map(row => row.slice(0, 6)), [
    ["鉄骨構造", "梁", 1, 1, 1, 0], ["RC造", "梁", 0, 0, 0, 0],
  ]);
  const totals = [2, 3, 4, 5].map(i => groups.rows.reduce((n, row) => n + (typeof row[i] === "number" ? row[i] : 0), 0));
  assert.deepEqual(totals, [1, 1, 1, 0]);
  assert.deepEqual(plan.rows[1].slice(0, 8), ["2026-10-02", "RC造", "梁", question, "独力で未挑戦", "", "", ""]);
  assert.equal(typeof plan.rows[2][5], "number");
});

test("mastery weights individual questions equally across chapters and excludes unmeasured items", async () => {
  const extra = { ...questions[0], itemId: "S-K6-EXTRA" };
  const unseen = { ...questions[1], itemId: "structure.rc.unseen" };
  const [, , , mastery] = await reviewReports([...questions, extra, unseen], [
    wrong, attempt("other", "2026-10-01", "unknown", extra), attempt("rc", "2026-10-01", "A", questions[1]),
  ], new Date("2026-10-02T03:00:00Z"), origin);
  assert.deepEqual(mastery.rows.slice(1), [
    ["全章", 4, 3, 1.3, 1, 2, 1, 0, 0, 0],
    ["鉄骨構造", 2, 2, 1, 0, 2, 0, 0, 0, 0],
    ["RC造", 2, 1, 2, 1, 0, 1, 0, 0, 0],
  ]);
});

async function setup(options) {
  const google = await googleMock(options);
  const env = { ...google.env, ASSETS: { fetch: async url => {
    assert.equal(new URL(url).pathname, "/assets/review-items.json");
    return Response.json(questions);
  } } };
  const worker = createWorker(google.fetch);
  const token = await google.sign();
  async function sync(...operations) {
    const jobs = [];
    const response = await worker.fetch(new Request(origin + "/api/v1/steel/sync", {
      method: "POST", body: JSON.stringify({ operations }),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    }), env, { waitUntil(job) { jobs.push(job); } });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).acknowledged, operations.map(x => x.id));
    assert.equal(jobs.length, 1);
    await Promise.all(jobs);
  }
  return { google, sync };
}

test("sync refreshes only managed sheets, excludes other owners, and replaces prior results on retry", async () => {
  const { google, sync } = await setup();
  await sync(wrong, skip);
  const rows = title => [...google.reports.values()].find(tab => tab.properties.title === title).rows;
  assert.equal(google.reports.size, 5);
  assert.equal(rows("問題別成績")[2][3], "苦手");
  const other = [...google.steel[1]];
  other[0] = "a-different-owner";
  other[1] = "other-operation";
  const alien = attempt("other-answer", "2026-10-02", "A", questions[1]);
  other[10] = alien.key;
  other[11] = alien.value;
  google.steel.push(other);
  await sync(right);
  assert.equal(rows("問題別成績")[2][3], "改善中");
  assert.equal(rows("問題別成績")[3][3], "未回答");
  await sync(recovered);
  assert.deepEqual(rows("苦手分野")[2].slice(2, 6), ["0問", "1問", "0問", "1問"]);
  await sync(recovered);
  assert.equal(rows("復習予定").length, 3);
  assert.equal(google.steel.length, 6);
  await sync(attempt("relapse", "2026-10-05", "B"));
  assert.equal(rows("問題別成績")[2][3], "苦手");
  assert.equal(google.steel[0].length, 15);
});

test("rating edits refresh the study reports without adding trials or replacing answer rows", async () => {
  const { google, sync } = await setup();
  const row = title => [...google.reports.values()].find(tab => tab.properties.title === title).rows[2];
  const editRating = (sequence, rating) => {
    const id = "hand-" + sequence;
    const { version, itemId, revision, at, day, offsetMinutes, sessionId } = JSON.parse(right.value);
    return { id, key: "architect-steel-history:v1:event:" + id, at, parents: [], value: JSON.stringify({
      version, type: "rating", id, itemId, revision, at, day, offsetMinutes, sessionId, answerId: right.id, rating, sequence,
    }) };
  };
  await sync(wrong, skip, right);
  const answerRow = [...google.steel.at(-1)];
  assert.equal(row("問題別成績")[3], "改善中");
  const first = editRating(1, 1);
  await sync(first);
  assert.deepEqual(google.steel.at(-2), answerRow);
  assert.equal(google.steel.at(-1)[2], "rating");
  assert.deepEqual(row("問題別成績").slice(3, 11), ["苦手", 3, 1, 1, 1, 0, "2026-10-03", "正解"]);
  assert.equal(row("苦手分野")[4], "0問");
  const guessed = row("復習予定")[6];
  assert.deepEqual(row("問題別成績").slice(-2), [1, "学習開始"]);
  assert.deepEqual(row("習熟度").slice(0, 6), ["全章", 2, 1, 1, 1, 1]);
  await sync(editRating(2, 4));
  assert.ok(row("復習予定")[6] > guessed);
  assert.deepEqual(row("復習予定").slice(-2), row("問題別成績").slice(-2));
  assert.equal(row("習熟度")[3], row("問題別成績")[13]);
  assert.equal(row("問題別成績")[3], "改善中");
  assert.equal(row("苦手分野")[4], "1問");
  assert.deepEqual(google.reportBatches.slice(1), [study, study]);
  await sync(first);
  assert.equal(google.reportBatches.length, 3);
  assert.equal(google.steel.length, 6);
});

test("a colliding user tab blocks the report batch without blocking or repeating an answer", async () => {
  const { google, sync } = await setup();
  google.reports.set(17, { properties: { title: "苦手分野", sheetId: 17 }, rows: [["preserve"]] });
  await sync(wrong);
  assert.equal(google.steel.length, 2);
  assert.equal(google.reports.size, 1);
  assert.deepEqual(google.reports.get(17).rows, [["preserve"]]);
  google.reports.delete(17);
  await sync(wrong);
  assert.equal(google.reports.size, 5);
  assert.equal(google.steel.length, 2);
});

test("answers across journal pages contribute once to FSRS and study reports", async () => {
  const { google, sync } = await setup();
  await sync(wrong, skip);
  const second = google.steel.pop();
  while (google.steel.length < 2000) google.steel.push([]);
  google.steel.push(second, google.steel[1]);
  await sync(wrong, skip, right);
  assert.equal(google.steel.length, 2003);
  const row = title => [...google.reports.values()].find(tab => tab.properties.title === title).rows[2];
  assert.deepEqual(row("問題別成績").slice(3, 9), ["改善中", 3, 1, 1, 1, 0]);
  assert.deepEqual(row("苦手分野").slice(2, 6), ["1問", "1問", "1問", "0問"]);
  assert.equal(row("復習予定")[4], "改善中");
});

test("a slow sheet update rechecks the journal and catches up with another device", async () => {
  const saved = [];
  const env = { LEARNING_SPREADSHEET_ID: "structure", ASSETS: { fetch: async () => Response.json(questions) } };
  const sheets = { replaceReports: async (_account, _sheet, build) => saved.push((await build())[0].rows[1][3]) };
  await refreshReports(env, origin, sheets, [wrong], async () => [wrong, skip]);
  assert.deepEqual(saved, ["要復習", "苦手"]);
});

const edit = (id, index, value, at, parents = [], kind = "favorite") => ({
  key: `architect-steel-${kind}s:v1:item:${questions[index].itemId}`,
  id, value, at: "2026-10-20T" + at + ".000Z", parents,
});

const study = [152400001, 152400002, 152400003, 152400005];
const favorites = 152400004;
const tier = { id: "tier", key: "architect-steel-tier:v1", at: wrong.at, parents: [], value: "2" };
const progress = { id: "set", key: "architect-steel-study-session:v1", at: wrong.at, parents: [],
  value: JSON.stringify({ version: 1, createdAt: wrong.at, day: "2026-10-01", tier: 1, mode: "mixed", index: 0,
    items: [{ itemId: questions[0].itemId, revision: "v1", kind: "new" }], done: [] }) };
function view(id, at) {
  return { id, key: "architect-steel-history:v1:event:" + id, at, parents: [], value: JSON.stringify({
    version: 1, type: "view", id, itemId: questions[0].itemId, revision: "v1", day: "2026-10-01",
    at, offsetMinutes: -540, sessionId: "mock",
  }) };
}

test("only affected tabs are written across separate syncs, mixed batches and replays", async () => {
  const { google, sync } = await setup();
  await sync(wrong);
  assert.deepEqual(google.reportBatches.pop(), [...study, favorites]);
  await sync(tier);
  await sync(progress);
  await sync(wrong);
  await sync(view("after", "2026-10-01T03:00:01.000Z"));
  await sync(edit("not-starred", 1, "no star", "09:00:00", [], "note"));
  assert.deepEqual(google.reportBatches, []);
  await sync(view("before", "2026-10-01T02:59:59.000Z"));
  assert.deepEqual(google.reportBatches.pop(), study);
  assert.equal(google.reports.get(study[0]).rows[2][3], "独力で未挑戦");
  await sync(skip);
  await sync(edit("star", 0, "true", "10:00:00"));
  await sync(edit("memo", 0, "note", "10:00:01", [], "note"));
  await sync(right, edit("off", 0, "false", "10:00:02", ["star"]));
  assert.deepEqual(google.reportBatches, [study, [favorites], [favorites], [...study, favorites]]);
  assert.equal(google.reports.get(favorites).rows.length, 1);
});

test("old report layouts upgrade once, including unchanged tabs, with links only on question numbers", async () => {
  const { google, sync } = await setup();
  await sync(wrong, edit("star", 0, "true", "10:00:00"));
  const tabs = [...study, favorites];
  for (const id of tabs) {
    const tab = google.reports.get(id);
    tab.developerMetadata[0].metadataValue = tab.developerMetadata[0].metadataValue.slice(3);
    tab.properties.gridProperties.frozenRowCount = 1;
    tab.properties.gridProperties.rowCount = tab.rows.length - 1;
  }
  await sync(tier);
  assert.deepEqual(google.reportBatches, [tabs, tabs]);
  for (const [i, id] of tabs.entries()) {
    const tab = google.reports.get(id);
    const header = id === favorites ? 0 : 1;
    assert.equal(tab.properties.gridProperties.frozenRowCount, header + 1);
    assert.equal(tab.properties.gridProperties.rowCount, tab.rows.length);
    assert.equal(tab.clearWidth, [15, 7, 10, 10, 7][i]);
    assert.equal(tab.rows[header].length, [15, 6, 10, 10, 6][i]);
    assert.ok(!tab.rows.flat().some(cell => String(cell).includes("https://") || cell === "問題リンク"));
    if (header) {
      assert.equal(tab.rows[0][0], "最終集計日時（JST）");
      assert.equal(tab.rows.flat().filter(cell => cell === tab.rows[0][1]).length, 1);
    }
    const column = tab.rows[header].indexOf("問題番号");
    assert.equal(column, [0, -1, 3, -1, 2][i]);
    assert.equal(tab.links.flat().filter(Boolean).length, column < 0 ? 0 : tab.rows.length - header - 1);
    if (column >= 0) assert.equal(tab.links[header + 1][column], origin + "/chapters/steel/#structure.steel.beam");
    assert.match(tab.developerMetadata[0].metadataValue, /^v3:/);
    tab.widths[0] = 211;
  }
  await sync(progress);
  assert.equal(google.reportBatches.length, 2);
  await sync(skip, edit("off", 0, "false", "10:00:01", ["star"]));
  assert.deepEqual(tabs.map(id => google.reports.get(id).clearWidth), [15, 6, 10, 10, 6]);
  assert.ok(tabs.every(id => google.reports.get(id).widths[0] === 211));
  assert.equal(google.reports.get(favorites).links.flat().filter(Boolean).length, 0);
});

test("upgrading v2 inserts level fields once and preserves adjacent manual cells", async () => {
  const { google, sync } = await setup();
  await sync(wrong);
  const widths = [[study[0], 13], [study[2], 8]];
  for (const [id, width] of widths) {
    const tab = google.reports.get(id);
    tab.developerMetadata[0].metadataValue = "v2:old";
    tab.rows[2].splice(width, 2, "個人のメモ", "残す");
    tab.widths[0] = 210;
  }
  google.reports.delete(study[3]);
  await sync(tier);
  await sync(skip);
  for (const [id, width] of widths) {
    const tab = google.reports.get(id);
    assert.equal(tab.properties.gridProperties.columnCount, 28);
    assert.deepEqual(tab.rows[2].slice(width), [1, "学習開始", "個人のメモ", "残す"]);
    assert.equal(tab.widths[0], 210);
  }
  assert.equal(google.reports.get(study[3]).properties.title, "習熟度");
});

test("a failed batch retries on unrelated progress and a missing tab is rebuilt alone", async () => {
  const { google, sync } = await setup({ reportStatuses: [200, 503] });
  await sync(wrong);
  await sync(skip);
  assert.equal(google.steel.length, 3);
  assert.equal(google.reports.get(study[0]).rows[2][3], "要復習");
  await sync(tier);
  assert.equal(google.reports.get(study[0]).rows[2][3], "苦手");
  google.reports.delete(study[1]);
  await sync(progress);
  assert.deepEqual(google.reportBatches, [[...study, favorites], study, [study[1]]]);
  assert.equal(google.steel.length, 5);
});

test("an unseen view needs no report, midnight in Japan refreshes study, and revised questions refresh both", async () => {
  const before = new Date("2026-10-01T14:59:59.999Z");
  const after = new Date("2026-10-01T15:00:00.000Z");
  const initial = await reviewReports(questions, [], before, origin);
  const current = new Map(initial.map(r => [r.id, r.version]));
  const events = [view("only", wrong.at)];
  assert.deepEqual(await reviewReports(questions, events, before, origin, current), []);
  assert.deepEqual((await reviewReports(questions, events, after, origin, current)).map(r => r.id), study);
  const revised = questions.map(q => ({ ...q, revision: "v2" }));
  assert.deepEqual((await reviewReports(revised, events, before, origin, current)).map(r => r.id), [...study, favorites]);
});

test("favorites project the active registrations newest first with current notes, JST and chapter links", async () => {
  const { google, sync } = await setup();
  const tab = () => google.reports.get(152400004);
  const first = edit("f1", 0, "true", "15:01:00");
  const second = edit("f2", 1, "true", "15:02:00");
  const note = edit("n1", 0, "=メモ\n2行目", "15:03:00", [], "note");
  await sync(first, second, note);
  assert.equal(tab().properties.title, "お気に入り");
  assert.equal(tab().widths.length, 6);
  tab().widths[4] = 500;
  assert.deepEqual(tab().rows, [
    ["登録日時", "チャプター", "問題番号", "小項目", "問題文", "理解メモ"],
    ["2026-10-21 00:02:00", "RC造", "Q002", "梁", "問題1", ""],
    ["2026-10-21 00:01:00", "鉄骨構造", "Q001", "梁", "問題0", "=メモ\n2行目"],
  ]);
  assert.equal(tab().links[1][2], origin + "/chapters/rc/#structure.rc.beam");
  assert.equal(tab().links[2][2], origin + "/chapters/steel/#structure.steel.beam");
  assert.equal(tab().links.flat().filter(Boolean).length, 2);
  // A newer edit can have an earlier clock time. Only the causal head counts.
  await sync(edit("off", 0, "false", "15:00:00", ["f1"]));
  assert.equal(tab().rows.length, 2);
  assert.equal(tab().widths[4], 500);
  await sync(edit("on", 0, "true", "15:04:00", ["off"]));
  assert.equal(tab().rows[1][2], "Q001");
  assert.equal(tab().rows[1][5], note.value);
  await sync(edit("n2", 0, null, "15:05:00", ["n1"], "note"));
  assert.equal(tab().rows[1][5], "");
  await sync(edit("off2", 0, "false", "15:06:00", ["on"]), edit("off3", 1, "false", "15:07:00", ["f2"]));
  assert.equal(tab().rows.length, 1);
});

test("a write racing another edit of the same note or star catches up by operation ID", async () => {
  const saved = [];
  const env = { LEARNING_SPREADSHEET_ID: "structure", ASSETS: { fetch: async () => Response.json(questions) } };
  const sheets = { replaceReports: async (_account, _sheet, build) => saved.push((await build()).find(r => r.id === favorites).rows[1]?.[5]) };
  const ops = [edit("a", 0, "true", "00:00:01"), edit("n", 0, "メモ", "00:00:02", [], "note")];
  const changed = [...ops, edit("n2", 0, "編集後", "00:00:03", ["n"], "note")];
  const removed = [...changed, edit("b", 0, "false", "00:00:04", ["a"])];
  await refreshReports(env, origin, sheets, ops, async () => saved.length === 1 ? changed : removed);
  assert.deepEqual(saved, ["メモ", "編集後", undefined]);
});

test("old favorites retain their archived link and notes outside current mastery and review", async () => {
  const old = { ...questions[0], archive: "k6-r5", number: "K6-R5 Q024" };
  const optional = { ...questions[1], manualOnly: true };
  const reports = await reviewReports([optional, old], [
    attempt("manual", "2026-10-03", "B", optional), wrong,
    edit("star", 0, "true", "11:00:00"), edit("note", 0, "保存したメモ", "11:00:01", [], "note"),
  ], new Date("2026-10-20T12:00:00Z"), origin);
  const rows = id => reports.find(report => report.id === id).rows;
  assert.equal(rows(152400001).length, 2);
  assert.equal(rows(152400003).length, 1);
  assert.equal(rows(favorites)[1][2].uri, origin + "/chapters/steel/k6-r5/#structure.steel.beam");
  assert.equal(rows(favorites)[1][5], "保存したメモ");
});
