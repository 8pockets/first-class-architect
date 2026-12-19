(() => {
  "use strict";

  const key = "architect-appearance:v1";
  const system = matchMedia("(prefers-color-scheme: dark)");
  const root = document.documentElement;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  let mode = "auto";
  let dialog;
  let unsaved = false;

  function apply() {
    const dark = mode === "auto" ? system.matches : mode === "dark";
    const theme = dark ? "dark" : "light";
    if (root.dataset.theme !== theme) {
      root.dataset.theme = theme;
      themeColor.content = dark ? "#222428" : "#ffffff";
      document.dispatchEvent(new Event("architect:appearance"));
    }
    if (!dialog) return;
    for (const choice of dialog.querySelectorAll("[data-mode]")) {
      choice.setAttribute("aria-pressed", String(choice.dataset.mode === mode));
    }
    dialog.querySelector('[role="status"]').textContent = unsaved
      ? "設定を保存できないため、このページだけに適用します。"
      : mode === "auto" ? `端末に合わせて${dark ? "ダーク" : "ライト"}で表示しています。`
        : "「自動」は端末の設定に合わせます。";
  }

  function restore() {
    try {
      const saved = localStorage.getItem(key);
      mode = saved === "light" || saved === "dark" ? saved : "auto";
      unsaved = false;
    } catch { /* Storage may be blocked. Keep the current page usable. */ }
    apply();
  }
  restore();
  system.addEventListener("change", apply);
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) restore();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted && !unsaved) restore();
  });

  function openSettings() {
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.className = "sheet appearance-settings";
      dialog.setAttribute("aria-labelledby", "appearance-title");
      dialog.innerHTML = `
        <div class="sheet-heading">
          <h2 id="appearance-title">設定</h2>
          <button type="button" aria-label="閉じる" autofocus>×</button>
        </div>
        <h3 id="appearance-mode">表示モード</h3>
        <div class="appearance-options" role="group" aria-labelledby="appearance-mode">
          <button type="button" data-mode="auto"><span>自動</span></button>
          <button type="button" data-mode="light"><span>ライト</span></button>
          <button type="button" data-mode="dark"><span>ダーク</span></button>
        </div>
        <p role="status"></p>`;
      document.body.append(dialog);
      dialog.querySelector(".sheet-heading button").onclick = () => dialog.close();
      dialog.onclick = event => {
        if (event.target === dialog) {
          const { left, right, top, bottom } = dialog.getBoundingClientRect();
          if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
          return;
        }
        const choice = event.target.closest("[data-mode]");
        if (!choice) return;
        mode = choice.dataset.mode;
        try {
          if (mode === "auto") localStorage.removeItem(key);
          else localStorage.setItem(key, mode);
          unsaved = false;
        } catch { unsaved = true; }
        apply();
      };
    }
    apply();
    dialog.showModal();
  }
  document.addEventListener("DOMContentLoaded", () => {
    for (const button of document.querySelectorAll(".appearance-button")) {
      button.addEventListener("click", openSettings);
    }
  });
})();
