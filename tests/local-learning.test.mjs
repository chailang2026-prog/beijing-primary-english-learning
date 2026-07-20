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

test("每日计划顺序循环且同日不重复", async () => {
  const learning = await importTypeScript("src/local-learning.ts");
  const state = learning.createInitialState("2026-07-20T00:00:00.000Z");
  const words = Array.from({ length: 12 }, (_, index) => ({ id: `w${index + 1}`, grade: 1, term: "上", unit: Math.floor(index / 3) + 1, lessonOrder: index + 1 }));
  const setup = learning.applySettings(state, { grade: 1, term: "上", dailyCount: 10 }, "2026-07-20", words, "2026-07-20T01:00:00.000Z").state;
  assert.deepEqual(setup.plans["2026-07-20"].wordIds, words.slice(0, 10).map((word) => word.id));
  let completed = setup;
  for (const id of setup.plans["2026-07-20"].wordIds) completed = learning.recordSpellingAttempt(completed, "2026-07-20", id, 100, words, "2026-07-20T02:00:00.000Z");
  const next = learning.ensurePlanForDate(completed, "2026-07-21", words);
  assert.deepEqual(next.plans["2026-07-21"].wordIds.slice(0, 4), ["w11", "w12", "w1", "w2"]);
  assert.equal(new Set(next.plans["2026-07-21"].wordIds).size, 10);
});

test("开始练习前更新今日计划，开始后设置仅作用于未来", async () => {
  const learning = await importTypeScript("src/local-learning.ts");
  const words = Array.from({ length: 12 }, (_, index) => ({ id: `w${index + 1}`, grade: 1, term: "上", unit: 1, lessonOrder: index + 1 }));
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

test("全部100分后只打卡一次并生成鼓励文案", async () => {
  const learning = await importTypeScript("src/local-learning.ts");
  const words = Array.from({ length: 5 }, (_, index) => ({ id: `w${index + 1}`, grade: 1, term: "上", unit: 1, lessonOrder: index + 1 }));
  let state = learning.applySettings(learning.createInitialState(), { grade: 1, term: "上", dailyCount: 5 }, "2026-07-20", words).state;
  state = learning.recordSpellingAttempt(state, "2026-07-20", "w1", 99, words);
  assert.equal(Object.keys(state.checkins).length, 0);
  for (const word of words) state = learning.recordSpellingAttempt(state, "2026-07-20", word.id, 100, words, "2026-07-20T03:00:00.000Z");
  assert.equal(Object.keys(state.checkins).length, 1);
  assert.equal(learning.encouragementFor(state, "2026-07-20").headline, "第一颗小芽长出来了！");
  const repeated = learning.recordSpellingAttempt(state, "2026-07-20", "w1", 100, words);
  assert.equal(Object.keys(repeated.checkins).length, 1);
});

test("版本化本机数据能够恢复，损坏数据会被拒绝", async () => {
  const learning = await importTypeScript("src/local-learning.ts");
  const state = learning.createInitialState("2026-07-20T00:00:00.000Z");
  assert.deepEqual(learning.parseStoredState(JSON.stringify(state)), state);
  assert.throws(() => learning.parseStoredState('{"version":1}'));
});

test("静态构建包含入口和核心文案且不依赖API", async () => {
  const html = await readFile("dist/index.html", "utf8");
  const manifest = await import("node:fs/promises").then(({ readdir }) => readdir("dist/assets"));
  const scripts = await Promise.all(manifest.filter((file) => file.endsWith(".js")).map((file) => readFile(`dist/assets/${file}`, "utf8")));
  const bundle = scripts.join("\n");
  assert.match(html, /<div id="root"><\/div>/);
  assert.match(bundle, /每天一点/);
  assert.match(bundle, /本机已保存/);
  assert.doesNotMatch(bundle, /\/api\//);
});
