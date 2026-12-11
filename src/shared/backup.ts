import { boardColumns, cleanTitle, COLUMN_COLORS, MAX_WIP_LIMIT } from './columns';
import { boardLabels, cleanLabelName, MAX_LABELS } from './labels';
import { staleDays } from './filter';
import { cleanNote } from './notes';
import {
  OPEN_COLUMN,
  RESOLVED_COLUMN,
  type CardEntry,
  type ColumnDef,
  type ColumnId,
  type LabelDef,
  type ProjectBoard,
} from './types';

/** Marker that tells a board backup apart from any other JSON file. */
export const BACKUP_FORMAT = 'claude-kanban-board';
/** Bump when the file layout changes in a way older code can't read. */
export const BACKUP_VERSION = 1;
/** Files larger than this are rejected before parsing. */
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;
const MAX_COLUMNS = 50;

/**
 * The exported file. Only the layout, labels and notes: no thread titles, messages, cached
 * metadata or learned resolve requests.
 */
export interface BoardBackup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  projectId: string;
  columns: ColumnDef[];
  /** Column of each thread, by thread id. */
  entries: Record<string, { column: ColumnId }>;
  /** Manual card order per column id. */
  order: Record<ColumnId, string[]>;
  /** Card labels. Missing in files made before labels existed. */
  labels?: LabelDef[];
  /** Label ids per thread id. */
  cardLabels?: Record<string, string[]>;
  /** Private card notes per thread id. Missing in files made before notes existed. */
  notes?: Record<string, string>;
  /** "Mark stale after" days, 0 = off. Missing in files made before the setting existed. */
  staleAfter?: number;
}

export type ParseResult = { ok: true; backup: BoardBackup } | { ok: false; error: string };

export interface ImportSummary {
  columns: number;
  /** Cards of this project placed from the file. */
  placed: number;
  /** Cards in the file that are not threads of this project (ignored). */
  ignored: number;
}

/** Build the file contents for a project's board. */
export function exportBoard(projectId: string, board: ProjectBoard, now = new Date()): BoardBackup {
  const columns = boardColumns(board);
  const entries: BoardBackup['entries'] = {};
  for (const [id, e] of Object.entries(board.entries)) {
    if (e && typeof e.column === 'string') entries[id] = { column: e.column };
  }
  // Orders of deleted columns are left out.
  const order: BoardBackup['order'] = {};
  for (const c of columns) order[c.id] = [...(board.order[c.id] ?? [])];
  const labels = boardLabels(board);
  const cardLabels: Record<string, string[]> = {};
  for (const [id, ids] of Object.entries(board.cardLabels ?? {})) {
    const known = ids.filter((x) => labels.some((l) => l.id === x));
    if (known.length) cardLabels[id] = known;
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    projectId,
    columns,
    entries,
    order,
    labels,
    cardLabels,
    notes: { ...(board.notes ?? {}) },
    staleAfter: staleDays(board.staleAfter) ?? 0,
  };
}

export function serializeBackup(backup: BoardBackup): string {
  return JSON.stringify(backup, null, 2);
}

