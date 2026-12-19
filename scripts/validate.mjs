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
assert.match(await page.text(), /Join Code/);
const missing = await worker.default.fetch(new Request("https://example.test/missing"), {});
assert.equal(missing.status, 404);
console.log("Worker artifact and room-code boundary checks passed");
