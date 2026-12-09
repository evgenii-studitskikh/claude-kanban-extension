import { DEFAULT_COLUMN_BY_STATE } from './claude-endpoints';
import { effectiveColumn, hasColumn } from './columns';
import { OPEN_COLUMN, RESOLVED_COLUMN, type ColumnId, type ProjectBoard, type Thread } from './types';

function cloneOrder(order: ProjectBoard['order']): ProjectBoard['order'] {
  return Object.fromEntries(Object.entries(order).map(([k, v]) => [k, [...v]]));
}

/**
 * Merge freshly seen threads into the board. Native resolve wins:
 *  - resolved natively → "resolved" column;
 *  - was resolved natively, now isn't (reopened in claude.ai) → "open".
 * Other columns are purely local.
 */
export function mergeThreads(board: ProjectBoard, threads: Thread[]): ProjectBoard {
  const next: ProjectBoard = {
    ...board,
    entries: { ...board.entries },
    threads: { ...board.threads },
    order: cloneOrder(board.order),
  };
  for (const t of threads) {
    const prev = next.threads[t.id];
    // DOM data is poorer than API data; don't let it overwrite richer fields.
    next.threads[t.id] =
      prev && t.source === 'dom'
        ? { ...prev, title: prev.title || t.title }
        : { ...prev, ...stripUndefined(t) };

    const entry = next.entries[t.id];
    const nativeResolved = t.resolved;
    if (!entry) {
      const byState = t.state ? DEFAULT_COLUMN_BY_STATE[t.state] : undefined;
      const col: ColumnId =
        nativeResolved === true ? RESOLVED_COLUMN : byState && hasColumn(next, byState) ? byState : OPEN_COLUMN;
      next.entries[t.id] = { column: col, lastNativeResolved: nativeResolved };
      continue;
    }
    if (nativeResolved === true && entry.column !== RESOLVED_COLUMN) {
      next.entries[t.id] = { column: RESOLVED_COLUMN, lastNativeResolved: true };
      moveInOrder(next, t.id, RESOLVED_COLUMN, 0);
    } else if (nativeResolved === false && entry.lastNativeResolved === true && entry.column === RESOLVED_COLUMN) {
      next.entries[t.id] = { column: OPEN_COLUMN, lastNativeResolved: false };
      moveInOrder(next, t.id, OPEN_COLUMN, 0);
    } else if (nativeResolved !== undefined) {
      next.entries[t.id] = { ...entry, lastNativeResolved: nativeResolved };
    }
  }
  return next;
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

function moveInOrder(board: ProjectBoard, id: string, to: ColumnId, index: number): void {
  for (const col of Object.keys(board.order)) {
    board.order[col] = board.order[col].filter((x) => x !== id);
  }
  const list = (board.order[to] ??= []);
  list.splice(Math.max(0, Math.min(index, list.length)), 0, id);
}

/** User dragged a card. Returns a new board. */
export function moveCard(board: ProjectBoard, id: string, to: ColumnId, index: number): ProjectBoard {
  const next: ProjectBoard = {
    ...board,
    entries: { ...board.entries, [id]: { ...board.entries[id], column: to } },
    order: cloneOrder(board.order),
  };
  // Make sure the order list reflects what's currently shown before inserting.
  next.order[to] = columnCards(board, to).map((t) => t.id).filter((x) => x !== id);
  moveInOrder(next, id, to, index);
  return next;
}

/**
 * Move several cards at once (a multi-selection) to one column.
 * `ids` keep their relative order and land as one block at `index`, which is
 * counted among the target column's cards without the moved ones (the same
 * meaning a drop position has during drag and drop). Cards may come from
 * different columns; unknown ids are ignored. Returns a new board, or the
 * same one when nothing is moved.
 */
export function moveCards(board: ProjectBoard, ids: readonly string[], to: ColumnId, index: number): ProjectBoard {
  const moving = [...new Set(ids)].filter((id) => board.threads[id]);
  if (!moving.length) return board;
  const set = new Set(moving);
  const entries = { ...board.entries };
  for (const id of moving) entries[id] = { ...board.entries[id], column: to };
  const next: ProjectBoard = { ...board, entries, order: cloneOrder(board.order) };
  for (const col of Object.keys(next.order)) next.order[col] = next.order[col].filter((x) => !set.has(x));
  // Make sure the order list reflects what's currently shown before inserting.
  const rest = columnCards(board, to).map((t) => t.id).filter((x) => !set.has(x));
  const at = Math.max(0, Math.min(index, rest.length));
  next.order[to] = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
  return next;
}

/**
 * Selected ids in board order: column by column, top to bottom, as given by
 * `grid` (card ids per column in display order). Ids not in the grid are dropped.
 */
export function inBoardOrder(grid: readonly (readonly string[])[], ids: Iterable<string>): string[] {
  const set = new Set(ids);
  return grid.flat().filter((id) => set.has(id));
}

/** Milliseconds of an ISO date, or null when it is missing or invalid. */
function dateMs(iso: string | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

export type ColumnSort = 'activity' | 'title';

/**
 * One-off sort of a column, saved as its manual order (dragging afterwards
 * works as before). `activity`: newest `updatedAt` first; cards without a
 * valid date go to the bottom. `title`: A→Z, case-insensitive. Ties keep
 * their current relative order. Returns the same board when nothing changes.
 */
export function sortColumn(board: ProjectBoard, col: ColumnId, by: ColumnSort): ProjectBoard {
  const current = columnCards(board, col);
  const indexed = current.map((t, i) => ({ t, i, ms: dateMs(t.updatedAt) }));
  const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  indexed.sort((a, b) => {
    if (by === 'title') return collator.compare(a.t.title ?? '', b.t.title ?? '') || a.i - b.i;
    if (a.ms === null || b.ms === null) return a.ms === b.ms ? a.i - b.i : a.ms === null ? 1 : -1;
    return b.ms - a.ms || a.i - b.i;
  });
  const sorted = indexed.map((x) => x.t.id);
  const prev = board.order[col] ?? [];
  if (sorted.length === prev.length && sorted.every((id, i) => prev[i] === id)) return board;
  return { ...board, order: { ...cloneOrder(board.order), [col]: sorted } };
}

/** Shorthand for the issue's helper name: newest activity first. */
export function sortColumnByActivity(board: ProjectBoard, col: ColumnId): ProjectBoard {
  return sortColumn(board, col, 'activity');
}

/** Cards of a column in display order: manual order first, then newest. */
export function columnCards(board: ProjectBoard, col: ColumnId): Thread[] {
  const ids = Object.keys(board.threads).filter((id) => effectiveColumn(board, id) === col);
  const manual = (board.order[col] ?? []).filter((id) => ids.includes(id));
  const rest = ids
    .filter((id) => !manual.includes(id))
    .sort((a, b) => (board.threads[b].updatedAt ?? '').localeCompare(board.threads[a].updatedAt ?? ''));
  return [...rest, ...manual].map((id) => board.threads[id]);
}

/** Drop threads that the authoritative list no longer returns (e.g. archived). */
export function pruneMissing(board: ProjectBoard, keep: Set<string>): ProjectBoard {
  const threads = Object.fromEntries(Object.entries(board.threads).filter(([id]) => keep.has(id)));
  if (Object.keys(threads).length === Object.keys(board.threads).length) return board;
  const entries = Object.fromEntries(Object.entries(board.entries).filter(([id]) => keep.has(id)));
  const order = Object.fromEntries(Object.entries(board.order).map(([k, v]) => [k, v.filter((id) => keep.has(id))]));
  return { ...board, threads, entries, order };
}

/** Cache key for a thread's last message: refetch when it changes. */
export function lastMessageKey(t: Thread): string {
  return t.updatedAt ?? '';
}

/**
 * Threads whose last message should be (re)fetched: never fetched, or the
 * thread had activity since. Newest first, at most `limit`. DOM-only threads
 * are skipped because they may not exist in the API.
 */
export function threadsNeedingLastMessage(board: ProjectBoard, limit: number): Thread[] {
  return Object.values(board.threads)
    .filter((t) => t.source === 'api' && t.lastMessageFor !== lastMessageKey(t))
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
    .slice(0, limit);
}

/** Store a fetched last message. Returns a new board (or the same one if unchanged). */
export function setLastMessage(board: ProjectBoard, id: string, text: string | null, key: string): ProjectBoard {
  const t = board.threads[id];
  if (!t) return board;
  const lastMessage = text ?? undefined;
  if (t.lastMessage === lastMessage && t.lastMessageFor === key) return board;
  return { ...board, threads: { ...board.threads, [id]: { ...t, lastMessage, lastMessageFor: key } } };
}
