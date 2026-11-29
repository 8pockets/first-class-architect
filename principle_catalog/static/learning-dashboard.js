import { dailyPlan, deriveLearning, jstDay } from "./adaptive-learning.js";

const kindLabels = { lesson: "基礎教材", review: "復習", practice: "新規演習" };
const subjects = { structure: "構造", planning: "計画", environment: "環境・設備", law: "法規", construction: "施工" };
const reasons = { incorrect: "前回は誤答", uncertain: "前回の正解は自信が不十分", scheduled: "間隔を空けた確認" };
const dateTime = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
});
const percent = (value) => `${Math.round(value * 100)}%`;

export function action(label, run) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", run);
  return button;
}

export function buttonRow(...buttons) {
  const row = document.createElement("div");
  row.className = "study-actions";
  row.append(...buttons);
  return row;
}

function listItem(text, content) {
  const item = document.createElement("li");
  if (text) item.textContent = text;
  if (content) item.append(buttonRow(content));
  return item;
}

export function renderDashboard($, session, attempts, lessonEvents, actions, now) {
  const { catalog, topicById, questionById, lessonById } = session;
  const progress = deriveLearning(catalog, attempts, now);
  const plan = dailyPlan(catalog, progress, lessonEvents, Number($("plan-minutes").value));
  const due = progress.reviewQueue.filter((row) => row.due);
  const date = jstDay(now);
  const budget = plan.overBudget ? "（目安時間超過）" : "";
  const estimate = plan.items.length ? ` · 計画の目安 ${plan.estimatedMinutes}分${budget}` : " · 今日の候補はありません";
  $("plan-status").textContent = `${date} · 期限到来 ${due.length}問${estimate}`;
  $("start-diagnostic").disabled = !catalog.questions.length;
  $("start-review").disabled = !due.length;

  $("plan-items").replaceChildren(...plan.items.map((row) => {
    const lesson = row.kind === "lesson" ? lessonById.get(row.id) : undefined;
    const question = lesson ? undefined : questionById.get(row.id);
    const name = lesson?.title ?? question?.stem ?? row.id;
    const label = `${kindLabels[row.kind]}：${name}（約${row.minutes}分）`;
    const item = listItem();
    for (const id of row.prerequisiteTopicIds) {
      const topic = topicById.get(id);
      if (topic) item.append(buttonRow(action(`前提を確認：${topic.title}`, () => actions.topic(id))));
    }
    item.append(buttonRow(action(label, () => lesson ? actions.lesson(lesson) : actions.questions(row.kind, [question]))));
    return item;
  }));

  $("review-items").replaceChildren(...(progress.reviewQueue.length ? progress.reviewQueue.map((row) => {
    const question = questionById.get(row.questionId);
    const label = `${row.due ? "期限到来" : "予定"} · ${dateTime.format(new Date(row.dueAt))} JST · ${question.stem} · ${reasons[row.reason]}`
      + (row.misconception ? " · 自信のあった誤答" : "");
    return listItem(label, row.due ? action("この問題を復習する", () => actions.questions("review", [question])) : null);
  }) : [listItem("復習予定はありません。")]));

  const weakest = [...progress.mastery].sort((left, right) => (left.mastery ?? 101) - (right.mastery ?? 101));
  $("progress-items").replaceChildren(...(weakest.length ? weakest.map((row) => {
    const topic = topicById.get(row.topicId);
    const mastery = row.mastery === null ? "未判定" : `${Math.round(row.mastery)} / 100`;
    const coverage = row.coverage === null ? "出題なし" : `${row.answered} / ${row.published}問（${percent(row.coverage)}）`;
    const sample = row.coverage !== null && row.coverage > 0 && row.coverage < 0.5 ? " · 判定材料不足" : "";
    const mistakes = row.misconceptions ? ` · 自信のあった誤答 ${row.misconceptions}問` : "";
    const accuracy = row.accuracy === null ? "未集計" : percent(row.accuracy);
    return listItem(
      `${subjects[topic.subject]} · ${topic.title} · 理解度 ${mastery} · カバー率 ${coverage} · 正答率 ${accuracy} · 試行 ${row.attempts}回${sample}${mistakes}`,
      action("教材・前提を見る", () => actions.topic(row.topicId)),
    );
  }) : [listItem("表示できるトピックがありません。")]));

  const recent = progress.activity.filter((day) => day.attempts).reverse();
  $("activity").replaceChildren(...(recent.length ? recent.map((day) => {
    const seconds = Math.round(day.elapsedMs / 1000);
    const duration = day.timedAttempts ? `${Math.floor(seconds / 60)}分${seconds % 60}秒` : "計測なし";
    return listItem(`${day.day} · 回答 ${day.attempts}回 · ${duration}`);
  }) : [listItem("直近14日に回答はありません。")]));
  return {
    dueQuestions: due.map((row) => questionById.get(row.questionId)),
    nextDue: progress.reviewQueue.find((row) => !row.due)?.dueAt,
  };
}
