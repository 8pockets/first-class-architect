// Use the browser's scheduler with no learner data, across the whole chapter.
import { readFileSync } from "node:fs";
import "./static/study-session.js";

const items = JSON.parse(readFileSync(0, "utf8"));
const ordered = globalThis.ArchitectStudySession.newQuestionOrder(items);
process.stdout.write(JSON.stringify(ordered.map(({ itemId }) => itemId)));
