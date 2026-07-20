import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function importTypeScript(path) {
  const source = await readFile(path, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString("base64")}`);
}

function sampleWords(count = 24) {
  return Array.from({ length: count }, (_, index) => ({
    id: `w${index + 1}`,
    grade: 1,
    term: "上",
    unit: Math.floor(index / 3) + 1,
    lessonOrder: index + 1,
  }));
}

async function completedFirstDay(learning, words, dailyCount = 5) {
  let state = learning.applySettings(
    learning.createInitialState("2026-07-20T00:00:00.000Z"),
    { grade: 1, term: "上", dailyCount },
    "2026-07-20",
    words,
    "2026-07-20T01:00:00.000Z",
  ).state;
  for (const id of state.plans["2026-07-20"].wordIds) {
    state = learning.recordSpellingAttempt(state, "2026-07-20", id, 100, words, "2026-07-20T02:00:00.000Z");
  }
  return state;
}

test("拼写评分只允许完全正确达到100分", async () => {
  const { spellingScore } = await importTypeScript("src/learning-utils.ts");
  assert.equal(spellingScore(" Apple ", "apple"), 100);
  assert.ok(spellingScore("aple", "apple") < 100);
});

test("首批词库覆盖12册且字段完整", async () => {
  const { WORDS } = await importTypeScript("src/words.ts");
  assert.equal(WORDS.length, 144);
  assert.equal(new Set(WORDS.map((word) => `${word.grade}-${word.term}`)).size, 12);
  assert.ok(WORDS.every((word) => word.id && word.english && word.chinese && word.publicSources.length >= 2));
  assert.ok(WORDS.every((word) => word.reviewStatus === "pending"));
});

test("每日计划先完成尚未掌握的词，一册完成后再循环", async () => {
  const learning = await importTypeScript("src/local-learning.ts");
  const words = sampleWords(12);
  let state = await completedFirstDay(learning, words, 10);
  state = learning.ensurePlanForDate(state, "2026-07-21", words, "2026-07-21T01:00:00.000Z");
  assert.deepEqual(state.plans["2026-07-21"].wordIds, ["w11", "w12"]);
  for (const id of ["w11", "w12"]) state = learning.recordSpellingAttempt(state, "2026-07-21", id, 100, words);
  for (const id of state.reviewPlans["2026-07-21"].wordIds) state = learning.recordReviewAttempt(state, "2026-07-21", id, 100, words);
  state = learning.ensurePlanForDate(state, "2026-07-22", words);
  assert.equal(state.plans["2026-07-22"].wordIds.length, 10);
  assert.equal(new Set(state.plans["2026-07-22"].wordIds).size, 10);
});

test("开始抽查或默写前可以更新今日计划，开始后设置仅作用于未来", async () => {
  const learning = await importTypeScript("src/local-learning.ts");
  const words = sampleWords(12);
  let state = learning.applySettings(learning.createInitialState(), { grade: 1, term: "上", dailyCount: 5 }, "2026-07-20", words).state;
  const changed = learning.applySettings(state, { grade: 1, term: "上", dailyCount: 3 }, "2026-07-20", words);
  assert.equal(changed.appliesToday, true);
  assert.equal(changed.state.plans["2026-07-20"].wordIds.length, 3);
  state = learning.recordSpellingAttempt(changed.state, "2026-07-20", "w1", 40, words);
  const locked = learning.applySettings(state, { grade: 1, term: "上", dailyCount: 8 }, "2026-07-20", words);
  assert.equal(locked.appliesToday, false);
  assert.equal(locked.state.plans["2026-07-20"].wordIds.length, 3);
  assert.equal(locked.state.settings.dailyCount, 8);
});

test("历史抽查数量按累计完成天数阶梯增长且上限为10", async () => {
  const learning = await importTypeScript("src/local-learning.ts");
  assert.deepEqual([0, 1, 2, 3, 5, 6, 12, 13, 40].map(learning.reviewQuotaForCompletedDays), [0, 3, 3, 5, 5, 8, 8, 10, 10]);
});

test("历史抽查排除当天词汇，写错后第二天优先复习", async () => {
  const learning = await importTypeScript("src/local-learning.ts");
  const words = sampleWords(16);
  let state = await completedFirstDay(learning, words, 5);
  state = learning.ensurePlanForDate(state, "2026-07-21", words, "2026-07-21T01:00:00.000Z");
  const review = state.reviewPlans["2026-07-21"];
  assert.equal(review.wordIds.length, 3);
  assert.ok(review.wordIds.every((id) => !state.plans["2026-07-21"].wordIds.includes(id)));
  const first = review.wordIds[0];
  state = learning.recordReviewAttempt(state, "2026-07-21", first, 60, words);
  state = learning.recordReviewAttempt(state, "2026-07-21", first, 100, words);
  assert.equal(state.mastery[first].nextReviewDate, "2026-07-22");
  assert.equal(state.mastery[first].priority, true);
});

test("历史抽查和今日计划都完成后才按实际日期打卡", async () => {
  const learning = await importTypeScript("src/local-learning.ts");
  const words = sampleWords(16);
  let state = await completedFirstDay(learning, words, 5);
  state = learning.ensurePlanForDate(state, "2026-07-21", words);
  for (const id of state.plans["2026-07-21"].wordIds) state = learning.recordSpellingAttempt(state, "2026-07-21", id, 100, words);
  assert.equal(state.checkins["2026-07-21"], undefined);
  for (const id of state.reviewPlans["2026-07-21"].wordIds) state = learning.recordReviewAttempt(state, "2026-07-21", id, 100, words);
  assert.ok(state.checkins["2026-07-21"]);
  assert.equal(state.checkins["2026-07-21"].reviewWordCount, 3);
});

test("今日加练最多10词、推进教材进度但不预支未来打卡", async () => {
  const learning = await importTypeScript("src/local-learning.ts");
  const words = sampleWords(24);
  let state = await completedFirstDay(learning, words, 5);
  let created = learning.startExtraPlan(state, "2026-07-20", words);
  state = created.state;
  assert.equal(state.extraPlans["2026-07-20"][0].wordIds.length, 5);
  for (const id of state.extraPlans["2026-07-20"][0].wordIds) state = learning.recordExtraAttempt(state, "2026-07-20", created.planId, id, 100, words);
  created = learning.startExtraPlan(state, "2026-07-20", words);
  state = created.state;
  for (const id of state.extraPlans["2026-07-20"][1].wordIds) state = learning.recordExtraAttempt(state, "2026-07-20", created.planId, id, 100, words);
  assert.equal(learning.extraPassedCount(state, "2026-07-20"), 10);
  assert.equal(learning.startExtraPlan(state, "2026-07-20", words).planId, null);
  assert.equal(Object.keys(state.checkins).length, 1);
  assert.equal(state.checkins["2026-07-21"], undefined);
  state = learning.ensurePlanForDate(state, "2026-07-21", words);
  assert.deepEqual(state.plans["2026-07-21"].wordIds, ["w16", "w17", "w18", "w19", "w20"]);
});

test("全部100分后只打卡一次并生成包含加练数量的鼓励文案", async () => {
  const learning = await importTypeScript("src/local-learning.ts");
  const words = sampleWords(10);
  let state = learning.applySettings(learning.createInitialState(), { grade: 1, term: "上", dailyCount: 5 }, "2026-07-20", words).state;
  state = learning.recordSpellingAttempt(state, "2026-07-20", "w1", 99, words);
  assert.equal(Object.keys(state.checkins).length, 0);
  for (const id of state.plans["2026-07-20"].wordIds) state = learning.recordSpellingAttempt(state, "2026-07-20", id, 100, words);
  const created = learning.startExtraPlan(state, "2026-07-20", words);
  state = created.state;
  state = learning.recordExtraAttempt(state, "2026-07-20", created.planId, "w6", 100, words);
  assert.equal(Object.keys(state.checkins).length, 1);
  assert.match(learning.encouragementFor(state, "2026-07-20").detail, /其中加练 1 个/);
});

test("旧版记录可自动迁移到新版且损坏数据会被拒绝", async () => {
  const learning = await importTypeScript("src/local-learning.ts");
  const legacy = {
    version: 2,
    settings: { grade: 1, term: "上", dailyCount: 5 },
    cursors: { "1-上": 1 },
    plans: {
      "2026-07-20": {
        date: "2026-07-20", grade: 1, term: "上", count: 1, wordIds: ["w1"],
        startedAt: "2026-07-20T01:00:00.000Z", completedAt: "2026-07-20T02:00:00.000Z",
        progress: { w1: { attempts: 1, bestScore: 100, passed: true } },
      },
    },
    checkins: { "2026-07-20": { date: "2026-07-20", completedAt: "2026-07-20T02:00:00.000Z", wordCount: 1 } },
    updatedAt: "2026-07-20T02:00:00.000Z",
  };
  const migrated = learning.parseStoredState(JSON.stringify(legacy));
  assert.equal(migrated.version, 3);
  assert.equal(migrated.mastery.w1.nextReviewDate, "2026-07-21");
  assert.equal(migrated.checkins["2026-07-20"].reviewWordCount, 0);
  assert.throws(() => learning.parseStoredState('{"version":3}'));
});

test("静态构建包含新功能文案且不依赖API", async () => {
  const html = await readFile("dist/index.html", "utf8");
  const manifest = await import("node:fs/promises").then(({ readdir }) => readdir("dist/assets"));
  const scripts = await Promise.all(manifest.filter((file) => file.endsWith(".js")).map((file) => readFile(`dist/assets/${file}`, "utf8")));
  const bundle = scripts.join("\n");
  assert.match(html, /<div id="root"><\/div>/);
  assert.match(bundle, /历史抽查/);
  assert.match(bundle, /今日加练/);
  assert.match(bundle, /全部词汇/);
  assert.match(bundle, /本机已保存/);
  assert.doesNotMatch(bundle, /\/api\//);
});
