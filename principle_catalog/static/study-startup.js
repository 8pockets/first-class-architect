// A failed module import is cached for this document. Reload only during startup.
const reloadKey = "architect-study-startup-reload";
try {
  await import(document.getElementById("study-module").href);
  try { sessionStorage.removeItem(reloadKey); } catch { /* Storage is optional. */ }
} catch {
  window.ArchitectStartup.ready();
  const error = document.getElementById("startup-error");
  error.querySelector("span").textContent = "学習画面を読み込めませんでした。";
  error.hidden = false;
  document.getElementById("startup-retry").addEventListener("click", () => location.reload());
  function retryOnce() {
    if (!navigator.onLine) return;
    try {
      if (sessionStorage.getItem(reloadKey) === location.pathname) return;
      sessionStorage.setItem(reloadKey, location.pathname);
    } catch { return; } // Without a persistent guard, allow manual retries only.
    location.reload();
  }
  window.addEventListener("online", retryOnce);
  setTimeout(retryOnce, 2000);
}
