import { CATALOG_HEADERS, LEARNING_HEADERS } from "../src/sheet-schema.ts";

export function learningRows() {
  const rows = Object.fromEntries(Object.entries(LEARNING_HEADERS).map(([name, headers]) => [name, [[...headers]]]));
  rows.Meta.push(["schema_version", 1]);
  return rows;
}

export function catalogRows() {
  const topicId = "structure.steel.sample";
  const sources = '["source-sample"]';
  const choices = '[{"id":"true","text":"正しい"},{"id":"false","text":"誤り"}]';
  const question = (version, stem, from, until, status) => [
    "question-sample", version, topicId, "true_false", stem, choices, "true", "テスト専用の解説",
    2, "", "", sources, from, until, status,
  ];
  const rows = {
    Meta: [["schema_version", 1], ["catalog_version", "fixture-1"]],
    Topics: [
      [topicId, "structure", "", "テスト専用トピック", "", "[]", 3, "published", 10],
      ["structure.steel.draft", "structure", "", "非公開のテスト用タイトル", "", "[]", 3, "draft", 20],
    ],
    Lessons: [
      ["lesson-sample", 1, topicId, "テスト専用教材", "合成データの本文", "", 3, sources, "published"],
      ["lesson-sample", 2, topicId, "非公開のテスト用教材", "合成データの下書き", "", 3, sources, "draft"],
    ],
    Questions: [
      question(1, "期限切れの合成問題", "", "2020-01-01", "published"),
      question(2, "テスト専用問題", "2020-01-01", "", "published"),
      question(3, "将来の合成問題", "2099-01-01", "", "published"),
      question(4, "非公開の合成問題", "", "", "draft"),
      question(5, "廃止した合成問題", "", "", "retired"),
    ],
    Sources: [
      ["source-sample", "テスト専用出典", "合成データ", "fixture", "", "2026-10-01T00:00:00Z"],
      ["source-unused", "非公開のテスト用出典", "合成データ", "fixture", ""],
    ],
  };
  return Object.fromEntries(Object.entries(CATALOG_HEADERS).map(([name, headers]) => [name, [[...headers], ...rows[name]]]));
}
