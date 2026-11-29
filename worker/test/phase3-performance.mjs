import assert from "node:assert/strict";
import { dailyPlan, deriveLearning } from "../../principle_catalog/static/adaptive-learning.js";
import { parseCatalog, publishedCatalog } from "../src/catalog.ts";
import { materializeAttempts, materializeLessonEvents, materializeState, parseLearningRows } from "../src/learning-data.ts";
import { catalogRows, learningRows } from "./fixture.mjs";
import { googleMock } from "./mock-google.mjs";
import { startMockRuntime } from "./mock-runtime.mjs";

const now = new Date();
const rows = catalogRows();
const { Topics, Questions } = rows;
const topics = Array.from({ length: 24 }, (_, i) => `structure.steel.fixture-${i}`);
const questions = Array.from({ length: 311 }, (_, i) => `question-fixture-${i}`);
const resources = Questions[2];
Topics.push(...topics.map((id, i) => [id, "structure", "", `合成トピック ${i}`, "", "[]", 3, "published", i + 20]));
Questions.push(...questions.map((id, i) => [id, 1, topics[i % topics.length], ...resources.slice(3)]));
const catalog = publishedCatalog(parseCatalog(rows), now);
const data = learningRows();
const count = 10_000;
for (let i = 0; i < count; i++) {
  const questionIndex = i % questions.length;
  const id = `a4105c42-1a29-40b6-9df9-${i.toString(16).padStart(12, "0")}`;
  const answeredAt = new Date(now.getTime() - i * 90_000 - 500).toISOString();
  const receivedAt = new Date(now.getTime() - i * 90_000).toISOString();
  const isCorrect = i % 3 !== 0;
  data.Attempts.push([id, "owner", questions[questionIndex], 1, topics[questionIndex % topics.length], "practice",
    isCorrect ? "true" : "false", "true", isCorrect, ["certain", "unsure", "guess"][i % 3], 10_000 + i * 15, answeredAt, receivedAt]);
}
assert.equal(catalog.questions.length, 312);
const tabs = Object.keys(data);
const sheetJson = JSON.stringify({ valueRanges: tabs.map((name) => ({ values: data[name] })) });
const median = (values) => Number([...values].sort((a, b) => a - b)[Math.floor(values.length / 2)].toFixed(2));

const cpu = { state: [], dailyPlan: [] };
for (let i = 0; i < 24; i++) {
  const endpoint = i % 2 === 0 ? "state" : "dailyPlan";
  const start = process.cpuUsage();
  const wire = JSON.parse(sheetJson);
  const learning = parseLearningRows(Object.fromEntries(tabs.map((name, index) => [name, wire.valueRanges[index].values])));
  let response;
  if (endpoint === "state") {
    const state = materializeState(learning, now);
    const { mastery, reviewQueue, activity } = deriveLearning(catalog, state.attempts, now.getTime());
    response = JSON.stringify({ ...state, mastery, reviewQueue, activity });
    assert.equal(state.attempts.length, count);
  } else {
    const progress = deriveLearning(catalog, materializeAttempts(learning), now.getTime());
    const plan = dailyPlan(catalog, progress, materializeLessonEvents(learning), 30);
    response = JSON.stringify(plan);
    assert.ok(plan.estimatedMinutes <= 30);
  }
  const used = process.cpuUsage(start);
  assert.ok(response.length > 10);
  if (i >= 6) cpu[endpoint].push((used.user + used.system) / 1000);
}

const google = await googleMock({ rows, learning: data });
const token = await google.sign();
let learningReads = 0;
const upstream = google.upstream;
google.upstream = (request) => {
  if (new URL(request.url).pathname.endsWith("/fixture-learning/values:batchGet")) learningReads++;
  return upstream(request);
};
const runtime = startMockRuntime(google);
const workerd = {};
try {
  for (const endpoint of ["state", "daily-plan?minutes=30"]) {
    const samples = [];
    for (let i = 0; i < 4; i++) {
      const start = performance.now();
      const response = await runtime.dispatchFetch(`http://localhost/api/v1/${endpoint}`, { headers: { Authorization: `Bearer ${token}` } });
      assert.equal(response.status, 200);
      const result = await response.json();
      samples.push(performance.now() - start);
      if (endpoint === "state") assert.equal(result.attempts.length, count);
      else assert.equal(result.minutes, 30);
    }
    workerd[endpoint] = { firstMs: Number(samples[0].toFixed(2)), warmMedianMs: median(samples.slice(1)) };
  }
  assert.equal(learningReads, 8);
  assert.equal(google.counters.sheets, 1);
  console.log(JSON.stringify({
    attempts: count, publishedQuestions: catalog.questions.length, sheetBytes: Buffer.byteLength(sheetJson),
    nodeCpuMedianMs: { state: median(cpu.state), dailyPlan: median(cpu.dailyPlan) },
    workerdWall: workerd, learningBatchGet: learningReads, catalogBatchGet: google.counters.sheets,
  }, null, 2));
} finally {
  await runtime.dispose();
}
