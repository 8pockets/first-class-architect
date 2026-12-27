import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const script = readFileSync(
  new URL("../principle_catalog/static/catalog.js", import.meta.url),
  "utf8",
);
const historyScript = readFileSync(
  new URL("../principle_catalog/static/answer-history.js", import.meta.url), "utf8",
);
let bootSerial = 0;

class FakeElement extends EventTarget {
  constructor({ dataset = {}, id = "", value = "" } = {}) {
    super();
    this.dataset = dataset;
    this.id = id;
    this.value = value;
    this.style = {};
    this.hidden = false;
    this.open = false;
    this.textContent = "";
    this.attributes = new Map();
    this.elements = new Map();
    this.collections = new Map();
    this.classList = {
      toggle: () => {},
    };
  }

  setAttribute(name, value) {
    this.attributes.set(name, value);
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  querySelector(selector) {
    if (selector === "[data-print-position]") return this.printPosition ?? null;
    if (selector === "summary") return this.summary ?? null;
    return this.elements.get(selector) ?? null;
  }

  querySelectorAll(selector) { return this.collections.get(selector) ?? []; }

  closest(selector) {
    if (selector === ".principle-card") return this.card ?? null;
    return null;
  }

  focus() { this.focused = true; }
  select() { this.selected = true; }

  replaceChildren(...children) {
    this.children = children;
    this.textContent = children.map(child => typeof child === "string" ? child : child.textContent).join("");
  }

  scrollIntoView() {
    this.scrolledIntoView = true;
  }
}

const searchSelector = '[data-research-search="explanation"]';
const googleSearch = "https://www.google.com/search?" + new URLSearchParams({ q: "鉄骨 + A&B 50% #1" });

const bootCatalog = ({ catalogCards, withHistory = false, withNotes = false, storage, clipboard, browser } = {}) => {
  const defaultCards = [
    new FakeElement({
      dataset: {
        search: "解説だけの語",
        type: "principle",
        progress: "unstarted",
        sourceKind: "pdf prior_question_table",
        coverageTier: "1",
        learningPriority: "C",
      },
    }),
    new FakeElement({
      dataset: {
        search: "座屈の語",
        type: "principle",
        progress: "learning",
        sourceKind: "pdf teaching_material",
        coverageTier: "2",
        learningPriority: "A",
      },
    }),
    new FakeElement({
      dataset: {
        search: "溶接の語",
        type: "rule",
        progress: "mastered",
        sourceKind: "pdf law teaching_material",
        coverageTier: "3",
        learningPriority: "S",
      },
    }),
  ];
  const cards = catalogCards ?? defaultCards;
  cards.forEach((card, index) => {
    card.dataset.studyId ??= `steel.test-${index}`;
    card.elements.set("[data-favorite-toggle]", new FakeElement());
    for (const selector of ["[data-prompt-copy]", "[data-prompt-copy-status]", "[data-prompt-copy-fallback]", "[data-prompt-copy-text]"]) {
      card.elements.set(selector, new FakeElement());
    }
    card.querySelector("[data-prompt-copy-fallback]").hidden = true;
    for (const [selector, value] of [[".card-header > .card-id", `K6-R3 Q00${index + 1}`],
      [".practice-question-text", `問題文${index + 1}`], [".answer-content > h4", "解説の見出し"]]) {
      const node = new FakeElement(); node.textContent = value; card.elements.set(selector, node);
    }
    const facet = new FakeElement();
    for (const [selector, value] of [["dt", "結論"], ["dd", "フランジは曲げを主に負担する。"]]) {
      const node = new FakeElement(); node.textContent = value; facet.elements.set(selector, node);
    }
    card.collections.set(".three-point > div", [facet]);
  });
  if (withHistory) cards.forEach((card, index) => {
    Object.assign(card.dataset, { studyId: `steel.test-${index}`, questionRevision: "rev1", correctChoice: "A" });
    for (const selector of ["[data-answer-result]", "[data-answer-status-details]", "[data-answer-retry]", "[data-answer-history]", "[data-answer-history-list]"]) {
      card.elements.set(selector, new FakeElement());
    }
    const link = new FakeElement({ dataset: { researchSearch: "explanation" } });
    link.href = googleSearch;
    link.target = "_blank";
    link.textContent = "さらに調べる";
    card.elements.set(searchSelector, link);
  });
  const disclosures = cards.map(
    (_card, index) => new FakeElement({ id: `answer-${index + 1}` }),
  );
  const answerChoices = cards.flatMap((card, index) =>
    ["A", "B"].map((letter) => {
      const choice = new FakeElement({ dataset: { answerChoice: letter } });
      choice.card = card;
      const text = new FakeElement(); text.textContent = `${letter}の選択肢`;
      choice.elements.set(".choice-text", text);
      choice.setAttribute("aria-controls", disclosures[index].id);
      choice.setAttribute("aria-expanded", "false");
      return choice;
    }),
  );
  const principleLinks = [new FakeElement()];
  disclosures.forEach((disclosure, index) => {
    disclosure.open = true;
    disclosure.card = cards[index];
    disclosure.summary = new FakeElement();
    cards[index].elements.set("[data-answer-disclosure]", disclosure);
  });
  const noteSlots = withNotes ? disclosures.map((disclosure, index) => {
    const slot = new FakeElement({ dataset: { understandingNote: cards[index].dataset.studyId } });
    slot.closest = () => disclosure;
    slot.replaceWith = (editor) => { slot.editor = editor; };
    return slot;
  }) : [];
  cards.forEach((card, index) => {
    card.printNumber = `Q${String(index + 1).padStart(3, "0")}`;
  });
  const printPositions = cards.map((card, index) => {
    const position = new FakeElement();
    position.textContent = `問${index + 1}`;
    card.printPosition = position;
    return position;
  });
  const sections = catalogCards
    ? [
        {
          hidden: false,
          querySelector: () => cards.find((card) => !card.hidden) ?? null,
        },
      ]
    : [
        {
          hidden: false,
          querySelector: () => cards.slice(0, 2).find((card) => !card.hidden) ?? null,
        },
        {
          hidden: false,
          querySelector: () => cards.slice(2).find((card) => !card.hidden) ?? null,
        },
      ];
  const groups = sections.map((section) => ({
    hidden: false,
    querySelector: () => (section.hidden ? null : section),
  }));
  const root = {
    querySelectorAll: (selector) => {
      if (selector === ".principle-card") return cards;
      if (selector === "[data-catalog-section]") return sections;
      if (selector === "[data-catalog-group]") return groups;
      if (selector === "[data-answer-disclosure]") return disclosures;
      if (selector === "[data-understanding-note]") return noteSlots;
      if (selector === "[data-answer-choice]") return answerChoices;
      if (selector === "[data-principle-link]") return principleLinks;
      return [];
    },
  };
  const search = new FakeElement();
  const progress = new FakeElement({ value: "all" });
  const sourceKind = new FakeElement({ value: "all" });
  const coverage = new FakeElement({ value: "all" });
  const priority = new FakeElement({ value: "all" });
  const reviewFilter = new FakeElement({ value: "all" });
  const favoriteCount = new FakeElement();
  const favoriteStatus = new FakeElement();
  const historyStatus = new FakeElement();
  const toggleVisibleAnswers = new FakeElement();
  const reset = new FakeElement();
  const visibleCount = new FakeElement();
  const empty = new FakeElement();
  const typeButtons = [
    new FakeElement({ dataset: { filterType: "all" } }),
    new FakeElement({ dataset: { filterType: "principle" } }),
  ];
  const elements = new Map([
    ["[data-catalog-root]", root],
    ["#catalog-search", search],
    ["#progress-filter", progress],
    ["#source-kind-filter", sourceKind],
    ["#coverage-filter", coverage],
    ["#priority-filter", priority],
    ["#favorite-status", favoriteStatus],
    ["#toggle-visible-answers", toggleVisibleAnswers],
    ["#reset-filters", reset],
    ["#visible-count", visibleCount],
    ["#empty-state", empty],
  ]);
  if (withHistory) {
    elements.set("#review-filter", reviewFilter);
    elements.set("#history-status", historyStatus);
  }
  const legacyAnchor = new FakeElement({
    dataset: { canonicalFragment: "structure.steel.compression-member-slenderness" },
  });
  const canonicalCard = new FakeElement();
  const elementsById = new Map([
    ["favorite-count", favoriteCount],
    ["S-K6-18-SLENDERNESS", legacyAnchor],
    ["structure.steel.compression-member-slenderness", canonicalCard],
    ...disclosures.map((disclosure) => [disclosure.id, disclosure]),
  ]);
  if (withNotes) {
    const cloneNode = () => {
      const editor = new FakeElement();
      for (const selector of [".note-edit", ".note-text", "textarea", ".note-cancel", '[role="status"]']) {
        editor.elements.set(selector, new FakeElement());
      }
      editor.querySelector("textarea").hidden = editor.querySelector(".note-text").hidden = true;
      return editor;
    };
    elementsById.set("understanding-note-editor", { content: { firstElementChild: { cloneNode } } });
  }
  const document = Object.assign(new EventTarget(), {
    querySelector: (selector) => elements.get(selector) ?? null,
    querySelectorAll: (selector) =>
      selector === "[data-filter-type]" ? typeButtons : [],
    getElementById: (identifier) => elementsById.get(identifier) ?? null,
    createElement: () => new FakeElement(),
  });
  const window = new EventTarget();
  window.location = { hash: "" };
  window.history = {
    replacement: null,
    replaceState: (_state, _title, replacement) => {
      window.history.replacement = replacement;
    },
  };
  const values = new Map();
  window.localStorage = storage ?? {
    get length() { return values.size; },
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  const serial = ++bootSerial;
  let id = 0;
  const copiedPrompts = [];
  const context = { document, Event, window, navigator: { ...browser, clipboard: clipboard === undefined
    ? { writeText: async (value) => { copiedPrompts.push(value); } } : clipboard },
    crypto: { randomUUID: () => `boot-${serial}-id-${++id}` } };
  vm.createContext(context);
  if (withHistory) vm.runInContext(historyScript, context);
  vm.runInContext(script, context);

  return {
    answerChoices,
    cards,
    copiedPrompts,
    document,
    disclosures,
    noteSlots,
    groups,
    canonicalCard,
    coverage,
    priority,
    favoriteCount,
    favoriteStatus,
    reviewFilter,
    historyStatus,
    storedEvents: () => {
      const result = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (key.startsWith("architect-steel-history:v1:event:")) result.push(JSON.parse(window.localStorage.getItem(key)));
      }
      return result;
    },
    printPositions,
    principleLinks,
    progress,
    reset,
    search,
    sourceKind,
    toggleVisibleAnswers,
    typeButtons,
    visibleCount,
    window,
  };
};

const openAnswer = (disclosure) => {
  disclosure.open = true;
  disclosure.dispatchEvent(new Event("toggle"));
};

test("understanding notes persist per problem and retain the draft when saving fails", () => {
  const app = bootCatalog({ withHistory: true, withNotes: true });
  assert.equal(app.noteSlots[0].editor, undefined);
  openAnswer(app.disclosures[0]);
  const editor = app.noteSlots[0].editor;
  const field = editor.querySelector("textarea");
  const status = editor.querySelector('[role="status"]');
  editor.querySelector(".note-edit").dispatchEvent(new Event("click"));
  assert.ok(field.focused && !field.hidden);
  const note = "自分の言葉で説明する。\n条件も確認する。";
  field.value = note;
  field.dispatchEvent(new Event("input"));
  assert.match(status.textContent, /未保存/);
  const storage = app.window.localStorage;
  const setItem = storage.setItem;
  storage.setItem = () => { throw new Error("QuotaExceededError"); };
  assert.equal(editor.dispatchEvent(new Event("submit", { cancelable: true })), false);
  assert.equal(status.dataset.error, "true");
  assert.equal(field.value, note);
  assert.equal(field.hidden, false);
  storage.setItem = setItem;
  editor.dispatchEvent(new Event("submit"));
  assert.match(status.textContent, /保存しました/);
  assert.ok(field.hidden);
  assert.equal(editor.querySelector(".note-text").textContent, note);
  assert.equal(app.storedEvents().some(event => event.type === "answer"), false);

  const reloaded = bootCatalog({ withNotes: true, storage });
  for (const disclosure of reloaded.disclosures) openAnswer(disclosure);
  const [first, second] = reloaded.noteSlots.map(slot => slot.editor);
  assert.equal(first.querySelector(".note-text").textContent, note);
  assert.equal(second.querySelector(".note-text").hidden, true);
  first.querySelector(".note-edit").dispatchEvent(new Event("click"));
  assert.equal(first.querySelector("textarea").value, note);
  first.querySelector("textarea").value = "  ";
  first.dispatchEvent(new Event("submit"));
  assert.equal(storage.getItem("architect-steel-notes:v1:item:steel.test-0"), null);
  assert.ok(first.querySelector(".note-text").hidden);
  assert.equal(first.querySelector(".note-edit").textContent, "＋ 理解メモ");
});

test("cancel discards only the draft and displays the latest saved note from another tab", () => {
  const app = bootCatalog({ withNotes: true });
  const key = "architect-steel-notes:v1:item:steel.test-0";
  app.window.localStorage.setItem(key, "保存済み");
  openAnswer(app.disclosures[0]);
  const editor = app.noteSlots[0].editor;
  editor.querySelector(".note-edit").dispatchEvent(new Event("click"));
  const field = editor.querySelector("textarea");
  field.value = "入力中";
  field.dispatchEvent(new Event("input"));
  app.window.localStorage.setItem(key, "別のタブから更新");
  app.window.dispatchEvent(Object.assign(new Event("storage"), { key }));
  assert.equal(field.value, "入力中");
  editor.querySelector(".note-cancel").dispatchEvent(new Event("click"));
  assert.ok(field.hidden);
  assert.equal(editor.querySelector(".note-text").textContent, "別のタブから更新");
  assert.equal(app.window.localStorage.getItem(key), "別のタブから更新");
});

const pressChoice = (choice, key) => {
  const event = new Event("keydown", { cancelable: true });
  Object.defineProperty(event, "key", { value: key });
  choice.dispatchEvent(event);
  return event;
};

test("copying an explanation prompt includes only the target question and marks exposure without answering", async () => {
  const app = bootCatalog({ withHistory: true });
  const card = app.cards[0];
  const figure = new FakeElement(); figure.setAttribute("aria-label", "図1は幅広のループ、図2は中央がくびれたループ。");
  card.elements.set(".practice-question .question-figure svg", figure);
  const source = new FakeElement(); source.textContent = "告示：根拠の資料 / 第1項";
  const origin = new FakeElement(); origin.textContent = "教材 P178";
  card.elements.set(".source-provenance > span", origin);
  const link = new FakeElement(); link.setAttribute("href", "https://example.go.jp/source");
  source.elements.set("a", link); card.collections.set(".authority-sources > li", [source]);
  const button = card.querySelector("[data-prompt-copy]");
  assert.equal(button.hidden, false);
  button.dispatchEvent(new Event("click"));
  await new Promise(setImmediate);
  const prompt = app.copiedPrompts[0];
  for (const text of ["K6-R3 Q001", "問題文1", "A：Aの選択肢", "B：Bの選択肢", "正解：A",
    "結論：フランジは曲げを主に負担する。", "図1は幅広のループ", "教材 P178", "https://example.go.jp/source", "試験での見分け方"]) assert.ok(prompt.includes(text), text);
  assert.doesNotMatch(prompt, /問題文2|最終回答|連続誤答/);
  assert.equal(button.dataset.copied, "true");
  assert.equal(button.disabled, false);
  assert.match(card.querySelector("[data-prompt-copy-status]").textContent, /コピーしました/);
  assert.equal(card.querySelector("[data-prompt-copy-fallback]").hidden, true);
  assert.equal(app.disclosures[0].open, false);
  assert.equal(app.cards.every((candidate) => !candidate.hidden), true);
  assert.equal(app.storedEvents().filter((event) => event.type === "answer").length, 0);
  app.answerChoices[0].dispatchEvent(new Event("click"));
  assert.equal(app.storedEvents().filter((event) => event.type === "answer").at(-1).independent, false);
});

test("copying after an answer includes the current selection and preserves other open explanations", async () => {
  const app = bootCatalog({ withHistory: true });
  app.answerChoices[1].dispatchEvent(new Event("click"));
  openAnswer(app.disclosures[1]);
  app.cards[0].querySelector("[data-prompt-copy]").dispatchEvent(new Event("click"));
  await new Promise(setImmediate);
  assert.match(app.copiedPrompts[0], /【今回の回答】\nB（不正解・独力）/);
  assert.equal(app.storedEvents().filter((event) => event.type === "answer").length, 1);
  assert.deepEqual(app.disclosures.slice(0, 2).map((disclosure) => disclosure.open), [true, true]);
});

for (const clipboard of [null, { writeText: async () => { throw new Error("NotAllowedError"); } }]) {
  test(`manual prompt copying remains available when clipboard ${clipboard ? "rejects" : "is unavailable"}`, async () => {
    const app = bootCatalog({ withHistory: true, clipboard });
    const card = app.cards[0];
    const button = card.querySelector("[data-prompt-copy]");
    button.dispatchEvent(new Event("click"));
    await new Promise(setImmediate);
    assert.equal(button.dataset.copied, "false");
    assert.equal(button.disabled, false);
    assert.equal(card.querySelector("[data-prompt-copy-fallback]").hidden, false);
    const field = card.querySelector("[data-prompt-copy-text]");
    assert.match(field.value, /正解：A/);
    assert.equal(field.focused, true); assert.equal(field.selected, true);
    assert.match(card.querySelector("[data-prompt-copy-status]").textContent, /自動コピーできませんでした/);
    assert.equal(app.storedEvents().filter((event) => event.type === "answer").length, 0);
  });
}

test("answer status stays compact while supplementary details retain counts and timestamps", () => {
  const app = bootCatalog({ withHistory: true });
  const card = app.cards[0];
  const result = card.querySelector("[data-answer-result]");
  const details = card.querySelector("[data-answer-status-details]");
  assert.equal(result.textContent, "Lv.0 未判定");
  assert.match(details.textContent, /未回答。独力の連続誤答：0回/);
  app.answerChoices[0].dispatchEvent(new Event("click"));
  assert.equal(result.textContent, "正解 Lv.0 → Lv.2 定着し始め");
  assert.match(details.textContent, /今回：Aを選択 → 正解/);
  assert.match(details.textContent, /独力の初回回答/);
  assert.match(details.textContent, /最終回答：/);
  const reloaded = bootCatalog({ withHistory: true, storage: app.window.localStorage });
  assert.equal(reloaded.cards[0].querySelector("[data-answer-result]").textContent, "Lv.2 定着し始め");
  assert.doesNotMatch(reloaded.cards[0].querySelector("[data-answer-status-details]").textContent, /Aを選択/);
});

test("answer history grades the first button only, and native keyboard click is not duplicated", () => {
  const app = bootCatalog({ withHistory: true });
  pressChoice(app.answerChoices[1], "Enter");
  assert.equal(app.storedEvents().length, 0);
  app.answerChoices[1].dispatchEvent(new Event("click"));
  app.answerChoices[0].dispatchEvent(new Event("click"));
  app.answerChoices[1].dispatchEvent(new Event("click"));
  const answers = app.storedEvents().filter((event) => event.type === "answer");
  assert.equal(answers.length, 1);
  assert.equal(answers[0].choice, "B");
  assert.equal(answers[0].correct, false);
  assert.equal(answers[0].independent, true);
  assert.equal(app.cards[0].querySelector("[data-answer-result]").textContent, "不正解 Lv.0 → Lv.1 学習開始");
  assert.match(app.cards[0].querySelector("[data-answer-status-details]").textContent, /今回：Bを選択 → 不正解/);
  assert.equal(app.disclosures[0].open, true);
  assert.deepEqual(app.answerChoices.slice(0, 2).map((choice) => choice.dataset.answerFeedback), ["correct", "incorrect"]);
});

test("choice feedback reveals the correct icon only after answering and resets on retry or reload", () => {
  const app = bootCatalog({ withHistory: true });
  const feedback = () => app.answerChoices.slice(0, 2).map((choice) => choice.dataset.answerFeedback);
  assert.deepEqual(feedback(), ["", ""]);
  app.disclosures[0].summary.dispatchEvent(new Event("click"));
  assert.deepEqual(feedback(), ["", ""], "opening the explanation alone does not grade either choice");
  app.answerChoices[0].dispatchEvent(new Event("click"));
  assert.deepEqual(feedback(), ["correct", ""]);
  app.cards[0].querySelector("[data-answer-retry]").dispatchEvent(new Event("click"));
  assert.deepEqual(feedback(), ["", ""]);
  app.answerChoices[1].dispatchEvent(new Event("click"));
  assert.deepEqual(feedback(), ["correct", "incorrect"]);
  const reloaded = bootCatalog({ withHistory: true, storage: app.window.localStorage });
  assert.deepEqual(reloaded.answerChoices.slice(0, 2).map((choice) => choice.dataset.answerFeedback), ["", ""]);
});

test("choice feedback also grades a B answer and preserves colors when explanations close", () => {
  const app = bootCatalog({ withHistory: true });
  app.cards[0].dataset.correctChoice = "B";
  app.answerChoices[0].dispatchEvent(new Event("click"));
  assert.deepEqual(app.answerChoices.slice(0, 2).map((choice) => choice.dataset.answerFeedback), ["incorrect", "correct"]);
  app.toggleVisibleAnswers.dispatchEvent(new Event("click"));
  app.toggleVisibleAnswers.dispatchEvent(new Event("click"));
  assert.deepEqual(app.answerChoices.slice(0, 2).map((choice) => choice.dataset.answerFeedback), ["incorrect", "correct"]);
  app.cards[0].querySelector("[data-answer-retry]").dispatchEvent(new Event("click"));
  app.answerChoices[1].dispatchEvent(new Event("click"));
  assert.deepEqual(app.answerChoices.slice(0, 2).map((choice) => choice.dataset.answerFeedback), ["", "correct"]);
});

function catalogWithAnswerPositions(tops) {
  const app = bootCatalog({ withHistory: true });
  Object.assign(app.window, { innerHeight: 640, innerWidth: 390 });
  app.disclosures.forEach((disclosure, index) => {
    disclosure.collections.set(".answer-key, .answer-content > h4, .three-point", [{
      getBoundingClientRect: () => ({ top: tops[index], bottom: tops[index] + 400, left: 8, right: 382 }),
    }]);
  });
  return app;
}

test("individual views and bulk-open bodies in the viewport make later answers assisted", () => {
  const tops = [0, 639, 640];
  const app = catalogWithAnswerPositions(tops);
  app.disclosures[0].summary.dispatchEvent(new Event("click"));
  openAnswer(app.disclosures[0]);
  app.toggleVisibleAnswers.dispatchEvent(new Event("click"));
  for (const disclosure of app.disclosures) disclosure.dispatchEvent(new Event("toggle"));
  app.window.dispatchEvent(new Event("focus"));
  assert.deepEqual(app.storedEvents().map(event => [event.type, event.itemId]),
    [["view", "steel.test-0"], ["view", "steel.test-1"]]);
  tops[1] = -500;
  app.answerChoices[0].dispatchEvent(new Event("click"));
  app.answerChoices[2].dispatchEvent(new Event("click"));
  app.answerChoices[4].dispatchEvent(new Event("click"));
  const answers = app.storedEvents().filter((event) => event.type === "answer");
  assert.deepEqual(answers.map(event => event.independent), [false, false, true]);
});

test("bulk views wait for a visible tab, stop on close and check the screen before grading", () => {
  const tops = [300, 700, 900];
  const app = catalogWithAnswerPositions(tops);
  app.document.hidden = true;
  app.toggleVisibleAnswers.dispatchEvent(new Event("click"));
  app.window.dispatchEvent(new Event("scroll"));
  assert.equal(app.storedEvents().length, 0);
  app.document.hidden = false;
  app.document.dispatchEvent(new Event("visibilitychange"));
  assert.deepEqual(app.storedEvents().map(event => event.itemId), ["steel.test-0"]);
  tops[1] = 200;
  app.answerChoices[2].dispatchEvent(new Event("click"));
  assert.equal(app.storedEvents().find(event => event.type === "answer").independent, false);
  app.toggleVisibleAnswers.dispatchEvent(new Event("click"));
  tops[2] = 100;
  app.window.dispatchEvent(new Event("scroll"));
  assert.ok(!app.storedEvents().some(event => event.itemId === "steel.test-2"));
  openAnswer(app.disclosures[2]);
  assert.equal(app.storedEvents().at(-1).itemId, "steel.test-2");
});

test("explicit retry records a new assisted attempt without erasing the first answer", () => {
  const app = bootCatalog({ withHistory: true });
  app.answerChoices[1].dispatchEvent(new Event("click"));
  assert.equal(app.cards[0].querySelector("[data-answer-retry]").hidden, false);
  app.cards[0].querySelector("[data-answer-retry]").dispatchEvent(new Event("click"));
  assert.equal(app.cards[0].querySelector("[data-answer-retry]").hidden, true);
  assert.equal(app.disclosures[0].open, false);
  app.answerChoices[0].dispatchEvent(new Event("click"));
  const answers = app.storedEvents().filter((event) => event.type === "answer");
  assert.equal(answers.length, 2);
  assert.deepEqual(answers.map((event) => event.choice), ["B", "A"]);
  assert.equal(answers[1].independent, false);
  assert.equal(app.cards[0].querySelector("[data-answer-result]").textContent, "正解 · 同日の練習 Lv.1 学習開始");
  assert.match(app.cards[0].querySelector("[data-answer-status-details]").textContent, /要復習を外すまで独力正解：0\/2回/);
});

test("review filters combine with coverage and never hide cards while answering", () => {
  const app = bootCatalog({ withHistory: true });
  app.reviewFilter.value = "unanswered";
  app.reviewFilter.dispatchEvent(new Event("change"));
  app.answerChoices[1].dispatchEvent(new Event("click"));
  assert.equal(app.cards[0].hidden, false, "an answer does not cause a card to jump out of view");
  app.reviewFilter.dispatchEvent(new Event("change"));
  assert.equal(app.cards[0].hidden, true);
  app.reviewFilter.value = "review";
  app.reviewFilter.dispatchEvent(new Event("change"));
  assert.deepEqual(app.cards.map((card) => card.hidden), [false, true, true]);
  app.coverage.value = "standard-only";
  app.coverage.dispatchEvent(new Event("change"));
  assert.deepEqual(app.cards.map((card) => card.hidden), [true, true, true]);
  app.reset.dispatchEvent(new Event("click"));
  assert.equal(app.reviewFilter.value, "all");
  assert.deepEqual(app.cards.map((card) => card.hidden), [false, false, false]);
});

test("reload retains history but does not leak the previous selected letter before opening history", () => {
  const first = bootCatalog({ withHistory: true });
  first.answerChoices[1].dispatchEvent(new Event("click"));
  const app = bootCatalog({ withHistory: true, storage: first.window.localStorage });
  const result = app.cards[0].querySelector("[data-answer-result]").textContent;
  assert.equal(result, "Lv.1 学習開始");
  assert.match(app.cards[0].querySelector("[data-answer-status-details]").textContent, /要復習/);
  assert.doesNotMatch(result, /Bを選択/);
  assert.match(app.cards[0].querySelector("[data-answer-history-list]").children[0].textContent, /B → 不正解/);
  app.answerChoices[0].dispatchEvent(new Event("click"));
  assert.equal(app.storedEvents().filter((event) => event.type === "answer").at(-1).independent, false);
});

test("opening an empty history panel does not pretend that an answer was revealed", () => {
  const app = bootCatalog({ withHistory: true });
  const panel = app.cards[0].querySelector("[data-answer-history]");
  panel.open = true;
  panel.dispatchEvent(new Event("toggle"));
  app.window.dispatchEvent(new Event("focus"));
  assert.equal(app.storedEvents().length, 0);
  app.answerChoices[0].dispatchEvent(new Event("click"));
  const answers = app.storedEvents().filter((event) => event.type === "answer");
  assert.equal(answers.length, 1);
  assert.equal(answers[0].independent, true);
});

test("storage failure is explicit and never prevents independent answer disclosures", () => {
  const app = bootCatalog({ withHistory: true });
  app.window.localStorage.setItem = () => { throw new Error("QuotaExceededError"); };
  app.answerChoices[0].dispatchEvent(new Event("click"));
  assert.match(app.historyStatus.textContent, /保存できません/);
  assert.equal(app.historyStatus.dataset.error, "true");
  assert.match(app.cards[0].querySelector("[data-answer-result]").textContent, /保存されていません/);
  assert.deepEqual(app.answerChoices.slice(0, 2).map((choice) => choice.dataset.answerFeedback), ["correct", ""]);
  assert.equal(app.disclosures[0].open, true);
  app.answerChoices[0].dispatchEvent(new Event("click"));
  assert.equal(app.storedEvents().length, 0);
});

test("viewing during a storage failure remains assisted after the answer is closed and storage recovers", () => {
  const app = bootCatalog({ withHistory: true });
  const save = app.window.localStorage.setItem;
  app.window.localStorage.setItem = () => { throw new Error("QuotaExceededError"); };
  openAnswer(app.disclosures[0]);
  app.disclosures[0].open = false;
  app.disclosures[0].dispatchEvent(new Event("toggle"));
  assert.equal(app.storedEvents().length, 0);
  app.window.localStorage.setItem = save;
  app.answerChoices[0].dispatchEvent(new Event("click"));
  const answers = app.storedEvents().filter((event) => event.type === "answer");
  assert.equal(answers.length, 1);
  assert.equal(answers[0].independent, false);
});

test("question-only printing does not mark answers exposed", () => {
  const app = bootCatalog({ withHistory: true });
  app.window.dispatchEvent(new Event("beforeprint"));
  assert.equal(app.storedEvents().length, 0);
  app.answerChoices[0].dispatchEvent(new Event("click"));
  assert.equal(app.storedEvents()[0].independent, true);
});

test("following the external explanation search marks the next answer assisted", () => {
  const app = bootCatalog({ withHistory: true });
  app.cards[0].querySelector(searchSelector).dispatchEvent(new Event("click"));
  app.cards[1].querySelector(searchSelector).dispatchEvent(new Event("auxclick"));
  app.answerChoices[0].dispatchEvent(new Event("click"));
  app.answerChoices[2].dispatchEvent(new Event("click"));
  const answers = app.storedEvents().filter((event) => event.type === "answer");
  assert.equal(answers.length, 2);
  assert.equal(answers.every((event) => !event.independent), true);
});

function iosSearch(browser = { userAgent: "iPhone" }) {
  const app = bootCatalog({ withHistory: true, browser });
  const link = app.cards[0].querySelector(searchSelector);
  const pending = new Set();
  const navigations = [];
  app.window.setTimeout = (callback, delay) => {
    assert.equal(delay, 2000);
    pending.add(callback);
    return callback;
  };
  app.window.clearTimeout = (callback) => pending.delete(callback);
  link.cloneNode = () => ({
    target: link.target,
    click() { navigations.push([this.href, this.target]); },
  });
  const expire = () => {
    for (const callback of pending) callback();
    pending.clear();
  };
  return { app, link, navigations, expire };
}

test("iPhone and desktop-mode iPad fall back to the same Google search once if Brave doesn't open", () => {
  for (const browser of [{ userAgent: "iPhone CriOS/128" }, { platform: "MacIntel", maxTouchPoints: 5 }]) {
    const { app, link, navigations, expire } = iosSearch(browser);
    assert.equal(link.textContent, "さらに調べる");
    assert.equal(link.href, `brave://open-url?url=${encodeURIComponent(googleSearch)}`);
    assert.equal(link.target, "_self");
    assert.match(link.getAttribute("aria-label"), /Brave/);
    assert.equal(app.storedEvents().length, 0);
    link.dispatchEvent(new Event("click"));
    link.dispatchEvent(new Event("click"));
    assert.deepEqual(navigations, []);
    expire();
    assert.deepEqual(navigations, [[googleSearch, "_self"]]);
    assert.equal(app.storedEvents().length, 1);
    app.answerChoices[0].dispatchEvent(new Event("click"));
    assert.equal(app.storedEvents().find(e => e.type === "answer").independent, false);
  }
});

test("leaving the page for Brave and returning cancels iOS fallback even if a timer resumes", () => {
  const { app, link, navigations, expire } = iosSearch();
  link.dispatchEvent(new Event("click"));
  app.document.hidden = true;
  app.document.dispatchEvent(new Event("visibilitychange"));
  app.document.hidden = false;
  expire();
  link.dispatchEvent(new Event("click"));
  app.window.dispatchEvent(new Event("pagehide"));
  expire();
  link.dispatchEvent(Object.assign(new Event("click"), { metaKey: true }));
  link.dispatchEvent(new Event("auxclick"));
  expire();
  assert.deepEqual(navigations, []);
});

test("Android directs the same search to Brave with the original URL as Chrome's fallback", () => {
  const app = bootCatalog({ withHistory: true, browser: { userAgent: "Android Chrome/128" } });
  const link = app.cards[0].querySelector(searchSelector);
  const [url, intent] = link.href.split("#Intent;");
  assert.equal(url.replace(/^intent:/, "https:"), googleSearch);
  assert.equal(intent, `scheme=https;package=com.brave.browser;S.browser_fallback_url=${encodeURIComponent(googleSearch)};end`);
  assert.equal(link.textContent, "さらに調べる");
});

test("desktop and Brave itself keep normal Google links", () => {
  for (const browser of [{ platform: "MacIntel", maxTouchPoints: 0 }, { userAgent: "iPhone Brave/1" },
    { userAgent: "Android", brave: {} }]) {
    const app = bootCatalog({ withHistory: true, browser });
    const link = app.cards[0].querySelector(searchSelector);
    assert.equal(link.href, googleSearch);
    assert.equal(link.target, "_blank");
    assert.equal(link.textContent, "さらに調べる");
  }
});

test("answers start closed and opening a lower answer keeps the answer above open", () => {
  const { disclosures } = bootCatalog();

  assert.deepEqual(disclosures.map(({ open }) => open), [false, false, false]);
  openAnswer(disclosures[0]);
  openAnswer(disclosures[1]);

  assert.deepEqual(disclosures.map(({ open }) => open), [true, true, false]);
});

test("opening a lower answer does not move the viewport when an answer above is open", () => {
  const { answerChoices, disclosures, window } = bootCatalog();
  let answerAboveOpen = disclosures[0].open;
  Object.defineProperty(disclosures[0], "open", {
    configurable: true,
    get: () => answerAboveOpen,
    set: (open) => {
      if (answerAboveOpen && !open) window.scrollY -= 325;
      answerAboveOpen = open;
    },
  });
  window.scrollY = 2940;

  answerChoices[0].dispatchEvent(new Event("click"));
  const scrollYBefore = window.scrollY;
  answerChoices[2].dispatchEvent(new Event("click"));

  assert.equal(window.scrollY, scrollYBefore);
  assert.deepEqual(disclosures.map(({ open }) => open), [true, true, false]);
});

test("choosing A or B opens its answer without collapsing another answer", () => {
  const { answerChoices, disclosures } = bootCatalog();

  answerChoices[0].dispatchEvent(new Event("click"));
  assert.deepEqual(disclosures.map(({ open }) => open), [true, false, false]);
  assert.deepEqual(
    answerChoices.slice(0, 2).map((choice) => choice.getAttribute("aria-expanded")),
    ["true", "true"],
  );

  answerChoices[2].dispatchEvent(new Event("click"));
  assert.deepEqual(disclosures.map(({ open }) => open), [true, true, false]);
  assert.deepEqual(
    answerChoices.slice(0, 4).map((choice) => choice.getAttribute("aria-expanded")),
    ["true", "true", "true", "true"],
  );

  answerChoices[2].dispatchEvent(new Event("click"));
  assert.deepEqual(disclosures.map(({ open }) => open), [true, true, false]);
});

test("native Enter and Space rely only on the browser synthesized click", () => {
  const { answerChoices, disclosures } = bootCatalog();

  const enterEvent = pressChoice(answerChoices[0], "Enter");
  assert.equal(enterEvent.defaultPrevented, false);
  assert.deepEqual(disclosures.map(({ open }) => open), [false, false, false]);
  answerChoices[0].dispatchEvent(new Event("click"));
  assert.deepEqual(disclosures.map(({ open }) => open), [true, false, false]);

  const spaceEvent = pressChoice(answerChoices[2], " ");
  assert.equal(spaceEvent.defaultPrevented, false);
  assert.deepEqual(disclosures.map(({ open }) => open), [true, false, false]);
  answerChoices[2].dispatchEvent(new Event("click"));
  assert.deepEqual(disclosures.map(({ open }) => open), [true, true, false]);
});

test("clicking a closed answer summary does not collapse the current answer", () => {
  const { disclosures } = bootCatalog();
  openAnswer(disclosures[0]);

  disclosures[1].summary.dispatchEvent(new Event("click"));

  assert.deepEqual(disclosures.map(({ open }) => open), [true, false, false]);

  disclosures[1].open = true;
  disclosures[1].dispatchEvent(new Event("toggle"));
  assert.deepEqual(disclosures.map(({ open }) => open), [true, true, false]);
});

test("the bulk answer button opens and closes only answers on visible cards", () => {
  const { cards, disclosures, toggleVisibleAnswers } = bootCatalog();
  cards[2].hidden = true;

  toggleVisibleAnswers.dispatchEvent(new Event("click"));
  for (const disclosure of disclosures.filter(({ open }) => open)) {
    disclosure.dispatchEvent(new Event("toggle"));
  }

  assert.deepEqual(disclosures.map(({ open }) => open), [true, true, false]);
  assert.equal(toggleVisibleAnswers.textContent, "答えを閉じる");
  assert.equal(toggleVisibleAnswers.getAttribute("aria-label"), "表示中の答えをすべて閉じる");
  assert.equal(toggleVisibleAnswers.attributes.get("aria-pressed"), "true");

  toggleVisibleAnswers.dispatchEvent(new Event("click"));

  assert.deepEqual(disclosures.map(({ open }) => open), [false, false, false]);
  assert.equal(toggleVisibleAnswers.textContent, "答えを開く");
  assert.equal(toggleVisibleAnswers.getAttribute("aria-label"), "表示中の答えをすべて開く");
  assert.equal(toggleVisibleAnswers.attributes.get("aria-pressed"), "false");
});

test("choosing A or B preserves an explicitly opened bulk answer view", () => {
  const { answerChoices, disclosures, toggleVisibleAnswers } = bootCatalog();
  toggleVisibleAnswers.dispatchEvent(new Event("click"));
  assert.deepEqual(disclosures.map(({ open }) => open), [true, true, true]);

  answerChoices[2].dispatchEvent(new Event("click"));

  assert.deepEqual(disclosures.map(({ open }) => open), [true, true, true]);
  assert.equal(toggleVisibleAnswers.textContent, "答えを閉じる");
  assert.equal(toggleVisibleAnswers.getAttribute("aria-label"), "表示中の答えをすべて閉じる");
  assert.equal(toggleVisibleAnswers.attributes.get("aria-pressed"), "true");
});

test("using an individual answer after bulk open leaves unrelated answers in place", () => {
  const { disclosures, toggleVisibleAnswers } = bootCatalog();
  toggleVisibleAnswers.dispatchEvent(new Event("click"));
  for (const disclosure of disclosures) {
    disclosure.dispatchEvent(new Event("toggle"));
  }
  assert.deepEqual(disclosures.map(({ open }) => open), [true, true, true]);

  disclosures[1].summary.dispatchEvent(new Event("click"));
  disclosures[1].open = false;
  disclosures[1].dispatchEvent(new Event("toggle"));

  assert.deepEqual(disclosures.map(({ open }) => open), [true, false, true]);
  assert.equal(toggleVisibleAnswers.textContent, "答えを開く");
  assert.equal(toggleVisibleAnswers.getAttribute("aria-label"), "表示中の答えをすべて開く");
  assert.equal(toggleVisibleAnswers.attributes.get("aria-pressed"), "false");

  openAnswer(disclosures[2]);
  openAnswer(disclosures[0]);
  assert.deepEqual(disclosures.map(({ open }) => open), [true, false, true]);
});

test("the bulk button reflects whether every visible answer is currently open", () => {
  const { cards, disclosures, toggleVisibleAnswers } = bootCatalog();
  cards[1].hidden = true;
  cards[2].hidden = true;

  openAnswer(disclosures[0]);
  assert.equal(toggleVisibleAnswers.textContent, "答えを閉じる");
  assert.equal(toggleVisibleAnswers.getAttribute("aria-label"), "表示中の答えをすべて閉じる");
  assert.equal(toggleVisibleAnswers.attributes.get("aria-pressed"), "true");

  disclosures[0].open = false;
  disclosures[0].dispatchEvent(new Event("toggle"));
  assert.equal(toggleVisibleAnswers.textContent, "答えを開く");
  assert.equal(toggleVisibleAnswers.getAttribute("aria-label"), "表示中の答えをすべて開く");
  assert.equal(toggleVisibleAnswers.attributes.get("aria-pressed"), "false");
});

test("changing any search or filter control closes answers and resets the bulk button", () => {
  const {
    coverage,
    disclosures,
    progress,
    reset,
    search,
    sourceKind,
    toggleVisibleAnswers,
    typeButtons,
  } = bootCatalog();
  const controls = [
    [search, "input"],
    [progress, "change"],
    [sourceKind, "change"],
    [coverage, "change"],
    [typeButtons[1], "click"],
    [reset, "click"],
  ];

  for (const [control, eventName] of controls) {
    openAnswer(disclosures[0]);
    control.dispatchEvent(new Event(eventName));
    assert.equal(disclosures[0].open, false, `${eventName} must close answers`);
    assert.equal(toggleVisibleAnswers.textContent, "答えを開く");
    assert.equal(toggleVisibleAnswers.getAttribute("aria-label"), "表示中の答えをすべて開く");
    assert.equal(toggleVisibleAnswers.attributes.get("aria-pressed"), "false");
  }
});

test("page restoration, hash navigation, and fixed links close every answer", () => {
  const { disclosures, principleLinks, toggleVisibleAnswers, window } = bootCatalog();
  const navigations = [
    [window, "pageshow"],
    [window, "hashchange"],
    [principleLinks[0], "click"],
  ];

  for (const [target, eventName] of navigations) {
    openAnswer(disclosures[1]);
    target.dispatchEvent(new Event(eventName));
    assert.deepEqual(
      disclosures.map(({ open }) => open),
      [false, false, false],
      `${eventName} must close every answer`,
    );
    assert.equal(toggleVisibleAnswers.attributes.get("aria-pressed"), "false");
  }
});

test("search includes closed answer text without opening it", () => {
  const { cards, disclosures, search } = bootCatalog();
  search.value = "解説だけの語";

  search.dispatchEvent(new Event("input"));

  assert.equal(cards[0].hidden, false);
  assert.equal(disclosures[0].open, false);
});

test("filtering hides nonmatches without renumbering or reordering cards", () => {
  const { cards, search } = bootCatalog();
  const originalCards = [...cards];
  const originalNumbers = cards.map(({ printNumber }) => printNumber);
  search.value = "溶接";

  search.dispatchEvent(new Event("input"));

  assert.deepEqual(cards.map(({ hidden }) => hidden), [true, true, false]);
  assert.deepEqual(cards, originalCards);
  assert.deepEqual(
    cards.map(({ printNumber }) => printNumber),
    originalNumbers,
  );
});

test("source-kind filtering finds cards by PDF page kind or authority kind", () => {
  const { cards, groups, sourceKind } = bootCatalog();
  sourceKind.value = "law";

  sourceKind.dispatchEvent(new Event("change"));

  assert.deepEqual(cards.map(({ hidden }) => hidden), [true, true, false]);
  assert.deepEqual(groups.map(({ hidden }) => hidden), [true, false]);
});

test("learning priority combines with coverage and resets without reordering cards", () => {
  const { cards, coverage, priority, visibleCount, reset } = bootCatalog();
  priority.value = "SA";
  priority.dispatchEvent(new Event("change"));
  assert.deepEqual(cards.map((card) => card.hidden), [true, false, false]);
  coverage.value = "advanced-only";
  coverage.dispatchEvent(new Event("change"));
  assert.deepEqual(cards.map((card) => card.hidden), [true, true, false]);
  priority.value = "A";
  priority.dispatchEvent(new Event("change"));
  assert.equal(visibleCount.textContent, "0");
  reset.dispatchEvent(new Event("click"));
  assert.equal(priority.value, "all");
  assert.deepEqual(cards.map((card) => card.hidden), [false, false, false]);
});

test("coverage filtering can isolate each tier or combine core with standard", () => {
  const { cards, coverage, visibleCount } = bootCatalog();

  coverage.value = "core-only";
  coverage.dispatchEvent(new Event("change"));
  assert.deepEqual(cards.map(({ hidden }) => hidden), [false, true, true]);
  assert.equal(visibleCount.textContent, "1");

  coverage.value = "standard-only";
  coverage.dispatchEvent(new Event("change"));
  assert.deepEqual(cards.map(({ hidden }) => hidden), [true, false, true]);
  assert.equal(visibleCount.textContent, "1");

  coverage.value = "advanced-only";
  coverage.dispatchEvent(new Event("change"));
  assert.deepEqual(cards.map(({ hidden }) => hidden), [true, true, false]);
  assert.equal(visibleCount.textContent, "1");

  coverage.value = "core+standard";
  coverage.dispatchEvent(new Event("change"));
  assert.deepEqual(cards.map(({ hidden }) => hidden), [false, false, true]);
  assert.equal(visibleCount.textContent, "2");

  coverage.value = "all";
  coverage.dispatchEvent(new Event("change"));
  assert.deepEqual(cards.map(({ hidden }) => hidden), [false, false, false]);
  assert.equal(visibleCount.textContent, "3");
});

test("coverage filtering exposes the audited 32, 42, 42, 74, and 116 card sets", () => {
  const catalogCards = [
    ...Array.from({ length: 32 }, () =>
      new FakeElement({
        dataset: {
          search: "骨格",
          type: "principle",
          progress: "unstarted",
          sourceKind: "pdf",
          coverageTier: "1",
        },
      }),
    ),
    ...Array.from({ length: 42 }, () =>
      new FakeElement({
        dataset: {
          search: "標準",
          type: "rule",
          progress: "unstarted",
          sourceKind: "pdf",
          coverageTier: "2",
        },
      }),
    ),
    ...Array.from({ length: 42 }, () =>
      new FakeElement({
        dataset: {
          search: "発展",
          type: "identification",
          progress: "unstarted",
          sourceKind: "pdf",
          coverageTier: "3",
        },
      }),
    ),
  ];
  const { coverage, visibleCount } = bootCatalog({ catalogCards });

  coverage.value = "core-only";
  coverage.dispatchEvent(new Event("change"));
  assert.equal(visibleCount.textContent, "32");

  coverage.value = "standard-only";
  coverage.dispatchEvent(new Event("change"));
  assert.equal(visibleCount.textContent, "42");

  coverage.value = "advanced-only";
  coverage.dispatchEvent(new Event("change"));
  assert.equal(visibleCount.textContent, "42");

  coverage.value = "core+standard";
  coverage.dispatchEvent(new Event("change"));
  assert.equal(visibleCount.textContent, "74");

  coverage.value = "all";
  coverage.dispatchEvent(new Event("change"));
  assert.equal(visibleCount.textContent, "116");
});

test("coverage combines with other filters and reset restores the full printable order", () => {
  const {
    cards,
    coverage,
    printPositions,
    progress,
    reset,
    search,
    sourceKind,
    typeButtons,
    visibleCount,
  } = bootCatalog();
  coverage.value = "standard-only";
  coverage.dispatchEvent(new Event("change"));
  progress.value = "learning";
  progress.dispatchEvent(new Event("change"));
  sourceKind.value = "teaching_material";
  sourceKind.dispatchEvent(new Event("change"));
  typeButtons[1].dispatchEvent(new Event("click"));
  search.value = "座屈";
  search.dispatchEvent(new Event("input"));

  assert.deepEqual(cards.map(({ hidden }) => hidden), [true, false, true]);
  assert.equal(visibleCount.textContent, "1");
  assert.deepEqual(
    printPositions.map(({ textContent }) => textContent),
    ["", "問1", ""],
  );

  reset.dispatchEvent(new Event("click"));
  assert.equal(coverage.value, "all");
  assert.equal(progress.value, "all");
  assert.equal(sourceKind.value, "all");
  assert.deepEqual(cards.map(({ hidden }) => hidden), [false, false, false]);
  assert.equal(visibleCount.textContent, "3");
  assert.deepEqual(
    printPositions.map(({ textContent }) => textContent),
    ["問1", "問2", "問3"],
  );
});

test("filtering gives the printable subset a fresh one-based question position", () => {
  const { printPositions, search } = bootCatalog();
  search.value = "溶接";

  search.dispatchEvent(new Event("input"));

  assert.deepEqual(
    printPositions.map(({ textContent }) => textContent),
    ["", "", "問1"],
  );
});

test("a legacy item fragment is canonicalized after its native anchor resolves", () => {
  const { canonicalCard, window } = bootCatalog();
  window.location.hash = "#S-K6-18-SLENDERNESS";

  window.dispatchEvent(new Event("hashchange"));

  assert.equal(
    window.history.replacement,
    "#structure.steel.compression-member-slenderness",
  );
  assert.equal(canonicalCard.scrolledIntoView, true);
});

const favoriteButton = (app, index) => app.cards[index].querySelector("[data-favorite-toggle]");

test("favorites persist by stable item ID without recording or revealing an answer", () => {
  const app = bootCatalog({ withHistory: true });
  favoriteButton(app, 0).dispatchEvent(new Event("click"));
  assert.equal(favoriteButton(app, 0).getAttribute("aria-pressed"), "true");
  assert.equal(app.storedEvents().length, 0);
  assert.equal(app.disclosures[0].open, false);
  assert.equal(app.cards[0].hidden, false);
  app.answerChoices[0].dispatchEvent(new Event("click"));
  assert.equal(app.storedEvents().find(event => event.type === "answer").independent, true);
  const reloaded = bootCatalog({ withHistory: true, storage: app.window.localStorage });
  assert.equal(favoriteButton(reloaded, 0).getAttribute("aria-pressed"), "true");
  favoriteButton(reloaded, 0).dispatchEvent(new Event("click"));
  assert.equal(favoriteButton(reloaded, 0).getAttribute("aria-pressed"), "false");
  assert.equal(favoriteButton(bootCatalog({ storage: app.window.localStorage }), 0).getAttribute("aria-pressed"), "false");
});

test("the chapter count is independent of search, coverage, review and reset", () => {
  const app = bootCatalog({ withHistory: true });
  for (const index of [0, 1]) favoriteButton(app, index).dispatchEvent(new Event("click"));
  assert.equal(app.favoriteCount.textContent, "（2問）");
  app.coverage.value = "standard-only";
  app.coverage.dispatchEvent(new Event("change"));
  assert.deepEqual(app.cards.map(card => card.hidden), [true, false, true]);
  app.search.value = "存在しない語";
  app.search.dispatchEvent(new Event("input"));
  assert.equal(app.visibleCount.textContent, "0");
  assert.equal(app.favoriteCount.textContent, "（2問）");
  app.search.value = "";
  app.coverage.value = "all";
  app.answerChoices[0].dispatchEvent(new Event("click"));
  app.reviewFilter.value = "unanswered";
  app.reviewFilter.dispatchEvent(new Event("change"));
  assert.deepEqual(app.cards.map(card => card.hidden), [true, false, false]);
  app.reset.dispatchEvent(new Event("click"));
  assert.equal(favoriteButton(app, 0).getAttribute("aria-pressed"), "true");
  assert.equal(app.cards.every(card => !card.hidden), true);
  openAnswer(app.disclosures[1]);
  favoriteButton(app, 0).dispatchEvent(new Event("click"));
  assert.equal(app.cards[0].hidden, false);
  assert.equal(app.disclosures[1].open, true);
  assert.equal(app.favoriteCount.textContent, "（1問）");
});

test("favorite write and read failures are explicit without pretending a save or breaking answers", () => {
  const app = bootCatalog();
  app.window.localStorage.setItem = () => { throw new Error("QuotaExceededError"); };
  favoriteButton(app, 0).dispatchEvent(new Event("click"));
  assert.equal(favoriteButton(app, 0).getAttribute("aria-pressed"), "false");
  assert.match(app.favoriteStatus.textContent, /保存できません/);
  assert.equal(app.favoriteStatus.dataset.error, "true");
  app.answerChoices[0].dispatchEvent(new Event("click"));
  assert.equal(app.disclosures[0].open, true);
  app.window.localStorage.getItem = () => { throw new Error("SecurityError"); };
  favoriteButton(app, 0).dispatchEvent(new Event("click"));
  assert.match(app.favoriteStatus.textContent, /読み込めません/);
  assert.equal(favoriteButton(app, 0).getAttribute("aria-pressed"), "false");
});

test("favorite changes in another tab merge per item and refresh without closing answers", () => {
  const first = bootCatalog();
  const second = bootCatalog({ storage: first.window.localStorage });
  favoriteButton(first, 0).dispatchEvent(new Event("click"));
  favoriteButton(second, 1).dispatchEvent(new Event("click"));
  openAnswer(first.disclosures[0]);
  const event = new Event("storage");
  Object.defineProperty(event, "key", { value: "architect-steel-favorites:v1:item:steel.test-1" });
  first.window.dispatchEvent(event);
  assert.equal(favoriteButton(first, 0).getAttribute("aria-pressed"), "true");
  assert.equal(favoriteButton(first, 1).getAttribute("aria-pressed"), "true");
  assert.equal(first.disclosures[0].open, true);
  favoriteButton(second, 0).dispatchEvent(new Event("click"));
  first.window.dispatchEvent(new Event("focus"));
  assert.equal(favoriteButton(first, 0).getAttribute("aria-pressed"), "false");
});
