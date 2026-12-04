import { describe, expect, it } from 'vitest';
import { exportBoard, parseBackup, serializeBackup, BACKUP_FORMAT, applyBackup } from '../src/shared/backup';
import { applyColumnAction, boardColumns, COLLAPSED_WIDTH, gridTemplate, isCollapsed } from '../src/shared/columns';
import { moveTarget, nextFocus } from '../src/shared/keyboard';
import { emptyBoard, type ProjectBoard } from '../src/shared/types';

const col = (b: ProjectBoard, id: string) => boardColumns(b).find((c) => c.id === id)!;

describe('collapse columns', () => {
  it('boards saved before this change load expanded', () => {
    expect(boardColumns(emptyBoard()).some(isCollapsed)).toBe(false);
    const old: ProjectBoard = { ...emptyBoard(), columns: [{ id: 'open', title: 'Open' }, { id: 'resolved', title: 'Done' }] };
    expect(boardColumns(old).map(isCollapsed)).toEqual([false, false]);
  });

  it('collapses and expands a column, keeping its other settings', () => {
    let b = applyColumnAction(emptyBoard(), { type: 'wip', id: 'resolved', limit: 3 });
    b = applyColumnAction(b, { type: 'collapse', id: 'resolved', collapsed: true });
    expect(col(b, 'resolved')).toEqual({ id: 'resolved', title: 'Resolved', wipLimit: 3, collapsed: true });
    b = applyColumnAction(b, { type: 'collapse', id: 'resolved', collapsed: false });
    expect(col(b, 'resolved')).toEqual({ id: 'resolved', title: 'Resolved', wipLimit: 3 });
  });

  it('returns the same board for no-ops and unknown columns', () => {
    const b = emptyBoard();
    expect(applyColumnAction(b, { type: 'collapse', id: 'open', collapsed: false })).toBe(b);
    expect(applyColumnAction(b, { type: 'collapse', id: 'nope', collapsed: true })).toBe(b);
    const c = applyColumnAction(b, { type: 'collapse', id: 'open', collapsed: true });
    expect(applyColumnAction(c, { type: 'collapse', id: 'open', collapsed: true })).toBe(c);
  });

  it('keeps cards and order when collapsing', () => {
    const b: ProjectBoard = { ...emptyBoard(), order: { open: ['x'], in_progress: [], resolved: [] } };
    const c = applyColumnAction(b, { type: 'collapse', id: 'open', collapsed: true });
    expect(c.order).toEqual(b.order);
    expect(c.entries).toEqual(b.entries);
  });

  it('gives collapsed columns a narrow grid track', () => {
    const b = applyColumnAction(emptyBoard(), { type: 'collapse', id: 'in_progress', collapsed: true });
    expect(gridTemplate(boardColumns(b))).toBe(`minmax(240px, 1fr) ${COLLAPSED_WIDTH} minmax(240px, 1fr) 150px`);
  });

  it('is included in export and import', () => {
    const b = applyColumnAction(emptyBoard(), { type: 'collapse', id: 'resolved', collapsed: true });
    const r = parseBackup(serializeBackup(exportBoard('chan_1', b)));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.backup.columns.find((c) => c.id === 'resolved')?.collapsed).toBe(true);
    expect(col(applyBackup(emptyBoard(), r.backup).board, 'resolved').collapsed).toBe(true);
  });

  it('accepts only `collapsed: true` from a file', () => {
    const r = parseBackup(
      JSON.stringify({
        format: BACKUP_FORMAT,
        version: 1,
        projectId: 'chan_1',
        columns: [
          { id: 'open', title: 'Open', collapsed: 'yes' },
          { id: 'resolved', title: 'Resolved', collapsed: false },
        ],
      }),
    );
    expect(r.ok && r.backup.columns).toEqual([
      { id: 'open', title: 'Open' },
      { id: 'resolved', title: 'Resolved' },
    ]);
  });
});

describe('keyboard skips collapsed columns', () => {
  // Open [a, b], In progress (collapsed) [c], Custom [], Resolved [d]
  const grid = [['a', 'b'], ['c'], [], ['d']];
  const skip = [false, true, false, false];

  it('moves focus over a collapsed column', () => {
    expect(nextFocus(grid, 'a', 'right', skip)).toBe('d');
    expect(nextFocus(grid, 'd', 'left', skip)).toBe('a');
    expect(nextFocus(grid, 'a', 'right')).toBe('c');
  });

  it('never focuses a card of a collapsed column', () => {
    expect(nextFocus([['x'], ['a']], null, 'down', [true])).toBe('a');
    expect(nextFocus([['x']], 'x', 'down', [true])).toBeNull();
  });

  it('moves a card past a collapsed column', () => {
    expect(moveTarget(grid, 'b', 'right', skip)).toEqual({ col: 2, index: 0 });
    expect(moveTarget(grid, 'b', 'right')).toEqual({ col: 1, index: 1 });
    expect(moveTarget([['a'], ['x']], 'a', 'right', [false, true])).toBeNull();
  });
});
