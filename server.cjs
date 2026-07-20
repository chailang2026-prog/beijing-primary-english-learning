const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const DEFAULT_PORT = 5000;
const DEFAULT_HOST = "0.0.0.0";
const DIST_DIR = path.join(__dirname, "dist");

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function resolvePort(environment = process.env) {
  const raw = environment._FAAS_RUNTIME_PORT || environment.PORT || String(DEFAULT_PORT);
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid server port: ${raw}`);
  }
  return port;
}

function cacheControl(filePath) {
  if (path.basename(filePath) === "index.html") return "no-cache";
  if (filePath.includes(`${path.sep}assets${path.sep}`)) return "public, max-age=31536000, immutable";
  return "public, max-age=3600";
}

function sendFile(request, response, filePath, method) {
  const extension = path.extname(filePath).toLowerCase();
  response.writeHead(200, {
    "Cache-Control": cacheControl(filePath),
    "Content-Type": MIME_TYPES[extension] || "application/octet-stream",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Content-Type-Options": "nosniff",
  });
  if (method === "HEAD") {
    response.end();
    return;
  }
  const stream = fs.createReadStream(filePath);
  stream.on("error", () => {
    if (!response.headersSent) response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Internal Server Error");
  });
  stream.pipe(response);
}

function createStaticServer(rootDir = DIST_DIR) {
  const resolvedRoot = path.resolve(rootDir);
  const rootPrefix = `${resolvedRoot}${path.sep}`;
  const indexFile = path.join(resolvedRoot, "index.html");

  return http.createServer((request, response) => {
    const method = request.method || "GET";
    if (method !== "GET" && method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD", "Content-Type": "text/plain; charset=utf-8" });
      response.end("Method Not Allowed");
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url || "/", "http://localhost").pathname);
    } catch {
      response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Bad Request");
      return;
    }

    if (pathname === "/healthz") {
      response.writeHead(200, { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" });
      response.end(method === "HEAD" ? undefined : "ok");
      return;
    }

    const relativePath = pathname.replace(/^\/+/, "") || "index.html";
    let filePath = path.resolve(resolvedRoot, relativePath);
    if (filePath !== resolvedRoot && !filePath.startsWith(rootPrefix)) {
      response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Forbidden");
      return;
    }

    try {
      const stat = fs.statSync(filePath);
      if (stat.isDirectory()) filePath = path.join(filePath, "index.html");
      if (fs.statSync(filePath).isFile()) {
        sendFile(request, response, filePath, method);
        return;
      }
    } catch {
      // A missing static path falls back to index.html for client-side navigation.
    }

    if (fs.existsSync(indexFile)) {
      sendFile(request, response, indexFile, method);
      return;
    }
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not Found");
  });
}

function startServer() {
  if (!fs.existsSync(path.join(DIST_DIR, "index.html"))) {
    throw new Error("dist/index.html is missing. Run npm run build before starting the server.");
  }
  const port = resolvePort();
  const server = createStaticServer();
  server.on("error", (error) => {
    console.error("Static server failed:", error);
    process.exitCode = 1;
  });
  server.listen(port, DEFAULT_HOST, () => {
    console.log(`词芽静态服务已启动：http://${DEFAULT_HOST}:${port}`);
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  return server;
}

if (require.main === module) {
  try {
    startServer();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}

module.exports = { createStaticServer, resolvePort, startServer };
