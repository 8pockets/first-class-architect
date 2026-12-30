import { NOTE, projectJournal, recordKind } from "../../principle_catalog/static/steel-journal.js";
import { chapterSubject, type Subject } from "./subjects.ts";
import type { Operation, Question } from "./reports.ts";

export type RecordCard = Question & {
  archive: string; figure: string; explanation: string; choices: string[]; correct: string;
};

// Only use the authenticated owner's journal, never an ID supplied by the browser.
// The static service has neither this file nor the owner's selection.
export function savedRecords(cards: RecordCard[], operations: Operation[], subject: Subject, starsOnly: boolean) {
  const { values, favoriteDates } = projectJournal(operations);
  const activity = new Map<string, { at: string; type: string; choice?: string; correct?: boolean | null }[]>();
  for (const [key, value] of values) {
    if (recordKind(key) !== "history") continue;
    const { itemId, type, at, choice, correct } = JSON.parse(value);
    if (type === "rating") continue;
    const log = activity.get(itemId) ?? [];
    log.push({ at, type, choice, correct });
    activity.set(itemId, log);
  }
  const results = [];
  for (const card of cards) {
    if (chapterSubject(card.chapter) !== subject) continue;
    const { itemId, number, chapter, anchor, sectionTitle } = card;
    const starred = favoriteDates.has(itemId);
    if (starsOnly) {
      if (starred) results.push({ itemId, number, chapter, anchor, sectionTitle });
      continue;
    }
    const note = values.get(NOTE + itemId) || "";
    const events = activity.get(itemId) ?? [];
    if (!starred && !note && !events.length) continue;
    events.sort((a, b) => b.at.localeCompare(a.at));
    results.push({ ...card, starred, note, events });
  }
  return results;
}
