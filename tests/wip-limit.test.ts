import { describe, expect, it } from 'vitest';
import { applyColumnAction, boardColumns, columnCounter, isOverLimit, parseWipLimit } from '../src/shared/columns';
import { emptyBoard, type ColumnDef, type ProjectBoard } from '../src/shared/types';

const col = (b: ProjectBoard, id: string) => boardColumns(b).find((c) => c.id === id)!;

describe('parseWipLimit', () => {
  it('treats empty and 0 as no limit', () => {
    expect(parseWipLimit('')).toBeUndefined();
    expect(parseWipLimit('  ')).toBeUndefined();
    expect(parseWipLimit('0')).toBeUndefined();
  });

  it('accepts whole numbers from 1 to 999', () => {
    expect(parseWipLimit(' 4 ')).toBe(4);
    expect(parseWipLimit('999')).toBe(999);
  });

  it('rejects anything else', () => {
    for (const v of ['-1', '2.5', 'abc', '1000', '1e2']) expect(parseWipLimit(v)).toBeNull();
  });
});

describe('isOverLimit', () => {
  const c: ColumnDef = { id: 'in_progress', title: 'In progress', wipLimit: 3 };
  it('is over only when the count exceeds the limit', () => {
    expect(isOverLimit(c, 2)).toBe(false);
    expect(isOverLimit(c, 3)).toBe(false);
    expect(isOverLimit(c, 4)).toBe(true);
  });
  it('is never over without a limit', () => {
    expect(isOverLimit({ id: 'open', title: 'Open' }, 100)).toBe(false);
  });
});

describe('columnCounter', () => {
  const plain: ColumnDef = { id: 'open', title: 'Open' };
  const limited: ColumnDef = { ...plain, wipLimit: 4 };
  it('keeps the old format without a limit', () => {
    expect(columnCounter(plain, 5, 5, false)).toBe('5');
    expect(columnCounter(plain, 2, 5, true)).toBe('2 / 5');
  });
  it('compares the total with the limit, also while filtering', () => {
    expect(columnCounter(limited, 5, 5, false)).toBe('5 / 4');
    expect(columnCounter(limited, 2, 5, true)).toBe('2 · 5 / 4');
  });
});

describe('wip column action', () => {
  it('sets, changes and clears the limit', () => {
    let b = applyColumnAction(emptyBoard(), { type: 'wip', id: 'in_progress', limit: 3 });
    expect(col(b, 'in_progress').wipLimit).toBe(3);
    b = applyColumnAction(b, { type: 'wip', id: 'in_progress', limit: 5 });
    expect(col(b, 'in_progress').wipLimit).toBe(5);
    b = applyColumnAction(b, { type: 'wip', id: 'in_progress', limit: 0 });
    expect('wipLimit' in col(b, 'in_progress')).toBe(false);
    b = applyColumnAction(b, { type: 'wip', id: 'in_progress', limit: 2 });
    b = applyColumnAction(b, { type: 'wip', id: 'in_progress' });
    expect(col(b, 'in_progress').wipLimit).toBeUndefined();
  });

  it('keeps other column fields', () => {
    let b = applyColumnAction(emptyBoard(), { type: 'color', id: 'open', color: '#2f7fc1' });
    b = applyColumnAction(b, { type: 'wip', id: 'open', limit: 2 });
    expect(col(b, 'open')).toEqual({ id: 'open', title: 'Open', color: '#2f7fc1', wipLimit: 2 });
  });

  it('ignores no-ops, invalid limits and unknown columns', () => {
    const b = applyColumnAction(emptyBoard(), { type: 'wip', id: 'open', limit: 2 });
    expect(applyColumnAction(b, { type: 'wip', id: 'open', limit: 2 })).toBe(b);
    expect(applyColumnAction(b, { type: 'wip', id: 'open', limit: -1 })).toBe(b);
    expect(applyColumnAction(b, { type: 'wip', id: 'open', limit: 2.5 })).toBe(b);
    expect(applyColumnAction(b, { type: 'wip', id: 'open', limit: 1000 })).toBe(b);
    expect(applyColumnAction(b, { type: 'wip', id: 'nope', limit: 3 })).toBe(b);
    const plain = emptyBoard();
    expect(applyColumnAction(plain, { type: 'wip', id: 'open' })).toBe(plain);
  });
});
