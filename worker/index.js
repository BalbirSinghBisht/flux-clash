import assets from "./assets.js";
import { createBoard, orbCounts, resolveMove } from "./core.js";

const ROOM_TTL = 2 * 60 * 60 * 1000;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type",
  "access-control-allow-methods": "GET, POST, OPTIONS"
};
const headers = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...corsHeaders };

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers });
const error = (message, status = 400) => json({ error: message }, status);
export const normalizeCode = (value) => String(value || "").trim().toUpperCase();
export const validCode = (value) => /^[A-Z2-9]{6}$/.test(normalizeCode(value));

function token() {
  return [...crypto.getRandomValues(new Uint8Array(24))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function roomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
}

const playerTokens = (row) => [row.host_token, row.guest_token, row.player2_token, row.player3_token];
const joinedPlayers = (row) => playerTokens(row).slice(0, row.max_players).filter(Boolean).length;
const playerFor = (row, value) => value ? playerTokens(row).slice(0, row.max_players).indexOf(value) : -1;

export function roomPayload(row) {
  return {
    code: row.code,
    board: JSON.parse(row.board),
    current: row.current,
    turn: row.turn,
    moved: JSON.parse(row.moved),
    status: row.status,
    winner: row.winner,
    version: row.version,
    lastBursts: JSON.parse(row.last_bursts),
    lastPlayer: row.last_player,
    playerCount: row.max_players,
    joinedPlayers: joinedPlayers(row)
  };
}

async function readBody(request) {
  try { return await request.json(); } catch { return {}; }
}

const findRoom = (db, code) => db.prepare("SELECT * FROM rooms WHERE code = ?").bind(code).first();

async function createRoom(db, request) {
  const body = await readBody(request);
  const playerCount = Number(body.players);
  if (![2, 3, 4].includes(playerCount)) return error("Choose a room size from 2 to 4 players.");
  const now = Date.now();
  await db.prepare("DELETE FROM rooms WHERE updated_at < ?").bind(now - ROOM_TTL).run();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = roomCode();
    const hostToken = token();
    try {
      await db.prepare("INSERT INTO rooms (code, host_token, board, moved, max_players, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(code, hostToken, JSON.stringify(createBoard()), JSON.stringify(Array(playerCount).fill(false)), playerCount, now).run();
      const row = await findRoom(db, code);
      return json({ ...roomPayload(row), token: hostToken, player: 0 }, 201);
    } catch (caught) {
      if (!String(caught).includes("UNIQUE")) throw caught;
    }
  }
  return error("Could not create a room. Try again.", 503);
}

async function joinRoom(db, code) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const row = await findRoom(db, code);
    if (!row) return error("Room not found.", 404);
    if (row.status === "abandoned") return error("This room was closed because a player left.", 409);
    if (row.status !== "waiting" || joinedPlayers(row) >= row.max_players) return error("This room is already full.", 409);
    const tokens = playerTokens(row);
    const player = tokens.slice(0, row.max_players).findIndex((value) => !value);
    const columns = ["host_token", "guest_token", "player2_token", "player3_token"];
    const column = columns[player];
    const guestToken = token();
    const willStart = joinedPlayers(row) + 1 === row.max_players;
    const result = await db.prepare(`UPDATE rooms SET ${column} = ?, status = ?, updated_at = ? WHERE code = ? AND ${column} IS NULL AND status = 'waiting'`)
      .bind(guestToken, willStart ? "active" : "waiting", Date.now(), code).run();
    if (result.meta?.changes) return json({ ...roomPayload(await findRoom(db, code)), token: guestToken, player });
  }
  return error("Another player joined first. Try again.", 409);
}

async function getRoom(db, code, request) {
  const row = await findRoom(db, code);
  if (!row) return error("Room not found or expired.", 404);
  const supplied = new URL(request.url).searchParams.get("token");
  if (playerFor(row, supplied) < 0) return error("Room access expired.", 403);
  return json(roomPayload(row));
}

