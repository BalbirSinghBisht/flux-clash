import { COLS, capacity, chooseAiMove, createBoard, fittedCellSize, isLegalMove, matchWinner, orbCounts, playedCell, resolveMove } from "./core.js";
import { gameplayStart, gameplayStop, initSdk } from "./sdk.js";

const COLORS = ["#BA3318", "#1359E2", "#00734F", "#B45309"];
const NAMES = ["Player 1", "Player 2", "Player 3", "Player 4"];
const SETTINGS_KEY = "fluxClash.settings.v1";
const THEME_KEY = "fluxClash.theme.v1";
const ROOM_KEY = "fluxClash.room.v1";
const ROOM_API_ORIGIN = location.port === "8787" ? location.origin : "https://flux-clash-game.whimsicalcricket64.chatgpt.site";
const state = { mode: "ai", aiDifficulty: "tactical", arena: "classic", playerCount: 2, roomPlayerCount: 2, board: createBoard(), current: 0, turn: 1, moved: [], busy: false, playing: false, sound: true, audio: null, network: null, polling: false };
const elements = {};

initSdk();

function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ sound: state.sound, mode: state.mode, playerCount: state.playerCount, roomPlayerCount: state.roomPlayerCount })); } catch { /* Settings are optional. */ }
}

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    if (!saved || typeof saved !== "object") return;
    state.sound = saved.sound !== false;
    state.mode = ["ai", "local", "network"].includes(saved.mode) ? saved.mode : "ai";
    state.playerCount = [2, 3, 4].includes(saved.playerCount) ? saved.playerCount : 2;
    state.roomPlayerCount = [2, 3, 4].includes(saved.roomPlayerCount) ? saved.roomPlayerCount : 2;
  } catch { /* Use defaults when storage is blocked or corrupt. */ }
}

function saveRoom() {
  try {
    if (state.network) sessionStorage.setItem(ROOM_KEY, JSON.stringify({ code: state.network.code, token: state.network.token, player: state.network.player }));
    else sessionStorage.removeItem(ROOM_KEY);
  } catch { /* Reconnect is optional when storage is blocked. */ }
}

function playerName(player) {
  if (state.mode === "ai") return player === 0 ? "You" : "Nova AI";
  if (state.mode === "network") return player === state.network?.player ? "You" : `Player ${player + 1}`;
  return NAMES[player];
}

function ensureAudio() {
  if (!state.audio) state.audio = new (window.AudioContext || window.webkitAudioContext)();
  if (state.audio.state === "suspended") state.audio.resume();
}

