import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const scripts = Object.fromEntries(["answer-history", "study-session", "catalog", "study-navigation", "study-ui", "practice-ui"]
  .map((name) => [name, readFileSync(new URL(`../principle_catalog/static/${name}.js`, import.meta.url), "utf8")]));
const camel = (name) => name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
class Element extends EventTarget {
  constructor(tag = "div", { id = "", dataset = {}, className = "", value = "", text = "" } = {}) {
    super();
    Object.assign(this, { tag, id, dataset, value, textContent: text, hidden: false, disabled: false, children: [], parent: null });
    this.attributes = new Map(); this.classes = new Set(className.split(/\s+/).filter(Boolean)); this._open = false;
    this.classList = { toggle: (name, force) => {
      const on = force ?? !this.classes.has(name);
      if (on) this.classes.add(name); else this.classes.delete(name);
      return on;
    } };
  }
  set className(value) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); }
  get className() { return [...this.classes].join(" "); }
  get open() { return this._open; }
  set open(value) {
    const changed = this._open !== Boolean(value); this._open = Boolean(value);
    if (changed) this.dispatchEvent(new Event("toggle"));
  }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  get parentNode() { return this.parent; }
  remove() {
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null;
  }
  append(...nodes) { nodes.forEach((node) => { node.remove(); node.parent = this; this.children.push(node); }); }
  prepend(...nodes) {
    nodes.forEach((node) => node.remove());
    nodes.forEach((node) => { node.parent = this; });
    this.children.unshift(...nodes);
  }
  replaceChildren(...nodes) {
    this.children.forEach((node) => { node.parent = null; });
    this.children = [];
    this.append(...nodes.map(node => typeof node === "string" ? new Element("#text", { text: node }) : node));
    this.textContent = this.children.map(node => node.textContent).join("");
  }
  before(node) { node.remove(); const index = this.parent.children.indexOf(this); node.parent = this.parent; this.parent.children.splice(index, 0, node); }
  after(node) { node.remove(); const index = this.parent.children.indexOf(this); node.parent = this.parent; this.parent.children.splice(index + 1, 0, node); }
  replaceWith(node) { node.remove(); const index = this.parent.children.indexOf(this); node.parent = this.parent; this.parent.children.splice(index, 1, node); this.parent = null; }
  descendants() { return this.children.flatMap((child) => [child, ...child.descendants()]); }
  matches(selector) {
    if (selector.endsWith(":not([hidden])")) return !this.hidden && this.matches(selector.slice(0, -":not([hidden])".length));
    if (selector.startsWith("#")) return this.id === selector.slice(1);
    if (selector.startsWith(".")) return this.classes.has(selector.slice(1));
    const match = selector.match(/^([a-z-]+)?\[([^=\]]+)(?:="([^"]*)")?\]$/);
    if (match) {
      const [, tag, attribute, value] = match;
      if (tag && this.tag !== tag) return false;
      const actual = attribute.startsWith("data-") ? this.dataset[camel(attribute.slice(5))] : this.getAttribute(attribute);
      return value === undefined ? actual !== null && actual !== undefined : actual === value;
    }
    return this.tag === selector;
  }
  querySelectorAll(selector) { return this.descendants().filter((node) => node.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  closest(selector) { return this.matches(selector) ? this : this.parent?.closest(selector) ?? null; }
  focus() { this.focused = true; this.focusCalls = (this.focusCalls || 0) + 1; }
  scrollIntoView() { this.scrolled = true; this.scrollCalls = (this.scrollCalls || 0) + 1; }
  click() {
    if (this.disabled) return;
    const event = new Event("click", { cancelable: true });
    this.dispatchEvent(event);
    if (!event.defaultPrevented && this.tag === "summary" && this.parent.tag === "details") this.parent.open = !this.parent.open;
  }
}
class Storage {
  values = new Map();
  get length() { return this.values.size; }
  key(index) { return [...this.values.keys()][index] ?? null; }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}
let bootSerial = 0;
function boot({ count = 12, storage = new Storage(), beforeUI, revision = "rev1", withPractice = false } = {}) {
  const document = new EventTarget();
  document.visibilityState = "visible";
  document.body = new Element("body");
  document.createElement = (tag) => new Element(tag);
  document.createComment = (text) => new Element("#comment", { text });
  document.querySelectorAll = (selector) => document.body.querySelectorAll(selector);
  document.querySelector = (selector) => document.body.querySelector(selector);
  document.getElementById = (id) => document.body.descendants().find((node) => node.id === id) ?? null;
  const add = (tag, options, parent = document.body) => { const node = new Element(tag, options); parent.append(node); return node; };
  const ids = ["study-dashboard", "study-tier", "study-status", "study-session", "study-session-title", "study-session-progress",
    "study-timer", "study-elapsed", "result-time", "result-elapsed",
    "study-session-result", "study-session-summary", "study-review-skipped", "study-open-result", "study-resume",
    "study-day-progress", "study-set-progress", "study-done", "study-total", "catalog-heading", "result-next",
    "result-back", "result-title", "study-end-action", "subtopic-filter", "applied-filters", "filter-summary", "to-results", "change-filters",
    "result-heading", "result-answered", "result-total", "result-right", "result-wrong", "result-unknown",
    "result-pending", "result-unfinished",
    "study-plan", "study-goal", "study-remaining", "study-mix", "study-session-mix", "study-session-daily", "study-next-set",
    "catalog-controls", "study-return", "study-finish", "study-toggle-answers", "study-metrics",
    "study-weakness", "study-map-content", "study-start", "study-pause", "catalog-search", "progress-filter",
    "source-kind-filter", "coverage-filter", "review-filter", "history-status",
    "toggle-visible-answers", "reset-filters", "visible-count", "empty-state", "catalog-browser", "study-session-menu",
    "favorite-count", "favorite-status", "study-route-notice", "study-route-message", "study-route-home"];
  for (const id of ids) add(["catalog-browser", "study-session-menu"].includes(id) ? "details" : "div",
    { id, value: id === "study-tier" ? "1" : id.endsWith("-filter") ? "all" : "" });
  const $ = (id) => document.getElementById(id);
  $("study-tier").options = [{ value: "1" }, { value: "2" }, { value: "3" }];
  const progress = add("div", { id: "study-progress" }, $("study-dashboard"));
  for (const key of ["all", "important"]) {
    const row = add("div", { dataset: { [key]: "" } }, progress);
    add("strong", {}, row);
    add("span", { dataset: { total: "" } }, row);
    add("progress", {}, row);
  }
  add("summary", {}, $("study-session-menu"));
  add("summary", {}, $("catalog-browser"));
  $("study-session-menu").append($("study-finish"));
  $("study-resume").hidden = true; $("study-return").hidden = true; $("study-session").hidden = true;
  const nav = add("nav"); nav.setAttribute("aria-label", "分野から探す");
  const root = add("div", { dataset: { catalogRoot: "" } });
  add("div", { id: "study-card-list" }, root);
  const group = add("section", { id: "group-frame", dataset: { catalogGroup: "" } }, root);
  const section = add("section", { id: "subtopic-frame", dataset: { catalogSection: "" } }, group);
  const cards = [];
  for (let i = 0; i < count; i += 1) {
    const card = add("article", { id: `steel.item-${i}`, className: "principle-card", dataset: {
      studyId: `steel.item-${i}`, questionRevision: revision, correctChoice: "A", coverageTier: "1",
      introductionOrder: String(i + 1), group: "frame", section: "frame", groupTitle: "架構", sectionTitle: "骨組",
      prerequisites: "",
      type: "principle", progress: "unstarted", sourceKind: "pdf", search: `question-${i}`,
    } }, section);
    add("span", { dataset: { printPosition: "" } }, card);
    add("button", { dataset: { favoriteToggle: "" } }, card);
    add("button", { dataset: { promptCopy: "" } }, card);
    add("span", { dataset: { promptCopyStatus: "" } }, card);
    for (const choice of ["A", "B"]) {
      const button = add("button", { dataset: { answerChoice: choice } }, card);
      button.setAttribute("aria-controls", `answer-${i}`);
    }
    add("button", { dataset: { answerSkip: "" } }, card).hidden = true;
    const disclosure = add("details", { id: `answer-${i}`, dataset: { answerDisclosure: "" } }, card);
    add("summary", {}, disclosure);
    add("p", { dataset: { answerResult: "" } }, card);
    add("p", { dataset: { answerStatusDetails: "" } }, card);
    add("button", { dataset: { answerRetry: "" } }, card);
    const log = add("details", { dataset: { answerHistory: "" } }, card);
    add("summary", {}, log); add("ul", { dataset: { answerHistoryList: "" } }, log);
    cards.push(card);
  }
  const prerequisite = add("a", { dataset: { prerequisiteLink: "steel.item-1" } }, cards[0]);
  let practice;
  if (withPractice) {
    practice = add("details", { dataset: { practicePanel: "", practiceId: "practice.steel.item-0", practiceRevision: "practice-rev1", correctChoice: "A" } }, cards[0]);
    const body = add("div", { className: "practice-body" }, practice);
    for (const choice of ["A", "B"]) add("button", { dataset: { practiceChoice: choice } }, body);
    const answer = add("details", { dataset: { practiceAnswer: "" } }, body);
    add("summary", {}, answer);
    add("p", { dataset: { practiceResult: "" } }, body);
  }
  const window = new EventTarget();
  window.localStorage = storage;
  window.location = new URL("https://study.example/");
  window.scrollY = 0;
  window.scrollTo = ({ top }) => {
    window.scrollY = top;
    window.dispatchEvent(new Event("scroll"));
  };
  const entries = [{ state: null, href: window.location.href }];
  let position = 0;
  const traverse = (destination) => {
    if (!entries[destination]) return;
    position = destination;
    window.location.href = entries[position].href;
    window.dispatchEvent(new Event("popstate"));
  };
  const setEntry = (state, href) => {
    window.location.href = new URL(href, window.location.href).href;
    entries[position] = { state, href: window.location.href };
  };
  window.history = {
    get state() { return entries[position].state; },
    replaceState(state, _title, href) { setEntry(state, href); },
    pushState(state, _title, href) {
      position += 1;
      entries.length = position + 1;
      setEntry(state, href);
    },
    back() { traverse(position - 1); },
  };
  let now = new Date(2026, 9, 15, 12);
  let ms = 0;
  const timers = new Map();
  window.performance = { now: () => ms };
  window.setTimeout = (fn, delay) => { timers.set(fn, ms + delay); return fn; };
  window.clearTimeout = fn => timers.delete(fn);
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [now.getTime()])); } }
  class DetailEvent extends Event {
    constructor(name, options) { super(name, options); this.detail = options.detail; }
  }
  const serial = ++bootSerial; let uuid = 0;
  const context = { document, window, Event, CustomEvent: DetailEvent, Date: Clock, URL, URLSearchParams,
    navigator: { clipboard: { writeText: async () => {} } },
    crypto: { randomUUID: () => `boot-${serial}-${++uuid}` } };
  vm.createContext(context);
  vm.runInContext(scripts["answer-history"], context);
  vm.runInContext(scripts["study-session"], context);
  const history = context.ArchitectAnswerHistory;
  const engine = context.ArchitectStudySession;
  const store = history.createStore({ storage, uuid: () => `fixture-${serial}-${++uuid}`, sessionId: `fixture-${serial}`, now: () => now });
  const app = { $, cards, prerequisite, practice, context, history, engine, storage, window, document,
    advance(delta) {
      ms += delta;
      now = new Date(now.getTime() + delta);
      // Run a delayed callback once, as after a busy main thread.
      for (const [fn, due] of [...timers]) {
        if (ms >= due) { timers.delete(fn); fn(); }
      }
    },
    visibility(value) {
      document.visibilityState = value;
      document.dispatchEvent(new Event("visibilitychange"));
    },
    day: (day) => { now = new Date(2026, 9, day, 12); },
    answer: (index, choice = "A") => cards[index].querySelector(choice === "unknown" ? "[data-answer-skip]" : `[data-answer-choice="${choice}"]`).click(),
    fixtureAnswer: (index, choice = "B") => store.answer({ itemId: cards[index].dataset.studyId, revision,
      choice, correctChoice: "A", attemptId: `fixture-attempt-${serial}-${++uuid}` }),
    fixtureView: (index) => store.view(cards[index].dataset.studyId, revision),
    events: () => store.read(), state: () => engine.createStore({ storage }).read(),
    shown: () => document.querySelectorAll(".principle-card:not([hidden])").map((card) => card.dataset.studyId),
  };
  beforeUI?.(app);
  vm.runInContext(scripts.catalog, context);
  vm.runInContext(scripts["study-navigation"], context);
  vm.runInContext(scripts["study-ui"], context);
  if (withPractice) vm.runInContext(scripts["practice-ui"], context);
  return app;
}

