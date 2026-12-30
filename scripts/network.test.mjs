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
  return { response, status: response.status, data: await response.json() };
};

const makeEnv = async () => {
  const DB = new D1Memory();
  DB.db.exec(await readFile(resolve(import.meta.dirname, "../drizzle/0000_rooms.sql"), "utf8"));
  DB.db.exec((await readFile(resolve(import.meta.dirname, "../drizzle/0001_room_capacity.sql"), "utf8")).replaceAll("--> statement-breakpoint", ""));
  return { DB };
};

test("rooms start only when their selected 2–4 player capacity is full", async () => {
  for (const players of [2, 3, 4]) {
    const env = await makeEnv();
    const created = await call(env, "/api/rooms", "POST", { players });
    assert.equal(created.data.playerCount, players); assert.equal(created.data.status, "waiting");
    for (let joined = 2; joined <= players; joined += 1) {
      const result = await call(env, `/api/rooms/${created.data.code}/join`, "POST", {});
      assert.equal(result.data.joinedPlayers, joined);
      assert.equal(result.data.status, joined === players ? "active" : "waiting");
    }
  }
});

test("online Flux Gate bursts reach their paired cell", async () => {
  const env = await makeEnv();
  const first = await call(env, "/api/rooms", "POST", { players: 2 });
  const second = await call(env, `/api/rooms/${first.data.code}/join`, "POST", {});
  let room = second.data;
  const p0 = first.data.player, p1 = second.data.player;
  const turns = [[p0, 8], [p1, 0], [p0, 8], [p1, 5], [p0, 8], [p1, 30], [p0, 8], [p1, 35], [p0, 8]];
  const tokens = new Map([[p0, first.data.token], [p1, second.data.token]]);
  for (const [player, index] of turns) {
    const result = await call(env, `/api/rooms/${first.data.code}/move`, "POST", { token: tokens.get(player), index, version: room.version });
    assert.equal(result.status, 200);
    room = result.data;
  }
  assert.ok(room.lastBursts[0].to.includes(45));
  assert.deepEqual(room.board[45], { owner: p0, count: 1 });
});

test("the room API accepts CrazyGames cross-origin requests", async () => {
  const env = await makeEnv();
  const preflight = await worker.fetch(new Request("https://game.test/api/rooms", {
    method: "OPTIONS",
    headers: { origin: "https://example.game-files.crazygames.com", "access-control-request-method": "POST", "access-control-request-headers": "content-type" }
  }), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "*");
  assert.match(preflight.headers.get("access-control-allow-methods"), /POST/);

  const created = await call(env, "/api/rooms", "POST", { players: 2 });
  assert.equal(created.response.headers.get("access-control-allow-origin"), "*");
});

test("four clients create, fill, exchange authorized moves, and rematch", async () => {
  const env = await makeEnv();
  const { DB } = env;

  const created = await call(env, "/api/rooms", "POST", { players: 4 });
  assert.equal(created.status, 201); assert.match(created.data.code, /^[A-HJ-NP-Z2-9]{6}$/); assert.equal(created.data.player, 0); assert.equal(created.data.playerCount, 4);
  const player1 = await call(env, `/api/rooms/${created.data.code}/join`, "POST", {});
  assert.equal(player1.status, 200); assert.equal(player1.data.player, 1); assert.equal(player1.data.status, "waiting"); assert.equal(player1.data.joinedPlayers, 2);
  const player2 = await call(env, `/api/rooms/${created.data.code}/join`, "POST", {});
  assert.equal(player2.status, 200); assert.equal(player2.data.player, 2); assert.equal(player2.data.status, "waiting"); assert.equal(player2.data.joinedPlayers, 3);
  const player3 = await call(env, `/api/rooms/${created.data.code}/join`, "POST", {});
  assert.equal(player3.status, 200); assert.equal(player3.data.player, 3); assert.equal(player3.data.status, "active"); assert.equal(player3.data.joinedPlayers, 4);

  const earlyGuest = await call(env, `/api/rooms/${created.data.code}/move`, "POST", { token: player3.data.token, index: 3, version: 0 });
  assert.equal(earlyGuest.status, 409);
  const hostMove = await call(env, `/api/rooms/${created.data.code}/move`, "POST", { token: created.data.token, index: 0, version: 0 });
  assert.equal(hostMove.status, 200); assert.equal(hostMove.data.current, 1); assert.deepEqual(hostMove.data.board[0], { owner: 0, count: 1 });
  const move1 = await call(env, `/api/rooms/${created.data.code}/move`, "POST", { token: player1.data.token, index: 1, version: 1 });
  assert.equal(move1.status, 200); assert.equal(move1.data.current, 2);
  const move2 = await call(env, `/api/rooms/${created.data.code}/move`, "POST", { token: player2.data.token, index: 2, version: 2 });
  assert.equal(move2.status, 200); assert.equal(move2.data.current, 3);
  const move3 = await call(env, `/api/rooms/${created.data.code}/move`, "POST", { token: player3.data.token, index: 3, version: 3 });
  assert.equal(move3.status, 200); assert.equal(move3.data.current, 0); assert.equal(move3.data.version, 4);

  const forbidden = await call(env, `/api/rooms/${created.data.code}?token=wrong`);
  assert.equal(forbidden.status, 403);
  const synced = await call(env, `/api/rooms/${created.data.code}?token=${created.data.token}`);
  assert.equal(synced.status, 200); assert.equal(synced.data.version, 4); assert.equal("token" in synced.data, false);

  DB.db.prepare("UPDATE rooms SET status = 'finished', winner = 0 WHERE code = ?").run(created.data.code);
  const rematch = await call(env, `/api/rooms/${created.data.code}/rematch`, "POST", { token: player2.data.token, version: 4 });
  assert.equal(rematch.status, 200); assert.equal(rematch.data.status, "active"); assert.equal(rematch.data.version, 5); assert.deepEqual(rematch.data.moved, [false, false, false, false]);
});

