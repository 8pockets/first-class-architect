(() => {
  "use strict";

  const root = document.querySelector("[data-catalog-root]");
  const cloud = globalThis.ArchitectSteel;
  const storage = cloud ? () => cloud.storage : () => window.localStorage;
  const studyDay = (date = new Date()) => (cloud?.day ?? globalThis.ArchitectAnswerHistory.localDay)(date);
  const search = document.querySelector("#catalog-search");
  const progress = document.querySelector("#progress-filter");
  const sourceKind = document.querySelector("#source-kind-filter");
  const coverage = document.querySelector("#coverage-filter");
  const priority = document.querySelector("#priority-filter");
  const reviewFilter = document.querySelector("#review-filter");
  const levelFilter = document.getElementById("mastery-filter");
  const favoritePage = document.getElementById("favorite-chapters");
  const favoriteCount = document.getElementById("favorite-count");
  const favoriteStatus = document.querySelector("#favorite-status");
  const historyStatus = document.querySelector("#history-status");
  const toggleVisibleAnswers = document.querySelector("#toggle-visible-answers");
  const answerToggleButtons = [toggleVisibleAnswers, document.querySelector("#study-toggle-answers")].filter(Boolean);
  const typeButtons = [...document.querySelectorAll("[data-filter-type]")];
  const reset = document.querySelector("#reset-filters");
  const visibleCount = document.querySelector("#visible-count");
  const empty = document.querySelector("#empty-state");

  if (!root || !empty || (!favoritePage && !(search && progress && sourceKind && coverage && reset && visibleCount))) return;

  const cards = [];
  const sections = [...root.querySelectorAll("[data-catalog-section]")];
  const groups = [...root.querySelectorAll("[data-catalog-group]")];
  const disclosures = [];
  const choicesByCard = new Map();
  const studyCardList = document.getElementById("study-card-list");
  const cardLocations = new Map();
  const FAVORITE_PREFIX = "architect-steel-favorites:v1:item:";
  const favorites = new Map();
  let catalogProjection = !favoritePage;
  let catalogScope = "";
  const reportFavorite = (message, failure = false) => {
    if (!favoriteStatus) return;
    favoriteStatus.textContent = message;
    favoriteStatus.dataset.error = String(failure);
    favoriteStatus.dataset.notice = String(failure);
  };
  const renderFavorite = (card) => {
    const button = card.querySelector("[data-favorite-toggle]");
    if (!button || !card.dataset.studyId) return;
    const selected = favorites.get(card.dataset.studyId) === true;
    button.hidden = false;
    button.setAttribute("aria-pressed", String(selected));
    button.setAttribute("title", selected ? "お気に入りを解除" : "お気に入りに追加");
  };
  const updateFavoriteCount = () => {
    if (favoritePage || !favoriteCount) return;
    const total = [...favorites.values()].filter(Boolean).length;
    favoriteCount.textContent = cloud && !cloud.signedIn ? "" : `（${total}問）`;
  };
  const refreshFavorites = () => {
    try {
      // Per-item keys avoid overwriting unrelated favorites from another tab.
      const next = new Map();
      for (const card of cards) {
        if (card.dataset.studyId && card.querySelector("[data-favorite-toggle]")) {
          next.set(card.dataset.studyId,
            storage().getItem(FAVORITE_PREFIX + card.dataset.studyId) === "true");
        }
      }
      favorites.clear();
      for (const [id, selected] of next) favorites.set(id, selected);
      for (const card of cards) renderFavorite(card);
      updateFavoriteCount();
      reportFavorite("");
      return true;
    } catch {
      reportFavorite("お気に入りを読み込めません。ブラウザの保存設定を確認してください。", true);
      return false;
    }
  };
  const restoreCardOrder = () => {
    for (const [card, marker] of cardLocations) marker.replaceWith(card);
    cardLocations.clear();
    if (studyCardList) studyCardList.hidden = true;
  };
  let activeType = "all";
  const historyAPI = globalThis.ArchitectAnswerHistory;
  const attempts = new Map();
  const viewedDays = new Map();
  const summaries = new Map();
  const publish = (name, detail, cancelable = false) => {
    if (typeof CustomEvent === "function") {
      return document.dispatchEvent?.(new CustomEvent(name, { detail, cancelable }));
    }
  };
  let historyStore = null;
  let historyFailure = false;
  const reportHistory = (message, failure = false) => {
    historyFailure = failure;
    if (historyStatus) {
      historyStatus.textContent = message;
      historyStatus.dataset.error = String(failure);
    }
  };
  const uuid = () => globalThis.crypto.randomUUID();
  const metadata = (card) => ({
    itemId: card.dataset.studyId,
    revision: card.dataset.questionRevision,
    correctChoice: card.dataset.correctChoice,
  });
  const canRecord = (card) =>
    Boolean(historyStore && (!cloud || cloud.signedIn) && card?.dataset.studyId && card.dataset.questionRevision &&
      ["A", "B"].includes(card.dataset.correctChoice));
  const eventTime = (event) =>
    `${new Date(Date.parse(event.at) - event.offsetMinutes * 60000).toISOString().slice(0, 16).replace("T", " ")}（${cloud && event.offsetMinutes === cloud.offset ? "日本時間" : "回答時の現地日時"}）`;
  const answerLabel = (event) => event.correct === null ? "分からない" : event.correct ? "正解" : "不正解";
  function renderResult(result, summary, answer) {
    const { level, previousLevel, latestIndependent } = summary;
    const changed = answer && answer.id === latestIndependent?.id && previousLevel !== level;
    const grade = answer ? answerLabel(answer) + (answer.id === latestIndependent?.id ? "" : " · 同日の練習") + " " : "";
    const label = (changed ? `Lv.${previousLevel} → ` : "") + `Lv.${level} ${historyAPI.masteryNames[level]}`;
    if (result.textContent === grade + label) return;
    const badge = document.createElement("span");
    badge.className = "mastery-badge";
    badge.dataset.level = String(level);
    badge.textContent = label;
    result.dataset.grade = !answer ? "" : answer.correct === null ? "unknown" : answer.correct ? "correct" : "incorrect";
    result.replaceChildren(...(grade ? [grade, badge] : [badge]));
  }
  const ratingTemplate = document.getElementById("recall-rating-controls");
  const ratingLabel = (rating) => ratingTemplate?.content.querySelector(`[data-rating="${rating}"] span:not(.rating-short)`)?.textContent;
  const stabilityLabel = ({ stability }) => stability < 1 ? "1日未満" : `約${Math.round(stability)}日`;

  function renderRetention(card, summary, today) {
    const row = card.querySelector("[data-retention]");
    if (!row) return;
    const { memory, previousMemory, nextReviewDay, latest, latestIndependent } = summary;
    if (!memory && row.hidden) return;
    row.hidden = !memory;
    const time = row.querySelector("time");
    if (!memory) {
      row.querySelector("[data-before]").textContent = "";
      row.querySelector("[data-after]").textContent = "";
      time.textContent = "";
      time.removeAttribute("datetime");
      return;
    }
    const compare = previousMemory && latest === latestIndependent && memory.day === today;
    row.querySelector("[data-before]").textContent = compare ? stabilityLabel(previousMemory) + " → " : "";
    row.querySelector("[data-after]").textContent = stabilityLabel(memory);
    const [year, month, day] = nextReviewDay.split("-");
    const date = `${year === today.slice(0, 4) ? "" : year + "/"}${Number(month)}/${Number(day)}`;
    time.dateTime = nextReviewDay;
    time.textContent = nextReviewDay === today ? "今日復習" :
      nextReviewDay < today ? `復習日 ${date}` : `次回 ${date}`;
  }

  function renderRating(card, summary, attempt) {
    const slot = card.querySelector("[data-recall-rating]");
    if (!slot || !ratingTemplate) return;
    const target = summary.rateableAnswer;
    slot.hidden = !target || !canRecord(card) || Boolean(attempt && attempt.answer?.id !== target.id);
    if (slot.hidden) {
      if (slot.firstElementChild) {
        slot.replaceChildren();
        delete slot.dataset.answerId;
      }
      return;
    }
    if (!slot.firstElementChild) {
      slot.append(ratingTemplate.content.cloneNode(true));
      for (const button of slot.querySelectorAll("[data-rating]")) {
        button.addEventListener("click", () => {
          if (slot.hidden || !canRecord(card)) return;
          try {
            historyStore.rate({ ...metadata(card), answerId: slot.dataset.answerId, rating: Number(button.dataset.rating) });
            // Updating the assessment never completes another question or changes the active set.
            if (refreshHistory()) reportHistory("");
          } catch (error) {
            const hint = slot.querySelector("[data-rating-hint]");
            hint.dataset.error = "true";
            hint.textContent = "手応えを保存できませんでした。" + error.message;
            reportHistory(hint.textContent, true);
          }
        });
      }
    }
    slot.dataset.answerId = target.id;
    const edit = summary.ratingByAnswer.get(target.id);
    const selected = edit?.rating ?? historyAPI.GOOD;
    const intervals = historyAPI.ratingIntervals(summary);
    for (const button of slot.querySelectorAll("[data-rating]")) {
      const value = Number(button.dataset.rating);
      const days = intervals[value - 1];
      button.setAttribute("aria-pressed", String(selected === value));
      button.querySelector("small").textContent = days === 1 ? "明日" : `${days}日後`;
    }
    const hint = slot.querySelector("[data-rating-hint]");
    hint.dataset.error = "false";
    hint.textContent = !edit || selected === 1
      ? slot.querySelector('[aria-pressed="true"]').title
      : `「${ratingLabel(selected)}」で記録しました。`;
  }

  const renderChoiceFeedback = (card, selected) => {
    const skipped = Boolean(selected) && selected === historyAPI?.UNKNOWN_CHOICE;
    const skip = card.querySelector("[data-answer-skip]");
    if (skip) {
      skip.hidden = !canRecord(card);
      skip.disabled = Boolean(selected);
    }
    for (const choice of choicesByCard.get(card) ?? []) {
      choice.disabled = skipped;
      choice.dataset.solution = String(skipped && choice.dataset.answerChoice === card.dataset.correctChoice);
      choice.dataset.answerFeedback = !selected || skipped ? ""
        : choice.dataset.answerChoice === card.dataset.correctChoice ? "correct"
        : choice.dataset.answerChoice === selected ? "incorrect" : "";
    }
  };

  const renderHistory = (card, events) => {
    const { itemId, revision } = metadata(card);
    if (!itemId || !revision) return;
    const today = studyDay();
    const summary = historyAPI.summarize(events, itemId, revision, today);
    summaries.set(card, summary);
    const result = card.querySelector("[data-answer-result]");
    const details = card.querySelector("[data-answer-status-details]");
    const attempt = attempts.get(card);
    const answer = attempt?.answer;
    renderChoiceFeedback(card, attempt?.choice);
    renderRetention(card, summary, today);
    renderRating(card, summary, attempt);
    const retry = card.querySelector("[data-answer-retry]");
    if (retry) retry.hidden = !attempt?.answered;
    if (result || details) {
      const state = summary.statusLabel;
      if (result) renderResult(result, summary, answer);
      const latest = summary.latest;
      const latestText = latest
        ? ` 最終回答：${eventTime(latest)}・${answerLabel(latest)}（${latest.independent ? "独力" : "同日の練習"}）。`
        : "";
      let outcome = "";
      if (answer) {
        const choice = answer.correct === null ? "分からない" : `${answer.choice}を選択 → ${answerLabel(answer)}`;
        const context = answer.independent ? "独力の初回回答" : "同日の練習（復習判定の対象外）";
        outcome = `今回：${choice}。${context}。 `;
      }
      const nextReview = summary.nextReviewDay
        ? ` 次回の復習：${summary.nextReviewDay}。`
        : "";
      const retention = summary.memory
        ? ` 定着の目安は${stabilityLabel(summary.memory)}（思い出せる確率が90%になるまでの推定期間）。` : "";
      const oldText = summary.oldAnswers.length
        ? ` 旧版の回答${summary.oldAnswers.length}件は今回の判定に含めません。`
        : "";
      const guesses = summary.guesses ? `（うち勘で正解 ${summary.guesses}回）` : "";
      const breakdown = !summary.latestIndependent ? "" : `独力で正解 ${summary.correct}回${guesses}・誤答 ${summary.wrong}回・分からない ${summary.unknown}回。`;
      if (details) details.textContent = `${outcome}${state}。${breakdown}独力の連続誤答：${summary.wrongStreak}回。${summary.review ? `要復習を外すまで独力正解：${summary.recoveryDays}/2回。` : ""}${retention}${nextReview}${latestText}${oldText}`;
    }
    const list = card.querySelector("[data-answer-history-list]");
    if (list) {
      const entries = [...summary.answers, ...summary.oldAnswers].sort((a, b) => historyAPI.compareEvents(b, a));
      const rows = entries.slice(0, 100).map((event) => {
        const row = document.createElement("li");
        const version = event.revision === revision ? "現在版" : "旧版・集計対象外";
        const outcome = event.correct === null ? answerLabel(event) : `${event.choice} → ${answerLabel(event)}`;
        const edit = summary.ratingByAnswer.get(event.id);
        const assessment = edit ? `｜手応え：${ratingLabel(edit.rating)}` : "";
        row.textContent = `${eventTime(event)}｜${outcome}（当時の正解：${event.correctChoice}）｜${event.independent ? "独力" : "同日の練習"}${assessment}｜${version}`;
        return row;
      });
      if (!rows.length || entries.length > 100) {
        const row = document.createElement("li");
        row.textContent = rows.length ? `全${entries.length}件のうち最新100件を表示しています。` : "まだ回答履歴はありません。";
        rows.push(row);
      }
      list.replaceChildren(...rows);
    }
  };

  const resetStaleAttempts = () => {
    if (!historyAPI) return;
    const today = studyDay();
    for (const [card, attempt] of attempts) {
      if (attempt.day !== today) attempts.delete(card);
    }
  };

  const refreshHistory = () => {
    if (!historyStore) return false;
    try {
      const events = historyAPI.groupByItem(historyAPI.projectEvents(historyStore.read()));
      resetStaleAttempts();
      for (const card of cards) renderHistory(card, events.get(card.dataset.studyId) ?? []);
      publish("architect:history", null);
      return true;
    } catch (error) { reportHistory(error.message, true); return false; }
  };

  if (historyAPI) {
    try {
      historyStore = historyAPI.createStore({ storage: storage(), uuid, sessionId: uuid(), offset: cloud ? () => cloud.offset : undefined });
    } catch (error) { reportHistory(`回答履歴を利用できません。${error.message}`, true); }
  } else if (reviewFilter) {
    reportHistory("回答履歴の機能を読み込めませんでした。再読み込みしてください。", true);
  }

  const markViewed = (card) => {
    if (!canRecord(card)) return;
    // A failed persistence write must not turn already-seen material into an
    // independent answer later in this page session when storage recovers.
    const days = viewedDays.get(card) ?? new Set();
    days.add(studyDay());
    viewedDays.set(card, days);
    const { itemId, revision } = metadata(card);
    try { historyStore.view(itemId, revision); }
    catch (error) { reportHistory(error.message, true); }
  };

  // A bulk-open <details> can be offscreen. Only the correct answer, heading
  // and explanation count, not the question, toggle, padding or notes.
  const bulkAnswers = new Map();
  let answerObserver;
  const stickyHeight = () => Math.max(
    document.querySelector(".site-header")?.offsetHeight ?? 0,
    document.getElementById("study-session")?.offsetHeight ?? 0,
  );
  const answerExposed = (disclosure) => {
    if (!disclosure?.open) return false;
    const parts = bulkAnswers.get(disclosure);
    if (!parts) return true;
    if (document.hidden || root.hidden) return false;
    // A choice may be made before the browser delivers the intersection.
    const header = stickyHeight();
    return parts.some(part => {
      const { top, bottom, left, right } = part.getBoundingClientRect();
      return top < window.innerHeight && bottom > header && left < window.innerWidth && right > 0 &&
        bottom > top && right > left;
    });
  };
  const recordBulkView = (disclosure) => {
    if (!disclosure.open || document.hidden || root.hidden) return;
    const card = disclosure.closest(".principle-card");
    if (!card.hidden && !viewedDays.get(card)?.has(studyDay())) markViewed(card);
  };
  const checkBulkViews = () => {
    for (const disclosure of bulkAnswers.keys()) {
      if (answerExposed(disclosure)) recordBulkView(disclosure);
    }
  };
  const observeBulkAnswers = () => {
    if (!bulkAnswers.size) return;
    if (typeof IntersectionObserver === "undefined") return checkBulkViews();
    answerObserver?.disconnect();
    // A zero threshold can fire on edge contact and never fire again on entry.
    answerObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting || !entry.intersectionRatio) continue;
        const disclosure = entry.target.closest("[data-answer-disclosure]");
        if (bulkAnswers.has(disclosure)) recordBulkView(disclosure);
      }
    }, { rootMargin: `-${stickyHeight()}px 0px 0px`, threshold: 0.000001 });
    for (const parts of bulkAnswers.values()) {
      for (const part of parts) answerObserver.observe(part);
    }
  };
  const stopObservingAnswer = (disclosure) => {
    for (const part of bulkAnswers.get(disclosure) ?? []) answerObserver?.unobserve(part);
    bulkAnswers.delete(disclosure);
  };
  if (typeof IntersectionObserver === "undefined") window.addEventListener("scroll", checkBulkViews, { passive: true });
  window.addEventListener("resize", observeBulkAnswers);
  document.addEventListener("visibilitychange", checkBulkViews);

  const { userAgent, platform, maxTouchPoints, brave } = navigator;
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
  const android = /Android/.test(userAgent);
  const tryBrave = (ios || android) && !brave && !/Brave\//.test(userAgent);
  let searchFallbackTimer;
  const cancelSearchFallback = () => window.clearTimeout(searchFallbackTimer);
  if (ios && tryBrave) {
    // Don't open Google a second time when the user returns from Brave.
    document.addEventListener("visibilitychange", cancelSearchFallback);
    window.addEventListener("pagehide", cancelSearchFallback);
  }

  const setupExplanationSearch = (card) => {
    const link = card.querySelector('[data-research-search="explanation"]');
    if (!link) return;
    const recordView = () => markViewed(card);
    link.addEventListener("click", recordView);
    link.addEventListener("auxclick", recordView);
    if (!tryBrave) return;

    const reference = card.querySelector(".card-header > .card-id").textContent;
    link.setAttribute("aria-label", `${reference}：さらに調べる（BraveでGoogle検索）`);
    const google = link.href;
    const encoded = encodeURIComponent(google);
    if (ios) {
      link.target = "_self";
      link.href = `brave://open-url?url=${encoded}`;
      link.addEventListener("click", (event) => {
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        cancelSearchFallback();
        searchFallbackTimer = window.setTimeout(() => {
          if (document.hidden) return;
          // Keep no-referrer and navigate in this tab without firing the view handler again.
          const fallback = link.cloneNode(false);
          fallback.href = google;
          fallback.click();
        }, 2000);
      });
    } else {
      link.href = google.replace(/^https:/, "intent:") +
        `#Intent;scheme=https;package=com.brave.browser;S.browser_fallback_url=${encoded};end`;
    }
  };

  const explanationPrompt = (card) => {
    const clean = (value) => (value ?? "").replace(/\s+/g, " ").trim();
    const text = (selector) => clean(card.querySelector(selector)?.textContent);
    const selected = attempts.get(card)?.answer;
    let response = "未回答";
    if (selected) {
      const context = selected.independent ? "独力" : "同日の練習";
      response = selected.correct === null ? "分からない" : `${selected.choice}（${answerLabel(selected)}・${context}）`;
    }
    const figure = card.querySelector(".practice-question .question-figure svg")?.getAttribute("aria-label");
    const facets = [...card.querySelectorAll(".three-point > div")].map((facet) => {
      const value = facet.querySelector("dd");
      const rows = [...value.querySelectorAll("tr")].map(row =>
        [...row.cells].map(cell => clean(cell.textContent)).join(" ｜ "));
      if (rows.length) return [clean(facet.querySelector("dt").textContent), ...rows].join("\n");
      const points = [...value.querySelectorAll("li, p")].map((point) => clean(point.textContent));
      return `${clean(facet.querySelector("dt")?.textContent)}：${points.length ? points.join("／") : clean(value?.textContent)}`;
    });
    const more = text(".lesson-more > p");
    if (more) facets.push(text(".lesson-more > summary") + "：" + more);
    const sources = [...card.querySelectorAll(".authority-sources > li")].map((source) => {
      const url = source.querySelector("a")?.getAttribute("href");
      return `${clean(source.textContent)}${url ? `\n${url}` : ""}`;
    });
    const origin = text(".lesson-sources > p") || text(".source-provenance > span");
    if (origin) sources.unshift(origin);
    return [
      `一級建築士試験の${card.dataset.chapterTitle ?? "鉄骨構造"}を勉強しています。以下の学習問題を日本語で詳しく解説してください。`,
      "", "【問題】", text(".card-header > .card-id"), text(".practice-question-text"),
      ...(figure ? [`図の説明：${figure}`] : []),
      ...(choicesByCard.get(card) ?? []).map((choice) =>
        `${choice.dataset.answerChoice}：${clean(choice.querySelector(".choice-text")?.textContent)}`),
      "", "【今回の回答】", response,
      "", "【サイトの正解・解説】", `正解：${card.dataset.correctChoice}`,
      text(".answer-content > h4"), ...facets,
      ...(sources.length ? ["", "【サイトに記載された根拠】", ...sources] : []),
      "", "【解説してほしいこと】",
      "1. 正解になる理由と、もう一方の選択肢が誤りになる理由。",
      "2. 初学者にも分かる具体例や、力の流れ・仕組み。",
      "3. 成り立つ条件・例外と、似た論点との違い。",
      "4. 試験での見分け方と、最後に短い理解確認を1問。",
      "私が間違えた場合は、選んだ答えから考えられる勘違いも説明してください。",
      "サイトの解説を無条件に正しいとせず、根拠と適用条件を確認してください。不明な点は断定せず、確認できない出典や規定を作らないでください。",
    ].join("\n");
  };

  const recordChoice = (card, selected) => {
    if (!canRecord(card)) return;
    if (answerExposed(card.querySelector("[data-answer-disclosure]")) ||
        (card.querySelector("[data-answer-history]")?.open && summaries.get(card)?.hasHistory) ||
        viewedDays.get(card)?.has(studyDay())) markViewed(card);
    let attempt = attempts.get(card);
    const day = studyDay();
    if (!attempt || attempt.day !== day) { attempt = { id: uuid(), answered: false, day }; attempts.set(card, attempt); }
    if (attempt.answered) return;
    // Lock before saving: repeated clicks never create another answer, even if storage fails.
    attempt.answered = true;
    attempt.choice = selected;
    renderChoiceFeedback(card, attempt.choice);
    const retry = card.querySelector("[data-answer-retry]");
    if (retry) retry.hidden = false;
    try {
      attempt.answer = historyStore.answer({ ...metadata(card), attemptId: attempt.id, choice: attempt.choice });
      refreshHistory();
      publish("architect:answer", { ...metadata(card), answer: attempt.answer });
      if (!historyFailure) reportHistory(cloud ? "" : "回答をこのブラウザに保存しました。");
      return true;
    } catch (error) {
      reportHistory(error.message, true);
      const result = card.querySelector("[data-answer-result]");
      if (attempt.choice === historyAPI.UNKNOWN_CHOICE) {
        attempt.answered = false;
        delete attempt.choice;
        renderChoiceFeedback(card);
        if (retry) retry.hidden = true;
        if (result) result.textContent = "「分からない」を保存できませんでした。もう一度お試しください。";
      } else if (result) {
        result.textContent = "今回の回答は保存されていません。答えを確認後、保存制限を確認してください。";
      }
    }
  };

  const coverageTiersByFilter = new Map([
    ["all", [1, 2, 3]],
    ["core-only", [1]],
    ["standard-only", [2]],
    ["advanced-only", [3]],
    ["core+standard", [1, 2]],
  ]);

  const normalize = (value) =>
    value.normalize("NFKC").toLocaleLowerCase("ja-JP").trim();

  const matchesCoverageFilter = (filter, tier) =>
    coverageTiersByFilter.get(filter)?.includes(tier) ?? false;

  const updateBulkAnswerButton = (answersOpen) => {
    for (const button of answerToggleButtons) {
      const label = answersOpen
        ? "表示中の答えをすべて閉じる"
        : "表示中の答えをすべて開く";
      button.textContent = answersOpen ? "答えを閉じる" : "答えを開く";
      button.setAttribute("aria-label", label);
      button.setAttribute("aria-pressed", String(answersOpen));
    }
  };

  const visibleAnswerDisclosures = () =>
    disclosures.filter((disclosure) => {
      const card = disclosure.closest(".principle-card");
      return card && !card.hidden;
    });

  const syncChoiceExpansion = (disclosure) => {
    const expanded = String(disclosure.open);
    for (const choice of choicesByCard.get(disclosure.closest(".principle-card")) ?? []) {
      if (choice.getAttribute("aria-controls") === disclosure.id) {
        choice.setAttribute("aria-expanded", expanded);
      }
    }
  };

  const setAnswerOpen = (disclosure, open) => {
    if (!open) stopObservingAnswer(disclosure);
    disclosure.open = open;
    syncChoiceExpansion(disclosure);
  };

  const openAnswerForChoice = (card, selected) => {
    const disclosure = card?.querySelector("[data-answer-disclosure]");
    if (!disclosure) return;
    // Completing a set may insert the results above the active card. Keep
    // this card at the same spot, including on browsers without anchoring.
    const top = card.getBoundingClientRect?.().top;
    const recorded = recordChoice(card, selected);
    if (!recorded && selected === historyAPI?.UNKNOWN_CHOICE) return;
    setAnswerOpen(disclosure, true);
    syncBulkAnswerButton();
    if (top != null && !card.hidden) {
      const shift = card.getBoundingClientRect().top - top;
      if (Math.abs(shift) > 0.5) {
        (card.closest(".study-scroll") || window).scrollBy({ top: shift, behavior: "instant" });
      }
    }
  };

  const syncBulkAnswerButton = () => {
    const visibleDisclosures = visibleAnswerDisclosures();
    updateBulkAnswerButton(
      visibleDisclosures.length > 0 &&
        visibleDisclosures.every((disclosure) => disclosure.open),
    );
  };

  const closeAnswers = () => {
    for (const disclosure of disclosures) {
      setAnswerOpen(disclosure, false);
    }
    updateBulkAnswerButton(false);
  };

  const updatePrintPositions = () => {
    let position = 0;
    for (const card of root.querySelectorAll(".principle-card")) {
      const label = card.querySelector("[data-print-position]");
      if (!label) {
        continue;
      }
      label.textContent = card.hidden ? "" : `問${++position}`;
    }
  };

  const canonicalizeFragment = () => {
    const hash = window.location?.hash || "";
    if (!hash.startsWith("#") || typeof document.getElementById !== "function") {
      return;
    }
    let identifier;
    try {
      identifier = decodeURIComponent(hash.slice(1));
    } catch {
      return;
    }
    const legacyAnchor = document.getElementById(identifier);
    const canonical = legacyAnchor?.dataset?.canonicalFragment;
    if (!canonical || canonical === identifier) {
      return;
    }
    window.history?.replaceState?.(window.history.state ?? null, "", `#${encodeURIComponent(canonical)}`);
    document.getElementById(canonical)?.scrollIntoView();
  };

  function bindDisclosure(disclosure) {
    disclosure.querySelector("summary")?.addEventListener("click", () => {
      if (!disclosure.open) markViewed(disclosure.closest(".principle-card"));
    });
    disclosure.addEventListener("toggle", () => {
      if (!disclosure.open) stopObservingAnswer(disclosure);
      else if (!bulkAnswers.has(disclosure)) markViewed(disclosure.closest(".principle-card"));
      syncChoiceExpansion(disclosure);
      syncBulkAnswerButton();
    });
  }

  const noteTemplate = document.getElementById("understanding-note-editor");
  const noteReaders = new Map();
  function bindNoteHeight(field, disclosure) {
    let width = 0;
    const fit = () => {
      width = field.clientWidth;
      if (!width) return;
      const { form, style } = field;
      // Reserve the form's space so measuring from rows="3" doesn't move the page.
      form.style.height = `${form.offsetHeight}px`;
      const manualHeight = style.height;
      style.height = "";
      style.minHeight = "";
      const border = field.offsetHeight - field.clientHeight;
      // Dragging changes height. Only the minimum should follow the text.
      style.minHeight = `${field.scrollHeight + border}px`;
      style.height = manualHeight;
      form.style.height = "";
    };
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(() => {
        if (field.clientWidth !== width) requestAnimationFrame(fit);
      }).observe(field);
    }
    disclosure.addEventListener("toggle", () => {
      field.style.height = "";
      if (disclosure.open) fit();
    });
    return () => {
      if (!field.value) field.style.height = "";
      fit();
    };
  }

  function bindNotes(scope) {
    if (!noteTemplate) return;
    for (const slot of scope.querySelectorAll("[data-understanding-note]")) {
      const disclosure = slot.closest("details");
      const mountEditor = () => {
        if (!disclosure.open) return;
        disclosure.removeEventListener("toggle", mountEditor);
        const key = `architect-steel-notes:v1:item:${slot.dataset.understandingNote}`;
        const revision = slot.closest(".principle-card")?.dataset.questionRevision;
        const editor = noteTemplate.content.firstElementChild.cloneNode(true);
        const edit = editor.querySelector(".note-edit");
        const text = editor.querySelector(".note-text");
        const field = editor.querySelector("textarea");
        field.id = "note-" + slot.dataset.understandingNote;
        edit.setAttribute("aria-controls", field.id);
        const fitNote = bindNoteHeight(field, disclosure);
        const status = editor.querySelector('[role="status"]');
        let saved = "";
        let parents;
        const report = (message, error = false) => {
          status.dataset.error = String(error);
          status.classList.toggle("visually-hidden", field.hidden && !error);
          status.textContent = message;
        };
        const render = (editing) => {
          edit.textContent = editing ? "理解メモ" : saved ? "理解メモを編集" : "＋ 理解メモ";
          edit.setAttribute("aria-expanded", String(editing));
          text.textContent = saved;
          text.hidden = editing || !saved;
          field.hidden = !editing;
          if (field.value !== saved) field.value = saved;
          if (editing) fitNote();
          else field.style.height = "";
        };
        const read = (reset = false) => {
          if (cloud) {
            editor.hidden = !cloud.signedIn;
            if (reset || editor.hidden) {
              saved = "";
              parents = undefined;
              render(false);
              report("");
              return;
            }
          }
          // Keep the draft and its original parents together until save or cancel.
          if (field.value !== saved) return;
          try {
            const value = storage().getItem(key) ?? "";
            if (saved !== value) {
              saved = value;
              render(!field.hidden);
            }
            parents = cloud?.parents(key);
            report(cloud ? "" : saved ? "このブラウザに保存済みです。" : "このブラウザに保存します。");
          } catch {
            report("メモを読み込めませんでした。", true);
          }
        };
        edit.addEventListener("click", () => {
          if (field.hidden) {
            render(true);
            read();
          }
          field.focus();
        });
        const cancel = () => {
          render(false);
          read();
          edit.focus({ preventScroll: true });
        };
        editor.querySelector(".note-cancel").addEventListener("click", cancel);
        field.addEventListener("input", () => {
          fitNote();
          if (field.value === saved) read();
          else report("未保存の変更があります。");
        });
        editor.addEventListener("submit", (event) => {
          event.preventDefault();
          if (field.hidden) return;
          const value = field.value.trim() ? field.value : "";
          if (value === saved) return cancel();
          try {
            if (cloud) cloud.saveNote(key, value || null, parents, revision);
            else if (value) storage().setItem(key, value);
            else storage().removeItem(key);
            parents = cloud?.parents(key);
            saved = value;
            render(false);
            edit.focus({ preventScroll: true });
            report(saved ? (cloud ? "メモを更新しました。" : "このブラウザに保存しました。") : "メモを削除しました。");
          } catch {
            report("メモを保存できませんでした。入力内容は残っています。", true);
          }
        });
        slot.replaceWith(editor);
        read();
        noteReaders.set(key, read);
      };
      disclosure.addEventListener("toggle", mountEditor);
    }
  }
  if (noteTemplate) {
    if (cloud) document.addEventListener("architect:steel-state", (event) => {
      for (const read of noteReaders.values()) read(event.detail.reason === "logout");
    });
    window.addEventListener("storage", (event) => {
      if (event.key === null) {
        for (const read of noteReaders.values()) read();
      } else {
        noteReaders.get(event.key)?.();
      }
    });
  }

  function bindCard(card) {
    card.querySelector("[data-answer-skip]")?.addEventListener("click", () => openAnswerForChoice(card, historyAPI?.UNKNOWN_CHOICE));
    const copy = card.querySelector("[data-prompt-copy]");
    if (copy) {
      copy.hidden = false;
      copy.addEventListener("click", async () => {
        if (copy.disabled) return;
        const status = card.querySelector("[data-prompt-copy-status]");
        const fallback = card.querySelector("[data-prompt-copy-fallback]");
        const field = card.querySelector("[data-prompt-copy-text]");
        const prompt = explanationPrompt(card);
        // Copying includes the answer, so it is an exposure, never an answer.
        markViewed(card);
        copy.disabled = true;
        try {
          if (!globalThis.navigator?.clipboard?.writeText) throw new Error("Clipboard unavailable");
          await globalThis.navigator.clipboard.writeText(prompt);
          if (fallback) fallback.hidden = true;
          copy.dataset.copied = "true";
          copy.setAttribute("title", "コピーしました。ChatGPTに貼り付けて送信してください。");
          if (status) status.textContent = "コピーしました。ChatGPTに貼り付けて送信してください。";
        } catch {
          copy.dataset.copied = "false";
          copy.setAttribute("title", "解説依頼文をもう一度コピー");
          if (fallback) fallback.hidden = false;
          if (field) { field.value = prompt; field.focus(); field.select(); }
          if (status) status.textContent = "自動コピーできませんでした。表示した依頼文を選択してコピーしてください。";
        } finally { copy.disabled = false; }
      });
    }
    setupExplanationSearch(card);
    card.querySelector("[data-answer-retry]")?.addEventListener("click", () => {
      const historyPanel = card.querySelector("[data-answer-history]");
      if (historyPanel?.open && summaries.get(card)?.hasHistory) markViewed(card);
      if (historyPanel) historyPanel.open = false;
      for (const disclosure of disclosures) {
        if (disclosure.closest(".principle-card") === card) {
          if (answerExposed(disclosure)) markViewed(card);
          setAnswerOpen(disclosure, false);
        }
      }
      if (historyStore) attempts.set(card, { id: uuid(), answered: false, day: studyDay() });
      refreshHistory();
      syncBulkAnswerButton();
      if (!historyFailure) reportHistory("新しい試行を開始しました。同じ日に解いたり答えを見たりした問題は、練習として記録します。");
    });
    const historyPanel = card.querySelector("[data-answer-history]");
    historyPanel?.querySelector("summary")?.addEventListener("click", () => {
      if (!historyPanel.open && summaries.get(card)?.hasHistory) markViewed(card);
    });
    historyPanel?.addEventListener("toggle", (event) => {
      if (event.currentTarget.open && summaries.get(card)?.hasHistory) markViewed(card);
    });
  }

  const setVisibleAnswers = (open) => {
    for (const disclosure of visibleAnswerDisclosures()) {
      if (open && !disclosure.open) {
        bulkAnswers.set(disclosure, [...disclosure.querySelectorAll(".answer-key, .answer-content > h4, .three-point")]);
      }
      setAnswerOpen(disclosure, open);
    }
    syncBulkAnswerButton();
    if (open) observeBulkAnswers();
  };

  for (const button of answerToggleButtons) button.addEventListener("click", () => {
    setVisibleAnswers(visibleAnswerDisclosures().some((disclosure) => !disclosure.open));
  });

  const filterSelects = { coverage, priority, progress, source: sourceKind, review: reviewFilter };
  const selectedLevels = new Set();
  const levelButtons = [];
  function setLevels(value = "") {
    const incoming = value.split(",");
    selectedLevels.clear();
    for (const button of levelButtons) {
      const level = button.dataset.level;
      const active = incoming.includes(level);
      if (active) selectedLevels.add(level);
      button.setAttribute("aria-pressed", String(active));
    }
  }
  if (levelFilter && historyAPI) {
    levelFilter.hidden = false;
    for (const [level, name] of historyAPI.masteryNames.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.level = String(level);
      const number = document.createElement("strong");
      number.textContent = `Lv.${level}`;
      button.append(number, name);
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", () => {
        const key = button.dataset.level;
        if (!selectedLevels.delete(key)) selectedLevels.add(key);
        button.setAttribute("aria-pressed", String(selectedLevels.has(key)));
        changeFilters("filter");
      });
      levelButtons.push(button);
      levelFilter.append(button);
    }
  }
  const matchesStudyFilters = (summary, rank) =>
    (!selectedLevels.size || (summary && selectedLevels.has(String(summary.level)))) &&
    (!priority || priority.value === "all" || (rank && priority.value.includes(rank))) &&
    (!reviewFilter || reviewFilter.value === "all" || (summary && historyAPI.matchesFilter(summary, reviewFilter.value)));
  const readFilters = () => {
    const filters = { q: search?.value, type: activeType, levels: [...selectedLevels].sort().join(",") };
    for (const [key, select] of Object.entries(filterSelects)) filters[key] = select?.value;
    return Object.fromEntries(Object.entries(filters).filter(([key, value]) => value && (key === "q" || value !== "all")));
  };
  const setType = (type) => {
    activeType = typeButtons.some((button) => button.dataset.filterType === type) ? type : "all";
    for (const button of typeButtons) {
      const pressed = button.dataset.filterType === activeType;
      button.classList.toggle("is-active", pressed);
      button.setAttribute("aria-pressed", String(pressed));
    }
  };
  const restoreFilters = (filters = {}) => {
    if (search) search.value = filters.q ?? "";
    setLevels(filters.levels);
    for (const [key, select] of Object.entries(filterSelects)) {
      if (!select) continue;
      const value = filters[key] || "all";
      select.value = value;
      if (!select.value) select.value = "all";
    }
    setType(filters.type);
  };
  const applyFilters = ({ preserveAnswers = false, scope = catalogScope } = {}) => {
    catalogProjection = true;
    catalogScope = scope;
    restoreCardOrder();
    if (!preserveAnswers) closeAnswers();
    const query = normalize(search.value);
    const activeProgress = progress.value;
    const activeSourceKind = sourceKind.value;
    const activeCoverage = coverage.value;
    let count = 0;

    for (const card of cards) {
      const matchesQuery = !query || normalize(card.dataset.search || "").includes(query);
      const matchesType = activeType === "all" || card.dataset.type === activeType;
      const matchesProgress =
        activeProgress === "all" || card.dataset.progress === activeProgress;
      const sourceKinds = (card.dataset.sourceKind || "").split(/\s+/).filter(Boolean);
      const matchesSourceKind =
        activeSourceKind === "all" || sourceKinds.includes(activeSourceKind);
      const coverageTier = Number(card.dataset.coverageTier);
      const matchesCoverage =
        Number.isInteger(coverageTier) &&
        matchesCoverageFilter(activeCoverage, coverageTier);
      const visible =
        (!scope || scope === `group-${card.dataset.group}` || scope === `subtopic-${card.dataset.section}`) &&
        matchesQuery &&
        matchesType &&
        matchesProgress &&
        matchesSourceKind &&
        matchesCoverage &&
        matchesStudyFilters(summaries.get(card), card.dataset.learningPriority);
      card.hidden = !visible;
      count += visible ? 1 : 0;
    }

    updateVisibility(count);
  };
  const changeFilters = (kind) => {
    if (publish("architect:filters", { kind }, true) !== false) applyFilters({ scope: kind === "reset" ? "" : catalogScope });
  };

  // One visibility path for catalogue filters and the finite study set. Never
  // move a card after grading: navigation happens only on an explicit action.
  const updateVisibility = (count) => {
    for (const section of sections) {
      section.hidden = !section.querySelector(".principle-card:not([hidden])");
    }
    for (const group of groups) {
      group.hidden = !group.querySelector("[data-catalog-section]:not([hidden])");
    }
    for (const label of document.querySelectorAll("[data-count-for]")) {
      const container = document.getElementById(label.dataset.countFor);
      if (!container) continue;
      const shown = container.querySelectorAll(".principle-card:not([hidden])").length;
      const total = Number(label.dataset.totalCount);
      label.textContent = shown === total ? `${total}件` : `${shown} / 全${total}件`;
    }
    updatePrintPositions();
    if (visibleCount) visibleCount.textContent = String(count);
    empty.hidden = count !== 0;
    syncBulkAnswerButton();
  };

  canonicalizeFragment();
  window.addEventListener("pageshow", (event) => {
    if (!globalThis.ArchitectStudyNavigation || (event.persisted && !document.body.classList.contains("is-studying"))) {
      closeAnswers();
    }
  });
  window.addEventListener("hashchange", () => {
    closeAnswers();
    canonicalizeFragment();
  });
  // The print stylesheet includes questions only, never the answer content.
  window.addEventListener("beforeprint", updatePrintPositions);

  search?.addEventListener("input", (event) => { if (!event.isComposing) changeFilters("search"); });
  search?.addEventListener("compositionend", () => changeFilters("search"));
  search?.addEventListener("blur", () => publish("architect:search-commit", null));
  search?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) publish("architect:search-commit", null);
  });
  for (const control of [progress, sourceKind, coverage, priority]) {
    control?.addEventListener("change", () => changeFilters("filter"));
  }
  reviewFilter?.addEventListener("change", () => { refreshHistory(); changeFilters("filter"); });
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key?.startsWith(historyAPI?.PREFIX)) refreshHistory();
    if (event.key === null || event.key?.startsWith(FAVORITE_PREFIX)) refreshFavorites();
  });
  window.addEventListener("focus", () => {
    if (root.hidden) return;
    for (const disclosure of disclosures) {
      const card = disclosure.closest(".principle-card");
      if (card && !card.hidden && answerExposed(disclosure)) markViewed(card);
    }
    for (const card of cards) {
      if (!card.hidden && card.querySelector("[data-answer-history]")?.open && summaries.get(card)?.hasHistory) markViewed(card);
    }
    refreshHistory();
    refreshFavorites();
  });

  function refreshPrivateControls(event) {
    if (!cloud) return;
    const signedIn = cloud.signedIn;
    document.body.classList.toggle("steel-signed-in", signedIn);
    if (!signedIn && event) {
      attempts.clear();
      viewedDays.clear();
      if (reviewFilter) reviewFilter.value = "all";
      setLevels();
      closeAnswers();
      for (const card of cards) {
        const panel = card.querySelector("[data-answer-history]");
        if (panel) panel.open = false;
        renderChoiceFeedback(card, null);
      }
    }
    refreshHistory();
    refreshFavorites();
    if (event?.detail.reason === "logout" && catalogProjection) applyFilters();
  }

  function bindFavorite(card) {
    const button = card.querySelector("[data-favorite-toggle]");
    if (!button || !card.dataset.studyId) return;
    button.addEventListener("click", () => {
      if (cloud && !cloud.signedIn) return;
      // Read before toggling so another tab's most recent value is respected.
      if (!refreshFavorites()) return;
      const id = card.dataset.studyId;
      const selected = favorites.get(id) !== true;
      try {
        storage().setItem(FAVORITE_PREFIX + id, String(selected));
        if (!cloud && selected) {
          // Timestamps are optional on older device-only builds.
          try { storage().setItem("architect-favorite-dates:v1:item:" + id, new Date().toISOString()); } catch {}
        }
        favorites.set(id, selected);
        renderFavorite(card);
        reportFavorite(selected ? "お気に入りに追加しました。" : "お気に入りを解除しました。");
        updateFavoriteCount();
        publish("architect:favorite", { id, selected });
      } catch {
        reportFavorite("お気に入りを保存できませんでした。ブラウザの保存設定を確認してください。", true);
      }
    });
  }

  // Both chapter pages and the favorites list bind the same card controls.
  function registerCards(scope) {
    const added = [...scope.querySelectorAll(".principle-card")];
    cards.push(...added);
    for (const choice of scope.querySelectorAll("[data-answer-choice]")) {
      const card = choice.closest(".principle-card");
      if (!choicesByCard.has(card)) choicesByCard.set(card, []);
      choicesByCard.get(card).push(choice);
      // Keep comparable phrases together without altering the copied wording.
      const text = choice.querySelector(".choice-text");
      if (text?.textContent.includes("、")) {
        text.replaceChildren(...text.textContent.split(/(?<=、)/u).map(phrase => {
          const span = document.createElement("span");
          span.className = "choice-phrase";
          span.textContent = phrase;
          return span;
        }));
      }
      choice.addEventListener("click", () => openAnswerForChoice(card, choice.dataset.answerChoice));
    }
    for (const disclosure of scope.querySelectorAll("[data-answer-disclosure]")) {
      disclosures.push(disclosure);
      setAnswerOpen(disclosure, false);
      bindDisclosure(disclosure);
    }
    bindNotes(scope);
    for (const card of added) {
      bindCard(card);
      bindFavorite(card);
    }
    for (const link of scope.querySelectorAll("[data-principle-link]")) {
      link.addEventListener("click", closeAnswers);
    }
  }

  registerCards(root);
  updateBulkAnswerButton(false);
  if (cloud) {
    document.addEventListener("architect:steel-state", refreshPrivateControls);
    refreshPrivateControls();
  } else {
    refreshHistory();
    refreshFavorites();
  }

  for (const button of typeButtons) {
    button.addEventListener("click", () => {
      setType(button.dataset.filterType);
      changeFilters("filter");
    });
  }

  reset?.addEventListener("click", () => {
    restoreFilters();
    changeFilters("reset");
    search?.focus();
  });

  globalThis.ArchitectCatalog = {
    cards, root, closeAnswers, refreshHistory, applyFilters, setVisibleAnswers, readFilters, restoreFilters, matchesStudyFilters,
    addCards(fragment) {
      registerCards(fragment);
      publish("architect:cards", fragment);
      root.append(fragment);
      refreshFavorites();
    },
    readEvents() {
      if (!historyStore) throw new Error("回答履歴を利用できません。保存設定を確認してください。");
      return historyAPI.projectEvents(historyStore.read());
    },
    showCards(itemIds, { ordered = false, preserveAnswers = false } = {}) {
      catalogProjection = false;
      if (!preserveAnswers) closeAnswers();
      restoreCardOrder();
      if (ordered && studyCardList) {
        const byId = new Map(cards.map((card) => [card.dataset.studyId, card]));
        for (const itemId of new Set(itemIds)) {
          const card = byId.get(itemId);
          if (!card) continue;
          const marker = document.createComment("study-card-location");
          card.before(marker);
          cardLocations.set(card, marker);
          studyCardList.append(card);
        }
        studyCardList.hidden = false;
      }
      refreshHistory();
      const visible = new Set(itemIds);
      for (const card of cards) card.hidden = !visible.has(card.dataset.studyId);
      updateVisibility(cards.filter((card) => !card.hidden).length);
    },
  };
})();
