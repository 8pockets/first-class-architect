import "./answer-history.js";
import "./study-session.js";
import { favoriteDates } from "./favorites.js";

const history = globalThis.ArchitectAnswerHistory;
const engine = globalThis.ArchitectStudySession;
const cloud = globalThis.ArchitectSteel;
const chapters = JSON.parse(document.getElementById("chapter-items").textContent);
const items = Object.entries(chapters).flatMap(([id, questions]) =>
  questions.map((item) => ({ ...item, tier: 1, group: id, section: id })));
const status = document.getElementById("chapter-progress-status");
const links = [...document.querySelectorAll("[data-chapter-link]")];
const store = history.createStore({
  storage: cloud?.storage ?? window.localStorage, sessionId: "chapters", uuid: () => crypto.randomUUID(),
});

function render() {
  let counts;
  const favoriteCount = document.getElementById("favorite-count");
  favoriteCount.textContent = "";
  if (cloud && !cloud.signedIn) {
    status.textContent = "Googleでログインすると学習状況を表示できます。";
  } else {
    try {
      const now = new Date();
      const day = (cloud?.day ?? history.localDay)(now);
      counts = engine.summarizeProgress({ items, events: store.read(), day }).bySection;
      favoriteCount.textContent = `（${favoriteDates(items).size}問）`;
      status.textContent = "";
    } catch (error) {
      status.textContent = `学習状況を読み込めませんでした。${error.message}`;
    }
  }
  for (const link of links) {
    const totals = counts?.[link.dataset.chapterLink];
    link.querySelector("[data-chapter-count]").hidden = !!totals;
    link.querySelector("[data-chapter-progress]").hidden = !totals;
    if (totals) {
      const started = totals.total - totals.unanswered;
      link.querySelector("[data-chapter-started]").textContent = started;
      link.querySelector("[data-chapter-review]").textContent = totals.todayReview;
      link.querySelector("[data-chapter-weakness]").textContent =
        `苦手 ${totals.priority}問 ／ 独力で試した ${totals.tried}問`;
      link.querySelector("progress").value = started;
    }
  }
}

render();
document.addEventListener("architect:steel-state", render);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") render();
});
window.addEventListener("storage", render);
window.addEventListener("pageshow", render);