test("the timer counts visible study time across idle reading, tab switches, navigation and reload", () => {
  const app = boot({ count: 3 });
  const time = () => app.$("study-elapsed").textContent;
  app.advance(60_000);
  app.$("study-start").click();
  assert.equal(time(), "00:00");
  app.advance(999);
  assert.equal(time(), "00:00");
  app.advance(1);
  assert.equal(time(), "00:01");
  app.answer(0);
  const saved = JSON.stringify(app.state());
  app.advance(299_600);
  assert.equal(time(), "05:00");
  app.visibility("hidden");
  app.advance(1_800_000);
  app.visibility("visible");
  app.visibility("visible");
  assert.equal(time(), "05:00");
  app.advance(400);
  assert.equal(time(), "05:01");
  app.window.dispatchEvent(new Event("pagehide"));
  app.advance(90_000);
  app.window.dispatchEvent(new Event("pageshow"));
  app.advance(2_000);
  app.$("study-pause").click();
  app.advance(60_000);
  app.$("study-resume").click();
  assert.equal(time(), "05:03");
  app.advance(500);
  app.window.dispatchEvent(new Event("pagehide"));
  const reload = boot({ count: 3, storage: app.storage });
  reload.$("study-resume").click();
  assert.equal(reload.$("study-elapsed").textContent, "05:03");
  reload.advance(500);
  assert.equal(reload.$("study-elapsed").textContent, "05:04");
  assert.equal(JSON.stringify(reload.state()), saved);
  assert.equal(reload.events().length, 1);
});

