import { describe, expect, it } from 'vitest';
import { firstCard, isTypingTarget, keyAction, locate, moveTarget, nextFocus } from '../src/shared/keyboard';

// Columns: Open [a, b, c], In progress [], Custom [d], Resolved [e, f]
const grid = [['a', 'b', 'c'], [], ['d'], ['e', 'f']];

describe('keyAction', () => {
  it('maps arrows to focus moves', () => {
    expect(keyAction({ key: 'ArrowDown' }, true)).toEqual({ type: 'focus', dir: 'down' });
    expect(keyAction({ key: 'ArrowLeft' }, false)).toEqual({ type: 'focus', dir: 'left' });
  });

  it('maps Alt+arrows and [ ] to card moves only on a card', () => {
    expect(keyAction({ key: 'ArrowRight', altKey: true }, true)).toEqual({ type: 'move', dir: 'right' });
    expect(keyAction({ key: 'ArrowUp', altKey: true }, true)).toEqual({ type: 'move', dir: 'up' });
    expect(keyAction({ key: '[' }, true)).toEqual({ type: 'move', dir: 'left' });
    expect(keyAction({ key: ']' }, true)).toEqual({ type: 'move', dir: 'right' });
    expect(keyAction({ key: 'ArrowRight', altKey: true }, false)).toBeNull();
    expect(keyAction({ key: ']' }, false)).toBeNull();
  });

  it('maps Enter variants to open', () => {
    expect(keyAction({ key: 'Enter' }, true)).toEqual({ type: 'open', fullPage: false, newTab: false });
    expect(keyAction({ key: 'Enter', shiftKey: true }, true)).toEqual({ type: 'open', fullPage: true, newTab: false });
    expect(keyAction({ key: 'Enter', metaKey: true }, true)).toEqual({ type: 'open', fullPage: false, newTab: true });
    expect(keyAction({ key: 'Enter' }, false)).toBeNull();
  });

  it('maps / to search and ignores other keys and modified arrows', () => {
    expect(keyAction({ key: '/' }, false)).toEqual({ type: 'search' });
    expect(keyAction({ key: 'x' }, true)).toBeNull();
    expect(keyAction({ key: 'ArrowDown', ctrlKey: true }, true)).toBeNull();
    expect(keyAction({ key: 'ArrowDown', shiftKey: true }, true)).toBeNull();
  });
});

describe('nextFocus', () => {
  it('moves up and down within a column and stops at the ends', () => {
    expect(nextFocus(grid, 'a', 'down')).toBe('b');
    expect(nextFocus(grid, 'b', 'up')).toBe('a');
    expect(nextFocus(grid, 'a', 'up')).toBeNull();
    expect(nextFocus(grid, 'c', 'down')).toBeNull();
  });

  it('jumps left/right to the same row in the nearest non-empty column', () => {
    expect(nextFocus(grid, 'b', 'right')).toBe('d'); // skips the empty column, clamps to its last card
    expect(nextFocus(grid, 'd', 'right')).toBe('e');
    expect(nextFocus(grid, 'f', 'left')).toBe('d');
    expect(nextFocus(grid, 'd', 'left')).toBe('a');
    expect(nextFocus(grid, 'a', 'left')).toBeNull();
    expect(nextFocus(grid, 'e', 'right')).toBeNull();
  });

  it('falls back to the first card when nothing (or a hidden card) is focused', () => {
    expect(nextFocus(grid, null, 'down')).toBe('a');
    expect(nextFocus(grid, 'gone', 'right')).toBe('a');
    expect(nextFocus([[], ['z']], null, 'down')).toBe('z');
    expect(firstCard([[], []])).toBeNull();
  });
});

describe('moveTarget', () => {
  it('moves to the neighbouring column, empty ones included, at the same row or the end', () => {
    expect(moveTarget(grid, 'b', 'right')).toEqual({ col: 1, index: 0 });
    expect(moveTarget(grid, 'f', 'left')).toEqual({ col: 2, index: 1 });
    expect(moveTarget(grid, 'a', 'right')).toEqual({ col: 1, index: 0 });
    expect(moveTarget(grid, 'e', 'left')).toEqual({ col: 2, index: 0 });
  });

  it('stops at the outer columns', () => {
    expect(moveTarget(grid, 'a', 'left')).toBeNull();
    expect(moveTarget(grid, 'e', 'right')).toBeNull();
  });

  it('reorders within a column', () => {
    expect(moveTarget(grid, 'b', 'up')).toEqual({ col: 0, index: 0 });
    expect(moveTarget(grid, 'b', 'down')).toEqual({ col: 0, index: 2 });
    expect(moveTarget(grid, 'a', 'up')).toBeNull();
    expect(moveTarget(grid, 'c', 'down')).toBeNull();
  });

  it('ignores cards that are not shown', () => {
    expect(moveTarget(grid, 'gone', 'right')).toBeNull();
    expect(locate(grid, 'd')).toEqual({ col: 2, row: 0 });
  });
});

describe('isTypingTarget', () => {
  it('detects text fields', () => {
    expect(isTypingTarget({ tagName: 'INPUT' } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: 'ARTICLE' } as unknown as EventTarget)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
