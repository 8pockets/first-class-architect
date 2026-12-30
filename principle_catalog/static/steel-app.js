import { JST_OFFSET, jstDay, recordKind, tierKey } from "./steel-journal.js";
import { createSteelStore } from "./steel-store.js";

const $ = (id) => document.getElementById(id);
const sessions = globalThis.ArchitectStudySession;
const route = document.body.dataset.subject || "steel";
const chapter = document.body.dataset.chapter ?? "steel";
const sessionKey = sessions.sessionKey(chapter);
const chapterLabels = new Map([...document.querySelectorAll("[data-chapter-link]")]
  .map((link) => [link.dataset.chapterLink, link.querySelector("h2").textContent]));
if (document.body.dataset.chapter) chapterLabels.set(chapter, document.querySelector(".site-header h1").textContent);
function sessionLabel(key) {
  const id = sessions.sessionChapter(key);
  if (id === "steel" && chapter === "steel" && !document.getElementById("chapter-list")) return "途中セット";
  const title = chapterLabels.get(id) ?? (id === "steel" ? "鉄骨構造" : id);
  return `${title}の途中セット`;
}
const login = $("steel-login");
const logout = $("steel-logout");
const logoutDialog = document.createElement("dialog");
logoutDialog.className = "sheet logout-dialog";
logoutDialog.setAttribute("aria-labelledby", "logout-title");
logoutDialog.innerHTML = `
  <form method="dialog">
    <h2 id="logout-title">ログアウトしますか？</h2>
    <p hidden>未同期の学習記録は、次にログインしたときに送信します。</p>
    <button type="submit" autofocus>キャンセル</button>
    <button type="submit" class="study-primary" value="logout">ログアウトする</button>
  </form>`;
document.body.append(logoutDialog);
const accountStatus = $("steel-account-status");
const syncStatus = $("steel-sync-status");
const conflictPanel = $("steel-conflicts");
const retry = $("steel-retry");
const startupError = $("startup-error");
let sessionFailed = false;
let loginFailed = false;
let sessionTimer;
let loginTimer;
const LOGOUT_PENDING = "architect-steel-logout-pending";
let auth;
let clearingSession;
let afterLogin;
let pendingCount = 0;
let records = [];
const recordMode = $("saved-records") ? "all" : $("favorite-chapters") && !$("mastery-items") ? "stars" : "";


// A request can fail after the browser has already reported that it is online.
function retryLater(error, attempt, run) {
  if (attempt >= 2 || !navigator.onLine || (error.status && error.status < 500)) return;
  const delay = Math.max(2000 * 2 ** attempt, error.retryAfter || 0);
  return setTimeout(() => {
    if (navigator.onLine && !store.signedIn) run(attempt + 1);
  }, delay);
}

function showStartupError() {
  startupError.hidden = store.signedIn || (!sessionFailed && !loginFailed);
  if (!startupError.hidden) {
    startupError.querySelector("span").textContent = sessionFailed
      ? "学習記録を読み込めませんでした。"
      : "Googleログインを読み込めませんでした。";
  }
}

async function request(path, { method = "GET", body, signal, credential, keepalive } = {}) {
  const headers = {};
  if (credential) headers.Authorization = `Bearer ${credential}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const query = recordMode && path === route + "/state" ? "?records=" + recordMode : "";
  const response = await fetch(`/api/v1/${path}${query}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store", redirect: "error", signal, keepalive,
  });
  if (!response.ok) {
    const error = new Error(response.status === 401 ? "Googleで再ログインしてください。" :
      response.status === 403 ? "このアカウントでは利用できません。" : "Sheetsとの同期を確認できませんでした。");
    error.status = response.status;
    const retry = response.headers.get("Retry-After");
    if (retry) error.retryAfter = /^\d+$/.test(retry) ? Number(retry) * 1000 : Math.max(0, Date.parse(retry) - Date.now());
    throw error;
  }
  const data = await response.json();
  if (recordMode && path === route + "/state" && !signal?.aborted) records = data.records ?? [];
  return data;
}

function describeValue(key, value) {
  const kind = recordKind(key);
  if (kind === "session") {
    const set = JSON.parse(value);
    return `${set.day} · 今日の学習 · ${set.done.length}/${set.items.length}問 · ${set.items.map(({ itemId }) => itemId).join("、")}`;
  }
  if (kind === "favorite") return value === "true" ? "登録" : "解除";
  return value || "メモなし";
}

