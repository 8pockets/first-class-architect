// Run with node --test tests/browser-steel-edition.acceptance.js after a Pages build.
// A browser-local study journal is sufficient. No Google accounts or network are used.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const origin = "https://study.test";
const home = origin + "/chapters/steel/";
const savedKey = "architect-steel-study-session:v1";

test("the chapter keeps its layout and links to K6-R3 records and unfinished sets", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 992, height: 844 } });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/*", route => {
      const { origin: requested, pathname } = new URL(route.request().url());
      if (requested !== origin) return route.abort();
      const path = "_site" + pathname + (pathname.endsWith("/") ? "index.html" : "");
      if (!path.endsWith(".html")) return route.fulfill({ path });
      const html = readFileSync(path, "utf8").replaceAll("https://8pockets.github.io/first-class-architect/", origin + "/");
      return route.fulfill({ contentType: "text/html", body: html });
    });
    await page.goto(home);
    const daily = page.locator(".daily-card");
    const progress = page.locator(".progress-card");
    const previous = page.locator("#previous-edition");
    await previous.waitFor();
    const left = await daily.boundingBox(), right = await progress.boundingBox();
    assert.equal(left.y, right.y, "The archive link must not displace the progress card");
    assert.ok(left.x + left.width <= right.x);
    const mastery = page.locator("#study-mastery summary");
    await mastery.click();
    assert.ok((await daily.boundingBox()).height <= left.height, "Expanded progress must not stretch the daily card");
    await mastery.click();
    await page.setViewportSize({ width: 390, height: 844 });
    const top = await daily.boundingBox(), bottom = await progress.boundingBox();
    assert.equal(top.x, bottom.x);
    assert.ok(top.y + top.height <= bottom.y);
    assert.ok((await previous.boundingBox()).height >= 44);
    await previous.click();
    await page.waitForURL(home + "k6-r3/");
    assert.equal(await page.locator("[data-study-id]").count(), 311);
    assert.equal(await page.locator("#study-start").isHidden(), true);
    const state = await page.evaluate(() => {
      const engine = globalThis.ArchitectStudySession;
      const history = globalThis.ArchitectAnswerHistory;
      const items = [...document.querySelectorAll("[data-study-id]")].map(({ dataset: data }) => ({
        itemId: data.studyId, revision: data.questionRevision, kind: "new",
      }));
      const kept = items[0], retired = items[25], equivalent = items[75], replaced = items[52];
      const log = history.createStore({ storage: localStorage, sessionId: "prior", uuid: () => crypto.randomUUID() });
      for (const item of [equivalent, replaced]) {
        log.answer({ ...item, attemptId: crypto.randomUUID(), choice: "A", correctChoice: "A" });
      }
      localStorage.setItem("architect-steel-favorites:v1:item:" + retired.itemId, "true");
      localStorage.setItem("architect-steel-notes:v1:item:" + retired.itemId, "別の論点のメモ");
      const session = engine.createSession({ items: [kept, retired] });
      session.done = [kept.itemId];
      session.index = 1;
      engine.createStore({ storage: localStorage }).write(session);
      return { session, retired, equivalent, replaced };
    });
    await page.goto(home);
    const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), savedKey);
    assert.equal(await page.locator("[data-study-id]").count(), 177);
    assert.deepEqual(await read(), state.session);
    const mapped = await page.evaluate(() => globalThis.ArchitectCatalog.readEvents());
    assert.equal(mapped.filter(e => e.itemId === "S-K6-STEEL-THIN-SECTION-BUCKLING").length, 1);
    assert.ok(mapped.some(e => e.itemId === state.replaced.itemId));
    assert.ok(!mapped.some(e => e.itemId === "S-K6-RADIUS-COMPRESSION"));
    assert.equal(await page.locator("#study-resume").innerText(), "旧版の続きから");
    await page.locator("#study-resume").click();
    await page.waitForURL("**/k6-r3/?view=study**");
    const current = page.locator('[data-study-id="' + state.retired.itemId + '"]');
    await current.waitFor();
    assert.deepEqual(await read(), state.session);
    assert.equal(await current.locator("[data-favorite-toggle]").getAttribute("aria-pressed"), "true");
    await current.locator("[data-answer-choice=A]").click();
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).done.length === 2, savedKey);
    await page.goto(home + "k6-r3/");
    await page.locator("#archive-records summary").click();
    await page.locator("#archive-records li").filter({ hasText: "Q026 ★・メモ・回答1件" }).waitFor();
    await page.locator("#current-edition").click();
    await page.locator("#study-start").click();
    await page.waitForURL("**/steel/?view=study**");
    const next = await read();
    assert.ok(next.items.length > 0);
    assert.ok(next.items.every(item => item.itemId !== state.retired.itemId));
    assert.ok(await page.evaluate(({ retired, equivalent }) =>
      localStorage.getItem("architect-steel-notes:v1:item:" + retired.itemId) === "別の論点のメモ" &&
      Object.keys(localStorage).some(k => k.startsWith("architect-steel-history:v1:event:") &&
        JSON.parse(localStorage.getItem(k)).itemId === equivalent.itemId), state));
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
