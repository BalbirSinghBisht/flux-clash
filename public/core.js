export const ROWS = 9;
export const COLS = 6;

const ARENA_BLOCKS = {
  classic: [],
  fortress: [13, 16, 37, 40],
  crossroads: [26, 27]
};

export const createBoard = (arena = "classic") => {
  const blocked = new Set(ARENA_BLOCKS[arena] || []);
  return Array.from({ length: ROWS * COLS }, (_, index) => (
    blocked.has(index) ? { owner: -2, count: 0, blocked: true } : { owner: -1, count: 0 }
  ));
};

export function neighbors(index, board = null) {
  const row = Math.floor(index / COLS);
  const column = index % COLS;
  const result = [];
  if (row > 0) result.push(index - COLS);
  if (row < ROWS - 1) result.push(index + COLS);
  if (column > 0) result.push(index - 1);
  if (column < COLS - 1) result.push(index + 1);
  return board ? result.filter(n => !board[n]?.blocked) : result;
}

export const capacity = (index, board = null) => Math.max(1, neighbors(index, board).length);
export const isLegalMove = (board, index, player) => Number.isInteger(index) && index >= 0 && index < board.length && !board[index]?.blocked && (board[index].owner === -1 || board[index].owner === player);
export const fittedCellSize = (width, height, maximum = 62) => Math.max(1, Math.floor(Math.min(maximum, (width - 2) / COLS, (height - 2) / ROWS)));

export function playedCell(previous, next, bursts = []) {
  if (Number.isInteger(bursts[0]?.from)) return bursts[0].from;
  return next.findIndex((cell, index) => cell.owner !== previous[index]?.owner || cell.count !== previous[index]?.count);
}

// null means play continues. A tied full board has no winning player (-1).
export function matchWinner(board, moved, counts = orbCounts(board, moved.length)) {
  if (board.every(cell => cell.blocked || cell.count > 0)) {
    const high = Math.max(...counts);
    return counts.indexOf(high) === counts.lastIndexOf(high) ? counts.indexOf(high) : -1;
  }
  if (!moved.every(Boolean)) return null;
  const alive = counts.filter(count => count > 0);
  return alive.length === 1 ? counts.indexOf(alive[0]) : null;
}

export function resolveMove(source, index, player) {
  if (!isLegalMove(source, index, player)) return null;
  const board = source.map((cell) => ({ ...cell }));
  const queue = [index];
  const bursts = [];
  board[index] = { owner: player, count: board[index].count + 1 };

  // shortcut: pathological non-stabilizing boards stop after 5,000 bursts, upgrade to cycle resolution if custom board sizes are added.
  for (let step = 0; queue.length && step < 5000; step += 1) {
    const cellIndex = queue.shift();
    const cell = board[cellIndex];
    if (cell.blocked) continue;
    const limit = capacity(cellIndex, board);
    if (cell.count < limit) continue;
    cell.count -= limit;
    if (cell.count === 0) cell.owner = -1;
    const adjacent = neighbors(cellIndex, board);
    bursts.push({ from: cellIndex, to: adjacent });
    adjacent.forEach((neighbor) => {
      board[neighbor].owner = player;
      board[neighbor].count += 1;
      if (board[neighbor].count >= capacity(neighbor, board)) queue.push(neighbor);
    });
    if (board.every(c => c.blocked || c.count > 0)) break;
    // A cycling cascade can keep firing after every rival has already been captured.
    if (bursts.length >= board.length && board.every(c => c.blocked || !c.count || c.owner === player)) break;
    if (cell.count >= limit) queue.push(cellIndex);
  }
  return { board, bursts };
}

export function orbCounts(board, playerCount) {
  const counts = Array(playerCount).fill(0);
  board.forEach((cell) => { if (!cell.blocked && cell.owner >= 0 && cell.owner < playerCount) counts[cell.owner] += cell.count; });
  return counts;
}

export function chooseAiMove(board, player, random = Math.random, difficulty = "tactical") {
  const legal = board.flatMap((cell, index) => !cell.blocked && (cell.owner === -1 || cell.owner === player) ? [index] : []);
  if (!legal.length) return -1;
  if (difficulty === "casual") {
    const scored = legal.map(index => {
      const limit = capacity(index, board);
      const willBurst = board[index].count + 1 >= limit;
      return { index, score: (willBurst ? 8 : 0) + random() * 10 };
    }).sort((a, b) => b.score - a.score);
    const pool = scored.slice(0, Math.max(1, Math.ceil(scored.length * 0.45)));
    return pool[Math.floor(random() * pool.length)].index;
  }

  let bestScore = -Infinity;
  let best = [];
  legal.forEach((index) => {
    const adjacent = neighbors(index, board);
    const limit = capacity(index, board);
    const willBurst = board[index].count + 1 >= limit;
    const enemyValue = adjacent.reduce((total, neighbor) => total + (board[neighbor].owner >= 0 && board[neighbor].owner !== player ? board[neighbor].count + 2 : 0), 0);
    const threatened = adjacent.some((neighbor) => board[neighbor].owner !== player && board[neighbor].owner >= 0 && board[neighbor].count === capacity(neighbor, board) - 1);
    let score = (willBurst ? 18 + enemyValue * 5 : 0) + (limit === 2 ? 6 : limit === 3 ? 2 : 0) + board[index].count * 2 - (threatened && !willBurst ? 7 : 0) + random();
    if (difficulty === "master" && willBurst) {
      const sim = resolveMove(board, index, player);
      if (sim) {
        const counts = orbCounts(sim.board, 2);
        score += sim.bursts.length * 4 + (counts[player] - counts[1 - player]) * 3;
      }
    }
    if (score > bestScore) { bestScore = score; best = [index]; }
    else if (score === bestScore) best.push(index);
  });
  return best[Math.floor(random() * best.length)];
}
