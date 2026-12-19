import { COLS, ROWS, capacity, chooseAiMove, createBoard, orbCounts, resolveMove } from "./core.js";
import { gameplayStart, gameplayStop, initSdk } from "./sdk.js";

const COLORS = ["#76f7dc", "#ff5c91", "#ffb84d", "#9d83ff"];
const NAMES = ["Player 1", "Player 2", "Player 3", "Player 4"];
const SETTINGS_KEY = "fluxClash.settings.v1";
const state = { mode: "ai", playerCount: 2, board: createBoard(), current: 0, turn: 1, moved: [], busy: false, playing: false, sound: true, audio: null };
const elements = {};

initSdk();

function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ sound: state.sound, mode: state.mode, playerCount: state.playerCount })); } catch { /* Settings are optional. */ }
}

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    if (!saved || typeof saved !== "object") return;
    state.sound = saved.sound !== false;
    state.mode = saved.mode === "local" ? "local" : "ai";
    state.playerCount = [2, 3, 4].includes(saved.playerCount) ? saved.playerCount : 2;
  } catch { /* Use defaults when storage is blocked or corrupt. */ }
}

function playerName(player) {
  if (state.mode === "ai") return player === 0 ? "You" : "Nova AI";
  return NAMES[player];
}

function ensureAudio() {
  if (!state.audio) state.audio = new (window.AudioContext || window.webkitAudioContext)();
  if (state.audio.state === "suspended") state.audio.resume();
}

function sound(frequency, duration = .08, type = "sine", volume = .045) {
  if (!state.sound) return;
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
    button.setAttribute("role", "gridcell");
    button.addEventListener("click", () => playMove(index));
    elements.board.append(button);
  });
  renderBoard();
}

function orbLayout(count) {
  return Array.from({ length: count }, (_, index) => `<i style="--orb:${index}"></i>`).join("");
}

