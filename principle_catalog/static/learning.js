import { openLearningStore } from "./learning-store.js";
import { createLearningSync } from "./learning-sync.js";
import { diagnosticQuestions } from "./adaptive-learning.js";
import { action, buttonRow, renderDashboard } from "./learning-dashboard.js";

const $ = (name) => document.querySelector(`#learning-${name}`);
const status = $("status");
const signIn = document.querySelector("#google-sign-in");
const workspace = $("catalog");
const practice = $("practice");
const feedback = $("feedback");
const settings = $("settings");
const choiceFields = $("choice-fields");
const confidence = $("confidence");
const confidenceLabels = { certain: "自信あり", unsure: "不安", guess: "勘" };
let active;
let generation = 0;
let signingIn;
let settingsDirty = false;

async function request(path, { credential, signal, method = "GET", body } = {}) {
  const headers = new Headers();
  if (credential) headers.set("Authorization", `Bearer ${credential}`);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  const response = await fetch(`/api/v1/${path}`, {
    method, body: body === undefined ? undefined : JSON.stringify(body), headers, signal, cache: "no-store", redirect: "error",
  });
  if (!response.ok) {
    const error = new Error(response.status === 401 ? "Google で再ログインしてください。"
      : response.status === 403 ? "このアカウントでは利用できません。" : "学習データを読み込めませんでした。");
    error.status = response.status;
    error.retryAfter = response.headers.get("Retry-After");
    throw error;
  }
  return response.json();
}

function hideSession(message) {
  generation++;
  signingIn?.abort();
  signingIn = undefined;
  if (active) {
    clearTimeout(active.dashboardTimer);
    active.sync.stop();
    active.controller.abort();
    active.store.close();
  }
  active = undefined;
  workspace.hidden = true;
  signIn.hidden = false;
  for (const name of ["topics", "lessons", "history", "choices", "plan-items", "review-items", "progress-items", "activity", "run-result", "related"]) {
    $(name).replaceChildren();
  }
  for (const name of ["count", "history-count", "question", "explanation", "feedback", "sync-status", "sync-message",
    "settings-status", "plan-status", "run-status"]) {
    $(name).textContent = "";
  }
  practice.reset();
  settings.reset();
  $("plan-minutes").value = "30";
  settingsDirty = false;
  status.textContent = message;
}

function visibleTimer() {
  let start = document.hidden ? null : performance.now();
  let elapsed = 0;
  return {
    visibility() {
      if (document.hidden && start !== null) { elapsed += performance.now() - start; start = null; }
      else if (!document.hidden && start === null) start = performance.now();
    },
    value: () => Math.round(elapsed + (start === null ? 0 : performance.now() - start)),
  };
}

function flowQuestions(session) {
  return session.flow ? session.flow.questionRefs.map(([id]) => session.questionById.get(id)) : session.catalog.questions;
}

function renderFlowPanels(session) {
  const diagnostic = session.flow?.mode === "diagnostic" && !session.flowFinished;
  for (const id of ["dashboard", "progress-panel", "history-panel"]) $(id).hidden = diagnostic;
  $("regular").hidden = !session.flow;
  $("run-result").hidden = !session.flowFinished;
  $("run-status").hidden = !session.flow;
  $("practice-title").textContent = session.flow?.mode === "diagnostic" ? "診断" : session.flow?.mode === "review" ? "復習" : "演習";
}

function showQuestion(session, index) {
  session.flowFinished = false;
  session.index = index;
  session.answerId = null;
  const questions = flowQuestions(session);
  const question = questions[index];
  renderFlowPanels(session);
  $("empty").hidden = Boolean(question);
  practice.hidden = !question;
  if (!question) return;

  if (session.flow) {
    const label = session.flow.mode === "diagnostic" ? "診断" : session.flow.mode === "review" ? "復習" : "今日の演習";
    const guidance = session.flow.mode === "diagnostic" ? " · 全問の回答後に正誤と解説を表示します。" : "";
    $("run-status").textContent = `${label} ${index + 1} / ${questions.length}問 · この問題を含め残り ${questions.length - index}問${guidance}`;
  }
  $("question").textContent = question.stem;
  $("choices").replaceChildren();
  for (const choice of question.choices) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "choice";
    input.value = choice.id;
    input.required = true;
    label.append(input, ` ${choice.text}`);
    $("choices").append(label);
  }
  practice.reset();
  choiceFields.disabled = false;
  confidence.disabled = false;
  $("answer").disabled = false;
  $("next").hidden = true;
  $("next").textContent = session.flow && index + 1 === questions.length ? "結果を見る" : "次の問題へ";
  $("explanation").hidden = true;
  $("explanation").textContent = "";
  $("related").hidden = true;
  $("related").replaceChildren();
  feedback.textContent = "";
  session.timing = visibleTimer();
}

