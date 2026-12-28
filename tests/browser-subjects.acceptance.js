// Run against the current multi-subject Worker build with two mock books.
import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, webkit } from "playwright";
import { googleMock } from "../worker/test/mock-google.mjs";
import { mockLoginScript, startMockSite } from "../worker/test/mock-runtime.mjs";

async function openSite(engine, t) {
  const sheets = await googleMock();
  const runtime = startMockSite(sheets, { https: true });
  t.after(() => runtime.dispose());
  const baseURL = (await runtime.ready).origin;
  const browser = await engine.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ baseURL, ignoreHTTPSErrors: true,
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  page.setDefaultTimeout(9000);
  const login = mockLoginScript(await sheets.sign());
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.href === "https://accounts.google.com/gsi/client") return route.fulfill({ contentType: "text/javascript", body: login });
    return url.origin === baseURL ? route.continue() : route.abort();
  });
  const ready = () => page.waitForFunction(() => !document.documentElement.hasAttribute("data-study-loading")
    && window.ArchitectSteel?.signedIn && !Object.keys(localStorage).some(k => /^architect-.*-sync:v1:/.test(k)));
  await page.goto("/");
  await page.getByText("モックでログイン").click();
  await ready();
  return { page, ready, sheets, errors };
}

for (const engine of [chromium, webkit]) test(engine.name() + " separates subjects and preserves the paused set", async t => {
  const { page, ready, sheets, errors } = await openSite(engine, t);
  const before = await page.locator("#overall-progress [data-all] [data-total]").innerText();
  await page.locator('[data-subject-link="construction"]').click();
  await ready();
  assert.equal(new URL(page.url()).pathname, "/subjects/construction/");
  const paused = await page.evaluate(() => {
    const [first, second] = JSON.parse(document.querySelector("#chapter-items").textContent)["construction-planning"];
    const store = window.ArchitectSteel;
    const day = store.day(new Date(Date.now() - 3 * 86400000));
    store.storage.setItem(window.ArchitectAnswerHistory.PREFIX + "prior", JSON.stringify({
      version: 1, type: "answer", id: "prior", itemId: first.itemId, revision: first.revision, day,
      at: day + "T01:00:00.000Z", offsetMinutes: -540, sessionId: "mock", attemptId: "old-attempt",
      correctChoice: "A", choice: "B", correct: false, independent: true,
    }));
    const sessions = window.ArchitectStudySession;
    const pending = sessions.createSession({ items: [{ itemId: second.itemId, revision: second.revision, kind: "new" }] });
    sessions.createStore({ storage: store.storage, chapter: "construction-planning" }).write(pending);
    return second.itemId;
  });
  await ready();
  await page.goto("/");
  await page.waitForURL("**/subjects/construction/");
  await ready();
  assert.equal(await page.locator("#due-total").innerText(), "1問");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  if (process.env.PREVIEW_DIR) await page.screenshot({ path: process.env.PREVIEW_DIR + "/" + engine.name() + "-home.png" });
  await page.locator("#due-links a").click();
  await ready();
  const cards = page.locator("#study-card-list > .principle-card:visible");
  assert.equal(await cards.count(), 1);
  assert.notEqual(await cards.first().getAttribute("data-study-id"), paused);
  await cards.first().locator("[data-answer-skip]").click();
  await ready();
  assert.equal(await page.locator("#due-remaining").textContent(), "復習完了");
  await page.locator(".due-actions a").click();
  await ready();
  await page.locator("#study-resume").click();
  await cards.first().waitFor();
  assert.equal(await cards.first().getAttribute("data-study-id"), paused);
  assert.equal(sheets.steel.length, 1);
  assert.equal(sheets.construction.filter(row => row[2] === "answer").length, 2);
  await page.goto("/subjects/construction/");
  await ready();
  await page.locator('[data-subject-link="structure"]').click();
  await ready();
  assert.equal(await page.locator("#overall-progress [data-all] [data-total]").innerText(), before);
  assert.equal(await page.locator("#due-chapters").isVisible(), false);
  assert.deepEqual(errors, []);
});