/** File name for a download, e.g. `claude-kanban-chan_abc-2026-12-03.json`. */
export function backupFileName(projectId: string, now = new Date()): string {
  const safe = projectId.replace(/[^\w-]+/g, '_').slice(0, 64) || 'project';
  return `claude-kanban-${safe}-${now.toISOString().slice(0, 10)}.json`;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const COLUMN_ID = /^[\w-]{1,64}$/;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const fail = (error: string): ParseResult => ({ ok: false, error });

/**
 * Parse and validate an exported file. Invalid columns or a broken shape fail
 * the whole import; invalid single cards or colors are dropped.
 */
export function parseBackup(text: string): ParseResult {
  if (text.length > MAX_BACKUP_BYTES) return fail('The file is too large to be a board backup.');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail('The file is not valid JSON.');
  }
  if (!isObject(raw) || raw.format !== BACKUP_FORMAT) return fail('This is not a Kanban board backup.');
  if (typeof raw.version !== 'number' || !Number.isInteger(raw.version) || raw.version < 1) {
    return fail('The backup has no valid format version.');
  }
  if (raw.version > BACKUP_VERSION) {
    return fail('The backup was made by a newer version of the extension. Update the extension and try again.');
  }
  if (typeof raw.projectId !== 'string' || !raw.projectId) return fail('The backup has no project id.');

  if (!Array.isArray(raw.columns) || raw.columns.length === 0) return fail('The backup has no columns.');
  if (raw.columns.length > MAX_COLUMNS) return fail('The backup has too many columns.');
  const columns: ColumnDef[] = [];
  for (const c of raw.columns) {
    if (!isObject(c) || typeof c.id !== 'string' || !COLUMN_ID.test(c.id)) return fail('A column has an invalid id.');
    if (columns.some((x) => x.id === c.id)) return fail(`Column "${c.id}" appears twice.`);
    const title = typeof c.title === 'string' ? cleanTitle(c.title) : '';
    if (!title) return fail(`Column "${c.id}" has no title.`);
    const col: ColumnDef = { id: c.id, title };
    // The color ends up in a style attribute: accept plain hex only.
    if (typeof c.color === 'string' && HEX_COLOR.test(c.color)) col.color = c.color;
    if (typeof c.wipLimit === 'number' && Number.isInteger(c.wipLimit) && c.wipLimit > 0 && c.wipLimit <= MAX_WIP_LIMIT) {
      col.wipLimit = c.wipLimit;
    }
    if (c.collapsed === true) col.collapsed = true;
    columns.push(col);
  }

  const entries: BoardBackup['entries'] = {};
  if (raw.entries !== undefined && !isObject(raw.entries)) return fail('The card list is broken.');
  for (const [id, e] of Object.entries(raw.entries ?? {})) {
    if (id && id !== '__proto__' && isObject(e) && typeof e.column === 'string') entries[id] = { column: e.column };
  }

  const order: BoardBackup['order'] = {};
  if (raw.order !== undefined && !isObject(raw.order)) return fail('The card order is broken.');
  for (const [col, ids] of Object.entries(raw.order ?? {})) {
    if (!columns.some((c) => c.id === col) || !Array.isArray(ids)) continue;
    order[col] = [...new Set(ids.filter((x): x is string => typeof x === 'string' && x !== ''))];
  }

  let labels: LabelDef[] | undefined;
  let cardLabels: Record<string, string[]> | undefined;
  if (raw.labels !== undefined) {
    if (!Array.isArray(raw.labels)) return fail('The label list is broken.');
    const list: LabelDef[] = (labels = []);
    // Labels are optional extras: invalid ones are dropped instead of failing the import.
    for (const l of raw.labels.slice(0, MAX_LABELS)) {
      if (!isObject(l) || typeof l.id !== 'string' || !COLUMN_ID.test(l.id)) continue;
      const name = typeof l.name === 'string' ? cleanLabelName(l.name) : '';
      if (!name || labels.some((x) => x.id === l.id || x.name.toLowerCase() === name.toLowerCase())) continue;
      const color = typeof l.color === 'string' && COLUMN_COLORS.includes(l.color) ? l.color : COLUMN_COLORS[0];
      labels.push({ id: l.id, name, color });
    }
    cardLabels = {};
    if (isObject(raw.cardLabels)) {
      for (const [id, ids] of Object.entries(raw.cardLabels)) {
        if (!id || id === '__proto__' || !Array.isArray(ids)) continue;
        const known = [...new Set(ids.filter((x): x is string => typeof x === 'string' && list.some((l) => l.id === x)))];
        if (known.length) cardLabels[id] = known;
      }
    }
  }

  let notes: Record<string, string> | undefined;
  if (raw.notes !== undefined) {
    if (!isObject(raw.notes)) return fail('The card notes are broken.');
    notes = {};
    // Notes are optional extras: invalid ones are dropped instead of failing the import.
    for (const [id, text] of Object.entries(raw.notes)) {
      if (!id || id === '__proto__' || typeof text !== 'string') continue;
      const note = cleanNote(text);
      if (note) notes[id] = note;
    }
  }

  // An unknown value turns the setting off instead of failing the import.
  const staleAfter = raw.staleAfter === undefined ? undefined : staleDays(raw.staleAfter) ?? 0;

  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      version: raw.version,
      exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
      projectId: raw.projectId,
      columns,
      entries,
      order,
      ...(labels ? { labels, cardLabels } : {}),
      ...(notes ? { notes } : {}),
      ...(staleAfter !== undefined ? { staleAfter } : {}),
    },
  };
}

/**
 * Replace the board's layout (and labels and notes, when the file has them) with the
 * backup. Thread metadata stays as is.
 * Cards for threads this board doesn't know are ignored; cards in unknown
 * columns land in Open; a thread resolved in Claude stays in Resolved.
 * Threads the file doesn't mention keep their column if it still exists.
 */
export function applyBackup(board: ProjectBoard, backup: BoardBackup): { board: ProjectBoard; summary: ImportSummary } {
  const withCols: ProjectBoard = { ...board, columns: backup.columns.map((c) => ({ ...c })) };
  const columns = boardColumns(withCols); // re-adds Open/Resolved if the file lacks them
  const known = new Set(columns.map((c) => c.id));
  const isThread = (id: string) => Object.hasOwn(board.threads, id);

  const entries: Record<string, CardEntry> = {};
  let placed = 0;
  let ignored = 0;
  const target = (id: string, wanted: ColumnId): ColumnId => {
    if (board.threads[id]?.resolved === true) return RESOLVED_COLUMN;
    return known.has(wanted) ? wanted : OPEN_COLUMN;
  };
  for (const [id, e] of Object.entries(backup.entries)) {
    if (!isThread(id)) {
      ignored++;
      continue;
    }
    entries[id] = { ...board.entries[id], column: target(id, e.column) };
    placed++;
  }
  for (const [id, e] of Object.entries(board.entries)) {
    if (!Object.hasOwn(entries, id)) entries[id] = { ...e, column: known.has(e.column) ? e.column : OPEN_COLUMN };
  }

  // Imported order first; ids that ended up in another column (or are unknown) are dropped.
  const order: ProjectBoard['order'] = {};
  for (const c of columns) {
    order[c.id] = (backup.order[c.id] ?? []).filter((id) => isThread(id) && entries[id]?.column === c.id);
  }

  const next: ProjectBoard = { ...withCols, columns, entries, order };
  // Files made before labels existed keep the board's current labels.
  if (backup.labels) {
    next.labels = backup.labels.map((l) => ({ ...l }));
    const cardLabels: Record<string, string[]> = {};
    for (const [id, ids] of Object.entries(backup.cardLabels ?? {})) {
      if (isThread(id) && ids.length) cardLabels[id] = [...ids];
    }
    next.cardLabels = cardLabels;
  }
  // Files made before notes existed keep the board's current notes.
  if (backup.notes) {
    const notes: Record<string, string> = {};
    for (const [id, text] of Object.entries(backup.notes)) if (isThread(id) && text) notes[id] = text;
    next.notes = notes;
  }
  // Files made before the stale setting existed keep the board's current setting.
  if (backup.staleAfter !== undefined) {
    const days = staleDays(backup.staleAfter);
    if (days) next.staleAfter = days;
    else delete next.staleAfter;
  }
  return { board: next, summary: { columns: columns.length, placed, ignored } };
}
