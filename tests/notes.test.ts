import { describe, expect, it } from 'vitest';
import { applyBackup, exportBoard, parseBackup, serializeBackup } from '../src/shared/backup';
import { mergeThreads, moveCard } from '../src/shared/board-state';
import { columnView, emptyFilter, matchesFilter } from '../src/shared/filter';
import { keyAction } from '../src/shared/keyboard';
import { cardNote, cleanNote, MAX_NOTE_LENGTH, setCardNote } from '../src/shared/notes';
import { emptyBoard, RESOLVED_COLUMN, type ProjectBoard, type Thread } from '../src/shared/types';

const t = (id: string, extra: Partial<Thread> = {}): Thread => ({ id, title: id, source: 'api', ...extra });

function board(): ProjectBoard {
  const b = mergeThreads(emptyBoard(), [t('a', { title: 'Fix login' }), t('b', { title: 'Write docs' })]);
  return setCardNote(b, 'a', 'check on staging');
}

describe('cleanNote', () => {
  it('trims, collapses whitespace and cuts to the limit', () => {
    expect(cleanNote('  waiting \n for   Bob ')).toBe('waiting for Bob');
    expect(cleanNote('x'.repeat(300))).toHaveLength(MAX_NOTE_LENGTH);
    expect(cleanNote(' \t ')).toBe('');
  });
});

describe('setCardNote', () => {
  it('sets, edits and removes a note', () => {
    const b = board();
    expect(cardNote(b, 'a')).toBe('check on staging');
    expect(cardNote(b, 'b')).toBe('');
    const edited = setCardNote(b, 'a', 'deploy friday');
    expect(cardNote(edited, 'a')).toBe('deploy friday');
    const cleared = setCardNote(edited, 'a', '   ');
    expect(cardNote(cleared, 'a')).toBe('');
    expect(cleared.notes).toEqual({});
  });

  it('returns the same board when nothing changes', () => {
    const b = board();
    expect(setCardNote(b, 'a', '  check   on staging ')).toBe(b);
    expect(setCardNote(b, 'b', '')).toBe(b);
    expect(setCardNote(b, '__proto__', 'x')).toBe(b);
  });

  it('does not mutate the previous board', () => {
    const b = board();
    setCardNote(b, 'b', 'later');
    expect(b.notes).toEqual({ a: 'check on staging' });
  });

  it('ignores inherited keys when reading', () => {
    expect(cardNote(board(), 'toString')).toBe('');
  });

  it('survives moving the card between columns and new thread data', () => {
    let b = moveCard(board(), 'a', RESOLVED_COLUMN, 0);
    b = mergeThreads(b, [t('a', { title: 'Fix login (renamed)' }), t('b')]);
    expect(cardNote(b, 'a')).toBe('check on staging');
  });
});

describe('note search', () => {
  it('matches note text together with other fields', () => {
    const f = { ...emptyFilter(), query: 'staging login' };
    expect(matchesFilter(t('a', { title: 'Fix login' }), f, [], 'check on staging')).toBe(true);
    expect(matchesFilter(t('a', { title: 'Fix login' }), f)).toBe(false);
  });

  it('is used by columnView through noteOf', () => {
    const b = board();
    const f = { ...emptyFilter(), query: 'STAGING' };
    const v = columnView(Object.values(b.threads), f, { now: 0, noteOf: (id) => cardNote(b, id) });
    expect(v.shown.map((x) => x.id)).toEqual(['a']);
  });
});

describe('note shortcut', () => {
  it('maps N on a focused card only', () => {
    expect(keyAction({ key: 'n' }, true)).toEqual({ type: 'note' });
    expect(keyAction({ key: 'n' }, false)).toBeNull();
    expect(keyAction({ key: 'n', ctrlKey: true }, true)).toBeNull();
    expect(keyAction({ key: 'n', altKey: true }, true)).toBeNull();
  });
});

describe('notes in backups', () => {
  it('round-trips through export and import', () => {
    const b = board();
    const parsed = parseBackup(serializeBackup(exportBoard('p1', b)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.notes).toEqual({ a: 'check on staging' });
    const target = setCardNote(mergeThreads(emptyBoard(), [t('a'), t('b')]), 'b', 'old note');
    const { board: next } = applyBackup(target, parsed.backup);
    expect(next.notes).toEqual({ a: 'check on staging' });
  });

  it('cleans notes and drops invalid or unknown ones', () => {
    const file = JSON.stringify({
      ...exportBoard('p1', board()),
      notes: { a: '  long   ' + 'y'.repeat(300), b: 42, c: '   ', z: 'not in this project' },
    });
    const parsed = parseBackup(file);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.notes?.a).toHaveLength(MAX_NOTE_LENGTH);
    expect(Object.keys(parsed.backup.notes ?? {})).toEqual(['a', 'z']);
    const { board: next } = applyBackup(board(), parsed.backup);
    expect(Object.keys(next.notes ?? {})).toEqual(['a']);
  });

  it('rejects a broken notes field', () => {
    const file = JSON.stringify({ ...exportBoard('p1', board()), notes: ['x'] });
    expect(parseBackup(file).ok).toBe(false);
  });

  it('keeps current notes when the file has none', () => {
    const { notes: _drop, ...old } = exportBoard('p1', mergeThreads(emptyBoard(), [t('a')]));
    const parsed = parseBackup(JSON.stringify(old));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.notes).toBeUndefined();
    expect(applyBackup(board(), parsed.backup).board.notes).toEqual({ a: 'check on staging' });
  });
});
