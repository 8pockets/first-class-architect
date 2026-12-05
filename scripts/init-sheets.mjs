import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { CATALOG_HEADERS, LEARNING_HEADERS, STEEL_HEADERS, japaneseSheetTitle } from "../worker/src/sheet-schema.ts";

export function planTabs(schema, snapshot = {}) {
  if (typeof snapshot !== "object" || snapshot === null || Array.isArray(snapshot)) {
    throw new Error("Snapshot must map each tab name to its rows");
  }
  return Object.entries(schema).map(([name, headers]) => {
    const localized = japaneseSheetTitle(name);
    const tab = Object.hasOwn(snapshot, localized) ? localized : name;
    if (!Object.hasOwn(snapshot, tab)) return { tab, action: "create", headers };
    const rows = snapshot[tab];
    if (!Array.isArray(rows) || rows.some((row) => !Array.isArray(row))) {
      return { tab, action: "conflict", headers };
    }
    if (!rows.length) return { tab, action: "initialize", headers };
    const actual = rows[0];
    const matches = actual.length === headers.length && headers.every((header, index) => actual[index] === header);
    return { tab, action: matches ? "keep" : "conflict", headers };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: {
      "catalog-snapshot": { type: "string" },
      "learning-snapshot": { type: "string" },
    } });
    const read = (path) => path === undefined ? undefined : JSON.parse(readFileSync(path, "utf8"));
    const catalog = planTabs(CATALOG_HEADERS, read(values["catalog-snapshot"]));
    const learning = planTabs({ ...LEARNING_HEADERS, ...STEEL_HEADERS }, read(values["learning-snapshot"]));
    console.log(JSON.stringify({ mode: "dry-run", catalog, learning }, null, 2));
    if ([...catalog, ...learning].some((tab) => tab.action === "conflict")) process.exitCode = 1;
  } catch {
    console.error("Invalid arguments or local snapshot. Use --catalog-snapshot and --learning-snapshot with JSON files.");
    process.exitCode = 1;
  }
}
