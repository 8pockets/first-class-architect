// Run through Playwright MCP browser_run_code_unsafe({ filename: "tests/browser-layout.acceptance.js" }).
// Run at 127.0.0.1:8765 against Wrangler local dev or a local server serving _site.
// Fresh isolated contexts keep bulk answer-view records out of the user's browser profile.
async (page) => {
  const browser = page.context().browser();
  const base = "http://127.0.0.1:8765/";
  const production = "https://8pockets.github.io/first-class-architect/";
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const results = [];

  async function checkLayout(width, colorScheme) {
    const context = await browser.newContext({ colorScheme, viewport: { width, height: 900 }, timezoneId: "Asia/Tokyo" });
    const errors = [];
    try {
      // Exercise the current generated assets, never an older deployed stylesheet.
      await context.route(`${base}**`, async (route) => {
        if (route.request().url().endsWith("/favicon.ico")) {
          await route.fulfill({ status: 204 });
          return;
        }
        const response = await route.fetch();
        if (response.headers()["content-type"]?.includes("text/html")) {
          await route.fulfill({ response, body: (await response.text()).split(production).join(base) });
        } else await route.fulfill({ response });
      });
      const view = await context.newPage();
      view.on("pageerror", (error) => errors.push(error.message));
      await view.goto(base + "chapters/steel/", { waitUntil: "networkidle" });
      check(await view.locator("html").getAttribute("data-theme") === colorScheme,
        `${width}px: did not apply ${colorScheme} mode`);
      const inventory = await view.locator(".principle-card").count();
      check(inventory > 0, `${width}px: no study cards loaded`);
      check(await view.evaluate(() => Boolean(window.ArchitectAnswerHistory)), `${width}px: current local history asset not loaded`);

      const noDocumentOverflow = async (stage) => {
        const geometry = await view.evaluate(() => ({
          viewport: innerWidth,
          document: document.documentElement.scrollWidth,
          body: document.body.scrollWidth,
        }));
        check(Math.max(geometry.document, geometry.body) <= geometry.viewport + 1,
          `${width}px: horizontal overflow ${stage}: ${JSON.stringify(geometry)}`);
      };
      await noDocumentOverflow("initially");

      await view.locator(".catalog-about > summary").click();
      const scope = view.locator(".exam-scope");
      check(await scope.count() === 1, `${width}px: exam coverage panel missing`);
      check(!(await scope.evaluate((element) => element.open)), `${width}px: coverage panel should start closed`);
      await scope.locator("summary").click();
      check(await scope.evaluate((element) => element.open), `${width}px: header decoration blocked coverage disclosure`);
      const scopeLayout = await scope.evaluate((element) => {
        const rect = element.closest(".catalog-about-content").getBoundingClientRect();
        const header = element.closest(".site-header").getBoundingClientRect();
        const summary = element.querySelector("summary").getBoundingClientRect();
        return {
          insideHeader: rect.left >= header.left && rect.right <= header.right,
          summaryHeight: summary.height,
          childInsets: [...element.children].map((child) => {
            const childRect = child.getBoundingClientRect();
            return { left: childRect.left - rect.left, right: rect.right - childRect.right };
          }),
        };
      });
      check(scopeLayout.insideHeader && scopeLayout.summaryHeight >= 44,
        `${width}px: coverage panel or summary does not fit: ${JSON.stringify(scopeLayout)}`);
      const sheetPadding = width <= 355 ? 13 : 16;
      check(scopeLayout.childInsets.every((inset) => inset.left >= sheetPadding && inset.right >= sheetPadding),
        `${width}px: coverage content lost horizontal padding: ${JSON.stringify(scopeLayout)}`);
      await noDocumentOverflow("with coverage panel open");
      await scope.locator("summary").click();
      check(!(await scope.evaluate((element) => element.open)), `${width}px: coverage panel did not close`);
      await view.locator(".catalog-about [data-close-panel]").click();

      check(await view.locator(".study-history-controls, #steel-transfer").count() === 0,
        `${width}px: chapter still shows management controls`);
      await view.locator("#catalog-browser > summary").click();
      await view.locator(".advanced-filters > summary").click();
      await view.locator("#toggle-visible-answers").click();
      check(await view.locator("[data-answer-disclosure][open]").count() === inventory,
        `${width}px: bulk open did not expose all answer content`);
      const layout = await view.evaluate(() => {
        const failures = [];
        let checkedChildren = 0;
        let checkedSources = 0;
        const fail = (condition, message) => { if (!condition) failures.push(message); };
        const tolerance = 1;
        const numeric = (value) => Number.parseFloat(value) || 0;
        const within = (rect, left, right) => rect.left >= left - tolerance && rect.right <= right + tolerance;

        for (const card of document.querySelectorAll(".principle-card")) {
          const id = card.dataset.studyId;
          const cardRect = card.getBoundingClientRect();
          const content = card.querySelector(".answer-content");
          const contentRect = content.getBoundingClientRect();
          const style = getComputedStyle(content);
          const inset = numeric(getComputedStyle(card.querySelector(".card-header")).paddingLeft);
          const paddingLeft = numeric(style.paddingLeft);
          const paddingRight = numeric(style.paddingRight);
          const paddingBottom = numeric(style.paddingBottom);
          const left = contentRect.left + paddingLeft;
          const right = contentRect.right - paddingRight;
          fail(inset >= 14 && paddingLeft === inset && paddingRight === inset && paddingBottom >= 16,
            `${id}: answer padding no longer matches the question`);
          for (const child of content.children) {
            const rect = child.getBoundingClientRect();
            if (!rect.width || !rect.height) continue;
            checkedChildren += 1;
            fail(within(rect, left, right), `${id}: ${child.className || child.tagName} escaped answer content box`);
            fail(within(rect, cardRect.left + inset, cardRect.right - inset),
              `${id}: ${child.className || child.tagName} lost card-side insets`);
          }
          const firstChild = content.firstElementChild.getBoundingClientRect();
          fail(Math.abs(firstChild.left - left) <= tolerance,
            `${id}: title inherited duplicate horizontal padding`);
          const lastChild = content.lastElementChild.getBoundingClientRect();
          fail(contentRect.bottom - lastChild.bottom >= paddingBottom - tolerance,
            `${id}: final answer block lost bottom padding`);

          for (const list of content.querySelectorAll(".authority-sources")) {
            checkedSources += 1;
            const listRect = list.getBoundingClientRect();
            fail(within(listRect, left, right), `${id}: authority source panel escaped answer content`);
            for (const item of list.children) {
              const itemRect = item.getBoundingClientRect();
              fail(within(itemRect, listRect.left, listRect.right),
                `${id}: authority source text escaped the list`);
            }
            const lastItem = list.lastElementChild.getBoundingClientRect();
            fail(contentRect.bottom - lastItem.bottom >= paddingBottom - tolerance,
              `${id}: authority source text lost answer padding`);
            fail(list.scrollWidth <= list.clientWidth + tolerance,
              `${id}: authority source text overflowed the panel`);
          }
        }

        const home = document.querySelector(".chapter-back");
        const header = home.closest("header");
        const rect = home.getBoundingClientRect();
        fail(home.getAttribute("aria-label") === "ホームに戻る", "Incorrect home link label");
        fail(rect.width >= 44 && rect.height >= 44 && within(rect, 0, innerWidth), "Home link is clipped or too small");
        fail(getComputedStyle(home).color === getComputedStyle(header).color, "Home link lost the header text color");

        const controls = document.querySelector(".controls");
        const controlsRect = controls.getBoundingClientRect();
        const controlsStyle = getComputedStyle(controls);
        const controlsLeft = controlsRect.left + numeric(controlsStyle.paddingLeft);
        const controlsRight = controlsRect.right - numeric(controlsStyle.paddingRight);
        for (const field of controls.querySelectorAll(".search-field, .select-field, .filter-group")) {
          const rect = field.getBoundingClientRect();
          fail(within(rect, controlsLeft, controlsRight), `${field.className}: filter escaped panel padding`);
          for (const control of field.querySelectorAll("input, select, button")) {
            const controlRect = control.getBoundingClientRect();
            fail(within(controlRect, rect.left, rect.right), `${control.id || control.textContent}: filter control escaped field width`);
          }
        }
        return {
          checkedChildren, checkedSources,
          homeLinkHeight: rect.height,
          failures: failures.slice(0, 20),
          failureCount: failures.length,
        };
      });
      check(layout.checkedSources > 0, `${width}px: authority sources were not exercised`);
      check(layout.failureCount === 0, `${width}px: spacing violations: ${JSON.stringify(layout)}`);
      await noDocumentOverflow("with all answers open");

      await view.locator("#toggle-visible-answers").click();
      check(await view.locator("[data-answer-disclosure][open]").count() === 0,
        `${width}px: bulk close did not close all answers`);
      await noDocumentOverflow("after bulk close");
      check(errors.length === 0, `${width}px: browser errors: ${errors.join("; ")}`);
      results.push({ viewport: width, colorScheme, cards: inventory, ...layout });
    } finally {
      await context.close();
    }
  }
  for (const width of [320, 390, 768, 1280]) {
    for (const colorScheme of ["light", "dark"]) await checkLayout(width, colorScheme);
  }
  return { passed: true, viewports: results };
}
