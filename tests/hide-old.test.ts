import { describe, expect, it } from 'vitest';
import { columnView, emptyFilter, hideOldDays, isOlderThan, type BoardFilter } from '../src/shared/filter';
import type { Thread } from '../src/shared/types';

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse('2026-12-04T12:00:00Z');
const ago = (days: number) => new Date(now - days * DAY).toISOString();
const t = (id: string, updatedAt?: string, extra: Partial<Thread> = {}): Thread => ({ id, title: id, source: 'api', updatedAt, ...extra });
const ids = (ts: Thread[]) => ts.map((x) => x.id);

describe('isOlderThan', () => {
  it('is off without a cutoff', () => {
    expect(isOlderThan(t('a', ago(400)), undefined, now)).toBe(false);
  });

  it('keeps cards without a valid date visible', () => {
    expect(isOlderThan(t('a'), 7, now)).toBe(false);
    expect(isOlderThan(t('a', ''), 7, now)).toBe(false);
    expect(isOlderThan(t('a', 'garbage'), 7, now)).toBe(false);
  });

  it('hides only cards strictly past the cutoff', () => {
    expect(isOlderThan(t('a', ago(7)), 7, now)).toBe(false);
    expect(isOlderThan(t('a', new Date(now - 7 * DAY - 1).toISOString()), 7, now)).toBe(true);
    expect(isOlderThan(t('a', ago(29)), 30, now)).toBe(false);
    expect(isOlderThan(t('a', ago(31)), 30, now)).toBe(true);
  });

  it('treats future dates as recent', () => {
    expect(isOlderThan(t('a', ago(-2)), 7, now)).toBe(false);
  });
});

describe('hideOldDays', () => {
  it('accepts only the offered choices', () => {
    expect(hideOldDays(7)).toBe(7);
    expect(hideOldDays(30)).toBe(30);
    expect(hideOldDays(undefined)).toBeUndefined();
    expect(hideOldDays(14)).toBeUndefined();
    expect(hideOldDays('7')).toBeUndefined();
  });
});

describe('columnView', () => {
  const cards = [t('new', ago(1)), t('mid', ago(10), { state: 'idle' }), t('old', ago(40)), t('nodate')];

  it('shows everything when the setting is off', () => {
    expect(columnView(cards, emptyFilter(), { now })).toEqual({ shown: cards, old: 0, filtering: false });
  });

  it('hides old cards, keeps undated ones and counts like a filter', () => {
    const v = columnView(cards, emptyFilter(), { hideOlderThan: 7, now });
    expect(ids(v.shown)).toEqual(['new', 'nodate']);
    expect(v.old).toBe(2);
    expect(v.filtering).toBe(true);
    expect(ids(columnView(cards, emptyFilter(), { hideOlderThan: 30, now }).shown)).toEqual(['new', 'mid', 'nodate']);
  });

  it('is not a filter when nothing is old', () => {
    expect(columnView([t('new', ago(1))], emptyFilter(), { hideOlderThan: 7, now }).filtering).toBe(false);
  });

  it('reveals old cards on demand but still reports how many there are', () => {
    const v = columnView(cards, emptyFilter(), { hideOlderThan: 7, revealOld: true, now });
    expect(ids(v.shown)).toEqual(ids(cards));
    expect(v.old).toBe(2);
    expect(v.filtering).toBe(false);
  });

  it('applies search and status filters first, and counts only matching old cards', () => {
    const search: BoardFilter = { query: 'o', states: new Set() }; // matches "old" and "nodate"
    const v = columnView(cards, search, { hideOlderThan: 7, now });
    expect(ids(v.shown)).toEqual(['nodate']);
    expect(v.old).toBe(1);
    const idle: BoardFilter = { query: '', states: new Set(['idle']) };
    const w = columnView(cards, idle, { hideOlderThan: 7, now });
    expect(w).toEqual({ shown: [], old: 1, filtering: true });
  });
});
