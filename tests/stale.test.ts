import { describe, expect, it } from 'vitest';
import { applyBackup, exportBoard, parseBackup, serializeBackup } from '../src/shared/backup';
import { columnView, daysSince, emptyFilter, isFilterActive, isStale, matchesFilter, staleDays } from '../src/shared/filter';
import { emptyBoard, type ProjectBoard, type Thread } from '../src/shared/types';

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse('2026-12-11T12:00:00Z');
const ago = (days: number) => new Date(now - days * DAY).toISOString();
const t = (id: string, updatedAt?: string, extra: Partial<Thread> = {}): Thread => ({ id, title: id, source: 'api', updatedAt, ...extra });

describe('staleDays', () => {
  it('accepts only the offered choices', () => {
    expect(staleDays(3)).toBe(3);
    expect(staleDays(7)).toBe(7);
    expect(staleDays(14)).toBe(14);
    expect(staleDays(undefined)).toBeUndefined();
    expect(staleDays(0)).toBeUndefined();
    expect(staleDays(30)).toBeUndefined();
    expect(staleDays('7')).toBeUndefined();
  });
});

describe('isStale', () => {
  it('is off without a setting', () => {
    expect(isStale(t('a', ago(100)), 'open', undefined, now)).toBe(false);
  });

  it('marks cards with no activity past the cutoff', () => {
    expect(isStale(t('a', ago(8)), 'open', 7, now)).toBe(true);
    expect(isStale(t('a', ago(8)), 'col_custom', 7, now)).toBe(true);
    expect(isStale(t('a', ago(7)), 'open', 7, now)).toBe(false);
    expect(isStale(t('a', ago(2)), 'in_progress', 3, now)).toBe(false);
  });

  it('never marks Resolved or resolved threads', () => {
    expect(isStale(t('a', ago(30)), 'resolved', 7, now)).toBe(false);
    expect(isStale(t('a', ago(30), { resolved: true }), 'open', 7, now)).toBe(false);
  });

  it('never marks threads Claude is working on', () => {
    expect(isStale(t('a', ago(30), { state: 'working' }), 'open', 7, now)).toBe(false);
    expect(isStale(t('a', ago(30), { state: 'Working' }), 'open', 7, now)).toBe(false);
    expect(isStale(t('a', ago(30), { state: 'needs_input' }), 'open', 7, now)).toBe(true);
  });

  it('never marks cards without a valid date', () => {
    expect(isStale(t('a'), 'open', 3, now)).toBe(false);
    expect(isStale(t('a', 'garbage'), 'open', 3, now)).toBe(false);
  });

  it('treats a card without an entry yet as not resolved', () => {
    expect(isStale(t('a', ago(10)), undefined, 7, now)).toBe(true);
  });
});

describe('daysSince', () => {
  it('counts whole days and is 0 when unknown or in the future', () => {
    expect(daysSince(t('a', ago(9.5)), now)).toBe(9);
    expect(daysSince(t('a'), now)).toBe(0);
    expect(daysSince(t('a', ago(-1)), now)).toBe(0);
  });
});

describe('Stale filter', () => {
  it('counts as an active filter and keeps only stale cards', () => {
    const f = { ...emptyFilter(), stale: true };
    expect(isFilterActive(f)).toBe(true);
    expect(matchesFilter(t('a'), f, [], '', true)).toBe(true);
    expect(matchesFilter(t('a'), f)).toBe(false);
    expect(matchesFilter(t('a'), emptyFilter(), [], '', false)).toBe(true);
  });

  it('combines with search and status chips', () => {
    const cards = [
      t('fix login', ago(10), { state: 'idle' }),
      t('fix signup', ago(10), { state: 'failed' }),
      t('docs', ago(10), { state: 'idle' }),
      t('fix logout', ago(1), { state: 'idle' }),
    ];
    const stale = new Set(['fix login', 'fix signup', 'docs']);
    const f = { query: 'fix', states: new Set(['idle']), stale: true };
    const v = columnView(cards, f, { now, staleOf: (id) => stale.has(id) });
    expect(v.shown.map((x) => x.id)).toEqual(['fix login']);
    expect(v.filtering).toBe(true);
  });
});

describe('stale setting in export/import', () => {
  const board = (extra: Partial<ProjectBoard> = {}): ProjectBoard => ({
    ...emptyBoard(),
    threads: { a: t('a', ago(1)) },
    entries: { a: { column: 'open' } },
    order: { open: ['a'], in_progress: [], resolved: [] },
    ...extra,
  });
  const roundTrip = (from: ProjectBoard) => {
    const r = parseBackup(serializeBackup(exportBoard('chan_1', from, new Date(now))));
    if (!r.ok) throw new Error(r.error);
    return r.backup;
  };

  it('exports the setting, 0 when off', () => {
    expect(exportBoard('chan_1', board({ staleAfter: 7 })).staleAfter).toBe(7);
    expect(exportBoard('chan_1', board()).staleAfter).toBe(0);
  });

  it('imports the setting and turns it off from an "off" file', () => {
    expect(applyBackup(board(), roundTrip(board({ staleAfter: 14 }))).board.staleAfter).toBe(14);
    const off = applyBackup(board({ staleAfter: 3 }), roundTrip(board())).board;
    expect('staleAfter' in off).toBe(false);
  });

  it('keeps the current setting for files made before it existed', () => {
    const backup = roundTrip(board());
    delete backup.staleAfter;
    expect(applyBackup(board({ staleAfter: 3 }), backup).board.staleAfter).toBe(3);
  });

  it('turns an unknown value off instead of failing', () => {
    const raw = JSON.parse(serializeBackup(exportBoard('chan_1', board())));
    raw.staleAfter = 5;
    const r = parseBackup(JSON.stringify(raw));
    expect(r.ok && r.backup.staleAfter).toBe(0);
  });
});
