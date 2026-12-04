import { describe, expect, it } from 'vitest';
import { columnCards, mergeThreads, moveCard, sortColumn, sortColumnByActivity } from '../src/shared/board-state';
import { emptyBoard, type ProjectBoard, type Thread } from '../src/shared/types';

const t = (id: string, updatedAt?: string, title = id): Thread => ({ id, title, source: 'api', updatedAt });
const order = (b: ProjectBoard, col = 'open') => columnCards(b, col).map((x) => x.id);

/** A board whose Open column shows `ids` in that manual order. */
function boardWith(threads: Thread[], ids: string[]): ProjectBoard {
  const b = mergeThreads(emptyBoard(), threads);
  return { ...b, order: { ...b.order, open: ids } };
}

describe('sortColumnByActivity', () => {
  it('puts the newest activity first and saves it as the manual order', () => {
    const b = boardWith([t('a', '2026-12-01T10:00:00Z'), t('b', '2026-12-03T10:00:00Z'), t('c', '2026-12-02T10:00:00Z')], ['a', 'b', 'c']);
    const s = sortColumnByActivity(b, 'open');
    expect(order(s)).toEqual(['b', 'c', 'a']);
    expect(s.order.open).toEqual(['b', 'c', 'a']);
  });

  it('keeps the current relative order for ties', () => {
    const same = '2026-12-02T10:00:00Z';
    const b = boardWith([t('a', same), t('b', '2026-12-03T00:00:00Z'), t('c', same), t('d', '2026-12-02T10:00:00.000Z')], ['c', 'a', 'd', 'b']);
    expect(order(sortColumnByActivity(b, 'open'))).toEqual(['b', 'c', 'a', 'd']);
  });

  it('sends missing and invalid dates to the bottom, keeping their order', () => {
    const b = boardWith([t('a'), t('b', 'not a date'), t('c', '2026-12-01T00:00:00Z'), t('d', '')], ['b', 'a', 'c', 'd']);
    expect(order(sortColumnByActivity(b, 'open'))).toEqual(['c', 'b', 'a', 'd']);
  });

  it('only touches the given column and returns the same board when already sorted', () => {
    let b = boardWith([t('a', '2026-12-01T00:00:00Z'), t('b', '2026-12-02T00:00:00Z'), t('x', '2026-12-03T00:00:00Z')], ['a', 'b']);
    b = moveCard(b, 'x', 'in_progress', 0);
    const s = sortColumnByActivity(b, 'open');
    expect(s.order.in_progress).toEqual(['x']);
    expect(order(s)).toEqual(['b', 'a']);
    expect(sortColumnByActivity(s, 'open')).toBe(s);
  });

  it('dragging after a sort works as before', () => {
    const b = sortColumnByActivity(boardWith([t('a', '2026-12-01T00:00:00Z'), t('b', '2026-12-02T00:00:00Z')], ['a', 'b']), 'open');
    expect(order(moveCard(b, 'a', 'open', 0))).toEqual(['a', 'b']);
  });

  it('sorts an empty column to an empty order', () => {
    const b = emptyBoard();
    expect(sortColumnByActivity(b, 'in_progress')).toBe(b);
  });
});

describe('sortColumn by title', () => {
  it('sorts A to Z, case-insensitive and numeric, stable for equal titles', () => {
    const b = boardWith([t('1', undefined, 'beta'), t('2', undefined, 'Alpha'), t('3', undefined, 'item 10'), t('4', undefined, 'item 9'), t('5', undefined, 'alpha')], ['1', '5', '2', '3', '4']);
    expect(order(sortColumn(b, 'open', 'title'))).toEqual(['5', '2', '1', '4', '3']);
  });
});
