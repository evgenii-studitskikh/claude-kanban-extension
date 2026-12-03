import { describe, expect, it } from 'vitest';
import { columnCards, mergeThreads } from '../src/shared/board-state';
import {
  applyBackup,
  backupFileName,
  BACKUP_FORMAT,
  BACKUP_VERSION,
  exportBoard,
  parseBackup,
  serializeBackup,
} from '../src/shared/backup';
import { applyColumnAction, boardColumns } from '../src/shared/columns';
import { emptyBoard, type ProjectBoard, type Thread } from '../src/shared/types';

const t = (id: string, extra: Partial<Thread> = {}): Thread => ({ id, title: id, source: 'api', ...extra });
const now = new Date('2026-12-03T10:00:00Z');

function sampleBoard(): ProjectBoard {
  let b = mergeThreads(emptyBoard(), [t('a'), t('b'), t('c', { resolved: true })]);
  b = applyColumnAction(b, { type: 'add', title: 'Review', color: '#2f7fc1' });
  const review = boardColumns(b)[2].id;
  b = applyColumnAction(b, { type: 'wip', id: review, limit: 2 });
  b = { ...b, entries: { ...b.entries, b: { ...b.entries.b, column: review } }, order: { ...b.order, [review]: ['b'] } };
  return { ...b, listEndpoint: 'https://claude.ai/x', threads: { ...b.threads, a: { ...b.threads.a, lastMessage: 'secret' } } };
}

const parse = (o: unknown) => parseBackup(JSON.stringify(o));
const valid = (extra: Record<string, unknown> = {}) => ({
  format: BACKUP_FORMAT,
  version: 1,
  projectId: 'chan_1',
  columns: [
    { id: 'open', title: 'Open' },
    { id: 'resolved', title: 'Resolved' },
  ],
  entries: {},
  order: {},
  ...extra,
});

