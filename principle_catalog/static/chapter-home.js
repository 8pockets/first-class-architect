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
const chapterOf = new Map(items.map(item => [item.itemId, item.group]));
const storage = cloud?.storage ?? window.localStorage;
const status = document.getElementById("chapter-progress-status");
const links = [...document.querySelectorAll("[data-chapter-link]")];
const store = history.createStore({
  storage, sessionId: "chapters", uuid: () => crypto.randomUUID(),
});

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
      for (const event of store.read()) events.get(chapterOf.get(event.itemId))?.push(event);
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
      favoriteCount.textContent = `（${favoriteDates(items).size}問）`;
      status.textContent = "";
    } catch (error) {
      status.textContent = `学習状況を読み込めませんでした。${error.message}`;
    }
  }
  engine.renderProgress(document.getElementById("overall-progress"), counts);
  engine.renderMastery(document.getElementById("overall-mastery"), counts && levels, (link, level) => {
    link.href = document.getElementById("mastery-list-link").href + "?levels=" + level;
  });
  for (const link of links) {
    const totals = byChapter.get(link.dataset.chapterLink);
    link.querySelector("[data-chapter-count]").hidden = !!totals;
    link.querySelector("[data-chapter-progress]").hidden = !totals;
    link.querySelector("[data-chapter-mastery]").textContent = totals ? engine.masteryCaption(totals.levels) : "";
    if (totals) {
      engine.renderProgress(link.querySelector(".progress-pair"), totals);
      const { remaining, total } = totals.daily;
      link.querySelector("[data-chapter-plan]").textContent = !total ? "出題なし" :
        remaining ? `残り${remaining}問 / 全${total}問` : `全${total}問 完了`;
      link.querySelector("[data-chapter-weakness]").textContent =
        `苦手 ${totals.priority}問 ／ 独力で試した ${totals.tried}問`;
    }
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