function restoreFlow(value, questionById) {
  if (!value || !["diagnostic", "review", "practice"].includes(value.mode) ||
      !Array.isArray(value.questionRefs) || !value.questionRefs.length ||
      !Array.isArray(value.answers) || value.answers.length > value.questionRefs.length ||
      !value.questionRefs.every((ref) => Array.isArray(ref) && questionById.get(ref[0])?.revision === ref[1])) return null;
  return value;
}

function finishFlow(session) {
  session.flowFinished = true;
  renderFlowPanels(session);
  practice.hidden = true;
  $("run-status").textContent = session.flow.mode === "diagnostic" ? "診断が完了しました。" : "このセットを完了しました。";
  renderRunResult(session);
}

function renderRunResult(session) {
  if (!session.flowFinished) return;
  const answers = new Map(session.state.attempts.map((row) => [row.eventId, row]));
  const rejected = new Set(session.entries.filter((row) => row.rejected).map((row) => row.eventId));
  const questions = flowQuestions(session);
  const byTopic = new Map();
  const details = document.createElement("ol");
  details.className = "learning-items";
  for (const [index, answer] of session.flow.answers.entries()) {
    const question = questions[index];
    const row = answers.get(answer.eventId) ?? session.acknowledged.get(answer.eventId) ?? answer;
    const current = byTopic.get(question.topicId) ?? { count: 0, correct: 0, certain: 0, unsure: 0, guess: 0 };
    current.count++;
    current.correct += Number(row.isCorrect);
    current[row.confidence]++;
    byTopic.set(question.topicId, current);
    const item = document.createElement("li");
    const clue = document.createElement("p");
    clue.className = "learning-text";
    clue.textContent = question.explanationMarkdown;
    const heading = document.createElement("strong");
    const confirmed = answers.has(answer.eventId) || session.acknowledged.has(answer.eventId);
    const syncLabel = confirmed ? "" : rejected.has(answer.eventId) ? "・要確認" : "・未同期";
    heading.textContent = `${question.stem} · ${row.isCorrect ? "正解" : "不正解"} · 自信度 ${confidenceLabels[row.confidence]}${syncLabel}`;
    item.append(heading, clue, buttonRow(action("関連教材・前提を見る", () => showTopic(session, question.topicId))));
    details.append(item);
  }
  const summary = document.createElement("ul");
  summary.className = "learning-items";
  for (const [id, row] of byTopic) {
    const item = document.createElement("li");
    item.textContent = `${session.topicById.get(id).title} · 正答 ${row.correct} / ${row.count}問 · 自信あり ${row.certain}・不安 ${row.unsure}・勘 ${row.guess}`;
    summary.append(item);
  }
  $("run-result").replaceChildren(summary, details, buttonRow(action("今日の学習へ戻る", () => $("plan-minutes").focus())));
}

async function startFlow(session, mode, questions) {
  if (active !== session || session.savingAnswer || session.changingFlow || (mode && !questions.length)) return;
  const flow = mode ? { mode, questionRefs: questions.map((q) => [q.questionId, q.revision]), answers: [] } : null;
  session.changingFlow = true;
  try {
    await session.store.putCache("flow", flow);
    if (active !== session) return;
    session.flow = flow;
    showQuestion(session, 0);
    renderRecords(session);
    $("practice-title").focus();
  } catch {
    if (active === session) $("sync-message").textContent = "学習セットをこの端末に保存できませんでした。";
  } finally {
    session.changingFlow = false;
  }
}

function showTopic(session, id) {
  const item = session.topicElements.get(id);
  item?.focus();
}

function showLesson(session, lesson) {
  const controls = session.lessonButtons.get(`${lesson.lessonId}/${lesson.revision}`);
  if (!controls) return;
  controls.detail.open = true;
  controls.detail.querySelector("summary").focus();
}