test("the last answer freezes the clock even while reading the last unknown or reviewing it", () => {
  const app = boot({ count: 1 });
  app.$("study-start").click();
  app.advance(3_605_000);
  app.answer(0, "unknown");
  app.advance(30_000);
  assert.equal(app.$("study-elapsed").textContent, "60:05");
  assert.equal(app.$("study-session-result").hidden, true);
  app.$("study-open-result").click();
  assert.equal(app.$("result-time").hidden, false);
  assert.equal(app.$("result-elapsed").textContent, "60:05");
  app.$("study-review-skipped").click();
  app.advance(60_000);
  app.$("study-review-skipped").click();
  assert.equal(app.$("study-elapsed").textContent, "60:05");
});

test("a new set starts from zero after normal completion and manual finish freezes its own time", () => {
  const app = boot();
  app.$("study-start").click();
  app.advance(272_000);
  for (let i = 0; i < 10; i++) app.answer(i);
  app.advance(30_000);
  assert.equal(app.$("result-elapsed").textContent, "04:32");
  app.$("study-next-set").click();
  assert.equal(app.$("study-elapsed").textContent, "00:00");
  app.advance(9_000);
  app.$("study-finish").click();
  app.advance(50_000);
  assert.equal(app.$("study-elapsed").textContent, "00:09");
  assert.equal(app.$("result-elapsed").textContent, "00:09");
});

test("a set transferred without its local time starts at zero or hides time if already finished", () => {
  const app = boot({ count: 2 });
  app.$("study-start").click();
  app.answer(0);
  app.advance(20_000);
  app.$("study-pause").click();
  const copy = () => boot({ count: 2, beforeUI(other) {
    other.storage.setItem(app.engine.STORAGE_KEY, JSON.stringify(app.state()));
    other.window.location.href = app.window.location.href;
  } });
  const other = copy();
  other.$("study-resume").click();
  assert.equal(other.$("study-elapsed").textContent, "00:00");
  assert.equal(other.$("study-session-progress").textContent, "1 / 2問");
  app.$("study-resume").click();
  assert.equal(app.$("study-elapsed").textContent, "00:20");
  app.answer(1);
  const result = copy();
  assert.equal(result.$("study-session-result").hidden, false);
  assert.equal(result.$("study-timer").hidden, true);
  assert.equal(result.$("result-time").hidden, true);
});

test("a broken or unwritable timer never blocks the session or its results", () => {
  const app = boot({ count: 1 });
  const key = "architect-study-time:v1:local:steel";
  app.storage.setItem(key, "{broken");
  const write = app.storage.setItem.bind(app.storage);
  app.storage.setItem = (name, value) => {
    if (name === key) throw new Error("quota");
    write(name, value);
  };
  app.$("study-start").click();
  app.advance(7_000);
  app.$("study-pause").click();
  app.$("study-resume").click();
  app.advance(2_000);
  app.answer(0);
  assert.equal(app.$("result-elapsed").textContent, "00:09");
  assert.equal(app.state().done.length, 1);
});

test("two accounts with identical set dates in one browser have independent timers", () => {
  const device = new Storage();
  const open = owner => boot({ storage: device, beforeUI({ context }) {
    context.ArchitectSteel = {
      owner, signedIn: true, storage: new Storage(), start: async action => action(),
    };
  } });
  const first = open("a".repeat(64));
  first.$("study-start").click();
  first.advance(8_000);
  first.$("study-pause").click();
  const second = open("b".repeat(64));
  second.$("study-start").click();
  assert.equal(second.$("study-elapsed").textContent, "00:00");
  second.advance(3_000);
  second.$("study-pause").click();
  first.$("study-resume").click();
  assert.equal(first.$("study-elapsed").textContent, "00:08");
});

test("leaving an old tab cannot overwrite a newer set's saved time", () => {
  const tab = boot();
  tab.$("study-start").click();
  const other = boot({ storage: tab.storage });
  other.$("study-resume").click();
  other.advance(10_000);
  other.$("study-finish").click();
  other.$("result-next").click();
  other.advance(15_000);
  other.$("study-pause").click();
  tab.advance(60_000);
  tab.window.dispatchEvent(new Event("pagehide"));
  const reload = boot({ storage: tab.storage });
  reload.$("study-resume").click();
  assert.equal(reload.$("study-elapsed").textContent, "00:15");
});

