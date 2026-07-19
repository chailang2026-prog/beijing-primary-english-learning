import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function importTypeScript(path) {
  const source = await readFile(path, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString("base64")}`);
}

test("拼写与朗读评分遵守100/90边界", async () => {
  const { spellingScore, readingScore } = await importTypeScript("app/learning-utils.ts");
  assert.equal(spellingScore(" Apple ", "apple"), 100);
  assert.ok(spellingScore("aple", "apple") < 100);
  assert.equal(readingScore("apple", "apple", null), 95);
  assert.ok(readingScore("apply", "apple", 0.99) <= 89);
  assert.equal(readingScore("", "apple", 0), null);
});

test("首批词库覆盖12册且字段完整", async () => {
  const { WORDS } = await importTypeScript("app/words.ts");
  assert.equal(WORDS.length, 144);
  assert.equal(new Set(WORDS.map((word) => `${word.grade}-${word.term}`)).size, 12);
  assert.ok(WORDS.every((word) => word.id && word.english && word.chinese && word.publicSources.length >= 2));
  assert.ok(WORDS.every((word) => word.reviewStatus === "pending"));
});

test("构建产物包含移动学习页核心文案", async () => {
  const assets = await readdir("dist/client/assets");
  const scripts = await Promise.all(assets.filter((file) => file.endsWith(".js")).map((file) => readFile(`dist/client/assets/${file}`, "utf8")));
  const bundle = scripts.join("\n");
  assert.match(bundle, /每天一点，单词发芽/);
  assert.match(bundle, /语音识别匹配分/);
  assert.match(bundle, /教材顺序/);
});