function showConflictOptions(conflicts) {
  conflictPanel.hidden = !conflicts.size;
  conflictPanel.replaceChildren();
  if (!conflicts.size) return;
  const title = document.createElement("h2");
  title.textContent = "競合した記録を確認";
  conflictPanel.append(title);
  for (const [key, alternatives] of conflicts) {
    const group = document.createElement("fieldset");
    const label = document.createElement("legend");
    label.textContent = recordKind(key) === "session" ? sessionLabel(key) : `理解メモ ${key.split(":").at(-1)}`;
    group.append(label);
    for (const record of alternatives) {
      const details = document.createElement("p");
      details.textContent = describeValue(key, record.value);
      const choose = document.createElement("button");
      choose.type = "button";
      choose.textContent = "こちらを採用";
      choose.addEventListener("click", () => {
        try { store.enqueue([{ key, value: record.value, revision: record.revision }], "resolve"); }
        catch (error) { syncStatus.textContent = error.message; }
      });
      group.append(details, choose);
    }
    conflictPanel.append(group);
  }
}

// When a learner switches subjects before the debounce expires, an old
// tab may never wake up. Drain only this signed-in owner's pending queues.
const background = new Map();
function resumePending() {
  if (!store.signedIn || !auth || !navigator.onLine) return;
  const { owner } = store;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    const other = /^architect-(steel|construction|planning|environment|law)-sync:v1:/.exec(key)?.[1];
    if (!other || other === route || !key.startsWith("architect-" + other + "-sync:v1:" + owner + ":")) continue;
    if (background.has(other)) {
      background.get(other).online();
      continue;
    }
    const pending = createSteelStore({ request, route: other, notify({ reason, pending: count }) {
      if (reason === "auth" || (reason === "sync" && !count)) {
        background.delete(other);
        pending.disconnect();
      }
    } });
    pending.connect({ owner, operations: [] }, auth.controller.signal);
    background.set(other, pending);
  }
}
function disconnect(message) {
  logoutDialog.close();
  for (const pending of background.values()) pending.disconnect();
  background.clear();
  auth?.controller.abort();
  auth = undefined;
  afterLogin = undefined;
  records = [];
  store.disconnect();
  accountStatus.textContent = message;
}

function clearSession() {
  clearingSession ??= request("auth/session", { method: "DELETE", keepalive: true })
    .then(() => localStorage.removeItem(LOGOUT_PENDING))
    .catch(() => {})
    .finally(() => { clearingSession = undefined; });
  return clearingSession;
}

const store = createSteelStore({
  request, route,
  notify({ reason, valuesChanged, pending, conflicts, connected }) {
    if (reason === "auth") {
      disconnect("ログインを確認できません。再ログインしてください。");
      return;
    }
    pendingCount = pending;
    logoutDialog.querySelector("p").hidden = !pending;
    login.hidden = connected;
    logout.hidden = !connected;
    showStartupError();
    // The normal write queue flushes automatically. Keep the retry notice
    // out of the answer area until a sync fails or the device goes offline.
    retry.hidden = !connected || (reason !== "error" && (!pending || navigator.onLine));
    syncStatus.textContent = !connected ? "" : pending ? `未同期 ${pending}件` :
      reason === "error" || !navigator.onLine ? "Sheetsに未接続" : "Sheetsと同期済み";
    showConflictOptions(conflicts);
    if (reason === "login" || reason === "logout" || reason === "resolve" ||
        valuesChanged && reason !== "queue") {
      document.dispatchEvent(new CustomEvent("architect:steel-state", { detail: { reason } }));
    }
  },
});

globalThis.ArchitectSteel = {
  storage: store.storage, day: jstDay, offset: JST_OFFSET, tierKey: tierKey(chapter),
  initialize() {
    void loadLogin();
    return connect(undefined, 0, globalThis.ArchitectStartup.signal);
  },
  savedTier: (id) => store.storage.getItem(tierKey(id)),
  get records() { return store.signedIn ? records : []; },
  get favoriteDates() { return store.favoriteDates; },
  get signedIn() { return store.signedIn; },
  get owner() { return store.owner; },
  get hasSessionConflict() { return store.conflicts.has(sessionKey); },
  parents: store.parents,
  saveNote: store.write,
  async start(action, { justConnected = false } = {}) {
    if (!store.signedIn) {
      afterLogin = action;
      if (auth) return;
      accountStatus.textContent = "学習を始めるにはGoogleでログインしてください。";
      login.scrollIntoView({ block: "nearest" });
      login.querySelector("button, [role=button], iframe")?.focus();
      return;
    }
    if (!justConnected || pendingCount) await store.refresh();
    if (store.conflicts.has(sessionKey)) throw new Error("先に途中セットの競合を選んでください。");
    action();
  },
};

