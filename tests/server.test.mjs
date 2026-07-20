import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import test from "node:test";
import serverModule from "../server.cjs";

const { createStaticServer, resolvePort } = serverModule;

async function withServer(run) {
  const server = createStaticServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

test("优先读取veFaaS端口并兼容通用PORT", () => {
  assert.equal(resolvePort({ _FAAS_RUNTIME_PORT: "5000", PORT: "4173" }), 5000);
  assert.equal(resolvePort({ PORT: "4173" }), 4173);
  assert.equal(resolvePort({}), 5000);
  assert.throws(() => resolvePort({ _FAAS_RUNTIME_PORT: "invalid" }));
});

test("静态服务提供首页、健康检查和单页应用回退", async () => {
  await withServer(async (origin) => {
    const home = await fetch(origin);
    assert.equal(home.status, 200);
    assert.match(home.headers.get("content-type"), /text\/html/);
    assert.match(await home.text(), /<div id="root"><\/div>/);

    const health = await fetch(`${origin}/healthz`);
    assert.equal(health.status, 200);
    assert.equal(await health.text(), "ok");

    const fallback = await fetch(`${origin}/today/unknown-path`);
    assert.equal(fallback.status, 200);
    assert.match(await fallback.text(), /<div id="root"><\/div>/);

    const post = await fetch(origin, { method: "POST" });
    assert.equal(post.status, 405);
  });
});

test("构建资源可访问并使用长期缓存", async () => {
  const asset = (await readdir("dist/assets")).find((file) => file.endsWith(".js"));
  assert.ok(asset);
  await withServer(async (origin) => {
    const response = await fetch(`${origin}/assets/${asset}`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /javascript/);
    assert.match(response.headers.get("cache-control"), /immutable/);
  });
});
