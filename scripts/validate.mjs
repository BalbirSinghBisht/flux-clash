import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const worker = await import(pathToFileURL(resolve(import.meta.dirname, "../dist/server/index.js")));
assert.equal(typeof worker.default?.fetch, "function");
assert.equal(worker.normalizeCode(" ab2cd9 "), "AB2CD9");
assert.equal(worker.validCode("AB2CD9"), true);
assert.equal(worker.validCode("ABC1O0"), false);
const page = await worker.default.fetch(new Request("https://example.test/"), {});
assert.equal(page.status, 200);
const pageText = await page.text();
assert.match(pageText, /Join Code/);
assert.match(pageText, /id="leave-button"/);
assert.match(pageText, /href="privacy\.html"/);
assert.match(pageText, /href="arcade\.html">Arcade/);
const arcade = await worker.default.fetch(new Request("https://example.test/arcade.html"), {});
assert.equal(arcade.status, 200);
const arcadeText = await arcade.text();
assert.match(arcadeText, /Aguas! Crazy Traffic/);
assert.match(arcadeText, /id="arcade-frame"/);
const arcadeScript = await worker.default.fetch(new Request("https://example.test/arcade.js"), {});
assert.equal(arcadeScript.status, 200);
assert.match(await arcadeScript.text(), /html5\.gamemonetize\.co/);
const pickerStyles = await worker.default.fetch(new Request("https://example.test/player-count.css"), {});
assert.equal(pickerStyles.status, 200);
assert.equal(pickerStyles.headers.get("cache-control"), "no-cache");
assert.match(await pickerStyles.text(), /player-count-options/);
for (const path of ["/about.html", "/privacy.html", "/terms.html", "/contact.html"]) {
  const response = await worker.default.fetch(new Request(`https://example.test${path}`), {});
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^text\/html/);
  assert.match(await response.text(), /<main id="content">/);
}
const ads = await worker.default.fetch(new Request("https://example.test/ads.txt"), {});
assert.deepEqual((await ads.text()).split(/\r?\n/).filter(line => line && !line.startsWith("#")), [
  "google.com, pub-4049662098933376, DIRECT, f08c47fec0942fa0",
  "google.com, pub-5519830896693885, DIRECT, f08c47fec0942fa0",
  "google.com, pub-4764333688337558, DIRECT, f08c47fec0942fa0",
]);
const robots = await worker.default.fetch(new Request("https://example.test/robots.txt"), {});
const robotsText = await robots.text();
assert.match(robotsText, /User-agent: \*\s+Allow: \//);
assert.ok(robotsText.includes("Sitemap: https://flux-clash.vercel.app/sitemap.xml"));
const sitemap = await worker.default.fetch(new Request("https://example.test/sitemap.xml"), {});
assert.equal(sitemap.status, 200);
assert.match(sitemap.headers.get("content-type"), /^application\/xml/);
const sitemapText = await sitemap.text();
assert.ok(sitemapText.includes("<loc>https://flux-clash.vercel.app/</loc>"));
assert.ok(sitemapText.includes("<loc>https://flux-clash.vercel.app/arcade.html</loc>"));
const preview = await worker.default.fetch(new Request("https://example.test/share.jpg"), {});
assert.equal(preview.headers.get("content-type"), "image/jpeg");
assert.deepEqual(new Uint8Array(await preview.arrayBuffer()).slice(0, 2), Uint8Array.of(255, 216));
const missing = await worker.default.fetch(new Request("https://example.test/missing"), {});
assert.equal(missing.status, 404);
console.log("Worker artifact and room-code boundary checks passed");
