// Run with node server.mjs. Only public site files and the keyless model are served.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { complete } from "./demo-model.mjs";

const read = path => readFile(new URL(path, import.meta.url));
const manifest = JSON.parse(await read("agent-manifest.json"));
const endpoint = new URL(manifest.llm_router.base_url, "http://localhost/").pathname + "/chat/completions";
const types = { js: "text/javascript", mjs: "text/javascript", html: "text/html", css: "text/css",
  json: "application/json", hocon: "text/plain", ico: "image/x-icon" };
const files = new Set(["index.html","script.js","calc-core.js","demo-model.mjs","site-actions.js",
  "supplier.js","styles.css","favicon.ico","agent-manifest.json","agent-mcp.json","links.json","voltagent.hocon","voltagent.network.json"]);
createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS, POST");
  res.setHeader("Cache-Control", "no-store");
  const fail = code => res.writeHead(code).end();
  try {
    const path = new URL(req.url, "http://localhost").pathname;
    if (req.method === "OPTIONS") return fail(204);
    if (path === endpoint) {
      if (req.method !== "POST" || req.headers.authorization) return fail(403);
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 512000) return fail(413);
      }
      const result = complete(JSON.parse(body));
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify(result));
    }
    if (!["GET","HEAD"].includes(req.method)) return fail(405);
    const file = path.slice(1) || "index.html";
    if (!files.has(file) && !/^(runtime|bridge|\.well-known)\/[\w./-]+$/.test(file)) return fail(404);
    if (file === "agent-manifest.json") res.setHeader("X-VoltAgent-Demo", "1");
    res.setHeader("Content-Type", types[file.split(".").pop()] || "text/plain");
    res.end(await read(file));
  } catch (error) {
    fail(error.code === "ENOENT" ? 404 : 400);
  }
}).listen(Number(process.env.PORT || 8081), process.env.HOST || "127.0.0.1", function () {
  console.log("VoltAgent listening on port " + this.address().port);
});
