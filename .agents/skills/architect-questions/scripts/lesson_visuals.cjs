// Run only the local build's lesson controls in an offline page. The personal
// copy of the skill also uses the repository's installed Playwright.
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { resolve } = require("node:path");
const { chromium } = createRequire(resolve("package.json"))("playwright");

function capture(expected) {
  function experiment(root) {
    if (root.hidden || !root.querySelector(".demo-result")) throw Error(root.dataset.demo + " の表示に失敗");
    const groups = new Map();
    for (const node of root.querySelectorAll("[data-param]")) {
      const key = node.dataset.param;
      if (!groups.has(key)) groups.set(key, []);
      const actions = groups.get(key);
      if (node.matches("button")) {
        actions.push(() => node.click());
      } else {
        const values = node.matches("select")
          ? Array.from(node.options, (option) => option.value)
          : Array.from({ length: 1 + Math.round((node.max - node.min) / node.step) },
                       (_, i) => (+node.min + i * node.step).toFixed(8));
        for (const value of values) actions.push(() => {
          node.value = value;
          node.dispatchEvent(new Event(node.matches("select") ? "change" : "input", { bubbles: true }));
        });
      }
    }
    if (!groups.size) throw Error(root.dataset.demo + " の入力がありません");
    // Ignore mount order. Live input values and highlights are not all in outerHTML.
    const snapshot = () => [
      root.outerHTML.replaceAll(/lesson-\d+-/g, "lesson-"),
      Array.from(root.querySelectorAll("input, select"), (node) => node.value),
      Array.from(root.closest(".rule-lesson").querySelectorAll(".lesson-table .mark"),
                 (cell) => [cell.parentElement.rowIndex, cell.cellIndex]),
    ];
    const first = snapshot();
    const results = [first];
    let combinations = [[]];
    for (const actions of groups.values()) {
      combinations = combinations.flatMap((steps) => actions.map((action) => [...steps, action]));
    }
    for (const steps of combinations) {
      for (const step of steps) step();
      results.push(snapshot());
      root.querySelector("[data-demo-reset]").click();
      if (JSON.stringify(snapshot()) !== JSON.stringify(first)) throw Error(root.dataset.demo + " のリセットに失敗");
    }
    return JSON.stringify(results);
  }

  const entries = [];
  for (const card of document.querySelectorAll("article.principle-card")) {
    const id = card.dataset.studyId;
    const diagram = card.querySelector(".lesson-figure svg")?.outerHTML ?? null;
    const demo = card.querySelector(".rule-demo");
    if (expected) {
      const [svg, kind] = expected[id] ?? [];
      const template = document.createElement("template");
      template.innerHTML = svg ?? "";
      if ((template.innerHTML || null) !== diagram || (demo?.dataset.demo ?? null) !== kind) {
        throw Error(id + " の改訂後の図解・操作例が台帳と一致しません");
      }
    }
    entries.push([id, { diagram, demo: demo ? experiment(demo) : null }]);
  }
  return entries;
}

async function readBuild(browser, folder, chapter, expected) {
  const page = await browser.newPage({ offline: true });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.evaluate((html) => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    for (const card of doc.querySelectorAll("article.principle-card")) {
      card.querySelector("[data-answer-disclosure]").open = true;
      document.body.append(card);
    }
  }, readFileSync(resolve(folder, "chapters", chapter, "index.html"), "utf8"));
  await page.addScriptTag({ path: resolve(folder, "assets/rule-demos.js") });
  const entries = await page.evaluate(capture, expected);
  await page.close();
  if (errors.length) throw Error(errors.join("\n"));
  const cards = new Map(entries);
  if (cards.size !== entries.length) throw Error("ビルドに学習IDの重複があります");
  return cards;
}

async function main() {
  const [chapter, before, after] = process.argv.slice(2);
  const expected = JSON.parse(readFileSync(0, "utf8"));
  const browser = await chromium.launch();
  try {
    const pre = await readBuild(browser, before, chapter);
    const post = await readBuild(browser, after, chapter, expected);
    const ids = Object.keys(expected);
    for (const cards of [pre, post]) {
      if (cards.size !== ids.length || ids.some((id) => !cards.has(id))) throw Error("ビルドの学習IDが一致しません");
    }
    const changes = {};
    for (const key of ["diagram", "demo"]) changes[key] = ids.filter((id) => pre.get(id)[key] !== post.get(id)[key]);
    console.log(JSON.stringify(changes));
  } finally {
    await browser.close();
  }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
