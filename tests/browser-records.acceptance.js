// Run after a current Worker build. The only account and journal are local fixtures.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, webkit } from "playwright";
import { googleMock } from "../worker/test/mock-google.mjs";
import { mockLoginScript, startMockSite } from "../worker/test/mock-runtime.mjs";

const read = path => JSON.parse(readFileSync(path, "utf8"));
const cards = read("_site-worker-records.json");
const active = read("_site-worker/assets/review-items.json");
const sample = [...new Set(cards.map(c => c.archive))].map(v => cards.find(c => c.archive === v));

for (const engine of [chromium, webkit]) test(engine.name() + " only recorded questions can be read after login", async t => {
  const mock = await googleMock(), runtime = startMockSite(mock, { https: true });
  t.after(() => runtime.dispose());
  const baseURL = (await runtime.ready).origin;
  const browser = await engine.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ baseURL, ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const login = mockLoginScript(await mock.sign());
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.href === "https://accounts.google.com/gsi/client") return route.fulfill({ contentType: "text/javascript", body: login });
    return url.origin === baseURL ? route.continue() : route.abort();
  });
  const ready = () => page.waitForFunction(() => !document.documentElement.hasAttribute("data-study-loading")
    && window.ArchitectSteel?.signedIn && !Object.keys(localStorage).some(k => /^architect-.*-sync:v1:/.test(k)));
  page.setDefaultTimeout(9000);
  assert.equal((await page.request.get("/api/v1/steel/state?records=all")).status(), 401);
  assert.equal((await page.request.get("/assets/archived-items.json")).status(), 404);
  await page.goto("/records/");
  await page.getByText("モックでログイン").click();
  await ready();
  assert.equal(await page.locator(".record-item").count(), 0);
  await page.evaluate(({ sample, next }) => {
    const { storage, day } = window.ArchitectSteel;
    const at = new Date().toISOString();
    for (const [i, { itemId, revision }] of sample.entries()) {
      if (i === 0) storage.setItem("architect-steel-notes:v1:item:" + itemId, "<b>メモ</b>");
      else if (i === 1) storage.setItem("architect-steel-favorites:v1:item:" + itemId, "true");
      else storage.setItem(window.ArchitectAnswerHistory.PREFIX + "past" + i, JSON.stringify({
        version: 1, type: "answer", id: "past" + i, itemId, revision, day: day(new Date(at)), at,
        offsetMinutes: -540, sessionId: "mock", attemptId: "answer" + i,
        correctChoice: "A", choice: "B", correct: false, independent: true,
      }));
    }
    const sessions = window.ArchitectStudySession;
    const items = [sample[1], next].map(({ itemId, revision }) => ({ itemId, revision, kind: "new" }));
    sessions.createStore({ storage, chapter: "steel" }).write(sessions.createSession({ items }));
  }, { sample, next: active.find(r => r.chapter === "steel") });
  await ready();
  const count = mock.steel.length;
  assert.equal(count, sample.length + 2);
  await page.goto("/");
  await ready();
  await page.locator(".record-link").click();
  await ready();
  assert.equal(await page.locator(".record-item").count(), sample.length);
  for (const card of sample) {
    const detail = page.locator('[id="' + card.anchor + '"]');
    await detail.locator("summary").first().click();
    await detail.getByText(card.prompt, { exact: true }).waitFor();
  }
  assert.equal(await page.locator(".record-content button, .record-content textarea, .saved-note b").count(), 0);
  assert.equal(await page.locator(".saved-note").innerText(), "<b>メモ</b>");
  assert.equal(await page.locator(".record-log").count(), sample.length - 2);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.setViewportSize({ width: 320, height: 740 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByLabel("記録の種類").selectOption("note");
  assert.equal(await page.locator(".record-item").count(), 1);
  await page.goto("/favorites/?chapter=steel");
  await ready();
  await page.locator("#past-favorites a").click();
  await ready();
  await page.locator(".record-item[open] .record-content").waitFor();
  assert.equal(await page.locator(".record-item[open]").getAttribute("id"), sample[1].anchor);
  await page.goto("/chapters/steel/");
  await ready();
  assert.equal(await page.locator("#previous-edition, .earlier-edition").count(), 0);
  assert.equal(mock.steel.length, count, "reading records or projecting the set must not write");
  await page.locator("#study-resume").click();
  await page.waitForURL("**/chapters/steel/?view=study**");
  assert.equal(await page.locator(".principle-card:visible").count(), 1);
  await page.goto("/records/");
  await ready();
  await page.locator("#steel-logout").click();
  await page.getByRole("button", { name: "ログアウトする" }).click();
  await page.locator(".record-item").first().waitFor({ state: "detached" });
  assert.equal(await page.locator(".record-item").count(), 0);
  assert.deepEqual(errors, []);
});
