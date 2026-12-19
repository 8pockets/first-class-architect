import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { JOURNAL_HEADERS as headers, JOURNAL_TITLE, LEGACY_JOURNAL_TITLE } from "../worker/src/sheet-schema.ts";

export function planJournal(snapshot = {}) {
  if (typeof snapshot !== "object" || snapshot === null || Array.isArray(snapshot)) {
    throw new Error("Snapshot must map each tab name to its rows");
  }
  const tab = !Object.hasOwn(snapshot, JOURNAL_TITLE) && Object.hasOwn(snapshot, LEGACY_JOURNAL_TITLE)
    ? LEGACY_JOURNAL_TITLE : JOURNAL_TITLE;
  if (!Object.hasOwn(snapshot, tab)) return { tab, action: "create", headers };
  const rows = snapshot[tab];
  if (!Array.isArray(rows) || !rows.every(Array.isArray)) return { tab, action: "conflict", headers };
  if (!rows.length) return { tab, action: "initialize", headers };
  const actual = rows[0];
  const matches = actual.length === headers.length && headers.every((header, index) => actual[index] === header);
  return { tab, action: matches ? "keep" : "conflict", headers };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: { "learning-snapshot": { type: "string" } } });
    const path = values["learning-snapshot"];
    const plan = planJournal(path === undefined ? undefined : JSON.parse(readFileSync(path, "utf8")));
    console.log(JSON.stringify({ mode: "dry-run", learning: [plan] }, null, 2));
    if (plan.action === "conflict") process.exitCode = 1;
  } catch {
    console.error("Invalid arguments or local snapshot. Use --learning-snapshot with a JSON file.");
    process.exitCode = 1;
  }
}
