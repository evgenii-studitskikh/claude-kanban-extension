import type { ProjectBoard } from './types';

/** Longest note kept on a card, in characters. */
export const MAX_NOTE_LENGTH = 200;

/** Trim, collapse whitespace (notes are one line) and cut to the length limit. */
export function cleanNote(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE_LENGTH).trim();
}

/** The card's private note, or '' when it has none. */
export function cardNote(board: ProjectBoard, threadId: string): string {
  return board.notes && Object.hasOwn(board.notes, threadId) ? board.notes[threadId] : '';
}

/**
 * Set or clear a card's note. Empty text removes it. Returns the same board
 * object when nothing changes.
 */
export function setCardNote(board: ProjectBoard, threadId: string, text: string): ProjectBoard {
  if (!threadId || threadId === '__proto__') return board;
  const note = cleanNote(text);
  if (note === cardNote(board, threadId)) return board;
  const notes = { ...(board.notes ?? {}) };
  if (note) notes[threadId] = note;
  else delete notes[threadId];
  return { ...board, notes };
}
