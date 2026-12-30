import "./answer-history.js";
import "./study-session.js";
import { favoriteDates } from "./favorites.js";

const history = globalThis.ArchitectAnswerHistory;
const engine = globalThis.ArchitectStudySession;
const cloud = globalThis.ArchitectSteel;
const chapters = JSON.parse(document.getElementById("chapter-items").textContent);
for (const [chapter, questions] of Object.entries(chapters)) {
  for (const item of questions) item.group = chapter;
}
const items = Object.values(chapters).flat();
const archived = JSON.parse(document.getElementById("steel-history")?.textContent || "{}").favorites ?? {};
const favoriteItems = items.concat(Object.keys(archived).map(itemId => ({ itemId })));
const chapterOf = new Map(items.map(item => [item.itemId, item.group]));
const storage = cloud?.storage ?? window.localStorage;
const status = document.getElementById("chapter-progress-status");
const links = [...document.querySelectorAll("[data-chapter-link]")];
const store = history.createStore({
  storage, sessionId: "chapters", uuid: () => crypto.randomUUID(),
});

function renderDailyPlan(plan, { remaining, total }) {
  plan.dataset.state = !total ? "empty" : remaining ? "remaining" : "complete";
  const status = plan.querySelector("strong");
  if (remaining) {
    const count = document.createElement("b");
    count.textContent = remaining;
    status.replaceChildren("残り", count, "問");
  } else {
    status.textContent = total ? "完了" : "出題なし";
  }
  plan.querySelector("span").textContent = total ? ` / 全${total}問` : "";
}

function renderDue(byChapter) {
  const panel = document.getElementById("due-chapters");
  const list = document.getElementById("due-links");
  const rows = [];
  let total = 0;
  for (const link of links) {
    const count = byChapter.get(link.dataset.chapterLink)?.dueCount;
    if (!count) continue;
    const row = document.createElement("a");
    row.href = link.href + "?view=due";
    const label = document.createElement("span");
    label.textContent = link.querySelector(".chapter-number")?.textContent ?? "";
    const name = document.createElement("span");
    name.textContent = link.querySelector("h2").textContent;
    const amount = document.createElement("strong");
    amount.textContent = count + "問";
    row.append(label, name, amount);
    rows.push(row);
    total += count;
  }
  list.replaceChildren(...rows);
  document.getElementById("due-total").textContent = total + "問";
  panel.hidden = !total;
}

function render() {
  let counts;
  const levels = history.masteryNames.map(() => 0);
  const byChapter = new Map();
  const favoriteCount = document.getElementById("favorite-count");
  favoriteCount.textContent = "";
  if (cloud && !cloud.signedIn) {
    status.textContent = "Googleでログインすると学習状況を表示できます。";
  } else {
    try {
      const now = new Date();
      const day = (cloud?.day ?? history.localDay)(now);
      const events = new Map(Object.keys(chapters).map(chapter => [chapter, []]));
      for (const event of history.projectEvents(store.read())) events.get(chapterOf.get(event.itemId))?.push(event);
      const overall = { total: 0, unanswered: 0, importantTotal: 0, importantStarted: 0 };
      for (const [chapter, questions] of Object.entries(chapters)) {
        const session = engine.createStore({ storage, chapter }).read();
        const tier = Number((cloud ? cloud.savedTier(chapter) : session?.tier) ?? 3);
        const totals = engine.summarizeProgress({ items: questions, events: events.get(chapter), tier, session, day });
        byChapter.set(chapter, totals);
        totals.levels.forEach((count, i) => { levels[i] += count; });
        for (const key of Object.keys(overall)) overall[key] += totals[key];
      }
      counts = overall;
      favoriteCount.textContent = `（${favoriteDates(favoriteItems).size}問）`;
      status.textContent = "";
    } catch (error) {
      status.textContent = `学習状況を読み込めませんでした。${error.message}`;
    }
  }
  renderDue(byChapter);
  engine.renderProgress(document.getElementById("overall-progress"), counts);
  engine.renderMastery(document.getElementById("overall-mastery"), counts && levels, (link, level) => {
    link.href = document.getElementById("mastery-list-link").href + "?levels=" + level;
  });
  for (const link of links) {
    const totals = byChapter.get(link.dataset.chapterLink);
    link.querySelector("[data-chapter-count]").hidden = !!totals;
    link.querySelector("[data-chapter-progress]").hidden = !totals;
    if (!totals) continue;
    renderDailyPlan(link.querySelector(".chapter-plan"), totals.daily);
    engine.renderProgress(link.querySelector(".progress-pair"), totals);
    const { average } = history.masteryStats(totals.levels);
    link.querySelector("[data-chapter-mastery] dd").textContent = engine.formatMastery(average);
    link.querySelector("[data-chapter-weakness] dd").textContent = `${totals.priority}問`;
    link.querySelector("[data-chapter-tried] dd").textContent = `${totals.tried}問`;
  }
}

await cloud?.initialize();
render();
globalThis.ArchitectStartup.ready();
document.addEventListener("architect:steel-state", render);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") render();
});
window.addEventListener("storage", render);
window.addEventListener("pageshow", render);
