(() => {
  function redirectLegacyLink() {
    const url = new URL(window.location.href);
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
})();