function sound(frequency, duration = .08, type = "sine", volume = .045) {
  if (!state.sound || window.gamePaused) return;
  ensureAudio();
  const oscillator = state.audio.createOscillator();
  const gain = state.audio.createGain();
  oscillator.type = type; oscillator.frequency.setValueAtTime(frequency, state.audio.currentTime);
  gain.gain.setValueAtTime(volume, state.audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(.001, state.audio.currentTime + duration);
  oscillator.connect(gain).connect(state.audio.destination);
  oscillator.start(); oscillator.stop(state.audio.currentTime + duration);
}

function buildBoard() {
  elements.board.replaceChildren();
  state.board.forEach((_, index) => {
    const button = document.createElement("button");
    button.type = "button"; button.className = "cell"; button.dataset.index = index;
    button.addEventListener("click", () => playMove(index));
    elements.board.append(button);
  });
  renderBoard();
}

function fitBoard() {
  if (elements.gameScreen.hidden || !elements.board.children.length) return;
  const wrap = elements.board.parentElement.getBoundingClientRect();
  const boardTop = elements.board.getBoundingClientRect().top;
  const statusStyle = getComputedStyle(elements.status);
  const statusSpace = elements.status.offsetHeight + parseFloat(statusStyle.marginTop) + parseFloat(statusStyle.marginBottom);
  const viewportBottom = (window.visualViewport?.offsetTop || 0) + (window.visualViewport?.height || window.innerHeight);
  const availableHeight = Math.min(wrap.bottom, viewportBottom) - boardTop - statusSpace - 6;
  elements.board.style.setProperty("--cell", `${fittedCellSize(wrap.width, availableHeight)}px`);
}

const orbLayout = (count) => Array.from({ length: count }, (_, index) => `<i style="--orb:${index}"></i>`).join("");

function renderBoard() {
  [...elements.board.children].forEach((cellElement, index) => {
    const cell = state.board[index];
    cellElement.dataset.count = cell.count;
    cellElement.classList.toggle("blocked", Boolean(cell.blocked));
    if (cell.blocked) {
      cellElement.innerHTML = "";
      cellElement.classList.remove("owned", "critical");
      cellElement.disabled = true;
      cellElement.setAttribute("aria-label", "Blocked pillar");
      return;
    }
    cellElement.style.setProperty("--player-color", cell.owner >= 0 ? COLORS[cell.owner] : COLORS[state.current]);
    cellElement.innerHTML = cell.count ? `<span class="orb-cluster count-${cell.count}">${orbLayout(cell.count)}</span>` : "";
    cellElement.classList.toggle("owned", cell.owner >= 0);
    cellElement.classList.toggle("critical", cell.count === capacity(index, state.board) - 1);
    const remoteTurn = state.mode === "network" && state.current !== state.network?.player;
    cellElement.disabled = state.busy || !state.playing || (state.mode === "ai" && state.current === 1) || remoteTurn;
    const row = Math.floor(index / COLS) + 1;
    const column = index % COLS + 1;
    cellElement.setAttribute("aria-label", cell.owner < 0 ? `Row ${row}, column ${column}, empty` : `Row ${row}, column ${column}, ${playerName(cell.owner)}, ${cell.count} orb${cell.count === 1 ? "" : "s"}`);
  });
}

function renderPlayers() {
  const counts = orbCounts(state.board, state.playerCount);
  elements.playersList.replaceChildren();
  for (let player = 0; player < state.playerCount; player += 1) {
    const row = document.createElement("div");
    row.className = `player-row${player === state.current ? " active" : ""}${state.moved[player] && counts[player] === 0 ? " eliminated" : ""}`;
    row.style.setProperty("--color", COLORS[player]);
    row.innerHTML = `<i></i><span><strong>${playerName(player)}</strong><small>${state.moved[player] && counts[player] === 0 ? "Eliminated" : `${counts[player]} orb${counts[player] === 1 ? "" : "s"}`}</small></span>${player === state.current ? "<b>TURN</b>" : ""}`;
    elements.playersList.append(row);
  }
}

function renderTurn() {
  const name = playerName(state.current);
  const isHuman = state.mode === "local" || (state.mode === "ai" && state.current === 0) || (state.mode === "network" && state.current === state.network?.player);
  document.documentElement.style.setProperty("--turn-color", COLORS[state.current]);
  elements.turnName.textContent = isHuman ? "Your turn" : `${name}'s turn`;
  elements.turnHelp.textContent = isHuman ? "Choose an empty cell or one you own." : state.mode === "ai" ? "Calculating the strongest cascade…" : "Waiting for the other device…";
  elements.turnBanner.textContent = isHuman ? "YOUR MOVE" : `${name.toUpperCase()} MOVES`;
  elements.turnCounter.textContent = `TURN ${state.turn}`;
  elements.turnDot.style.background = COLORS[state.current];
  elements.status.textContent = isHuman ? "Place an orb to build critical mass" : state.mode === "ai" ? "Nova is thinking…" : `Room ${state.network?.code} · Rival's move`;
  renderPlayers(); renderBoard(); requestAnimationFrame(fitBoard);
}

function showScreen(screen) {
  elements.menuScreen.hidden = screen !== "menu";
  elements.gameScreen.hidden = screen !== "game";
  elements.pauseButton.disabled = screen !== "game" || state.mode === "network";
  elements.leaveButton.hidden = screen !== "game" || state.mode !== "network";
  elements.leaveButton.disabled = false;
}

function startMatch() {
  state.board = createBoard(state.mode === "network" ? "classic" : state.arena); state.current = 0; state.turn = 1; state.moved = Array(state.playerCount).fill(false); state.busy = false; state.playing = true;
  showScreen("game"); buildBoard(); renderTurn(); gameplayStart(); sound(420, .12, "triangle");
}

function clearNetwork() {
  if (state.network?.pollId) clearInterval(state.network.pollId);
  state.network = null; state.polling = false; saveRoom();
}

function returnToMenu() {
  if (state.playing) gameplayStop();
  state.playing = false; state.busy = false; clearNetwork();
  [elements.pauseDialog, elements.resultDialog, elements.roomDialog].forEach((dialog) => { if (dialog.open) dialog.close(); });
  showScreen("menu");
}

async function leaveNetworkMatch() {
  const network = state.network;
  if (!network) { returnToMenu(); return; }
  if (network.leaveSent) return;
  network.leaveSent = true;
  elements.leaveButton.disabled = true;
  try {
    await roomRequest(`/api/rooms/${network.code}/leave`, { method: "POST", body: JSON.stringify({ token: network.token }) });
    returnToMenu();
  } catch (error) {
    network.leaveSent = false;
    notifyNetworkLeave(network);
    returnToMenu();
    setNetworkError(`Could not notify the other players: ${error.message}`);
  }
}

function notifyNetworkLeave(network = state.network) {
  if (!network || network.leaveSent) return;
  network.leaveSent = true;
  const path = `${ROOM_API_ORIGIN}/api/rooms/${network.code}/leave`;
  const body = JSON.stringify({ token: network.token });
  try {
    const queued = navigator.sendBeacon(path, body);
    if (!queued) void fetch(path, { method: "POST", headers: { "content-type": "text/plain" }, body, keepalive: true }).catch(() => {});
  } catch {
    void fetch(path, { method: "POST", headers: { "content-type": "text/plain" }, body, keepalive: true }).catch(() => {});
  }
}

function exitMatch() {
  if (state.mode !== "network" || !state.network) { returnToMenu(); return; }
  if (confirm("Leave this match? All players will return to the menu.")) void leaveNetworkMatch();
}

function handleRoomAbandoned() {
  returnToMenu();
  setMode("network");
  setNetworkError("A player left the room. Everyone returned to the home screen.");
}

function nextPlayer() {
  const counts = orbCounts(state.board, state.playerCount);
  do { state.current = (state.current + 1) % state.playerCount; } while (state.moved[state.current] && counts[state.current] === 0);
  state.turn += 1;
}

async function animateBursts(bursts, player) {
  for (const burst of bursts) {
    const source = elements.board.children[burst.from];
    if (!source) break;
    source.classList.remove("burst"); void source.offsetWidth; source.classList.add("burst");
    burst.to.forEach((target, index) => {
      const spark = document.createElement("i");
      spark.className = "flying-orb"; spark.style.setProperty("--color", COLORS[player]);
      const fromBox = source.getBoundingClientRect(); const toBox = elements.board.children[target].getBoundingClientRect();
      spark.style.setProperty("--dx", `${toBox.left - fromBox.left}px`); spark.style.setProperty("--dy", `${toBox.top - fromBox.top}px`);
      spark.style.animationDelay = `${index * 18}ms`; source.append(spark);
    });
    sound(160 + Math.min(bursts.length, 12) * 24, .14, "sawtooth", .035);
    await new Promise((resolve) => setTimeout(resolve, 105));
    if (window.gamePaused) await window.gamePaused;
  }
}

function showCombo(burstCount) {
  if (!elements.comboBadge || burstCount < 2) return;
  elements.comboBadge.textContent = burstCount >= 5 ? `${burstCount}× MEGA CASCADE!` : `${burstCount}× CHAIN!`;
  elements.comboBadge.hidden = false;
  elements.comboBadge.classList.remove("pop");
  void elements.comboBadge.offsetWidth;
  elements.comboBadge.classList.add("pop");
  if (burstCount >= 3) {
    elements.board.classList.remove("mega-shake");
    void elements.board.offsetWidth;
    elements.board.classList.add("mega-shake");
  }
  clearTimeout(showCombo.timer);
  showCombo.timer = setTimeout(() => { elements.comboBadge.hidden = true; }, 1200);
}

async function playMove(index) {
  if (!state.playing || state.busy) return;
  if (state.mode === "network") { await submitNetworkMove(index); return; }
  const result = resolveMove(state.board, index, state.current);
  if (!result) { showInvalidMove(index); return; }
  state.busy = true; state.moved[state.current] = true; sound(300 + state.current * 80, .08, "triangle");
  const victor = matchWinner(result.board, state.moved);
  if (result.bursts.length >= 2) showCombo(result.bursts.length);
  if (victor === null) await animateBursts(result.bursts, state.current);
  state.board = result.board; renderBoard();
  if (victor !== null) { finishMatch(victor); return; }
  nextPlayer(); state.busy = false; renderTurn();
  if (state.mode === "ai" && state.current === 1) {
    state.busy = true; renderTurn();
    setTimeout(async () => {
      if (window.gamePaused) await window.gamePaused;
      state.busy = false;
      playMove(chooseAiMove(state.board, 1, Math.random, state.aiDifficulty));
    }, 520);
  }
}

function showInvalidMove(index, message = "That cell belongs to another player") {
  elements.status.textContent = message; elements.board.children[index]?.classList.add("invalid");
  setTimeout(() => elements.board.children[index]?.classList.remove("invalid"), 350); sound(110, .1, "square", .025);
}

function finishMatch(player) {
  state.playing = false; state.busy = false; gameplayStop();
  renderPlayers();
  elements.status.textContent = elements.turnName.textContent = "Match finished";
  elements.turnHelp.textContent = "";
  elements.turnBanner.textContent = "GAME OVER";
  const localWin = state.mode !== "network" ? player === 0 : player === state.network?.player;
  if (player === -1) {
    elements.resultTitle.textContent = "It’s a draw!";
    elements.resultCopy.textContent = "Full grid. The top orb counts are tied.";
  } else {
    elements.resultTitle.textContent = state.mode !== "local" && localWin ? "You win!" : `${playerName(player)} wins!`;
    elements.resultCopy.textContent = state.board.every(cell => cell.count > 0)
      ? "The grid is full. The highest orb count wins."
      : localWin ? "That final cascade was electric." : "Rematch and turn the current.";
  }
  elements.winnerOrb.style.setProperty("--winner-color", COLORS[player] ?? "#fff");
  if (!elements.resultDialog.open) elements.resultDialog.showModal();
  sound(localWin ? 680 : 220, .45, "triangle", .06);
}

function setMode(mode) {
  state.mode = mode; if (mode !== "local") state.playerCount = 2;
  setNetworkError("");
  document.querySelectorAll("[data-mode]").forEach((button) => { const selected = button.dataset.mode === mode; button.classList.toggle("selected", selected); button.setAttribute("aria-pressed", selected); });
  elements.playerPicker.hidden = mode !== "local";
  elements.networkPicker.hidden = mode !== "network";
  elements.playButton.hidden = mode === "network";
  elements.playButton.querySelector("span").textContent = mode === "local" ? "START PASS & PLAY" : "START SOLO DUEL";
  saveSettings();
}

function setPlayers(count) {
  state.playerCount = count;
  document.querySelectorAll("[data-players]").forEach((button) => { const selected = Number(button.dataset.players) === count; button.classList.toggle("selected", selected); button.setAttribute("aria-pressed", selected); });
  saveSettings();
}

function setRoomPlayers(count) {
  state.roomPlayerCount = count;
  document.querySelectorAll("[data-room-players]").forEach((button) => { const selected = Number(button.dataset.roomPlayers) === count; button.classList.toggle("selected", selected); button.setAttribute("aria-pressed", selected); });
  saveSettings();
}

function toggleSound() {
  state.sound = !state.sound; elements.soundButton.classList.toggle("muted", !state.sound); elements.soundButton.setAttribute("aria-label", state.sound ? "Mute sound" : "Unmute sound"); saveSettings(); if (state.sound) sound(480);
}

function pause() { if (!state.playing || state.busy || state.mode === "network") return; gameplayStop(); elements.pauseDialog.showModal(); }
function resume() { elements.pauseDialog.close(); gameplayStart(); ensureAudio(); }

async function roomRequest(path, options = {}) {
  let response;
  try {
    response = await fetch(`${ROOM_API_ORIGIN}${path}`, { ...options, headers: { "content-type": "application/json", ...(options.headers || {}) } });
  } catch (caught) {
    throw new Error("Room server is unreachable. Run `npm run dev` locally or use the hosted multiplayer game.", { cause: caught });
  }
  const isJson = response.headers.get("content-type")?.includes("application/json");
  const data = isJson ? await response.json().catch(() => null) : null;
  if (!response.ok) {
    if (typeof data?.error === "string") throw new Error(data.error);
    throw new Error("Room server is unavailable. Run `npm run dev` locally or use the hosted multiplayer game.");
  }
  if (!data || typeof data !== "object") throw new Error("Room server returned an invalid response.");
  return data;
}

function setNetworkError(message = "") { elements.networkError.textContent = message; }

function beginRoom(data) {
  state.network = { code: data.code, token: data.token, player: data.player, version: data.version, pollId: 0 };
  saveRoom(); setMode("network");
  state.network.pollId = setInterval(pollRoom, 1100);
}

async function createRoom() {
  setNetworkError(""); elements.createRoomButton.disabled = true;
  try {
    const data = await roomRequest("/api/rooms", { method: "POST", body: JSON.stringify({ players: state.roomPlayerCount }) });
    beginRoom(data); showWaitingRoom(data, "Room created", `Share this code with ${data.playerCount - 1} other player${data.playerCount === 2 ? "" : "s"}.`);
  } catch (error) { setNetworkError(error.message); }
  finally { elements.createRoomButton.disabled = false; }
}

async function joinRoom(event) {
  event.preventDefault(); setNetworkError("");
  const code = elements.roomCodeInput.value.trim().toUpperCase();
  if (!/^[A-Z2-9]{6}$/.test(code)) { setNetworkError("Enter the six-character room code."); return; }
  const button = elements.joinRoomForm.querySelector("button"); button.disabled = true;
  try {
    const data = await roomRequest(`/api/rooms/${code}/join`, { method: "POST", body: "{}" });
    beginRoom(data);
    if (data.status === "waiting") showWaitingRoom(data, "Room joined", "The match starts when every player joins.");
    else startNetworkMatch(data);
  } catch (error) { setNetworkError(error.message); }
  finally { button.disabled = false; }
}

function showWaitingRoom(data, title, copy) {
  const remaining = data.playerCount - data.joinedPlayers;
  elements.roomTitle.textContent = title; elements.roomCopy.textContent = copy; elements.roomCode.textContent = data.code;
  elements.roomStatus.textContent = `Waiting for ${remaining} more player${remaining === 1 ? "" : "s"}…`;
  if (!elements.roomDialog.open) elements.roomDialog.showModal();
}

function startNetworkMatch(data) {
  state.playerCount = data.playerCount; state.board = data.board; state.current = data.current; state.turn = data.turn; state.moved = data.moved;
  state.network.version = data.version; state.busy = false; state.playing = true;
  if (elements.roomDialog.open) elements.roomDialog.close();
  if (elements.resultDialog.open) elements.resultDialog.close();
  showScreen("game"); buildBoard(); renderTurn(); gameplayStart(); sound(420, .12, "triangle");
}

function showOpponentMove(index, player) {
  const cell = elements.board.children[index];
  if (!cell) return;
  cell.classList.remove("opponent-move"); void cell.offsetWidth; cell.classList.add("opponent-move");
  setTimeout(() => cell.classList.remove("opponent-move"), 1300);
  elements.status.textContent = `${playerName(player)} played row ${Math.floor(index / COLS) + 1}, column ${index % COLS + 1}`;
  requestAnimationFrame(fitBoard);
}

async function applyNetworkState(data, network = state.network) {
  if (window.gamePaused) await window.gamePaused;
  if (!network || state.network !== network || data.version <= network.version) return;
  const opponentMove = data.lastPlayer >= 0 && data.lastPlayer !== network.player ? playedCell(state.board, data.board, data.lastBursts) : -1;
  state.busy = true; renderBoard();
  if (state.playing && data.status === "active" && data.lastBursts?.length) await animateBursts(data.lastBursts, data.lastPlayer);
  if (state.network !== network) return;
  state.board = data.board; state.current = data.current; state.turn = data.turn; state.moved = data.moved; network.version = data.version; state.busy = false;
  if (data.status === "active") {
    if (!state.playing) startNetworkMatch(data); else renderTurn();
    if (opponentMove >= 0) showOpponentMove(opponentMove, data.lastPlayer);
  } else if (data.status === "finished") {
    renderBoard(); finishMatch(data.winner);
  }
}

async function pollRoom() {
  const network = state.network;
  if (!network || state.polling || window.gamePaused) return;
  state.polling = true;
  try {
    const data = await roomRequest(`/api/rooms/${network.code}?token=${encodeURIComponent(network.token)}`);
    if (state.network !== network) return;
    if (data.status === "abandoned") {
      handleRoomAbandoned();
    } else if (data.status === "waiting") {
      const remaining = data.playerCount - data.joinedPlayers;
      elements.roomStatus.textContent = `Waiting for ${remaining} more player${remaining === 1 ? "" : "s"}…`;
    }
    else if (!state.playing && data.status === "active") startNetworkMatch(data);
    else await applyNetworkState(data);
  } catch (error) {
    if (state.network !== network) return;
    if (state.playing) elements.status.textContent = `${error.message} · reconnecting…`;
    else elements.roomStatus.textContent = `${error.message} · retrying…`;
  } finally { if (state.network === network) state.polling = false; }
}

async function submitNetworkMove(index) {
  const network = state.network;
  if (!network || state.current !== network.player) return;
  if (!isLegalMove(state.board, index, state.current)) { showInvalidMove(index); return; }
  state.busy = true; renderBoard();
  try {
    const data = await roomRequest(`/api/rooms/${network.code}/move`, { method: "POST", body: JSON.stringify({ token: network.token, index, version: network.version }) });
    if (state.network !== network) return;
    await applyNetworkState(data, network);
  } catch (error) {
    if (state.network !== network) return;
    state.busy = false; renderBoard(); showInvalidMove(index, error.message); await pollRoom();
  }
}

async function rematch() {
  if (state.mode !== "network") {
    elements.resultDialog.close();
    await window.betweenRounds?.();
    startMatch();
    return;
  }
  const network = state.network;
  if (!network) return;
  elements.rematchButton.disabled = true;
  try {
    const data = await roomRequest(`/api/rooms/${network.code}/rematch`, { method: "POST", body: JSON.stringify({ token: network.token, version: network.version }) });
    if (state.network !== network) return;
    startNetworkMatch(data);
  } catch (error) { if (state.network === network) elements.resultCopy.textContent = error.message; }
  finally { elements.rematchButton.disabled = false; }
}

async function restoreNetworkRoom() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(ROOM_KEY));
    if (!saved || !/^[A-Z2-9]{6}$/.test(saved.code) || typeof saved.token !== "string") return;
    setMode("network");
    const data = await roomRequest(`/api/rooms/${saved.code}?token=${encodeURIComponent(saved.token)}`);
    if (data.status === "abandoned") {
      clearNetwork();
      setNetworkError("This room was closed because a player left.");
      return;
    }
    beginRoom({ ...data, ...saved });
    if (data.status === "waiting") showWaitingRoom(data, "Room restored", "Share this code with the other players.");
    else startNetworkMatch(data);
  } catch { clearNetwork(); }
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  if (elements.themeButton) {
    elements.themeButton.setAttribute("aria-label", `Switch to ${theme === "dark" ? "light" : "dark"} theme`);
    elements.themeButton.title = `${theme === "dark" ? "Light" : "Dark"} theme`;
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === "dark" ? "#0E0E0C" : "#FEFCFA";
}

