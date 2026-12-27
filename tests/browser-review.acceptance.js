// Requires a fresh local mock journal. No account or remote data is used.
async (page) => {
  const base = "http://127.0.0.1:8765/";
  const browser = page.context().browser();
  const context = await browser.newContext({ viewport: { width: 320, height: 850 }, timezoneId: "Asia/Tokyo" });
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const errors = [];
  await context.route("**/*", async route => {
    const url = route.request().url();
    if (url.startsWith(base)) await route.continue();
    else if (url === "https://accounts.google.com/gsi/client") {
      await route.fulfill({ response: await route.fetch({ url: "http://127.0.0.1:8767/gsi/client" }) });
    } else await route.abort();
  });
  const view = await context.newPage();
  view.on("pageerror", e => errors.push(e.message));
  view.setDefaultTimeout(12000);
  try {
    await view.goto(base + "chapters/rc/");
    await view.getByRole("button", { name: "モックでログイン" }).click();
    const synced = () => view.getByText("Sheetsと同期済み", { exact: true }).waitFor({ state: "attached" });
    await synced();
    const seeded = await view.evaluate(async () => {
      const cards = [...document.querySelectorAll(".principle-card")];
      const ops = [];
      function attempt(index, age, result) {
        const { studyId: itemId, questionRevision: revision, correctChoice } = cards[index].dataset;
        const id = "mock-" + index + "-" + age;
        const day = new Date(Date.now() + 9 * 3600000 - age * 86400000).toISOString().slice(0, 10);
        const at = day + "T03:00:00.000Z";
        const choice = result === null ? "unknown" : result ? correctChoice : correctChoice === "A" ? "B" : "A";
        const value = { version: 1, type: "answer", id, itemId, revision, at, day, offsetMinutes: -540,
          sessionId: "mock", attemptId: id, choice, correctChoice, correct: result, independent: true };
        ops.push({ id, key: "architect-steel-history:v1:event:" + id, value: JSON.stringify(value), parents: [], at });
      }
      attempt(0, 5, false); attempt(0, 4, null);
      attempt(1, 7, false); attempt(1, 6, false); attempt(1, 5, true); attempt(1, 4, true);
      const response = await fetch("/api/v1/steel/sync", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operations: ops }),
      });
      return response.ok;
    });
    check(seeded, "The synthetic review history could not be saved");
    await view.reload();
    await synced();
    await view.locator(".study-progress-summary > summary").click();
    const panel = view.locator("#study-weakness");
    await panel.getByText("苦手 1問 ／ 独力で試した 2問").waitFor();
    await panel.getByRole("link", { name: "克服 1問" }).waitFor();
    await view.locator("#study-map > summary").click();
    check(await view.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Overflow at 320px");
    await view.locator("#study-map-content").getByRole("link", { name: "苦手な1問を見る" }).click();
    const card = view.locator(".principle-card:visible");
    check(await card.count() === 1, "The weak section should open just one question");
    const correct = await card.getAttribute("data-correct-choice");
    await card.locator('[data-answer-choice="' + correct + '"]').click();
    await panel.getByRole("link", { name: "うち改善中 1問" }).waitFor({ state: "attached" });
    await synced();
    await view.goto(base);
    await synced();
    const rc = view.locator('[data-chapter-link="rc"]');
    await rc.locator("[data-chapter-weakness]").getByText("1問", { exact: true }).waitFor();
    await rc.locator("[data-chapter-tried]").getByText("2問", { exact: true }).waitFor();
    check(errors.length === 0, errors.join("\n"));
    return "RC 320px: missed, recovered, filtered by section, correctly answered, improving, reloaded TOP";
  } finally { await context.close(); }
}
