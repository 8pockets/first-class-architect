// Use a fresh dev:mock journal and serve the Pages build on 8766 under /first-class-architect/.
async (page) => {
  const browser = page.context().browser();
  const worker = "http://127.0.0.1:8765/";
  const pages = "http://127.0.0.1:8766/first-class-architect/";
  const publishedPages = "https://8pockets.github.io/first-class-architect/";
  const google = "https://accounts.google.com/gsi/client";
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const chapter = (view, id) => view.locator(`[data-chapter-link="${id}"]`);
  const active = (view) => view.locator("#study-card-list > .principle-card");
  const latestSet = (view) => new URL(view.url()).searchParams.get("set");
  const synced = (view) => view.getByText("Sheetsと同期済み", { exact: true }).waitFor({ state: "attached" });
  const noOverflow = (view) => view.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  const errors = [];

  async function expectText(locator, expected) {
    await locator.getByText(expected, { exact: true }).waitFor();
  }

  async function expectProgress(container, all, important) {
    for (const [key, [value, max]] of [["all", all], ["important", important]]) {
      const row = container.locator(`[data-${key}]`);
      await row.locator("progress").waitFor();
      const actual = await row.locator("progress").evaluate(bar => bar.value + "/" + bar.max);
      check(actual === value + "/" + max, `Unexpected ${key} progress ${actual}, expected ${value}/${max}`);
      check(await row.locator("strong").textContent() === String(value)
        && await row.locator("[data-total]").textContent() === String(max), "Progress label and bar disagree");
    }
  }

  async function returnToChapters(view) {
    await view.locator("#study-session-menu > summary").click();
    await view.getByRole("link", { name: "ホームに戻る", exact: true }).click();
    await view.locator("#chapter-list").waitFor();
  }

  async function device(base, width) {
    const context = await browser.newContext({ viewport: { width, height: 870 }, timezoneId: "Asia/Tokyo" });
    context.setDefaultTimeout(12000);
    await context.route("**/*", async (route) => {
      const url = route.request().url();
      if (url === google && base === worker) {
        await route.fulfill({ response: await route.fetch({ url: "http://127.0.0.1:8767/gsi/client" }) });
      } else if (url.startsWith(base)) {
        if (base === worker) {
          await route.continue();
          return;
        }
        const response = await route.fetch();
        if (response.headers()["content-type"]?.includes("text/html")) {
          await route.fulfill({ response, body: (await response.text()).replaceAll(publishedPages, pages) });
        } else await route.fulfill({ response });
      } else await route.abort();
    });
    await context.addInitScript(() => {
      const NativeDate = Date;
      const testTime = () => Number(sessionStorage.getItem("chapter-test-clock")) || NativeDate.now();
      window.Date = class extends NativeDate {
        constructor(...args) { super(...(args.length ? args : [testTime()])); }
        static now() { return testTime(); }
      };
    });
    const view = await context.newPage();
    view.on("pageerror", (error) => errors.push(error.message));
    return { context, view };
  }

  const cloud = await device(worker, 320);
  const local = await device(pages, 1280);
  try {
    const phone = cloud.view;
    await phone.goto(worker);
    await phone.locator("#chapter-list").waitFor();
    const chapterOrder = await phone.locator("[data-chapter-link]").evaluateAll(links =>
      links.map(link => link.querySelector(".chapter-number").textContent + "-" + link.dataset.chapterLink));
    check(chapterOrder.join() === "04-loads,05-planning,06-steel,07-rc,10-timber,11-soil,12-foundation", "Unexpected textbook order");
    await expectText(chapter(phone, "steel"), "全171問");
    await expectText(chapter(phone, "rc"), "全177問");
    await expectText(chapter(phone, "timber"), "全63問");
    await expectText(chapter(phone, "loads"), "全146問");
    await expectText(chapter(phone, "planning"), "全125問");
    await expectText(chapter(phone, "soil"), "全85問");
    await expectText(chapter(phone, "foundation"), "全65問");
    check(await noOverflow(phone), "Chapter TOP overflowed on a 320 px viewport");
    check(await phone.locator("[data-chapter-progress]:visible").count() === 0, "Private progress is visible to a guest");
    check(await phone.locator("#overall-progress").isHidden(), "Guest saw overall progress");

    await phone.getByRole("button", { name: "モックでログイン" }).click();
    await synced(phone);
    check(await phone.locator("#steel-transfer").count() === 0, "Home still has transfer controls");
    await expectText(chapter(phone, "steel").locator("[data-chapter-started]"), "0");
    await expectProgress(phone.locator("#overall-progress"), [0, 832], [0, 390]);
    await expectProgress(chapter(phone, "steel"), [0, 171], [0, 90]);
    await expectProgress(chapter(phone, "rc"), [0, 177], [0, 87]);
    await expectProgress(chapter(phone, "timber"), [0, 63], [0, 26]);
    await expectProgress(chapter(phone, "loads"), [0, 146], [0, 74]);
    await expectProgress(chapter(phone, "planning"), [0, 125], [0, 47]);
    await expectProgress(chapter(phone, "soil"), [0, 85], [0, 34]);
    await expectProgress(chapter(phone, "foundation"), [0, 65], [0, 32]);
    check(await noOverflow(phone), "Signed-in progress overflowed at 320px");
    await chapter(phone, "steel").click();
    await synced(phone);
    await expectProgress(phone.locator("#study-progress"), [0, 171], [0, 90]);
    check(await phone.locator("#study-tier").inputValue() === "3", "First steel visit did not use all tiers");
    check(await phone.locator("#study-tier").evaluate(el => el.getBoundingClientRect().height >= 44),
      "Study scope lost its tap area");
    check(await phone.locator("#steel-transfer, .study-history-controls").count() === 0, "Chapter still has management controls");
    const homeLink = phone.getByRole("link", { name: "ホームに戻る", exact: true });
    check(await homeLink.evaluate((link) => getComputedStyle(link).color === getComputedStyle(link.closest("header")).color
      && link.getBoundingClientRect().height >= 44), "Home link lost header contrast or tap area");
    await homeLink.click();
    await phone.locator("#chapter-list").waitFor();
    await chapter(phone, "steel").click();
    await phone.locator("#study-start").click();
    await active(phone).nth(9).waitFor();
    const firstSet = latestSet(phone);
    const firstSteelId = await active(phone).first().getAttribute("data-study-id");
    await expectText(phone.locator("#study-session-mix"), "復習0問・新規10問");
    check(await active(phone).evaluateAll(cards => cards.every((card, index) =>
      Number(card.dataset.planOrder) === index + 1 && !card.dataset.manualOnly)), "Unexpected steel opening order");
    await active(phone).first().locator("[data-answer-skip]").click();
    await synced(phone);
    await returnToChapters(phone);
    await expectText(chapter(phone, "steel").locator("[data-chapter-started]"), "1");
    await expectProgress(phone.locator("#overall-progress"), [1, 832], [0, 390]);

    await chapter(phone, "rc").click();
    await synced(phone);
    await phone.getByRole("button", { name: "10問を始める", exact: true }).waitFor();
    const rcCards = phone.locator(".principle-card[data-study-id^='structure.rc.']");
    check(await rcCards.count() === 177, "Incomplete RC chapter");
    for (const id of ["slab-diaphragm-stiffness", "slab-thickness-short-span", "cantilever-slab-support-thickness",
      "beam-shear-span-allowance", "v3-wall-short-shear"]) {
      check(await rcCards.and(phone.locator(`[data-study-id="structure.rc.${id}"]`)).count() === 1,
        `Missing or duplicated RC question: ${id}`);
    }
    check(await phone.locator("#study-tier").inputValue() === "3", "First RC visit did not use all tiers");
    await phone.locator("#study-tier").selectOption("2");
    await expectProgress(phone.locator("#study-progress"), [0, 177], [0, 87]);
    await expectText(phone.locator("#study-mix"), "復習0問・新規10問");
    await phone.locator("#study-start").click();
    await active(phone).nth(9).waitFor();
    check(await active(phone).count() === 10, "RC did not start a ten-question set");
    check(await active(phone).evaluateAll(cards => cards.every(card =>
      card.dataset.studyId.startsWith("structure.rc.") && Number(card.dataset.coverageTier) <= 2)),
      "RC study set includes another chapter or advanced material");
    check(await noOverflow(phone), "RC questions overflowed on a 320 px viewport");
    const rcOrder = await phone.evaluate(() => {
      const items = window.ArchitectCatalog.cards.map(({ dataset: d }) => ({
        itemId: d.studyId, tier: Number(d.coverageTier), order: Number(d.introductionOrder),
        section: d.section, planOrder: Number(d.planOrder), manualOnly: d.manualOnly === "true", learningPriority: d.learningPriority, prerequisites: d.prerequisites.split(" ").filter(Boolean),
      }));
      return window.ArchitectStudySession.newQuestionOrder(items).map(item => item.itemId);
    });
    const span = rcOrder.indexOf("structure.rc.v3-beam-clear-span");
    check(span >= 0 && span < rcOrder.indexOf("structure.rc.beam-shear-reserve"),
      "RC prerequisite was not introduced before the shear reserve question");
    await expectText(phone.locator("#study-session-mix"), "復習0問・新規10問");
    const rcFirstImportant = await active(phone).first().getAttribute("data-learning-priority");
    const rcSet = latestSet(phone);
    check(rcSet && rcSet !== firstSet, "RC reused the steel set identity");
    await returnToChapters(phone);

    await chapter(phone, "steel").click();
    await phone.locator("#study-resume").click();
    await active(phone).nth(9).waitFor();
    check(latestSet(phone) === firstSet, "Opening RC replaced the steel set");
    check(await active(phone).first().getAttribute("data-study-id") === firstSteelId, "Steel order changed on resume");
    await expectText(phone.locator("#study-session-progress"), "1 / 10問");
    const steelPriorities = await active(phone).evaluateAll(cards => cards.map(card => card.dataset.learningPriority));
    for (let index = 1; index < 10; index++) {
      const choice = active(phone).nth(index).locator('[data-answer-choice="A"]');
      await choice.evaluate(button => button.scrollIntoView({ block: "center", behavior: "instant" }));
      await choice.click();
    }
    await returnToChapters(phone);
    await expectText(chapter(phone, "steel").locator("[data-chapter-started]"), "10");
    await expectText(chapter(phone, "steel").locator("[data-chapter-plan]"), "完了 / 全10問");
    check(await chapter(phone, "steel").locator('[data-icon="check"]').isVisible(), "Missing completion mark");
    await chapter(phone, "rc").click();
    await phone.locator("#study-resume").click();
    await active(phone).first().waitFor();
    check(latestSet(phone) === rcSet, "RC could not resume after ten steel answers");
    await active(phone).first().locator("[data-answer-skip]").click();
    await expectText(active(phone).first().locator(".answer-key strong"), "B");
    await active(phone).first().getByRole("button", { name: "＋ 理解メモ" }).click();
    await active(phone).first().getByRole("textbox", { name: "理解メモ" }).fill("引張強度は圧縮強度と比例しない");
    await active(phone).first().getByRole("button", { name: "保存", exact: true }).click();
    await expectText(active(phone).first().locator(".understanding-note"), "引張強度は圧縮強度と比例しない");
    await synced(phone);
    await returnToChapters(phone);
    await expectText(chapter(phone, "rc").locator("[data-chapter-started]"), "1");
    const answeredImportant = [...steelPriorities, rcFirstImportant].filter(level => ["S", "A"].includes(level)).length;
    await expectProgress(phone.locator("#overall-progress"), [11, 832], [answeredImportant, 390]);
    await expectText(chapter(phone, "rc").locator("[data-chapter-plan]"), "残り9問 / 全10問");
    async function checkDemos(id, cases) {
      await phone.goto(worker + "chapters/" + id + "/?view=list");
      await synced(phone);
      const trials = phone.locator(".principle-card:visible .rule-demo");
      check(await trials.count() === cases.length + (id === "loads" ? 1 : 0) && await trials.locator("svg").count() === 0, id + " demos exposed early");
      for (const [name, initial, examples] of cases) {
        const matches = trials.and(phone.locator(`[data-demo="${name}"]`));
        check(await matches.count() === (name === "loads-rt" ? 2 : 1), name + " demo count");
        for (const demo of await matches.all()) {
          await demo.evaluate(el => { el.closest("[data-answer-disclosure]").open = true; });
          const result = demo.locator(".demo-result strong");
          await expectText(result, initial);
          for (const [value, expected] of examples) {
            await demo.locator(`button[data-value="${value}"]`).click();
            await expectText(result, expected);
          }
          await demo.locator("[data-demo-reset]").click();
          await expectText(result, initial);
          check(await demo.locator(".demo-comparison").isHidden(), name + " did not reset");
        }
      }
      check(await noOverflow(phone), id + " demos overflowed at 320px");
    }
    await checkDemos("foundation", [
      ["foundation-soil-spring", "1倍", [[0.5, "1.19倍"], [2, "0.84倍"], [4, "0.71倍"]]],
      ["foundation-rigidity", "1倍", [[0.5, "0.84倍"], [2, "1.19倍"], [4, "1.41倍"]]],
    ]);
    await checkDemos("timber", [
      ["timber-quantity", "1m不足", [[11, "3m不足"], [14, "過不足なし"], [15, "1m余裕"]]],
      ["timber-balance", "満たす", [[0.7, "満たさない"], [0.9, "満たす"], [1.6, "満たす"]]],
    ]);
    await checkDemos("planning", [
      ["planning-limit", "緩和で適合", [[15, "原則以内"], [20, "緩和で適合"], [25, "緩和で適合"], [26, "緩和後も超過"]]],
      ["planning-center", "6m", [[1, "4m"], [1.5, "5.143m"], [2, "6m"], [3, "7.2m"], [4, "8m"]]],
      ["planning-pdelta", "30kN・m", [[0, "0kN・m"], [15, "15kN・m"], [30, "30kN・m"], [60, "60kN・m"]]],
      ["planning-length", "4倍", [[2, "4倍"], [3, "1.778倍"], [4, "1倍"], [8, "0.25倍"]]],
    ]);
    await checkDemos("loads", [
      ["loads-speed", "1.44倍", [[30, "1倍"], [45, "2.25倍"]]],
      ["loads-rt", "0.800", [[0.6, "1.000"], [0.9, "0.950"], [1.6, "0.600"]]],
      ["loads-brace-share", "0.30", [[30, "0.25"], [31, "0.30"], [70, "0.30"], [71, "0.35"]]],
      ["loads-site-gain", "1.875", [[0.4, "1.500"], [0.64, "1.500"], [0.864, "2.025"], [1, "2.025"]]],
      ["loads-depth", "0.0500", [[0, "0.1000"], [10, "0.0750"], [20, "0.0500"], [32, "0.0500"]]],
    ]);
    await phone.goto(worker);
    await synced(phone);
    await chapter(phone, "timber").click();
    await synced(phone);
    await phone.locator("#study-start").click();
    await active(phone).nth(9).waitFor();
    const timberSet = latestSet(phone);
    const timberIds = await active(phone).evaluateAll(cards => cards.map(card => card.dataset.studyId));
    check(timberSet && timberSet !== rcSet && timberSet !== firstSet, "Timber reused a set");
    check(timberIds.length === 10 && timberIds.every(id => id.startsWith("structure.timber.")), "Mixed timber set");
    await active(phone).first().locator('[data-answer-choice="A"]').click();
    await synced(phone);
    check(await noOverflow(phone), "Timber answer overflowed at 320px");
    await returnToChapters(phone);
    const chapterSets = new Map();
    const usedSets = new Set([firstSet, rcSet, timberSet]);
    for (const [id, total, important] of [["loads", 146, 74], ["planning", 125, 47], ["soil", 85, 34], ["foundation", 65, 32]]) {
      await chapter(phone, id).click();
      await synced(phone);
      check(await phone.locator(`.principle-card[data-study-id^='structure.${id}.']`).count() === total,
        "Incomplete " + id + " chapter");
      await phone.locator("#study-start").click();
      await active(phone).nth(9).waitFor();
      const set = latestSet(phone);
      const ids = await active(phone).evaluateAll(cards => cards.map(card => card.dataset.studyId));
      check(set && !usedSets.has(set), id + " reused a set");
      check(ids.length === 10 && ids.every(item => item.startsWith("structure." + id + ".")), "Mixed " + id + " set");
      usedSets.add(set);
      chapterSets.set(id, { set, ids });
      const rank = await active(phone).first().getAttribute("data-learning-priority");
      check(["S", "A", "B", "C"].includes(rank), id + " missing priority");
      await active(phone).first().locator('[data-answer-choice="B"]').click();
      await synced(phone);
      check(await noOverflow(phone), id + " answer overflowed at 320px");
      await returnToChapters(phone);
      await expectProgress(chapter(phone, id), [1, total], [Number(["S", "A"].includes(rank)), important]);
    }
    await chapter(phone, "rc").click();
    await phone.locator("#study-resume").click();
    await active(phone).first().waitFor();
    check(latestSet(phone) === rcSet, "Timber changed the RC set");
    await returnToChapters(phone);
    await chapter(phone, "timber").click();
    await phone.locator("#study-resume").click();
    await active(phone).nth(9).waitFor();
    check(latestSet(phone) === timberSet, "Timber could not resume");
    check(await active(phone).first().getAttribute("data-study-id") === timberIds[0], "Timber order changed");
    await expectText(phone.locator("#study-session-progress"), "1 / 10問");
    await returnToChapters(phone);
    for (const [id, { set, ids }] of chapterSets) {
      await chapter(phone, id).click();
      await phone.locator("#study-resume").click();
      await active(phone).nth(9).waitFor();
      check(latestSet(phone) === set, id + " could not resume");
      const resumedIds = await active(phone).evaluateAll(cards => cards.map(card => card.dataset.studyId));
      check(resumedIds.join() === ids.join(), id + " order changed");
      await expectText(phone.locator("#study-session-progress"), "1 / 10問");
      await returnToChapters(phone);
    }
    await phone.evaluate(() => sessionStorage.setItem("chapter-test-clock", String(Date.now() + 86_400_000)));
    await phone.reload();
    await expectText(chapter(phone, "rc").locator("[data-chapter-plan]"), "残り11問 / 全11問");
    const { operations } = await phone.evaluate(async () => {
      const state = await fetch("/api/v1/steel/state");
      if (!state.ok) throw new Error("Could not inspect the local mock journal: " + state.status);
      return state.json();
    });
    check(operations.some(({ key }) => key === "architect-steel-study-session:v1"), "Missing original steel journal key");
    check(operations.some(({ key }) => key === "architect-structure-study-session:v1:rc"), "Missing RC journal key");
    check(operations.some(({ key }) => key === "architect-structure-study-session:v1:timber"), "Missing timber journal key");
    for (const id of chapterSets.keys()) {
      check(operations.some(({ key }) => key === "architect-structure-study-session:v1:" + id), "Missing " + id + " journal key");
    }
    check(operations.filter(({ key, value }) => key.startsWith("architect-steel-history:") &&
      JSON.parse(value).type === "answer").length === 12 + chapterSets.size, "Answers duplicated or missing");
    await phone.goto(worker + "?view=study&set=" + encodeURIComponent(firstSet));
    await phone.waitForURL(worker + "chapters/steel/?view=study&set=" + encodeURIComponent(firstSet));
    await active(phone).nth(9).waitFor();

    const desktop = local.view;
    await desktop.goto(pages);
    await expectText(chapter(desktop, "rc").locator("[data-chapter-started]"), "0");
    await expectProgress(chapter(desktop, "rc"), [0, 177], [0, 87]);
    check(await noOverflow(desktop), "Chapter TOP overflowed on desktop");
    await chapter(desktop, "rc").click();
    const searchPanel = desktop.getByText("問題を検索・絞り込む", { exact: true });
    await searchPanel.click();
    await desktop.locator("#catalog-search").waitFor();
    const card = desktop.locator('[data-study-id="structure.rc.beam-flexure-shear"]:visible');
    await card.locator("[data-answer-disclosure] > summary").click();
    await desktop.getByRole("link", { name: "ホームに戻る", exact: true }).click();
    await expectText(chapter(desktop, "rc").locator("[data-chapter-started]"), "0");
    await chapter(desktop, "rc").click();
    await searchPanel.click();
    await card.locator('[data-answer-choice="A"]').click();
    await desktop.locator('[data-study-id="structure.rc.slab-thickness-short-span"] [data-answer-skip]').click();
    await expectProgress(desktop.locator("#study-progress"), [2, 177], [1, 87]);
    await desktop.getByRole("link", { name: "ホームに戻る", exact: true }).click();
    await expectProgress(chapter(desktop, "rc"), [2, 177], [1, 87]);
    await expectProgress(desktop.locator("#overall-progress"), [2, 832], [1, 390]);
    await expectText(chapter(desktop, "steel").locator("[data-chapter-started]"), "0");
    // Device-only favorites work under a subdirectory, including pre-timestamp entries.
    await desktop.goto(pages + "chapters/rc/");
    await searchPanel.click();
    await desktop.locator("[data-favorite-toggle]").evaluateAll(buttons => {
      for (const button of buttons.slice(0, 11)) button.click();
      localStorage.setItem("architect-steel-favorites:v1:item:" + buttons[11].closest("article").dataset.studyId, "true");
    });
    await desktop.locator("#study-favorites").click();
    const starred = desktop.locator(".principle-card:visible");
    await starred.nth(11).waitFor();
    check(await starred.count() === 12 &&
      await starred.locator('.favorite-button[aria-pressed="true"] svg[data-icon="star"]').count() === 12,
      "Device favorites were capped or lost during navigation");
    await desktop.locator('[data-favorite-chapter="steel"]').click();
    await desktop.locator("#empty-state").waitFor();
    await desktop.locator('[data-favorite-chapter=""]').click();
    await starred.nth(11).waitFor();
    const oldAnchor = "#structure.steel.fire-strength-fireproofing";
    await desktop.goto(pages + oldAnchor);
    await desktop.waitForURL(pages + "chapters/steel/" + oldAnchor);
    const oldLink = desktop.locator('[id="' + oldAnchor.slice(1) + '"] a');
    check(await oldLink.getAttribute("href") === "../../records/" + oldAnchor,
      "Missing handoff to signed-in records");
    check(errors.length === 0, errors.join("\n"));
    return "Worker 320px and Pages 1280px: chapter counts, isolated sets, next-day review, and legacy URLs passed";
  } finally {
    await cloud.context.close();
    await local.context.close();
  }
}
