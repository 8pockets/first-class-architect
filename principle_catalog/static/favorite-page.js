import "./answer-history.js";
import "./catalog.js";
import { favoriteDates, sortedFavorites, FAVORITE } from "./favorites.js";

const catalog = globalThis.ArchitectCatalog;
const cloud = globalThis.ArchitectSteel;
try { localStorage.setItem("architect-last-subject:v1", document.body.dataset.subject || "structure"); }
catch { /* Optional preference. */ }
await cloud?.initialize();
if (!cloud) await import("./practice-ui.js");
const $ = id => document.getElementById(id);
const tabs = [...document.querySelectorAll("[data-favorite-chapter]")];
const index = JSON.parse($("favorite-items").textContent);
// Both cross-chapter lists load the very same cards. Only membership and
// order differ: favorites are live, mastery is a snapshot until refiltered.
const mastery = $("mastery-items") ? JSON.parse($("mastery-items").textContent) : null;
const saved = $("past-favorites");
const pageName = mastery ? "習熟度別の問題" : "お気に入り";
const items = Object.entries(index).flatMap(([chapter, ids]) => ids.map(itemId => ({ chapter, itemId })));
const chapters = new Map(items.map(item => [item.itemId, item.chapter]));
const chapterUrl = chapter => new URL($("favorite-chapters").dataset.chapterBase + chapter + "/", location.href);
const mounted = new Map();
const loading = new Map();
const status = $("favorite-page-status");
const retry = $("favorite-retry");
const actions = $("favorite-actions");
const empty = $("empty-state");
let generation = 0;
let visible = [];
let dates = new Map();
// A local unstar affects the count immediately. Keep the card and its draft
// in their original position for this visit, including across chapter changes.
const retained = new Map();

function loadChapter(chapter) {
  const key = chapter;
  if (loading.has(key)) return loading.get(key);
  const url = chapterUrl(key);
  const task = (async () => {
    const response = await fetch(url, { mode: "same-origin", redirect: "error", signal: globalThis.ArchitectStartup.signal });
    if (!response.ok) throw new Error("Chapter unavailable");
    const doc = new DOMParser().parseFromString(await response.text(), "text/html");
    if (doc.body.dataset.chapter !== chapter) throw new Error("Unexpected chapter");
    const cards = new Map();
    for (const card of doc.querySelectorAll("[data-catalog-root] .principle-card")) {
      cards.set(card.dataset.studyId, card);
    }
    return cards;
  })().finally(() => loading.delete(key));
  loading.set(key, task);
  return task;
}

function prepareCard(card) {
  const chapter = chapters.get(card.dataset.studyId);
  card.dataset.chapter = chapter;
  const number = card.querySelector(".card-header .card-id");
  const reference = document.createElement("span");
  reference.textContent = number.textContent;
  const tab = tabs.find(button => button.dataset.favoriteChapter === chapter);
  number.replaceChildren(tab.dataset.label + " ", reference);
  const url = chapterUrl(chapter);
  for (const link of card.querySelectorAll("[data-principle-link], [data-prerequisite-link]")) {
    link.href = new URL(link.getAttribute("href"), url).href;
  }
}

function matchingLevels() {
  catalog.restoreFilters(Object.fromEntries(new URL(location.href).searchParams));
  const history = globalThis.ArchitectAnswerHistory;
  const today = (cloud?.day ?? history.localDay)(new Date());
  const byId = history.groupByItem(catalog.readEvents());
  return new Set(items.filter(({ itemId }) => {
    const { revision, rank } = mastery[itemId];
    const summary = history.summarize(byId.get(itemId) ?? [], itemId, revision, today);
    return catalog.matchesStudyFilters(summary, rank);
  }).map(item => item.itemId));
}

function showCounts(matches, past) {
  $("favorite-count").textContent = `（${matches.size + past.length}問）`;
  for (const tab of tabs) {
    const chapter = tab.dataset.favoriteChapter;
    const count = chapter ? index[chapter].filter(id => matches.has(id)).length : matches.size;
    tab.querySelector("span").textContent = String(count + past.filter(r => !chapter || r.chapter === chapter).length);
  }
}

// A sync can insert newer favorites above a draft. Keep the active card
// attached (including its focus/selection) or anchor the first card in view.
function readingPosition(ids) {
  if (!visible.length) return;
  const focused = document.activeElement?.closest(".principle-card");
  if (focused && ids.includes(focused.dataset.studyId)) return focused;
  if (!window.scrollY) return;
  const header = document.querySelector(".site-header").getBoundingClientRect().bottom;
  const remaining = new Set(ids);
  for (const id of visible) {
    if (!remaining.has(id)) continue;
    const card = mounted.get(id);
    const rect = card.getBoundingClientRect();
    if (rect.bottom > header && rect.top < innerHeight) return card;
  }
}