function loadTheme() {
  let saved;
  try { saved = localStorage.getItem(THEME_KEY); } catch { /* Storage is optional. */ }
  applyTheme(saved === "dark" || saved === "light" ? saved : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(next);
  try { localStorage.setItem(THEME_KEY, next); } catch { /* Storage is optional. */ }
}

function cacheElements() {
  const ids = ["menu-screen", "game-screen", "theme-button", "sound-button", "pause-button", "leave-button", "player-picker", "network-picker", "play-button", "create-room-button", "join-room-form", "room-code-input", "network-error", "how-button", "how-dialog", "pause-dialog", "room-dialog", "room-title", "room-copy", "room-code", "room-hint", "room-status", "cancel-room-button", "result-dialog", "resume-button", "restart-button", "quit-button", "home-button", "rematch-button", "result-menu-button", "board", "combo-badge", "players-list", "turn-name", "turn-help", "turn-banner", "turn-counter", "turn-dot", "status", "result-title", "result-copy", "winner-orb"];
  ids.forEach((id) => { elements[id.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = document.getElementById(id); });
}

function setAiDifficulty(level) {
  state.aiDifficulty = level;
  document.querySelectorAll("[data-ai]").forEach((btn) => {
    const selected = btn.dataset.ai === level;
    btn.classList.toggle("selected", selected);
    btn.setAttribute("aria-pressed", String(selected));
  });
}

function setArena(arena) {
  state.arena = arena;
  document.querySelectorAll("[data-arena]").forEach((btn) => {
    const selected = btn.dataset.arena === arena;
    btn.classList.toggle("selected", selected);
    btn.setAttribute("aria-pressed", String(selected));
  });
}

function init() {
  window.onPlatformPause?.(paused => {
    if (paused) state.audio?.suspend();
    else state.audio?.resume();
  });
  cacheElements(); loadTheme(); loadSettings(); setMode(state.mode); setPlayers(state.playerCount); setRoomPlayers(state.roomPlayerCount); elements.soundButton.classList.toggle("muted", !state.sound);
  elements.themeButton?.addEventListener("click", toggleTheme);
  document.querySelectorAll("[data-mode]").forEach((button) => button.addEventListener("click", () => setMode(button.dataset.mode)));
  document.querySelectorAll("[data-ai]").forEach((button) => button.addEventListener("click", () => setAiDifficulty(button.dataset.ai)));
  document.querySelectorAll("[data-arena]").forEach((button) => button.addEventListener("click", () => setArena(button.dataset.arena)));
  document.querySelectorAll("[data-players]").forEach((button) => button.addEventListener("click", () => setPlayers(Number(button.dataset.players))));
  document.querySelectorAll("[data-room-players]").forEach((button) => button.addEventListener("click", () => setRoomPlayers(Number(button.dataset.roomPlayers))));
  document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => document.getElementById(button.dataset.close).close()));
  elements.playButton.addEventListener("click", startMatch); elements.howButton.addEventListener("click", () => elements.howDialog.showModal());
  elements.createRoomButton.addEventListener("click", createRoom); elements.joinRoomForm.addEventListener("submit", joinRoom);
  elements.roomCodeInput.addEventListener("input", () => { elements.roomCodeInput.value = elements.roomCodeInput.value.toUpperCase().replace(/[^A-Z2-9]/g, ""); setNetworkError(""); });
  elements.roomCode.addEventListener("click", async () => { try { await navigator.clipboard.writeText(elements.roomCode.textContent); elements.roomHint.textContent = "Copied!"; } catch { elements.roomHint.textContent = "Select and copy this code"; } });
  elements.cancelRoomButton.addEventListener("click", () => { if (state.network) void leaveNetworkMatch(); else returnToMenu(); });
  elements.leaveButton.addEventListener("click", exitMatch);
  elements.soundButton.addEventListener("click", toggleSound); elements.pauseButton.addEventListener("click", pause); elements.resumeButton.addEventListener("click", resume);
  elements.restartButton.addEventListener("click", () => { elements.pauseDialog.close(); gameplayStop(); startMatch(); });
  elements.quitButton.addEventListener("click", returnToMenu); elements.homeButton.addEventListener("click", () => { if (!state.playing || confirm("Quit the current match?")) exitMatch(); });
  elements.rematchButton.addEventListener("click", rematch); elements.resultMenuButton.addEventListener("click", exitMatch);
  document.addEventListener("visibilitychange", () => { if (!state.playing) return; if (document.hidden) gameplayStop(); else { gameplayStart(); if (state.mode === "network") pollRoom(); } });
  document.addEventListener("touchend", () => { if (!document.querySelector("main").inert && state.audio?.state === "suspended") state.audio.resume(); }, { passive: true });
  new ResizeObserver(fitBoard).observe(elements.gameScreen);
  new ResizeObserver(fitBoard).observe(elements.status);
  window.addEventListener("resize", fitBoard); window.visualViewport?.addEventListener("resize", fitBoard);
  window.addEventListener("pagehide", () => notifyNetworkLeave());
  restoreNetworkRoom();
}

init();
