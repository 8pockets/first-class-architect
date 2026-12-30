(() => {
  "use strict";

  const PAGE_KEY = "architectStudyPage";
  const SESSION_VIEWS = ["study", "result", "skipped"];
  const FILTER_KEYS = ["q", "type", "progress", "source", "coverage", "priority", "review", "levels"];

  function readRoute(url) {
    const params = url.searchParams;
    const view = params.get("view");
    const target = { view: "home", hash: url.hash };
    if (view === "due") target.view = "due";
    else if (view === "list") {
      target.view = view;
      target.scope = params.get("scope") || "";
      target.filters = Object.fromEntries(FILTER_KEYS.map((key) => [key, params.get(key) || ""]));
    } else if (SESSION_VIEWS.includes(view)) {
      target.view = view;
      target.set = params.get("set") || "";
    }
    target.prerequisite = params.get("prerequisite") || "";
    return target;
  }

  function routeHref(path, route) {
    const params = new URLSearchParams();
    if (route.view !== "home") params.set("view", route.view);
    if (route.view === "list") {
      if (route.scope) params.set("scope", route.scope);
      for (const key of FILTER_KEYS) {
        if (route.filters?.[key]) params.set(key, route.filters[key]);
      }
    } else if (SESSION_VIEWS.includes(route.view) && route.set) {
      params.set("set", route.set);
    }
    if (route.prerequisite) params.set("prerequisite", route.prerequisite);
    const search = params.toString();
    return path + (search ? "?" + search : "") + (route.hash || "");
  }

  function createNavigation(browser, render, studyPane) {
    const { history, location } = browser;
    const scroller = () => studyPane?.classList.contains("study-scroll") ? studyPane : browser;
    const scrollY = () => scroller().scrollTop ?? browser.scrollY;
    const positions = new Map();
    const page = () => history.state?.[PAGE_KEY];
    const createPage = (returnable = false) => ({ id: crypto.randomUUID(), returnable });
    const put = (method, value, href) => history[method]({ ...history.state, [PAGE_KEY]: value }, "", href);
    const current = () => readRoute(new URL(location.href));
    const href = (route) => routeHref(location.pathname, route);
    let entry;
    let renderedUrl;

    function remember() {
      if (entry) positions.set(entry.id, scrollY());
    }

    function display(options = {}) {
      if (!page()) put("replaceState", createPage(), location.href);
      entry = page();
      renderedUrl = location.href;
      render(current(), options);
    }

    function traverse() {
      if (location.href === renderedUrl && page()?.id === entry?.id) return;
      const destination = page();
      display({ restored: true, scroll: positions.get(destination?.id) ?? destination?.scroll });
    }

    function go(route, { replace = false, returnable = false, keepScroll = false, ...options } = {}) {
      const next = href(route);
      if (next === location.pathname + location.search + location.hash) {
        display({ ...options, scroll: keepScroll ? scrollY() : undefined });
        return;
      }
      remember();
      if (!replace) put("replaceState", { ...entry, scroll: scrollY() }, location.href);
      put(replace ? "replaceState" : "pushState", replace ? entry : createPage(returnable), next);
      display({ ...options, scroll: keepScroll ? scrollY() : undefined });
    }

    history.scrollRestoration = "manual";
    browser.addEventListener("scroll", remember, { passive: true });
    studyPane?.addEventListener("scroll", remember, { passive: true });
    browser.addEventListener("popstate", traverse);
    browser.addEventListener("hashchange", traverse);
    browser.addEventListener("pageshow", (event) => {
      // A cached document already has its scroll position, open answers and draft notes.
      if (event.persisted) traverse();
    });

    return {
      current, href, go, display,
      get scrollY() { return scrollY(); },
      scrollTo(top) { scroller().scrollTo({ top, behavior: "instant" }); },
      get key() { return entry?.id; },
      back(fallback) {
        if (entry?.returnable) {
          remember();
          history.back();
        } else go(fallback, { replace: true });
      },
    };
  }

  globalThis.ArchitectStudyNavigation = Object.freeze({ createNavigation, routeHref, sessionView: (view) => SESSION_VIEWS.includes(view) });
})();
