// With npm run dev:mock on 8765/8767 and the opt-in Pages build on 8766, run this
// through the same Playwright runner as browser-history.acceptance.js.
async (page) => {
  const browser = page.context().browser();
  const worker = "http://127.0.0.1:8765/";
  const oldSite = "http://127.0.0.1:8766/first-class-architect/";
  const publishedPages = "https://8pockets.github.io/first-class-architect/";
  const google = "https://accounts.google.com/gsi/client";
  const assertion = (condition, message) => { if (!condition) throw new Error(message); };
  const network = [];

  async function context(width) {
    const setup = await browser.newContext({ viewport: { width, height: 900 }, timezoneId: "Asia/Tokyo", acceptDownloads: true });
    await setup.route("**/*", async (route) => {
      const url = route.request().url();
      if (url === google) {
        const response = await route.fetch({ url: "http://127.0.0.1:8767/gsi/client" });
        await route.fulfill({ response });
      } else if (url.startsWith(oldSite) && route.request().resourceType() === "document") {
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()).replaceAll(publishedPages, oldSite) });
      } else if (url.startsWith(worker) || url.startsWith(oldSite)) {
        await route.continue();
      } else {
        network.push(url);
        await route.abort();
      }
    });
    return setup;
  }

  const transfer = await context(390);
  try {
    const legacy = await transfer.newPage();
    await legacy.goto(`${worker}chapters/steel/`);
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
    await legacy.goto(`${worker}chapters/steel/`);
    await legacy.getByRole("button", { name: "モックでログイン" }).waitFor();
    assertion(await legacy.locator("#study-resume").isHidden(), "Legacy storage leaked into the guest journal");
    // Only Pages uses the old local keys directly. Worker journals are account-scoped.
    await legacy.goto(`${oldSite}chapters/steel/`);
    await legacy.locator("#study-resume").click();
    assertion(await legacy.locator("#study-card-list .principle-card").count() === 2, "Source session did not resume on Pages");
    await legacy.goto(`${oldSite}history-transfer/`);
    assertion(await legacy.evaluate((id) => localStorage.getItem(`architect-steel-notes:v1:item:${id}`), itemId) === "旧サイトのメモ",
      "The source origin was changed by import");
    assertion(network.length === 0, `Browser attempted an external request: ${network.join(", ")}`);
    return { passed: true, viewport: 390, legacyImported: 5, legacySecondImport: 0 };
  } finally {
    await transfer.close();
  }
}
