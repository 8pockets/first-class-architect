(() => {
  function redirectLegacyLink() {
    const url = new URL(window.location.href);
    // GitHub Pages serves the home document as its 404 fallback.
    const previous = url.pathname.match(/\/chapters\/([a-z0-9-]+)\/[a-z]+\d+-r\d+(?:\/index\.html|\/)?$/i);
    if (previous) {
      const home = document.querySelector('[data-chapter-link="' + previous[1] + '"]');
      if (home) {
        const target = new URL("../../records/", home.href);
        target.searchParams.set("chapter", previous[1]);
        target.hash = url.hash;
        location.replace(target.href);
        return;
      }
    }
    if (url.searchParams.get("favorite") === "1") {
      const link = document.getElementById("study-favorites");
      if (link) {
        window.location.replace(link.href + "?chapter=steel");
        return;
      }
    }
    const hasStudyRoute = url.searchParams.has("view") || url.searchParams.has("prerequisite") ||
      (url.hash && url.hash !== "#chapter-list");
    if (!hasStudyRoute) return;
    const steel = document.querySelector('[data-chapter-link="steel"]');
    if (!steel) return;
    const destination = new URL(steel.href);
    destination.search = url.search;
    destination.hash = url.hash;
    window.location.replace(destination);
  }
  window.addEventListener("hashchange", redirectLegacyLink);
  redirectLegacyLink();

  // Only a bare start URL restores the last subject. Never redirect a deep link.
  const tabs = [...document.querySelectorAll("[data-subject-link]")];
  if (!tabs.length) return;
  const current = document.body.dataset.subject || "structure";
  const key = "architect-last-subject:v1";
  try {
    const url = new URL(location.href);
    if (current === "structure" && !url.search && !url.hash) {
      const saved = localStorage.getItem(key);
      const match = tabs.find(tab => tab.dataset.subjectLink === saved);
      if (match && saved !== current) {
        location.replace(match.href);
        return;
      }
    }
    localStorage.setItem(key, current);
  } catch { /* A disabled storage area still allows explicit navigation. */ }
})();