async function move(db, code, request) {
  const body = await readBody(request);
  const row = await findRoom(db, code);
  if (!row) return error("Room not found or expired.", 404);
  const player = playerFor(row, body.token);
  if (player < 0) return error("Room access expired.", 403);
  if (row.status !== "active") return error("This match is not active.", 409);
  if (body.version !== row.version) return error("The board changed. Syncing latest move…", 409);
  if (player !== row.current) return error("Wait for your turn.", 409);
  if (!Number.isInteger(body.index)) return error("Choose a valid cell.");

  const board = JSON.parse(row.board);
  const result = resolveMove(board, body.index, player);
  if (!result) return error("That cell belongs to your rival.", 409);
  const moved = JSON.parse(row.moved); moved[player] = true;
  const counts = orbCounts(result.board, row.max_players);
  const alive = moved.every(Boolean) ? counts.flatMap((count, index) => count > 0 ? [index] : []) : [];
  const winner = alive.length === 1 ? alive[0] : null;
  const status = winner === null ? "active" : "finished";
  let current = player;
  if (winner === null) {
    do { current = (current + 1) % row.max_players; } while (moved[current] && counts[current] === 0);
  }
  const updated = await db.prepare("UPDATE rooms SET board = ?, current = ?, turn = ?, moved = ?, status = ?, winner = ?, version = version + 1, last_bursts = ?, last_player = ?, updated_at = ? WHERE code = ? AND version = ?")
    .bind(JSON.stringify(result.board), current, row.turn + 1, JSON.stringify(moved), status, winner, JSON.stringify(result.bursts), player, Date.now(), code, row.version).run();
  if (!updated.meta?.changes) return error("The board changed. Syncing latest move…", 409);
  return json(roomPayload(await findRoom(db, code)));
}

async function rematch(db, code, request) {
  const body = await readBody(request);
  const row = await findRoom(db, code);
  if (!row) return error("Room not found or expired.", 404);
  if (playerFor(row, body.token) < 0) return error("Room access expired.", 403);
  if (row.status !== "finished") return error("Finish the current match first.", 409);
  if (body.version !== row.version) return error("The room already changed. Syncing…", 409);
  const updated = await db.prepare("UPDATE rooms SET board = ?, current = 0, turn = 1, moved = ?, status = 'active', winner = NULL, version = version + 1, last_bursts = '[]', last_player = -1, updated_at = ? WHERE code = ? AND version = ?")
    .bind(JSON.stringify(createBoard()), JSON.stringify(Array(row.max_players).fill(false)), Date.now(), code, row.version).run();
  if (!updated.meta?.changes) return error("The room already changed. Syncing…", 409);
  return json(roomPayload(await findRoom(db, code)));
}

async function leaveRoom(db, code, request) {
  const body = await readBody(request);
  const row = await findRoom(db, code);
  if (!row) return error("Room not found or expired.", 404);
  if (playerFor(row, body.token) < 0) return error("Room access expired.", 403);
  if (row.status !== "abandoned") {
    await db.prepare("UPDATE rooms SET status = 'abandoned', version = version + 1, updated_at = ? WHERE code = ? AND status != 'abandoned'")
      .bind(Date.now(), code).run();
  }
  return json(roomPayload(await findRoom(db, code)));
}

async function api(request, env, pathname) {
  if (!env.DB) return error("Room service is unavailable.", 503);
  if (pathname === "/api/rooms" && request.method === "POST") return createRoom(env.DB, request);
  const match = pathname.match(/^\/api\/rooms\/([A-Z2-9]{6})(?:\/(join|move|rematch|leave))?$/);
  if (!match) return error("Not found.", 404);
  const code = normalizeCode(match[1]);
  const action = match[2];
  if (!validCode(code)) return error("Invalid room code.");
  if (!action && request.method === "GET") return getRoom(env.DB, code, request);
  if (action === "join" && request.method === "POST") return joinRoom(env.DB, code);
  if (action === "move" && request.method === "POST") return move(env.DB, code, request);
  if (action === "rematch" && request.method === "POST") return rematch(env.DB, code, request);
  if (action === "leave" && request.method === "POST") return leaveRoom(env.DB, code, request);
  return error("Method not allowed.", 405);
}

function serveAsset(pathname) {
  const key = pathname === "/" ? "/index.html" : pathname;
  const asset = assets[key];
  if (!asset) return new Response("Not found", { status: 404 });
  const body = asset.type === "image/jpeg" ? Uint8Array.from(atob(asset.body), c => c.charCodeAt(0)) : asset.body;
  return new Response(body, { headers: { "content-type": asset.type, "cache-control": "no-cache" } });
}

export default {
  async fetch(request, env) {
    const pathname = new URL(request.url).pathname;
    if (pathname.startsWith("/api/") && request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
    try { return pathname.startsWith("/api/") ? await api(request, env, pathname) : serveAsset(pathname); }
    catch (caught) { console.error(caught); return error("Room service error.", 500); }
  }
};
