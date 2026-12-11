import { columnCards, inBoardOrder, type ColumnSort } from '../shared/board-state';
import {
  columnView,
  countNeedsInput,
  daysSince,
  emptyFilter,
  fullDropIndex,
  hideOldDays,
  isStale,
  needsInput,
  staleDays,
  STATUS_FILTERS,
} from '../shared/filter';
import {
  boardColumns,
  COLUMN_COLORS,
  columnCounter,
  gridTemplate,
  isCollapsed,
  isOverLimit,
  isProtectedColumn,
  MAX_COLUMN_TITLE,
  parseWipLimit,
  type ColumnAction,
} from '../shared/columns';
import { cardNote, MAX_NOTE_LENGTH } from '../shared/notes';
import { boardLabels, cardLabelNames, cardLabels, cycleLabelColor, MAX_LABEL_NAME, MAX_LABELS, type LabelAction } from '../shared/labels';
import { isTypingTarget, keyAction, moveTarget, nextFocus, selectionMoveTarget, type Direction } from '../shared/keyboard';
import {
  HIDE_OLD_CHOICES,
  OPEN_COLUMN,
  RESOLVED_COLUMN,
  STALE_CHOICES,
  type ColumnDef,
  type ColumnId,
  type HideOldDays,
  type ProjectBoard,
  type StaleDays,
  type Thread,
} from '../shared/types';
import { ThreadPeek } from './peek';
import { CSS } from './styles';

export interface BoardCallbacks {
  onMove(threadId: string, to: ColumnId, index: number): void;
  /** Move several selected cards as one block (they keep their order). */
  onMoveCards(threadIds: string[], to: ColumnId, index: number): void;
  /** Add, rename, recolor, reorder or delete a column. */
  onColumnAction(action: ColumnAction): void;
  /** One-off sort of a column's cards, saved as its manual order. */
  onSortColumn(columnId: ColumnId, by: ColumnSort): void;
  /** Create, rename, recolor or delete a label, or toggle it on a card. */
  onLabelAction(action: LabelAction): void;
  /** Set a card's private note; empty text removes it. */
  onNote(threadId: string, text: string): void;
  onOpen(threadId: string, newTab: boolean): void;
  onRefresh(): void;
  /** Change the "Hide resolved older than…" setting (undefined = off). */
  onHideOld(days: HideOldDays | undefined): void;
  /** Change the "Mark stale after…" setting (undefined = off). */
  onStaleAfter(days: StaleDays | undefined): void;
  /** Download the project's layout as a JSON file. */
  onExport(): void;
  /** The user picked a backup file to import (not applied yet). */
  onImport(text: string): void;
  /** URL of a thread page, or null when not on a project. */
  threadHref(threadId: string): string | null;
}

export interface BoardStatus {
  text: string;
}

/** The whole UI lives in a Shadow DOM so claude.ai styles can't touch it. */
export class BoardView {
  private host: HTMLElement;
  private shadow: ShadowRoot;
  private overlay: HTMLElement;
  private launcher: HTMLButtonElement;
  private launcherBadge: HTMLElement;
  private columnsEl: HTMLElement;
  private statusEl: HTMLElement;
  private toastEl: HTMLElement;
  private toastTimer?: number;
  private confirmEl: HTMLElement;
  private fileInput: HTMLInputElement;
  private boardMenuBtn: HTMLButtonElement;
  private dragId: string | null = null;
  /** Every card being dragged: the selection when a selected card is dragged, else just dragId. */
  private dragIds: string[] = [];
  /** Cards picked with Ctrl/Cmd+click or Space, moved together. */
  private selected = new Set<string>();
  private selectionEl: HTMLElement;
  private pendingIds = new Set<string>();
  private last: ProjectBoard | null = null;
  private peek: ThreadPeek;
  private filter = emptyFilter();
  private searchEl: HTMLInputElement;
  private chipsEl: HTMLElement;
  private staleChip!: HTMLButtonElement;
  /** Stale card ids from the last render (see `isStale`). */
  private staleIds = new Set<string>();
  /** The "Mark stale after" setting from the last render. */
  private staleAfter: StaleDays | undefined;
  private renderNow = Date.now();
  /** A column menu or title input is open: don't rebuild the columns under it. */
  private editing: (() => void) | null = null;
  /** A render was skipped while editing; catch up when editing ends. */
  private renderSkipped = false;
  /** Shown card ids per column, from the last render (for keyboard navigation). */
  private grid: { ids: ColumnId[]; visible: string[][]; full: string[][]; skip: boolean[] } = {
    ids: [],
    visible: [],
    full: [],
    skip: [],
  };
  /** Card to focus after the next render (a keyboard move rebuilds the columns). */
  private focusAfterRender: string | null = null;
  /** "Show" was clicked under Resolved: old cards are shown until the project changes. */
  private revealOld = false;

