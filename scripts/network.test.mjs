import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import worker from "../dist/server/index.js";

class D1Memory {
  constructor() { this.db = new DatabaseSync(":memory:"); }
  prepare(sql) {
    const database = this.db;
    let values = [];
    return {
      bind(...bound) { values = bound; return this; },
      async first() { return database.prepare(sql).get(...values); },
      async run() { const result = database.prepare(sql).run(...values); return { meta: { changes: Number(result.changes) } }; }
    };
  }
}

const call = async (env, path, method = "GET", body) => {
  const response = await worker.fetch(new Request(`https://game.test${path}`, { method, headers: body ? { "content-type": "application/json" } : {}, body: body && JSON.stringify(body) }), env);
  return { status: response.status, data: await response.json() };
};

test("two clients create, join, exchange authorized moves, and rematch", async () => {
  const DB = new D1Memory();
  DB.db.exec(await readFile(resolve(import.meta.dirname, "../drizzle/0000_rooms.sql"), "utf8"));
  const env = { DB };

  const created = await call(env, "/api/rooms", "POST", {});
  assert.equal(created.status, 201); assert.match(created.data.code, /^[A-HJ-NP-Z2-9]{6}$/); assert.equal(created.data.player, 0);
  const joined = await call(env, `/api/rooms/${created.data.code}/join`, "POST", {});
  assert.equal(joined.status, 200); assert.equal(joined.data.player, 1); assert.equal(joined.data.status, "active");

  const earlyGuest = await call(env, `/api/rooms/${created.data.code}/move`, "POST", { token: joined.data.token, index: 1, version: 0 });
  assert.equal(earlyGuest.status, 409);
  const hostMove = await call(env, `/api/rooms/${created.data.code}/move`, "POST", { token: created.data.token, index: 0, version: 0 });
  assert.equal(hostMove.status, 200); assert.equal(hostMove.data.current, 1); assert.deepEqual(hostMove.data.board[0], { owner: 0, count: 1 });
  const guestMove = await call(env, `/api/rooms/${created.data.code}/move`, "POST", { token: joined.data.token, index: 1, version: 1 });
  assert.equal(guestMove.status, 200); assert.equal(guestMove.data.current, 0); assert.equal(guestMove.data.version, 2);

  const forbidden = await call(env, `/api/rooms/${created.data.code}?token=wrong`);
  assert.equal(forbidden.status, 403);
  const synced = await call(env, `/api/rooms/${created.data.code}?token=${created.data.token}`);
  assert.equal(synced.status, 200); assert.equal(synced.data.version, 2); assert.equal("token" in synced.data, false);

  DB.db.prepare("UPDATE rooms SET status = 'finished', winner = 0 WHERE code = ?").run(created.data.code);
  const rematch = await call(env, `/api/rooms/${created.data.code}/rematch`, "POST", { token: joined.data.token, version: 2 });
  assert.equal(rematch.status, 200); assert.equal(rematch.data.status, "active"); assert.equal(rematch.data.version, 3); assert.deepEqual(rematch.data.moved, [false, false]);
});
