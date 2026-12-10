import { exportTransfer, parseTransfer, planTransfer } from "./history-transfer.js";
import { JST_OFFSET, jstDay, recordKind, tierKey } from "./steel-journal.js";
import { createSteelStore } from "./steel-store.js";

const $ = (id) => document.getElementById(id);
const sessions = globalThis.ArchitectStudySession;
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
const accountStatus = $("steel-account-status");
const syncStatus = $("steel-sync-status");
const conflictPanel = $("steel-conflicts");
const transfer = $("steel-transfer");
const retry = $("steel-retry");
const LOGOUT_PENDING = "architect-steel-logout-pending";
let auth;
let clearingSession;
let afterLogin;
let preview;
let pendingCount = 0;

async function request(path, { method = "GET", body, signal, credential, keepalive } = {}) {
  const headers = {};
  if (credential) headers.Authorization = `Bearer ${credential}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`/api/v1/${path}`, {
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
  return response.json();
}

function describeValue(key, value) {
  const kind = recordKind(key);
  if (kind === "session") {
    const set = JSON.parse(value);
    return `${set.day} · ${set.mode === "review" ? "今日の復習" : "今日の10問"} · ${set.done.length}/${set.items.length}問 · ${set.items.map(({ itemId }) => itemId).join("、")}`;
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

function disconnect(message) {
  auth?.controller.abort();
  auth = undefined;
  afterLogin = undefined;
  clearPreview();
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
  request,
  notify({ reason, valuesChanged, pending, conflicts, connected }) {
    if (reason === "auth") {
      disconnect("ログインを確認できません。再ログインしてください。");
      return;
    }
    pendingCount = pending;
    transfer.hidden = !connected;
    login.hidden = connected;
    logout.hidden = !connected;
    retry.hidden = !connected || reason !== "error" && !pending;
    syncStatus.textContent = !connected ? "" : pending ? `未同期 ${pending}件` :
      reason === "error" || !navigator.onLine ? "Sheetsに未接続" : "Sheetsと同期済み";
    showConflictOptions(conflicts);
    if (reason === "login" || reason === "logout" || reason === "resolve" || reason === "import" ||
        valuesChanged && reason !== "queue") {
      document.dispatchEvent(new CustomEvent("architect:steel-state", { detail: { reason } }));
    }
  },
});

globalThis.ArchitectSteel = {
  storage: store.storage, day: jstDay, offset: JST_OFFSET, tierKey: tierKey(chapter),
  get signedIn() { return store.signedIn; },
  get hasSessionConflict() { return store.conflicts.has(sessionKey); },
  parents: store.parents,
  saveNote: store.write,
  async start(action) {
    if (!store.signedIn) {
      afterLogin = action;
      if (auth) return;
      accountStatus.textContent = "学習を始めるにはGoogleでログインしてください。";
      login.scrollIntoView({ block: "nearest" });
      login.querySelector("button, [role=button], iframe")?.focus();
      return;
    }
    await store.refresh();
    if (store.conflicts.has(sessionKey)) throw new Error("先に途中セットの競合を選んでください。");
    action();
  },
};

async function connect(credential) {
  if (auth && (!credential || store.signedIn || auth.interactive)) return;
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
    const data = await request("steel/state", { signal });
    if (auth !== session) return;
    store.connect(data, session.controller.signal);
    accountStatus.textContent = "Google ログイン済み";
    const action = afterLogin;
    afterLogin = undefined;
    if (action) await globalThis.ArchitectSteel.start(action);
  } catch (error) {
    if (auth !== session) return;
    if (!store.signedIn) auth = undefined;
    if (credential || error.status !== 401) accountStatus.textContent = error.message;
    else if (afterLogin) void globalThis.ArchitectSteel.start(afterLogin);
  }
}

function onCredential({ credential }) {
  if (typeof credential === "string" && credential) void connect(credential);
}

function clearPreview() {
  preview = undefined;
  $("steel-import-file").value = "";
  $("steel-import-preview").replaceChildren();
  $("steel-import-status").textContent = "";
  $("steel-import-apply").hidden = true;
}

function previewTransfer(data) {
  const plan = planTransfer(store.transferStorage, data);
  preview = { data, plan };
  const { history, notes, favorites, session } = plan.counts;
  const report = $("steel-import-preview");
  const counts = document.createElement("p");
  counts.textContent = `追加 ${history + notes + favorites + session}件 · 競合 ${plan.conflicts.length}件。履歴 ${history}件、メモ ${notes}件、お気に入り ${favorites}件、途中セット ${session}件。`;
  report.replaceChildren(counts);
  for (const entry of plan.conflicts) {
    const label = document.createElement("label");
    const select = document.createElement("select");
    select.dataset.key = entry.key;
    select.add(new Option("Sheetsの値を維持", "keep"));
    select.add(new Option("引き継ぎデータの値を採用", "replace"));
    label.append(entry.label, select);
    const detail = document.createElement("p");
    detail.textContent = `Sheets「${describeValue(entry.key, entry.before)}」 / 引き継ぎ「${describeValue(entry.key, entry.after)}」`;
    report.append(label, detail);
  }
  $("steel-import-apply").hidden = !plan.changes.length && !plan.conflicts.length;
}

async function prepare(read) {
  clearPreview();
  try {
    const data = parseTransfer(await read());
    await store.refresh();
    if (store.signedIn) previewTransfer(data);
  } catch (error) { $("steel-import-status").textContent = error.message; }
}

$("steel-import-device").addEventListener("click", () => void prepare(() => exportTransfer(window.localStorage)));
$("steel-import-file").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  void prepare(() => {
    if (file.size > globalThis.ArchitectAnswerHistory.MAX_IMPORT_BYTES) throw new Error("移行用ファイルは20 MB以下にしてください。");
    return file.text();
  });
});
$("steel-import-apply").addEventListener("click", async (event) => {
  const selected = preview;
  if (!selected) return;
  const button = event.currentTarget;
  const status = $("steel-import-status");
  button.disabled = true;
  try {
    const replace = new Set([...$("steel-import-preview").querySelectorAll("select")]
      .filter((choice) => choice.value === "replace").map((choice) => choice.dataset.key));
    await store.refresh();
    if (selected !== preview || !store.signedIn) return;
    const current = planTransfer(store.transferStorage, selected.data);
    if (JSON.stringify(current) !== JSON.stringify(selected.plan)) {
      previewTransfer(selected.data);
      status.textContent = "プレビュー後に変更がありました。件数と競合を確認してください。";
      return;
    }
    const changes = [...current.changes, ...current.conflicts.filter(({ key }) => replace.has(key))];
    store.enqueue(changes.map(({ key, after }) => ({ key, value: after })), "import");
    clearPreview();
    try {
      await store.refresh();
      if (store.signedIn) status.textContent = `${changes.length}件を取り込みました。`;
    } catch {
      if (store.signedIn) status.textContent = `${changes.length}件の同期を待っています。`;
    }
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
});
$("steel-backup").addEventListener("click", () => {
  try {
    const json = exportTransfer(store.storage);
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `steel-history-${jstDay(new Date())}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) { $("steel-import-status").textContent = error.message; }
});
logout.addEventListener("click", () => {
  // An offline logout must survive a reload until the browser can clear the cookie.
  localStorage.setItem(LOGOUT_PENDING, "true");
  disconnect(pendingCount ? "ログアウトしました。未同期の記録は再ログイン後に送信します。" : "ログアウトしました。");
  void clearSession();
});
retry.addEventListener("click", () => void store.refresh().catch(() => {}));
window.addEventListener("online", () => {
  store.online();
  if (localStorage.getItem(LOGOUT_PENDING)) void clearSession();
});
window.addEventListener("offline", store.online);
window.addEventListener("focus", () => { if (store.signedIn) void store.refresh().catch(() => {}); });
window.addEventListener("storage", store.storageChanged);
window.addEventListener("pageshow", (event) => {
  if (event.persisted && store.signedIn) void store.refresh().catch(() => {});
});

if ($("chapter-list")) await import("./chapter-home.js");
else {
  await import("./catalog.js");
  await import("./study-navigation.js");
  await import("./study-ui.js");
}

void connect();
try {
  const { googleClientId } = await request("auth-config");
  if (!googleClientId) throw new Error("Googleログインを設定してください。");
  const script = document.createElement("script");
  script.src = "https://accounts.google.com/gsi/client";
  script.addEventListener("load", () => {
    globalThis.google.accounts.id.initialize({ client_id: googleClientId, callback: onCredential, auto_select: false });
    globalThis.google.accounts.id.renderButton(login, { theme: "outline", size: "medium", locale: "ja" });
  });
  script.addEventListener("error", () => {
    if (!store.signedIn) accountStatus.textContent = "Googleログインを読み込めませんでした。";
  });
  document.head.append(script);
} catch (error) {
  if (!store.signedIn) accountStatus.textContent = error.message;
}