  constructor(private cb: BoardCallbacks) {
    this.host = document.createElement('claude-kanban-root');
    this.shadow = this.host.attachShadow({ mode: 'open' });
    this.shadow.innerHTML = `
      <style>${CSS}</style>
      <div class="root">
        <button class="launcher" hidden title="Kanban (Alt+K)">▦ Kanban<span class="launcher-badge" hidden></span></button>
        <div class="overlay" hidden role="dialog" aria-label="Kanban">
          <header>
            <h1>Project threads</h1>
            <input class="search" type="search" placeholder="Search threads, #label" aria-label="Search threads" />
            <div class="chips" role="group" aria-label="Filter by status"></div>
            <span class="status"></span>
            <button class="ghost" data-act="board-menu" aria-haspopup="menu" aria-expanded="false" title="Export or import this board">Board ▾</button>
            <button class="ghost" data-act="refresh">Refresh</button>
            <button class="ghost" data-act="close" title="Esc">Close</button>
          </header>
          <div class="confirm-bar" role="alertdialog" hidden>
            <span class="confirm-text"></span>
            <button class="primary" data-act="confirm-yes" type="button"></button>
            <button class="ghost" data-act="confirm-no" type="button">Cancel</button>
          </div>
          <div class="selection-bar" role="toolbar" aria-label="Selected cards" hidden>
            <span class="selection-count"></span>
            <select class="selection-move" aria-label="Move selected cards to"></select>
            <button class="ghost" data-act="selection-clear" type="button" title="Esc">Clear</button>
          </div>
          <input class="file-input" type="file" accept=".json,application/json" hidden />
          <div class="columns"></div>
        </div>
        <div class="toast" hidden></div>
      </div>`;
    const $ = <T extends Element>(s: string) => this.shadow.querySelector(s) as T;
    this.overlay = $('.overlay');
    this.launcher = $('.launcher');
    this.launcherBadge = $('.launcher-badge');
    this.columnsEl = $('.columns');
    this.statusEl = $('.status');
    this.toastEl = $('.toast');
    this.searchEl = $('.search');
    this.chipsEl = $('.chips');
    this.confirmEl = $('.confirm-bar');
    this.fileInput = $('.file-input');
    this.selectionEl = $('.selection-bar');
    this.buildSelectionBar();
    this.boardMenuBtn = $('[data-act="board-menu"]');
    this.buildBoardMenu();
    this.buildFilterUi();
    this.peek = new ThreadPeek(this.overlay, {
      onOpenPage: (id) => this.cb.onOpen(id, false),
      onClosed: () => this.cb.onRefresh(),
    });

    this.launcher.addEventListener('click', () => this.open());
    $('[data-act="close"]').addEventListener('click', () => this.close());
    $('[data-act="refresh"]').addEventListener('click', () => this.cb.onRefresh());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.confirmCancel) this.confirmCancel();
      else if (e.key === 'Escape' && this.editing) this.stopEditing();
      else if (e.key === 'Escape' && this.peek.isOpen) this.peek.close();
      else if (e.key === 'Escape' && this.isOpen && this.clearSelectionOnEscape(e)) return;
      else if (e.key === 'Escape' && this.isOpen && this.clearSearchOnEscape(e)) return;
      else if (e.key === 'Escape' && this.isOpen) this.close();
      if (e.altKey && (e.key === 'k' || e.key === 'K' || e.code === 'KeyK') && !this.launcher.hidden) {
        e.preventDefault();
        this.isOpen ? this.close() : this.open();
        return;
      }
      this.onBoardKey(e);
    });
  }

  private confirmCancel: (() => void) | null = null;

  /**
   * Ask for confirmation inside the board (no window.confirm, which would
   * block claude.ai). A new question replaces the previous one.
   */
  confirm(text: string, yesLabel: string, onYes: () => void): void {
    const $ = <T extends Element>(s: string) => this.confirmEl.querySelector(s) as T;
    const yes = $<HTMLButtonElement>('[data-act="confirm-yes"]');
    const no = $<HTMLButtonElement>('[data-act="confirm-no"]');
    $<HTMLElement>('.confirm-text').textContent = text;
    yes.textContent = yesLabel;
    const close = () => {
      this.confirmEl.hidden = true;
      yes.onclick = no.onclick = null;
      this.confirmCancel = null;
    };
    yes.onclick = () => {
      close();
      onYes();
    };
    no.onclick = close;
    this.confirmCancel = close;
    this.confirmEl.hidden = false;
    yes.focus();
  }

  private buildBoardMenu(): void {
    this.fileInput.addEventListener('change', async () => {
      const file = this.fileInput.files?.[0];
      this.fileInput.value = ''; // picking the same file again still fires "change"
      if (!file) return;
      try {
        this.cb.onImport(await file.text());
      } catch {
        this.toast('Could not read the file.');
      }
    });
    this.boardMenuBtn.addEventListener('click', () => {
      if (this.editing && this.boardMenuBtn.getAttribute('aria-expanded') === 'true') {
        this.stopEditing();
        return;
      }
      const menu = document.createElement('div');
      menu.className = 'col-menu board-menu';
      menu.setAttribute('role', 'menu');
      const item = (label: string, hint: string, onClick: () => void) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        b.textContent = label;
        b.title = hint;
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          this.stopEditing();
          onClick();
        });
        return b;
      };
      const current = this.last ? hideOldDays(this.last.hideResolvedOlderThan) : undefined;
      const resolvedTitle =
        (this.last && boardColumns(this.last).find((c) => c.id === RESOLVED_COLUMN)?.title) || 'Resolved';
      const label = document.createElement('div');
      label.className = 'menu-label';
      label.textContent = `Hide ${resolvedTitle} older than`;
      const choice = (days: HideOldDays | undefined) => {
        const b = item(
          (current === days ? '✓ ' : '\u2003') + (days ? `${days} days` : 'Off'),
          days ? `Hide cards in ${resolvedTitle} with no activity for ${days} days` : 'Show all cards',
          () => this.cb.onHideOld(days),
        );
        b.setAttribute('role', 'menuitemradio');
        b.setAttribute('aria-checked', String(current === days));
        return b;
      };
      const currentStale = this.last ? staleDays(this.last.staleAfter) : undefined;
      const staleLabel = document.createElement('div');
      staleLabel.className = 'menu-label';
      staleLabel.textContent = 'Mark stale after';
      const staleChoice = (days: StaleDays | undefined) => {
        const b = item(
          (currentStale === days ? '✓ ' : '\u2003') + (days ? `${days} days` : 'Off'),
          days
            ? `Mute cards outside ${resolvedTitle} with no activity for ${days} days`
            : 'Never mark cards as stale',
          () => this.cb.onStaleAfter(days),
        );
        b.setAttribute('role', 'menuitemradio');
        b.setAttribute('aria-checked', String(currentStale === days));
        return b;
      };
      const sep = () => {
        const d = document.createElement('div');
        d.className = 'menu-sep';
        return d;
      };
      menu.append(
        label,
        choice(undefined),
        ...HIDE_OLD_CHOICES.map((d) => choice(d)),
        sep(),
        staleLabel,
        staleChoice(undefined),
        ...STALE_CHOICES.map((d) => staleChoice(d)),
        sep(),
        item('Export board', 'Download columns and card placement as a JSON file', () => this.cb.onExport()),
        item('Import board…', 'Replace this board\'s layout with an exported file', () => this.fileInput.click()),
      );
      const btn = this.boardMenuBtn;
      const onOutside = (e: MouseEvent) => {
        if (!e.composedPath().includes(menu) && !e.composedPath().includes(btn)) this.stopEditing();
      };
      this.startEditing(() => {
        menu.remove();
        btn.setAttribute('aria-expanded', 'false');
        this.shadow.removeEventListener('mousedown', onOutside as EventListener, true);
      });
      this.shadow.addEventListener('mousedown', onOutside as EventListener, true);
      btn.setAttribute('aria-expanded', 'true');
      menu.style.left = `${btn.offsetLeft}px`;
      btn.after(menu);
    });
  }

  private buildFilterUi(): void {
    this.searchEl.addEventListener('input', () => {
      this.filter.query = this.searchEl.value;
      this.rerender();
    });
    for (const { id, label } of STATUS_FILTERS) {
      const chip = document.createElement('button');
      chip.className = 'chip';
      chip.type = 'button';
      chip.dataset.state = id;
      chip.textContent = label;
      chip.setAttribute('aria-pressed', 'false');
      chip.addEventListener('click', () => {
        const on = !this.filter.states.has(id);
        on ? this.filter.states.add(id) : this.filter.states.delete(id);
        chip.setAttribute('aria-pressed', String(on));
        this.rerender();
      });
      this.chipsEl.append(chip);
    }
    const stale = document.createElement('button');
    stale.className = 'chip chip-stale';
    stale.type = 'button';
    stale.dataset.state = 'stale';
    stale.textContent = 'Stale';
    stale.title = 'Show only cards with no recent activity';
    stale.setAttribute('aria-pressed', 'false');
    stale.hidden = true; // shown once "Mark stale after" is on
    stale.addEventListener('click', () => {
      this.filter.stale = !this.filter.stale;
      stale.setAttribute('aria-pressed', String(this.filter.stale));
      this.rerender();
    });
    this.staleChip = stale;
    this.chipsEl.append(stale);
  }

  /** Show the Stale chip only while the setting is on; turning it off clears the chip. */
  private syncStaleChip(days: StaleDays | undefined): void {
    this.staleChip.hidden = !days;
    this.staleChip.title = days ? `Show only cards with no activity for more than ${days} days` : '';
    if (!days && this.filter.stale) {
      this.filter.stale = false;
      this.staleChip.setAttribute('aria-pressed', 'false');
    }
  }

  /** Arrow keys, Enter, Alt+arrows / [ ] and `/` while the board is open. */
  private onBoardKey(e: KeyboardEvent): void {
    if (!this.isOpen || this.peek.isOpen || this.editing || this.dragId || e.defaultPrevented) return;
    const target = e.composedPath()[0];
    if (isTypingTarget(target)) return;
    const card = target instanceof HTMLElement && target.classList.contains('card') ? target : null;
    const id = card?.dataset.id ?? null;
    const action = keyAction(e, !!id);
    if (!action) return;
    if (action.type === 'search') {
      e.preventDefault();
      this.searchEl.focus();
      this.searchEl.select();
    } else if (action.type === 'focus') {
      const next = nextFocus(this.grid.visible, id, action.dir, this.grid.skip);
      e.preventDefault();
      if (next) this.focusCard(next);
    } else if (id && action.type === 'move') {
      e.preventDefault();
      this.moveWithKeyboard(id, action.dir);
    } else if (id && action.type === 'select') {
      e.preventDefault();
      this.toggleSelected(id);
    } else if (card && id && action.type === 'note') {
      e.preventDefault();
      this.editNote(id, card);
    } else if (id && action.type === 'open') {
      e.preventDefault();
      const t = this.last?.threads[id];
      if (action.newTab) this.cb.onOpen(id, true);
      else if (action.fullPage) this.cb.onOpen(id, false);
      else if (t) this.openThread(t);
    }
  }

  /** Same code path as a drop, so moving into Resolved still syncs. */
  private moveWithKeyboard(id: string, dir: Direction): void {
    if (this.selected.has(id) && this.selected.size > 1) {
      const to = selectionMoveTarget(this.grid.visible, id, this.selected, dir, this.grid.skip);
      if (!to) return;
      const ids = inBoardOrder(this.grid.visible, this.selected);
      const index = fullDropIndex(this.grid.full[to.col], this.grid.visible[to.col], to.index, ids);
      this.focusAfterRender = id;
      this.cb.onMoveCards(ids, this.grid.ids[to.col], index);
      this.focusAfterRender = null;
      this.focusCard(id);
      return;
    }
    const to = moveTarget(this.grid.visible, id, dir, this.grid.skip);
    if (!to) return;
    const index = fullDropIndex(this.grid.full[to.col], this.grid.visible[to.col], to.index, id);
    this.focusAfterRender = id;
    this.cb.onMove(id, this.grid.ids[to.col], index);
    this.focusAfterRender = null;
    this.focusCard(id);
  }

  private focusCard(id: string): void {
    const el = this.columnsEl.querySelector<HTMLElement>(`.card[data-id="${CSS_escape(id)}"]`);
    if (!el) return;
    el.focus();
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /** Esc inside a non-empty search box clears it instead of closing the board. */
  private clearSearchOnEscape(e: KeyboardEvent): boolean {
    if (e.composedPath()[0] !== this.searchEl || !this.searchEl.value) return false;
    e.preventDefault();
    this.searchEl.value = '';
    this.filter.query = '';
    this.rerender();
    return true;
  }

  /* ------------------------------ selection ----------------------------- */

  private buildSelectionBar(): void {
    const move = this.selectionEl.querySelector<HTMLSelectElement>('.selection-move')!;
    move.addEventListener('change', () => {
      const to = move.value;
      move.value = '';
      if (!to || !this.selected.size) return;
      const ids = inBoardOrder(this.grid.visible, this.selected);
      this.clearSelection(false);
      this.cb.onMoveCards(ids, to, 0);
    });
    this.selectionEl
      .querySelector('[data-act="selection-clear"]')!
      .addEventListener('click', () => this.clearSelection());
  }

  private toggleSelected(id: string): void {
    this.selected.has(id) ? this.selected.delete(id) : this.selected.add(id);
    const card = this.columnsEl.querySelector<HTMLElement>(`.card[data-id="${CSS_escape(id)}"]`);
    card?.classList.toggle('selected', this.selected.has(id));
    card?.setAttribute('aria-selected', String(this.selected.has(id)));
    this.updateSelectionBar();
  }

  /** Forget the selection; re-render the cards unless a render follows anyway. */
  private clearSelection(rerender = true): void {
    if (!this.selected.size) return;
    this.selected.clear();
    this.updateSelectionBar();
    if (rerender) this.rerender();
  }

  /** Esc with a selection clears it instead of closing the board. */
  private clearSelectionOnEscape(e: KeyboardEvent): boolean {
    if (!this.selected.size || isTypingTarget(e.composedPath()[0])) return false;
    e.preventDefault();
    this.clearSelection();
    return true;
  }

  private updateSelectionBar(): void {
    const n = this.selected.size;
    this.selectionEl.hidden = n === 0;
    if (!n) return;
    this.selectionEl.querySelector('.selection-count')!.textContent = `${n} selected`;
    const move = this.selectionEl.querySelector<HTMLSelectElement>('.selection-move')!;
    const cols = this.last ? boardColumns(this.last) : [];
    move.replaceChildren(
      new Option('Move to…', ''),
      ...cols.map((c) => new Option(c.title, c.id)),
    );
    move.value = '';
  }

  private rerender(): void {
    if (this.last) this.render(this.last);
  }

  attach(): void {
    if (!this.host.isConnected) document.documentElement.appendChild(this.host);
  }

  get isOpen(): boolean {
    return !this.overlay.hidden;
  }

  /** Show the launcher only on project pages. */
  setAvailable(available: boolean): void {
    this.launcher.hidden = !available;
    if (!available) this.close();
  }

  /** Forget the loaded thread page (the project changed). */
  resetPeek(): void {
    this.peek.reset();
    this.revealOld = false;
    this.selected.clear();
    this.updateSelectionBar();
  }

  /** Show a thread's chat in a popup over the board. */
  openThread(t: Pick<Thread, 'id' | 'title'>): void {
    const href = this.cb.threadHref(t.id);
    if (href) this.peek.open(t.id, t.title, href);
  }

  open(): void {
    this.overlay.hidden = false;
    this.launcher.hidden = true;
    this.cb.onRefresh();
  }

  close(): void {
    if (this.overlay.hidden) return;
    this.confirmCancel?.();
    this.peek.close();
    this.peek.reset(); // don't keep a second copy of claude.ai running in the background
    this.overlay.hidden = true;
    this.launcher.hidden = false;
  }

  setStatus(s: BoardStatus): void {
    this.statusEl.textContent = s.text;
    this.statusEl.title = s.text;
  }

  setPending(id: string, pending: boolean): void {
    pending ? this.pendingIds.add(id) : this.pendingIds.delete(id);
    if (this.last) this.render(this.last);
  }

  toast(text: string, ms = 5000): void {
    this.toastEl.textContent = text;
    this.toastEl.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toastEl.hidden = true), ms);
  }

  render(board: ProjectBoard): void {
    this.last = board;
    this.updateLauncherBadge(board);
    if (this.dragId || this.editing) {
      this.renderSkipped = true; // don't rebuild under the user's cursor
      return;
    }
    this.renderSkipped = false;
    const active = this.shadow.activeElement;
    const focusId =
      this.focusAfterRender ??
      (active instanceof HTMLElement && active.classList.contains('card') ? active.dataset.id ?? null : null);
    const cols = boardColumns(board);
    const hideOld = hideOldDays(board.hideResolvedOlderThan);
    const now = Date.now();
    const staleAfter = staleDays(board.staleAfter);
    this.syncStaleChip(staleAfter);
    this.staleAfter = staleAfter;
    this.renderNow = now;
    this.staleIds = new Set();
    if (staleAfter) {
      for (const [id, t] of Object.entries(board.threads)) {
        if (t && isStale(t, board.entries[id]?.column, staleAfter, now)) this.staleIds.add(id);
      }
    }
    const grid: typeof this.grid = { ids: [], visible: [], full: [], skip: [] };
    this.columnsEl.style.gridTemplateColumns = gridTemplate(cols);
    this.columnsEl.replaceChildren(
      ...cols.map((def, i) => {
        const all = columnCards(board, def.id);
        const v = columnView(all, this.filter, {
          hideOlderThan: def.id === RESOLVED_COLUMN ? hideOld : undefined,
          revealOld: this.revealOld,
          now,
          labelsOf: (id) => cardLabelNames(board, id),
          noteOf: (id) => cardNote(board, id),
          staleOf: (id) => this.staleIds.has(id),
        });
        const { shown, filtering } = v;
        const collapsed = isCollapsed(def);
        grid.ids.push(def.id);
        grid.full.push(all.map((t) => t.id));
        grid.visible.push(collapsed ? [] : shown.map((t) => t.id));
        grid.skip.push(collapsed);
        return collapsed
          ? this.renderCollapsedColumn(def, shown, all, filtering)
          : this.renderColumn(def, i, cols.length, shown, all, filtering, v.old);
      }),
      this.renderAddColumn(),
    );
    this.grid = grid;
    // Cards that are no longer shown (filtered out, collapsed, gone) leave the selection.
    const shownIds = new Set(grid.visible.flat());
    for (const id of this.selected) if (!shownIds.has(id)) this.selected.delete(id);
    this.updateSelectionBar();
    if (focusId) this.columnsEl.querySelector<HTMLElement>(`.card[data-id="${CSS_escape(focusId)}"]`)?.focus();
  }

  /* ---------------------------- column editing --------------------------- */

  private startEditing(stop: () => void): void {
    // Close the previous menu/input without rebuilding: the caller's elements must stay attached.
    const prev = this.editing;
    this.editing = null;
    prev?.();
    this.editing = stop;
  }

  /**
   * Close the open column menu / input (without committing an input). Rebuilds
   * the columns only if a render was skipped meanwhile, so a click that ended
   * editing still reaches its (unchanged) target.
   */
  private stopEditing(): void {
    const stop = this.editing;
    this.editing = null;
    stop?.();
    if (this.renderSkipped) this.rerender();
  }

  /**
   * Swap `target` for a text input. Enter or blur commits, Esc cancels.
   * With `allowEmpty`, clearing the value commits an empty string.
   */
  private inlineInput(
    target: HTMLElement,
    value: string,
    placeholder: string,
    commit: (v: string) => void,
    opts: { allowEmpty?: boolean; maxLength?: number; numeric?: boolean } = {},
  ): void {
    const input = document.createElement('input');
    input.className = 'col-input';
    input.value = value;
    input.placeholder = placeholder;
    input.maxLength = opts.maxLength ?? MAX_COLUMN_TITLE;
    if (opts.numeric) input.inputMode = 'numeric';
    input.setAttribute('aria-label', placeholder);
    let done = false;
    const finish = (save: boolean) => {
      if (done) return;
      done = true;
      const v = input.value.trim();
      if (this.editing === cancel) this.editing = null;
      input.replaceWith(target);
      if (save && (v || opts.allowEmpty) && v !== value) commit(v);
      else if (this.renderSkipped && !this.editing) this.rerender();
    };
    const cancel = () => finish(false);
    this.startEditing(cancel);
    input.addEventListener('keydown', (e) => {
      e.stopPropagation(); // keep Esc/Alt+K away from the board shortcuts
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    target.replaceWith(input);
    input.focus();
    input.select();
  }

  private openColumnTitle(): string {
    const open = this.last && boardColumns(this.last).find((c) => c.id === OPEN_COLUMN);
    return open ? `"${open.title}"` : 'the first column';
  }

  private renderAddColumn(): HTMLElement {
    const btn = document.createElement('button');
    btn.className = 'add-column';
    btn.type = 'button';
    btn.textContent = '+ Add column';
    btn.addEventListener('click', () =>
      this.inlineInput(btn, '', 'Column name', (title) => this.cb.onColumnAction({ type: 'add', title })),
    );
    return btn;
  }

  private openColumnMenu(def: ColumnDef, index: number, count: number, anchor: HTMLElement, titleEl: HTMLElement): void {
    const menu = document.createElement('div');
    menu.className = 'col-menu';
    menu.setAttribute('role', 'menu');
    const act = (a: ColumnAction) => {
      this.stopEditing();
      this.cb.onColumnAction(a);
    };
    const item = (label: string, onClick: () => void, disabled = false, hint = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.textContent = label;
      b.disabled = disabled;
      if (hint) b.title = hint;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        onClick();
      });
      return b;
    };
    const swatches = document.createElement('div');
    swatches.className = 'swatches';
    swatches.setAttribute('aria-label', 'Column color');
    for (const color of [undefined, ...COLUMN_COLORS]) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'swatch' + (color ? '' : ' swatch-none') + (def.color === color ? ' selected' : '');
      if (color) sw.style.background = color;
      sw.title = color ? `Color ${color}` : 'No color';
      sw.setAttribute('aria-label', sw.title);
      sw.addEventListener('click', (e) => {
        e.stopPropagation();
        act({ type: 'color', id: def.id, color });
      });
      swatches.append(sw);
    }
    const protectedCol = isProtectedColumn(def.id);
    menu.append(
      item('Rename', () => {
        this.inlineInput(titleEl, def.title, 'Column name', (title) =>
          this.cb.onColumnAction({ type: 'rename', id: def.id, title }),
        );
      }),
      swatches,
      item(def.wipLimit ? `WIP limit: ${def.wipLimit}…` : 'Set WIP limit…', () => {
        this.inlineInput(
          titleEl,
          def.wipLimit ? String(def.wipLimit) : '',
          'WIP limit (empty = none)',
          (v) => {
            const limit = parseWipLimit(v);
            if (limit !== null) this.cb.onColumnAction({ type: 'wip', id: def.id, limit });
          },
          { allowEmpty: true, maxLength: 3, numeric: true },
        );
      }, false, 'Warn when this column holds more cards. Empty or 0 = no limit'),
      item('Sort by last activity', () => {
        this.stopEditing();
        this.cb.onSortColumn(def.id, 'activity');
      }, false, 'Reorder the cards once, newest activity first. Dragging afterwards works as before'),
      item('Sort by title', () => {
        this.stopEditing();
        this.cb.onSortColumn(def.id, 'title');
      }, false, 'Reorder the cards once, A to Z'),
      item('Collapse column', () => act({ type: 'collapse', id: def.id, collapsed: true }), false,
        'Show this column as a narrow strip. Double-click the strip to expand it'),
      item('Move left', () => act({ type: 'move', id: def.id, index: index - 1 }), index === 0),
      item('Move right', () => act({ type: 'move', id: def.id, index: index + 1 }), index === count - 1),
      item(
        'Delete column',
        () => act({ type: 'remove', id: def.id }),
        protectedCol,
        protectedCol ? `${def.title} can't be deleted` : `Its cards move to ${this.openColumnTitle()}`,
      ),
    );
    menu.addEventListener('click', (e) => e.stopPropagation());
    const onOutside = (e: MouseEvent) => {
      if (!e.composedPath().includes(menu) && !e.composedPath().includes(anchor)) this.stopEditing();
    };
    this.startEditing(() => {
      menu.remove();
      anchor.setAttribute('aria-expanded', 'false');
      this.shadow.removeEventListener('mousedown', onOutside as EventListener, true);
    });
    this.shadow.addEventListener('mousedown', onOutside as EventListener, true);
    anchor.setAttribute('aria-expanded', 'true');
    anchor.after(menu);
  }

  /** Count of threads waiting on the user, shown on the launcher button. */
  private updateLauncherBadge(board: ProjectBoard): void {
    const n = countNeedsInput(Object.values(board.threads));
    this.launcherBadge.hidden = n === 0;
    this.launcherBadge.textContent = String(n);
    this.launcher.title = n ? `Kanban (Alt+K) · ${n} thread(s) need your input` : 'Kanban (Alt+K)';
    this.launcher.setAttribute('aria-label', n ? `Kanban, ${n} thread(s) need your input` : 'Kanban');
  }

  private renderColumn(
    def: ColumnDef,
    index: number,
    count: number,
    cards: Thread[],
    all: Thread[],
    filtering: boolean,
    old = 0,
  ): HTMLElement {
    const colId = def.id;
    const col = document.createElement('section');
    const over = isOverLimit(def, all.length);
    col.className = 'column' + (def.color ? ' colored' : '') + (over ? ' over-limit' : '');
    col.dataset.col = colId;
    if (def.color) col.style.setProperty('--col-color', def.color);
    const h = document.createElement('h2');
    h.innerHTML = `<span class="col-title"></span><span class="count"></span><button class="col-menu-btn" type="button" aria-haspopup="menu" aria-expanded="false">⋯</button>`;
    const titleEl = h.children[0] as HTMLElement;
    titleEl.textContent = def.title;
    titleEl.title = 'Double-click to rename';
    titleEl.addEventListener('dblclick', () =>
      this.inlineInput(titleEl, def.title, 'Column name', (title) =>
        this.cb.onColumnAction({ type: 'rename', id: colId, title }),
      ),
    );
    const counter = h.children[1] as HTMLElement;
    counter.textContent = columnCounter(def, cards.length, all.length, filtering);
    counter.title = counterHint(def, cards.length, all.length, filtering, over);
    const menuBtn = h.children[2] as HTMLButtonElement;
    menuBtn.title = `Column options: ${def.title}`;
    menuBtn.setAttribute('aria-label', menuBtn.title);
    menuBtn.addEventListener('click', () => {
      if (this.editing && menuBtn.getAttribute('aria-expanded') === 'true') this.stopEditing();
      else this.openColumnMenu(def, index, count, menuBtn, titleEl);
    });
    const list = document.createElement('div');
    list.className = 'list';
    if (!cards.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent =
        old && !this.revealOld ? 'No recent threads' : filtering && all.length ? 'No matching threads' : 'Drop a card here';
      list.append(empty);
    }
    for (const t of cards) list.append(this.renderCard(t));
    col.append(h, list);
    if (old) col.append(this.renderOldFooter(old));
    this.wireDrop(col, list, colId, () => ({ full: all.map((t) => t.id), visible: cards.map((t) => t.id) }));
    return col;
  }

  /**
   * A collapsed column: a narrow strip with the rotated title and the counter.
   * Double-click (or the ▸ button) expands it. Cards dropped on it go to the top.
   */
  private renderCollapsedColumn(def: ColumnDef, cards: Thread[], all: Thread[], filtering: boolean): HTMLElement {
    const col = document.createElement('section');
    const over = isOverLimit(def, all.length);
    col.className = 'column collapsed' + (def.color ? ' colored' : '') + (over ? ' over-limit' : '');
    col.dataset.col = def.id;
    if (def.color) col.style.setProperty('--col-color', def.color);
    const expand = () => this.cb.onColumnAction({ type: 'collapse', id: def.id, collapsed: false });
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'col-expand-btn';
    btn.textContent = '▸';
    btn.title = `Expand ${def.title}`;
    btn.setAttribute('aria-label', btn.title);
    btn.addEventListener('click', expand);
    const counter = document.createElement('span');
    counter.className = 'count';
    counter.textContent = columnCounter(def, cards.length, all.length, filtering);
    const title = document.createElement('span');
    title.className = 'col-title';
    title.textContent = def.title;
    const h = document.createElement('h2');
    h.append(btn, counter, title);
    col.title = `${def.title}: ${counterHint(def, cards.length, all.length, filtering, over) || `${all.length} card(s)`}. Double-click to expand`;
    col.addEventListener('dblclick', expand);
    const list = document.createElement('div');
    list.className = 'list';
    col.append(h, list);
    // No cards are shown, so any drop lands at the top (index 0 in the full list).
    this.wireDrop(col, list, def.id, () => ({ full: all.map((t) => t.id), visible: [] }), true);
    return col;
  }

  /** `N older hidden · Show` under Resolved, or `· Hide` once revealed. */
  private renderOldFooter(old: number): HTMLElement {
    const foot = document.createElement('div');
    foot.className = 'old-footer';
    const text = document.createElement('span');
    text.textContent = this.revealOld ? `Showing ${old} older` : `${old} older hidden`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'link';
    btn.textContent = this.revealOld ? 'Hide' : 'Show';
    btn.title = this.revealOld ? 'Hide the older cards again' : 'Show the older cards until you switch project';
    btn.addEventListener('click', () => {
      this.revealOld = !this.revealOld;
      this.rerender();
    });
    foot.append(text, ' · ', btn);
    return foot;
  }

  private renderCard(t: Thread): HTMLElement {
    const card = document.createElement('article');
    const waiting = needsInput(t);
    const selected = this.selected.has(t.id);
    const stale = this.staleIds.has(t.id);
    card.className =
      'card' +
      (waiting ? ' needs-input' : '') +
      (stale ? ' stale' : '') +
      (this.pendingIds.has(t.id) ? ' pending' : '') +
      (selected ? ' selected' : '');
    card.setAttribute('aria-selected', String(selected));
    card.draggable = true;
    card.dataset.id = t.id;
    card.tabIndex = 0;

    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = t.title;
    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'card-menu-btn';
    menuBtn.textContent = '⋯';
    menuBtn.title = 'Labels and note (or right-click the card)';
    menuBtn.setAttribute('aria-label', `Labels and note: ${t.title}`);
    menuBtn.setAttribute('aria-haspopup', 'menu');
    menuBtn.setAttribute('aria-expanded', 'false');
    menuBtn.draggable = false;
    menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleCardMenu(t.id, card, menuBtn);
    });
    card.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.toggleCardMenu(t.id, card, menuBtn);
    });
    const meta = document.createElement('div');
    meta.className = 'meta';
    if (t.updatedAt) {
      const d = document.createElement('span');
      d.textContent = formatDate(t.updatedAt);
      d.title = new Date(t.updatedAt).toLocaleString('en-US');
      meta.append(d);
    }
    if (stale) {
      const days = Math.max(daysSince(t, this.renderNow), this.staleAfter ?? 0);
      const b = document.createElement('span');
      b.className = 'badge badge-stale';
      b.textContent = `🕒 ${days}d`;
      b.title = `No activity for ${days} days`;
      b.setAttribute('aria-label', b.title);
      meta.append(b);
    }
    if (t.state) {
      const b = document.createElement('span');
      b.className = 'badge' + (waiting ? ' badge-attention' : '');
      b.textContent = t.state;
      if (waiting) b.title = 'Waiting on you';
      meta.append(b);
    }
    card.append(menuBtn, title);
    const pills = this.renderLabelPills(t.id);
    if (pills) card.append(pills);
    const note = this.renderNote(t.id, card);
    if (note) card.append(note);
    card.append(meta);
    const snippet = t.lastMessage ?? t.snippet;
    if (snippet) {
      const s = document.createElement('div');
      s.className = 'snippet';
      s.textContent = snippet;
      s.title = t.lastMessage ? 'Last message' : 'First message';
      card.append(s);
    }

    // Click: chat in a popup. Shift+click: full page. Ctrl/Cmd+click: select.
    // Middle click (or Ctrl/Cmd+Enter): new tab.
    const activate = (e: MouseEvent | KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) this.toggleSelected(t.id);
      else if (e.shiftKey) this.cb.onOpen(t.id, false);
      else this.openThread(t);
    };
    card.addEventListener('click', activate);
    card.addEventListener('auxclick', (e) => e.button === 1 && this.cb.onOpen(t.id, true));
    card.addEventListener('dragstart', (e) => {
      this.dragId = t.id;
      this.dragIds =
        this.selected.has(t.id) && this.selected.size > 1 ? inBoardOrder(this.grid.visible, this.selected) : [t.id];
      card.classList.add('dragging');
      if (this.dragIds.length > 1) {
        for (const id of this.dragIds) {
          this.columnsEl.querySelector(`.card[data-id="${CSS_escape(id)}"]`)?.classList.add('dragging');
        }
      }
      e.dataTransfer?.setData('text/plain', t.id);
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    });
    card.addEventListener('dragend', () => {
      this.columnsEl.querySelectorAll('.card.dragging').forEach((c) => c.classList.remove('dragging'));
      this.dragId = null;
      this.dragIds = [];
      this.clearDropUi();
      if (this.last) this.render(this.last);
    });
    return card;
  }

  /* -------------------------------- notes -------------------------------- */

  /** The card's private note line, or null when it has none. Click to edit. */
  private renderNote(threadId: string, card: HTMLElement): HTMLElement | null {
    const text = this.last ? cardNote(this.last, threadId) : '';
    if (!text) return null;
    const note = document.createElement('div');
    note.className = 'note';
    note.textContent = text;
    note.title = 'Private note (only on this device). Click or press N to edit';
    note.addEventListener('click', (e) => {
      e.stopPropagation();
      this.editNote(threadId, card);
    });
    return note;
  }

  /**
   * Show a note input on the card, in place of its note line. Enter or blur
   * saves, Esc cancels, saving empty text removes the note.
   */
  private editNote(threadId: string, card: HTMLElement): void {
    const value = this.last ? cardNote(this.last, threadId) : '';
    const input = document.createElement('input');
    input.className = 'col-input note-input';
    input.value = value;
    input.placeholder = 'Private note, e.g. check on staging';
    input.maxLength = MAX_NOTE_LENGTH;
    input.setAttribute('aria-label', 'Card note');
    const old = card.querySelector<HTMLElement>(':scope > .note');
    // Keep clicks, drags and typing inside the input away from the card and the board.
    for (const type of ['click', 'dblclick', 'contextmenu', 'auxclick', 'mousedown']) input.addEventListener(type, (e) => e.stopPropagation());
    let done = false;
    const finish = (save: boolean) => {
      if (done) return;
      done = true;
      if (this.editing === cancel) this.editing = null;
      card.draggable = true;
      if (old) input.replaceWith(old);
      else input.remove();
      const changed = save && input.value.trim() !== value;
      if (changed) this.cb.onNote(threadId, input.value);
      else if (this.renderSkipped && !this.editing) this.rerender();
      if (!this.editing) this.focusCard(threadId);
    };
    const cancel = () => finish(false);
    this.startEditing(cancel);
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    card.draggable = false; // text selection in the input must not start a drag
    if (old) old.replaceWith(input);
    else card.querySelector(':scope > .meta')?.before(input);
    input.focus();
    input.select();
  }

  /* ------------------------------- labels ------------------------------- */

  private renderLabelPills(threadId: string): HTMLElement | null {
    const labels = this.last ? cardLabels(this.last, threadId) : [];
    if (!labels.length) return null;
    const wrap = document.createElement('div');
    wrap.className = 'labels';
    for (const l of labels) {
      const pill = document.createElement('span');
      pill.className = 'label-pill';
      pill.style.setProperty('--label-color', l.color);
      pill.textContent = l.name;
      pill.title = `Label "${l.name}". Search #${l.name.toLowerCase().replace(/\s+/g, '-')} to filter`;
      wrap.append(pill);
    }
    return wrap;
  }

  /**
   * Label menu of a card, shown right under it: click a label to put it on
   * the card or take it off; type a name to create one. Stays open while you
   * pick several labels; the board catches up when it closes.
   */
  private toggleCardMenu(threadId: string, card: HTMLElement, anchor: HTMLElement): void {
    if (this.editing && anchor.getAttribute('aria-expanded') === 'true') {
      this.stopEditing();
      return;
    }
    const menu = document.createElement('div');
    menu.className = 'col-menu card-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Card labels and note');
    // Keep clicks and drags inside the menu away from the card.
    for (const type of ['click', 'dblclick', 'contextmenu', 'auxclick']) menu.addEventListener(type, (e) => e.stopPropagation());
    menu.addEventListener('keydown', (e) => {
      e.stopPropagation(); // keep typing away from the board shortcuts
      if (e.key === 'Escape') {
        this.stopEditing();
        this.focusCard(threadId);
      }
    });
    const rows = document.createElement('div');
    rows.className = 'label-rows';
    const input = document.createElement('input');
    input.className = 'col-input label-new';
    input.placeholder = 'New label';
    input.maxLength = MAX_LABEL_NAME;
    input.setAttribute('aria-label', 'New label name');
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && input.value.trim()) {
        this.cb.onLabelAction({ type: 'add', name: input.value, threadId });
        input.value = '';
        fill();
      }
    });
    const fill = () => {
      const board = this.last;
      const labels = board ? boardLabels(board) : [];
      const on = new Set(board ? cardLabels(board, threadId).map((l) => l.id) : []);
      input.disabled = labels.length >= MAX_LABELS;
      input.placeholder = input.disabled ? `Up to ${MAX_LABELS} labels` : labels.length ? 'New label' : 'First label, e.g. bug';
      rows.replaceChildren(
        ...labels.map((l) => {
          const row = document.createElement('div');
          row.className = 'label-row';
          const dot = document.createElement('button');
          dot.type = 'button';
          dot.className = 'swatch label-dot';
          dot.style.background = l.color;
          dot.title = 'Change color';
          dot.setAttribute('aria-label', `Change color of ${l.name}`);
          dot.addEventListener('click', () => {
            this.cb.onLabelAction({ type: 'color', id: l.id, color: cycleLabelColor(l.color) });
            fill();
          });
          const toggle = document.createElement('button');
          toggle.type = 'button';
          toggle.className = 'label-toggle';
          toggle.setAttribute('role', 'menuitemcheckbox');
          toggle.setAttribute('aria-checked', String(on.has(l.id)));
          toggle.textContent = (on.has(l.id) ? '✓ ' : '\u2003') + l.name;
          toggle.addEventListener('click', () => {
            this.cb.onLabelAction({ type: 'toggle', id: l.id, threadId });
            fill();
          });
          const rename = document.createElement('button');
          rename.type = 'button';
          rename.className = 'label-icon';
          rename.textContent = '✎';
          rename.title = 'Rename label';
          rename.setAttribute('aria-label', `Rename ${l.name}`);
          rename.addEventListener('click', () => this.renameLabelInRow(toggle, l.id, l.name, fill));
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'label-icon';
          del.textContent = '×';
          del.title = 'Delete label from all cards';
          del.setAttribute('aria-label', `Delete ${l.name}`);
          del.addEventListener('click', () => {
            const used = board ? Object.values(board.cardLabels ?? {}).filter((ids) => ids.includes(l.id)).length : 0;
            this.stopEditing();
            this.confirm(
              `Delete label "${l.name}"?${used ? ` It is removed from ${used} card${used === 1 ? '' : 's'}.` : ''}`,
              'Delete',
              () => this.cb.onLabelAction({ type: 'remove', id: l.id }),
            );
          });
          row.append(dot, toggle, rename, del);
          return row;
        }),
      );
    };
    fill();
    const hasNote = !!(this.last && cardNote(this.last, threadId));
    const noteBtn = document.createElement('button');
    noteBtn.type = 'button';
    noteBtn.className = 'label-toggle note-item';
    noteBtn.setAttribute('role', 'menuitem');
    noteBtn.textContent = hasNote ? 'Edit note…' : 'Add note…';
    noteBtn.title = 'A private note shown on the card (N)';
    noteBtn.addEventListener('click', () => {
      this.stopEditing();
      const el = this.columnsEl.querySelector<HTMLElement>(`.card[data-id="${CSS_escape(threadId)}"]`);
      if (el) this.editNote(threadId, el);
    });
    const sep = document.createElement('div');
    sep.className = 'menu-sep';
    menu.append(noteBtn, sep, rows, input);
    const onOutside = (e: MouseEvent) => {
      if (!e.composedPath().includes(menu) && !e.composedPath().includes(anchor)) this.stopEditing();
    };
    this.startEditing(() => {
      menu.remove();
      anchor.setAttribute('aria-expanded', 'false');
      card.draggable = true;
      this.shadow.removeEventListener('mousedown', onOutside as EventListener, true);
    });
    this.shadow.addEventListener('mousedown', onOutside as EventListener, true);
    anchor.setAttribute('aria-expanded', 'true');
    card.draggable = false; // text selection in the input must not start a drag
    card.after(menu);
    input.focus();
  }

  /** Swap a label row's name for an input. Enter or blur saves, Esc cancels. */
  private renameLabelInRow(target: HTMLElement, id: string, name: string, refresh: () => void): void {
    const input = document.createElement('input');
    input.className = 'col-input';
    input.value = name;
    input.maxLength = MAX_LABEL_NAME;
    input.setAttribute('aria-label', 'Label name');
    let done = false;
    const finish = (save: boolean) => {
      if (done) return;
      done = true;
      const v = input.value.trim();
      if (save && v && v !== name) this.cb.onLabelAction({ type: 'rename', id, name: v });
      if (input.isConnected) refresh();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') {
        e.stopPropagation(); // cancel the rename, keep the menu open
        finish(false);
      }
    });
    input.addEventListener('blur', () => finish(true));
    target.replaceWith(input);
    input.focus();
    input.select();
  }

  private placeholder = Object.assign(document.createElement('div'), { className: 'placeholder' });

  private wireDrop(
    col: HTMLElement,
    list: HTMLElement,
    colId: ColumnId,
    ids: () => { full: string[]; visible: string[] },
    toTop = false,
  ): void {
    col.addEventListener('dragover', (e) => {
      if (!this.dragId) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      this.shadow.querySelectorAll('.column.drop-target').forEach((c) => c !== col && c.classList.remove('drop-target'));
      col.classList.add('drop-target');
      if (toTop) return; // a collapsed strip just highlights
      const idx = this.indexAt(list, e.clientY);
      const cards = [...list.querySelectorAll<HTMLElement>('.card:not(.dragging)')];
      list.insertBefore(this.placeholder, cards[idx] ?? null);
    });
    col.addEventListener('dragleave', (e) => {
      if (!col.contains(e.relatedTarget as Node)) {
        col.classList.remove('drop-target');
        this.placeholder.remove();
      }
    });
    col.addEventListener('drop', (e) => {
      e.preventDefault();
      const id = this.dragId;
      if (!id) return;
      const moving = this.dragIds.length ? this.dragIds : [id];
      const { full, visible } = ids();
      // Hidden (filtered-out) cards keep their place in the column order.
      const idx = toTop ? 0 : fullDropIndex(full, visible, this.indexAt(list, e.clientY), moving);
      this.dragId = null;
      this.dragIds = [];
      this.clearDropUi();
      if (moving.length > 1) {
        this.clearSelection(false);
        this.cb.onMoveCards(moving, colId, idx);
      } else this.cb.onMove(id, colId, idx);
    });
  }

  /** Index among the non-dragged cards at which the pointer would drop. */
  private indexAt(list: HTMLElement, y: number): number {
    const cards = [...list.querySelectorAll<HTMLElement>('.card:not(.dragging)')];
    const i = cards.findIndex((c) => {
      const r = c.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    return i === -1 ? cards.length : i;
  }

  private clearDropUi(): void {
    this.placeholder.remove();
    this.shadow.querySelectorAll('.drop-target').forEach((c) => c.classList.remove('drop-target'));
  }
}

function CSS_escape(s: string): string {
  return globalThis.CSS?.escape ? globalThis.CSS.escape(s) : s.replace(/["\\]/g, '\\$&');
}

/** Tooltip of a column counter ('' when there is nothing to explain). */
function counterHint(def: ColumnDef, shown: number, total: number, filtering: boolean, over: boolean): string {
  if (def.wipLimit) {
    return over
      ? `Over the WIP limit: ${total} cards, limit ${def.wipLimit}`
      : `${total} of ${def.wipLimit} cards (WIP limit)`;
  }
  return filtering ? `${shown} shown of ${total}` : '';
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  if (days < 7) return `${days} d ago`;
  return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
}
