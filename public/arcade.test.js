import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("./arcade.js", import.meta.url), "utf8");
const ids = ["aguas", "keel", "rumble", "nitronight", "rogue-coast"];
const buttons = ids.map(id => ({
  dataset: { game: id },
  attributes: {},
  setAttribute(name, value) { this.attributes[name] = value; },
  addEventListener(name, callback) { this[name] = callback; }
}));
const frame = { hidden: true, addEventListener(name, callback) { this[name] = callback; } };
const title = { textContent: "" };
const status = { textContent: "" };
const placeholder = { hidden: false };
const details = { href: "" };
const elements = {
  "#arcade-frame": frame,
  "#arcade-game-title": title,
  "#arcade-status": status,
  "#arcade-placeholder": placeholder,
  "#arcade-open-link": details
};
const document = {
  querySelector: selector => elements[selector],
  querySelectorAll: selector => selector === ".arcade-card" ? buttons : []
};
runInNewContext(source, { document });

for (let index = 0; index < buttons.length; index += 1) {
  buttons[index].click();
  assert.equal(buttons[index].attributes["aria-pressed"], "true");
  assert.equal(frame.hidden, false);
  assert.equal(placeholder.hidden, true);
  assert.match(frame.src, /^https:\/\/html5\.gamemonetize\.co\/[a-z0-9]+\/$/);
  assert.equal(frame.title, `${title.textContent} game player`);
  assert.match(details.href, /^https:\/\/gamemonetize\.com\//);
}
assert.equal(buttons.filter(button => button.attributes["aria-pressed"] === "true").length, 1);
console.log("Arcade game selection checks passed");