describe('export', () => {
  it('exports only the layout', () => {
    const b = sampleBoard();
    const out = exportBoard('chan_1', b, now);
    expect(out.format).toBe(BACKUP_FORMAT);
    expect(out.version).toBe(BACKUP_VERSION);
    expect(out.exportedAt).toBe('2026-12-03T10:00:00.000Z');
    expect(out.columns.map((c) => c.title)).toEqual(['Open', 'In progress', 'Review', 'Resolved']);
    expect(out.columns[2]).toMatchObject({ color: '#2f7fc1', wipLimit: 2 });
    expect(out.entries.c).toEqual({ column: 'resolved' });
    const text = serializeBackup(out);
    expect(text).not.toContain('secret');
    expect(text).not.toContain('listEndpoint');
    expect(text).not.toContain('lastNativeResolved');
  });

  it('round-trips through parse and apply', () => {
    const b = sampleBoard();
    const parsed = parseBackup(serializeBackup(exportBoard('chan_1', b, now)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const target = mergeThreads(emptyBoard(), [t('a'), t('b'), t('c', { resolved: true })]);
    const { board, summary } = applyBackup(target, parsed.backup);
    expect(boardColumns(board)).toEqual(boardColumns(b));
    const review = boardColumns(b)[2].id;
    expect(columnCards(board, review).map((x) => x.id)).toEqual(['b']);
    expect(summary).toEqual({ columns: 4, placed: 3, ignored: 0 });
  });

  it('makes a safe file name', () => {
    expect(backupFileName('chan_01Ab', now)).toBe('claude-kanban-chan_01Ab-2026-12-03.json');
    expect(backupFileName('../x y', now)).toBe('claude-kanban-_x_y-2026-12-03.json');
  });
});

describe('parseBackup', () => {
  it('accepts a minimal valid file', () => {
    const r = parse(valid());
    expect(r.ok).toBe(true);
  });

  it.each([
    ['not JSON', '{oops', 'not valid JSON'],
    ['an array', '[]', 'not a Kanban board backup'],
    ['another format', JSON.stringify({ format: 'x' }), 'not a Kanban board backup'],
  ])('rejects %s', (_name, text, msg) => {
    const r = parseBackup(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(msg);
  });

  it('rejects bad versions, projects and columns', () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ version: '1' }, 'format version'],
      [{ version: 0 }, 'format version'],
      [{ version: BACKUP_VERSION + 1 }, 'newer version'],
      [{ projectId: 5 }, 'project id'],
      [{ columns: [] }, 'no columns'],
      [{ columns: 'x' }, 'no columns'],
      [{ columns: [{ id: 'a b', title: 'X' }] }, 'invalid id'],
      [{ columns: [{ id: 'a', title: 'X' }, { id: 'a', title: 'Y' }] }, 'twice'],
      [{ columns: [{ id: 'a', title: '   ' }] }, 'no title'],
      [{ columns: Array.from({ length: 51 }, (_, i) => ({ id: `c${i}`, title: 'X' })) }, 'too many'],
      [{ entries: [] }, 'card list'],
      [{ order: 'x' }, 'card order'],
    ];
    for (const [extra, msg] of cases) {
      const r = parse(valid(extra));
      expect(r.ok, JSON.stringify(extra)).toBe(false);
      if (!r.ok) expect(r.error).toContain(msg);
    }
  });

  it('drops unsafe colors, bad WIP limits, bad cards and orders of unknown columns', () => {
    const r = parse(
      valid({
        columns: [
          { id: 'open', title: '  Inbox  ', color: 'red;background:url(x)', wipLimit: 1000 },
          { id: 'col_x', title: 'Doing', color: '#AABBCC', wipLimit: 3 },
        ],
        entries: { a: { column: 'col_x' }, b: 'open', c: { column: 7 } },
        order: { col_x: ['a', 'a', 5, ''], ghost: ['a'], open: 'x' },
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.backup.columns).toEqual([
      { id: 'open', title: 'Inbox' },
      { id: 'col_x', title: 'Doing', color: '#AABBCC', wipLimit: 3 },
    ]);
    expect(r.backup.entries).toEqual({ a: { column: 'col_x' } });
    expect(r.backup.order).toEqual({ col_x: ['a'] });
  });

  it('does not let a __proto__ key through', () => {
    const r = parseBackup(JSON.stringify(valid()).replace('"entries":{}', '"entries":{"__proto__":{"column":"open"}}'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.backup.entries)).toEqual([]);
    expect(Object.getPrototypeOf(r.backup.entries)).toBe(Object.prototype);
  });

  it('rejects huge files', () => {
    const r = parseBackup(' '.repeat(5 * 1024 * 1024 + 1));
    expect(r.ok).toBe(false);
  });
});

describe('applyBackup', () => {
  const board = () =>
    mergeThreads(emptyBoard(), [t('a'), t('b'), t('c', { resolved: true }), t('d', { resolved: false })]);

  it('ignores unknown threads and sends unknown columns to Open', () => {
    const r = parse(
      valid({
        columns: [
          { id: 'open', title: 'Open' },
          { id: 'col_x', title: 'Doing' },
        ],
        entries: { a: { column: 'col_x' }, b: { column: 'gone' }, zzz: { column: 'col_x' } },
        order: { col_x: ['zzz', 'a'] },
      }),
    );
    if (!r.ok) throw new Error(r.error);
    const { board: next, summary } = applyBackup(board(), r.backup);
    expect(boardColumns(next).map((c) => c.id)).toEqual(['open', 'col_x', 'resolved']);
    expect(next.entries.a.column).toBe('col_x');
    expect(next.entries.b.column).toBe('open');
    expect(next.entries.zzz).toBeUndefined();
    expect(next.order.col_x).toEqual(['a']);
    expect(summary).toEqual({ columns: 3, placed: 2, ignored: 1 });
  });

  it('keeps threads resolved in Claude in Resolved and keeps native flags', () => {
    const r = parse(valid({ entries: { c: { column: 'open' }, d: { column: 'resolved' } }, order: { open: ['c'] } }));
    if (!r.ok) throw new Error(r.error);
    const { board: next } = applyBackup(board(), r.backup);
    expect(next.entries.c).toEqual({ column: 'resolved', lastNativeResolved: true });
    // A locally resolved card stays where the file put it; nothing is synced on import.
    expect(next.entries.d).toEqual({ column: 'resolved', lastNativeResolved: false });
    expect(next.order.open).toEqual([]);
  });

  it('moves cards the file does not mention out of removed columns', () => {
    let b = board();
    b = applyColumnAction(b, { type: 'add', title: 'Temp' });
    const temp = boardColumns(b)[2].id;
    b = { ...b, entries: { ...b.entries, a: { column: temp } } };
    const r = parse(valid());
    if (!r.ok) throw new Error(r.error);
    const { board: next } = applyBackup(b, r.backup);
    expect(next.entries.a.column).toBe('open');
    expect(next.entries.b.column).toBe('open');
    expect(next.threads).toBe(b.threads);
  });
});