function renderAdaptive(session, attempts) {
  clearTimeout(session.dashboardTimer);
  if ($("dashboard").hidden) return;
  const lessonEvents = new Map(session.state.lessonEvents.map((event) => [event.eventId, event]));
  for (const event of session.acknowledgedLessons.values()) lessonEvents.set(event.eventId, event);
  for (const row of session.entries) if (row.kind === "lesson" && !row.rejected) lessonEvents.set(row.eventId, row.event);
  const now = Date.now();
  const { dueQuestions, nextDue } = renderDashboard($, session, attempts, [...lessonEvents.values()], {
    lesson: (lesson) => showLesson(session, lesson),
    topic: (id) => showTopic(session, id),
    questions: (mode, questions) => startFlow(session, mode, questions),
  }, now);
  session.dueQuestions = dueQuestions;
  const delay = nextDue ? Math.min(60_000, Math.max(1, Date.parse(nextDue) - now)) : 60_000;
  session.dashboardTimer = setTimeout(() => {
    if (active === session) renderAdaptive(session, attempts);
  }, delay);
}

function renderLessons(session) {
  const completed = new Set([...session.state.lessonEvents, ...session.acknowledgedLessons.values()]
    .map((event) => `${event.lessonId}/${event.lessonRevision}`));
  const pending = new Set(session.entries.filter((row) => row.kind === "lesson" && !row.rejected)
    .map(({ event }) => `${event.lessonId}/${event.lessonRevision}`));
  for (const lesson of session.catalog.lessons) {
    const key = `${lesson.lessonId}/${lesson.revision}`;
    const controls = session.lessonButtons.get(key);
    controls.button.disabled = completed.has(key) || pending.has(key) || controls.saving;
    controls.button.textContent = completed.has(key) ? "学習済み" : pending.has(key) ? "未同期の完了記録" : "学習済みにする";
  }
}

function renderRecords(session) {
  const attempts = new Map(session.state.attempts.map((row) => [row.eventId, { ...row, synced: true }]));
  for (const [id, row] of session.acknowledged) if (!attempts.has(id)) attempts.set(id, row);
  for (const row of session.entries) {
    if (row.kind === "attempt" && !attempts.has(row.eventId)) attempts.set(row.eventId, {
      ...row.event, rejected: row.rejected, isCorrect: row.event.selectedChoiceId === row.localCorrectChoiceId,
    });
  }
  const pending = session.entries.filter((row) => !row.rejected).length;
  const needsReview = session.entries.filter((row) => row.rejected || row.manual).length;
  $("sync-status").textContent = `未同期 ${pending}件。要確認 ${needsReview}件。${navigator.onLine ? "" : " オフラインです。"}`;
  $("retry").disabled = !navigator.onLine;
  $("save-settings").disabled = !navigator.onLine || session.savingSettings;
  $("history-count").textContent = `回答 ${attempts.size}件`;
  $("history").replaceChildren();
  const ordered = [...attempts.values()].sort((a, b) => b.answeredAt.localeCompare(a.answeredAt) || a.eventId.localeCompare(b.eventId));
  for (const row of ordered.slice(0, 10)) {
    const item = document.createElement("li");
    const label = row.rejected ? "要確認" : !row.synced ? "未同期" : row.isCorrect ? "正解" : "不正解";
    const question = session.questionById.get(row.questionId);
    item.textContent = `${label}・${confidenceLabels[row.confidence]}・${question?.revision === row.questionRevision ? question.stem : row.questionId}`;
    $("history").append(item);
  }
  renderLessons(session);
  renderAdaptive(session, ordered.filter((row) => !row.rejected).reverse());
  renderRunResult(session);
}

