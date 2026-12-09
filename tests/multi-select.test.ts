import { describe, expect, it } from 'vitest';
import { columnCards, inBoardOrder, mergeThreads, moveCard, moveCards } from '../src/shared/board-state';
import { fullDropIndex } from '../src/shared/filter';
import { keyAction, selectionMoveTarget } from '../src/shared/keyboard';
import { emptyBoard, type ProjectBoard, type Thread } from '../src/shared/types';

const t = (id: string, updatedAt: string): Thread => ({ id, title: id, source: 'api', updatedAt });
const ids = (b: ProjectBoard, col: string) => columnCards(b, col).map((x) => x.id);

/** open: a b c d (top to bottom), in_progress: x y */
function board(): ProjectBoard {
  let b = mergeThreads(emptyBoard(), [
    t('a', '2026-01-04'),
    t('b', '2026-01-03'),
    t('c', '2026-01-02'),
    t('d', '2026-01-01'),
    t('x', '2026-01-02'),
    t('y', '2026-01-01'),
  ]);
  b = moveCard(b, 'x', 'in_progress', 0);
  b = moveCard(b, 'y', 'in_progress', 1);
  return b;
}

describe('moveCards', () => {
  it('moves cards from different columns as one block, keeping their order', () => {
    const b = moveCards(board(), ['b', 'x', 'd'], 'resolved', 0);
    expect(ids(b, 'resolved')).toEqual(['b', 'x', 'd']);
    expect(ids(b, 'open')).toEqual(['a', 'c']);
    expect(ids(b, 'in_progress')).toEqual(['y']);
    expect(['b', 'x', 'd'].map((id) => b.entries[id].column)).toEqual(['resolved', 'resolved', 'resolved']);
  });

  it('counts the target index without the moved cards', () => {
    // open without b and d is [a, c]; index 1 is between a and c.
    const b = moveCards(board(), ['b', 'd'], 'open', 1);
    expect(ids(b, 'open')).toEqual(['a', 'b', 'd', 'c']);
  });

  it('clamps the index and inserts into the middle of another column', () => {
    expect(ids(moveCards(board(), ['a', 'c'], 'in_progress', 99), 'in_progress')).toEqual(['x', 'y', 'a', 'c']);
    expect(ids(moveCards(board(), ['a', 'c'], 'in_progress', 1), 'in_progress')).toEqual(['x', 'a', 'c', 'y']);
    expect(ids(moveCards(board(), ['a'], 'in_progress', -3), 'in_progress')).toEqual(['a', 'x', 'y']);
  });

  it('ignores unknown and repeated ids, and returns the same board when nothing moves', () => {
    const b0 = board();
    expect(moveCards(b0, [], 'open', 0)).toBe(b0);
    expect(moveCards(b0, ['nope'], 'open', 0)).toBe(b0);
    const b = moveCards(b0, ['c', 'nope', 'c', 'a'], 'resolved', 0);
    expect(ids(b, 'resolved')).toEqual(['c', 'a']);
    expect(b.entries.nope).toBeUndefined();
  });

  it('does not change the input board', () => {
    const b0 = board();
    const before = JSON.stringify(b0);
    moveCards(b0, ['a', 'x'], 'resolved', 0);
    expect(JSON.stringify(b0)).toBe(before);
  });
});

describe('inBoardOrder', () => {
  it('orders a selection column by column, top to bottom', () => {
    const grid = [['a', 'b', 'c'], ['x', 'y'], []];
    expect(inBoardOrder(grid, new Set(['y', 'c', 'a', 'gone']))).toEqual(['a', 'c', 'y']);
  });
});

describe('fullDropIndex with several dragged cards', () => {
  it('excludes all dragged cards', () => {
    // full: a h b c (h hidden by a filter); visible: a b c; dragging a and b.
    expect(fullDropIndex(['a', 'h', 'b', 'c'], ['a', 'b', 'c'], 0, ['a', 'b'])).toBe(1);
    expect(fullDropIndex(['a', 'h', 'b', 'c'], ['a', 'b', 'c'], 1, ['a', 'b'])).toBe(2);
  });
});

describe('selection keyboard moves', () => {
  const grid = [['a', 'b', 'c', 'd'], ['x', 'y'], []];

  it('maps Space on a card to select', () => {
    expect(keyAction({ key: ' ' }, true)).toEqual({ type: 'select' });
    expect(keyAction({ key: ' ' }, false)).toBeNull();
    expect(keyAction({ key: ' ', ctrlKey: true }, true)).toBeNull();
  });

  it('moves the block to the next column at the focused card row (others taken out)', () => {
    // Without b, d is at row 2 of [a, c, d]; the next column has 2 cards → index 2.
    expect(selectionMoveTarget(grid, 'd', ['b', 'd'], 'right')).toEqual({ col: 1, index: 2 });
    expect(selectionMoveTarget(grid, 'x', ['x', 'b'], 'left')).toEqual({ col: 0, index: 0 });
  });

  it('moves up and down among the cards that are not selected', () => {
    // Without c: [a, b, d]; b is at row 1 → up = index 0.
    expect(selectionMoveTarget(grid, 'b', ['b', 'c'], 'up')).toEqual({ col: 0, index: 0 });
    // Without a: [b, c, d]; d is last → can't go down.
    expect(selectionMoveTarget(grid, 'd', ['a', 'd'], 'down')).toBeNull();
  });

  it('works like a single move when only one card is selected', () => {
    expect(selectionMoveTarget(grid, 'b', ['b'], 'right')).toEqual({ col: 1, index: 1 });
    expect(selectionMoveTarget(grid, 'b', [], 'right')).toEqual({ col: 1, index: 1 });
  });
});
