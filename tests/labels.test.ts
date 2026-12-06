import { describe, expect, it } from 'vitest';
import { applyBackup, exportBoard, parseBackup, serializeBackup } from '../src/shared/backup';
import { mergeThreads } from '../src/shared/board-state';
import { COLUMN_COLORS } from '../src/shared/columns';
import { columnView, emptyFilter, matchesFilter } from '../src/shared/filter';
import {
  applyLabelAction,
  boardLabels,
  cardLabelNames,
  cardLabels,
  cleanLabelName,
  cycleLabelColor,
  MAX_LABEL_NAME,
  MAX_LABELS,
  matchesLabelTerm,
  nextLabelColor,
} from '../src/shared/labels';
import { emptyBoard, type ProjectBoard, type Thread } from '../src/shared/types';

const t = (id: string, extra: Partial<Thread> = {}): Thread => ({ id, title: id, source: 'api', ...extra });
let n = 0;
const ids = () => `lbl_${++n}`;

function board(): ProjectBoard {
  n = 0;
  let b = mergeThreads(emptyBoard(), [t('a', { title: 'Fix login' }), t('b', { title: 'Write docs' })]);
  b = applyLabelAction(b, { type: 'add', name: 'bug', threadId: 'a' }, ids);
  b = applyLabelAction(b, { type: 'add', name: 'Release 1' }, ids);
  return b;
}

describe('label names and colors', () => {
  it('cleans names', () => {
    expect(cleanLabelName('  needs   review ')).toBe('needs review');
    expect(cleanLabelName('x'.repeat(40))).toHaveLength(MAX_LABEL_NAME);
    expect(cleanLabelName('   ')).toBe('');
  });

  it('picks the first unused color, then cycles', () => {
    expect(nextLabelColor([])).toBe(COLUMN_COLORS[0]);
    expect(nextLabelColor([{ id: 'x', name: 'x', color: COLUMN_COLORS[0] }])).toBe(COLUMN_COLORS[1]);
    expect(cycleLabelColor(COLUMN_COLORS[COLUMN_COLORS.length - 1])).toBe(COLUMN_COLORS[0]);
    expect(cycleLabelColor('#bad')).toBe(COLUMN_COLORS[0]);
  });
});

describe('applyLabelAction', () => {
  it('creates labels and assigns on create', () => {
    const b = board();
    expect(boardLabels(b).map((l) => [l.id, l.name, l.color])).toEqual([
      ['lbl_1', 'bug', COLUMN_COLORS[0]],
      ['lbl_2', 'Release 1', COLUMN_COLORS[1]],
    ]);
    expect(cardLabelNames(b, 'a')).toEqual(['bug']);
    expect(cardLabels(b, 'b')).toEqual([]);
  });

  it('reuses an existing label with the same name in any case', () => {
    const b = board();
    const next = applyLabelAction(b, { type: 'add', name: 'BUG', threadId: 'b' }, ids);
    expect(boardLabels(next)).toHaveLength(2);
    expect(cardLabelNames(next, 'b')).toEqual(['bug']);
    expect(applyLabelAction(b, { type: 'add', name: 'Bug' }, ids)).toBe(b);
    expect(applyLabelAction(b, { type: 'add', name: 'bug', threadId: 'a' }, ids)).toBe(b);
  });

  it('ignores empty names and caps the number of labels', () => {
    let b = emptyBoard();
    expect(applyLabelAction(b, { type: 'add', name: '  ' })).toBe(b);
    for (let i = 0; i < MAX_LABELS; i++) b = applyLabelAction(b, { type: 'add', name: `l${i}` });
    expect(boardLabels(b)).toHaveLength(MAX_LABELS);
    expect(applyLabelAction(b, { type: 'add', name: 'one more' })).toBe(b);
  });

  it('toggles a label on a card and drops empty lists', () => {
    let b = board();
    b = applyLabelAction(b, { type: 'toggle', id: 'lbl_2', threadId: 'a' });
    expect(cardLabelNames(b, 'a')).toEqual(['bug', 'Release 1']);
    b = applyLabelAction(b, { type: 'toggle', id: 'lbl_1', threadId: 'a' });
    b = applyLabelAction(b, { type: 'toggle', id: 'lbl_2', threadId: 'a' });
    expect(b.cardLabels).toEqual({});
    expect(applyLabelAction(b, { type: 'toggle', id: 'nope', threadId: 'a' })).toBe(b);
  });

  it('renames, refusing duplicates', () => {
    const b = board();
    const next = applyLabelAction(b, { type: 'rename', id: 'lbl_1', name: ' regression ' });
    expect(cardLabelNames(next, 'a')).toEqual(['regression']);
    expect(applyLabelAction(b, { type: 'rename', id: 'lbl_1', name: 'release 1' })).toBe(b);
    expect(applyLabelAction(b, { type: 'rename', id: 'lbl_1', name: '' })).toBe(b);
    expect(boardLabels(b)[0].name).toBe('bug'); // original untouched
  });

  it('recolors with palette colors only', () => {
    const b = board();
    expect(boardLabels(applyLabelAction(b, { type: 'color', id: 'lbl_1', color: COLUMN_COLORS[3] }))[0].color).toBe(
      COLUMN_COLORS[3],
    );
    expect(applyLabelAction(b, { type: 'color', id: 'lbl_1', color: 'red;x:y' })).toBe(b);
  });

  it('deleting a label removes it from all cards', () => {
    let b = board();
    b = applyLabelAction(b, { type: 'toggle', id: 'lbl_1', threadId: 'b' });
    b = applyLabelAction(b, { type: 'toggle', id: 'lbl_2', threadId: 'b' });
    b = applyLabelAction(b, { type: 'remove', id: 'lbl_1' });
    expect(boardLabels(b).map((l) => l.name)).toEqual(['Release 1']);
    expect(b.cardLabels).toEqual({ b: ['lbl_2'] });
  });
});