async function connect(credential, attempt = 0, startupSignal) {
  if (auth && (!credential || store.signedIn || auth.interactive)) return;
  clearTimeout(sessionTimer);
  sessionFailed = false;
  showStartupError();
  auth?.controller.abort();
  const controller = new AbortController();
  const { signal } = controller;
  const session = { controller, interactive: !!credential };
  auth = session;
  if (credential) accountStatus.textContent = "本人確認と学習記録の読み込み中";
  try {
    if (credential) {
      await clearingSession;
      await request("auth/session", { method: "POST", credential, signal });
      localStorage.removeItem(LOGOUT_PENDING);
    } else if (localStorage.getItem(LOGOUT_PENDING)) {
      auth = undefined;
      void clearSession();
      return;
    }
    // The startup deadline only applies to this read, never to later syncs.
    const data = await request(route + "/state", { signal: startupSignal ?? signal });
    if (auth !== session) return;
    store.connect(data, session.controller.signal);
    try { resumePending(); } catch { /* Never block the current book on another queue. */ }
    accountStatus.textContent = "";
    const action = afterLogin;
    afterLogin = undefined;
    if (action) await globalThis.ArchitectSteel.start(action, { justConnected: true });
  } catch (error) {
    if (auth !== session) return;
    if (!store.signedIn) auth = undefined;
    if (!store.signedIn && error.status !== 401 && error.status !== 403) {
      accountStatus.textContent = "";
      sessionFailed = true;
      showStartupError();
      // Only check the session cookie again, never replay a Google credential.
      sessionTimer = retryLater(error, attempt, (next) => connect(undefined, next));
    } else if (credential || error.status !== 401) accountStatus.textContent = error.message;
    else if (afterLogin) void globalThis.ArchitectSteel.start(afterLogin);
  }
}

function onCredential({ credential }) {
  if (typeof credential === "string" && credential) void connect(credential);
}

logout.addEventListener("click", () => {
  const menu = logout.closest("details");
  if (menu) {
    menu.open = false;
    menu.querySelector("summary").focus({ preventScroll: true });
  }
  logoutDialog.returnValue = "";
  logoutDialog.showModal();
});
logoutDialog.addEventListener("click", (event) => {
  if (event.target === logoutDialog) logoutDialog.close();
});
logoutDialog.addEventListener("close", () => {
  if (logoutDialog.returnValue !== "logout" || !store.signedIn) return;
  // An offline logout must survive a reload until the browser can clear the cookie.
  localStorage.setItem(LOGOUT_PENDING, "true");
  disconnect(pendingCount ? "ログアウトしました。未同期の記録は再ログイン後に送信します。" : "ログアウトしました。");
  void clearSession();
});
retry.addEventListener("click", () => void store.refresh().catch(() => {}));
$("startup-retry").addEventListener("click", retryStartup);
window.addEventListener("online", () => {
  store.online();
  try { resumePending(); } catch { /* Keep any unreadable entries on the device. */ }
  retryStartup();
  if (localStorage.getItem(LOGOUT_PENDING)) void clearSession();
});
window.addEventListener("offline", store.online);
function resume() {
  if (store.signedIn) void store.refresh().catch(() => {});
  else if (navigator.onLine) retryStartup();
}
window.addEventListener("focus", resume);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && navigator.onLine) retryStartup();
});
window.addEventListener("storage", store.storageChanged);
window.addEventListener("pageshow", (event) => {
  if (event.persisted) resume();
});

function retryStartup() {
  if (store.signedIn) return;
  if (sessionFailed) void connect();
  if (loginFailed) void loadLogin();
}

async function loadLogin(attempt = 0) {
  clearTimeout(loginTimer);
  login.setAttribute("aria-busy", "true");
  loginFailed = false;
  showStartupError();
  // Public questions do not need to wait for the sign-in button.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), globalThis.ArchitectStartup.timeoutMs);
  try {
    const { googleClientId } = await request("auth-config", { signal: controller.signal });
    if (!googleClientId) throw new Error("Missing Google client ID");
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.onload = resolve;
      script.onerror = (error) => { script.remove(); reject(error); };
      controller.signal.addEventListener("abort", script.onerror, { once: true });
      document.head.append(script);
    });
    globalThis.google.accounts.id.initialize({ client_id: googleClientId, callback: onCredential, auto_select: false });
    function renderLogin() {
      const theme = document.documentElement.dataset.theme === "dark" ? "filled_black" : "outline";
      if (login.hidden || login.dataset.theme === theme) return;
      login.replaceChildren();
      globalThis.google.accounts.id.renderButton(login, { theme, size: "medium", locale: "ja" });
      login.dataset.theme = theme;
    }
    renderLogin();
    document.addEventListener("architect:appearance", renderLogin);
    document.addEventListener("architect:steel-state", renderLogin);
  } catch (error) {
    loginFailed = true;
    showStartupError();
    loginTimer = retryLater(error, attempt, loadLogin);
  } finally {
    clearTimeout(timeout);
    login.removeAttribute("aria-busy");
  }
}

// Load the page code before checking the cookie so that even a connection
// lost during the check leaves the public view and its retry controls usable.
if ($("saved-records")) await import("./records.js");
else if ($("chapter-list")) await import("./chapter-home.js");
else if ($("favorite-chapters")) await import("./favorite-page.js");
else {
  await Promise.all([import("./catalog.js"), import("./study-navigation.js")]);
  await globalThis.ArchitectSteel.initialize();
  await import("./study-ui.js");
}