test("the full chapter and S/A bars stay in sync when changing scope and answering", () => {
  const app = boot({ count: 4, beforeUI(app) {
    app.cards[0].dataset.learningPriority = "B";
    app.cards[1].dataset.learningPriority = "S";
    app.cards[2].dataset.learningPriority = "A";
    app.cards[2].dataset.coverageTier = "3";
    app.fixtureAnswer(2);
    app.fixtureView(1);
  } });
  const tier = app.$("study-tier");
  const bars = () => app.$("study-progress").querySelectorAll("progress").map(bar => [bar.value, bar.max]);
  assert.equal(tier.value, "3");
  assert.deepEqual(bars(), [[1, 4], [1, 2]]);
  tier.value = "1";
  tier.dispatchEvent(new Event("change"));
  assert.deepEqual(bars(), [[1, 4], [1, 2]]);
  app.answer(0);
  assert.deepEqual(bars(), [[2, 4], [1, 2]]);
  app.answer(1, "unknown");
  assert.deepEqual(bars(), [[3, 4], [2, 2]]);
});

test("a short chapter defaults to the highest available tier and omits an empty S/A bar", () => {
  const app = boot({ count: 2, beforeUI(app) {
    app.$("study-tier").options.pop();
    app.cards[1].dataset.coverageTier = "2";
  } });
  assert.equal(app.$("study-tier").value, "2");
  assert.equal(app.$("study-progress").querySelector("[data-important]").hidden, true);
  app.$("study-start").click();
  assert.equal(app.state().tier, 2);
  assert.equal(app.state().items.length, 2);
});

test("today's ten questions show the saved set together without moving cards when answering", () => {
  const app = boot();
  app.$("study-start").click();
  assert.equal(app.state().items.length, 10);
  const selected = Array.from(app.state().items, (item) => item.itemId);
  assert.deepEqual(app.shown(), selected);
  assert.equal(app.cards[0].parent.id, "study-card-list");
  const firstScroll = app.cards[0].scrollCalls;
  const firstFocus = app.cards[0].focusCalls;
  app.answer(0, "B");
  assert.deepEqual(Array.from(app.state().done), ["steel.item-0"]);
  assert.equal(app.state().index, 1);
  assert.deepEqual(app.shown(), selected);
  assert.equal(app.cards[0].scrollCalls, firstScroll);
  assert.equal(app.cards[0].focusCalls, firstFocus);
  assert.equal(app.cards[1].scrollCalls, undefined);
  assert.equal(app.events().filter((event) => event.type === "answer").length, 1);
  app.answer(3, "A");
  assert.equal(app.state().index, 1);
  assert.deepEqual(app.shown(), selected);
  assert.equal(app.$("study-session-progress").textContent, "2 / 10問");
  assert.match(app.$("study-session-progress").getAttribute("aria-label"), /完了 2 \/ 10問 · 残り 8問/);
  assert.equal(app.document.querySelector(".study-card-next"), null);
  assert.match(app.cards[3].querySelector(".study-set-position").textContent, /第4問 · 新規 · 架構/);
});

test("the dashboard and saved session show their mix and use rank plus prerequisite metadata", () => {
  const app = boot({ beforeUI(app) {
    app.day(14); app.fixtureAnswer(2); app.day(15);
    app.cards[7].dataset.learningPriority = "S";
    app.cards[7].dataset.prerequisites = "steel.item-8";
    app.cards[8].dataset.learningPriority = "C";
    app.cards[4].dataset.learningPriority = "A";
  } });
  assert.equal(app.$("study-goal").textContent, "今日の学習　全11問");
  assert.equal(app.$("study-mix").textContent, "復習1問・新規10問");
  app.$("study-start").click();
  assert.deepEqual(app.shown().slice(0, 4), ["steel.item-2", "steel.item-8", "steel.item-7", "steel.item-4"]);
  assert.equal(app.$("study-session-mix").textContent, "復習1問・新規9問");
  app.answer(2);
  assert.equal(app.$("study-session-mix").textContent, "復習1問・新規9問");
  assert.equal(app.$("study-session-daily").textContent, "今日 残り10問");
});

test("review starts with priority errors and excludes questions disclosed earlier today", () => {
  const app = boot({ beforeUI(app) {
    app.day(13); app.fixtureAnswer(2);
    app.day(14); app.fixtureAnswer(2); app.fixtureAnswer(0); app.fixtureAnswer(1);
    app.day(15); app.fixtureView(0);
  } });
  app.$("study-start").click();
  assert.deepEqual(app.shown().slice(0, 2), ["steel.item-2", "steel.item-1"]);
  assert.ok(!app.shown().includes("steel.item-0"));
  assert.match(app.cards[2].querySelector(".study-set-position").textContent, /第1問 · 復習/);
  assert.equal(app.state().mode, "mixed");
  assert.equal(app.$("study-session-mix").textContent, "復習2問・新規8問");
});

test("the sticky bar keeps the last unknown in place, continues in tens and stops at the daily goal", () => {
  const app = boot({ count: 37, beforeUI(app) {
    app.day(14);
    for (let i = 0; i < 15; i++) app.fixtureAnswer(i);
    app.day(15);
  } });
  const next = app.$("study-next-set");
  assert.equal(app.$("study-goal").textContent, "今日の学習　全25問");
  assert.equal(app.$("study-mix").textContent, "復習15問・新規10問");
  assert.equal(app.$("study-remaining").textContent, "残り25問");
  app.$("study-start").click();
  for (let i = 0; i < 9; i++) app.answer(i);
  assert.equal(next.hidden, true);
  app.window.scrollY = 9876;
  app.answer(9, "unknown");
  assert.equal(app.window.scrollY, 9876);
  assert.equal(app.cards[9].querySelector("[data-answer-disclosure]").open, true);
  assert.equal(next.hidden, false);
  assert.equal(next.textContent, "次の10問へ");
  assert.equal(app.$("study-session-daily").textContent, "今日 残り15問");
  assert.equal(app.$("study-toggle-answers").parentNode, app.$("study-session-menu"));
  next.click();
  assert.equal(next.hidden, true);
  assert.equal(app.$("study-toggle-answers").parentNode, next.parentNode);
  assert.equal(app.$("study-session-mix").textContent, "復習5問・新規5問");
  assert.equal(app.cards[10].scrolled, true);
  for (let i = 10; i < 20; i++) app.answer(i);
  assert.equal(next.textContent, "次の5問へ");
  app.$("study-pause").click();
  const reload = boot({ count: 37, storage: app.storage });
  assert.equal(reload.$("study-start").textContent, "次の5問へ");
  assert.equal(reload.$("study-remaining").textContent, "残り5問");
  reload.$("study-start").click();
  assert.equal(reload.shown().length, 5);
  for (let i = 20; i < 25; i++) reload.answer(i);
  assert.equal(reload.$("study-session-daily").textContent, "今日の25問 完了");
  assert.equal(reload.$("study-next-set").textContent, "追加で10問解く");
  reload.$("study-next-set").click();
  assert.equal(reload.shown().length, 10);
  reload.answer(25);
  reload.$("study-pause").click();
  assert.equal(reload.$("study-goal").textContent, "今日の学習　全25問");
  assert.equal(reload.$("study-mix").textContent, "復習15問・新規10問・追加1問");
  assert.equal(reload.$("study-remaining").textContent, "完了");
  assert.equal(reload.$("study-start").hidden, true);
  assert.equal(reload.$("study-resume").hidden, false);
});