for (const engine of [chromium, webkit]) test(engine.name() + " studies construction and resumes independently", async t => {
  const { page, ready, sheets, errors } = await openSite(engine, t);
  const cards = page.locator("#study-card-list > .principle-card:visible");
  await page.goto("/chapters/planning/");
  await ready();
  await page.locator("#study-start").click();
  await cards.nth(9).waitFor();
  const structure = await cards.first().getAttribute("data-study-id");
  assert.match(structure, /^structure\.planning\./);
  await ready();
  await page.goto("/subjects/construction/");
  await ready();
  await page.locator('[data-chapter-link="construction-planning"]').click();
  await ready();
  await page.locator("#study-start").click();
  await cards.nth(9).waitFor();
  const first = await cards.first().getAttribute("data-study-id");
  assert.ok(await cards.evaluateAll(list => list.every(c => c.dataset.studyId.startsWith("construction.planning."))));
  await cards.first().locator('[data-answer-choice="A"]').click();
  await ready();
  assert.equal(sheets.construction.filter(row => row[2] === "answer" && row[3] === first).length, 1);
  await page.goto("/subjects/construction/");
  await ready();
  await page.locator('[data-chapter-link="construction-site"]').click();
  await ready();
  await page.locator("#study-start").click();
  await cards.nth(9).waitFor();
  const site = await cards.first().getAttribute("data-study-id");
  assert.match(site, /^construction\.site\./);
  await cards.first().locator('[data-answer-choice="B"]').click();
  await ready();
  assert.equal(sheets.construction.filter(row => row[2] === "answer" && row[3] === site).length, 1);
  await page.goto("/subjects/construction/");
  await ready();
  await page.locator('[data-chapter-link="construction-filings"]').click();
  await ready();
  await page.locator("#study-start").click();
  await cards.nth(9).waitFor();
  const filing = await cards.first().getAttribute("data-study-id");
  assert.match(filing, /^construction\.filings\./);
  await cards.first().locator('[data-answer-choice="A"]').click();
  await ready();
  assert.equal(sheets.construction.filter(row => row[2] === "answer" && row[3] === filing).length, 1);
  assert.ok(sheets.steel.slice(1).every(row => !row[3]?.startsWith("construction.")));
  await page.goto("/chapters/planning/");
  await ready();
  await page.locator("#study-resume").click();
  await cards.first().waitFor();
  assert.equal(await cards.first().getAttribute("data-study-id"), structure);
  await page.goto("/chapters/construction-planning/");
  await ready();
  await page.locator("#study-resume").click();
  await cards.first().waitFor();
  assert.equal(await cards.first().getAttribute("data-study-id"), first);
  await page.goto("/chapters/construction-site/");
  await ready();
  await page.locator("#study-resume").click();
  await cards.first().waitFor();
  assert.equal(await cards.first().getAttribute("data-study-id"), site);
  await page.goto("/chapters/construction-filings/");
  await ready();
  await page.locator("#study-resume").click();
  await cards.first().waitFor();
  assert.equal(await cards.first().getAttribute("data-study-id"), filing);
  await page.goto("/chapters/construction-site/?view=list");
  await ready();
  const contract = page.locator('[data-demo="construction-contract"]');
  assert.equal(await contract.locator("svg").count(), 0);
  await contract.evaluate(el => { el.closest("[data-answer-disclosure]").open = true; });
  const role = contract.locator(".demo-result strong");
  assert.equal(await role.innerText(), "監理技術者");
  for (const value of [7900, 8000, 10000, 6000]) {
    await contract.locator(`button[data-value="${value}"]`).click();
    assert.equal(await role.innerText(), value >= 8000 ? "監理技術者" : "主任技術者");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await contract.locator("[data-demo-reset]").click();
  assert.equal(await role.innerText(), "監理技術者");
  async function checkDemos(chapter, cases) {
    await page.goto("/chapters/construction-" + chapter + "/?view=list");
    await ready();
    const trials = page.locator(".principle-card:visible .rule-demo");
    assert.equal(await trials.count(), cases.length);
    assert.equal(await trials.locator("svg").count(), 0);
    for (const [id, initial, examples] of cases) {
      const demo = trials.and(page.locator(`[data-demo="construction-${id}"]`));
      await demo.evaluate(el => { el.closest("[data-answer-disclosure]").open = true; });
      const result = demo.locator(".demo-result strong");
      assert.equal(await result.innerText(), initial);
      for (const [value, expected] of examples) {
        await demo.locator(`button[data-value="${value}"]`).click();
        assert.equal(await result.innerText(), expected);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      }
      assert.ok(await demo.locator("[data-demo-reset]").isEnabled());
      await demo.locator("[data-demo-reset]").click();
      assert.equal(await result.innerText(), initial);
      assert.ok(await demo.locator("[data-demo-reset]").isDisabled());
      assert.ok(await demo.locator(".demo-comparison").isHidden());
    }
  }
  await checkDemos("planning", [
    ["join", "9日", [[2, "9日"], [6, "9日"], [8, "11日"], [10, "13日"]]],
    ["delay", "2日", [[0, "0日"], [3, "0日"], [7, "4日"]]],
  ]);
  await checkDemos("filings", [
    ["scaffold", "期間で除外", [[60, "届出が必要"], [40, "期間で除外"], [59, "期間で除外"], [80, "届出が必要"]]],
    ["removal", "2件の届出", [[10, "届出なし"], [11, "除却届のみ"], [80, "2件の届出"], [79, "除却届のみ"]]],
  ]);
  assert.deepEqual(errors, []);
});

for (const engine of [chromium, webkit]) test(engine.name() + " retries only the failed subject after switching", async t => {
  const { page, ready, sheets, errors } = await openSite(engine, t);
  const current = page.locator("#study-card-list > .principle-card:visible").first();
  await page.goto("/chapters/construction-planning/");
  await ready();
  await page.locator("#study-start").click();
  await current.waitFor();
  await ready();
  const blocked = "**/api/v1/construction/sync";
  await page.route(blocked, route => route.fulfill({ status: 503, json: {} }));
  const failed = page.waitForResponse(res => res.url().endsWith("/construction/sync") && res.status() === 503);
  const paused = await current.getAttribute("data-study-id");
  await current.locator('[data-answer-choice="B"]').click();
  await failed;
  assert.equal(sheets.construction.filter(row => row[2] === "answer").length, 0);
  await page.goto("/chapters/planning/");
  await page.waitForFunction(() => window.ArchitectSteel?.signedIn);
  await page.locator("#study-start").click();
  await current.waitFor();
  const other = await current.getAttribute("data-study-id");
  await current.locator('[data-answer-choice="A"]').click();
  await page.waitForFunction(() => !Object.keys(localStorage).some(k => k.startsWith("architect-steel-sync:v1:")));
  assert.equal(sheets.steel.filter(row => row[2] === "answer" && row[3] === other).length, 1);
  assert.ok(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith("architect-construction-sync:v1:"))));
  await page.unroute(blocked);
  await page.reload();
  await ready();
  assert.equal(sheets.construction.filter(row => row[2] === "answer" && row[3] === paused).length, 1);
  assert.equal(sheets.steel.filter(row => row[2] === "answer").length, 1);
  assert.deepEqual(errors, []);
});
