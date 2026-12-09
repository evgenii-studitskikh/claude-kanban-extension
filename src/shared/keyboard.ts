/**
 * Keyboard navigation on the board. Pure helpers: the board view passes the
 * visible card ids per column (in display order) and acts on the result.
 */

/** Visible card ids per column, columns in display order. */
export type CardGrid = readonly (readonly string[])[];

/**
 * Per column, true when keyboard navigation must skip it (a collapsed column).
 * Missing entries mean "not skipped".
 */
export type SkipColumns = readonly boolean[];

export type Direction = 'up' | 'down' | 'left' | 'right';

export type KeyAction =
  | { type: 'focus'; dir: Direction }
  | { type: 'move'; dir: Direction }
  | { type: 'open'; fullPage: boolean; newTab: boolean }
  | { type: 'search' }
  /** Edit the focused card's private note. */
  | { type: 'note' }
  /** Add the focused card to the selection, or take it out. */
  | { type: 'select' };

export interface KeyLike {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
}

const ARROWS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

/**
 * Map a key press to a board action, or null when the key isn't a board shortcut.
 * `onCard` is true when a card has focus (Enter and moves only apply then).
 * The caller must not call this while the user types in an input.
 */
export function keyAction(e: KeyLike, onCard: boolean): KeyAction | null {
  if (e.key === 'Enter' && onCard && !e.altKey) {
    return { type: 'open', fullPage: !!e.shiftKey, newTab: !!(e.ctrlKey || e.metaKey) };
  }
  if (e.ctrlKey || e.metaKey) return null;
  if (e.key === '/' && !e.altKey) return { type: 'search' };
  const dir = ARROWS[e.key];
  if (dir) {
    if (e.shiftKey) return null;
    if (e.altKey) return onCard ? { type: 'move', dir } : null;
    return { type: 'focus', dir };
  }
  if (!onCard || e.altKey) return null;
  if (e.key === '[') return { type: 'move', dir: 'left' };
  if (e.key === ']') return { type: 'move', dir: 'right' };
  if ((e.key === 'n' || e.key === 'N') && !e.shiftKey) return { type: 'note' };
  if (e.key === ' ' && !e.shiftKey) return { type: 'select' };
  return null;
}

/** Column and row of a card, or null when it isn't shown. */
export function locate(grid: CardGrid, id: string): { col: number; row: number } | null {
  for (let col = 0; col < grid.length; col++) {
    const row = grid[col].indexOf(id);
    if (row !== -1) return { col, row };
  }
  return null;
}

/** The first shown card, scanning columns left to right. */
export function firstCard(grid: CardGrid): string | null {
  for (const col of grid) if (col.length) return col[0];
  return null;
}

/**
 * The card that should get focus after pressing an arrow on `id`.
 * Columns marked in `skip` are treated as empty.
 * Up/Down stay in the column (stopping at the ends). Left/Right go to the
 * card at the same row (or the last one) in the nearest non-empty column on
 * that side. Returns null when there is nowhere to go.
 * When `id` is null or no longer shown, returns the first card.
 */
export function nextFocus(grid: CardGrid, id: string | null, dir: Direction, skip: SkipColumns = []): string | null {
  // Cards of skipped columns are never shown, so treat those columns as empty.
  if (skip.some(Boolean)) grid = grid.map((cards, c) => (skip[c] ? [] : cards));
  const at = id ? locate(grid, id) : null;
  if (!at) return firstCard(grid);
  const { col, row } = at;
  if (dir === 'up') return row > 0 ? grid[col][row - 1] : null;
  if (dir === 'down') return row < grid[col].length - 1 ? grid[col][row + 1] : null;
  const step = dir === 'left' ? -1 : 1;
  for (let c = col + step; c >= 0 && c < grid.length; c += step) {
    const cards = grid[c];
    if (cards.length) return cards[Math.min(row, cards.length - 1)];
  }
  return null;
}

/**
 * Where a card lands when moved with the keyboard.
 * Left/Right: the neighbouring column (empty ones included, skipped ones not),
 * at the same row or at the end. Up/Down: one place up or down in its own column.
 * `index` is among the target column's shown cards without the moved card,
 * the same meaning a drop position has during drag and drop.
 */
export function moveTarget(
  grid: CardGrid,
  id: string,
  dir: Direction,
  skip: SkipColumns = [],
): { col: number; index: number } | null {
  const at = locate(grid, id);
  if (!at) return null;
  const { col, row } = at;
  if (dir === 'up') return row > 0 ? { col, index: row - 1 } : null;
  if (dir === 'down') return row < grid[col].length - 1 ? { col, index: row + 1 } : null;
  const step = dir === 'left' ? -1 : 1;
  let target = col + step;
  while (target >= 0 && target < grid.length && skip[target]) target += step;
  if (target < 0 || target >= grid.length) return null;
  return { col: target, index: Math.min(row, grid[target].length) };
}

/**
 * Where a multi-selection lands when moved with the keyboard on its focused
 * card `id`: the other selected cards are taken out of the grid first, then
 * the focused card's target is used for the whole block. `index` has the
 * same meaning as in `moveTarget` (among the target column's cards without
 * any moved card).
 */
export function selectionMoveTarget(
  grid: CardGrid,
  id: string,
  selected: Iterable<string>,
  dir: Direction,
  skip: SkipColumns = [],
): { col: number; index: number } | null {
  const others = new Set(selected);
  others.delete(id);
  const rest = others.size ? grid.map((cards) => cards.filter((x) => !others.has(x))) : grid;
  return moveTarget(rest, id, dir, skip);
}

/** True when the key press comes from a text field, so shortcuts must not fire. */
export function isTypingTarget(el: EventTarget | null | undefined): boolean {
  if (!el || typeof (el as Element).tagName !== 'string') return false;
  const e = el as HTMLElement;
  const tag = e.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || e.isContentEditable === true;
}