test("a player leaving a room sends every participant back to the menu", async () => {
  const env = await makeEnv();
  const host = await call(env, "/api/rooms", "POST", { players: 2 });
  const guest = await call(env, `/api/rooms/${host.data.code}/join`, "POST", {});

  const unauthorized = await call(env, `/api/rooms/${host.data.code}/leave`, "POST", { token: "wrong" });
  assert.equal(unauthorized.status, 403);
  assert.equal((await call(env, `/api/rooms/${host.data.code}?token=${host.data.token}`)).data.status, "active");

  const left = await call(env, `/api/rooms/${host.data.code}/leave`, "POST", { token: guest.data.token });
  assert.equal(left.status, 200);
  assert.equal(left.data.status, "abandoned");
  assert.equal(left.data.version, 1);

  const hostState = await call(env, `/api/rooms/${host.data.code}?token=${host.data.token}`);
  const guestState = await call(env, `/api/rooms/${host.data.code}?token=${guest.data.token}`);
  assert.equal(hostState.data.status, "abandoned");
  assert.equal(guestState.data.status, "abandoned");
  const blockedMove = await call(env, `/api/rooms/${host.data.code}/move`, "POST", { token: host.data.token, index: 0, version: 1 });
  assert.equal(blockedMove.status, 409);
  const repeatedLeave = await call(env, `/api/rooms/${host.data.code}/leave`, "POST", { token: host.data.token });
  assert.equal(repeatedLeave.data.version, 1);
});

test("leaving a waiting room prevents more players from joining", async () => {
  const env = await makeEnv();
  const host = await call(env, "/api/rooms", "POST", { players: 3 });
  const guest = await call(env, `/api/rooms/${host.data.code}/join`, "POST", {});

  const left = await call(env, `/api/rooms/${host.data.code}/leave`, "POST", { token: host.data.token });
  assert.equal(left.data.status, "abandoned");

  const lateJoin = await call(env, `/api/rooms/${host.data.code}/join`, "POST", {});
  assert.equal(lateJoin.status, 409);
  assert.equal(lateJoin.data.error, "This room was closed because a player left.");
  assert.equal((await call(env, `/api/rooms/${host.data.code}?token=${guest.data.token}`)).data.status, "abandoned");
});

test("an opponent tap or rejected move leaves the board playable on the same turn", async () => {
  const { runInNewContext } = await import("node:vm");
  const core = await import("../public/core.js");
  const source = await readFile(new URL("../public/game.js", import.meta.url), "utf8");
  const moves = [];
  const fetch = async (_, { body }) => {
    if (!body) return Response.json({ status: "active", version: 1 });
    moves.push(JSON.parse(body).index);
    return Response.json({ error: "Move rejected" }, { status: 409 });
  };
  const { state, elements, playMove } = runInNewContext(
    source.replace(/^import .*$/gm, "").replace(/^init\(\);/m, "({ state, elements, playMove })"),
    { ...core, window: {}, location: {}, initSdk() {}, setTimeout() {}, fetch }
  );
  Object.assign(state, { mode: "network", playing: true, sound: false, network: { player: 0, version: 1 } });
  state.board[0] = { owner: 1, count: 1 };
  state.board[1] = { owner: 0, count: 1 };
  elements.status = {};
  const children = state.board.map(() => ({
    dataset: {}, style: { setProperty() {} }, classList: { toggle() {}, add() {} }, setAttribute() {}, disabled: false
  }));
  elements.board = { children };
  await playMove(0);
  assert.equal(children[1].disabled, false);
  assert.deepEqual(moves, []);
  await playMove(1);
  assert.equal(children[2].disabled, false);
  await playMove(2);
  assert.deepEqual(moves, [1, 2]);
});

test("a full room board finishes immediately and allows rematch after a draw", async () => {
  const env = await makeEnv();
  const { data: host } = await call(env, "/api/rooms", "POST", { players: 2 });
  const room = `/api/rooms/${host.code}`;
  await call(env, room + "/join", "POST", {});
  const board = host.board.map((cell, i) => i === 0 ? cell : { owner: i % 2, count: 1 });
  env.DB.db.prepare("UPDATE rooms SET board = ?, moved = '[true,true]' WHERE code = ?").run(JSON.stringify(board), host.code);
  const move = await call(env, room + "/move", "POST", { token: host.token, version: 0, index: 0 });
  assert.equal(move.data.status, "finished");
  assert.equal(move.data.winner, -1);
  const reset = await call(env, room + "/rematch", "POST", { token: host.token, version: 1 });
  assert.equal(reset.data.status, "active");
  assert.equal(reset.data.winner, null);
});
