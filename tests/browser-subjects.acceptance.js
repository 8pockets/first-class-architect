// Run against a current (or synthetic) multi-subject Worker build with two books.
import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, webkit } from "playwright";
import { googleMock } from "../worker/test/mock-google.mjs";
import { mockLoginScript, startMockSite } from "../worker/test/mock-runtime.mjs";

for (const engine of [chromium, webkit]) test(engine.name() + " separates subjects and preserves the paused set", async t => {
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
