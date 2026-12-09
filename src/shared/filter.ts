import { LABEL_SEARCH_PREFIX, matchesLabelTerm } from './labels';
import { HIDE_OLD_CHOICES, type HideOldDays, type Thread } from './types';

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
}

export function emptyFilter(): BoardFilter {
  return { query: '', states: new Set() };
}

export function isFilterActive(f: BoardFilter): boolean {
  return f.query.trim() !== '' || f.states.size > 0;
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

/** `labels` are the names of the card's labels (for `#label` terms); `note` is its private note. */
export function matchesFilter(t: Thread, f: BoardFilter, labels: readonly string[] = [], note = ''): boolean {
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
  opts: { hideOlderThan?: number; revealOld?: boolean; now: number; labelsOf?: (threadId: string) => string[]; noteOf?: (threadId: string) => string },
): ColumnView {
  const active = isFilterActive(f);
  const matching = active ? all.filter((t) => matchesFilter(t, f, opts.labelsOf?.(t.id), opts.noteOf?.(t.id))) : all;
  if (!opts.hideOlderThan) return { shown: matching, old: 0, filtering: active };
  const recent = matching.filter((t) => !isOlderThan(t, opts.hideOlderThan, opts.now));
  const old = matching.length - recent.length;
  if (opts.revealOld) return { shown: matching, old, filtering: active };
  return { shown: recent, old, filtering: active || old > 0 };
}
