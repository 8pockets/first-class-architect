// Run with npm run dev:mock and a fresh mock journal.
async (page) => {
  const browser = page.context().browser();
  const base = "http://127.0.0.1:8765/";
  const steel = base + "chapters/steel/";
  const google = "https://accounts.google.com/gsi/client";
  const contexts = [];
  const errors = [];
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const visible = (view) => view.locator(".principle-card:visible");
  const ids = (view) => visible(view).evaluateAll((cards) => cards.map((card) => card.dataset.studyId));
  const params = (view) => new URL(view.url()).searchParams;
  const notice = (view) => view.locator("#study-route-message");
  const synced = (view) => view.locator("#steel-sync-status").getByText("Sheetsと同期済み", { exact: true }).waitFor({ state: "attached" });
  const progress = (view, text) => view.locator("#study-session-progress").getByText(text, { exact: true }).waitFor();
  async function open(view, url = steel) {
    await view.goto(url);
    await view.locator("#study-dashboard").waitFor({ state: "attached" });
    await view.waitForFunction(() => !!history.state?.architectStudyPage);
  }
  async function device(width) {
    const context = await browser.newContext({ viewport: { width, height: 870 }, timezoneId: "Asia/Tokyo" });
    contexts.push(context);
    await context.route("**/*", async (route) => {
      const url = route.request().url();
      if (url === google) await route.fulfill({ response: await route.fetch({ url: "http://127.0.0.1:8767/gsi/client" }) });
      else if (url.startsWith(base)) await route.continue();
      else {
        errors.push(`Unexpected external request: ${url}`);
        await route.abort();
      }
    });
    const view = await context.newPage();
    view.on("pageerror", (error) => errors.push(error.message));
    return view;
  }
  async function login(view) {
    await view.getByRole("button", { name: "モックでログイン" }).click();
    await view.locator("#steel-logout:not([hidden])").waitFor({ state: "attached" });
  }
  async function journal(view) {
    return view.evaluate(async () => {
      const response = await fetch("/api/v1/steel/state");
      if (!response.ok) throw new Error(`Mock journal returned ${response.status}`);
      return JSON.stringify((await response.json()).operations);
    });
  }
  const matches = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  try {
    const guest = await device(320);
    await open(guest, base + "?view=list&q=座屈&coverage=core-only");
    check(await guest.locator("#catalog-search").inputValue() === "座屈", "Public keyword URL wasn't restored");
    check(await guest.locator("#coverage-filter").inputValue() === "core-only", "Public coverage URL wasn't restored");
    check((await ids(guest)).length > 0, "No public keyword matches were shown");
    await guest.locator("#reset-filters").click();
    const groupLink = guest.locator(".section-nav a").first();
    await groupLink.click();
    const groupUrl = guest.url();
    const group = params(guest).get("scope");
    check(group?.startsWith("group-"), "The group link did not set a scope");
    const groupIds = await ids(guest);
    check(groupIds.length > 0 && groupIds.length < 311, "Group URL did not filter the questions");
    await guest.reload();
    await guest.waitForFunction((count) => Number(document.getElementById("visible-count").textContent) === count, groupIds.length);
    check(matches(await ids(guest), groupIds), "Group reload changed the displayed questions");

    const prerequisite = visible(guest).filter({ has: guest.locator("[data-prerequisite-link]") }).first();
    await prerequisite.locator("[data-answer-disclosure] > summary").click();
    const link = prerequisite.locator("[data-prerequisite-link]").first();
    const target = await link.getAttribute("data-prerequisite-link");
    await link.click();
    const prerequisiteUrl = guest.url();
    check(params(guest).get("prerequisite") === target && matches(await ids(guest), [target]), "Prerequisite route did not show its target");
    await guest.goBack();
    await guest.waitForURL(groupUrl);
    check(matches(await ids(guest), groupIds), "Back from a prerequisite lost the group");
    await guest.goForward();
    await guest.waitForURL(prerequisiteUrl);
    await guest.reload();
    await guest.locator("#study-return").waitFor();
    check(matches(await ids(guest), [target]), "Direct prerequisite URL did not restore its target");
    const fragment = await visible(guest).getAttribute("id");
    await visible(guest).locator(".card-tools > summary").click();
    await visible(guest).locator("[data-principle-link]").click();
    check(guest.url() === steel + "#" + fragment, "Fixed question link changed format");
    await guest.locator(".study-progress-summary > summary").click();
    await guest.locator("#study-map > summary").click();
    await guest.locator("#study-map-content a").first().click();
    check(params(guest).get("scope")?.startsWith("subtopic-") && (await ids(guest)).length > 0, "Subtopic link did not filter the list");
    results.push("未ログインで絞り込みURL・分野／小項目・前提問題・従来の固定リンクを利用");

    const pc = await device(1280);
    await open(pc);
    await login(pc);
    check(await journal(pc) === "[]", "Opening today's home created a session");
    await pc.getByText("問題を検索・絞り込む", { exact: true }).click();
    const listUrl = pc.url();
    const search = pc.locator("#catalog-search");
    await search.fill("座");
    await search.fill("座屈");
    await pc.waitForURL((url) => url.searchParams.get("q") === "座屈");
    const searchUrl = pc.url();
    const review = pc.locator("#review-filter");
    await review.selectOption("unanswered");
    await pc.waitForURL((url) => url.searchParams.get("review") === "unanswered");
    const filteredUrl = pc.url();
    const filteredIds = await ids(pc);
    const start = pc.locator("#study-start");
    const scroll = await start.evaluate((button) => {
      const header = document.querySelector(".site-header").getBoundingClientRect();
      window.scrollBy({ top: button.getBoundingClientRect().top - header.bottom - 12, behavior: "instant" });
      return window.scrollY;
    });
    check(scroll > 0, "The scroll restoration scenario must begin below the top");
    await start.click();
    await progress(pc, "0 / 10問");
    await synced(pc);
    const studyUrl = pc.url();
    const setId = params(pc).get("set");
    const questions = await ids(pc);
    check(params(pc).get("view") === "study" && setId, "The new set didn't get its own URL");
    const started = await journal(pc);

    await pc.goBack();
    await pc.waitForURL(filteredUrl);
    check(await search.inputValue() === "座屈" && await review.inputValue() === "unanswered" && matches(await ids(pc), filteredIds),
      "Back from the set did not restore the combined filters");
    check(Math.abs(await pc.evaluate(() => window.scrollY) - scroll) <= 1, "Back did not restore the exact list scroll position");
    await pc.goBack();
    await pc.waitForURL(searchUrl);
    check(await search.inputValue() === "座屈" && await review.inputValue() === "all", "Back did not remove only the last filter");
    await pc.goBack();
    await pc.waitForURL(listUrl);
    check(await search.inputValue() === "" && (await ids(pc)).length === 311, "Typing generated intermediate history entries");
    for (const url of [searchUrl, filteredUrl, studyUrl]) {
      await pc.goForward();
      await pc.waitForURL(url);
    }
    check(matches(await ids(pc), questions) && await journal(pc) === started, "Forward created or changed the set");
    results.push(`戻る・進むで絞り込みと${scroll}pxのスクロール位置を復元、検索入力は履歴1件`);

    await visible(pc).nth(0).locator('[data-answer-choice="A"]').click();
    await visible(pc).nth(1).getByRole("button", { name: "分からない", exact: true }).click();
    await progress(pc, "2 / 10問");
    await synced(pc);
    const inProgress = await journal(pc);
    const phone = await device(390);
    await phone.clock.setFixedTime(new Date(Date.now() + 86_400_000));
    const resultUrl = studyUrl.replace("view=study", "view=result");
    await open(phone, resultUrl);
    check(phone.url() === resultUrl && /Googleでログイン/.test(await notice(phone).innerText()) && (await ids(phone)).length === 0,
      "Guest result URL showed content or changed the URL before login");
    await login(phone);
    await phone.waitForURL(studyUrl);
    await progress(phone, "2 / 10問");
    check(matches(await ids(phone), questions) && await journal(pc) === inProgress, "Opening the unfinished result didn't restore the saved set");
    results.push("翌日の別端末でログイン後に同じ未完了セットと2問分の進捗を復元");

    await pc.locator("#study-session-menu > summary").click();
    await pc.locator("#study-finish").click();
    await pc.waitForURL(resultUrl);
    await pc.locator("#study-review-skipped").click();
    const skippedUrl = pc.url();
    const skippedOpen = () => visible(pc).first().locator("[data-answer-disclosure]").evaluate((element) => element.open);
    check(params(pc).get("view") === "skipped" && matches(await ids(pc), [questions[1]]) && await skippedOpen(),
      "Skipped explanation URL did not open just the skipped question");
    await synced(pc);
    const reviewed = await journal(pc);
    await pc.goBack();
    await pc.waitForURL(resultUrl);
    check(await pc.locator("#study-session-result").isVisible() && matches(await ids(pc), questions), "Back did not restore the result");
    await pc.goBack();
    await pc.waitForURL(studyUrl);
    await progress(pc, "終了 2/10");
    check(/分からない/.test(await visible(pc).nth(1).locator("[data-answer-result]").innerText()), "Back lost the saved skip");
    for (const url of [resultUrl, skippedUrl]) {
      await pc.goForward();
      await pc.waitForURL(url);
    }
    await pc.reload();
    await visible(pc).first().waitFor();
    await synced(pc);
    check(matches(await ids(pc), [questions[1]]) && await skippedOpen(), "Reload lost the skipped explanation");
    check(await journal(pc) === reviewed, "History navigation duplicated an answer, exposure, or completion write");
    results.push("結果・飛ばした解説・問題を往復し、再読込しても回答・閲覧・終了の記録が重複しない");

    await open(guest, base + "?view=list&q=座屈&review=review");
    const privateList = guest.url();
    check(/Googleでログイン/.test(await notice(guest).innerText()), "Private filters were not gated");
    await login(guest);
    check(guest.url() === privateList && await guest.locator("#review-filter").inputValue() === "review" &&
      await guest.locator("#favorite-filter").count() === 0, "Login lost the private filter URL");
    await guest.goto(base + "?view=list&q=座屈&favorite=1");
    await guest.waitForURL(base + "favorites/?chapter=steel");
    await guest.locator('[data-favorite-chapter="steel"][aria-pressed="true"]').waitFor();

    await open(pc);
    await pc.locator("#steel-logout").waitFor();
    check(await journal(pc) === reviewed, "Opening the home page mutated the finished set");
    await pc.locator("#study-start").click();
    await pc.waitForURL((url) => url.searchParams.has("set") && url.searchParams.get("set") !== setId);
    await synced(pc);
    const replaced = await journal(pc);
    await open(phone, studyUrl);
    await notice(phone).getByText(/現在のセットと一致しません/).waitFor();
    check(phone.url() === studyUrl && (await ids(phone)).length === 0 && await journal(pc) === replaced,
      "A replaced URL opened or created a different set");
    await phone.locator("#study-route-home").click();
    await phone.waitForURL(steel);
    check(await phone.locator("#study-start").isHidden() && await phone.locator("#study-resume").isVisible(), "Missing set link did not lead back to the saved set");
    results.push("個人の絞り込みはログイン後に復元、置き換わったセットのURLから学習トップへ戻れる");

    check(errors.length === 0, errors.join("\n"));
    return results;
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
}
