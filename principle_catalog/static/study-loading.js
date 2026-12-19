// Run before the first paint. Without JavaScript the public catalogue stays readable.
(() => {
  const root = document.documentElement;
  const view = new URL(location.href).searchParams.get("view");
  root.setAttribute("data-study-loading", ["study", "result", "skipped"].includes(view) ? "session" : "page");
  const timeoutMs = 10_000;
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
    // Also cover a script that never arrives. The normal error handlers take
    // over if the app is running and it was a data request that timed out.
    root.removeAttribute("data-study-loading");
    root.classList.add("study-timeout");
    document.querySelector(".loading-retry button")?.addEventListener("click", () => location.reload());
  }, timeoutMs);

  window.ArchitectStartup = {
    timeoutMs,
    signal: controller.signal,
    ready() {
      if (!this.signal) return;
      clearTimeout(timer);
      this.signal = undefined;
      root.removeAttribute("data-study-loading");
      root.classList.remove("study-timeout");
    },
  };
})();
