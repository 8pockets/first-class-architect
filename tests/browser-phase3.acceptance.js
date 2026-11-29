// Run against npm run dev:mock with the same Playwright runner used for Phase 2.
async (page) => {
  const browser = page.context().browser();
  const worker = "http://127.0.0.1:8765/";
  const assertion = (condition, message) => { if (!condition) throw new Error(message); };
  const attemptedExternal = [];
  const writeModes = [];

  async function openContext(width) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, timezoneId: "Asia/Tokyo" });
    await context.route("**/*", async (route) => {
      const { pathname, origin } = new URL(route.request().url());
      if (origin === "https://accounts.google.com" && pathname === "/gsi/client") {
        await route.fulfill({ response: await route.fetch({ url: "http://127.0.0.1:8767/gsi/client" }) });
      } else if (route.request().url().startsWith(worker)) {
        if (pathname === "/api/v1/attempts:sync") writeModes.push(...route.request().postDataJSON().events.map((event) => event.mode));
        await route.continue();
      } else {
        attemptedExternal.push(route.request().url());
        await route.abort();
      }
    });
    return context;
  }

  async function login(view) {
    await view.getByRole("button", { name: "モックでログイン" }).click();
    await view.getByText("本人確認が完了しました。", { exact: true }).waitFor();
  }

  async function answer(view, choice, confidence) {
    await view.getByRole("radio", { name: choice, exact: true }).check();
    await view.getByLabel("自信度").selectOption(confidence);
    await view.getByRole("button", { name: "回答を保存", exact: true }).click();
  }

  const narrow = await openContext(320);
  const desktop = await openContext(1280);
  try {
    const mobile = await narrow.newPage();
    await mobile.clock.setFixedTime(new Date(Date.now() - 11 * 60_000));
    await mobile.goto(`${worker}learning/`);
    await login(mobile);
    const today = mobile.getByLabel("今日使える時間", { exact: true });
    const progress = mobile.getByRole("region", { name: "理解度と弱点" });
    await progress.getByText(/理解度 未判定.*0 \/ 1問/).waitFor();
    const minutes = [5, 15, 30, 60];
    for (const budget of minutes) {
      await today.selectOption(String(budget));
      await mobile.getByText(/計画の目安 5分/).waitFor();
    }
    const plan = mobile.getByRole("region", { name: "今日の学習", exact: true });
    const lessonCard = plan.getByRole("button", { name: /基礎教材：テスト専用教材/ });
    await lessonCard.click();
    await mobile.getByText("合成データの本文", { exact: true }).waitFor();
    await mobile.getByText(/出典：テスト専用出典/).waitFor();
    await mobile.getByRole("button", { name: "学習済みにする", exact: true }).click();
    await mobile.getByRole("button", { name: "学習済み", exact: true }).waitFor();
    await lessonCard.waitFor({ state: "hidden" });
    await mobile.getByRole("button", { name: "診断を始める", exact: true }).click();
    await mobile.getByRole("heading", { name: "診断", exact: true }).waitFor();
    await answer(mobile, "誤り", "certain");
    await mobile.getByText("回答を記録しました。同期済みです。", { exact: true }).waitFor();
    for (const selector of ["#learning-explanation", "#learning-history-panel", "#learning-progress-panel", "#learning-run-result"]) {
      assertion(await mobile.locator(selector).isHidden(), `Diagnostic result leaked before completion: ${selector}`);
    }
    await mobile.getByRole("button", { name: "結果を見る", exact: true }).click();
    await mobile.getByText("診断が完了しました。", { exact: true }).waitFor();
    await mobile.getByText(/正答 0 \/ 1問 · 自信あり 1/).waitFor();
    await mobile.locator("#learning-run-result").getByText("テスト専用の解説", { exact: true }).waitFor();
    await progress.getByText(/理解度 0 \/ 100.*正答率 0%.*自信のあった誤答 1問/).waitFor();

    await mobile.clock.setFixedTime(new Date());
    await mobile.reload();
    await login(mobile);
    await mobile.getByText("診断が完了しました。", { exact: true }).waitFor();
    await today.selectOption("5");
    await plan.getByText(/期限到来 1問/).waitFor();
    await plan.getByRole("button", { name: /復習：テスト専用問題/ }).waitFor();
    await plan.getByRole("button", { name: "期限到来の復習を始める", exact: true }).click();
    await mobile.getByRole("heading", { name: "復習", exact: true }).waitFor();
    await mobile.getByText(/復習 1 \/ 1問.*残り 1問/).waitFor();
    assertion(await mobile.locator("#learning-explanation").isHidden(), "Review solution was visible before answering");
    await answer(mobile, "正しい", "certain");
    await mobile.getByText("正解。同期済みです。", { exact: true }).waitFor();
    await mobile.getByRole("button", { name: "結果を見る", exact: true }).click();
    await progress.getByText(/理解度 67 \/ 100.*カバー率 1 \/ 1問.*正答率 50%.*試行 2回/).waitFor();
    await plan.getByText(/期限到来 0問/).waitFor();
    await plan.getByText("復習予定", { exact: true }).click();
    await plan.getByText(/予定.*JST.*間隔を空けた確認/).waitFor();
    assertion(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "320px view scrolls horizontally");

    const other = await desktop.newPage();
    await other.goto(`${worker}learning/`);
    await login(other);
    await other.getByRole("region", { name: "理解度と弱点" }).getByText(/理解度 67 \/ 100/).waitFor();
    await other.getByText("回答 2件", { exact: true }).waitFor();
    await other.getByText("問題に回答した時間（直近14日）", { exact: true }).click();
    await other.getByText(/回答 2回 · \d+分\d+秒/).waitFor();
    assertion(await other.getByRole("heading", { name: "演習", exact: true }).isVisible(), "Normal practice is unavailable");
    await other.getByRole("link", { name: "鉄骨構造 原理台帳", exact: true }).click();
    await other.getByRole("heading", { name: "鉄骨構造 原理台帳", exact: true }).waitFor();
    await other.getByRole("button", { name: "今日の10問", exact: true }).waitFor();
    await other.goBack();
    const logout = other.getByRole("button", { name: "ログアウト", exact: true });
    if (!await logout.isVisible()) await login(other);
    await logout.click();
    await other.getByText("ログアウトしました。", { exact: true }).waitFor();
    assertion(await other.locator("#learning-progress-panel").isHidden(), "Progress visible after logout");
    assertion(JSON.stringify(writeModes) === '["diagnostic","review"]', "Wrong event mode or duplicate write");
    assertion(attemptedExternal.length === 0, `External traffic: ${attemptedExternal.join(", ")}`);
    return { passed: true, viewport: [320, 1280], minutes, mastery: [0, 67], modes: writeModes };
  } finally {
    await Promise.all([narrow.close(), desktop.close()]);
  }
}
