// Cloud favorites use the journal's winning registration time. The static site
// predates timestamps, so old device-only entries sort last, by stable ID.
export const FAVORITE = "architect-steel-favorites:v1:item:";
export function favoriteDates(items) {
  const cloud = globalThis.ArchitectSteel;
  const dates = new Map();
  for (const { itemId } of items) {
    if (cloud) {
      if (cloud.favoriteDates.has(itemId)) dates.set(itemId, cloud.favoriteDates.get(itemId));
    } else if (localStorage.getItem(FAVORITE + itemId) === "true") {
      dates.set(itemId, localStorage.getItem("architect-favorite-dates:v1:item:" + itemId) ?? "");
    }
  }
  return dates;
}

export function sortedFavorites(dates) {
  return [...dates].sort(([a, left], [b, right]) =>
    right.localeCompare(left) || a.localeCompare(b, "en"));
}