test("pause and reload resume saved order, done state, and position rather than generating another queue", () => {
  const app = boot();
  app.$("study-start").click(); app.answer(0); app.$("study-pause").click();
  assert.equal(app.$("study-resume").hidden, false);
  assert.equal(app.$("study-session").hidden, true);
  const original = JSON.stringify(app.state());
  const reload = boot({ storage: app.storage });
  reload.$("study-resume").click();
  assert.deepEqual(reload.shown(), Array.from(app.state().items, (item) => item.itemId));
  assert.equal(reload.cards[1].scrolled, true);
  assert.equal(reload.cards[0].scrolled, undefined);
  assert.equal(JSON.stringify(reload.state()), original);
});

test("old review-only sessions resume in place and lead into the unified new questions", () => {
  const app = boot({ beforeUI(app) {
    app.day(14);
    app.fixtureAnswer(2);
    app.fixtureAnswer(5);
    app.day(15);
    const items = [5, 2].map(i => ({ itemId: `steel.item-${i}`, revision: "rev1", kind: "review" }));
    const set = app.engine.createSession({ items, tier: 1, mode: "review", now: new Date(2026, 9, 15, 10) });
    app.engine.createStore({ storage: app.storage }).write(set);
    app.fixtureAnswer(5);
    app.fixtureView(2);
  } });
  assert.equal(app.$("study-remaining").textContent, "残り11問");
  assert.equal(app.$("study-goal").textContent, "今日の学習　全12問");
  app.$("study-resume").click();
  assert.deepEqual(app.shown(), ["steel.item-5", "steel.item-2"]);
  assert.equal(app.cards[2].scrolled, true);
  app.answer(2);
  assert.equal(app.$("study-next-set").textContent, "次の10問へ");
  app.$("study-next-set").click();
  assert.equal(app.state().mode, "mixed");
  assert.equal(app.$("study-session-mix").textContent, "復習0問・新規10問");
  assert.equal(app.$("study-session-daily").textContent, "今日 残り10問");
  app.window.history.back();
  assert.equal(app.$("study-route-notice").hidden, true);
  assert.equal(app.$("study-resume").hidden, false);
});

test("a one-question chapter ends without a next action and refreshes its due count on the following day", () => {
  const app = boot({ count: 1 });
  assert.equal(app.$("study-start").textContent, "1問を始める");
  app.$("study-start").click();
  app.answer(0, "unknown");
  assert.equal(app.$("study-next-set").hidden, true);
  assert.equal(app.$("study-session-daily").textContent, "今日の1問 完了");
  app.$("study-pause").click();
  assert.equal(app.$("study-start").disabled, true);
  app.day(16);
  app.document.visibilityState = "visible";
  app.document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(app.$("study-start").disabled, false);
  assert.equal(app.$("study-mix").textContent, "復習1問・新規0問");
  assert.equal(app.$("study-remaining").textContent, "残り1問");
});

test("finishing with skipped questions persists the terminal position and does not show a filter error", () => {
  const app = boot({ count: 2 });
  app.$("study-start").click(); app.answer(0); app.$("study-finish").click();
  assert.equal(app.state().index, 2);
  assert.equal(app.state().done.length, 1);
  assert.equal(app.$("empty-state").hidden, true);
  assert.match(app.$("study-session-summary").textContent, /今回の回答 1 \/ 2問/);
  assert.equal(app.$("study-session-progress").textContent, "終了 1/2");
  assert.equal(app.$("study-next-set").hidden, true);
  assert.equal(app.$("study-finish").disabled, true);
  assert.deepEqual(app.shown(), ["steel.item-0", "steel.item-1"]);
  assert.equal(app.cards[0].querySelector("[data-answer-disclosure]").open, true);
  const reload = boot({ count: 2, storage: app.storage });
  assert.equal(reload.$("study-resume").hidden, true);
  reload.$("study-start").click();
  assert.deepEqual(Array.from(reload.state().items, (item) => item.itemId), ["steel.item-1"]);
});

test("a disclosure is not counted as answering and cannot be drawn as a new question on the same day", () => {
  const app = boot({ count: 2 });
  app.cards[0].querySelector("[data-answer-disclosure]").querySelector("summary").click();
  app.$("study-start").click();
  assert.deepEqual(Array.from(app.state().items, (item) => item.itemId), ["steel.item-1"]);
  assert.equal(app.state().done.length, 0);
  assert.equal(app.events().filter((event) => event.type === "answer").length, 0);
});

test("corrupt saved sets disable session controls without deleting the data or blocking catalogue answers", () => {
  const storage = new Storage(); storage.setItem("architect-steel-study-session:v1", "{broken");
  const app = boot({ storage });
  assert.equal(app.$("study-start").disabled, true);
  assert.equal(app.$("study-resume").disabled, true);
  assert.match(app.$("study-status").textContent, /削除していません/);
  app.answer(0);
  assert.equal(app.events().filter((event) => event.type === "answer").length, 1);
  assert.equal(storage.getItem(app.engine.STORAGE_KEY), "{broken");
});

