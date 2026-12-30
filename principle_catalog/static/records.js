// This view never imports the interactive answer card, timer or memo editor.
const cloud = globalThis.ArchitectSteel;
const list = document.getElementById("record-list");
const status = document.getElementById("record-message");
const filters = document.getElementById("record-filters");
const [chapter, kind] = filters.querySelectorAll("select");
const params = new URL(location.href).searchParams;
const dates = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" });

function element(tag, text, style) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (style) el.className = style;
  return el;
}

function content(row) {
  const box = element("div", "", "record-content");
  const answers = row.events.filter(e => e.type === "answer");
  if (row.note) box.append(element("h3", "理解メモ"), element("p", row.note, "saved-note"));
  box.append(element("h3", "問題"), element("p", row.prompt));
  // Only compiled, escaped figures and explanation fragments come from the
  // private build. All personal values, including notes, are always text.
  if (row.figure) box.insertAdjacentHTML("beforeend", row.figure);
  const choices = element("ol");
  choices.type = "A";
  for (const choice of row.choices) choices.append(element("li", choice));
  box.append(choices, element("h3", "正解　" + row.correct));
  const lesson = element("div", "", "answer-content");
  lesson.innerHTML = row.explanation;
  box.append(lesson);
  if (answers.length) {
    box.append(element("h3", `回答履歴（${answers.length}件）`));
    const log = element("ul", "", "record-log");
    for (const answer of answers) {
      const entry = element("li");
      const result = answer.correct == null ? "分からない" : answer.choice + (answer.correct ? "　正解" : "　不正解");
      entry.append(element("time", dates.format(new Date(answer.at))), element("span", result));
      log.append(entry);
    }
    box.append(log);
  }
  return box;
}

function render() {
  list.replaceChildren();
  filters.hidden = !cloud.signedIn || !cloud.records.length;
  if (!cloud.signedIn) {
    status.textContent = "ログインすると、ご自身の記録がある問題だけを表示します。";
    return;
  }
  const hash = location.hash.slice(1);
  let match;
  const rows = cloud.records.filter(r => (!chapter.value || r.chapter === chapter.value) &&
    (!kind.value || (kind.value === "star" ? r.starred : kind.value === "note" ? r.note :
      r.events.some(e => e.type === "answer"))));
  rows.sort((a, b) => (b.events[0]?.at ?? "").localeCompare(a.events[0]?.at ?? "") || a.number.localeCompare(b.number));
  for (const row of rows) {
    const item = element("details", "", "record-item");
    item.id = row.anchor;
    const summary = element("summary");
    const line = element("span", "", "record-info");
    const count = row.events.filter(e => e.type === "answer").length;
    line.append(element("span", row.number), element("span", row.title.split("（")[0]));
    if (row.starred) line.append(element("span", "★", "record-star"));
    if (row.note) line.append(element("span", "メモ"));
    line.append(element("span", count ? `回答${count}件` : row.events.length ? "閲覧" : ""));
    summary.append(line, element("strong", row.sectionTitle));
    item.append(summary);
    const expand = () => {
      if (item.open && item.children.length === 1) item.append(content(row));
    };
    item.addEventListener("toggle", expand);
    if (hash === row.anchor || hash === row.itemId || row.aliases?.includes(hash)) {
      match = item;
      item.open = true;
      expand();
    }
    list.append(item);
  }
  if (hash && !match) {
    status.textContent = "この問題に保存された記録はありません。";
  } else {
    status.textContent = rows.length ? `${rows.length}問　閲覧専用` : "該当する記録はありません。";
  }
  if (match) requestAnimationFrame(() => match.scrollIntoView({ block: "start" }));
}

function refresh() {
  const value = chapter.value || params.get("chapter");
  chapter.replaceChildren(new Option("すべての章", ""));
  const chapters = new Map(cloud.records.map(row => [row.chapter, row.title.split("（")[0]]));
  for (const [key, label] of chapters) chapter.add(new Option(label, key));
  chapter.value = chapters.has(value) ? value : "";
  render();
}
filters.addEventListener("change", () => {
  const url = new URL(location.href);
  url.hash = "";
  url.search = "";
  if (chapter.value) url.searchParams.set("chapter", chapter.value);
  if (kind.value) url.searchParams.set("kind", kind.value);
  history.replaceState(null, "", url);
  render();
});
window.addEventListener("hashchange", render);
document.addEventListener("architect:steel-state", refresh);
kind.value = params.get("kind") || "";
await cloud.initialize();
refresh();
globalThis.ArchitectStartup.ready();
