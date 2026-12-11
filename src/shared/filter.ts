import { LABEL_SEARCH_PREFIX, matchesLabelTerm } from './labels';
import { HIDE_OLD_CHOICES, RESOLVED_COLUMN, STALE_CHOICES, type ColumnId, type HideOldDays, type StaleDays, type Thread } from './types';

/** Quick status filters shown in the board header, keyed by native section status. */
export const STATUS_FILTERS: { id: string; label: string }[] = [
  { id: 'working', label: 'Working' },
  { id: 'needs_input', label: 'Needs input' },
  { id: 'failed', label: 'Failed' },
  { id: 'idle', label: 'Idle' },
];

export interface BoardFilter {
  /**
   * Free text; every word must appear in the title, snippet, last message or card note.
   * A `#word` must match the start of one of the card's label names.
   */
  query: string;
  /** Native statuses to show; empty = all. */
  states: Set<string>;
  /** Show only stale cards (see `isStale`). */
  stale?: boolean;
}

export function emptyFilter(): BoardFilter {
  return { query: '', states: new Set(), stale: false };
}

export function isFilterActive(f: BoardFilter): boolean {
  return f.query.trim() !== '' || f.states.size > 0 || f.stale === true;
}

/** Native status of a thread, normalised (e.g. "Needs input" → "needs_input"). */
export function normalizeState(state: string | undefined): string {
  return (state ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

/** Native statuses that mean the thread is waiting on the user. */
export const NEEDS_INPUT_STATES = new Set(['needs_input', 'blocked']);

/** True when the thread waits on the user and is not resolved. */
export function needsInput(t: Pick<Thread, 'state' | 'resolved'>): boolean {
  return t.resolved !== true && NEEDS_INPUT_STATES.has(normalizeState(t.state));
}

/** Number of threads that wait on the user. */
export function countNeedsInput(threads: Iterable<Pick<Thread, 'state' | 'resolved'>>): number {
  let n = 0;
  for (const t of threads) if (needsInput(t)) n++;
  return n;
}

/**
 * `labels` are the names of the card's labels (for `#label` terms); `note` is its private note;
 * `stale` tells whether the card is stale (for the Stale chip).
 */
export function matchesFilter(t: Thread, f: BoardFilter, labels: readonly string[] = [], note = '', stale = false): boolean {
  if (f.stale && !stale) return false;
  if (f.states.size && !f.states.has(normalizeState(t.state))) return false;
  const words = f.query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = [t.title, t.snippet, t.lastMessage, note].filter(Boolean).join('\n').toLowerCase();
  return words.every((w) => {
    if (w.startsWith(LABEL_SEARCH_PREFIX)) {
      const term = w.slice(LABEL_SEARCH_PREFIX.length);
      return term ? matchesLabelTerm(labels, term) : true; // a bare "#" is still being typed
    }
    return haystack.includes(w);
  });
}

/**
 * Map a drop position among the visible (filtered) cards of a column to an
 * index in the full column list, so hidden cards keep their place.
 * `fullIds` and `visibleIds` are in display order; the dragged card (or cards)
 * are excluded from both.
 */
export function fullDropIndex(
  fullIds: string[],
  visibleIds: string[],
  visibleIndex: number,
  dragId: string | readonly string[],
): number {
  const dragged = new Set(typeof dragId === 'string' ? [dragId] : dragId);
  const full = fullIds.filter((id) => !dragged.has(id));
  const visible = visibleIds.filter((id) => !dragged.has(id));
  if (visibleIndex < visible.length) {
    const i = full.indexOf(visible[visibleIndex]);
    if (i !== -1) return i;
  }
  const lastVisible = visible[visible.length - 1];
  const j = lastVisible ? full.indexOf(lastVisible) : -1;
  return j === -1 ? full.length : j + 1;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Normalise a stored "hide older than" value: anything but a known choice is off. */
export function hideOldDays(value: unknown): HideOldDays | undefined {
  return HIDE_OLD_CHOICES.find((d) => d === value);
}

/**
 * True when the card is older than the cutoff: its last activity is more than
 * `days` days before `now`. Cards without a valid date are never old, and a
 * card exactly at the cutoff is still shown.
 */
export function isOlderThan(t: Pick<Thread, 'updatedAt'>, days: number | undefined, now: number): boolean {
  if (!days || !t.updatedAt) return false;
  const ms = Date.parse(t.updatedAt);
  if (Number.isNaN(ms)) return false;
  return now - ms > days * DAY_MS;
}

/** Normalise a stored "mark stale after" value: anything but a known choice is off. */
export function staleDays(value: unknown): StaleDays | undefined {
  return STALE_CHOICES.find((d) => d === value);
}

/**
 * True when a card in `column` has gone quiet: no activity for more than `days`
 * days. Cards in Resolved (or resolved in Claude), threads Claude is working on
 * and cards without a valid date are never stale.
 */
export function isStale(
  t: Pick<Thread, 'updatedAt' | 'state' | 'resolved'>,
  column: ColumnId | undefined,
  days: number | undefined,
  now: number,
): boolean {
  if (column === RESOLVED_COLUMN || t.resolved === true) return false;
  if (normalizeState(t.state) === 'working') return false;
  return isOlderThan(t, days, now);
}

/** Whole days since the card's last activity (0 when unknown or in the future). */
export function daysSince(t: Pick<Thread, 'updatedAt'>, now: number): number {
  const ms = t.updatedAt ? Date.parse(t.updatedAt) : NaN;
  if (Number.isNaN(ms) || ms > now) return 0;
  return Math.floor((now - ms) / DAY_MS);
}

export interface ColumnView {
  /** Cards to render, in display order. */
  shown: Thread[];
  /** Cards that match the filter but are older than the cutoff (hidden unless revealed). */
  old: number;
  /** True when the counter should read `shown / total`. */
  filtering: boolean;
}

/**
 * Which cards of a column to render. The search/status filter applies first;
 * then, when `hideOlderThan` is set, old cards are left out unless `revealOld`.
 */
export function columnView(
  all: Thread[],
  f: BoardFilter,
  opts: {
    hideOlderThan?: number;
    revealOld?: boolean;
    now: number;
    labelsOf?: (threadId: string) => string[];
    noteOf?: (threadId: string) => string;
    staleOf?: (threadId: string) => boolean;
  },
): ColumnView {
  const active = isFilterActive(f);
  const matching = active
    ? all.filter((t) => matchesFilter(t, f, opts.labelsOf?.(t.id), opts.noteOf?.(t.id), opts.staleOf?.(t.id) ?? false))
    : all;
  if (!opts.hideOlderThan) return { shown: matching, old: 0, filtering: active };
  const recent = matching.filter((t) => !isOlderThan(t, opts.hideOlderThan, opts.now));
  const old = matching.length - recent.length;
  if (opts.revealOld) return { shown: matching, old, filtering: active };
  return { shown: recent, old, filtering: active || old > 0 };
}