test("a session-only save failure allows in-page progress without claiming a saved resume position", () => {
  const app = boot();
  app.$("study-start").click();
  const previous = app.storage.getItem(app.engine.STORAGE_KEY);
  const originalWrite = app.storage.setItem.bind(app.storage);
  app.storage.setItem = (key, value) => {
    if (key === app.engine.STORAGE_KEY) throw new Error("quota");
    originalWrite(key, value);
  };
  app.answer(0);
  assert.deepEqual(app.shown(), Array.from(app.state().items, (item) => item.itemId));
  assert.equal(app.storage.getItem(app.engine.STORAGE_KEY), previous);
  assert.match(app.$("study-status").textContent, /保存できません/);
  app.$("study-pause").click();
  assert.match(app.$("study-resume").textContent, /この画面内/);
  app.$("study-resume").click();
  assert.deepEqual(app.shown(), Array.from(app.state().items, (item) => item.itemId));
  assert.equal(app.cards[1].scrolled, true);
});

test("copying a prompt never completes, moves, or hides a question in the active set", async () => {
  const app = boot();
  app.$("study-start").click();
  const shown = app.shown();
  app.cards[0].querySelector("[data-prompt-copy]").click();
  await new Promise(setImmediate);
  assert.deepEqual(app.shown(), shown);
  assert.equal(app.state().done.length, 0);
  assert.equal(app.events().filter((event) => event.type === "answer").length, 0);
  assert.equal(app.cards[0].querySelector("[data-answer-disclosure]").open, false);
  app.answer(0);
  assert.equal(app.events().filter((event) => event.type === "answer").at(-1).independent, false);
  assert.equal(app.state().done.length, 1);
});

test("unknown reveals only the current answer in place and still counts separately in the result", () => {
  const app = boot({ count: 3 });
  app.$("study-start").click();
  app.window.scrollY = 240;
  app.answer(1, "unknown");
  assert.equal(app.cards[2].focusCalls, undefined);
  assert.equal(app.cards[2].scrollCalls, undefined);
  assert.equal(app.window.scrollY, 240);
  assert.deepEqual(app.cards.map((card) => card.querySelector("[data-answer-disclosure]").open), [false, true, false]);
  assert.equal(app.cards[1].querySelector('[data-answer-choice="A"]').dataset.answerFeedback, "");
  assert.equal(app.cards[1].querySelector("[data-answer-result]").textContent, "分からない Lv.0 → Lv.1 学習開始");
  assert.deepEqual(Array.from(app.events(), ({ type, choice, correct, independent }) =>
    [type, choice, correct, independent]), [["answer", "unknown", null, true]]);

  const reloaded = boot({ count: 3, storage: app.storage });
  reloaded.$("study-resume").click();
  assert.equal(reloaded.cards[0].focusCalls, 1);
  assert.equal(reloaded.$("study-session-progress").textContent, "1 / 3問");
  reloaded.answer(0, "A");
  reloaded.window.scrollY = 480;
  reloaded.answer(2, "unknown");
  assert.equal(reloaded.state().index, 3);
  assert.equal(reloaded.$("study-session-progress").textContent, "終了 3/3");
  assert.equal(reloaded.window.scrollY, 480);
  assert.equal(reloaded.$("study-session-result").hidden, true);
  assert.equal(reloaded.$("study-session-result").focusCalls, undefined);
  assert.equal(reloaded.$("study-open-result").hidden, false);
  assert.equal(reloaded.cards[2].querySelector("[data-answer-disclosure]").open, true);
  reloaded.$("study-open-result").click();
  assert.equal(reloaded.$("study-session-result").focusCalls, 1);
  assert.match(reloaded.$("study-session-summary").textContent, /今回の回答 1 \/ 3問。分からない 2問。要復習 2問。/);
  reloaded.$("study-review-skipped").click();
  assert.deepEqual(reloaded.shown(), ["steel.item-1", "steel.item-2"]);
  assert.equal(reloaded.cards[1].querySelector("[data-answer-disclosure]").open, true);
  assert.equal(reloaded.cards[2].querySelector("[data-answer-disclosure]").open, true);
  assert.equal(reloaded.state().done.length, 3);
  reloaded.$("study-review-skipped").click();
  assert.deepEqual(reloaded.shown(), ["steel.item-0", "steel.item-1", "steel.item-2"]);
});

test("an unknown answer that fails to save leaves the current question available for retry", () => {
  const app = boot({ count: 2 });
  app.$("study-start").click();
  const write = app.storage.setItem.bind(app.storage);
  app.storage.setItem = (key, value) => {
    if (key.startsWith(app.history.PREFIX)) throw new Error("quota");
    write(key, value);
  };
  app.answer(0, "unknown");
  assert.equal(app.state().done.length, 0);
  assert.equal(app.cards[1].focusCalls, undefined);
  assert.equal(app.cards[0].querySelector("[data-answer-disclosure]").open, false);
  app.storage.setItem = write;
  app.answer(0, "unknown");
  assert.equal(app.state().done.length, 1);
  assert.equal(app.cards[0].querySelector("[data-answer-disclosure]").open, true);
  assert.equal(app.cards[1].focusCalls, undefined);
});

test("unknown in the catalog reveals the current explanation without moving to the next card", () => {
  const app = boot({ count: 2 });
  app.$("catalog-browser").querySelector("summary").click();
  assert.equal(app.$("catalog-browser").open, true);
  assert.equal(app.window.location.searchParams.get("view"), "list");
  app.answer(0, "unknown");
  assert.equal(app.cards[0].querySelector("[data-answer-disclosure]").open, true);
  assert.equal(app.cards[1].querySelector("[data-answer-disclosure]").open, false);
  assert.equal(app.cards[1].scrollCalls, undefined);
  assert.equal(app.cards[1].focusCalls, undefined);
});

test("reload resumes after a saved skip even when the separate progress write failed", () => {
  const app = boot({ count: 2 });
  app.$("study-start").click();
  const write = app.storage.setItem.bind(app.storage);
  app.storage.setItem = (key, value) => {
    if (key === app.engine.STORAGE_KEY) throw new Error("quota");
    write(key, value);
  };
  app.answer(0, "unknown");
  assert.equal(app.state().done.length, 0);
  app.storage.setItem = write;
  const reloaded = boot({ count: 2, storage: app.storage });
  reloaded.$("study-resume").click();
  assert.equal(reloaded.state().done.length, 1);
  assert.equal(reloaded.cards[1].focusCalls, 1);
});

