import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const output = resolve(root, "dist");
const publicFiles = {
  "/index.html": ["index.html", "text/html; charset=utf-8"],
  "/arcade.html": ["arcade.html", "text/html; charset=utf-8"],
  "/arcade.css": ["arcade.css", "text/css; charset=utf-8"],
  "/arcade.js": ["arcade.js", "text/javascript; charset=utf-8"],
  "/styles.css": ["styles.css", "text/css; charset=utf-8"],
  "/player-count.css": ["player-count.css", "text/css; charset=utf-8"],
  "/game.js": ["game.js", "text/javascript; charset=utf-8"],
  "/core.js": ["core.js", "text/javascript; charset=utf-8"],
  "/game-ads.js": ["game-ads.js", "text/javascript; charset=utf-8"],
  "/sdk.js": ["sdk.js", "text/javascript; charset=utf-8"],
  "/info.css": ["info.css", "text/css; charset=utf-8"],
  "/share.jpg": ["share.jpg", "image/jpeg"],
  "/favicon.svg": ["favicon.svg", "image/svg+xml"],
  "/ads.txt": ["ads.txt", "text/plain; charset=utf-8"],
  "/robots.txt": ["robots.txt", "text/plain; charset=utf-8"],
  "/sitemap.xml": ["sitemap.xml", "application/xml; charset=utf-8"],
  "/about.html": ["about.html", "text/html; charset=utf-8"],
  "/privacy.html": ["privacy.html", "text/html; charset=utf-8"],
  "/terms.html": ["terms.html", "text/html; charset=utf-8"],
  "/contact.html": ["contact.html", "text/html; charset=utf-8"]
};

await rm(output, { recursive: true, force: true });
await mkdir(resolve(output, "server"), { recursive: true });
await mkdir(resolve(output, ".openai"), { recursive: true });
const assets = {};
for (const [url, [filename, type]] of Object.entries(publicFiles)) {
  assets[url] = { type, body: await readFile(resolve(root, "public", filename), type === "image/jpeg" ? "base64" : "utf8") };
}
await writeFile(resolve(output, "server/assets.js"), `export default ${JSON.stringify(assets)};\n`);
await cp(resolve(root, "worker/index.js"), resolve(output, "server/index.js"));
await cp(resolve(root, "public/core.js"), resolve(output, "server/core.js"));
await cp(resolve(root, ".openai/hosting.json"), resolve(output, ".openai/hosting.json"));
await cp(resolve(root, "drizzle"), resolve(output, ".openai/drizzle"), { recursive: true });
console.log("Built multiplayer Worker artifact");
