// Run against npm run dev:mock with the Workers static build and local Worker bundle.
async (page) => {
  const browser = page.context().browser();
  const base = "http://127.0.0.1:8765/";
  const google = "https://accounts.google.com/gsi/client";
  const errors = [];
  const external = [];
  const results = [];
  const prefix = "architect-steel-history:v1:event:";
  let credential;
  let blockLogout = false;
  let dropResponse = false;
  let didDropResponse = false;

  function check(value, message) { if (!value) throw new Error(message); }
  async function device(width, timezoneId, loseResponse = false) {
    const context = await browser.newContext({ viewport: { width, height: 870 }, timezoneId });
    await context.route("**/*", async (route) => {
      const req = route.request();
      const url = req.url();
      if (url === google) {
        await route.fulfill({ response: await route.fetch({ url: "http://127.0.0.1:8767/gsi/client" }) });
      } else if (url.startsWith(base)) {
        if (req.headers().authorization) credential = req.headers().authorization;
        if (loseResponse && blockLogout && req.method() === "DELETE" && url.endsWith("/auth/session")) {
          await route.abort();
        } else if (loseResponse && dropResponse && url.endsWith("/steel/sync")) {
          dropResponse = false;
          const response = await route.fetch();
          check(response.ok(), "Mock write failed before the response was dropped");
          didDropResponse = true;
          await route.abort();
        } else await route.continue();
      } else {
        external.push(url);
        await route.abort();
      }
    });
    const view = await context.newPage();
    view.on("pageerror", (error) => errors.push(error.message));
    return { view, context };
  }
  async function state() {
    const response = await page.request.get(base + "api/v1/steel/state", { headers: { Authorization: credential } });
    check(response.ok(), "Mock journal could not be read");
    return (await response.json()).operations;
  }
  const journal = "architect-steel-study-session:v1";
  async function synced(p) {
    await p.locator("#steel-sync-status").getByText("Sheetsと同期済み", { exact: true }).waitFor({ state: "attached" });
  }
  async function login(p) {
    await p.getByRole("button", { name: "モックでログイン" }).click();
    await p.locator("#steel-logout:not([hidden])").waitFor({ state: "attached" });
    check(await p.locator("#steel-account-status").textContent() === "", "Login left a redundant status label");
  }
  function activeCard(p, index) {
    return p.locator("#study-card-list > .principle-card").nth(index);
  }
  async function answer(p, index) {
    await activeCard(p, index).locator('[data-answer-choice="A"]').click();
  }
  async function waitProgress(p, completed) {
    await p.locator("#study-session-progress").getByText(`${completed} / 10問`, { exact: true }).waitFor();
  }
  async function reveal(card) {
    await card.locator("details[data-answer-disclosure]").evaluate((disclosure) => { disclosure.open = true; });
    const field = card.locator(".understanding-note textarea");
    if (await field.isHidden()) await card.locator(".note-edit").click();
    return field;
  }
  async function saveNote(card, value) {
    const field = await reveal(card);
    await field.fill(value);
    await card.getByRole("button", { name: "保存", exact: true }).click();
  }
  async function refresh(p) {
    const response = p.waitForResponse((r) => r.url() === base + "api/v1/steel/state" && r.ok());
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    await (await response).finished();
    await synced(p);
  }

  async function pauseSet(p) {
    await p.locator("#study-session-menu > summary").click();
    await p.locator("#study-pause").click();
    await synced(p);
  }

  const { view: pc, context: a } = await device(1280, "America/Los_Angeles", true);
  const { view: phone, context: b } = await device(390, "Asia/Tokyo");
  const { view: guest, context: c } = await device(320, "Asia/Tokyo");

  try {
    await guest.goto(base + "learning/");
    await guest.waitForURL(base);
    await guest.locator('[data-chapter-link="steel"]').click();
    await guest.locator("#study-start").waitFor();
    check(await guest.locator(".principle-card").count() === 177, "The public catalog didn't contain 177 cards");
    check(await guest.locator(".practice-panel").count() === 5 &&
      await guest.locator("[data-practice-choice]").count() === 0, "Additional materials still accepted answers");
    const guestCard = guest.locator(".principle-card:visible").first();
    await guestCard.locator("[data-answer-disclosure] > summary").click();
    check(await guestCard.locator("[data-answer-disclosure]").evaluate((e) => e.open), "Guest couldn't open an explanation");
    await guest.locator("#study-start").click();
    await guest.getByText("学習を始めるにはGoogleでログインしてください。").waitFor();
    check(await guest.locator("#study-session").isHidden(), "Guest could start a set");
    check((await guest.request.get(base + "api/v1/steel/state")).status() === 401, "Guest could read protected state");
    results.push("公開177問・追加資料5件・ゲスト閲覧・旧URL・ゲスト保護");

    await pc.goto(base + "chapters/steel/");
    await login(pc);
    await pc.locator("#study-start").waitFor();
    check(await pc.locator("#study-session").isHidden(), "Header login unexpectedly started a set");
    check(await pc.locator("#study-tier").inputValue() === "3", "A fresh account did not default to all tiers");
    check((await state()).length === 0, "Initial sheet wasn't empty");
    await pc.reload();
    await pc.locator("#steel-logout").waitFor({ timeout: 5000 });
    check(await pc.locator("#steel-login").isHidden(), "A refresh asked for Google login again");
    check(!(await pc.evaluate(() => document.cookie)).includes("__Host-architect-session"), "JavaScript could read the session cookie");
    results.push("Googleログインを再読み込み後も維持・CookieはJavaScriptからアクセス不可");

    // Start with an existing account, including history from an earlier question revision.
    const sample = await pc.locator('.principle-card[data-coverage-tier="1"]').evaluateAll((cards) => cards
      .sort((a, b) => Number(a.dataset.introductionOrder) - Number(b.dataset.introductionOrder)).slice(0, 10)
      .map((card) => ({ itemId: card.dataset.studyId, revision: card.dataset.questionRevision, kind: "new" })));
    const firstId = sample[0].itemId;
    const archived = { version: 1, itemId: firstId, revision: "archived-v1",
      at: "2026-11-10T12:30:00.000Z", day: "2026-11-10", offsetMinutes: 0, sessionId: "archived" };
    const stored = [];
    for (let i = 0; i < 53; i++) {
      const id = `legacy-${i}`;
      const record = i < 26 ? { ...archived, id, type: "answer", attemptId: `legacy-attempt-${i}`,
        choice: "A", correctChoice: "B", correct: false, independent: true } : { ...archived, id, type: "view" };
      stored.push({ key: prefix + id, value: JSON.stringify(record) });
    }
    const savedSet = {
      version: 1, tier: 1, mode: "mixed", createdAt: "2026-11-10T12:00:00.000Z",
      day: "2026-11-10", items: sample, done: [firstId], index: 1,
    };
    stored.push(
      { key: `architect-steel-notes:v1:item:${firstId}`, value: "旧記録の理解メモ" },
      { key: `architect-steel-favorites:v1:item:${firstId}`, value: "false" },
      { key: journal, value: JSON.stringify(savedSet) },
    );
    const seed = stored.map((record, i) => ({ ...record, id: `seed-${i}`, at: archived.at, parents: [] }));
    for (let i = 0; i < seed.length; i += 40) {
      const response = await page.request.post(base + "api/v1/steel/sync", {
        headers: { Authorization: credential }, data: { operations: seed.slice(i, i + 40) },
      });
      check(response.ok(), "Could not seed the mock journal");
    }
    await refresh(pc);
    check(await pc.locator("#study-tier").inputValue() === "3", "A legacy set replaced the new default");
    check(await pc.locator("#steel-transfer, .study-history-controls").count() === 0, "Management controls remain");
    const records = await state();
    check(records.length === 56, "Existing row count changed");
    check(records.filter((op) => op.key.startsWith(prefix) && JSON.parse(op.value).type === "answer").length === 26, "Legacy answers differed");
    check(records.filter((op) => op.key.startsWith(prefix) && JSON.parse(op.value).type === "view").length === 27, "Legacy views differed");
    check(JSON.parse(records.find((op) => op.key.startsWith(prefix)).value).revision === "archived-v1", "Old revision lost");
    results.push("旧版の回答・閲覧履歴を含む既存の学習記録56件を維持");

    await phone.goto(base + "chapters/steel/");
    await phone.locator("#study-start").click();
    await login(phone);
    await waitProgress(phone, 1);
    check(await phone.locator("#study-card-list > .principle-card").count() === 10, "Resume didn't show 10 cards at once");
    check(await phone.evaluate(() => document.activeElement.dataset.studyId) === sample[1].itemId, "Wrong first unfinished card");
    await pc.locator("#study-resume").click();
    await waitProgress(pc, 1);
    check(await (await reveal(activeCard(pc, 0))).inputValue() === "旧記録の理解メモ", "Memo wasn't restored");

    await Promise.all([a.setOffline(true), b.setOffline(true)]);
    await answer(pc, 1);
    const unknownCard = activeCard(phone, 2);
    const unknownButton = unknownCard.getByRole("button", { name: "分からない", exact: true });
    await unknownButton.evaluate(button => button.scrollIntoView({ block: "center", behavior: "instant" }));
    // Progress updates above the card can change scrollY while the question stays in place.
    const cardTop = () => unknownCard.evaluate(card => card.getBoundingClientRect().top);
    const topBeforeUnknown = await cardTop();
    await unknownButton.click();
    check(Math.abs(await cardTop() - topBeforeUnknown) <= 1, "Opening an explanation moved the question");
    check(await unknownCard.locator("[data-answer-disclosure]").evaluate((answer) => answer.open), "Unknown answer didn't reveal its explanation");
    await waitProgress(pc, 2);
    await waitProgress(phone, 2);
    await saveNote(activeCard(pc, 0), "PCで編集した理解メモ");
    await saveNote(activeCard(phone, 0), "スマホで編集した理解メモ");
    await activeCard(pc, 0).locator("[data-favorite-toggle]").click();
    await pc.getByText(/^未同期 /).waitFor();
    const savedSetUrl = pc.url();
    blockLogout = true;
    await pc.locator("#study-session-menu > summary").click();
    await pc.getByRole("button", { name: "ログアウト", exact: true }).click();
    const dialog = pc.getByRole("dialog", { name: "ログアウトしますか？" });
    await dialog.getByText(/未同期の学習記録/).waitFor();
    await dialog.getByRole("button", { name: "ログアウトする" }).click();
    await pc.getByText(/未同期の記録は再ログイン後に送信/).waitFor();
    check(await pc.locator("#study-resume").isHidden(), "Logged-out page displayed a private set");
    check(await pc.locator(".understanding-note textarea").first().inputValue() === "", "Private note was left in the logged-out DOM");
    check(await pc.locator(".note-text").evaluateAll(notes => notes.every(note => !note.textContent)),
      "Private memo text was left in the logged-out DOM");

    await b.setOffline(false);
    await synced(phone);
    dropResponse = true;
    await a.setOffline(false);
    const retryLogout = pc.waitForRequest((req) => req.method() === "DELETE" && req.url().endsWith("/auth/session"));
    await pc.reload();
    await retryLogout;
    await pc.getByRole("button", { name: "モックでログイン" }).waitFor();
    check(await pc.locator("#study-resume").isHidden(), "Reload restored a signed-out set before the cookie could be cleared");
    blockLogout = false;
    await login(pc);
    await synced(pc);
    check(didDropResponse, "The lost response fixture did not run");
    await pc.waitForURL(savedSetUrl);
    await waitProgress(pc, 3);
    check(await pc.evaluate(() => document.activeElement.dataset.studyId) === sample[3].itemId, "Cross-device completion didn't merge");
    const after = await state();
    check(after.filter((op) => op.key.startsWith(prefix) && JSON.parse(op.value).type === "answer").length === 28, "Offline responses duplicated or disappeared");
    check(after.filter((op) => op.key.startsWith(prefix) && JSON.parse(op.value).type === "answer")
      .slice(-2).every((op) => JSON.parse(op.value).offsetMinutes === -540), "New records did not use Japan time");
    check(after.some((op) => op.key === journal && JSON.parse(op.value).done.includes(sample[2].itemId)), "Sheet didn't retain second device progress");
    const skip = after.filter((op) => op.key.startsWith(prefix)).map((op) => JSON.parse(op.value))
      .find((event) => event.itemId === sample[2].itemId && event.type === "answer");
    check(skip?.choice === "unknown" && skip.correct === null && skip.independent, "Skip did not sync as a distinct independent outcome");
    check(after.filter((op) => op.key.includes("notes") && op.parents.length)
      .every((op) => op.revision === sample[0].revision), "New memos didn't include their question revision");
    results.push("「分からない」の解説をその場で表示・通信断後の同期・別端末での再開・応答消失後の再送・JST");

    await pc.getByText("PCで編集した理解メモ", { exact: true }).waitFor();
    await pc.getByText("スマホで編集した理解メモ", { exact: true }).waitFor();
    const phoneChoice = pc.locator("#steel-conflicts p").filter({ hasText: "スマホで編集した理解メモ" }).locator("xpath=following-sibling::button[1]");
    await phoneChoice.click();
    await synced(pc);
    check(await (await reveal(activeCard(pc, 0))).inputValue() === "スマホで編集した理解メモ", "Selected memo didn't take effect");
    await saveNote(activeCard(pc, 0), "");
    await activeCard(pc, 0).locator("[data-favorite-toggle]").click();
    await synced(pc);
    await refresh(phone);
    await phone.waitForFunction(() => document.querySelector("#study-card-list .understanding-note textarea").value === "");
    check(await (await reveal(activeCard(phone, 0))).inputValue() === "", "Deleted note survived on the other device");
    check(await activeCard(phone, 0).locator("[data-favorite-toggle]").getAttribute("aria-pressed") === "false", "Favorite withdrawal wasn't synchronized");
    results.push("理解メモ競合・採用・削除・お気に入り解除");

    await pc.locator("#study-session-menu > summary").click();
    await pc.locator("#study-pause").click();
    await pc.locator("#study-tier").selectOption("2");
    await synced(pc);
    await phone.reload();
    await phone.locator("#steel-logout:not([hidden])").waitFor({ state: "attached", timeout: 5000 });
    check(await phone.locator("#study-tier").inputValue() === "2", "Second device didn't restore the scope");
    await phone.waitForURL(savedSetUrl);
    await waitProgress(phone, 3);

    const alternate = { ...savedSet, createdAt: "2026-11-10T13:00:00.000Z" };
    const alternateResponse = await page.request.post(base + "api/v1/steel/sync", {
      headers: { Authorization: credential },
      data: { operations: [{ id: "simultaneous-set", key: journal, value: JSON.stringify(alternate),
        parents: [], at: new Date().toISOString() }] },
    });
    check(alternateResponse.ok(), "Competing set fixture couldn't be recorded");
    await refresh(phone);
    await phone.locator("#steel-conflicts fieldset").getByText("途中セット", { exact: true }).waitFor();
    const setChoices = phone.locator("#steel-conflicts fieldset button");
    check(await setChoices.count() === 2, "The two distinct sets weren't displayed");
    await phone.locator("#steel-conflicts p").filter({ hasText: "3/10問" }).locator("xpath=following-sibling::button[1]").click();
    await synced(phone);
    await waitProgress(phone, 3);
    results.push("異なる途中セットを比較し、3問完了のセットを採用");

    await phone.locator("#study-session-menu > summary").click();
    await phone.locator("#study-finish").click();
    const studyCards = phone.locator("#study-card-list > .principle-card");
    await phone.getByRole("button", { name: "「分からない」の解説を見直す（1問）" }).click();
    check(await studyCards.count() === 1 && await studyCards.first().getAttribute("data-study-id") === sample[2].itemId,
      "The results did not isolate the skipped card");
    check(await studyCards.first().locator("[data-answer-disclosure]").evaluate((answer) => answer.open),
      "The skipped explanation did not open on request");
    await phone.getByRole("button", { name: "セット全体に戻る" }).click();
    await studyCards.nth(9).waitFor();
    check(await studyCards.count() === 10, "The full set could not be restored after checking the skipped explanation");
    await pauseSet(phone);
    results.push("結果から「分からない」と答えた問題の解説だけを開き、セット全体に戻れる");
    const beforeOfflineStart = (await state()).length;
    await b.setOffline(true);
    await phone.locator("#study-start").click();
    await phone.locator('#study-status[data-error="true"]').waitFor();
    check(await phone.locator("#study-session").isHidden(), "Offline mode created a new set with stale data");
    check((await state()).length === beforeOfflineStart, "Offline start wrote to the Sheet");
    await b.setOffline(false);
    const dayMs = 86_400_000;
    const studyDate = new Date(Date.now() + 4 * dayMs);
    await phone.clock.setFixedTime(studyDate);
    const questions = await phone.locator(".principle-card").evaluateAll((cards) => cards
      .filter((card) => Number(card.dataset.coverageTier) === 1)
      .sort((left, right) => Number(left.dataset.introductionOrder) - Number(right.dataset.introductionOrder))
      .slice(10, 21).map((card) => ({ itemId: card.dataset.studyId, revision: card.dataset.questionRevision })));
    const threeDaysAgo = new Date(studyDate.getTime() - 3 * dayMs).toISOString();
    const today = studyDate.toISOString();
    const operations = questions.map((question, index) => {
      const id = `selection-fixture-${index}`;
      const at = index === 10 ? today : threeDaysAgo;
      const event = { ...question, id, at, sessionId: "selection", version: 1, offsetMinutes: -540,
        day: new Date(Date.parse(at) + 540 * 60_000).toISOString().slice(0, 10) };
      const answer = { ...event, type: "answer", attemptId: id, correctChoice: "B", independent: true };
      const value = index === 10 ? { ...event, type: "view" } : index === 0 ? { ...answer, choice: "B", correct: true } :
        index === 1 ? { ...answer, choice: "unknown", correct: null } : { ...answer, choice: "A", correct: false };
      return { id, key: prefix + id, value: JSON.stringify(value), at, parents: [] };
    });
    check((await page.request.post(base + "api/v1/steel/sync", {
      headers: { Authorization: credential }, data: { operations },
    })).ok(), "The selection fixtures couldn't be saved");
    const earlierAnswer = after.filter((op) => op.key.startsWith(prefix)).map((op) => JSON.parse(op.value))
      .find((event) => event.itemId === sample[1].itemId && event.revision === sample[1].revision && event.type === "answer");
    check(typeof earlierAnswer?.correct === "boolean", "The earlier A/B result was unavailable");
    // Within each group, these independent failures have identical recall and due dates.
    const ranks = await phone.locator(".principle-card").evaluateAll(cards =>
      Object.fromEntries(cards.map(card => [card.dataset.studyId, "SABC".indexOf(card.dataset.learningPriority)])));
    const byPriority = (a, b) => ranks[a.itemId] - ranks[b.itemId];
    const olderFailures = earlierAnswer.correct ? [sample[2]] : [sample[1], sample[2]];
    const expectedOrder = [
      ...olderFailures.sort(byPriority), ...questions.slice(1, 10).sort(byPriority),
      ...(earlierAnswer.correct ? [sample[1]] : []), questions[0],
    ].map(({ itemId }) => itemId);
    await phone.locator("#study-start").click();
    await waitProgress(phone, 0);
    const selectedIds = () => studyCards.evaluateAll((cards) => cards.map((card) => card.dataset.studyId));
    const daily = phone.locator("#study-session-daily");
    const nextSet = phone.locator("#study-next-set");
    await daily.getByText("今日 残り22問", { exact: true }).waitFor();
    check(await nextSet.isHidden(), "Next set appeared before completing the current one");
    check(await phone.locator("#study-session-mix").textContent() === "復習10問・新規0問", "Incorrect review mix");
    check(JSON.stringify(await selectedIds()) === JSON.stringify(expectedOrder.slice(0, 10)),
      "A mixed set with twelve due reviews did not select the first ten in priority order");
    check(await phone.locator("#study-card-list .study-set-position").filter({ hasText: "新規" }).count() === 0,
      "The mixed set used a slot for a new card while twelve reviews were due");
    for (let index = 0; index < 10; index++) await answer(phone, index);
    await phone.locator("#study-session-progress").getByText("終了 10/10", { exact: true }).waitFor();
    check(await daily.textContent() === "今日 残り12問", "Ten reviews reduced the new-question allowance");
    await nextSet.waitFor();
    await phone.locator("#result-next").scrollIntoViewIfNeeded();
    await nextSet.waitFor({ state: "hidden" });
    check(await phone.locator("#study-toggle-answers").isVisible(), "The result has no bulk answer action");
    await activeCard(phone, 9).scrollIntoViewIfNeeded();
    await nextSet.waitFor();
    await phone.clock.setFixedTime(new Date(studyDate.getTime() + 1000));
    await phone.getByRole("button", { name: "次の10問へ" }).click();
    await waitProgress(phone, 0);
    const second = await selectedIds();
    check(JSON.stringify(second.slice(0, 2)) === JSON.stringify(expectedOrder.slice(10)), "Remaining reviews did not come first");
    check(await phone.locator("#study-session-mix").textContent() === "復習2問・新規8問", "Incorrect second mix");
    for (let index = 0; index < 9; index++) await answer(phone, index);
    await activeCard(phone, 9).locator("[data-answer-skip]").click();
    await nextSet.getByText("次の2問へ", { exact: true }).waitFor();
    check(await activeCard(phone, 9).locator("[data-answer-disclosure]").evaluate(el => el.open),
      "The final skipped explanation was lost");
    await phone.clock.setFixedTime(new Date(studyDate.getTime() + 2000));
    await nextSet.click();
    await phone.locator("#study-session-progress").getByText("0 / 2問", { exact: true }).waitFor();
    const last = await selectedIds();
    check(last.length === 2 && new Set([...expectedOrder, ...second.slice(2), ...last]).size === 22,
      "The short final batch was padded or repeated cards");
    await answer(phone, 0);
    await answer(phone, 1);
    await daily.getByText("今日の22問 完了", { exact: true }).waitFor();
    await nextSet.getByText("追加で10問解く", { exact: true }).waitFor();
    await pauseSet(phone);
    check(await phone.locator("#study-remaining").textContent() === "完了", "Daily completion was lost on returning home");
    results.push("期限到来の復習12問と新規10問を10・10・2問で完了し、追加は任意");

    check(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Mobile viewport overflowed");
    check(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "320px viewport overflowed");
    check(await pc.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "1280px viewport overflowed");
    await guest.locator("#catalog-browser > summary").click();
    await guest.locator("#catalog-search").fill("火災");
    check(await guest.locator(".principle-card:visible").count() > 0 &&
      await guest.locator(".principle-card:visible").count() < 177, "Search didn't filter the catalog");
    await guest.emulateMedia({ media: "print" });
    check(await guest.locator(".steel-account").isHidden(), "Print included the account controls");
    await guest.emulateMedia({ media: "screen" });
    const anchor = await guest.locator(".principle-card").first().getAttribute("id");
    await guest.goto(base + "#" + anchor);
    await guest.locator(`[id="${anchor}"]`).waitFor();
    await guest.goto(base + "research/");
    check((await guest.locator("h1").innerText()).length > 0, "Research page didn't render");
    const loggedOut = phone.waitForResponse((res) => res.request().method() === "DELETE" && res.url().endsWith("/auth/session"));
    await phone.locator("#steel-logout").click();
    await phone.getByRole("button", { name: "ログアウトする" }).click();
    check((await loggedOut).ok(), "Logout did not clear the browser session");
    await phone.reload();
    await phone.getByRole("button", { name: "モックでログイン" }).waitFor();
    check(await phone.evaluate(async () => (await fetch("/api/v1/steel/state")).status) === 401, "Logged-out browser still had access after reload");
    check(external.length === 0, `Unexpected external requests: ${external.join(", ")}`);
    check(errors.length === 0, `Browser errors: ${errors.join(", ")}`);
    results.push("出題範囲の再読み込み復元・ログアウト後の再読み込み・320/390/1280px・検索・印刷・調査");
    return results;
  } finally {
    await Promise.all([a.close(), b.close(), c.close()]);
  }
}
