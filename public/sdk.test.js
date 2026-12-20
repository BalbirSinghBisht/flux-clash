import test from "node:test";
import assert from "node:assert/strict";
import { isCrazyGamesHost } from "./sdk.js";

test("CrazyGames SDK loads only on CrazyGames hosts", () => {
  assert.equal(isCrazyGamesHost("crazygames.com"), true);
  assert.equal(isCrazyGamesHost("games.crazygames.com"), true);
  assert.equal(isCrazyGamesHost("flux-clash.vercel.app"), false);
  assert.equal(isCrazyGamesHost("crazygames.com.example.org"), false);
});