function renderCatalog(session) {
  const { topics, lessons, questions } = session.catalog;
  $("count").textContent = `${topics.length}トピック・教材${lessons.length}件・問題${questions.length}問`;
  for (const topic of topics) {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.tabIndex = -1;
    title.textContent = topic.title;
    session.topicElements.set(topic.topicId, title);
    item.append(title);
    if (topic.summary) {
      const summary = document.createElement("p");
      summary.textContent = topic.summary;
      item.append(summary);
    }
    if (topic.prerequisiteIds.length) {
      const links = buttonRow();
      for (const id of topic.prerequisiteIds) links.append(
        action(`前提：${session.topicById.get(id).title}`, () => showTopic(session, id)),
      );
      item.append(links);
    }
    const resources = buttonRow();
    for (const lesson of lessons.filter((entry) => entry.topicId === topic.topicId)) {
      resources.append(action(`教材を開く：${lesson.title}`, () => showLesson(session, lesson)));
    }
    const related = questions.filter((question) => question.topicId === topic.topicId);
    if (related.length) resources.append(action("関連問題を解く", () => startFlow(session, "practice", related)));
    if (resources.childElementCount) item.append(resources);
    $("topics").append(item);
  }
  for (const lesson of lessons) {
    const detail = document.createElement("details");
    const title = document.createElement("summary");
    const body = document.createElement("p");
    const actions = document.createElement("div");
    const button = document.createElement("button");
    title.textContent = lesson.title;
    body.textContent = lesson.bodyMarkdown;
    body.className = "learning-text";
    actions.className = "study-actions";
    button.type = "button";
    actions.append(button);
    const sources = document.createElement("ul");
    for (const id of lesson.sourceIds) {
      const source = session.sourceById.get(id);
      if (!source) continue;
      const item = document.createElement("li");
      item.textContent = `出典：${source.title} · ${source.locator}`;
      sources.append(item);
    }
    detail.append(title, body, actions);
    if (sources.childElementCount) detail.insertBefore(sources, actions);
    $("lessons").append(detail);
    const controls = { button, detail, saving: false };
    session.lessonButtons.set(`${lesson.lessonId}/${lesson.revision}`, controls);
    button.addEventListener("click", async () => {
      if (active !== session || controls.saving) return;
      controls.saving = true;
      button.disabled = true;
      try {
        await enqueue(session, "lesson", { eventId: crypto.randomUUID(), lessonId: lesson.lessonId,
          lessonRevision: lesson.revision, eventType: "completed", occurredAt: new Date().toISOString() });
      } catch { if (active === session) $("sync-message").textContent = "教材完了をこの端末に保存できませんでした。"; }
      finally { controls.saving = false; if (active === session) renderLessons(session); }
    });
  }
}

async function setState(session, state) {
  if (active !== session || state.serverTime < session.state.serverTime) return;
  session.state = state;
  for (const row of state.attempts) session.acknowledged.delete(row.eventId);
  for (const row of state.lessonEvents) session.acknowledgedLessons.delete(row.eventId);
  if (!settingsDirty) {
    $("minutes").value = String(state.settings.dailyMinutes);
    $("exam").value = state.settings.targetExamDate ?? "";
  }
  if (!session.planTimeChanged) $("plan-minutes").value = String(state.settings.dailyMinutes);
  renderRecords(session);
  await session.store.putCache("state", state);
}

async function enqueue(session, kind, event, localCorrectChoiceId, flow) {
  const row = { eventId: event.eventId, kind, event, localCorrectChoiceId };
  await session.store.enqueue(row, flow);
  if (active !== session) return;
  if (flow) session.flow = flow;
  session.entries = [...session.entries, row];
  renderRecords(session);
  session.sync.schedule();
}

function readAcks(session, batch, results) {
  let corrected = false;
  for (const row of batch) {
    const result = results.get(row.eventId);
    if (result.status === "rejected") continue;
    if (row.kind === "lesson") {
      session.acknowledgedLessons.set(row.eventId, row.event);
      continue;
    }
    session.acknowledged.set(row.eventId, { ...row.event, isCorrect: result.isCorrect, synced: true });
    const defer = row.event.mode === "diagnostic" && session.flow?.mode === "diagnostic" && !session.flowFinished;
    corrected ||= !defer && result.correctChoiceId !== row.localCorrectChoiceId;
    if (row.eventId === session.answerId) feedback.textContent = defer ? "回答を記録しました。同期済みです。"
      : `${result.isCorrect ? "正解" : "不正解"}。同期済みです。`;
  }
  if (corrected) $("sync-message").textContent = "サーバー採点結果で正誤を更新しました。";
  else if (batch.some((row) => row.kind === "attempt")) $("sync-message").textContent = "";
}

async function fetchOrCache(session, key) {
  let data;
  try { data = await session.request(key); }
  catch (error) {
    if (error.status === 401 || error.status === 403) throw error;
    data = await session.store.cache(key);
    if (!data) throw error;
    session.cached = true;
    return data;
  }
  await session.store.putCache(key, data);
  return data;
}

