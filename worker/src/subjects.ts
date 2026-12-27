import subjects from "../../principle_catalog/subjects.json" with { type: "json" };
import { SheetsError } from "./sheets.ts";

export type Subject = keyof typeof subjects;
export const routes = new Map<string, Subject>((Object.keys(subjects) as Subject[]).map(id =>
  [id === "structure" ? "steel" : id, id] as const));

export function chapterSubject(chapter: string): Subject {
  const [first, rest] = chapter.split("-");
  return rest && Object.hasOwn(subjects, first) ? first as Subject : "structure";
}

export function sheetId(env: Env, subject: Subject) {
  const ids = env as unknown as Record<string, string | undefined>;
  const sheet = ids[subjects[subject].sheet]?.trim();
  if (!sheet || (subject !== "structure" && Object.values(subjects).some(other =>
      other !== subjects[subject] && ids[other.sheet]?.trim() === sheet))) {
    throw new SheetsError(503);
  }
  return sheet;
}
