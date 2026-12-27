import { chapterSubject, sheetId } from "./subjects.ts";
import { SheetsError, type SheetsClient } from "./sheets.ts";

const TTL_SECONDS = 300;
const HEADERS = ["画像URL①", "出典記事URL①", "画像の着目点①", "画像URL②", "出典記事URL②", "画像の着目点②"];
type Question = { chapter: string; title: string; questionId: string | null; itemId: string };
type Illustration = { url: string; source: string; caption: string };

function webUrl(value: unknown, allowHttp = false) {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value.trim())) return "";
  try {
    const url = new URL(value);
    if (url.username || url.password || (!allowHttp && url.protocol !== "https:")) return "";
    return url.href;
  } catch {
    return "";
  }
}

// Only literal values of the six public cells can leave the private workbook.
// Require exact headers and an unambiguous match to a published question.
export function publicImages(questions: Question[], ids: unknown, rows: unknown) {
  if (!Array.isArray(ids) || !Array.isArray(rows) || ids[0]?.[0] !== "問題ID"
      || !HEADERS.every((label, i) => rows[0]?.[i] === label)) throw new SheetsError(502);
  const byId = new Map(questions.map(q => [q.questionId, q.itemId]));
  const seen = new Set<string>();
  const images: Record<string, Illustration[]> = Object.create(null);
  for (let i = 1; i < ids.length; i++) {
    const id = ids[i]?.[0];
    const item = typeof id === "string" && byId.get(id);
    if (!item) continue;
    if (seen.has(item)) {
      delete images[item];
      continue;
    }
    seen.add(item);
    const cells = rows[i];
    if (!Array.isArray(cells)) continue;
    const entries = [];
    for (const start of [0, 3]) {
      const url = webUrl(cells[start]);
      if (!url) continue;
      const source = webUrl(cells[start + 1], true);
      const note = cells[start + 2];
      const caption = typeof note === "string" && !note.trim().startsWith("=") ? note.trim() : "";
      entries.push({ url, source, caption });
    }
    if (entries.length) images[item] = entries;
  }
  return images;
}

export async function explanationImages(
  env: Env, sheets: SheetsClient, origin: string, chapter: string, ctx?: ExecutionContext,
) {
  const key = new Request(new URL("/api/v1/explanation-images/" + chapter, origin));
  const cache = typeof caches === "undefined" ? undefined : caches.default;
  const hit = await cache?.match(key);
  if (hit) return hit;
  const asset = await env.ASSETS.fetch(new URL("/assets/review-items.json", origin));
  if (!asset.ok) throw new SheetsError(502);
  const questions = (await asset.json<Question[]>()).filter(q => q.chapter === chapter && q.questionId);
  if (!questions.length) return null;
  const title = (chapter === "rc" ? "RC造" : questions[0].title) + "の問題一覧";
  const [ids, rows] = await sheets.explanationImageRows(
    env.GOOGLE_SERVICE_ACCOUNT_JSON, sheetId(env, chapterSubject(chapter)), title,
  );
  const images = publicImages(questions, ids.values, rows.values);
  const expiresAt = Date.now() + TTL_SECONDS * 1000;
  const response = Response.json({ images, expiresAt }, {
    headers: { "Cache-Control": `public, max-age=${TTL_SECONDS}` },
  });
  if (cache && ctx) ctx.waitUntil(cache.put(key, response.clone()).catch(() => console.warn("Image cache unavailable")));
  return response;
}