describe('#label search', () => {
  it('matches the start of a label name, spaces as dashes', () => {
    expect(matchesLabelTerm(['Release 1'], 'release-1')).toBe(true);
    expect(matchesLabelTerm(['bug'], 'bu')).toBe(true);
    expect(matchesLabelTerm(['debug'], 'bug')).toBe(false);
  });

  it('combines with plain words', () => {
    const f = { ...emptyFilter(), query: '#bug login' };
    expect(matchesFilter(t('a', { title: 'Fix login' }), f, ['bug'])).toBe(true);
    expect(matchesFilter(t('a', { title: 'Fix login' }), f, [])).toBe(false);
    expect(matchesFilter(t('a', { title: 'Docs' }), f, ['bug'])).toBe(false);
    expect(matchesFilter(t('a'), { ...emptyFilter(), query: '#' }, [])).toBe(true);
  });

  it('filters a column through labelsOf', () => {
    const b = board();
    const cards = [b.threads.a, b.threads.b];
    const v = columnView(cards, { ...emptyFilter(), query: '#bug' }, { now: 0, labelsOf: (id) => cardLabelNames(b, id) });
    expect(v.shown.map((x) => x.id)).toEqual(['a']);
    expect(v.filtering).toBe(true);
  });
});

describe('labels in backups', () => {
  it('round-trips labels and card labels', () => {
    const b = board();
    const file = exportBoard('p1', b);
    expect(file.labels?.map((l) => l.name)).toEqual(['bug', 'Release 1']);
    expect(file.cardLabels).toEqual({ a: ['lbl_1'] });
    const parsed = parseBackup(serializeBackup(file));
    if (!parsed.ok) throw new Error(parsed.error);
    const target = mergeThreads(emptyBoard(), [t('a'), t('b')]);
    const { board: next } = applyBackup(target, parsed.backup);
    expect(cardLabelNames(next, 'a')).toEqual(['bug']);
    expect(boardLabels(next)).toEqual(boardLabels(b));
  });

  it('drops invalid labels and assignments, skips unknown threads', () => {
    const parsed = parseBackup(
      JSON.stringify({
        ...exportBoard('p1', board()),
        labels: [
          { id: 'lbl_1', name: 'bug', color: '#c96442' },
          { id: 'bad id!', name: 'x', color: '#c96442' },
          { id: 'lbl_3', name: '', color: '#c96442' },
          { id: 'lbl_4', name: 'BUG', color: '#c96442' },
          { id: 'lbl_5', name: 'odd color', color: 'url(x)' },
        ],
        cardLabels: { a: ['lbl_1', 'lbl_9', 7], zzz: ['lbl_1'], b: 'nope' },
      }),
    );
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.backup.labels?.map((l) => [l.id, l.color])).toEqual([
      ['lbl_1', '#c96442'],
      ['lbl_5', COLUMN_COLORS[0]],
    ]);
    expect(parsed.backup.cardLabels).toEqual({ a: ['lbl_1'], zzz: ['lbl_1'] });
    const { board: next } = applyBackup(mergeThreads(emptyBoard(), [t('a')]), parsed.backup);
    expect(next.cardLabels).toEqual({ a: ['lbl_1'] });
  });

  it('keeps current labels when the file has none (made before labels)', () => {
    const b = board();
    const { labels: _l, cardLabels: _c, ...old } = exportBoard('p1', b);
    const parsed = parseBackup(JSON.stringify(old));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.backup.labels).toBeUndefined();
    const { board: next } = applyBackup(b, parsed.backup);
    expect(cardLabelNames(next, 'a')).toEqual(['bug']);
  });

  it('rejects a broken label list', () => {
    const r = parseBackup(JSON.stringify({ ...exportBoard('p1', board()), labels: 'x' }));
    expect(r.ok).toBe(false);
  });
});