async function onCredential({ credential }) {
  if (active || signingIn) return;
  const attempt = ++generation;
  const controller = new AbortController();
  signingIn = controller;
  const call = (path, options) => request(path, { ...options, credential, signal: controller.signal });
  let store;
  status.textContent = "本人確認と教材の読み込みをしています。";
  try {
    const { userId } = await call("me");
    if (userId !== "owner") throw new Error("アカウントを確認できませんでした。");
    store = await openLearningStore(userId);
    const session = { controller, store, request: call, lessonButtons: new Map(), topicElements: new Map(),
      acknowledged: new Map(), acknowledgedLessons: new Map() };
    let savedFlow;
    [session.catalog, session.state, session.entries, savedFlow] = await Promise.all([
      fetchOrCache(session, "catalog"), fetchOrCache(session, "state"), store.entries(), store.cache("flow"),
    ]);
    if (attempt !== generation) { store.close(); return; }
    session.topicById = new Map(session.catalog.topics.map((entry) => [entry.topicId, entry]));
    session.questionById = new Map(session.catalog.questions.map((entry) => [entry.questionId, entry]));
    session.lessonById = new Map(session.catalog.lessons.map((entry) => [entry.lessonId, entry]));
    session.sourceById = new Map(session.catalog.sources.map((entry) => [entry.sourceId, entry]));
    session.flow = restoreFlow(savedFlow, session.questionById);
    session.sync = createLearningSync({
      store, request: call, online: () => navigator.onLine,
      onEntries(entries) { session.entries = entries; renderRecords(session); },
      onState: (data) => setState(session, data),
      onAck: (batch, results) => readAcks(session, batch, results),
      onError(message) { $("sync-message").textContent = message; },
      onAuth(code) { hideSession(code === 401 ? "ログインの有効期限が切れました。再ログインしてください。" : "このアカウントでは利用できません。"); },
    });
    active = session;
    signingIn = undefined;
    signIn.hidden = true;
    workspace.hidden = false;
    $("sign-out").disabled = false;
    status.textContent = session.cached ? "本人確認が完了しました。前回のデータを表示しています。" : "本人確認が完了しました。";
    renderCatalog(session);
    if (session.flow && session.flow.answers.length === session.flow.questionRefs.length) finishFlow(session);
    else showQuestion(session, session.flow?.answers.length ?? 0);
    if (savedFlow && !session.flow) $("sync-message").textContent = "問題が更新されたため、通常の演習を表示しています。保存済みの回答は履歴に残ります。";
    await setState(session, session.state);
    if (active === session) (session.cached ? session.sync.reconnect() : session.sync.schedule());
  } catch (error) {
    store?.close();
    if (attempt === generation) hideSession(error.status === 403 ? "このアカウントでは利用できません。" : "本人確認または教材の読み込みを完了できませんでした。再試行してください。");
  }
}

practice.addEventListener("submit", async (e) => {
  e.preventDefault();
  const session = active;
  if (!session || $("answer").disabled || session.changingFlow) return;
  const question = flowQuestions(session)[session.index];
  const selectedChoiceId = new FormData(practice).get("choice");
  const eventId = crypto.randomUUID();
  const elapsedMs = session.timing.value();
  const event = { eventId, questionId: question.questionId, questionRevision: question.revision, mode: session.flow?.mode ?? "practice",
    selectedChoiceId, confidence: confidence.value, elapsedMs, answeredAt: new Date().toISOString() };
  if (!question.choices.some((choice) => choice.id === selectedChoiceId) || !event.confidence) return;
  const isCorrect = selectedChoiceId === question.correctChoiceId;
  const flow = session.flow ? { ...session.flow, answers: [...session.flow.answers, { eventId, confidence: event.confidence, isCorrect }] } : null;
  $("answer").disabled = true;
  session.savingAnswer = true;
  try {
    await enqueue(session, "attempt", event, question.correctChoiceId, flow);
    if (active !== session) return;
    session.answerId = eventId;
    choiceFields.disabled = true;
    confidence.disabled = true;
    $("next").hidden = false;
    const diagnostic = event.mode === "diagnostic";
    feedback.textContent = `${diagnostic ? "回答を記録しました" : isCorrect ? "正解" : "不正解"}。この端末に保存しました。未同期です。`;
    if (!diagnostic) {
      $("explanation").textContent = question.explanationMarkdown;
      $("explanation").hidden = false;
      $("related").append(action("関連教材・前提を見る", () => showTopic(session, question.topicId)));
      $("related").hidden = false;
    }
  } catch {
    if (active === session) { feedback.textContent = "回答をこの端末に保存できませんでした。"; $("answer").disabled = false; }
  } finally {
    session.savingAnswer = false;
  }
});

