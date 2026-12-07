import { COLUMN_COLORS } from './columns';
import type { LabelDef, ProjectBoard } from './types';

export const MAX_LABEL_NAME = 24;
export const MAX_LABELS = 30;
/** Search words starting with this prefix match label names. */
export const LABEL_SEARCH_PREFIX = '#';

export type LabelAction =
  /** Create a label; `threadId` also puts it on that card. */
  | { type: 'add'; name: string; color?: string; threadId?: string }
  | { type: 'rename'; id: string; name: string }
  | { type: 'color'; id: string; color: string }
  /** Delete a label everywhere. */
  | { type: 'remove'; id: string }
  /** Put the label on the card, or take it off. */
  | { type: 'toggle'; id: string; threadId: string };

/** Trim, collapse whitespace and cut to the length limit. */
export function cleanLabelName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL_NAME).trim();
}

/** The project's labels (empty for boards saved before labels). */
export function boardLabels(board: ProjectBoard): LabelDef[] {
  return (board.labels ?? []).map((l) => ({ ...l }));
}

/** Labels on a card, in the project's label order. Unknown ids are skipped. */
export function cardLabels(board: ProjectBoard, threadId: string): LabelDef[] {
  const ids = board.cardLabels && Object.hasOwn(board.cardLabels, threadId) ? board.cardLabels[threadId] : [];
  if (!ids.length) return [];
  return boardLabels(board).filter((l) => ids.includes(l.id));
}

/** Names of a card's labels, for search. */
export function cardLabelNames(board: ProjectBoard, threadId: string): string[] {
  return cardLabels(board, threadId).map((l) => l.name);
}

/** The first column color no label uses yet (cycles when all are taken). */
export function nextLabelColor(labels: readonly LabelDef[]): string {
  const free = COLUMN_COLORS.find((c) => !labels.some((l) => l.color === c));
  return free ?? COLUMN_COLORS[labels.length % COLUMN_COLORS.length];
}

/** The color after `color` in the palette, for "click to change color". */
export function cycleLabelColor(color: string): string {
  const i = COLUMN_COLORS.indexOf(color);
  return COLUMN_COLORS[(i + 1) % COLUMN_COLORS.length];
}

function newLabelId(labels: readonly LabelDef[]): string {
  let id: string;
  do id = `lbl_${Math.random().toString(36).slice(2, 10)}`;
  while (labels.some((l) => l.id === id));
  return id;
}

const sameName = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();

/**
 * Apply a label change. Returns the same board object when nothing changes
 * (empty or duplicate name, unknown label, too many labels).
 * Adding a name that already exists (any case) reuses that label.
 */
export function applyLabelAction(board: ProjectBoard, action: LabelAction, makeId = newLabelId): ProjectBoard {
  const labels = boardLabels(board);
  const cardMap = { ...(board.cardLabels ?? {}) };
  const find = (id: string) => labels.find((l) => l.id === id);

  switch (action.type) {
    case 'add': {
      const name = cleanLabelName(action.name);
      if (!name) return board;
      const existing = labels.find((l) => sameName(l.name, name));
      if (existing) {
        if (!action.threadId || (cardMap[action.threadId] ?? []).includes(existing.id)) return board;
        return applyLabelAction(board, { type: 'toggle', id: existing.id, threadId: action.threadId }, makeId);
      }
      if (labels.length >= MAX_LABELS) return board;
      const color = action.color && COLUMN_COLORS.includes(action.color) ? action.color : nextLabelColor(labels);
      const label: LabelDef = { id: makeId(labels), name, color };
      const next: ProjectBoard = { ...board, labels: [...labels, label] };
      if (action.threadId) {
        cardMap[action.threadId] = [...(cardMap[action.threadId] ?? []), label.id];
        next.cardLabels = cardMap;
      }
      return next;
    }
    case 'rename': {
      const label = find(action.id);
      const name = cleanLabelName(action.name);
      if (!label || !name || name === label.name) return board;
      if (labels.some((l) => l.id !== label.id && sameName(l.name, name))) return board;
      label.name = name;
      return { ...board, labels };
    }
    case 'color': {
      const label = find(action.id);
      if (!label || label.color === action.color || !COLUMN_COLORS.includes(action.color)) return board;
      label.color = action.color;
      return { ...board, labels };
    }
    case 'remove': {
      if (!find(action.id)) return board;
      for (const [tid, ids] of Object.entries(cardMap)) {
        const rest = ids.filter((x) => x !== action.id);
        if (rest.length) cardMap[tid] = rest;
        else delete cardMap[tid];
      }
      return { ...board, labels: labels.filter((l) => l.id !== action.id), cardLabels: cardMap };
    }
    case 'toggle': {
      if (!find(action.id) || !action.threadId) return board;
      const ids = cardMap[action.threadId] ?? [];
      const rest = ids.includes(action.id) ? ids.filter((x) => x !== action.id) : [...ids, action.id];
      if (rest.length) cardMap[action.threadId] = rest;
      else delete cardMap[action.threadId];
      return { ...board, cardLabels: cardMap };
    }
  }
}

/** Form of a label name used by `#label` search: lowercase, spaces as dashes. */
export function labelSearchKey(name: string): string {
  return name.toLocaleLowerCase().replace(/\s+/g, '-');
}

/**
 * True when one of the names matches a `#word` search term (without the `#`).
 * The term matches the start of a label name, so typing `#bu` already finds `bug`.
 */
export function matchesLabelTerm(names: readonly string[], term: string): boolean {
  const t = term.toLocaleLowerCase();
  return names.some((n) => labelSearchKey(n).startsWith(t));
}
