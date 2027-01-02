import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { chromium, webkit } from "playwright";
import { googleMock } from "../worker/test/mock-google.mjs";
import { mockLoginScript, startMockSite } from "../worker/test/mock-runtime.mjs";

// Use the edition being served. Neither production nor the fixed CI fixture needs old pages.
const reviews = JSON.parse(readFileSync("_site-worker/assets/review-items.json", "utf8"));
const edition = reviews.find(item => item.chapter === "steel").number.split(" ")[0];
const legacy = edition === "K6-R3";
const rc = reviews.find(item => item.chapter === "rc");
const firstRC = rc.questionId;
const edgeKey = legacy ? "S-K6-BOLT-MINIMUM-EDGE-DISTANCE" : "S-K6-EDGE-PROCESS";
const state = "/api/v1/steel/state";
const gsi = "https://accounts.google.com/gsi/client";
const phone = { width: 390, height: 844 };

function logoutDialog(page) {
  return page.getByRole("dialog", { name: "ログアウトしますか？" });
}

async function confirmLogout(page) {
  await logoutDialog(page).getByRole("button", { name: "ログアウトする" }).click();
}

for (const engine of [webkit, chromium]) describe(engine.name(), () => {
  let browser, runtime, base, loginScript, google;
  before(async () => {
    google = await googleMock({ imageRows: {
      鉄骨構造の問題一覧: [[edgeKey, "https://image.test/minimum",
        "https://source.test/minimum", "孔の中心から縁までの寸法です。"]],
      RC造の問題一覧: [...new Set([firstRC, "RC-K7-BEAM-FLEXURE-SHEAR"])].map(id =>
        [id, "https://image.test/beam", "https://source.test/beam", "梁端のひび割れを確認。",
          "https://image.test/missing", "https://source.test/other", "表示できない図"]),
    } });
    runtime = startMockSite(google, { https: true });
    base = (await runtime.ready).origin;
    loginScript = mockLoginScript(await google.sign());
    // Headless Chromium normally hides the scrollbar even on desktop.
    browser = await engine.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  });
  after(async () => {
    await browser?.close();
    await runtime?.dispose();
  });

  async function open(t, { isMobile = true } = {}) {
    // A fresh browser context still shares the mock account. Keep only the
    // journal header so one test's favorites and views cannot affect another.
    google.steel.splice(1);
    const context = await browser.newContext({
      baseURL: base, ignoreHTTPSErrors: true, viewport: phone,
      hasTouch: isMobile, isMobile, timezoneId: "Asia/Tokyo",
    });
    context.setDefaultTimeout(12000);
    const blocked = new Set();
    const requests = [];
    const errors = [];
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      requests.push(url.pathname);
      if (blocked.has(url.pathname)) return route.abort();
      if (url.href === gsi) return route.fulfill({ contentType: "text/javascript", body: loginScript });
      if (url.origin === base) return route.continue();
      return route.abort();
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    t.after(async () => {
      await context.close();
      assert.deepEqual(errors, []);
    });
    const retry = page.locator("#startup-retry");
    const login = page.getByRole("button", { name: "モックでログイン" });
    // The sync status can be set before the chapter UI module has rendered.
    const synced = () => page.locator("html:not([data-study-loading]) #steel-sync-status").getByText("Sheetsと同期済み",
      { exact: true }).waitFor({ state: "attached" });
    return { page, context, login, retry, synced, blocked, requests };
  }

  // Hold a response until the browser has painted the intermediate state.
  async function hold(page, pattern) {
    const started = page.waitForRequest(pattern);
    const release = Promise.withResolvers();
    await page.route(pattern, async route => {
      await release.promise;
      await route.continue();
    }, { times: 1 });
    return { started, release: release.resolve };
  }

  // The RC mock's two failed images leave only their credits under 根拠・出典.
  async function waitForRCImageFallback(card) {
    await card.locator(".lesson-sources .image-sources a").nth(1).waitFor({ state: "attached" });
    await card.locator(".lesson-sources > summary").scrollIntoViewIfNeeded();
    await card.locator(".lesson-images").waitFor({ state: "hidden" });
  }

  async function expectPending(page) {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.ok(await page.locator(".study-loading").isVisible());
    assert.equal(await page.locator([
      "#steel-login", ".home-login", "#study-dashboard", "#catalog-browser", ".principle-card",
      "#study-route-notice", "#favorite-page-status", ".chapter-card", "#empty-state",
    ].map(selector => selector + ":visible").join(",")).count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), phone.width);
  }

  it("keeps the loading layout through module, session, and favorite card requests", async t => {
    const { page, login, synced } = await open(t);
    await page.clock.install();
    await page.goto("/");
    await login.click();
    await synced();
    const module = await hold(page, "**/assets/steel-store.js");
    await page.goto("/chapters/rc/", { waitUntil: "commit" });
    await module.started;
    await page.locator("h1").waitFor();
    await expectPending(page);
    const heading = await page.locator("h1").boundingBox();
    const settings = page.locator(".site-header .appearance-button");
    const gear = await settings.boundingBox();
    const session = await hold(page, "**" + state);
    module.release();
    await session.started;
    await expectPending(page);
    const ui = await hold(page, "**/assets/study-ui.js");
    session.release();
    await ui.started;
    await expectPending(page);
    ui.release();
    const first = page.locator(".principle-card:visible").first();
    await first.waitFor();
    const top = (await first.boundingBox()).y;
    await synced();
    assert.ok(await page.locator("#study-progress").isVisible());
    assert.equal((await page.locator("h1").boundingBox()).y, heading.y);
    assert.deepEqual(await settings.boundingBox(), gear);
    assert.equal((await first.boundingBox()).y, top);
    await first.locator("[data-favorite-toggle]").click();
    await synced();

    const cards = await hold(page, "**/chapters/rc/");
    await page.goto("/favorites/");
    await cards.started;
    await expectPending(page);
    await page.clock.fastForward(10_000);
    await page.locator("#favorite-retry").waitFor();
    assert.ok(await page.locator(".study-loading").isHidden());
    cards.release();
    await page.locator("#favorite-retry").click();
    await first.waitFor();
    assert.equal(await page.locator(".principle-card:visible").count(), 1);
    assert.ok(await page.locator(".study-loading").isHidden());

    const home = await hold(page, "**" + state);
    await page.goto("/");
    await home.started;
    await expectPending(page);
    home.release();
    await page.locator("#overall-progress").waitFor();
    assert.ok(await login.isHidden());
    const chapterLinks = page.locator("[data-chapter-link]");
    const count = await chapterLinks.count();
    assert.ok(count >= 2);
    assert.equal(await chapterLinks.locator("[data-chapter-progress]:visible").count(), count);
  });

  it("keeps chapter titles and daily counts aligned in two columns starting at 360px", async t => {
    const { page, login, synced } = await open(t);
    await page.goto("/");
    await login.waitFor();
    const cards = page.locator("[data-chapter-link]");
    for (const signedIn of [false, true]) {
      if (signedIn) {
        await login.click();
        await synced();
      }
      for (const width of [320, 359, 360, 390, 768]) {
        await page.setViewportSize({ width, height: 844 });
        const layout = await cards.evaluateAll(links => links.map(link => {
          const { top, left } = link.getBoundingClientRect();
          const info = link.querySelector("[data-chapter-count]:not([hidden]), [data-chapter-progress]:not([hidden])");
          return { top, left, infoTop: info.getBoundingClientRect().top, guest: info.hasAttribute("data-chapter-count"),
            overflow: [link, ...link.querySelectorAll("h2, .chapter-plan, .progress-caption, .chapter-stats")]
              .some(el => el.scrollWidth > el.clientWidth + 1) };
        }));
        assert.ok(layout.length >= 2);
        for (const [i, card] of layout.entries()) {
          assert.equal(card.guest, !signedIn);
          assert.equal(card.overflow, false, `chapter ${i} overflows at ${width}px`);
          if (width >= 360 && i % 2) {
            assert.ok(card.left > layout[i - 1].left);
            assert.equal(card.top, layout[i - 1].top);
            assert.equal(card.infoTop, layout[i - 1].infoTop);
          } else {
            assert.equal(card.left, layout[0].left);
            if (i) assert.ok(card.top > layout[i - 1].top);
          }
        }
      }
    }
  });

  it("fills both columns across chapter groups and subtopics from 740px", async t => {
    const { page, login } = await open(t, { isMobile: false });
    await page.goto("/chapters/steel/");
    await login.waitFor();
    const cards = page.locator(".principle-card:visible");
    const checkGrid = async width => {
      await page.setViewportSize({ width, height: 900 });
      const positions = await cards.evaluateAll(nodes => nodes.map(node => {
        const { left, top } = node.getBoundingClientRect();
        return { left, top };
      }));
      assert.ok(positions.length > 2);
      for (const [i, card] of positions.entries()) {
        if (width >= 740 && i % 2) {
          assert.equal(card.top, positions[i - 1].top, `Card ${i + 1} starts a new row at ${width}px`);
          assert.ok(card.left > positions[i - 1].left);
        } else {
          assert.equal(card.left, positions[0].left);
          if (i) assert.ok(card.top > positions[i - 1].top);
        }
      }
    };
    for (const width of [739, 740, 1200]) await checkGrid(width);

    const group = await cards.first().getAttribute("data-group");
    await page.goto("/chapters/steel/?view=list&scope=group-" + group);
    await login.waitFor();
    await checkGrid(1200);
    assert.ok(await cards.first().evaluate(card => document.activeElement === card));
  });

  it("keeps the header aligned when a long chapter introduces a scrollbar", async t => {
    const { page, login, synced } = await open(t, { isMobile: false });
    await page.goto("/");
    await login.click();
    await synced();
    const positions = () => page.locator(".site-header").evaluate(header => ({
      title: header.querySelector("h1").getBoundingClientRect().left,
      settings: header.querySelector(".appearance-button").getBoundingClientRect().left,
    }));
    for (const viewport of [phone, { width: 1680, height: 969 }]) {
      await page.setViewportSize(viewport);
      const session = await hold(page, "**" + state);
      await page.goto("/chapters/steel/");
      await session.started;
      await page.locator(".study-loading").waitFor();
      const before = await positions();
      session.release();
      await synced();
      await page.locator(".principle-card").first().waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight));
      assert.deepEqual(await positions(), before, `Header moved at ${viewport.width}px`);
    }
  });

  it("sends a shared pending edit only once when two tabs sync together", async t => {
    const { context, page, login, synced } = await open(t);
    await page.goto("/chapters/rc/");
    await login.click();
    await synced();
    const other = await context.newPage();
    await other.goto("/");
    const otherStatus = other.locator("#steel-sync-status").getByText("Sheetsと同期済み", { exact: true });
    await otherStatus.waitFor({ state: "attached" });

    // Hold the first POST until both tabs have tried to flush the same localStorage queue.
    const release = Promise.withResolvers();
    const posts = [];
    await context.route("**/api/v1/steel/sync", async route => {
      posts.push(route.request().postDataJSON().operations.map(op => op.id));
      await release.promise;
      await route.continue();
    });
    try {
      await Promise.all([
        context.waitForEvent("request", req => new URL(req.url()).pathname === "/api/v1/steel/sync"),
        page.locator(".principle-card:visible [data-favorite-toggle]").first().click(),
      ]);
      await Promise.all([page, other].map(tab => tab.evaluate(() => window.dispatchEvent(new Event("focus")))));
      await page.waitForFunction(async () =>
        (await navigator.locks.query()).pending.some(lock => lock.name.startsWith("architect-steel-sync:")));
    } finally {
      release.resolve();
    }
    await page.waitForFunction(async () => {
      const { held, pending } = await navigator.locks.query();
      return ![...held, ...pending].some(lock => lock.name.startsWith("architect-steel-sync:"));
    });
    await synced();
    await otherStatus.waitFor({ state: "attached" });
    await other.waitForFunction(() => window.ArchitectSteel.favoriteDates.size === 1);
    assert.deepEqual(posts, [[google.steel[1][1]]]);
    assert.equal(google.steel.filter(row => row[2] === "favorite").length, 1);
  });

  it("keeps the study header across the top edge when rotating and scrolling on iPad", async t => {
    const { page, login, synced } = await open(t);
    const landscape = { width: 1210, height: 802 };
    await page.setViewportSize(landscape);
    await page.goto("/chapters/rc/");
    await login.click();
    await synced();
    await page.locator("#study-start").click();
    const cards = page.locator("#study-card-list > .principle-card");
    await cards.nth(2).waitFor();
    // Flush the newly created set before the next test resets the shared mock account.
    await synced();

    const header = page.locator("#study-session");
    const checkHeader = async () => {
      const bar = await header.boundingBox();
      const toolbar = await header.locator(".study-session-toolbar").boundingBox();
      const card = await cards.first().boundingBox();
      const width = await page.evaluate(() => document.documentElement.clientWidth);
      assert.equal(bar.y, 0);
      assert.equal(bar.x, 0);
      assert.equal(bar.width, width);
      assert.equal(toolbar.x, card.x);
      assert.equal(toolbar.width, card.width);
      assert.equal(await header.evaluate(el => getComputedStyle(el).backgroundColor),
        await cards.first().evaluate(el => getComputedStyle(el).backgroundColor));
      assert.ok(await header.evaluate(el => [4, innerWidth / 2, innerWidth - 4].every(x =>
        el.contains(document.elementFromPoint(x, 4)))));
    };
    await checkHeader();
    assert.ok((await cards.first().boundingBox()).y >= (await header.boundingBox()).height);
    await cards.nth(2).evaluate(el => el.scrollIntoView({ block: "start" }));
    assert.ok(await page.evaluate(() => scrollY > 0));
    await checkHeader();
    await page.setViewportSize({ width: 834, height: 1178 });
    await checkHeader();
    await page.emulateMedia({ colorScheme: "dark" });
    await page.locator('html[data-theme="dark"]').waitFor();
    await page.setViewportSize(landscape);
    await checkHeader();
  });

  it("scrolls questions below the iPad Home Screen header and restores their position", async t => {
    const { page, login, synced } = await open(t);
    const landscape = { width: 1366, height: 992 };
    await page.setViewportSize(landscape);
    await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
    await page.goto("/chapters/rc/");
    await login.click();
    await synced();
    await page.locator("#study-start").click();
    const card = page.locator("#study-card-list > .principle-card").nth(2);
    await card.waitFor();
    await synced();
    const main = page.locator("main");
    const header = page.locator("#study-session");
    const checkLayout = async () => {
      const bar = await header.boundingBox();
      const pane = await main.boundingBox();
      assert.equal(bar.y, 0);
      assert.equal(bar.width, page.viewportSize().width);
      assert.ok(bar.height <= 78, `iPad header is ${bar.height}px high`);
      const count = await header.locator("#study-session-progress").boundingBox();
      const center = count.y + count.height / 2;
      assert.ok(center >= 46, "keep the text below the blurred edge");
      let right = count.x + count.width;
      for (const id of ["study-timer", "study-session-mix", "study-session-daily", "study-toggle-answers"]) {
        const box = await header.locator("#" + id).boundingBox();
        assert.ok(box.x > right && Math.abs(box.y + box.height / 2 - center) < 1, id);
        right = box.x + box.width;
      }
      for (const button of ["#study-toggle-answers", "#study-session-menu > summary", ".appearance-button"]) {
        const box = await header.locator(button).boundingBox();
        assert.ok(box.height >= 44 && box.width >= 44, button);
      }
      assert.equal(pane.y, bar.height);
      assert.equal(pane.y + pane.height, page.viewportSize().height);
      assert.equal(await main.evaluate(el => getComputedStyle(el).overflowY), "auto");
      assert.equal(await page.evaluate(() => document.scrollingElement.scrollHeight), page.viewportSize().height);
      assert.equal(await page.evaluate(() => scrollY), 0);
    };
    await checkLayout();
    await card.evaluate(el => el.scrollIntoView({ block: "start" }));
    const offset = await main.evaluate(el => el.scrollTop);
    assert.ok(offset > 0);
    assert.equal(Math.round((await card.boundingBox()).y), (await header.boundingBox()).height + 17);
    await checkLayout();
    await page.setViewportSize({ width: 1024, height: 1334 });
    await checkLayout();
    await page.setViewportSize(landscape);
    await page.locator("#study-session-menu > summary").click();
    assert.equal(await main.evaluate(el => getComputedStyle(el).overflowY), "hidden");
    await page.locator("#study-session-menu [data-close-panel]").click();
    await page.goBack();
    await page.locator("#study-resume").waitFor();
    await page.goForward();
    await card.waitFor();
    await checkLayout();
    assert.equal(await main.evaluate(el => el.scrollTop), offset);
    // The smaller iPad can reflow the cards, so check the toolbar separately.
    await page.setViewportSize({ width: 744, height: 1101 });
    await checkLayout();
  });

  it("keeps study time on each device and preserves it through reload and finish", async t => {
    const first = await open(t);
    const second = await open(t);
    const { page, synced } = first;
    const timer = page.getByRole("timer", { name: "学習時間" });
    for (const device of [first, second]) {
      await device.page.clock.install();
      await device.page.goto("/chapters/rc/");
      await device.login.click();
      await device.synced();
      await device.page.clock.pauseAt(new Date(await device.page.evaluate(() => Date.now()) + 60_000));
    }
    await page.locator("#study-start").click();
    await timer.waitFor();
    await page.clock.fastForward(272_000);
    await synced();
    assert.equal(await timer.textContent(), "04:32");
    const journal = JSON.stringify(google.steel);
    for (const width of [320, 375, 390, 768]) {
      await page.setViewportSize({ width, height: phone.height });
      const count = await page.locator("#study-session-progress").boundingBox();
      const time = await timer.boundingBox();
      const action = await page.locator("#study-toggle-answers").boundingBox();
      assert.ok(count.x + count.width < time.x && time.x + time.width < action.x);
      assert.ok(Math.abs(count.y + count.height / 2 - time.y - time.height / 2) < 1);
      assert.ok((await page.locator("#study-session").boundingBox()).height <= 88);
      assert.ok(action.height >= 44);
    }
    await page.reload();
    await synced();
    assert.equal(await timer.textContent(), "04:32");
    await page.locator("#study-session-menu > summary").click();
    await page.locator("#study-pause").click();
    await page.clock.fastForward(1_800_000);
    await second.page.reload();
    await second.synced();
    await second.page.locator("#study-resume").click();
    await second.page.locator("#study-timer").waitFor();
    assert.equal(await second.page.locator("#study-elapsed").textContent(), "00:00");
    await second.page.clock.fastForward(7_000);
    await second.page.locator("#study-session-menu > summary").click();
    await second.page.locator("#study-pause").click();
    await page.locator("#study-resume").click();
    await timer.waitFor();
    assert.equal(await timer.textContent(), "04:32");
    assert.equal(JSON.stringify(google.steel), journal);
    await page.clock.fastForward(28_000);
    await page.locator("#study-end-action").click();
    await page.locator("#result-time").waitFor();
    await page.clock.fastForward(60_000);
    await synced();
    assert.equal(await timer.textContent(), "05:00");
    assert.equal(await page.locator("#result-time").textContent(), "学習時間 05:00");
    await page.reload();
    await synced();
    assert.equal(await page.locator("#result-elapsed").textContent(), "05:00");
  });

  it("saves identical session edits made in two offline tabs only once", async t => {
    const { context, page, login, synced } = await open(t);
    // Both tabs save before either receives the other's storage event.
    await context.addInitScript(() => addEventListener("storage", event => event.stopImmediatePropagation()));
    await page.goto("/");
    await login.click();
    await synced();
    const other = await context.newPage();
    await other.goto("/");
    await other.locator("#steel-sync-status").getByText("Sheetsと同期済み", { exact: true }).waitFor({ state: "attached" });
    const key = "architect-steel-study-session:v1";
    const value = JSON.stringify({ version: 1, createdAt: "2026-12-01T12:00:00.000Z", day: "2026-12-01",
      tier: 1, mode: "mixed", index: 0, items: [{ itemId: "Q1", revision: "v1", kind: "new" }], done: [] });
    await context.setOffline(true);
    // The offline handler rebuilds each tab's view from the shared queue.
    // Both tabs must have finished that step before either writes.
    const tabs = [page, other];
    await Promise.all(tabs.map(tab => tab.locator("#steel-sync-status")
      .getByText("Sheetsに未接続", { exact: true }).waitFor({ state: "attached" })));
    await Promise.all(tabs.map(tab => tab.evaluate(([k, v]) => window.ArchitectSteel.storage.setItem(k, v), [key, value])));
    // A write in the other browser process may not be visible yet.
    const queued = await page.waitForFunction(() => {
      const records = Object.keys(localStorage).filter(k => k.startsWith("architect-steel-sync:"))
        .flatMap(k => JSON.parse(localStorage[k]));
      return records.length >= 2 && records;
    });
    const pending = await queued.jsonValue();
    assert.equal(new Set(pending.map(op => op.id)).size, 2);
    assert.deepEqual(pending.map(op => op.parents), [[], []]);
    await context.setOffline(false);
    await page.waitForFunction(() => !Object.keys(localStorage).some(k => k.startsWith("architect-steel-sync:")));
    await synced();
    assert.deepEqual(google.steel.slice(1).map(row => [row[2], row[11]]), [["session", value]]);
  });

  it("shares one row for sources and notes, keeping images, sources and the draft open independently", async t => {
    const { page, login, synced } = await open(t);
    await page.setViewportSize({ width: 320, height: 820 });
    await page.route("https://image.test/minimum", route => route.fulfill({
      contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"/>',
    }));
    await page.goto("/chapters/steel/?view=list&type=rule");
    await login.click();
    await synced();
    const card = page.locator(`.principle-card[data-study-id="${edgeKey}"]`);
    const toggle = card.locator("[data-answer-disclosure] > summary");
    const reference = card.locator(".lesson-images");
    const source = card.locator(".lesson-sources > summary");
    const related = card.locator(".lesson-related");
    const add = card.getByRole("button", { name: "＋ 理解メモ" });
    const edit = card.getByRole("button", { name: "理解メモを編集" });
    const field = card.getByRole("textbox", { name: "理解メモ" });
    const save = card.getByRole("button", { name: "保存", exact: true });
    const cancel = card.getByRole("button", { name: "キャンセル" });
    const text = card.locator(".note-text");
    await toggle.click();
    await reference.locator("img").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector(".lesson-images img")?.naturalWidth > 0);
    assert.ok(await reference.evaluate(el => el.open));
    const imageHeight = (await reference.boundingBox()).height;
    const left = await source.boundingBox(), right = await add.boundingBox();
    assert.ok(left.height >= 44 && right.height >= 44 && left.x + left.width <= right.x);
    assert.ok(Math.abs(left.y - right.y) <= 1);
    assert.ok((await related.boundingBox()).y - left.y <= 50);
    assert.match(await related.textContent(), legacy ? /ボルトの最大縁端距離/ : /M22の高力ボルト孔径の上限/);
    assert.ok(await field.isHidden() && await save.isHidden() && await cancel.isHidden());

    await source.tap();
    await add.tap();
    assert.ok(await field.evaluate(el => el === document.activeElement));
    assert.ok(await card.locator(".lesson-sources[open] > p").isVisible());
    assert.equal((await reference.boundingBox()).height, imageHeight);
    assert.ok((await field.boundingBox()).width >= left.width + right.width - 1);
    const note = "へりあき距離の確認\n<最小と最大>\n図も見直す。";
    await field.fill(note);
    await toggle.tap();
    await toggle.tap();
    assert.equal(await field.inputValue(), note);
    await save.tap();
    await synced();
    assert.equal(await text.textContent(), note);
    assert.ok(await text.isVisible() && await field.isHidden() && await edit.isVisible());
    const preview = await text.boundingBox();
    assert.ok(preview.y + preview.height <= (await related.boundingBox()).y + 1);
    await edit.tap();
    await field.fill("変更を取り消す");
    await cancel.tap();
    assert.equal(await text.textContent(), note);
    await edit.tap();
    assert.equal(await field.inputValue(), note);
    await field.fill("");
    await save.tap();
    await synced();
    assert.ok(await add.isVisible() && await text.isHidden() && await field.isHidden());
    assert.ok(await card.locator(".lesson-sources[open] > p").isVisible());
    assert.ok(await reference.evaluate(el => el.open));
    assert.ok(await card.evaluate(el => el.scrollWidth <= el.clientWidth));
  });

  it("fits wrapped understanding notes on input, opening favorites and rotating the phone", async t => {
    const { page, login, synced } = await open(t);
    await page.goto("/chapters/rc/");
    await login.click();
    await synced();
    const card = page.locator(".principle-card:visible").first();
    const toggle = card.locator("[data-answer-disclosure] > summary");
    const field = card.locator(".understanding-note textarea");
    const height = async () => {
      const [visible, content, top] = await field.evaluate(el => [el.clientHeight, el.scrollHeight, el.scrollTop]);
      assert.equal(visible, content);
      assert.equal(top, 0);
      return visible;
    };
    await card.locator("[data-favorite-toggle]").click();
    await synced();
    await toggle.click();
    await waitForRCImageFallback(card);
    await card.getByRole("button", { name: "＋ 理解メモ" }).click();
    const empty = await height();
    await field.fill("一行目\n二行目\n三行目");
    assert.equal(await height(), empty);
    await field.press("End");
    await field.press("Enter");
    assert.ok(await height() > empty);
    const note = "コンクリートは圧縮力を、鉄筋は引張力を負担する。".repeat(40);
    await field.fill(note);
    assert.ok(await height() > phone.height);
    await card.getByRole("button", { name: "保存", exact: true }).click();
    await synced();
    await page.goto("/favorites/");
    await toggle.click();
    await waitForRCImageFallback(card);
    assert.equal(await card.locator(".note-text").textContent(), note);
    assert.ok(await field.isHidden());
    await card.getByRole("button", { name: "理解メモを編集" }).click();
    assert.equal(await field.inputValue(), note);
    const portrait = await height();
    assert.ok(portrait > phone.height);
    await page.setViewportSize({ width: phone.height, height: phone.width });
    await page.waitForFunction(h => document.querySelector(".understanding-note textarea").clientHeight < h, portrait);
    assert.ok(await height() < portrait);
    await page.setViewportSize(phone);
    await page.waitForFunction(h => document.querySelector(".understanding-note textarea").clientHeight === h, portrait);
    assert.equal(await height(), portrait);
    // Measuring a long note at the end of the page must not move the caret off screen.
    const position = await field.evaluate(el => {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      el.scrollIntoView({ block: "end", behavior: "instant" });
      window.scrollBy({ top: 180, behavior: "instant" });
      return scrollY;
    });
    await page.keyboard.press("Enter");
    assert.ok(await height() > portrait);
    assert.ok(Math.abs(await page.evaluate(() => scrollY) - position) <= 1);
    await field.fill("短いメモ");
    assert.equal(await height(), empty);
  });

  it("keeps a manually enlarged note until clearing or reopening, with its text as the minimum", async t => {
    const { page, login, synced } = await open(t, { isMobile: false });
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto("/chapters/steel/");
    await login.click();
    await synced();
    const card = page.locator(".principle-card:visible").first();
    const toggle = card.locator("[data-answer-disclosure] > summary");
    const field = card.locator(".understanding-note textarea");
    const resizeBy = async distance => {
      // Headless WebKit on Linux ignores handle drags even on a plain textarea.
      // Reproduce the browser's inline height change there and drag the handle elsewhere.
      if (engine === webkit && process.platform === "linux") {
        await field.evaluate((el, delta) => { el.style.height = `${el.offsetHeight + delta}px`; }, distance);
        return;
      }
      await field.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
      const box = await field.boundingBox();
      const x = box.x + box.width - 5, y = box.y + box.height - 5;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + distance, { steps: 5 });
      await page.mouse.up();
    };
    await toggle.click();
    await card.getByRole("button", { name: "＋ 理解メモ" }).click();
    const height = () => field.evaluate(el => el.clientHeight);
    assert.equal(await field.evaluate(el => getComputedStyle(el).resize), "vertical");
    const empty = await height();
    const lines = count => Array(count).fill("梁の曲げ").join("\n");
    await field.fill(lines(8));
    const eight = await height();
    assert.ok(eight > empty);
    await resizeBy(96);
    const manual = await height();
    assert.ok(manual > eight);
    await field.fill(lines(9));
    assert.equal(await height(), manual);
    await field.fill(lines(14));
    assert.ok(await height() > manual);
    await field.fill(lines(8));
    assert.equal(await height(), manual);
    await resizeBy(-180);
    assert.equal(await height(), eight);
    assert.equal(await field.evaluate(el => el.scrollHeight), eight);
    await resizeBy(96);
    await toggle.click();
    await toggle.click();
    assert.equal(await field.inputValue(), lines(8));
    assert.equal(await height(), eight);
    await resizeBy(96);
    await field.fill("");
    assert.equal(await height(), empty);
  });

  it("keeps the draft in place when another tab adds a newer favorite", async t => {
    const { context, page, login, synced } = await open(t);
    await page.goto("/chapters/rc/");
    await login.click();
    await synced();
    const star = ".principle-card:visible [data-favorite-toggle]";
    await page.locator(star).first().click();
    await synced();
    await page.goto("/favorites/");
    const card = page.locator('article[data-chapter="rc"]');
    await card.locator("[data-answer-disclosure] > summary").click();
    await waitForRCImageFallback(card);
    await card.getByRole("button", { name: "＋ 理解メモ" }).click();
    const field = card.locator(".understanding-note textarea");
    await field.fill("書きかけ");
    await field.evaluate(el => el.scrollIntoView({ block: "center" }));
    await synced();
    const y = (await field.boundingBox()).y;
    const pending = await hold(page, "**/chapters/steel/");
    const other = await context.newPage();
    await other.goto("/chapters/steel/");
    await other.locator(star).first().click();
    await pending.started;
    assert.ok(Math.abs((await field.boundingBox()).y - y) < 1);
    pending.release();
    await page.locator('article[data-chapter="steel"]').waitFor();
    assert.equal(await field.inputValue(), "書きかけ");
    assert.ok(Math.abs((await field.boundingBox()).y - y) < 1);
  });

  it("keeps the Google button in place and its frame transparent in dark mode", async t => {
    const { page, retry, login } = await open(t);
    await page.emulateMedia({ colorScheme: "dark" });
    await page.clock.install();
    for (const [path, selector] of [["/", ".chapter-card"], ["/chapters/rc/", ".principle-card"],
      ["/favorites/", "#favorite-page-status"]]) {
      const config = await hold(page, "**/api/v1/auth-config");
      await page.goto(path);
      await config.started;
      const content = page.locator(selector).first();
      await content.waitFor();
      const before = await content.boundingBox();
      config.release();
      await login.waitFor();
      assert.equal((await content.boundingBox()).y, before.y, path);
      // Google briefly stacks its preview and the interactive frame, then
      // removes the preview. The frame has negative vertical margins.
      const positions = await content.evaluate(element => {
        const wrapper = document.createElement("div");
        const preview = document.createElement("div");
        const frame = document.createElement("iframe");
        preview.style.height = "32px";
        frame.style.cssText = "height: 44px; margin-block: -6px";
        wrapper.append(preview, frame);
        document.getElementById("steel-login").replaceChildren(wrapper);
        const measure = () => [element.getBoundingClientRect().top, frame.getBoundingClientRect().top];
        const during = measure();
        preview.remove();
        return [during, measure()];
      });
      assert.equal(positions[0][0], before.y, path);
      assert.deepEqual(positions[1], positions[0], path);
      assert.equal(await page.locator("#steel-login").getAttribute("data-theme"), "filled_black", path);
      const frame = page.locator("#steel-login iframe");
      assert.equal(await frame.evaluate(el => getComputedStyle(el).colorScheme), "light", path);
    }
    const config = await hold(page, "**/api/v1/auth-config");
    await page.goto("/chapters/rc/");
    await config.started;
    await page.locator("#study-start").waitFor();
    await page.clock.fastForward(10_000);
    await retry.waitFor();
    assert.ok(await page.locator(".principle-card").first().isVisible());
    config.release();
    await retry.click();
    await login.waitFor();
  });

  it("opens public questions after ten seconds waiting for records and allows a retry", async t => {
    const { page, login, retry, synced } = await open(t);
    await page.clock.install();
    await page.goto("/");
    await login.click();
    await synced();
    const session = await hold(page, "**" + state);
    await page.goto("/chapters/rc/");
    await session.started;
    await expectPending(page);
    await page.clock.fastForward(10_000);
    await retry.waitFor();
    assert.ok(await page.locator(".principle-card").first().isVisible());
    assert.ok(await page.locator(".study-loading").isHidden());
    assert.ok(await page.locator("#study-progress").isHidden());
    session.release();
    await retry.click();
    await synced();
    await page.locator("#study-progress").waitFor();
    assert.ok(await retry.isHidden());
  });

  it("opens reference images with the explanation and lets the reader collapse them", async t => {
    const { page, login, requests } = await open(t);
    await page.route("https://image.test/minimum", route => route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="100" height="100"/></svg>',
    }));
    await page.goto("/chapters/steel/?view=list&type=rule");
    await login.waitFor();
    const card = page.locator(".principle-card").filter({ has: page.locator('[data-demo="edge-min"]') });
    const reference = card.locator(".lesson-images");
    const image = reference.locator("img");
    assert.ok(!requests.includes("/api/v1/explanation-images/steel"));
    assert.equal(await image.count(), 0);
    await card.locator("[data-answer-disclosure] > summary").click();
    await reference.waitFor();
    assert.ok(await reference.evaluate(node => node.open));
    assert.equal(await card.locator(".lesson-more").evaluate(node => node.open), false);
    await image.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector(".lesson-images img")?.naturalWidth > 0);
    assert.ok(await image.isVisible());
    const caption = reference.locator("figcaption");
    assert.equal(await caption.textContent(), "孔の中心から縁までの寸法です。");
    const point = await caption.boundingBox();
    assert.ok(point.y + point.height <= (await image.boundingBox()).y);
    assert.equal(await reference.locator("button").count(), 1);
    assert.equal(await reference.locator("button > img").count(), 1);
    assert.equal(await reference.locator("a").count(), 0);
    const credit = card.locator(".lesson-sources .image-sources a");
    assert.equal(await credit.getAttribute("href"), "https://source.test/minimum");
    assert.ok(await credit.isHidden());
    await reference.locator("summary").click();
    assert.ok(await image.isHidden());
    await card.locator(".lesson-sources > summary").click();
    assert.ok(await credit.isVisible());
    await reference.locator("summary").click();
    await image.waitFor();
    assert.equal(await image.count(), 1);
    assert.equal(await credit.count(), 1);
    assert.ok(await credit.isVisible());
  });

  {
    const steelPath = "/chapters/steel/";
    it(edition + " keeps rule experiments separate from answers", async t => {
      const { page, login, requests } = await open(t);
      await page.goto(steelPath + "?view=list&type=rule");
      await login.waitFor();
      const cards = page.locator(".principle-card:visible");
      assert.equal(await cards.count(), legacy ? 142 : 37);
      assert.equal(await cards.locator(".rule-lesson").count(), legacy ? 142 : 37);
      assert.equal(await cards.locator(".rule-demo svg").count(), 0);
      const demo = kind => page.locator(`[data-demo="${kind}"]`);
      const kinds = legacy ? ["slip", "bolts", "edge-min", "edge-max", "brace"] : ["edge-min"];
      for (const kind of kinds) {
        const card = cards.filter({ has: demo(kind) });
        await card.locator("[data-answer-disclosure]").evaluate(node => { node.open = true; });
        await demo(kind).locator(".demo-result").waitFor();
      }
      const readOriginal = () => page.evaluate(() => ({
        answers: [...document.querySelectorAll(".answer-key, [data-answer-result]")].map(node => node.textContent),
        stored: { ...localStorage },
      }));
      const initial = await readOriginal();
      const checks = await page.evaluate(() => {
        const results = {};
        for (const panel of document.querySelectorAll(".rule-demo:not([hidden])")) {
          const kind = panel.dataset.demo;
          const select = (key, value) => panel.querySelector(`[data-param="${key}"][data-value="${value}"]`).click();
          const value = () => panel.querySelector(".demo-result strong").textContent.replace(/\s/g, "");
          const start = value();
          const values = [];
          if (kind === "slip") {
            select("faces", 1);
            values.push(value());
          } else if (kind === "bolts") {
            for (const faces of [1, 2]) for (const period of ["long", "short"]) {
              select("faces", faces);
              select("period", period);
              values.push(value());
            }
          } else if (kind === "edge-min") {
            const input = panel.querySelector("select");
            for (const option of input.options) {
              input.value = option.value;
              input.dispatchEvent(new Event("change"));
              for (const finish of ["cut", "rolled"]) {
                select("finish", finish);
                values.push(value());
              }
            }
          } else {
            const input = panel.querySelector("input");
            for (let n = +input.min; n <= +input.max; n += +input.step) {
              input.value = n;
              input.dispatchEvent(new Event("input"));
              values.push(value());
            }
          }
          const changed = panel.querySelector(".demo-comparison").hidden === false;
          panel.querySelector("[data-demo-reset]").click();
          results[kind] = { values, reset: changed && start === value() &&
            panel.querySelector(".demo-comparison").hidden && panel.querySelector("[data-demo-reset]").disabled };
        }
        return results;
      });
      for (const result of Object.values(checks)) assert.ok(result.reset);
      if (legacy) assert.deepEqual(checks.slip.values, ["0.45"]);
      if (legacy) assert.deepEqual(checks.bolts.values, ["5本以上", "4本以上", "3本以上", "2本以上"]);
      assert.deepEqual(checks["edge-min"].values,
        [22, 18, 28, 22, 34, 26, 38, 28, 44, 32, 49, 36].map(n => n + "mm以上"));
      if (legacy) assert.deepEqual(checks["edge-max"].values,
        Array.from({ length: 39 }, (_, i) => Math.min(72 + 6 * i, 150) + "mm以下"));
      if (legacy) assert.deepEqual(checks.brace.values, ["1.0倍", "1.1倍", "1.2倍", "1.3倍", "1.4倍", "1.5倍", "1.5倍", "1.5倍"]);
      assert.deepEqual(await readOriginal(), initial);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), phone.width);
      await demo(legacy ? "brace" : "edge-min").locator(".demo-drawing button").last().click();
      await page.locator(".image-viewer[open] svg").waitFor();
      await page.locator(".image-viewer header button").click();
      const edge = cards.filter({ has: demo("edge-min") });
      const credit = edge.locator('.lesson-sources a[href="https://source.test/minimum"]');
      await edge.locator(".lesson-sources > summary").click();
      await credit.waitFor();
      await edge.locator(".lesson-images").waitFor({ state: "hidden" });
      assert.equal(await cards.locator(".lesson-images:visible").count(), 0);
      assert.equal(await edge.locator(".explanation-image").count(), 0);
      assert.ok(requests.includes("/minimum"));
      assert.ok(await demo("edge-min").isVisible());
    });

    it(edition + " runs all principle experiments in isolation and leaves answers and storage untouched", async t => {
      const { page, login } = await open(t);
      await page.goto(steelPath + "?view=list&type=principle");
      await login.waitFor();
      const cards = page.locator(".principle-card:visible");
      assert.equal(await cards.count(), legacy ? 104 : 126);
      const experiments = cards.locator(".rule-demo");
      assert.equal(await experiments.count(), legacy ? 6 : 2);
      assert.equal(await experiments.locator("svg").count(), 0);
      const snapshot = () => page.evaluate(() => ({
        answers: [...document.querySelectorAll(".answer-key, [data-answer-result]")].map(el => el.textContent),
        stored: { ...localStorage },
      }));
      await cards.filter({ has: page.locator(".rule-demo") }).locator("[data-answer-disclosure]")
        .evaluateAll(nodes => nodes.forEach(node => { node.open = true; }));
      await page.waitForFunction(count => document.querySelectorAll(".rule-demo .demo-result").length === count, legacy ? 6 : 2);
      const before = await snapshot();
      if (!legacy) {
        const slip = experiments.and(page.locator('[data-demo="slip"]'));
        await slip.locator('[data-param="faces"][data-value="1"]').click();
        assert.equal((await slip.locator(".demo-result strong").textContent()).trim(), "0.45");
        await slip.locator("[data-demo-reset]").click();
      }
      const isolated = experiments.and(page.locator(':not([data-demo="slip"])'));
      const results = await isolated.evaluateAll(panels => panels.map(panel => {
        const result = () => panel.querySelector(".demo-result strong").textContent.replace(/\s/g, "");
        const first = result(), samples = [];
        const read = () => samples.push(result());
        const slider = panel.querySelector("input");
        if (slider) {
          for (let i = +slider.min; i <= +slider.max; i += +slider.step) {
            slider.value = i;
            slider.dispatchEvent(new Event("input"));
            read();
          }
        } else {
          for (const button of panel.querySelectorAll("[data-value]")) {
            button.click();
            read();
          }
        }
        const compared = !panel.querySelector(".demo-comparison").hidden;
        panel.querySelector("[data-demo-reset]").click();
        return { kind: panel.dataset.demo, samples, first, compared, reset: result() === first &&
          panel.querySelector(".demo-comparison").hidden && panel.querySelector("[data-demo-reset]").disabled };
      }));
      const plate = ["10", ["30", "24", "20", "約17.143", "15", "約13.333", "12", "約10.909", "10", "約9.231", "約8.571", "8", "7.5"]];
      const expected = legacy ? {
        "yield-ratio": ["65％", ["65％", "90％"]],
        slenderness: ["100", Array.from({ length: 26 }, (_, i) => String(25 + i * 5))],
        plate,
        uplift: ["10kN", Array.from({ length: 31 }, (_, i) => (30 - i) + "kN")],
        damper: ["7mm", Array.from({ length: 11 }, (_, i) => (10 - i) + "mm")],
      } : { plate };
      assert.deepEqual(results.map(row => row.kind).sort(), [...Object.keys(expected), ...(legacy ? ["plate"] : [])].sort());
      for (const row of results) {
        assert.deepEqual([row.first, row.samples], expected[row.kind], row.kind);
        assert.ok(row.compared && row.reset, row.kind);
      }
      const plates = experiments.and(page.locator('[data-demo="plate"]'));
      await plates.first().locator('button[data-value="6"]').click();
      assert.equal(await plates.first().locator(".demo-result strong").textContent(), "20");
      if (legacy) assert.equal(await plates.last().locator(".demo-result strong").textContent(), "10");
      assert.deepEqual(await snapshot(), before);
    });
  }

  it("compares RC boundary cases without changing answers or saving a trial", async t => {
    const { page, login } = await open(t);
    const current = {
      "rc-order": ["せん断が先", { 1: "同時に到達", 1.2: "曲げが先" }],
      "rc-slab": ["80mm", { 3200: "80mm", 3400: "85mm", 4800: "120mm" }],
      "rc-modulus": ["1.26倍", { 24: "1.00倍", 60: "1.36倍" }],
      "rc-span": ["150kN", { 3: "200kN", 6: "100kN" }],
      "rc-moment": ["324kN・m", { 75: "310.5kN・m", 100: "297kN・m" }],
    };
    const original = {
      ...current,
      "rc-vibration": ["検討が必要", { 149: "検討が必要", 151: "省略できる" }],
      "rc-spacing": ["100mm", { 1000: "100mm", 1001: "150mm" }],
      "rc-pitch": ["220mm", { 480: "240mm", 500: "250mm", 520: "250mm" }],
    };
    const latest = { ...current, "rc-spacing": original["rc-spacing"] };
    await checkRCDemos(page, login, "/chapters/rc/", rc.number.startsWith("K7-R1 ") ? original : latest);
  });

  async function checkRCDemos(page, login, path, expected) {
    await page.goto(path + "?view=list");
    await login.waitFor();
    const demos = page.locator(".principle-card:visible .rule-demo");
    const count = Object.keys(expected).length;
    assert.equal(await demos.count(), count);
    assert.equal(await demos.locator("svg").count(), 0);
    await demos.evaluateAll(nodes => nodes.forEach(node => node.closest("[data-answer-disclosure]").open = true));
    await page.waitForFunction(n => document.querySelectorAll(".rule-demo .demo-result").length === n, count);
    const results = await demos.evaluateAll((panels, expected) => {
      const snapshot = () => JSON.stringify([
        [...document.querySelectorAll(".answer-key, [data-answer-result]")].map(node => node.textContent),
        { ...localStorage },
      ]);
      const before = snapshot();
      const cases = {};
      for (const panel of panels) {
        const result = () => panel.querySelector(".demo-result strong").textContent.replace(/\s/g, "");
        const name = panel.dataset.demo;
        const first = result(), samples = {};
        for (const value of Object.keys(expected[name][1])) {
          panel.querySelector(`[data-value="${value}"]`).click();
          samples[value] = result();
          if (panel.querySelector(".demo-comparison").hidden) throw Error(name);
        }
        panel.querySelector("[data-demo-reset]").click();
        if (result() !== first || !panel.querySelector(".demo-comparison").hidden) throw Error(name);
        cases[name] = [first, samples];
      }
      return { cases, unchanged: snapshot() === before };
    }, expected);
    assert.deepEqual(results.cases, expected);
    assert.ok(results.unchanged);
  }

  async function checkImagePinch(page, dialog) {
    const image = dialog.locator("img");
    const stage = dialog.locator(".image-stage");
    await image.evaluate(img => img.decode());
    const original = await image.boundingBox();
    const scales = await stage.evaluate(stage => {
      const box = stage.getBoundingClientRect();
      const picture = stage.querySelector("img");
      const width = picture.getBoundingClientRect().width;
      const pair = (type, gap) => {
        for (const side of [-1, 1]) {
          stage.dispatchEvent(new PointerEvent(type, {
            pointerType: "touch", pointerId: side + 2,
            clientX: box.left + box.width * 0.8, clientY: box.top + box.height / 2 + side * gap / 2,
          }));
        }
        return Math.round(picture.getBoundingClientRect().width / width * 100);
      };
      // Synthetic pointers have no native capture. Keep both fingers down through each reversal.
      stage.setPointerCapture = () => {};
      try {
        pair("pointerdown", 160);
        const inward = [24, 160].map(gap => pair("pointermove", gap));
        pair("pointerup", 160);
        pair("pointerdown", 40);
        const outward = [80, 280, 80, 40, 60].map(gap => pair("pointermove", gap));
        pair("pointerup", 60);
        return [...inward, ...outward];
      } finally {
        delete stage.setPointerCapture;
      }
    });
    assert.deepEqual(scales, [100, 100, 200, 600, 200, 100, 150]);
    // A blank image can still have the right bounds. Check the rendered green area at 150%.
    const screenshot = await stage.screenshot();
    const pixel = await page.evaluate(async src => {
      const snapshot = new Image();
      snapshot.src = src;
      await snapshot.decode();
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.drawImage(snapshot, -snapshot.width / 2, -snapshot.height / 2);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    }, "data:image/png;base64," + screenshot.toString("base64"));
    assert.deepEqual(pixel, [0, 255, 0, 255]);
    await dialog.getByLabel("全体を表示").tap();
    assert.deepEqual(await image.boundingBox(), original);
  }

  it("pairs each reference with its own caption above it and lists both credits in order", async t => {
    const { page, login } = await open(t);
    await page.route("https://image.test/*", route => route.fulfill({
      contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="160"/>',
    }));
    await page.goto("/chapters/rc/#structure.rc.beam-flexure-shear");
    await login.waitFor();
    const card = page.locator('[data-study-id="structure.rc.beam-flexure-shear"]');
    await card.locator("[data-answer-disclosure] > summary").click();
    const frames = card.locator(".lesson-images figure");
    await frames.nth(1).scrollIntoViewIfNeeded();
    await page.waitForFunction(() => [...document.querySelectorAll(".lesson-images img")]
      .filter(img => img.naturalWidth > 0).length === 2);
    for (const frame of await frames.all()) {
      const caption = frame.locator("figcaption");
      const image = frame.locator("img");
      assert.equal(await caption.textContent(), await image.getAttribute("alt"));
      const point = await caption.boundingBox();
      assert.ok(point.y + point.height <= (await image.boundingBox()).y);
      assert.equal(await frame.locator("button").count(), 1);
    }
    await card.locator(".lesson-images > summary").click();
    await card.locator(".lesson-sources > summary").click();
    const credits = card.locator(".lesson-sources .image-sources a:visible");
    assert.deepEqual(await credits.evaluateAll(links => links.map(link => link.href)),
      ["https://source.test/beam", "https://source.test/other"]);
    assert.ok(await card.evaluate(el => el.scrollWidth <= el.clientWidth));
  });

  it("shows images below the explanation text, supports pinching and keeps sources on failure", async (t) => {
    const { context, page, login, requests } = await open(t);
    const path = "/api/v1/explanation-images/rc";
    let sentReferrer;
    await context.route("https://image.test/beam", route => {
      sentReferrer = route.request().headers().referer;
      return route.fulfill({ contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200" viewBox="0 0 400 200">' +
          '<rect x="100" width="200" height="200" fill="lime"/></svg>' });
    });
    await page.goto("/chapters/rc/#structure.rc.beam-flexure-shear");
    await login.waitFor();
    const card = page.locator('[data-study-id="structure.rc.beam-flexure-shear"]');
    await card.waitFor();
    assert.ok(!requests.includes(path));
    assert.equal(await card.locator("figure.explanation-image").count(), 0);
    const eye = card.locator("[data-answer-disclosure] > summary");
    await eye.evaluate(button => button.scrollIntoView({ block: "center", behavior: "instant" }));
    const [metadata] = await Promise.all([page.waitForResponse(path), eye.click()]);
    assert.equal(metadata.status(), 200);
    assert.ok(await card.locator("[data-answer-disclosure][open]").isVisible());
    const reference = card.locator(".lesson-images");
    await reference.waitFor();
    if (!await reference.evaluate(node => node.open)) {
      assert.equal(await reference.locator("img").count(), 0);
      await reference.locator("summary").click();
    }
    // The lazy image can have zero height until its caption enters the viewport.
    const figure = reference.locator(".explanation-image").first();
    await figure.scrollIntoViewIfNeeded();
    const image = figure.locator("img");
    await image.waitFor();
    const explanation = await card.locator(".three-point").boundingBox();
    assert.ok(explanation.y + explanation.height <= (await image.boundingBox()).y);
    await card.locator(".lesson-sources > summary").click();
    const credits = card.locator(".lesson-sources .image-sources a");
    await credits.nth(1).waitFor();
    await reference.locator('img[alt="表示できない図"]').waitFor({ state: "detached" });
    assert.equal(await reference.locator("figure").count(), 1);
    assert.deepEqual(await credits.evaluateAll(links => links.map(link => link.href)),
      ["https://source.test/beam", "https://source.test/other"]);
    assert.deepEqual(await credits.allTextContents(), ["参考画像1　source.test ↗", "参考画像2　source.test ↗"]);
    assert.equal(await image.getAttribute("alt"), "梁端のひび割れを確認。");
    await image.tap();
    const dialog = page.locator(".image-viewer[open]");
    await checkImagePinch(page, dialog);
    await dialog.getByLabel("拡大").tap();
    assert.equal(await dialog.getByLabel("全体を表示").textContent(), "150%");
    await dialog.getByLabel("閉じる").tap();
    await dialog.waitFor({ state: "detached" });
    assert.equal(sentReferrer, undefined);
    assert.ok(await card.locator(".three-point").isVisible());
    await eye.click();
    await eye.click();
    await image.waitFor();
    assert.equal(await credits.count(), 2);
    assert.equal(requests.filter(p => p === path).length, 1);
  });

  it("filters by subtopic and zooms an inline diagram without loading explanation images", async (t) => {
    const { page, login, requests } = await open(t);
    await page.goto("/chapters/steel/");
    await login.waitFor();
    await page.locator("#filter-title").click();
    const topic = page.locator("#subtopic-filter");
    const [value] = await topic.selectOption({ index: 1 });
    await page.locator("#to-results").click();
    const visible = page.locator(".principle-card:visible");
    const count = await visible.count();
    assert.ok(count > 0 && count < await page.locator(".principle-card").count());
    assert.equal(await page.locator("#visible-count").textContent(), String(count));
    assert.ok(await visible.evaluateAll((cards, scope) =>
      cards.every(card => "subtopic-" + card.dataset.section === scope), value));
    await page.locator("#change-filters").click();
    assert.equal(await topic.inputValue(), value);
    await page.locator("#reset-filters").click();
    assert.equal(await topic.inputValue(), "");
    const zoom = page.locator(".question-figure .figure-zoom").first();
    await zoom.click();
    const dialog = page.locator(".image-viewer[open]");
    await dialog.locator("svg").waitFor();
    await dialog.getByLabel("拡大").click();
    assert.equal(await dialog.getByLabel("全体を表示").textContent(), "150%");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    assert.ok(!requests.some(path => path.startsWith("/api/v1/explanation-images/")));
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      const card = visible.first();
      const a = await card.locator('[data-answer-choice="A"]').boundingBox();
      const b = await card.locator('[data-answer-choice="B"]').boundingBox();
      assert.ok(a.height >= 44 && b.height >= 44 && a.y + a.height <= b.y + 1);
      assert.equal(a.width, b.width);
      assert.ok(a.width >= (await card.boundingBox()).width - 2);
    }
    const supplement = visible.filter({ has: page.locator(".practice-figure") }).first();
    await supplement.locator("[data-answer-disclosure] > summary").click();
    await supplement.locator(".practice-panel > summary").first().click();
    await supplement.locator(".practice-figure .figure-zoom").first().click();
    const title = await supplement.locator(".practice-figure title").first().textContent();
    assert.equal(await dialog.locator("svg").getAttribute("aria-label"), title);
    assert.equal(await dialog.locator("svg [id]").count(), 0);
    await dialog.getByLabel("閉じる").click();
  });

  it("serves the manifest and icons and recovers Google sign-in manually and automatically", async (t) => {
    const { page, blocked, retry, login, synced } = await open(t);
    blocked.add("/api/v1/auth-config");
    await page.goto("/");
    const manifest = await page.request.get("/manifest.webmanifest");
    assert.ok(manifest.ok());
    assert.match(manifest.headers()["content-type"], /manifest\+json/);
    for (const icon of [...(await manifest.json()).icons, { src: "/apple-touch-icon.png" }]) {
      const image = await page.request.get(icon.src);
      assert.ok(image.ok());
      assert.match(image.headers()["content-type"], /image\/png/);
    }
    await retry.waitFor();
    blocked.clear();
    blocked.add("/gsi/client");
    await retry.click();
    await retry.waitFor();
    blocked.clear();
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await login.click();
    await synced();
    assert.ok(await retry.isHidden());
  });

  it("recovers from a missing app module and a missing chapter module without a reload loop", async (t) => {
    const { page, retry, login, blocked, requests } = await open(t);
    blocked.add("/assets/steel-store.js");
    await page.goto("/");
    await retry.waitFor({ timeout: 4000 });
    blocked.clear();
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await login.waitFor();
    blocked.add("/assets/study-ui.js");
    await page.goto("/chapters/rc/");
    await retry.waitFor();
    await page.waitForFunction(() => performance.getEntriesByType("navigation")[0]?.type === "reload");
    await retry.waitFor();
    assert.equal(requests.filter((p) => p === "/chapters/rc/").length, 2);
    blocked.clear();
    await retry.click();
    await login.waitFor();
    await page.locator("#study-start").waitFor();
  });

  it("follows system appearance until overridden and shares the preference across pages", async (t) => {
    const { page, login } = await open(t);
    const gear = page.getByRole("button", { name: "設定", exact: true });
    const dialog = page.getByRole("dialog", { name: "設定" });
    const theme = value => page.locator(`html[data-theme="${value}"]`).waitFor();
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    await login.waitFor();
    await theme("dark");
    await gear.click();
    assert.equal(await dialog.locator('[aria-pressed="true"]').textContent(), "自動");
    await page.emulateMedia({ colorScheme: "light" });
    await theme("light");
    await dialog.getByRole("button", { name: "ダーク" }).click();
    await theme("dark");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    for (const path of ["/chapters/rc/", "/favorites/", "/research/", "/history-transfer/"]) {
      await page.goto(path);
      await theme("dark");
      await gear.waitFor();
      assert.equal(await page.locator(".site-header").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(34, 36, 40)");
      assert.equal(await page.locator('meta[name="theme-color"]').getAttribute("content"), "#222428");
    }
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator("body").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(255, 255, 255)");
    await page.emulateMedia({ media: "screen", colorScheme: "dark" });
    await gear.click();
    await dialog.getByRole("button", { name: "ライト" }).click();
    await page.reload();
    await theme("light");
    await gear.click();
    await dialog.getByRole("button", { name: "自動" }).click();
    await theme("dark");
    await dialog.getByRole("button", { name: "閉じる" }).click();
    assert.equal(await page.evaluate(() => localStorage.getItem("architect-appearance:v1")), null);
  });

  it("distinguishes the four question priorities in both themes", async (t) => {
    const { page, login } = await open(t);
    await page.goto("/chapters/rc/");
    await login.waitFor();
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      await page.locator(`html[data-theme="${colorScheme}"]`).waitFor();
      const badges = await page.evaluate(() => ["S", "A", "B", "C"].map(rank => {
        const badge = document.querySelector(`[data-learning-priority="${rank}"] .priority-badge`);
        const { color, backgroundColor } = getComputedStyle(badge);
        return { color, backgroundColor };
      }));
      assert.equal(new Set(badges.map(badge => badge.color)).size, 4, colorScheme);
      assert.equal(new Set(badges.map(badge => badge.backgroundColor)).size, 4, colorScheme);
    }
  });

  it("still switches appearance when browser storage is blocked", async (t) => {
    const { page } = await open(t);
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked"); } });
    });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/research/");
    await page.locator(".appearance-button").click();
    await page.locator('[data-mode="dark"]').click();
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    await page.getByText(/設定を保存できない/).waitFor();
  });

  it("keeps settings at the right of the header and opens the introduction below the navigation", async (t) => {
    const { page, login, synced } = await open(t);
    const logout = page.getByRole("button", { name: "ログアウト", exact: true });
    const about = page.locator(".catalog-about > summary");
    await page.goto("/chapters/rc/");
    await login.waitFor();
    const guestIcon = await page.locator(".site-header .appearance-button").boundingBox();
    assert.ok(phone.width - guestIcon.x - guestIcon.width <= 16);
    assert.ok((await about.boundingBox()).x + 44 <= guestIcon.x);
    await login.click();
    for (const chapter of ["rc", "steel"]) {
      if (chapter === "steel") await page.goto("/chapters/steel/");
      await synced();
      await logout.waitFor();
      assert.equal(await page.locator("#steel-account-status").textContent(), "");
      for (const width of [320, 360, 390, 681, 768, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        const fits = await page.locator(".site-header").evaluate(header => {
          const elements = ["h1", ".chapter-back", ".catalog-about > summary", "#steel-logout", ".appearance-button"]
            .map(selector => header.querySelector(selector));
          const boxes = elements.map(el => el.getBoundingClientRect());
          const center = box => box.y + box.height / 2;
          return header.clientHeight <= 60 && elements[0].scrollWidth <= elements[0].clientWidth + 1 &&
            boxes[3].left - boxes[2].right <= parseFloat(getComputedStyle(header).columnGap) + 1 &&
            boxes.every((box, i) => box.left >= 0 && box.right <= innerWidth &&
              Math.abs(center(box) - center(boxes[0])) <= 1 &&
              (!i || (box.height >= 44 && box.width >= 44 && boxes[i - 1].right <= box.left)));
        });
        assert.ok(fits, `${chapter} header at ${width}px`);
      }
      await page.setViewportSize(phone);
      const home = page.locator(".site-header").getByRole("link", { name: "ホームに戻る", exact: true });
      assert.equal((await home.textContent()).trim(), "");
      assert.ok(await home.locator('svg[data-icon="home"]').isVisible());
      assert.equal(await about.getAttribute("aria-label"), "台帳について");
      assert.equal((await about.textContent()).trim(), "");
      assert.ok(await about.locator('svg[data-icon="info"]').isVisible());
      await about.click();
      const content = await page.locator(".catalog-about-content").boundingBox();
      assert.ok(content.width >= phone.width - 32 && content.y >= 44);
      await about.press("Enter");
      assert.ok(await page.locator(".catalog-about-content").isHidden());
    }
    await logout.click();
    await confirmLogout(page);
    await login.waitFor();
  });

  it("keeps the session until logout is confirmed from the header or study menu", async t => {
    const { page, login, synced, requests } = await open(t);
    await page.goto("/");
    await login.click();
    await synced();
    requests.length = 0;
    const logout = page.locator("#steel-logout");
    const dialog = logoutDialog(page);
    const cancel = dialog.getByRole("button", { name: "キャンセル" });
    await logout.click();
    assert.ok(await cancel.evaluate(button => button === document.activeElement));
    await cancel.click();
    await dialog.waitFor({ state: "hidden" });
    await logout.click();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await logout.click();
    await page.touchscreen.tap(5, 5);
    await dialog.waitFor({ state: "hidden" });
    assert.ok(await page.locator("#overall-progress").isVisible());

    await page.goto("/chapters/rc/");
    await synced();
    await page.locator("#study-start").click();
    const menu = page.locator("#study-session-menu > summary");
    await menu.click();
    await logout.click();
    await cancel.click();
    assert.ok(await page.locator("#study-session").isVisible());
    assert.ok(await logout.isHidden());
    assert.equal(await page.evaluate(() => localStorage.getItem("architect-steel-logout-pending")), null);
    assert.ok(!requests.includes("/api/v1/auth/session"));

    await menu.click();
    await logout.click();
    const cleared = page.waitForResponse(res => res.request().method() === "DELETE" && res.url().endsWith("/auth/session"));
    await confirmLogout(page);
    assert.ok((await cleared).ok());
    await login.waitFor();
    assert.equal(requests.filter(path => path === "/api/v1/auth/session").length, 1);
  });

  it("keeps the retry button tappable at 449, 450, 451px and in landscape", async (t) => {
    const { page, retry, login, blocked } = await open(t);
    blocked.add(state);
    await page.goto("/chapters/rc/");
    await retry.waitFor();
    await login.waitFor();
    await page.locator("#study-start").click();
    await page.locator("#steel-account-status:not(:empty)").waitFor();
    for (const width of [449, 450, 451, 844]) {
      await page.setViewportSize({ width, height: width === 844 ? 390 : 844 });
      assert.ok(await retry.evaluate((button) => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return [1, height / 2, height - 1].every((offset) =>
          button.contains(document.elementFromPoint(x + width / 2, y + offset)));
      }), "Retry is covered at " + width);
    }
  });

  it("retries a late startup failure and avoids a second full read on successful recovery", async (t) => {
    const { page, context, requests, retry, login, synced, blocked } = await open(t);
    await page.goto("/");
    await login.click();
    await synced();
    const failure = Promise.withResolvers();
    const started = Promise.withResolvers();
    await page.route("**" + state, async (route) => {
      started.resolve();
      await failure.promise;
      await route.abort();
    }, { times: 1 });
    await page.reload();
    await started.promise;
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await context.setOffline(false);
    await page.waitForFunction(() => navigator.onLine);
    failure.resolve();
    await retry.waitFor();
    await synced();
    blocked.add(state);
    await page.reload();
    await retry.waitFor();
    blocked.clear();
    requests.length = 0;
    await retry.click();
    await synced();
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
    assert.equal(requests.filter((path) => path === state).length, 1);
    assert.ok(await login.isHidden() && await retry.isHidden());
  });

  it("shows mastery by chapter and overall, opens multiple levels and holds a newly promoted card until refiltering", async t => {
    const { page, login, synced } = await open(t);
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto("/");
    const panel = page.locator("#overall-mastery");
    assert.ok(await panel.isHidden());
    await login.click();
    await synced();
    assert.equal(await panel.locator("summary strong").innerText(), "平均習熟度 —");
    const seed = await page.evaluate(() => {
      const chapters = JSON.parse(document.querySelector("#chapter-items").textContent);
      const cloud = window.ArchitectSteel;
      const day = cloud.day(new Date(Date.now() - 2 * 86400000));
      const answers = [chapters.rc[0], chapters.steel[0], chapters.rc[1]];
      answers.forEach(({ itemId, revision }, i) => {
        const id = "mastery-" + i;
        cloud.storage.setItem(window.ArchitectAnswerHistory.PREFIX + id, JSON.stringify({
          version: 1, type: "answer", id, itemId, revision, day, at: day + "T01:00:00.000Z",
          offsetMinutes: -540, sessionId: "mock", attemptId: id, correctChoice: "A",
          choice: i === 2 ? "B" : "A", correct: i !== 2, independent: true,
        }));
      });
      return { target: answers[0].itemId, total: Object.values(chapters).flat().length };
    });
    await synced();
    await page.reload();
    await synced();
    assert.equal(await panel.locator("summary strong").innerText(), "平均習熟度 Lv.1.7");
    assert.equal(await panel.locator("[data-measured]").textContent(), `判定済み 3 / ${seed.total}問`);
    assert.equal(await page.locator('[data-chapter-link="rc"] [data-chapter-mastery]').textContent(), "平均習熟度 Lv.1.5");
    assert.equal(await panel.getAttribute("open"), null);
    await panel.locator("summary").click();
    assert.equal(await panel.locator(".mastery-row").count(), 6);
    assert.equal(await panel.locator('[data-level="0"] strong').innerText(), `${seed.total - 3}問`);
    await panel.locator('a[data-level="2"]').click();
    const cards = page.locator(".principle-card:visible");
    const target = page.locator(`[data-study-id="${seed.target}"]`);
    await target.waitFor();
    assert.equal(new URL(page.url()).pathname, "/mastery/");
    assert.equal(await cards.count(), 2);
    const filter = level => page.locator(`#mastery-filter [data-level="${level}"]`);
    assert.equal(await filter(2).getAttribute("aria-pressed"), "true");
    await filter(1).click();
    await cards.nth(2).waitFor();
    assert.equal(new URL(page.url()).searchParams.get("levels"), "1,2");
    await page.locator("#review-filter").selectOption("review");
    await target.waitFor({ state: "hidden" });
    assert.equal(await cards.count(), 1);
    await page.goBack();
    await target.waitFor();
    await page.locator('[data-favorite-chapter="rc"]').click();
    await cards.nth(2).waitFor({ state: "hidden" });
    assert.equal(await cards.count(), 2);
    const grade = async card => {
      const correct = await card.getAttribute("data-correct-choice");
      await card.locator(`[data-answer-choice="${correct}"]`).click();
      await synced();
    };
    await grade(target);
    assert.equal(await target.locator(".mastery-badge").innerText(), "Lv.2 → Lv.3 定着中");
    assert.ok(await target.locator("[data-recall-rating]").isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await filter(2).click();
    await target.waitFor({ state: "hidden" });
    assert.equal(await cards.count(), 1);
    await page.goto("/chapters/rc/");
    await synced();
    await page.locator("#study-mastery summary").click();
    await page.locator('#study-mastery [data-level="1"]').click();
    assert.equal(await cards.count(), 1);
    assert.equal(await filter(1).getAttribute("aria-pressed"), "true");
    await filter(3).click();
    assert.equal(await cards.count(), 2);
    await page.locator("#review-filter").selectOption("review");
    assert.equal(await cards.count(), 1);
    await grade(cards.first());
    assert.equal(await cards.first().locator(".mastery-badge").innerText(), "Lv.1 → Lv.2 定着し始め");
    assert.ok(await cards.first().locator("[data-recall-rating]").isVisible());
    await filter(3).click();
    assert.equal(await cards.count(), 0);
    await page.locator("#reset-filters").click();
    assert.equal(await page.locator('#mastery-filter [aria-pressed="true"]').count(), 0);
    assert.ok(await cards.count() > 2);
  });

  it("records only answer bodies that enter the viewport after bulk opening a set", async t => {
    const { page, login, synced } = await open(t);
    await page.goto("/chapters/rc/");
    await login.click();
    await synced();
    await page.locator("#study-start").click();
    const cards = page.locator("#study-card-list > .principle-card:visible");
    await cards.nth(9).waitFor();
    await page.setViewportSize({ width: 390, height: 320 });
    const ids = await cards.evaluateAll(nodes => nodes.map(node => node.dataset.studyId));
    const toggle = page.locator("#study-toggle-answers");
    const bringIntoView = locator => locator.evaluate(node => {
      scrollBy({ top: node.getBoundingClientRect().top - 120, behavior: "instant" });
    });
    const waitForView = itemId => page.waitForFunction(id => window.ArchitectCatalog.readEvents()
      .some(event => event.type === "view" && event.itemId === id), itemId);
    const views = () => page.evaluate(() => window.ArchitectCatalog.readEvents()
      .filter(event => event.type === "view").map(event => event.itemId));

    await bringIntoView(cards.first().locator("[data-answer-disclosure] summary").first());
    await toggle.click();
    assert.equal(await cards.locator("[data-answer-disclosure][open]").count(), 10);
    await waitForView(ids[0]);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    assert.deepEqual(await views(), [ids[0]]);

    // Neither the top padding nor a note below text covered by the toolbar is an answer.
    await cards.nth(1).locator(".answer-content").evaluate(node => {
      scrollBy({ top: node.getBoundingClientRect().top - innerHeight + 4, behavior: "instant" });
    });
    assert.ok(await cards.nth(1).locator(".answer-key").evaluate(node => node.getBoundingClientRect().top >= innerHeight));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await cards.nth(2).locator(".three-point").evaluate(node => {
      const toolbar = document.getElementById("study-session").getBoundingClientRect();
      scrollBy({ top: node.getBoundingClientRect().bottom - toolbar.bottom + 2, behavior: "instant" });
    });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    assert.deepEqual(await views(), [ids[0]]);

    // Jump straight to the explanation text, then bring just the next question into view.
    await bringIntoView(cards.nth(3).locator(".three-point"));
    await waitForView(ids[3]);
    const unseen = cards.nth(4);
    const choice = unseen.locator('[data-answer-choice="A"]');
    await bringIntoView(choice);
    assert.ok(await unseen.locator(".answer-content").evaluate(node => node.getBoundingClientRect().top >= innerHeight));
    await choice.click();
    await toggle.click();
    await cards.first().locator('[data-answer-choice="A"]').click();
    await synced();
    assert.deepEqual(await views(), [ids[0], ids[3]]);
    const answers = await page.evaluate(() => window.ArchitectCatalog.readEvents()
      .filter(event => event.type === "answer").map(event => [event.itemId, event.independent]));
    assert.deepEqual(answers, [[ids[4], true], [ids[0], false]]);
    assert.deepEqual(google.steel.filter(row => row[2] === "view").map(row => row[3]).sort(), [ids[0], ids[3]].sort());
  });

  it("keeps one scored answer when changing the recall rating offline, in a study set and in favorites", async t => {
    const { page, login, synced, context } = await open(t);
    await page.goto("/chapters/rc/");
    await login.click();
    await synced();
    const first = page.locator(".principle-card:visible").first();
    await first.locator("[data-favorite-toggle]").click();
    // Two successes and one miss, due again today. Use the same dates relative to JST in both engines.
    const item = await first.evaluate(card => {
      const { studyId: itemId, questionRevision: revision, correctChoice } = card.dataset;
      const cloud = window.ArchitectSteel;
      for (const age of [15, 13, 2]) {
        const day = cloud.day(new Date(Date.now() - age * 86400000));
        const correct = age !== 2;
        const id = "seed-" + age;
        const choice = correct ? correctChoice : correctChoice === "A" ? "B" : "A";
        cloud.storage.setItem(window.ArchitectAnswerHistory.PREFIX + id, JSON.stringify({
          version: 1, type: "answer", id, itemId, revision, day, at: day + "T03:00:00.000Z",
          offsetMinutes: -540, sessionId: "mock", attemptId: id, correctChoice, choice, correct, independent: true,
        }));
      }
      return { itemId, correctChoice, today: cloud.day(new Date()) };
    });
    await synced();
    await page.reload();
    await synced();
    await page.locator("#study-start").click();
    const card = page.locator(`#study-card-list > [data-study-id="${item.itemId}"]`);
    await card.waitFor();
    await synced();
    const rating = card.locator("[data-recall-rating]");
    const days = card.locator("[data-retention]");
    const choice = card.locator(`[data-answer-choice="${item.correctChoice}"]`);
    const checkFeedback = async (action, maxHeight) => {
      const feedback = await card.locator(".answer-feedback").boundingBox();
      const badge = await card.locator(".mastery-badge").boundingBox();
      const retention = await days.boundingBox();
      const button = await card.locator(action).boundingBox();
      assert.ok(feedback.height <= maxHeight, `Feedback height: ${feedback.height}px`);
      assert.ok(retention.y >= badge.y + badge.height);
      assert.ok(retention.y + retention.height <= feedback.y + feedback.height);
      assert.ok(retention.x + retention.width <= button.x && button.height >= 44);
      assert.ok(await days.evaluate(node => node.scrollWidth <= node.clientWidth));
    };
    assert.ok(await rating.isHidden());
    await checkFeedback("[data-answer-skip]", 64);
    assert.match(await days.innerText(), /定着の目安/);
    await context.setOffline(true);
    await choice.click();
    await rating.waitFor();
    assert.equal(await days.locator("[data-before]").textContent(), "約2日 → ");
    assert.equal(await days.locator("[data-after]").textContent(), "約5日");
    assert.deepEqual(await rating.locator("small").allTextContents(), ["明日", "4日後", "5日後", "8日後"]);
    assert.equal(await rating.locator('[aria-pressed="true"]').getAttribute("data-rating"), "3");
    const next = n => new Date(Date.parse(item.today) + n * 86400000).toISOString().slice(0, 10);
    for (const [width, value, interval] of [[320, 1, 1], [390, 2, 4], [768, 4, 8], [390, 3, 5]]) {
      await page.setViewportSize({width, height: 844});
      const button = rating.locator(`[data-rating="${value}"]`);
      await button.click();
      assert.equal(await button.getAttribute("aria-pressed"), "true");
      assert.equal(await days.locator("time").getAttribute("datetime"), next(interval));
      // A long date can wrap below the comparison on the narrowest phones.
      await checkFeedback("[data-answer-retry]", width === 320 ? 82 : 64);
      const buttons = await rating.locator("[data-rating]").evaluateAll(nodes =>
        nodes.map(node => node.getBoundingClientRect().toJSON()));
      assert.equal(buttons.length, 4);
      assert.ok(buttons.every(rect => rect.top === buttons[0].top && rect.width >= 44 && rect.height >= 44));
      const heading = await rating.locator(".rating-heading").boundingBox();
      assert.ok(heading.x + heading.width <= buttons[0].left && heading.y < buttons[0].bottom);
      assert.ok((await rating.boundingBox()).height <= 64, `Compact rating row at ${width}px`);
      if (width === 320) {
        assert.equal(await days.locator(".retention-label").innerText(), "定着");
        assert.equal(await days.locator("[data-before]").textContent(), "約2日 → ");
        assert.deepEqual(await rating.locator("button span:visible").allTextContents(), ["勘だった", "迷った", "解けた", "余裕"]);
      }
      if (value === 2) assert.match(await card.locator("[data-answer-history-list]").textContent(), /手応え：迷って解けた/);
      assert.ok(await card.evaluate(node => node.scrollWidth <= node.clientWidth));
      assert.equal(await page.locator("#study-set-progress").evaluate(node => node.value), 1);
      const level = value === 1 ? 1 : value === 4 ? 3 : 2;
      assert.equal(await card.locator(".mastery-badge").getAttribute("data-level"), String(level));
      const outcome = await card.locator("[data-answer-result]").textContent();
      assert.ok(outcome.startsWith("正解 ") && !outcome.includes("要復習"));
      assert.equal(outcome.includes("→"), level !== 2);
      assert.match(await card.locator("[data-answer-status-details]").textContent(), /要復習/);
    }
    await rating.locator('[data-rating="1"]').click();
    assert.equal(await days.locator("[data-after]").textContent(), "1日未満");
    await context.setOffline(false);
    await synced();
    await page.goto("/favorites/");
    await first.waitFor();
    await first.locator("[data-answer-disclosure] > summary").click();
    const selected = first.locator('[data-recall-rating] [aria-pressed="true"]');
    assert.equal(await selected.getAttribute("data-rating"), "1");
    assert.match(await first.locator("[data-answer-status-details]").textContent(), /独力正解：0\/2回/);
    assert.match(await first.locator("[data-answer-history-list]").textContent(), /手応え：勘だった/);
    await first.locator('[data-rating="4"]').click();
    await synced();
    await page.reload();
    await first.waitFor();
    assert.equal(await first.locator("[data-retention] time").getAttribute("datetime"), next(8));
    assert.match(await first.locator("[data-answer-status-details]").textContent(), /独力正解：1\/2回/);
    await first.locator(`[data-answer-choice="${item.correctChoice}"]`).click();
    assert.ok(await first.locator("[data-recall-rating]").isHidden());
    assert.match(await first.locator("[data-answer-result]").innerText(), /同日の練習/);
    assert.equal(await first.locator("[data-retention] time").getAttribute("datetime"), next(8));
    await synced();
    const rows = google.steel.filter(row => row[3] === item.itemId);
    assert.equal(rows.filter(row => row[2] === "answer").length, 5);
    assert.equal(rows.filter(row => row[2] === "rating").length, 6);
    await page.goto("/chapters/rc/");
    await synced();
    const fresh = page.locator(".principle-card:visible").nth(1);
    const correct = await fresh.getAttribute("data-correct-choice");
    await fresh.locator(`[data-answer-choice="${correct}"]`).click();
    assert.equal(await fresh.locator("[data-retention] [data-before]").textContent(), "");
    assert.equal(await fresh.locator("[data-retention] [data-after]").textContent(), "約2日");
    await fresh.locator('[data-rating="1"]').click();
    assert.equal(await fresh.locator("[data-answer-result]").textContent(), "正解 Lv.0 → Lv.1 学習開始");
    assert.match(await fresh.locator("[data-answer-status-details]").textContent(), /要復習/);
    await synced();
    await page.locator("#steel-logout").click();
    await confirmLogout(page);
    await login.waitFor();
    assert.equal(await page.locator("[data-rating], [data-recall-rating][data-answer-id], [data-retention] time[datetime]").count(), 0);
    assert.ok(await fresh.locator("[data-retention]").isHidden());
    assert.equal(await fresh.locator("[data-retention] [data-after]").textContent(), "");
  });

  it("syncs one offline answer and preserves the draft and scroll through theme changes and recovery", async (t) => {
    const { page, context, login, synced } = await open(t);
    const cards = page.locator("#study-card-list > .principle-card");
    await page.goto("/");
    await login.click();
    await synced();
    await page.locator('[data-chapter-link="steel"]').click();
    await synced();
    await page.locator("#study-start").click();
    await cards.nth(9).waitFor();
    await synced();
    const skip = cards.first().locator("[data-answer-skip]");
    assert.ok((await skip.boundingBox()).height >= 44);
    const before = await cards.first().boundingBox();
    await context.setOffline(true);
    await skip.click();
    await cards.first().locator("[data-answer-disclosure][open]").waitFor();
    assert.ok(Math.abs((await cards.first().boundingBox()).y - before.y) < 1);
    assert.equal(await page.locator("#study-set-progress").evaluate(node => node.value), 1);
    const notice = page.locator("#steel-sync-status");
    await page.getByText(/^未同期 /).waitFor();
    const box = await notice.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const choice = cards.nth(1).locator('[data-answer-choice="A"]');
    await choice.evaluate((el, y) => {
      const rect = el.getBoundingClientRect();
      window.scrollBy({ top: rect.y + rect.height / 2 - y, behavior: "instant" });
    }, y);
    const underneath = await choice.boundingBox();
    assert.ok(underneath.y < y && y < underneath.y + underneath.height && underneath.x < x && x < underneath.x + underneath.width);
    await page.touchscreen.tap(x, y);
    await context.setOffline(false);
    await synced();
    const answer = cards.first().locator("[data-answer-disclosure]");
    await answer.getByRole("button", { name: "＋ 理解メモ" }).click();
    const memo = answer.locator("textarea");
    await memo.fill("入力中");
    await memo.evaluate(async (field) => {
      field.blur();
      await new Promise(requestAnimationFrame);
      field.scrollIntoView({ block: "center", behavior: "instant" });
      await new Promise(requestAnimationFrame);
    });
    const readingPosition = await page.evaluate(() => scrollY);
    const gear = await page.locator(".study-session-toolbar .appearance-button").boundingBox();
    assert.ok(readingPosition > 0 && gear.width >= 44 && gear.height >= 44 && gear.x + gear.width <= phone.width);
    await page.touchscreen.tap(gear.x + 22, gear.y + 22);
    await page.locator('[data-mode="dark"]').click();
    await page.locator('.appearance-settings [aria-label="閉じる"]').click();
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    assert.equal(await memo.inputValue(), "入力中");
    assert.equal(await page.locator("#study-set-progress").evaluate(el => el.value), 1);
    assert.ok(Math.abs(await page.evaluate(() => scrollY) - readingPosition) <= 1);
    const refreshed = page.waitForResponse(base + state);
    const scroll = await page.evaluate(() => {
      const y = window.scrollY;
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      window.dispatchEvent(new Event("focus"));
      return y;
    });
    await (await refreshed).finished();
    await synced();
    assert.ok(await answer.evaluate((el) => el.open));
    assert.equal(await memo.inputValue(), "入力中");
    assert.ok(scroll > 0 && Math.abs(await page.evaluate(() => window.scrollY) - scroll) <= 1);
    const answers = await page.evaluate(async (path) => {
      const { operations } = await (await fetch(path)).json();
      return operations.filter(({ key }) => key.startsWith("architect-steel-history:"))
        .map(({ value }) => JSON.parse(value)).filter(({ type }) => type === "answer").map(({ choice }) => choice);
    }, state);
    assert.deepEqual(answers, ["unknown"]);

    const session = await hold(page, "**" + state);
    await page.reload();
    await session.started;
    await expectPending(page);
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    session.release();
    await cards.nth(1).waitFor();
    assert.ok(await page.locator("#study-route-notice").isHidden());
    assert.equal(await page.locator("#study-set-progress").evaluate(node => node.value), 1);
    assert.equal(await cards.nth(1).evaluate(card => card === document.activeElement), true);
    const yAfterReload = (await cards.nth(1).boundingBox()).y;
    assert.ok(yAfterReload >= (await page.locator("#study-session").boundingBox()).height && yAfterReload < phone.height);

    await page.locator("#study-session-menu > summary").tap();
    await page.locator("#study-finish").tap();
    await page.locator("#result-heading").waitFor();
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  });

  it("uses the same cards for cross-chapter favorites and retains a removed card until reopening", async (t) => {
    const { page, login, synced, requests, blocked } = await open(t);
    const entry = page.locator("#study-favorites");
    const count = page.locator("#favorite-count");
    const cards = page.locator(".principle-card:visible");
    const star = "[data-favorite-toggle]";
    const tab = chapter => page.locator(`[data-favorite-chapter="${chapter}"]`);
    await page.goto("/chapters/rc/?view=list&favorite=1");
    await page.waitForURL("**/favorites/?chapter=rc");
    await login.waitFor();
    assert.equal(await cards.count(), 0);
    assert.ok(await tab("rc").isHidden());
    await login.click();
    await synced();
    await page.locator("#empty-state").waitFor();
    assert.equal(await tab("rc").getAttribute("aria-pressed"), "true");
    await page.goto("/chapters/steel/");
    await synced();
    await cards.first().locator(star).click();
    const first = await cards.first().getAttribute("data-study-id");
    assert.equal(await count.textContent(), "（1問）");
    await synced();
    await page.goto("/chapters/rc/");
    await synced();
    assert.equal(await page.locator("#favorite-filter").count(), 0);
    const rc = await cards.first().getAttribute("data-study-id");
    await cards.first().locator(star).click();
    await synced();
    requests.length = 0;
    await entry.click();
    await tab("rc").waitFor();
    await cards.first().waitFor();
    assert.equal(await cards.count(), 1);
    assert.equal(await cards.first().getAttribute("data-study-id"), rc);
    assert.equal(await tab("rc").getAttribute("aria-pressed"), "true");
    assert.equal(requests.filter(path => path === "/chapters/steel/").length, 0);
    assert.equal(await count.textContent(), "（2問）");
    assert.match(await cards.first().locator("[data-principle-link]").getAttribute("href"), /\/chapters\/rc\/#/);
    await cards.first().locator("[data-answer-skip]").click();
    await waitForRCImageFallback(cards.first());
    const memo = cards.first().locator(".understanding-note textarea");
    await cards.first().getByRole("button", { name: "＋ 理解メモ" }).click();
    await memo.fill("保存したメモ");
    await cards.first().getByRole("button", { name: "保存", exact: true }).click();
    await synced();
    assert.ok(requests.includes("/api/v1/explanation-images/rc"));
    await cards.first().getByRole("button", { name: "理解メモを編集" }).click();
    await memo.fill("まだ編集中");
    await cards.first().locator(star).click();
    assert.equal(await count.textContent(), "（1問）");
    assert.equal(await cards.count(), 1);
    assert.equal(await memo.inputValue(), "まだ編集中");
    assert.equal(await cards.first().locator(star).getAttribute("aria-pressed"), "false");
    await cards.first().locator(star).click();
    await synced();
    blocked.add("/chapters/steel/");
    await tab("").click();
    await page.locator("#favorite-retry").waitFor();
    blocked.clear();
    await page.locator("#favorite-retry").click();
    await cards.nth(1).waitFor();
    assert.deepEqual(await cards.evaluateAll(list => list.map(card => card.dataset.studyId)), [rc, first]);
    assert.equal(await memo.inputValue(), "まだ編集中");
    await page.goBack();
    await page.locator('[data-favorite-chapter="rc"][aria-pressed="true"]').waitFor();
    assert.equal(await cards.count(), 1);
    await page.locator(".chapter-back").click();
    await synced();
    assert.equal(await count.textContent(), "（2問）");
    await entry.click();
    await cards.nth(1).waitFor();
    assert.equal(await tab("").getAttribute("aria-pressed"), "true");
    assert.equal(await cards.locator("[data-answer-disclosure][open]").count(), 0);
    await page.locator("#toggle-visible-answers").click();
    assert.equal(await cards.locator("[data-answer-disclosure][open]").count(), 2);
    assert.equal(await memo.inputValue(), "保存したメモ");
    await page.locator("#toggle-visible-answers").click();
    assert.equal(await cards.locator("[data-answer-disclosure][open]").count(), 0);
    await cards.first().locator(star).click();
    await synced();
    assert.equal(await cards.count(), 2);
    await page.reload();
    await cards.first().waitFor();
    assert.equal(await cards.count(), 1);
    assert.equal(await cards.first().getAttribute("data-study-id"), first);
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 840 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Overflow at " + width);
    }
    const ops = await page.evaluate(async () => (await (await fetch("/api/v1/steel/state")).json()).operations);
    const answers = ops.filter(op => op.key.startsWith("architect-steel-history:"))
      .map(op => JSON.parse(op.value)).filter(event => event.type === "answer" && event.itemId === rc);
    assert.deepEqual(answers.map(e => [e.choice, e.independent]), [["unknown", true]]);
    await page.goto("/chapters/rc/");
    await synced();
    assert.match(await page.locator("#study-mix").textContent(), /新規10問/);
    assert.equal(await page.locator("#study-remaining").textContent(), "残り9問");
    await entry.click();
    await page.locator("#empty-state").waitFor();
    await tab("").click();
    await cards.first().waitFor();
    await page.locator("#steel-logout").click();
    await confirmLogout(page);
    await login.waitFor();
    assert.equal(await cards.count(), 0);
    assert.equal(await count.textContent(), "");
  });
});