function renderBoard() {
  [...elements.board.children].forEach((cellElement, index) => {
    const cell = state.board[index];
    cellElement.dataset.count = cell.count;
    cellElement.style.setProperty("--player-color", cell.owner >= 0 ? COLORS[cell.owner] : COLORS[state.current]);
    cellElement.innerHTML = cell.count ? `<span class="orb-cluster count-${cell.count}">${orbLayout(cell.count)}</span>` : "";
    cellElement.classList.toggle("owned", cell.owner >= 0);
    cellElement.classList.toggle("critical", cell.count === capacity(index) - 1);
    cellElement.disabled = state.busy || !state.playing || (state.mode === "ai" && state.current === 1);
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
  const isHuman = state.mode !== "ai" || state.current === 0;
  document.documentElement.style.setProperty("--turn-color", COLORS[state.current]);
  elements.turnName.textContent = isHuman && state.mode === "ai" ? "Your turn" : `${name}'s turn`;
  elements.turnHelp.textContent = isHuman ? "Choose an empty cell or one you own." : "Calculating the strongest cascade…";
  elements.turnBanner.textContent = isHuman && state.mode === "ai" ? "YOUR MOVE" : `${name.toUpperCase()} MOVES`;
  elements.turnCounter.textContent = `TURN ${state.turn}`;
  elements.turnDot.style.background = COLORS[state.current];
  elements.status.textContent = isHuman ? "Place an orb to build critical mass" : "Nova is thinking…";
  renderPlayers(); renderBoard();
}

function showScreen(screen) {
  elements.menuScreen.hidden = screen !== "menu";
  elements.gameScreen.hidden = screen !== "game";
  elements.pauseButton.disabled = screen !== "game";
}

function startMatch() {
  state.board = createBoard(); state.current = 0; state.turn = 1; state.moved = Array(state.playerCount).fill(false); state.busy = false; state.playing = true;
  showScreen("game"); buildBoard(); renderTurn(); gameplayStart(); sound(420, .12, "triangle");
}

function returnToMenu() {
  if (state.playing) gameplayStop();
  state.playing = false; state.busy = false;
  [elements.pauseDialog, elements.resultDialog].forEach((dialog) => { if (dialog.open) dialog.close(); });
  showScreen("menu");
}

function winner() {
  if (!state.moved.every(Boolean)) return -1;
  const alive = orbCounts(state.board, state.playerCount).flatMap((count, player) => count > 0 ? [player] : []);
  return alive.length === 1 ? alive[0] : -1;
}

function nextPlayer() {
  const counts = orbCounts(state.board, state.playerCount);
  do { state.current = (state.current + 1) % state.playerCount; } while (state.moved[state.current] && counts[state.current] === 0);
  state.turn += 1;
}

async function animateBursts(bursts, player) {
  for (const burst of bursts) {
    const source = elements.board.children[burst.from];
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
  }
}

async function playMove(index) {
  if (!state.playing || state.busy) return;
  const result = resolveMove(state.board, index, state.current);
  if (!result) {
    elements.status.textContent = "That cell belongs to another player"; elements.board.children[index]?.classList.add("invalid");
    setTimeout(() => elements.board.children[index]?.classList.remove("invalid"), 350); sound(110, .1, "square", .025); return;
  }
  state.busy = true; state.moved[state.current] = true; sound(300 + state.current * 80, .08, "triangle");
  await animateBursts(result.bursts, state.current);
  state.board = result.board; renderBoard();
  const victor = winner();
  if (victor >= 0) { finishMatch(victor); return; }
  nextPlayer(); state.busy = false; renderTurn();
  if (state.mode === "ai" && state.current === 1) {
    state.busy = true; renderTurn();
    setTimeout(() => { state.busy = false; playMove(chooseAiMove(state.board, 1)); }, 520);
  }
}

function finishMatch(player) {
  state.playing = false; state.busy = false; gameplayStop();
  elements.resultTitle.textContent = state.mode === "ai" ? (player === 0 ? "You conquered the grid!" : "Nova wins this round") : `${playerName(player)} wins!`;
  elements.resultCopy.textContent = player === 0 ? "That final cascade was electric." : "Rematch and turn the current.";
  elements.winnerOrb.style.setProperty("--winner-color", COLORS[player]);
  elements.resultDialog.showModal(); sound(player === 0 ? 680 : 220, .45, "triangle", .06);
}

function setMode(mode) {
  state.mode = mode; if (mode === "ai") state.playerCount = 2;
  document.querySelectorAll("[data-mode]").forEach((button) => { const selected = button.dataset.mode === mode; button.classList.toggle("selected", selected); button.setAttribute("aria-pressed", selected); });
  elements.playerPicker.hidden = mode !== "local"; saveSettings();
}

function setPlayers(count) {
  state.playerCount = count;
  document.querySelectorAll("[data-players]").forEach((button) => { const selected = Number(button.dataset.players) === count; button.classList.toggle("selected", selected); button.setAttribute("aria-pressed", selected); });
  saveSettings();
}

function toggleSound() {
  state.sound = !state.sound; elements.soundButton.classList.toggle("muted", !state.sound); elements.soundButton.setAttribute("aria-label", state.sound ? "Mute sound" : "Unmute sound"); saveSettings(); if (state.sound) sound(480);
}

function pause() { if (!state.playing || state.busy) return; gameplayStop(); elements.pauseDialog.showModal(); }
function resume() { elements.pauseDialog.close(); gameplayStart(); ensureAudio(); }

function cacheElements() {
  const ids = ["menu-screen", "game-screen", "sound-button", "pause-button", "player-picker", "play-button", "how-button", "how-dialog", "pause-dialog", "result-dialog", "resume-button", "restart-button", "quit-button", "home-button", "rematch-button", "result-menu-button", "board", "players-list", "turn-name", "turn-help", "turn-banner", "turn-counter", "turn-dot", "status", "result-title", "result-copy", "winner-orb"];
  ids.forEach((id) => { elements[id.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = document.getElementById(id); });
}

function init() {
  cacheElements(); loadSettings(); setMode(state.mode); setPlayers(state.playerCount); elements.soundButton.classList.toggle("muted", !state.sound);
  document.querySelectorAll("[data-mode]").forEach((button) => button.addEventListener("click", () => setMode(button.dataset.mode)));
  document.querySelectorAll("[data-players]").forEach((button) => button.addEventListener("click", () => setPlayers(Number(button.dataset.players))));
  document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => document.getElementById(button.dataset.close).close()));
  elements.playButton.addEventListener("click", startMatch); elements.howButton.addEventListener("click", () => elements.howDialog.showModal());
  elements.soundButton.addEventListener("click", toggleSound); elements.pauseButton.addEventListener("click", pause); elements.resumeButton.addEventListener("click", resume);
  elements.restartButton.addEventListener("click", () => { elements.pauseDialog.close(); gameplayStop(); startMatch(); });
  elements.quitButton.addEventListener("click", returnToMenu); elements.homeButton.addEventListener("click", () => { if (!state.playing || confirm("Quit the current match?")) returnToMenu(); });
  elements.rematchButton.addEventListener("click", () => { elements.resultDialog.close(); startMatch(); }); elements.resultMenuButton.addEventListener("click", returnToMenu);
  document.addEventListener("visibilitychange", () => { if (!state.playing) return; if (document.hidden) gameplayStop(); else if (!elements.pauseDialog.open) gameplayStart(); });
  document.addEventListener("touchend", () => { if (state.audio?.state === "suspended") state.audio.resume(); }, { passive: true });
}

init();