test("optional practice has separate events and cannot mark a main question done or clear its review", () => {
  const app = boot({ withPractice: true, beforeUI(app) { app.day(14); app.fixtureAnswer(0); app.day(15); } });
  app.$("study-start").click();
  app.practice.querySelector('[data-practice-choice="A"]').click();
  assert.equal(app.practice.querySelector('[data-practice-choice="A"]').dataset.answerFeedback, "correct");
  assert.equal(app.practice.querySelector('[data-practice-choice="B"]').dataset.answerFeedback, "");
  const answers = app.events().filter((event) => event.type === "answer");
  assert.equal(answers.at(-1).itemId, "practice.steel.item-0");
  assert.equal(answers.at(-1).independent, false);
  assert.equal(app.state().done.length, 0);
  assert.equal(app.history.summarize(app.events(), "steel.item-0", "rev1").review, true);
  const metricCells = app.$("study-metrics").children;
  const today = metricCells.find(cell => cell.children[1].textContent === "今日の回答");
  assert.equal(today.children[0].textContent, "0");
});

test("an in-set prerequisite only scrolls within the same page and return keeps answers open", () => {
  const app = boot();
  app.$("study-start").click();
  app.answer(0);
  const selected = app.shown();
  app.prerequisite.click();
  assert.deepEqual(app.shown(), selected);
  assert.equal(app.cards[1].scrolled, true);
  assert.equal(app.$("study-return").hidden, false);
  app.$("study-return").click();
  assert.deepEqual(app.shown(), selected);
  assert.equal(app.$("study-session").hidden, false);
  assert.equal(app.state().index, 1);
  assert.equal(app.cards[0].querySelector("[data-answer-disclosure]").open, true);
});

test("a new question revision reconciles the saved set without reusing old completion", () => {
  const app = boot({ count: 2 });
  app.$("study-start").click(); app.answer(0);
  const reload = boot({ count: 2, storage: app.storage, revision: "rev2" });
  assert.equal(reload.state().done.length, 0);
  assert.equal(reload.state().index, 0);
  assert.equal(reload.state().items[0].revision, "rev2");
  assert.equal(reload.cards[0].querySelector('[data-answer-choice="A"]').dataset.answerFeedback, "");
  assert.equal(reload.events().filter((event) => event.type === "answer").length, 1);
  assert.match(reload.$("study-status").textContent, /過去の回答は保持/);
  assert.equal(reload.cards[0].querySelector("[data-answer-result]").textContent, "Lv.0 未判定");
  assert.match(reload.cards[0].querySelector("[data-answer-status-details]").textContent, /旧版の回答1件/);
});

test("compact review status retains priority and separate-day recovery details", () => {
  const app = boot({ count: 2, beforeUI(app) {
    app.day(13); app.fixtureAnswer(0);
    app.day(14); app.fixtureAnswer(0);
    app.day(15);
  } });
  const card = app.cards[0];
  assert.equal(card.querySelector("[data-answer-result]").textContent, "Lv.1 学習開始");
  assert.match(card.querySelector("[data-answer-status-details]").textContent, /苦手/);
  assert.match(card.querySelector("[data-answer-status-details]").textContent, /連続誤答：2回/);
  app.answer(0, "A");
  assert.match(card.querySelector("[data-answer-result]").textContent, /^正解 Lv\./);
  assert.match(card.querySelector("[data-answer-status-details]").textContent, /改善中/);
  assert.match(card.querySelector("[data-answer-status-details]").textContent, /独力正解：1\/2回/);
});

test("next-day review in the same tab records a fresh independent answer", () => {
  const app = boot({ count: 1 });
  app.$("study-start").click(); app.answer(0, "B"); app.$("study-pause").click();
  app.day(16);
  app.document.visibilityState = "visible";
  app.document.dispatchEvent(new Event("visibilitychange"));
  app.$("study-start").click();
  assert.equal(app.cards[0].querySelector('[data-answer-choice="A"]').dataset.answerFeedback, "");
  assert.equal(app.cards[0].querySelector('[data-answer-choice="B"]').dataset.answerFeedback, "");
  assert.deepEqual(app.shown(), ["steel.item-0"]);
  app.answer(0, "A");
  const answers = app.events().filter((event) => event.type === "answer");
  assert.equal(answers.length, 2);
  assert.equal(answers[1].day, "2026-10-16");
  assert.equal(answers[1].independent, true);
  assert.equal(app.state().done.length, 1);
});

test("answering a selected prerequisite during a detour counts as answered in the saved set", () => {
  const app = boot({ count: 2 });
  app.$("study-start").click(); app.prerequisite.click(); app.answer(1);
  app.$("study-return").click();
  assert.deepEqual(Array.from(app.state().done), ["steel.item-1"]);
  app.answer(0);
  assert.match(app.$("study-session-summary").textContent, /今回の回答 2 \/ 2問/);
});

test("answering every question automatically finishes without hiding, moving, or refocusing cards", () => {
  const app = boot({ count: 2 });
  app.$("study-start").click();
  const firstScroll = app.cards[0].scrollCalls;
  const firstFocus = app.cards[0].focusCalls;
  app.answer(0, "B");
  const firstAnswer = JSON.stringify(app.events().find((event) => event.type === "answer"));
  assert.equal(app.state().index, 1);
  app.answer(1, "A");
  assert.equal(app.state().index, 2);
  assert.equal(app.state().done.length, 2);
  assert.equal(app.$("study-finish").disabled, true);
  assert.equal(app.$("study-session-result").hidden, false);
  assert.deepEqual(app.shown(), ["steel.item-0", "steel.item-1"]);
  assert.equal(app.cards[0].scrollCalls, firstScroll);
  assert.equal(app.cards[0].focusCalls, firstFocus);
  assert.equal(app.cards[1].scrollCalls, undefined);
  assert.equal(app.cards[1].focusCalls, undefined);
  assert.equal(app.$("study-session").scrollCalls, undefined);
  assert.equal(app.cards.every((card) => card.querySelector("[data-answer-disclosure]").open), true);
  assert.equal(JSON.stringify(app.events().find((event) => event.type === "answer")), firstAnswer);
  assert.equal(app.events().filter((event) => event.type === "answer").length, 2);
  app.$("study-pause").click();
  assert.equal(app.$("study-resume").hidden, true);
});

