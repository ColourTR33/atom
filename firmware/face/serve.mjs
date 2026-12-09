// Tiny static server so the preview's ES module loads over HTTP
// (browsers block module imports from file://). No dependencies.
//   node firmware/face/serve.mjs  ->  open the printed URL
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url)); // firmware/face
const TYPES = { ".html":"text/html; charset=utf-8", ".mjs":"text/javascript",
  ".js":"text/javascript", ".css":"text/css", ".json":"application/json" };

const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    if (p === "/") p = "/preview/companion.html";
    const file = normalize(join(ROOT, p));
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end("forbidden"); }
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404); res.end("not found");
  }
});

const port = Number(process.env.PORT) || 8173;
server.listen(port, () => console.log(`Atom companion face preview: http://localhost:${port}/`));