import test from "node:test";
import assert from "node:assert/strict";
import { capacity, chooseAiMove, createBoard, fittedCellSize, fluxGateId, fluxPartner, isLegalMove, matchWinner, neighbors, orbCounts, playedCell, resolveMove } from "./core.js";

test("corners, edges, and center cells have the correct critical mass", () => {
  assert.equal(capacity(0), 2); assert.equal(capacity(1), 3); assert.equal(capacity(7), 4);
  assert.deepEqual(neighbors(0).sort((a, b) => a - b), [1, 6]);
});

test("cell sizing keeps the complete grid inside its measured space", () => {
  assert.equal(fittedCellSize(376, 566), 62);
  assert.equal(fittedCellSize(222, 300), 33);
  assert.equal(fittedCellSize(1000, 1000), 62);
});

test("paired Flux Gates route a burst to the far side of the board", () => {
  assert.equal(fluxGateId(8), fluxGateId(45));
  assert.equal(fluxGateId(9), fluxGateId(44));
  assert.equal(fluxPartner(8), 45);
  assert.equal(fluxPartner(45), 8);
  assert.equal(fluxPartner(0), -1);
  assert.equal(capacity(8), 5);
  assert.ok(neighbors(8).includes(45));
  const board = createBoard();
  board[8] = { owner: 0, count: 4 };
  const result = resolveMove(board, 8, 0);
  assert.deepEqual(result.board[8], { owner: -1, count: 0 });
  assert.deepEqual(result.board[45], { owner: 0, count: 1 });
});

test("moves are allowed only on empty or owned cells", () => {
  const board = createBoard(); board[3] = { owner: 1, count: 1 };
  assert.equal(isLegalMove(board, 2, 0), true); assert.equal(isLegalMove(board, 3, 0), false); assert.equal(resolveMove(board, 3, 0), null);
});

test("a corner bursts and preserves total orb count", () => {
  const board = createBoard(); board[0] = { owner: 0, count: 1 };
  const result = resolveMove(board, 0, 0);
  assert.deepEqual(result.board[0], { owner: -1, count: 0 });
  assert.deepEqual(result.board[1], { owner: 0, count: 1 });
  assert.deepEqual(result.board[6], { owner: 0, count: 1 });
  assert.deepEqual(result.bursts, [{ from: 0, to: [6, 1] }]);
});

test("the played cell is found for normal and bursting remote moves", () => {
  const board = createBoard();
  const normal = resolveMove(board, 8, 0);
  assert.equal(playedCell(board, normal.board, normal.bursts), 8);
  board[0] = { owner: 0, count: 1 };
  const burst = resolveMove(board, 0, 0);
  assert.equal(playedCell(board, burst.board, burst.bursts), 0);
});

test("bursts capture enemy cells and trigger a second reaction", () => {
  const board = createBoard(); board[0] = { owner: 0, count: 1 }; board[1] = { owner: 1, count: 2 };
  const result = resolveMove(board, 0, 0);
  assert.equal(result.bursts.length, 2); assert.equal(result.board[1].owner, -1);
  assert.equal(result.board[0].owner, 0); assert.equal(result.board[2].owner, 0); assert.equal(result.board[7].owner, 0);
  assert.deepEqual(orbCounts(result.board, 2), [4, 0]);
});

test("AI returns a legal move and favors an immediate capture", () => {
  const board = createBoard(); board[0] = { owner: 1, count: 1 }; board[1] = { owner: 0, count: 1 };
  assert.equal(chooseAiMove(board, 1, () => 0), 0);
});

test("the last empty cell ends play by orb count, including a draw", () => {
  const board = createBoard().map((_, i) => ({ owner: i % 2, count: 1 }));
  board[0] = { owner: -1, count: 0 };
  const moved = [true, true];
  assert.equal(matchWinner(board, moved), null);
  assert.equal(matchWinner(resolveMove(board, 0, 0).board, moved), -1);
  board[7].count = 2;
  assert.equal(matchWinner(resolveMove(board, 0, 0).board, moved), 1);
});

test("a dense cascade stops once all rival dots are captured", () => {
  const board = createBoard().map((_, i) => ({ owner: i % 2, count: capacity(i) - 1 }));
  board[53] = { owner: -1, count: 0 };
  const result = resolveMove(board, 0, 0);
  assert.ok(result.bursts.length < 500);
  assert.equal(matchWinner(result.board, [true, true]), 0);
  assert.equal(matchWinner(result.board, [true, true, false]), null);
});
