import { applyTransfer, exportTransfer, parseTransfer, planTransfer } from "./history-transfer.js";

const download = document.querySelector("#transfer-export");
const fileInput = document.querySelector("#transfer-file");
const summary = document.querySelector("#transfer-preview");
const conflicts = document.querySelector("#transfer-conflicts");
const apply = document.querySelector("#transfer-apply");
const status = document.querySelector("#transfer-status");
let pending;
let fileSelection = 0;

function previewText({ counts, conflicts }) {
  return `追加予定。回答・閲覧・手応えの履歴 ${counts.history}件、理解メモ ${counts.notes}件、お気に入り ${counts.favorites}件、途中セット ${counts.session}件。競合 ${conflicts.length}件。`;
}

function clearPreview() {
  pending = undefined;
  summary.hidden = true;
  conflicts.replaceChildren();
  apply.hidden = true;
}

function describe(value, key) {
  if (key.includes("notes:v1")) return value;
  if (value === "true" || value === "false") return value === "true" ? "登録済み" : "未登録";
  try {
    const saved = JSON.parse(value);
    return `${saved.day}、${saved.items.length}問中 ${saved.done.length}問完了`;
  } catch { return "詳細を読み取れません"; }
}

download.addEventListener("click", () => {
  try {
    const json = exportTransfer(localStorage);
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "architect-study-transfer.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = "移行用ファイルを保存しました。";
  } catch (error) { status.textContent = error.message; }
});

fileInput.addEventListener("change", async () => {
  const selection = ++fileSelection;
  clearPreview();
  status.textContent = "";
  const file = fileInput.files[0];
  if (!file) return;
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error("移行用ファイルは20 MB以下にしてください。");
    const data = parseTransfer(await file.text());
    if (selection !== fileSelection) return;
    const plan = planTransfer(localStorage, data);
    const choices = new Map();
    summary.textContent = previewText(plan);
    summary.hidden = false;
    for (const change of plan.conflicts) {
      const detail = document.createElement("details");
      const title = document.createElement("summary");
      const values = document.createElement("p");
      const label = document.createElement("label");
      const select = document.createElement("select");
      title.textContent = change.label;
      values.textContent = `保存済み：${describe(change.before, change.key)}　取り込み候補：${describe(change.after, change.key)}`;
      label.append("取り込む値 ", select);
      select.append(new Option("保存済みを使う", "keep"), new Option("ファイルの値に置き換える", "replace"));
      detail.append(title, values, label);
      conflicts.append(detail);
      choices.set(change.key, select);
    }
    pending = { data, plan, choices };
    apply.hidden = plan.changes.length + plan.conflicts.length === 0;
    if (apply.hidden) status.textContent = "新たに追加する内容はありません。";
  } catch (error) {
    if (selection === fileSelection) status.textContent = error.message;
  }
});

apply.addEventListener("click", () => {
  if (!pending) return;
  const { data, plan, choices } = pending;
  try {
    const replace = new Set([...choices].filter(([, choice]) => choice.value === "replace").map(([key]) => key));
    const count = applyTransfer(localStorage, data, plan, replace);
    status.textContent = `${count}件を取り込みました。台帳を開き直すと反映されます。`;
  } catch (error) { status.textContent = error.message; }
  clearPreview();
  fileInput.value = "";
});