async function render() {
  const current = ++generation;
  const signedIn = !cloud || cloud.signedIn;
  $("favorite-chapters").hidden = !signedIn;
  if (mastery) $("mastery-controls").hidden = !signedIn;
  retry.hidden = true;
  status.textContent = "";
  if (!signedIn) {
    if (saved) { saved.replaceChildren(); saved.hidden = true; }
    dates.clear();
    retained.clear();
    visible = [];
    catalog.root.replaceChildren();
    $("favorite-count").textContent = "";
    for (const tab of tabs) tab.querySelector("span").textContent = "";
    catalog.root.hidden = actions.hidden = empty.hidden = true;
    status.textContent = `Googleでログインすると、${pageName}を表示できます。`;
    globalThis.ArchitectStartup.ready();
    return;
  }

  try {
    if (!mastery) dates = favoriteDates(items);
    const matches = mastery ? matchingLevels() : dates;
    const past = mastery ? [] : (cloud?.records ?? []).filter(row => cloud.favoriteDates.has(row.itemId));
    showCounts(matches, past);
    const requested = new URL(location.href).searchParams.get("chapter");
    const chapter = requested && Object.hasOwn(index, requested) ? requested : "";
    const selectedPast = past.filter(row => !chapter || row.chapter === chapter);
    if (saved) {
      saved.hidden = !selectedPast.length;
      saved.replaceChildren();
      if (selectedPast.length) {
        const heading = document.createElement("summary");
        heading.textContent = `出題を終了したお気に入り（${selectedPast.length}問）`;
        const list = document.createElement("details");
        list.append(heading);
        for (const row of selectedPast) {
          const link = document.createElement("a");
          link.href = new URL("../records/#" + row.anchor, location.href).href;
          link.textContent = row.number + "　" + row.sectionTitle;
          list.append(link);
        }
        list.open = !matches.size || Boolean(chapter && !index[chapter].some(id => matches.has(id)));
        saved.append(list);
      }
    }
    const sameTab = tabs.some(tab => tab.dataset.favoriteChapter === chapter && tab.getAttribute("aria-pressed") === "true");
    for (const tab of tabs) tab.setAttribute("aria-pressed", String(tab.dataset.favoriteChapter === chapter));
    const ordered = mastery ? [...matches] : sortedFavorites(new Map([...dates, ...retained])).map(([id]) => id);
    const ids = ordered.filter(id => !chapter || chapters.get(id) === chapter);
    if (mastery) $("favorite-count").textContent = `（${ids.length}問）`;
    if (!ids.length) {
      visible = [];
      catalog.showCards([], { preserveAnswers: true });
      catalog.root.hidden = actions.hidden = true;
      empty.hidden = Boolean(selectedPast.length);
      if (!mastery) $("empty-favorites-title").textContent = (chapter ? "このチャプターの" : "") + "お気に入りはまだありません。";
      return;
    }
    if (visible.length === ids.length && ids.every((id, i) => id === visible[i])) return;

    // On a background refresh leave the old cards and any draft in place
    // until all chapters for the new selection have arrived.
    if (!sameTab || !visible.length) {
      visible = [];
      empty.hidden = catalog.root.hidden = actions.hidden = true;
    }
    const missing = ids.filter(id => !mounted.has(id));
    if (missing.length) {
      if (!visible.length) status.textContent = "問題を読み込んでいます…";
      const cards = await Promise.all(missing.map(async id => (await loadChapter(chapters.get(id))).get(id)));
      if (current !== generation) return;
      if (cards.some(card => !card)) throw new Error("Missing question");
      const fragment = document.createDocumentFragment();
      for (const card of cards) {
        prepareCard(card);
        fragment.append(card);
        mounted.set(card.dataset.studyId, card);
      }
      catalog.addCards(fragment);
    }
    status.textContent = "";
    const anchor = readingPosition(ids);
    const top = anchor?.getBoundingClientRect().top;
    let before = anchor ?? null;
    for (const id of ids) {
      const card = mounted.get(id);
      if (card === anchor) before = null;
      else catalog.root.insertBefore(card, before);
    }
    catalog.showCards(ids, { preserveAnswers: true });
    visible = ids;
    catalog.root.hidden = actions.hidden = false;
    if (anchor) window.scrollBy({ top: anchor.getBoundingClientRect().top - top, behavior: "instant" });
  } catch {
    if (current !== generation) return;
    status.textContent = `${pageName}を読み込めませんでした。通信とブラウザの保存設定を確認してください。`;
    retry.hidden = false;
  } finally {
    if (current === generation) globalThis.ArchitectStartup.ready();
  }
}

for (const tab of tabs) {
  tab.addEventListener("click", () => {
    if (tab.getAttribute("aria-pressed") === "true") return;
    const url = new URL(location.href);
    const chapter = tab.dataset.favoriteChapter;
    if (chapter) url.searchParams.set("chapter", chapter);
    else url.searchParams.delete("chapter");
    history.pushState(null, "", url);
    void render();
  });
}
if (mastery) document.addEventListener("architect:filters", event => {
  event.preventDefault();
  const url = new URL(location.href);
  const filters = catalog.readFilters();
  for (const key of ["levels", "priority", "review"]) {
    if (filters[key]) url.searchParams.set(key, filters[key]);
    else url.searchParams.delete(key);
  }
  if (url.href !== location.href) history.pushState(null, "", url);
  void render();
});
else document.addEventListener("architect:favorite", ({ detail: { id, selected } }) => {
  if (selected) retained.delete(id);
  else if (dates.has(id)) retained.set(id, dates.get(id));
  void render();
});
document.addEventListener("architect:steel-state", () => {
  if (!mastery || !cloud.signedIn || $("mastery-controls").hidden) void render();
});
window.addEventListener("popstate", render);
window.addEventListener("pageshow", event => {
  if (event.persisted) {
    retained.clear();
    void render();
  }
});
window.addEventListener("storage", event => {
  if (!mastery && !cloud && (event.key === null || event.key.startsWith(FAVORITE) || event.key.startsWith("architect-favorite-dates:"))) void render();
});
retry.addEventListener("click", render);
window.addEventListener("online", () => { if (!retry.hidden) void render(); });
void render();
