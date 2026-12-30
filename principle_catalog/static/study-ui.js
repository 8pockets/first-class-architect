/* Finite study sessions reuse the catalogue's cards and private answer store. */
(() => {
  "use strict";
  const catalog = globalThis.ArchitectCatalog;
  const engine = globalThis.ArchitectStudySession;
  const history = globalThis.ArchitectAnswerHistory;
  const routes = globalThis.ArchitectStudyNavigation;
  const cloud = globalThis.ArchitectSteel;
  try { localStorage.setItem("architect-last-subject:v1", document.body.dataset.subject || "structure"); }
  catch { /* Optional preference. */ }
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
  const nextButton = $("study-next-set");
  const toggleAnswers = $("study-toggle-answers");
  const plan = $("study-plan");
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
  const logout = $("steel-logout");
  const account = logout?.parentNode;
  const topic = $("subtopic-filter");
  const resultNext = $("result-next");
  const nav = document.querySelector('nav[aria-label="分野から探す"]');
  const groupLinks = [...(nav?.querySelectorAll("a") ?? [])]
    .map((link) => ({ link, scope: link.getAttribute("href").slice(1) }));
  const returnButton = $("study-return");
  const prerequisiteLinks = [...document.querySelectorAll("[data-prerequisite-link]")];
  const notice = $("study-route-notice");
  const noticeMessage = $("study-route-message");
  const labels = { 1: "骨格のみ", 2: "骨格＋標準", 3: "全層" };
  const items = catalog.cards.map((card) => ({
    itemId: card.dataset.studyId, revision: card.dataset.questionRevision,
    tier: Number(card.dataset.coverageTier), order: Number(card.dataset.introductionOrder),
    learningPriority: card.dataset.learningPriority,
    planOrder: Number(card.dataset.planOrder) || undefined,
    manualOnly: card.dataset.manualOnly === "true",
    prerequisites: card.dataset.prerequisites.split(" ").filter(Boolean),
    group: card.dataset.group, section: card.dataset.section,
  }));
  const byId = new Map(catalog.cards.map((card) => [card.dataset.studyId, card]));
  const archive = $("current-edition");
  const previous = $("previous-edition");
  const { legacy, archives } = JSON.parse(($("chapter-history") || $("steel-history"))?.textContent || "{}");
  const units = [...document.querySelectorAll("[data-study-unit]")];
  let previousHref = previous?.href;
  let resumePrevious = false;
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
  // Keep the same scroll container across rotations in iPad Home Screen apps.
  const studyPane = navigator.standalone && Math.min(screen.width, screen.height) >= 700
    ? document.querySelector("main") : null;
  const navigation = routes.createNavigation(window, displayRoute, studyPane);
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
  const syncTimer = createStudyTimer();

  function createStudyTimer() {
    const timer = $("study-timer");
    const display = $("study-elapsed");
    const resultTime = $("result-time");
    const resultElapsed = $("result-elapsed");
    let key, set, storedSet, timeout;
    let elapsed = null;
    let startedAt = null;

    // Only the latest set per account and chapter is resumable. Keep its time
    // outside the synced session, and never infer time from its creation date.
    function restore() {
      try {
        const saved = JSON.parse(window.localStorage.getItem(key));
        if (typeof saved?.set === "string" && Number.isSafeInteger(saved.ms) && saved.ms >= 0) {
          if (saved.set === set) elapsed = Math.max(elapsed ?? 0, saved.ms);
          return saved.set;
        }
      } catch { /* A missing or unreadable timer must not block the set. */ }
    }
    function pause() {
      if (startedAt === null) return;
      window.clearTimeout(timeout);
      elapsed += Math.floor(window.performance.now() - startedAt);
      startedAt = null;
      // A different tab may already have moved on to another set.
      const latest = restore();
      if (latest && latest !== set && latest !== storedSet) return;
      try { window.localStorage.setItem(key, JSON.stringify({ set, ms: elapsed })); }
      catch { /* Keep the time in memory if local storage is unavailable. */ }
    }
    function format(ms) {
      const seconds = Math.floor(ms / 1000);
      return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
    }
    function tick() {
      const ms = elapsed + (window.performance.now() - startedAt);
      display.textContent = format(ms);
      timeout = window.setTimeout(tick, Math.ceil(1000 - ms % 1000));
    }
    function sync() {
      const owner = cloud ? cloud.owner : "local";
      const nextKey = owner && `architect-study-time:v1:${owner}:${chapter}`;
      const sameSet = key === nextKey && set === activeSet;
      const running = activeSet && owner && view === "study" && !finished() && document.visibilityState === "visible";
      if (running && sameSet && startedAt !== null) return;
      pause();
      if (!activeSet || !owner) {
        timer.hidden = resultTime.hidden = true;
        return;
      }
      if (!sameSet) {
        key = nextKey;
        set = activeSet;
        elapsed = null;
      }
      if (running || elapsed === null) storedSet = restore();
      if (running) elapsed ??= 0;
      timer.hidden = elapsed === null;
      resultTime.hidden = elapsed === null || !finished();
      if (running) {
        startedAt = window.performance.now();
        tick();
      } else if (elapsed !== null) {
        display.textContent = resultElapsed.textContent = format(elapsed);
      }
    }
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pagehide", pause);
    window.addEventListener("pageshow", sync);
    return sync;
  }

  const mixLabel = (selection) => {
    const count = selection.filter(({ kind }) => kind === "review").length;
    return `復習${count}問・新規${selection.length - count}問`;
  };
  let daily;
  let nextItems = [];
  let planDay;
  const nextLabel = () => daily.remaining ? `次の${nextItems.length}問へ` : `追加で${nextItems.length}問解く`;
  const syncResume = () => {
    resume.hidden = !canResume() || !!activeSet;
    for (const button of units) button.disabled = blocked || canResume();
    if ($("unit-resume")) $("unit-resume").hidden = !canResume();
    startButton.hidden = Boolean(archive) || !resume.hidden;
    if (previous && !unsaved) resume.textContent = resumePrevious ? "旧版の続きから" : "続きから";
    plan.hidden = Boolean(archive) || resumePrevious || !daily || Boolean(cloud && (!cloud.signedIn || cloud.hasSessionConflict));
    startButton.disabled = blocked || (!plan.hidden && !nextItems.length);
    if (plan.hidden) {
      startButton.textContent = "今日の学習を始める";
      return;
    }
    const { total, remaining, reviews, fresh, extra } = daily;
    $("study-goal").textContent = total ? `今日の学習　全${total}問` : "今日の学習";
    mix.textContent = total ? `復習${reviews}問・新規${fresh}問` + (extra ? `・追加${extra}問` : "") :
      "この範囲で今日出題できる問題はありません。";
    const count = $("study-remaining");
    if (remaining) {
      const value = document.createElement("b");
      value.textContent = String(remaining);
      count.replaceChildren("残り", value, "問");
    } else count.textContent = total ? "完了" : "";
    $("study-total").textContent = total ? `/ 全${total}問` : "";
    $("study-done").textContent = total ? `${total - remaining}問 完了` : "";
    $("study-day-progress").max = total || 1;
    $("study-day-progress").value = total - remaining;
    $("study-day-progress").hidden = !total;
    startButton.textContent = !nextItems.length ? (total ? "今日の学習は完了しました" : "今日の出題はありません") :
      remaining === total ? `${nextItems.length}問を始める` : nextLabel();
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
    if (!enabled) {
      syncTimer();
      clearSetLabels();
    }
    document.body.classList.toggle("is-studying", enabled);
    studyPane?.classList.toggle("study-scroll", enabled);
    bar.hidden = !enabled;
    if (!enabled) result.hidden = true;
    $("catalog-heading").hidden = enabled;
    $("study-end-action").hidden = !enabled || view !== "study";
    if (menu) menu.open = false;
    // Keep the same signed-in control available when the chapter header is hidden.
    if (logout) {
      const owner = enabled ? menu.querySelector(".study-session-actions") : account;
      if (logout.parentNode !== owner) owner.append(logout);
    }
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
  // Keep one next-set action in view. When the learner scrolls past the
  // result, the sticky toolbar takes over without moving the current card.
  let resultActionInView = false;
  const updateToolbar = () => {
    nextButton.hidden = !finished() || state.done.length !== state.items.length ||
      !nextItems.length || plan.hidden || view === "skipped" || (view === "result" && resultActionInView);
    if (!nextButton.hidden) nextButton.textContent = nextLabel();
    const beside = nextButton.hidden ? nextButton : $("study-finish");
    if (toggleAnswers.parentNode !== beside.parentNode) beside.before(toggleAnswers);
  };
  if (typeof IntersectionObserver !== "undefined") {
    new IntersectionObserver(([entry]) => {
      resultActionInView = entry.isIntersecting;
      if (activeSet) updateToolbar();
    }, { rootMargin: "-74px 0px 0px" }).observe(resultNext);
  }
  const updateSessionText = () => {
    syncTimer();
    if (!state) return;
    const done = finished();
    title.textContent = done ? "今回のセットを終了しました" : `${labels[state.tier]} · 今日の学習`;
    progress.textContent = done ? `終了 ${state.done.length}/${state.items.length}` : `${state.done.length} / ${state.items.length}問`;
    $("study-set-progress").max = state.items.length;
    $("study-set-progress").value = state.done.length;
    $("study-session-mix").textContent = mixLabel(state.items);
    $("study-session-daily").textContent = daily.remaining ? `今日 残り${daily.remaining}問` :
      daily.total ? `今日の${daily.total}問 完了` : "今日の出題なし";
    updateToolbar();
    progress.setAttribute("aria-label", `${done ? "今回の学習を終了。" : ""}完了 ${state.done.length} / ${state.items.length}問 · 残り ${state.items.length - state.done.length}問`);
    $("study-finish").disabled = done;
    $("study-finish").hidden = done;
    $("study-open-result").hidden = !done;
    $("study-end-action").textContent = done ? "今回の結果を見る" : "このセットを終える";
    result.hidden = !activeSet || !done || view === "study";
    if (!result.hidden) {
      const events = catalog.readEvents();
      let pending = 0, right = 0, wrong = 0;
      skippedIds = [];
      for (const item of state.items) {
        const summary = history.summarize(events, item.itemId, item.revision);
        pending += Number(summary.review);
        if (!state.done.includes(item.itemId)) continue;
        const answer = summary.answers.find(entry => entry.at >= state.createdAt);
        if (!answer) continue;
        if (answer.choice === history.UNKNOWN_CHOICE) skippedIds.push(item.itemId);
        else if (answer.correct) right++;
        else wrong++;
      }
      const skipped = skippedIds.length;
      const incomplete = state.done.length < state.items.length;
      result.classList.toggle("reviewing-skips", view === "skipped");
      $("result-title").textContent = view === "skipped" ? "「分からない」の見直し" : "今回の結果";
      $("result-heading").textContent = incomplete ? "セットを終了しました" : "セット完了";
      $("result-answered").textContent = right + wrong;
      $("result-total").textContent = state.items.length;
      $("result-right").textContent = right;
      $("result-wrong").textContent = wrong;
      $("result-unknown").textContent = skipped;
      $("result-pending").textContent = `${pending}問`;
      $("result-unfinished").hidden = !incomplete;
      resultNext.hidden = !nextItems.length || plan.hidden || view === "skipped";
      resultNext.textContent = incomplete ? nextLabel() :
        `${daily.remaining ? "次のセットへ" : "追加で解く"}（${nextItems.length}問）`;
      if (archive && view !== "skipped") {
        resultNext.hidden = false;
        resultNext.textContent = "新版の問題へ戻る";
      }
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
  const isPrivate = (route) => route.view === "due" || routes.sessionView(route.view) ||
    Boolean(route.filters?.levels || (route.filters?.review && route.filters.review !== "all"));
  const plainClick = (event) => !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button > 0);

  function linkTo(link, route, options) {
    link.href = navigation.href(route);
    link.addEventListener("click", (event) => {
      if (!plainClick(event)) return;
      event.preventDefault();
      navigation.go(route, options);
    });
  }

  // A snapshot of due cards, not a second journal session. Answers use the
  // same history. Keep the last card readable even when it leaves the queue.
  const duePanel = $("due-review");
  let dueIds = [];
  let dueCount = 0;
  function updateDue() {
    if (!duePanel || duePanel.hidden) return;
    $("due-remaining").textContent = dueCount ? "残り" + dueCount + "問" : "復習完了";
    const reviews = nextItems.filter(item => item.kind === "review");
    $("due-next").hidden = !reviews.length || reviews.some(item => dueIds.includes(item.itemId));
  }
  function showDue(prerequisite, preserve) {
    if (!preserve || !dueIds.length) {
      dueIds = nextItems.filter(item => item.kind === "review").map(item => item.itemId);
    }
    const ids = prerequisite ? [...dueIds, prerequisite.dataset.studyId] : dueIds;
    catalog.showCards(ids, { ordered: true, preserveAnswers: preserve });
    $("empty-state").hidden = true;
    updateDue();
  }
  $("due-next")?.addEventListener("click", () => {
    refreshDashboard();
    showDue(null, false);
    focusAndScroll(duePanel);
  });

  function displayRoute(route, { scroll, keepFocus = false, restored = false, preserve = false } = {}) {
    const previousView = view;
    const session = routes.sessionView(route.view);
    const prerequisite = byId.get(route.prerequisite);
    const needsLogin = cloud && !cloud.signedIn && isPrivate(route);
    const conflict = session && cloud?.hasSessionConflict;
    const missing = session && (!state?.items.length || engine.sessionIdentity(state) !== route.set);
    if (session && resumePrevious && !missing && !conflict && !needsLogin) {
      location.replace(routes.routeHref(previousHref, route));
      return;
    }
    let target;

    view = route.view;
    const due = view === "due";
    if (duePanel) {
      duePanel.hidden = !due || needsLogin;
      dashboard.hidden = due;
      if (!due || needsLogin) dueIds = [];
    }
    if (restored) editingSearch = false;
    notice.hidden = true;
    catalog.root.hidden = false;
    returnButton.hidden = !prerequisite;

    if (needsLogin || conflict || missing) {
      setMode(null);
      if (browser) browser.hidden = true;
      catalog.root.hidden = true;
      $("catalog-heading").hidden = true;
      returnButton.hidden = true;
      notice.hidden = false;
      noticeMessage.textContent = needsLogin ? "このページを表示するにはGoogleでログインしてください。" :
        conflict ? "先に途中セットの競合を選んでください。" :
          "この学習セットのURLは現在のセットと一致しません。";
      target = notice;
    } else if (due) {
      setMode(null);
      if (browser) browser.hidden = true;
      $("catalog-heading").hidden = true;
      duePanel.hidden = false;
      showDue(prerequisite, previousView === "due" && Boolean(restored || prerequisite || preserve));
      target = prerequisite ?? duePanel;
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
      target = view === "study"
        ? byId.get((state.items[state.index] ?? state.items[0]).itemId) : result;
    } else {
      const preserveAnswers = preserve || (!activeSet && !route.hash && previousView === view && (restored || !!prerequisite));
      setMode(null);
      if (browser) browser.open = view === "list";
      catalog.restoreFilters(route.filters);
      catalog.applyFilters({ scope: route.scope ?? "", preserveAnswers });
      if (prerequisite) catalog.showCards([prerequisite.dataset.studyId], { preserveAnswers });
      else catalogRoute = route;
      topic.value = route.scope || "";
      const selected = [...controls.querySelectorAll("select")].filter(
        field => field.value && field.value !== "all"
      ).map(field => field.selectedOptions[0]?.textContent);
      if (route.filters?.q) selected.unshift(`「${route.filters.q}」`);
      const levels = catalog.readFilters().levels;
      if (levels) selected.push(levels.split(",").map(level => "Lv." + level).join("・"));
      if (route.filters?.type && route.filters.type !== "all") {
        selected.push(controls.querySelector('[data-filter-type][aria-pressed="true"]')?.textContent);
      }
      if (route.scope?.startsWith("group-")) {
        selected.push(document.getElementById(route.scope)?.querySelector("h2")?.textContent);
      }
      $("applied-filters").textContent = selected.filter(Boolean).join(" ・ ");
      $("filter-summary").hidden = !$("applied-filters").textContent;
      $("to-results").textContent = `${$("visible-count").textContent}問を見る`;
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
    // Reveal the final layout before measuring or scrolling to the requested card.
    globalThis.ArchitectStartup?.ready();
    if (scroll !== undefined) navigation.scrollTo(scroll);
    else if (!keepFocus) focusAndScroll(target);
  }
  const refreshDashboard = () => {
    const events = catalog.readEvents();
    const day = localDay();
    const totals = engine.summarizeProgress({ items, events, day, tier: Number(tier.value), session: state });
    engine.renderProgress($("study-progress"), cloud && !cloud.signedIn ? null : totals);
    engine.renderMastery($("study-mastery"), cloud && !cloud.signedIn ? null : totals.levels,
      (link, level) => linkTo(link, { view: "list", filters: { levels: String(level) } }));
    daily = totals.daily;
    planDay = day;
    nextItems = totals.nextItems;
    dueCount = totals.dueCount;
    updateDue();
    syncResume();
    const metrics = $("study-metrics");
    const cells = [
      [totals.unanswered, "未回答"], [totals.review, "要復習"],
      [totals.todayAnswered, "今日の回答"], [totals.todayReview, "復習期限到来"],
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
      description.textContent = "誤答と「分からない」が別の日に計2回で苦手。別の日に独力で1回正解すると改善中、2回続けば克服です。「勘だった」を選ぶと連続正解は0回に戻ります。";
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
        requestStart();
      }));
      dashboard.append(suggestion);
    }
    const currentTier = Number(tier.value);
    const layerComplete = Object.entries(totals.byTier)
      .every(([level, counts]) => Number(level) > currentTier || !counts.unanswered);
    suggestion.hidden = currentTier >= maxTier || !layerComplete;
    suggestion.textContent = currentTier === 1 ? "骨格を一周しました。標準へ進む" : "標準まで一周しました。発展へ進む";
  };
  function start(allowExtra) {
    if (blocked) throw new Error("保存済みの学習セットを読み取れません。データは変更していません。");
    // Another device may have finished today's goal during the pre-start sync.
    if (!nextItems.length || (!daily.remaining && !allowExtra)) {
      if (activeSet) updateSessionText();
      return;
    }
    state = engine.createSession({ items: nextItems, tier: Number(tier.value), day: cloud?.day });
    persist();
    if (!unsaved) message("");
    // Only the latest set can be restored. Back should return to the chapter.
    navigation.go(sessionRoute("study"), { replace: !!activeSet });
  }
  function loadSession() {
    const stored = store.read();
    // An old set may contain a retired question or one moved above its
    // saved scope. Never save a truncated projection over that set.
    resumePrevious = Boolean(legacy && stored && stored.index < stored.items.length &&
      stored.items.some(({ itemId }) => legacy[itemId] && (!byId.has(itemId) ||
        Number(byId.get(itemId).dataset.coverageTier) > stored.tier)));
    if (resumePrevious && archives) {
      // Prefer the latest edition containing the entire saved set at its saved tier.
      const match = Object.entries(archives).reverse().find(([, tiers]) =>
        stored.items.every(({ itemId }) => tiers[itemId] <= stored.tier));
      if (match) previousHref = new URL(match[0] + "/", location.href).href;
    }
    const incompatible = archive && stored && stored.items.some(({ itemId }) =>
      !byId.has(itemId) || Number(byId.get(itemId).dataset.coverageTier) > stored.tier);
    // A previous set can predate the all-tier default. Only an explicit preference
    // determines the next set on the signed-in site. Resuming uses the set's own tier.
    const savedTier = cloud ? cloud.storage.getItem(cloud.tierKey) : stored?.tier;
    tier.value = String(Math.min(maxTier, Number(savedTier ?? maxTier)));
    if (resumePrevious) {
      state = stored;
    } else if (incompatible || (previous && stored && stored.index >= stored.items.length &&
        stored.items.some(({ itemId }) => !byId.has(itemId)))) {
      state = null;
    } else if (stored) {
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
    refreshDashboard();
  }
  function resumeSession() {
    if (!canResume()) return;
    if (resumePrevious) {
      location.assign(routes.routeHref(previousHref, sessionRoute("study")));
      return;
    }
    state = normalizePosition(engine.reconcileSession(state, items));
    navigation.go(sessionRoute("study"));
  }
  function startUnit(ids) {
    if (blocked) throw new Error("途中セットを読み取れません。保存内容を確認してください。");
    const statuses = engine.analyze(items, catalog.readEvents(), localDay());
    const lookup = new Map(statuses.map(({ item, status }) => [item.itemId, {
      itemId: item.itemId, revision: item.revision, kind: status.unanswered ? "new" : "review",
    }]));
    // Choosing an individual theme does not change the saved daily tier.
    state = engine.createSession({ items: ids.map(id => lookup.get(id)), tier: 3, day: cloud?.day });
    persist();
    if (!unsaved) message("");
    navigation.go(sessionRoute("study"));
  }
  function requestStart(unit) {
    if (archive) {
      location.assign(archive.href);
      return;
    }
    const allowExtra = !plan.hidden && !daily.remaining;
    if (!cloud) {
      refreshDashboard();
      if (canResume()) return resumeSession();
      return unit ? startUnit(unit) : start(allowExtra);
    }
    const entry = navigation.key;
    if (nextButton.disabled) return;
    nextButton.disabled = resultNext.disabled = true;
    void cloud.start(() => {
      if (entry !== navigation.key) return;
      loadSession();
      if (canResume()) resumeSession();
      else if (unit) startUnit(unit);
      else start(allowExtra);
    }).catch((error) => { if (entry === navigation.key) message(error.message, true); })
      .finally(() => { nextButton.disabled = resultNext.disabled = false; });
  }
  if (archive) {
    const records = $("archive-records");
    const list = records.querySelector("ul");
    const renderRecords = protect(() => {
      list.replaceChildren();
      if (!records.open || (cloud && !cloud.signedIn)) return;
      const storage = cloud?.storage ?? window.localStorage;
      const answers = history.groupByItem(catalog.readEvents().filter(event => event.type === "answer"));
      for (const [id, card] of byId) {
        const labels = [];
        if (storage.getItem("architect-steel-favorites:v1:item:" + id) === "true") labels.push("★");
        if (storage.getItem("architect-steel-notes:v1:item:" + id)) labels.push("メモ");
        if (answers.has(id)) labels.push("回答" + answers.get(id).length + "件");
        if (!labels.length) continue;
        const row = document.createElement("li");
        const link = document.createElement("a");
        link.href = "#" + card.id;
        link.textContent = card.querySelector(".question-number").textContent + " " + labels.join("・");
        row.append(link);
        list.append(row);
      }
      if (!list.children.length) list.textContent = "旧版の記録はありません。";
    });
    records.addEventListener("toggle", renderRecords);
    document.addEventListener("architect:favorite", renderRecords);
    document.addEventListener("architect:steel-state", renderRecords);
    document.addEventListener("architect:history", renderRecords);
    tier.disabled = true;
  }
  dashboard.hidden = false;
  try {
    store = engine.createStore({ storage: cloud?.storage ?? window.localStorage, chapter });
    loadSession();
  } catch (error) {
    blocked = true;
    startButton.disabled = true; resume.disabled = true;
    message(`${error.message} 保存済みデータは削除していません。一覧での閲覧は続けられます。`, true);
  }
  navigation.display({ keepFocus: !window.location.search && !window.location.hash });
  startButton.addEventListener("click", protect(() => requestStart()));
  for (const button of units) {
    button.addEventListener("click", protect(() => requestStart(button.dataset.studyUnit.split(" "))));
  }
  nextButton.addEventListener("click", protect(() => {
    if (activeSet && finished() && !nextButton.hidden) requestStart();
  }));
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
    } else resumeSession();
  }));
  $("study-finish").addEventListener("click", protect(() => {
    if (!state) return;
    state = engine.setIndex(state, state.items.length);
    persist();
    refreshDashboard();
    navigation.go(sessionRoute("result"));
  }));
  $("study-open-result").addEventListener("click", () => {
    if (finished()) navigation.go(sessionRoute("result"), { replace: view === "study" });
  });
  reviewSkipped.addEventListener("click", protect(() => {
    if (result.hidden || !skippedIds.length) return;
    if (view === "skipped") navigation.back(sessionRoute("result"));
    else navigation.go(sessionRoute("skipped"), { returnable: true });
  }));
  $("study-end-action").addEventListener("click", () => {
    $(finished() ? "study-open-result" : "study-finish").click();
  });
  resultNext.addEventListener("click", protect(() => requestStart()));
  $("result-back").addEventListener("click", () => navigation.go(catalogRoute));
  topic.addEventListener("change", () => {
    navigation.go({ view: "list", scope: topic.value, filters: catalog.readFilters() },
      { keepScroll: true, keepFocus: true });
  });
  $("to-results").addEventListener("click", () => focusAndScroll($("catalog-heading")));
  $("change-filters").addEventListener("click", () => {
    browser.open = true;
    focusAndScroll(browser);
  });
  $("study-pause").addEventListener("click", protect(() => {
    navigation.go(catalogRoute);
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
  for (const panel of [menu, document.querySelector(".catalog-about")]) {
    if (!panel) continue;
    const close = () => {
      panel.open = false;
      panel.querySelector("summary").focus({ preventScroll: true });
    };
    panel.querySelector("[data-close-panel]")?.addEventListener("click", close);
    panel.querySelector(".sheet-shade")?.addEventListener("click", close);
    panel.addEventListener("keydown", event => {
      if (event.key === "Escape") { event.preventDefault(); close(); }
    });
    panel.addEventListener("focusout", event => {
      // WebKit can focus the toolbar between pointerdown and click on a menu button.
      if (panel === menu && event.relatedTarget === bar) return;
      if (event.relatedTarget && !panel.contains(event.relatedTarget)) panel.open = false;
    });
    document.addEventListener("click", event => {
      if (panel.open && !panel.contains(event.target)) panel.open = false;
    });
  }
  tier.addEventListener("change", protect(() => {
    if (cloud?.signedIn) cloud.storage.setItem(cloud.tierKey, tier.value);
    refreshDashboard();
  }));
  document.addEventListener("visibilitychange", protect(() => {
    if (document.visibilityState === "visible" && planDay !== localDay()) {
      refreshDashboard();
      if (activeSet) updateSessionText();
    }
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
        navigation.display({ scroll: activeSet ? navigation.scrollY : undefined });
      } else updateSessionText();
    } else if (isPrivate(route) && (!cloud.signedIn || !notice.hidden)) {
      // Login can unlock a private filter. A background sync must not
      // remove the card the learner is still grading or reading.
      navigation.display({ scroll: notice.hidden ? navigation.scrollY : undefined, preserve: true });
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
      navigation.go(sessionRoute("result"), { keepScroll: true, replace: true });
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
