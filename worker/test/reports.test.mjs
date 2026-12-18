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

test("reports count unique current questions, separate chapters, and retain assisted practice", () => {
  const [performance, groups, plan] = reviewReports(questions, [
    wrong, wrong, skip, right, attempt("same", "2026-10-03", "B", questions[0], false),
    attempt("old", "2026-09-01", "A", { ...questions[0], revision: "old" }),
    attempt("assisted", "2026-10-01", "A", questions[1], false),
  ], new Date("2026-10-04T15:01:00Z"), origin);
  assert.deepEqual(performance.rows[1].slice(3, 12), ["改善中", 3, 1, 1, 1, 1, "2026-10-03", "正解", "2026-10-05 00:01:00"]);
  assert.equal(performance.rows[2][3], "独力で未挑戦");
  assert.equal(performance.rows[2][12], origin + "/chapters/rc/#structure.rc.beam");
  assert.deepEqual(groups.rows.slice(1).map(row => row.slice(0, 6)), [
    ["鉄骨構造", "章全体", 1, 1, 1, 0], ["鉄骨構造", "梁", 1, 1, 1, 0],
    ["RC造", "章全体", 0, 0, 0, 0], ["RC造", "梁", 0, 0, 0, 0],
  ]);
  assert.deepEqual(plan.rows[1].slice(0, 8), ["2026-10-02", "RC造", "梁", "Q002", "独力で未挑戦", "", "", ""]);
  assert.equal(typeof plan.rows[2][5], "number");
});

async function setup() {
  const google = await googleMock({ sharedSpreadsheet: true, japaneseTabs: ["SteelJournal"] });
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
  assert.equal(google.reports.size, 4);
  assert.equal(rows("問題別成績")[1][3], "苦手");
  const other = [...google.steel[1]];
  other[0] = "a-different-owner";
  other[1] = "other-operation";
  const alien = attempt("other-answer", "2026-10-02", "A", questions[1]);
  other[10] = alien.key;
  other[11] = alien.value;
  google.steel.push(other);
  await sync(right);
  assert.equal(rows("問題別成績")[1][3], "改善中");
  assert.equal(rows("問題別成績")[2][3], "未回答");
  await sync(recovered);
  assert.deepEqual(rows("苦手分野")[1].slice(2, 6), [0, 1, 0, 1]);
  await sync(recovered);
  assert.equal(rows("復習予定").length, 2);
  assert.equal(google.steel.length, 6);
  await sync(attempt("relapse", "2026-10-05", "B"));
  assert.equal(rows("問題別成績")[1][3], "苦手");
  assert.equal(google.steel[0].length, 15);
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
  assert.equal(google.reports.size, 4);
  assert.equal(google.steel.length, 2);
});

test("answers across journal pages contribute once to FSRS and all three reports", async () => {
  const { google, sync } = await setup();
  await sync(wrong, skip);
  const second = google.steel.pop();
  while (google.steel.length < 2000) google.steel.push([]);
  google.steel.push(second, google.steel[1]);
  await sync(wrong, skip, right);
  assert.equal(google.steel.length, 2003);
  const row = title => [...google.reports.values()].find(tab => tab.properties.title === title).rows[1];
  assert.deepEqual(row("問題別成績").slice(3, 9), ["改善中", 3, 1, 1, 1, 0]);
  assert.deepEqual(row("苦手分野").slice(2, 6), [1, 1, 1, 0]);
  assert.equal(row("復習予定")[4], "改善中");
});

test("a slow sheet update rechecks the journal and catches up with another device", async () => {
  const saved = [];
  const env = { ASSETS: { fetch: async () => Response.json(questions) } };
  const sheets = { replaceReports: async (_account, _sheet, tabs) => saved.push(tabs[0].rows[1][3]) };
  await refreshReports(env, origin, sheets, [wrong], async () => [wrong, skip]);
  assert.deepEqual(saved, ["要復習", "苦手"]);
});

const edit = (id, index, value, at, parents = [], kind = "favorite") => ({
  key: `architect-steel-${kind}s:v1:item:${questions[index].itemId}`,
  id, value, at: "2026-10-20T" + at + ".000Z", parents,
});

test("favorites project the active registrations newest first with current notes, JST and chapter links", async () => {
  const { google, sync } = await setup();
  const tab = () => google.reports.get(152400004);
  const first = edit("f1", 0, "true", "15:01:00");
  const second = edit("f2", 1, "true", "15:02:00");
  const note = edit("n1", 0, "=メモ\n2行目", "15:03:00", [], "note");
  await sync(first, second, note);
  assert.equal(tab().properties.title, "お気に入り");
  assert.equal(tab().widths.length, 7);
  tab().widths[4] = 500;
  assert.deepEqual(tab().rows, [
    ["登録日時", "チャプター", "問題番号", "小項目", "問題文", "理解メモ", "問題リンク"],
    ["2026-10-21 00:02:00", "RC造", "Q002", "梁", "問題1", "", origin + "/chapters/rc/#structure.rc.beam"],
    ["2026-10-21 00:01:00", "鉄骨構造", "Q001", "梁", "問題0", "=メモ\n2行目", origin + "/chapters/steel/#structure.steel.beam"],
  ]);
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
  const env = { ASSETS: { fetch: async () => Response.json(questions) } };
  const sheets = { replaceReports: async (_account, _sheet, tabs) => saved.push(tabs[3].rows[1]?.[5]) };
  const ops = [edit("a", 0, "true", "00:00:01"), edit("n", 0, "メモ", "00:00:02", [], "note")];
  const changed = [...ops, edit("n2", 0, "編集後", "00:00:03", ["n"], "note")];
  const removed = [...changed, edit("b", 0, "false", "00:00:04", ["a"])];
  await refreshReports(env, origin, sheets, ops, async () => saved.length === 1 ? changed : removed);
  assert.deepEqual(saved, ["メモ", "編集後", undefined]);
});