test("legacy saved positions resume the same set at its first unanswered question", () => {
  const app = boot({ count: 3 });
  app.$("study-start").click(); app.answer(1);
  const store = app.engine.createStore({ storage: app.storage });
  store.write(app.engine.setIndex(app.state(), 2));
  const reload = boot({ count: 3, storage: app.storage });
  assert.equal(reload.state().index, 0);
  assert.deepEqual(Array.from(reload.state().done), ["steel.item-1"]);
  reload.$("study-resume").click();
  assert.deepEqual(reload.shown(), ["steel.item-0", "steel.item-1", "steel.item-2"]);
  assert.equal(reload.cards[0].scrolled, true);
});

test("an out-of-set prerequisite is appended as a supplement without closing answers or counting toward the set", () => {
  const app = boot();
  app.prerequisite.dataset.prerequisiteLink = "steel.item-11";
  app.$("study-start").click(); app.answer(0);
  const selected = app.shown();
  app.prerequisite.click();
  assert.deepEqual(app.shown(), [...selected, "steel.item-11"]);
  assert.equal(app.cards[0].querySelector("[data-answer-disclosure]").open, true);
  assert.match(app.cards[11].querySelector(".study-set-position").textContent, /集計対象外/);
  assert.equal(app.cards[11].matches(".study-set-supplement"), true);
  app.answer(11);
  assert.equal(app.state().done.length, 1);
  assert.equal(app.state().items.length, 10);
  app.$("study-return").click();
  assert.deepEqual(app.shown(), [...selected, "steel.item-11"]);
  assert.equal(app.cards[11].querySelector("[data-answer-disclosure]").open, true);
  app.$("study-pause").click();
  assert.equal(app.document.querySelectorAll(".study-set-position").length, 0);
  assert.equal(app.document.querySelectorAll(".study-set-supplement").length, 0);
  assert.equal(app.$("study-card-list").children.length, 0);
  assert.equal(app.cards.every((card) => card.parent.id === "subtopic-frame"), true);
  assert.equal(app.document.querySelectorAll(".principle-card").length, 12);
  assert.deepEqual(app.shown(), app.cards.map((card) => card.dataset.studyId));
});

test("the set bulk toggle opens only the displayed questions and does not count views as answers", () => {
  const app = boot();
  app.$("study-start").click();
  app.$("study-toggle-answers").click();
  assert.equal(app.cards.slice(0, 10).every((card) => card.querySelector("[data-answer-disclosure]").open), true);
  assert.equal(app.cards.slice(10).some((card) => card.querySelector("[data-answer-disclosure]").open), false);
  assert.equal(app.state().done.length, 0);
  assert.equal(app.events().length, 0, "opening the set without displaying any answer bodies records nothing");
  assert.equal(app.$("study-session-daily").textContent, "今日 残り10問");
  app.$("study-toggle-answers").click();
  assert.equal(app.cards.every((card) => !card.querySelector("[data-answer-disclosure]").open), true);
});

test("returning to the catalogue restores its original filter, card locations, and ordering", () => {
  const app = boot();
  app.$("catalog-search").value = "question-11";
  app.$("catalog-search").dispatchEvent(new Event("input"));
  assert.deepEqual(app.shown(), ["steel.item-11"]);
  app.$("study-start").click();
  assert.equal(app.shown().length, 10);
  app.$("study-pause").click();
  assert.deepEqual(app.shown(), ["steel.item-11"]);
  assert.equal(app.cards.every((card) => card.parent.id === "subtopic-frame"), true);
  assert.equal(app.cards[0].parent.hidden, false);
  assert.equal(app.cards[0].parent.parent.hidden, false);
  assert.equal(app.$("study-card-list").hidden, true);
  assert.equal(app.document.querySelectorAll(".study-set-position").length, 0);
  app.$("reset-filters").click();
  assert.deepEqual(app.shown(), app.cards.map((card) => card.dataset.studyId));
});

test("the end action reports three outcomes, allows a review and returns to the same set", () => {
  const app = boot({ count: 12 });
  app.$("study-start").click();
  app.answer(0, "A");
  app.answer(1, "B");
  app.answer(2, "unknown");
  assert.equal(app.$("study-set-progress").value, 3);
  assert.equal(app.$("study-set-progress").max, 10);
  app.$("study-end-action").click();
  for (const [key, value] of Object.entries({ right: 1, wrong: 1, unknown: 1, answered: 2, total: 10 })) {
    assert.equal(Number(app.$("result-" + key).textContent), value);
  }
  assert.equal(app.$("result-unfinished").hidden, false);
  app.$("study-review-skipped").click();
  assert.deepEqual(app.shown(), ["steel.item-2"]);
  app.$("study-review-skipped").click();
  assert.equal(app.shown().length, 10);
  app.$("result-back").click();
  assert.equal(app.shown().length, 12);
  assert.equal(app.$("study-day-progress").value, 3);
});

test("answers after explicit finish update history without reopening the finished set", () => {
  const app = boot({ count: 3 });
  app.$("study-start").click(); app.answer(0); app.$("study-finish").click();
  app.answer(1);
  assert.equal(app.state().index, 3);
  assert.equal(app.state().done.length, 2);
  assert.match(app.$("study-session-summary").textContent, /今回の回答 2 \/ 3問/);
  assert.deepEqual(app.shown(), ["steel.item-0", "steel.item-1", "steel.item-2"]);
  app.$("study-pause").click();
  assert.equal(app.$("study-resume").hidden, true);
});

test("favorites never remove or reorder an active study set and survive content revisions", () => {
  const app = boot();
  app.cards[0].querySelector("[data-favorite-toggle]").click();
  assert.equal(app.$("favorite-count").textContent, "（1問）");
  assert.equal(app.shown().length, app.cards.length);
  app.$("study-start").click();
  const ids = app.shown();
  app.answer(0);
  const answer = app.cards[0].querySelector("[data-answer-disclosure]");
  assert.equal(answer.open, true);
  app.cards[0].querySelector("[data-favorite-toggle]").click();
  assert.deepEqual(app.shown(), ids);
  assert.equal(answer.open, true);
  assert.equal(app.$("study-session").hidden, false);
  app.cards[1].querySelector("[data-favorite-toggle]").click();
  const reload = boot({ storage: app.storage, revision: "rev2" });
  assert.equal(reload.cards[1].querySelector("[data-favorite-toggle]").getAttribute("aria-pressed"), "true");
  app.$("study-pause").click();
  assert.equal(app.shown().length, app.cards.length);
  assert.equal(app.$("favorite-count").textContent, "（1問）");
});
