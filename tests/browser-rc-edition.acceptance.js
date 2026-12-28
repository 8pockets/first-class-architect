// Run after a Pages build. All requests stay inside the local test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const origin = "https://study.test";
const home = origin + "/chapters/rc/";
const savedKey = "architect-structure-study-session:v1:rc";

test("K7-R1 unfinished sets, archived notes and answers remain available", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => {
      const { origin: requested, pathname } = new URL(route.request().url());
      if (requested !== origin) return route.abort();
      const path = "_site" + pathname + (pathname.endsWith("/") ? "index.html" : "");
      if (!path.endsWith(".html")) return route.fulfill({ path });
      const body = readFileSync(path, "utf8").replaceAll("https://8pockets.github.io/first-class-architect/", origin + "/");
      return route.fulfill({ contentType: "text/html", body });
    });
    await page.goto(home);
    const previous = page.locator(".daily-card #previous-edition");
    await previous.waitFor();
    assert.equal(await previous.getAttribute("href"), "k7-r1/");
    assert.ok((await previous.boundingBox()).height >= 44);
    const daily = page.locator(".daily-card");
    const progress = page.locator(".progress-card");
    const top = await daily.boundingBox();
    assert.ok(top.y + top.height <= (await progress.boundingBox()).y);
    await page.setViewportSize({ width: 1100, height: 844 });
    const left = await daily.boundingBox(), right = await progress.boundingBox();
    assert.equal(left.y, right.y);
    assert.ok(left.x + left.width <= right.x);
    await page.setViewportSize({ width: 390, height: 844 });
    await previous.click();
    await page.waitForURL(home + "k7-r1/");
    assert.equal(await page.locator("[data-study-id]").count(), 180);
    assert.equal(await page.locator("#study-start").isHidden(), true);
    const state = await page.evaluate(() => {
      const engine = window.ArchitectStudySession;
      const journal = window.ArchitectAnswerHistory.createStore({
        storage: localStorage, sessionId: "prior", uuid: () => crypto.randomUUID(),
      });
      const item = slug => {
        const data = document.getElementById("structure.rc." + slug).dataset;
        return { itemId: data.studyId, revision: data.questionRevision, kind: "new" };
      };
      const kept = item("beam-flexure-shear"), retired = item("secondary-beam-deflection");
      const replaced = item("modular-ratio");
      for (const record of [kept, replaced]) {
        journal.answer({ ...record, attemptId: crypto.randomUUID(), choice: "A", correctChoice: "A" });
      }
      localStorage.setItem("architect-steel-favorites:v1:item:" + retired.itemId, "true");
      localStorage.setItem("architect-steel-notes:v1:item:" + retired.itemId, "小梁の支点");
      const session = engine.createSession({ items: [kept, retired], tier: 1 });
      session.done = [kept.itemId];
      session.index = 1;
      engine.createStore({ storage: localStorage, chapter: "rc" }).write(session);
      return { session, kept, retired, replaced };
    });
    const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), savedKey);
    await page.goto(home);
    assert.equal(await page.locator("[data-study-id]").count(), 120);
    assert.deepEqual(await read(), state.session);
    const events = await page.evaluate(() => window.ArchitectCatalog.readEvents());
    assert.ok(events.some(e => e.itemId === state.kept.itemId && e.revision === state.kept.revision));
    assert.ok(events.some(e => e.itemId === state.replaced.itemId));
    assert.ok(!events.some(e => e.itemId === "structure.rc.design-modulus-ratio"));
    assert.equal(await page.locator("#study-resume").innerText(), "旧版の続きから");
    await page.locator("#study-resume").click();
    await page.waitForURL("**/k7-r1/?view=study**");
    const current = page.locator('[data-study-id="' + state.retired.itemId + '"]');
    await current.waitFor();
    assert.deepEqual(await read(), state.session);
    assert.equal(await current.locator("[data-favorite-toggle]").getAttribute("aria-pressed"), "true");
    await current.locator("[data-answer-choice=A]").click();
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).done.length === 2, savedKey);
    await page.goto(home + "k7-r1/");
    await page.locator("#archive-records summary").click();
    await page.locator("#archive-records li").filter({ hasText: "Q009 ★・メモ・回答1件" }).waitFor();
    await page.locator("#current-edition").click();
    await page.locator("#study-start").click();
    await page.waitForURL("**/rc/?view=study**");
    const next = await read();
    assert.ok(next.items.length > 0 && next.items.every(item => item.itemId !== state.retired.itemId));
    assert.equal(await page.evaluate(id => localStorage.getItem("architect-steel-notes:v1:item:" + id),
      state.retired.itemId), "小梁の支点");
    await page.goto(home + "#" + state.retired.itemId);
    await page.locator('[id="' + state.retired.itemId + '"] a').click();
    await page.waitForURL(home + "k7-r1/#" + state.retired.itemId);
    await current.waitFor();
    assert.deepEqual(await read(), next);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
