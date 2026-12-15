import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorker } from "../src/index.ts";
import { publicImages } from "../src/explanation-images.ts";
import { googleMock } from "./mock-google.mjs";

const questions = [
  { chapter: "steel", title: "鉄骨構造", questionId: "S-K6-A", itemId: "S-K6-A" },
  { chapter: "rc", title: "鉄筋コンクリート構造（RC造）", questionId: "RC-K7-B", itemId: "structure.rc.b" },
];
const headers = ["画像URL①", "出典記事URL①", "画像の着目点①", "画像URL②", "出典記事URL②", "画像の着目点②"];
const url = "https://example.test/beam.jpg";
const source = "http://example.test/article";
const first = { url, source: "", caption: "" };

test("uses M, accepts sparse slots and plain URLs, and drops ambiguous or unpublished rows", () => {
  const ids = [["問題ID"], ["RC-K7-B"], ["not-published"], ["S-K6-A"], [], ["RC-K7-B"]];
  const data = [headers, [url], [url], ["", "", "", url], [], [url]];
  assert.deepEqual({ ...publicImages(questions, ids, data) }, { "S-K6-A": [first] });
  assert.throws(() => publicImages(questions, [["理解メモ"]], data));
  assert.throws(() => publicImages(questions, ids, [["理解メモ", ...headers.slice(1)]]));
});

test("omits credentials, active URLs, HTTP images and formulas", () => {
  const ids = [["問題ID"], ["S-K6-A"]];
  for (const value of [source, "javascript:alert(1)", "data:image/webp;base64,123", "https://a:b@site.test/x", "=N2"]) {
    assert.equal(Object.keys(publicImages(questions, ids, [headers, [value]])).length, 0);
  }
  const data = [headers, [url, "=N2", " =N2", url, "javascript:alert(1)", "=N3"]];
  assert.deepEqual(publicImages(questions, ids, data)["S-K6-A"], [first, first]);
});

test("guest route reads only published chapter M and R:W and never trusts request parameters", async () => {
  const google = await googleMock({ imageRows: {
    RC造の問題一覧: [["S-K6-A", url], ["RC-K7-B", url, source, " 梁端 ", url]],
  } });
  const env = { ...google.env, ASSETS: { fetch: () => Response.json(questions) } };
  const worker = createWorker(google.fetch);
  const get = (chapter, method = "GET") => worker.fetch(new Request(
    "https://site.test/api/v1/explanation-images/" + chapter, { method }), env);
  assert.equal((await get("rc", "POST")).status, 405);
  assert.equal((await get("unknown")).status, 404);
  assert.equal((await get("rc%21N1")).status, 404);
  assert.equal(google.counters.token, 0);
  const response = await get("rc?ranges=N1&title=private");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=300");
  assert.equal(response.headers.has("Set-Cookie"), false);
  const { images, expiresAt } = await response.json();
  assert.deepEqual(images, { "structure.rc.b": [{ url, source, caption: "梁端" }, first] });
  assert.ok(expiresAt > Date.now());
  assert.equal(google.counters.jwks, 0);
  assert.equal(google.writes.length, 0);
});
