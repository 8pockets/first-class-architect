// With npm run dev:mock on 8765/8767 and the opt-in Pages build on 8766, run this
// through the same Playwright runner as browser-history.acceptance.js.
async (page) => {
  const browser = page.context().browser();
  const worker = "http://127.0.0.1:8765/";
  const oldSite = "http://127.0.0.1:8766/first-class-architect/";
  const google = "https://accounts.google.com/gsi/client";
  const assertion = (condition, message) => { if (!condition) throw new Error(message); };
  const network = [];

  async function context(width, handle = () => undefined) {
    const setup = await browser.newContext({ viewport: { width, height: 900 }, timezoneId: "Asia/Tokyo", acceptDownloads: true });
    await setup.route("**/*", async (route) => {
      const url = route.request().url();
      if (url === google) {
        const response = await route.fetch({ url: "http://127.0.0.1:8767/gsi/client" });
        await route.fulfill({ response });
      } else if (url.startsWith(worker) || url.startsWith(oldSite)) {
        if (!await handle(route)) await route.continue();
      } else {
        network.push(url);
        await route.abort();
      }
    });
    return setup;
  }

  let blockWrites = true;
  let expireOnce = false;
  const deviceA = await context(390, async (route) => {
    if (route.request().url() !== `${worker}api/v1/attempts:sync`) return false;
    if (blockWrites) { await route.fulfill({ status: 503, json: { error: { code: "offline_fixture" } } }); return true; }
    if (expireOnce) {
      expireOnce = false;
      await route.fulfill({ status: 401, json: { error: { code: "expired_fixture" } } });
      return true;
    }
    return false;
  });
  const deviceB = await context(1280);
  const transfer = await context(390);

  async function login(view) {
    await view.getByRole("button", { name: "モックでログイン" }).click();
    await view.getByText("本人確認が完了しました。", { exact: true }).waitFor();
  }

  try {
    const a = await deviceA.newPage();
    await a.goto(`${worker}learning/`);
    await login(a);
    assertion(await a.getByText("合成データの本文", { exact: true }).isHidden(), "Closed lesson content should be hidden");
    assertion(await a.locator("#learning-explanation").isHidden(), "Solution appeared before a saved answer");
    await deviceA.setOffline(true);
    await a.getByText(/オフラインです/).waitFor();
    await a.getByRole("radio", { name: "正しい", exact: true }).check();
    await a.getByLabel("自信度", { exact: true }).selectOption("unsure");
    await a.getByRole("button", { name: "回答を保存", exact: true }).click();
    await a.getByText(/この端末に保存しました。未同期/).waitFor();
    await a.getByText(/未同期 1件/).waitFor();

    await deviceA.setOffline(false);
    await a.reload({ waitUntil: "networkidle" });
    assertion(await a.locator("#learning-catalog").isHidden(), "Reload should require authorization before reading cached data");
    blockWrites = false;
    expireOnce = true;
    await login(a);
    await a.getByText(/ログインの有効期限が切れました/).waitFor();
    await login(a);
    await a.getByText(/未同期 0件/).waitFor();
    await a.getByText("回答 1件", { exact: true }).waitFor();
    await a.getByText(/正解・不安・テスト専用問題/).waitFor();

    await a.locator("#learning-lessons summary").click();
    await a.getByRole("button", { name: "学習済みにする", exact: true }).click();
    await a.getByRole("button", { name: "学習済み", exact: true }).waitFor();
    await a.getByLabel("1日の学習時間", { exact: true }).selectOption("15");
    await a.getByLabel("受験予定日", { exact: true }).fill("2027-05-16");
    await a.getByRole("button", { name: "設定を保存", exact: true }).click();
    await a.getByText("学習設定を保存しました。", { exact: true }).waitFor();

    const b = await deviceB.newPage();
    await b.goto(`${worker}learning/`);
    await login(b);
    await b.getByText("回答 1件", { exact: true }).waitFor();
    await b.getByText(/正解・不安・テスト専用問題/).waitFor();
    assertion(await b.getByLabel("1日の学習時間").inputValue() === "15", "Setting differed on the second device");
    await b.locator("#learning-lessons summary").click();
    await b.getByRole("button", { name: "学習済み", exact: true }).waitFor();
    await b.getByRole("button", { name: "ログアウト", exact: true }).click();
    await b.getByText("ログアウトしました。", { exact: true }).waitFor();
    assertion(await b.locator("#learning-history li").count() === 0, "Logged-out user can still read history from the DOM");

    const legacy = await transfer.newPage();
    await legacy.goto(worker);
    const cards = await legacy.locator('.principle-card[data-coverage-tier="1"]').evaluateAll((elements) => elements.slice(0, 2)
      .map((element) => ({ itemId: element.dataset.studyId, revision: element.dataset.questionRevision, kind: "new" })));
    assertion(cards.length === 2, "Expected two catalog cards to seed the migration test");
    const { itemId } = cards[0];
    await legacy.goto(`${oldSite}history-transfer/`);
    const oldSession = await legacy.evaluate((items) => {
      const [first] = items;
      const date = new Date();
      const day = new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      const base = { version: 1, itemId: first.itemId, revision: "prior-edition", at: date.toISOString(),
        day, offsetMinutes: date.getTimezoneOffset(), sessionId: "old-session" };
      const event = { ...base, type: "answer", id: "answer-legacy", attemptId: "old-attempt",
        choice: "A", correctChoice: "B", correct: false, independent: true };
      localStorage.setItem("architect-steel-history:v1:event:answer-legacy", JSON.stringify(event));
      localStorage.setItem("architect-steel-history:v1:event:view-legacy", JSON.stringify({ ...base, type: "view", id: "view-legacy" }));
      localStorage.setItem(`architect-steel-notes:v1:item:${first.itemId}`, "旧サイトのメモ");
      localStorage.setItem(`architect-steel-favorites:v1:item:${first.itemId}`, "true");
      const session = { version: 1, tier: 1, mode: "mixed", createdAt: date.toISOString(), day, items, index: 1, done: [first.itemId] };
      localStorage.setItem("architect-steel-study-session:v1", JSON.stringify(session));
      return session;
    }, cards);
    const [download] = await Promise.all([legacy.waitForEvent("download"), legacy.getByRole("button", { name: "移行用ファイルを保存" }).click()]);
    let data = "";
    for await (const chunk of await download.createReadStream()) data += chunk.toString("utf8");
    await legacy.goto(`${worker}history-transfer/`);
    await legacy.evaluate((id) => localStorage.setItem(`architect-steel-notes:v1:item:${id}`, "保存済みの競合メモ"), itemId);
    const importFile = () => legacy.locator("#transfer-file").setInputFiles({ name: "history.json", mimeType: "application/json", buffer: Buffer.from(data) });
    await importFile();
    await legacy.getByText(/競合 1件/).waitFor();
    assertion(await legacy.evaluate(() => localStorage.getItem("architect-steel-history:v1:event:answer-legacy")) === null,
      "Preview mutated the new origin before confirmation");
    await legacy.locator("#transfer-conflicts summary").click();
    await legacy.getByLabel("取り込む値").selectOption("replace");
    await legacy.getByRole("button", { name: "この内容で取り込む" }).click();
    await legacy.getByText(/5件を取り込みました/).waitFor();
    const copied = await legacy.evaluate((id) => ({
      session: JSON.parse(localStorage.getItem("architect-steel-study-session:v1")),
      note: localStorage.getItem(`architect-steel-notes:v1:item:${id}`),
      favorite: localStorage.getItem(`architect-steel-favorites:v1:item:${id}`),
      event: JSON.parse(localStorage.getItem("architect-steel-history:v1:event:answer-legacy")),
    }), itemId);
    assertion(JSON.stringify(copied.session) === JSON.stringify(oldSession), "Saved study session and position changed");
    assertion(copied.note === "旧サイトのメモ" && copied.favorite === "true", "Note or favorite was lost");
    assertion(copied.event.revision === "prior-edition" && copied.event.independent, "Historical revision or independent answer flag changed");
    await importFile();
    await legacy.getByText("新たに追加する内容はありません。", { exact: true }).waitFor();
    await legacy.goto(worker);
    await legacy.locator("#study-resume").click();
    assertion(await legacy.locator("#study-card-list .principle-card").count() === 2, "Restored study session did not resume in the catalog");
    await legacy.goto(`${oldSite}history-transfer/`);
    assertion(await legacy.evaluate((id) => localStorage.getItem(`architect-steel-notes:v1:item:${id}`), itemId) === "旧サイトのメモ",
      "The source origin was changed by import");
    assertion(network.length === 0, `Browser attempted an external request: ${network.join(", ")}`);
    return { passed: true, viewport: [390, 1280], syncedAttempts: 1, lessonCompletions: 1, legacyImported: 5, legacySecondImport: 0 };
  } finally {
    await Promise.all([deviceA.close(), deviceB.close(), transfer.close()]);
  }
}
