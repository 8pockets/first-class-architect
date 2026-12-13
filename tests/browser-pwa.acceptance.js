// Run with npm run dev:mock -- --https and a fresh journal. WebKit requires HTTPS for Secure cookies.
async (page) => {
  const base = "https://127.0.0.1:8765/";
  const context = await page.context().browser().newContext({
    ignoreHTTPSErrors: true, // Miniflare's local self-signed certificate
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: "Asia/Tokyo",
  });
  context.setDefaultTimeout(12000);
  const google = "https://accounts.google.com/gsi/client";
  const blocked = new Set([base + "api/v1/auth-config"]);
  const errors = [];
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  await context.route("**/*", async (route) => {
    const url = route.request().url();
    if (blocked.has(url)) return route.abort();
    if (url === google) return route.fulfill({ response: await route.fetch({ url: "http://127.0.0.1:8767/gsi/client" }) });
    if (url.startsWith(base)) return route.continue();
    return route.abort();
  });
  const view = await context.newPage();
  view.on("pageerror", (error) => errors.push(error.message));
  const retry = view.locator("#startup-retry");
  const synced = () => view.locator("#steel-sync-status").getByText("Sheetsと同期済み", { exact: true }).waitFor({ state: "attached" });
  const login = view.getByRole("button", { name: "モックでログイン" });
  const cards = view.locator("#study-card-list > .principle-card");
  try {
    await view.goto(base);
    const manifest = await view.request.get(base + "manifest.webmanifest");
    check(manifest.ok() && manifest.headers()["content-type"].includes("manifest+json"), "Missing manifest");
    for (const icon of [...(await manifest.json()).icons, { src: "/apple-touch-icon.png" }]) {
      const image = await view.request.get(new URL(icon.src, base).href);
      check(image.ok() && image.headers()["content-type"].includes("image/png"), "Missing icon " + icon.src);
    }
    await retry.waitFor();
    blocked.clear();
    blocked.add(google);
    await retry.click();
    await retry.waitFor();
    blocked.clear();
    await view.evaluate(() => window.dispatchEvent(new Event("online")));
    await login.click();
    await synced();
    check(await retry.isHidden(), "The startup failure persisted after sign-in");

    blocked.add(base + "api/v1/steel/state");
    await view.reload();
    await retry.waitFor();
    blocked.clear();
    await retry.click();
    await synced();
    check(await login.isHidden() && await retry.isHidden(), "Session did not recover without signing in again");

    await view.locator('[data-chapter-link="steel"]').click();
    await synced();
    await view.locator("#study-start").click();
    await cards.nth(9).waitFor();
    await synced();
    await context.setOffline(true);
    await cards.first().locator("[data-answer-skip]").click();
    await view.getByText(/^未同期 /).waitFor();
    await context.setOffline(false);
    await synced();
    const answer = cards.first().locator("[data-answer-disclosure]");
    const memo = answer.locator("textarea");
    await memo.fill("入力中");
    await memo.evaluate(async (field) => {
      field.blur();
      await new Promise(requestAnimationFrame);
      field.scrollIntoView({ block: "center", behavior: "instant" });
      await new Promise(requestAnimationFrame);
    });
    const refreshed = view.waitForResponse(base + "api/v1/steel/state");
    const scroll = await view.evaluate(() => {
      const y = window.scrollY;
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      window.dispatchEvent(new Event("focus"));
      return y;
    });
    await (await refreshed).finished();
    await synced();
    check(await answer.evaluate((el) => el.open) && await memo.inputValue() === "入力中", "Restoration lost the open explanation or draft");
    const after = await view.evaluate(() => window.scrollY);
    check(scroll > 0 && Math.abs(after - scroll) <= 1, `Restoration moved the question: ${scroll} to ${after}`);
    const answers = await view.evaluate(async () => {
      const { operations } = await (await fetch("/api/v1/steel/state")).json();
      return operations.filter(({ key, value }) => key.startsWith("architect-steel-history:") && JSON.parse(value).type === "answer").length;
    });
    check(answers === 1, "Lost or duplicated offline answer");
    check(!errors.length, errors.join("\n"));
    return "Manifest, icons, sign-in retries, session recovery, offline answer and page restoration passed";
  } finally {
    await context.close();
  }
}
