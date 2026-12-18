/* Finite study sessions reuse the catalogue's cards and private answer store. */
(() => {
  "use strict";
  const catalog = globalThis.ArchitectCatalog;
  const engine = globalThis.ArchitectStudySession;
  const history = globalThis.ArchitectAnswerHistory;
  const routes = globalThis.ArchitectStudyNavigation;
  const cloud = globalThis.ArchitectSteel;
  const dashboard = document.getElementById("study-dashboard");
  if (!catalog || !engine || !history || !routes || !dashboard) return;
  const $ = (id) => document.getElementById(id);
  const favorites = $("study-favorites");
  if (favorites && new URL(location.href).searchParams.get("favorite") === "1") {
    location.replace(favorites.href);
    return;
  }
  const tier = $("study-tier");
  const maxTier = Number(tier.options[tier.options.length - 1].value);
  const chapter = document.body.dataset.chapter ?? "steel";
  const startButton = $("study-start");
  const mix = $("study-mix");
  const status = $("study-status");
  const bar = $("study-session");
  const title = $("study-session-title");
  const progress = $("study-session-progress");
  const result = $("study-session-result");
  const resultSummary = $("study-session-summary");
  const reviewSkipped = $("study-review-skipped");
  const resume = $("study-resume");
  const controls = $("catalog-controls");
  const browser = $("catalog-browser");
  const menu = $("study-session-menu");
  const nav = document.querySelector('nav[aria-label="分野から探す"]');
  const groupLinks = [...(nav?.querySelectorAll("a") ?? [])]
    .map((link) => ({ link, scope: link.getAttribute("href").slice(1) }));
  const returnButton = $("study-return");
  const prerequisiteLinks = [...document.querySelectorAll("[data-prerequisite-link]")];
  const notice = $("study-route-notice");
  const noticeMessage = $("study-route-message");
  const labels = { 1: "骨格", 2: "骨格＋標準", 3: "骨格＋標準＋発展" };
  const items = catalog.cards.map((card) => ({
    itemId: card.dataset.studyId, revision: card.dataset.questionRevision,
    tier: Number(card.dataset.coverageTier), order: Number(card.dataset.introductionOrder),
    learningPriority: card.dataset.learningPriority,
    prerequisites: card.dataset.prerequisites.split(" ").filter(Boolean),
    group: card.dataset.group, section: card.dataset.section,
  }));
  const smallChapter = items.length < engine.MAX_ITEMS;
  const byId = new Map(catalog.cards.map((card) => [card.dataset.studyId, card]));
  let store = null;
  let state = null;
  let activeSet = null;
  let blocked = false;
  let unsaved = false;
  let view = "home";
  let skippedIds = [];
  const supplements = new Set();
  let editingSearch = false;
  let catalogRoute = { view: "home" };
  const navigation = routes.createNavigation(window, displayRoute);
  const message = (text, error = false) => {
    status.textContent = text;
    status.dataset.error = String(error);
  };
  const protect = (action) => (...args) => {
    try { action(...args); }
    catch (error) { message(error.message, true); }
  };
  const localDay = () => (cloud?.day ?? history.localDay)(new Date());
  const persist = () => {
    try { store.write(state); unsaved = false; }
    catch (error) {
      unsaved = true;
      message(`進行位置を保存できません。この画面内では続けられます。${error.message}`, true);
    }
    resume.textContent = unsaved ? "続きから（この画面内）" : "続きから";
  };
  const finished = () => Boolean(state && state.index >= state.items.length);
  const canResume = () => Boolean(state?.items.length && !finished());
  const mixLabel = (selection) => {
    const count = selection.filter(({ kind }) => kind === "review").length;
    return `復習${count}問・新規${selection.length - count}問`;
  };
  let preview = [];
  const syncResume = () => {
    resume.hidden = !canResume() || !!activeSet;
    const resuming = cloud && canResume();
    const selection = resuming ? state.items : preview;
    mix.hidden = !selection.length || Boolean(cloud && (!cloud.signedIn || cloud.hasSessionConflict));
    mix.textContent = mix.hidden ? "" : (resuming ? "途中のセット　" : "今日の内訳　") + mixLabel(selection);
  };
  const clearSetLabels = () => {
    for (const card of catalog.cards) {
      card.querySelector(".study-set-position")?.remove();
      card.classList.toggle("study-set-supplement", false);
    }
  };
  const setMode = (set) => {
    if (activeSet !== set) supplements.clear();
    activeSet = set;
    const enabled = Boolean(set);
    if (!enabled) clearSetLabels();
    document.body.classList.toggle("is-studying", enabled);
    bar.hidden = !enabled;
    if (!enabled) result.hidden = true;
    if (menu) menu.open = false;
    if (browser) browser.hidden = enabled;
    controls.hidden = enabled;
    if (nav) nav.hidden = enabled;
    catalog.root.classList.toggle("study-session-active", enabled);
    syncResume();
  };
  const focusAndScroll = (element) => {
    if (!element) return;
    element.setAttribute("tabindex", "-1");
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: "start", behavior: "instant" });
  };
  const nextUnansweredIndex = (value) => {
    const index = value.items.findIndex((item) => !value.done.includes(item.itemId));
    return index < 0 ? value.items.length : index;
  };
  // Old one-card sessions may point past a skipped question. Resume the same
  // saved set at its first unanswered card, while keeping deliberate endings.
  const normalizePosition = (value) => engine.setIndex(value,
    value.index >= value.items.length ? value.items.length : nextUnansweredIndex(value));
  const updateSessionText = () => {
    if (!state) return;
    const done = finished();
    title.textContent = done ? "今回のセットを終了しました" :
      `${labels[state.tier]} · ${state.mode === "review" ? "今日の復習" : "今日の学習セット"}`;
    progress.textContent = done ? `終了 ${state.done.length}/${state.items.length}` : `${state.done.length} / ${state.items.length}問`;
    $("study-session-mix").textContent = mixLabel(state.items);
    progress.setAttribute("aria-label", `${done ? "今回の学習を終了。" : ""}完了 ${state.done.length} / ${state.items.length}問 · 残り ${state.items.length - state.done.length}問`);
    $("study-finish").disabled = done;
    $("study-finish").hidden = done;
    $("study-open-result").hidden = !done;
    result.hidden = !activeSet || !done || view === "study";
    if (!result.hidden) {
      const events = catalog.readEvents();
      let pending = 0;
      skippedIds = [];
      for (const item of state.items) {
        const summary = history.summarize(events, item.itemId, item.revision);
        pending += Number(summary.review);
        if (state.done.includes(item.itemId) &&
            summary.answers.find((answer) => answer.at >= state.createdAt)?.choice === history.UNKNOWN_CHOICE) {
          skippedIds.push(item.itemId);
        }
      }
      const skipped = skippedIds.length;
      resultSummary.textContent = `今回の回答 ${state.done.length - skipped} / ${state.items.length}問。` +
        (skipped ? `分からない ${skipped}問。` : "") + `要復習 ${pending}問。` +
        (state.done.length < state.items.length ? "未完了の問題は、出題条件を満たせば次のセットにも出ます。" : "");
      reviewSkipped.hidden = !skipped && view !== "skipped";
      reviewSkipped.textContent = view === "skipped" ? "セット全体に戻る" : `「分からない」の解説を見直す（${skipped}問）`;
    }
    syncResume();
  };
  const labelSetCards = (itemIds) => {
    const selected = new Map(state.items.map((item, index) => [item.itemId, { item, index }]));
    for (const itemId of itemIds) {
      const card = byId.get(itemId);
      if (!card || card.querySelector(".study-set-position")) continue;
      const label = document.createElement("p");
      label.className = "study-set-position";
      const entry = selected.get(itemId);
      card.classList.toggle("study-set-supplement", !entry);
      label.textContent = entry
        ? `第${entry.index + 1}問 · ${entry.item.kind === "review" ? "復習" : "新規"} · ${card.dataset.groupTitle}`
        : `前提を確認（セットの集計対象外） · ${card.dataset.groupTitle}`;
      card.prepend(label);
    }
  };
  const sessionRoute = (screen) => ({ view: screen, set: engine.sessionIdentity(state) });
  const isPrivate = (route) => routes.sessionView(route.view) ||
    Boolean(route.filters?.review && route.filters.review !== "all");
  const plainClick = (event) => !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button > 0);

  function linkTo(link, route, options) {
    link.href = navigation.href(route);
    link.addEventListener("click", (event) => {
      if (!plainClick(event)) return;
      event.preventDefault();
      navigation.go(route, options);
    });
  }

  function displayRoute(route, { scroll, keepFocus = false, restored = false, preserve = false } = {}) {
    const previousView = view;
    const session = routes.sessionView(route.view);
    const prerequisite = byId.get(route.prerequisite);
    const needsLogin = cloud && !cloud.signedIn && isPrivate(route);
    const conflict = session && cloud?.hasSessionConflict;
    const missing = session && (!state?.items.length || engine.sessionIdentity(state) !== route.set);
    let target;

    view = route.view;
    if (restored) editingSearch = false;
    notice.hidden = true;
    catalog.root.hidden = false;
    returnButton.hidden = !prerequisite;

    if (needsLogin || conflict || missing) {
      setMode(null);
      if (browser) browser.hidden = true;
      catalog.root.hidden = true;
      returnButton.hidden = true;
      notice.hidden = false;
      noticeMessage.textContent = needsLogin ? "このページを表示するにはGoogleでログインしてください。" :
        conflict ? "先に途中セットの競合を選んでください。" :
          "この学習セットのURLは現在のセットと一致しません。";
      target = notice;
    } else if (session) {
      if (view !== "study" && !finished()) {
        navigation.go(sessionRoute("study"), { replace: true });
        return;
      }
      const preserveAnswers = activeSet === route.set;
      setMode(route.set);
      updateSessionText();
      if (view === "skipped" && !skippedIds.length) {
        navigation.go(sessionRoute("result"), { replace: true });
        return;
      }
      if (prerequisite) supplements.add(prerequisite.dataset.studyId);
      const itemIds = view === "skipped" ? [...skippedIds] : [...state.items.map((item) => item.itemId), ...supplements];
      if (view === "skipped" && prerequisite) itemIds.push(prerequisite.dataset.studyId);
      clearSetLabels();
      catalog.showCards(itemIds, { ordered: true, preserveAnswers });
      labelSetCards(itemIds);
      $("empty-state").hidden = true;
      if (view === "skipped" && !prerequisite) catalog.setVisibleAnswers(true);
      target = view === "result" ? result :
        byId.get(view === "skipped" ? skippedIds[0] : (state.items[state.index] ?? state.items[0]).itemId);
    } else {
      const preserveAnswers = preserve || (!activeSet && !route.hash && previousView === view && (restored || !!prerequisite));
      setMode(null);
      if (browser) browser.open = view === "list";
      catalog.restoreFilters(route.filters);
      catalog.applyFilters({ scope: route.scope ?? "", preserveAnswers });
      if (prerequisite) catalog.showCards([prerequisite.dataset.studyId], { preserveAnswers });
      else catalogRoute = route;
      const scope = route.scope && document.getElementById(route.scope);
      target = view === "list" ? (scope && !scope.hidden ? scope : controls) : dashboard;
    }

    if (!catalog.root.hidden) {
      for (const { link, scope } of groupLinks) {
        link.href = navigation.href({ view: "list", scope, filters: route.filters });
      }
      for (const link of prerequisiteLinks) {
        link.href = navigation.href({ ...route, hash: "", prerequisite: link.dataset.prerequisiteLink });
      }
      let fragment;
      try { fragment = decodeURIComponent(route.hash?.slice(1) ?? ""); } catch { /* Invalid fragment. */ }
      const anchored = fragment && document.getElementById(fragment);
      if (anchored) target = anchored;
      if (prerequisite) target = prerequisite;
    }
    if (scroll !== undefined) window.scrollTo({ top: scroll, behavior: "instant" });
    else if (!keepFocus) focusAndScroll(target);
  }
  const refreshDashboard = () => {
    const events = catalog.readEvents();
    const day = localDay();
    const totals = engine.summarizeProgress({ items, events, day, tier: Number(tier.value) });
    preview = totals.nextItems;
    syncResume();
    if (smallChapter && (!cloud || cloud.signedIn)) {
      const available = preview.length;
      startButton.textContent = available ? `今日の学習（${available}問）` : "今日の学習";
    } else if (smallChapter) {
      startButton.textContent = `今日の学習（最大${items.length}問）`;
    }
    const metrics = $("study-metrics");
    const cells = [
      [totals.unanswered, "未回答"], [totals.review, "要復習"],
      [totals.todayAnswered, "今日の回答"], [totals.todayReview, "今日の復習"],
    ].map(([count, label]) => {
      const cell = document.createElement("div");
      const number = document.createElement("strong");
      const caption = document.createElement("span");
      number.textContent = String(count); caption.textContent = label;
      cell.append(number, caption);
      return cell;
    });
    metrics.replaceChildren(...cells);
    const weakness = $("study-weakness");
    if (weakness) {
      weakness.hidden = Boolean(cloud && !cloud.signedIn);
      const title = document.createElement("h3");
      title.textContent = `苦手 ${totals.priority}問 ／ 独力で試した ${totals.tried}問`;
      const description = document.createElement("p");
      description.textContent = "誤答と「分からない」が別の日に計2回で苦手。別の日に独力で1回正解すると改善中、2回続けば克服です。";
      const actions = document.createElement("div");
      for (const [review, label, count] of [
        ["priority", "苦手すべて", totals.priority], ["improving", "うち改善中", totals.improving],
        ["recovered", "克服", totals.recovered],
      ]) {
        const action = document.createElement(count ? "a" : "span");
        const caption = document.createElement("span");
        const amount = document.createElement("strong");
        caption.textContent = label;
        amount.textContent = `${count}問`;
        action.append(caption, amount);
        if (count) linkTo(action, { view: "list", filters: { review } });
        actions.append(action);
      }
      weakness.replaceChildren(title, description, actions);
    }
    const container = $("study-map-content");
    const groups = new Map();
    for (const [sectionId, counts] of Object.entries(totals.bySection)) {
      const card = catalog.cards.find((candidate) => candidate.dataset.section === sectionId);
      if (!card) continue;
      if (!groups.has(counts.group)) {
        const section = document.createElement("section");
        const heading = document.createElement("h3");
        const list = document.createElement("ul");
        heading.textContent = card.dataset.groupTitle;
        section.append(heading, list);
        groups.set(counts.group, { section, list });
      }
      const row = document.createElement("li");
      const link = document.createElement("a");
      const name = document.createElement("strong");
      name.textContent = card.dataset.sectionTitle;
      const score = document.createElement("span");
      score.textContent = counts.tried ? `苦手 ${counts.priority}問 ／ 独力で試した ${counts.tried}問` : "独力の回答なし";
      link.append(name, score);
      linkTo(link, { view: "list", scope: `subtopic-${sectionId}` });
      row.append(link);
      if (counts.priority) {
        const weak = document.createElement("a");
        weak.textContent = `苦手な${counts.priority}問を見る`;
        linkTo(weak, { view: "list", scope: `subtopic-${sectionId}`, filters: { review: "priority" } });
        row.append(weak);
      }
      groups.get(counts.group).list.append(row);
    }
    container.replaceChildren(...[...groups.values()].map(({ section }) => section));
    // A next layer is suggested, never automatically selected or locked.
    let suggestion = $("study-next-tier");
    if (!suggestion) {
      suggestion = document.createElement("button");
      suggestion.id = "study-next-tier"; suggestion.type = "button";
      suggestion.addEventListener("click", protect(() => {
        tier.value = String(Number(tier.value) + 1);
        if (cloud?.signedIn) cloud.storage.setItem(cloud.tierKey, tier.value);
        requestStart("mixed");
      }));
      dashboard.append(suggestion);
    }
    const currentTier = Number(tier.value);
    const layerComplete = items.filter((item) => item.tier <= currentTier)
      .every((item) => !history.summarize(events, item.itemId, item.revision).unanswered);
    suggestion.hidden = currentTier >= maxTier || !layerComplete;
    suggestion.textContent = currentTier === 1 ? "骨格を一周しました。標準へ進む" : "標準まで一周しました。発展へ進む";
  };
  function start(mode) {
    if (blocked) throw new Error("保存済みの学習セットを読み取れません。データは変更していません。");
    const chosen = engine.selectItems({ items, events: catalog.readEvents(), tier: Number(tier.value), mode, day: localDay() });
    if (!chosen.length) {
      message(mode === "review" ? "この範囲で今日できる復習はありません。同日の練習は一覧からできます。" :
        `${smallChapter ? "今日の学習" : "今日の10問"}で出せる問題はありません。期限が来た問題は「今日の復習」から追加できます。`);
      refreshDashboard();
      return;
    }
    state = engine.createSession({ items: chosen, tier: Number(tier.value), mode, day: cloud?.day });
    persist();
    if (!unsaved) message(`${chosen.length}問を1ページにまとめました。上下にスクロールして、自分のペースで回答できます。途中で離れても、未完了の先頭から再開できます。`);
    navigation.go(sessionRoute("study"));
  }
  function loadSession() {
    const stored = store.read();
    const savedTier = cloud?.storage.getItem(cloud.tierKey);
    tier.value = String(Math.min(maxTier, Number(savedTier ?? stored?.tier ?? 1)));
    if (stored) {
      const reconciled = engine.reconcileSession(stored, items);
      state = reconciled;
      // A persisted answer still counts when its companion progress write was interrupted.
      const completed = new Set(catalog.readEvents().filter((event) =>
        event.type === "answer" && event.at >= stored.createdAt)
        .map((event) => `${event.itemId}/${event.revision}`));
      for (const { itemId, revision } of reconciled.items) {
        if (!state.done.includes(itemId) && completed.has(`${itemId}/${revision}`)) {
          state = engine.markDone(state, itemId);
        }
      }
      state = normalizePosition(state);
      if (!cloud?.hasSessionConflict && JSON.stringify(state) !== JSON.stringify(stored)) {
        persist();
        if (!unsaved) message(JSON.stringify(reconciled) !== JSON.stringify(stored)
          ? "問題の更新を反映しました。過去の回答は保持し、変更された問題を再確認します。"
          : "保存済みの問題と回答を保持し、未完了の先頭から再開できるようにしました。");
      }
    } else state = null;
    refreshDashboard(); syncResume();
  }
  function resumeSession() {
    if (!canResume()) return;
    state = normalizePosition(engine.reconcileSession(state, items));
    navigation.go(sessionRoute("study"));
  }
  function requestStart(mode) {
    if (!cloud) return start(mode);
    const entry = navigation.key;
    void cloud.start(() => {
      if (entry !== navigation.key) return;
      loadSession();
      if (canResume()) resumeSession();
      else start(mode);
    }).catch((error) => { if (entry === navigation.key) message(error.message, true); });
  }
  dashboard.hidden = false;
  try {
    store = engine.createStore({ storage: cloud?.storage ?? window.localStorage, chapter });
    loadSession();
  } catch (error) {
    blocked = true;
    $("study-start").disabled = true; $("study-review").disabled = true; resume.disabled = true;
    message(`${error.message} 保存済みデータは削除していません。一覧での閲覧は続けられます。`, true);
  }
  navigation.display({ keepFocus: !window.location.search && !window.location.hash });
  $("study-start").addEventListener("click", protect(() => requestStart("mixed")));
  $("study-review").addEventListener("click", protect(() => requestStart("review")));
  resume.addEventListener("click", protect(() => {
    if (cloud) {
      if (cloud.hasSessionConflict) throw new Error("先に途中セットの競合を選んでください。");
      const entry = navigation.key;
      void cloud.start(() => {
        if (entry !== navigation.key) return;
        loadSession();
        resumeSession();
      }).catch((error) => {
        if (entry !== navigation.key) return;
        if (!cloud.hasSessionConflict && canResume()) resumeSession();
        message(error.message, true);
      });
    } else {
      if (state) tier.value = String(Math.min(maxTier, state.tier));
      resumeSession();
    }
  }));
  $("study-finish").addEventListener("click", protect(() => {
    if (!state) return;
    state = engine.setIndex(state, state.items.length);
    persist();
    navigation.go(sessionRoute("result"));
  }));
  $("study-open-result").addEventListener("click", () => {
    if (finished()) navigation.go(sessionRoute("result"));
  });
  reviewSkipped.addEventListener("click", protect(() => {
    if (result.hidden || !skippedIds.length) return;
    if (view === "skipped") navigation.back(sessionRoute("result"));
    else navigation.go(sessionRoute("skipped"), { returnable: true });
  }));
  $("study-pause").addEventListener("click", protect(() => {
    navigation.go(catalogRoute);
  }));
  $("study-browse").addEventListener("click", protect(() => {
    navigation.go({ view: "list", scope: navigation.current().scope, filters: catalog.readFilters() });
    $("catalog-search").focus({ preventScroll: true });
  }));
  browser?.querySelector("summary")?.addEventListener("click", (event) => {
    if (browser.open || view === "list") return;
    event.preventDefault();
    navigation.go({ view: "list", filters: catalog.readFilters() }, { keepScroll: true });
  });
  linkTo($("study-route-home"), { view: "home" });
  for (const { link, scope } of groupLinks) {
    link.addEventListener("click", (event) => {
      if (!plainClick(event)) return;
      event.preventDefault();
      navigation.go({ view: "list", scope, filters: catalog.readFilters() });
    });
  }
  for (const link of catalog.root.querySelectorAll("[data-principle-link]")) {
    linkTo(link, { view: "home", hash: link.getAttribute("href") });
  }
  menu?.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault(); menu.open = false;
    menu.querySelector("summary")?.focus({ preventScroll: true });
  });
  document.addEventListener("click", (event) => {
    if (menu?.open && !event.target.closest?.("#study-session-menu")) menu.open = false;
  });
  tier.addEventListener("change", protect(() => {
    if (cloud?.signedIn) cloud.storage.setItem(cloud.tierKey, tier.value);
    refreshDashboard();
  }));
  document.addEventListener("architect:steel-state", protect(() => {
    if (!cloud) return;
    const previous = state;
    const wasFinished = finished();
    loadSession();
    const route = navigation.current();
    if (routes.sessionView(route.view)) {
      if (!activeSet || !state || !previous || cloud.hasSessionConflict ||
          engine.sessionIdentity(previous) !== engine.sessionIdentity(state) ||
          wasFinished !== finished() || JSON.stringify(previous.items) !== JSON.stringify(state.items)) {
        navigation.display({ scroll: activeSet ? window.scrollY : undefined });
      } else updateSessionText();
    } else if (isPrivate(route)) {
      navigation.display({ scroll: notice.hidden ? window.scrollY : undefined, preserve: true });
    }
  }));
  document.addEventListener("architect:history", protect(() => { refreshDashboard(); if (activeSet) updateSessionText(); }));
  document.addEventListener("architect:answer", protect((event) => {
    const { itemId, revision, answer } = event.detail;
    const index = state?.items.findIndex((item) => item.itemId === itemId && item.revision === revision) ?? -1;
    if (index < 0) return;
    const wasFinished = finished();
    state = normalizePosition(engine.markDone(state, itemId));
    persist();
    if (activeSet && !wasFinished && finished() && answer.choice !== history.UNKNOWN_CHOICE) {
      navigation.go(sessionRoute("result"), { keepScroll: true });
      return;
    }
    updateSessionText();
  }));
  document.addEventListener("architect:search-commit", () => { editingSearch = false; });
  document.addEventListener("architect:filters", protect((event) => {
    const { kind } = event.detail;
    event.preventDefault();
    const current = navigation.current();
    navigation.go({ view: "list", scope: kind === "reset" ? "" : current.scope, filters: catalog.readFilters() },
      { replace: kind === "search" && editingSearch, keepScroll: true, keepFocus: true });
    editingSearch = kind === "search";
  }));
  for (const link of prerequisiteLinks) {
    link.addEventListener("click", (event) => {
      const prerequisite = link.dataset.prerequisiteLink;
      if (!plainClick(event) || !byId.has(prerequisite)) return;
      event.preventDefault();
      navigation.go({ ...navigation.current(), hash: "", prerequisite }, { returnable: true });
    });
  }
  returnButton?.addEventListener("click", () => {
    navigation.back({ ...navigation.current(), prerequisite: "" });
  });
})();