$("next").addEventListener("click", () => {
  const session = active;
  if (!session || session.changingFlow) return;
  const next = session.index + 1;
  if (session.flow && next === session.flow.questionRefs.length) {
    finishFlow(session);
    renderRecords(session);
  } else showQuestion(session, next % flowQuestions(session).length);
  $("practice-title").focus();
});

$("plan-minutes").addEventListener("change", () => {
  if (!active) return;
  active.planTimeChanged = true;
  renderRecords(active);
});
$("start-diagnostic").addEventListener("click", () => {
  if (active) void startFlow(active, "diagnostic", diagnosticQuestions(active.catalog.questions));
});
$("start-review").addEventListener("click", () => {
  if (active) void startFlow(active, "review", active.dueQuestions);
});
$("regular").addEventListener("click", () => {
  if (active) void startFlow(active, null, []);
});

settings.addEventListener("input", () => { settingsDirty = true; });
settings.addEventListener("submit", async (e) => {
  e.preventDefault();
  const session = active;
  if (!session || session.savingSettings) return;
  session.savingSettings = true;
  $("save-settings").disabled = true;
  try {
    const body = { dailyMinutes: Number($("minutes").value), targetExamDate: $("exam").value || null };
    const state = await session.request("settings", { method: "PUT", body });
    if (active !== session) return;
    settingsDirty = false;
    await setState(session, state);
    $("settings-status").textContent = "学習設定を保存しました。";
  } catch { if (active === session) $("settings-status").textContent = "学習設定を保存できませんでした。"; }
  finally { session.savingSettings = false; if (active === session) renderRecords(session); }
});

$("retry").addEventListener("click", async () => {
  if (!active) return;
  try { await active.sync.retry(); }
  catch { $("sync-message").textContent = "同期を再試行できませんでした。"; }
});

$("sign-out").addEventListener("click", async () => {
  const session = active;
  if (!session || $("sign-out").disabled) return;
  $("sign-out").disabled = true;
  try {
    const entries = await session.store.entries();
    if (active !== session) return;
    if (entries.length && !window.confirm(`この端末に未同期または要確認の記録が${entries.length}件あります。破棄してログアウトしますか。`)) return;
    session.sync.stop();
    session.controller.abort();
    workspace.hidden = true;
    await session.store.clear();
    hideSession("ログアウトしました。");
  } catch { hideSession("ログアウトしましたが、この端末のキャッシュを消去できませんでした。"); }
  finally { $("sign-out").disabled = false; }
});

function saveFile(data, name, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("export").addEventListener("click", () => {
  if (active) saveFile(JSON.stringify({ state: active.state, unsynced: active.entries }, null, 2), "architect-study-learning.json", "application/json");
});

$("export-csv").addEventListener("click", () => {
  if (!active) return;
  const columns = ["eventId", "questionId", "questionRevision", "answeredAt", "selectedChoiceId", "correctChoiceId", "isCorrect", "confidence", "elapsedMs"];
  const csv = [columns, ...active.state.attempts.map((row) => columns.map((key) => row[key] ?? ""))]
    .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\r\n");
  saveFile(csv, "architect-study-attempts.csv", "text/csv;charset=utf-8");
});

window.addEventListener("online", () => { if (active) { renderRecords(active); active.sync.reconnect(); } });
window.addEventListener("offline", () => { if (active) renderRecords(active); });
document.addEventListener("visibilitychange", () => active?.timing?.visibility());

async function start() {
  const { googleClientId } = await request("auth-config");
  if (!googleClientId) { status.textContent = "この環境では Google ログインは未設定です。"; return; }
  const script = document.createElement("script");
  script.src = "https://accounts.google.com/gsi/client";
  script.async = true;
  await new Promise((resolve, reject) => {
    script.addEventListener("load", resolve, { once: true });
    script.addEventListener("error", reject, { once: true });
    document.head.append(script);
  });
  google.accounts.id.initialize({ client_id: googleClientId, callback: onCredential });
  google.accounts.id.renderButton(signIn, { type: "standard", theme: "outline" });
  status.textContent = "Google アカウントでログインしてください。";
}

start().catch(() => { status.textContent = "Google ログインを開始できませんでした。"; });
