# Kanban for Claude Projects

Unofficial Chrome extension (Manifest V3) that shows the threads of a claude.ai project
(`claude.ai/code/project/chan_…`) as a Kanban board: **Open**, **In progress**, **Resolved**.

All data stays in your browser (`chrome.storage.local`). The extension sends nothing to third-party
servers: it only reads responses claude.ai already loads, and repeats claude.ai's own requests using
your existing session.

## Install (development)

```bash
npm install
npm run build        # or: npm run watch
```

Chrome → `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select the `dist/` folder.

`npm run package` builds a Chrome Web Store zip in `release/`. See [docs/PUBLISHING.md](docs/PUBLISHING.md).

## Usage

* On a project page a **▦ Kanban** button appears in the bottom-right corner (or press `Alt+K`). `Esc` closes the board.
* Clicking a card opens the thread's chat in a popup over the board, so you can keep talking to Claude without
  leaving the board. `Esc`, **Close** or a click outside closes it; **Open full page** opens the thread in the tab.
  Shift+click opens the thread in the same tab, a middle click (or `Ctrl/Cmd+Enter` on a focused card) in a new tab.
* The search box in the header filters cards by title, first message, last message and card note (every word must match).
  The **Working**, **Needs input**, **Failed** and **Idle** chips show only threads with that native status; pick
  several to combine them. Column counters show `shown / total` while a filter is on, and `Esc` in the search box
  clears it. Dragging still works while filtered; hidden cards keep their place. A `#word` term matches cards
  with a label whose name starts with that word (spaces in label names are written as `-`, e.g. `#needs-review`),
  and combines with other words.
* **Labels**: the **⋯** button on a card (shown on hover) or a right-click on the card opens its label menu. Click a
  label to put it on the card or take it off, type a name and press `Enter` to create a label (it is added to the
  card), click the color dot to change the label's color, **✎** to rename it and **×** to delete it from all cards.
  Labels are defined per project (up to 30), shown as colored pills under the card title, stored locally and
  included in export/import. Nothing is sent to claude.ai.
* **Notes**: **Add note…** in the same card menu, a click on a card's note, or `N` on a focused card opens a
  one-line note field on the card (up to 200 characters), e.g. "check on staging" or "waiting for Bob". `Enter`
  saves, `Esc` cancels, and saving an empty note removes it. Notes are shown in italics under the card title, matched
  by the search box, stored locally per project and included in export/import. Nothing is sent to claude.ai.
* Threads waiting on you (native status **Needs input**) get an accent stripe and a highlighted status badge,
  and the **▦ Kanban** button shows how many there are, even while the board is closed.
* Drag cards between and within columns; columns and order are saved per project.
* **Select several cards**: Ctrl/Cmd+click a card (or press `Space` on a focused card) to add it to the selection or
  take it out; selected cards get an outline and a bar shows **N selected · Move to… · Clear**. Dragging a selected
  card moves all selected cards to the drop position as one block, keeping their order (they may come from different
  columns). **Move to…** puts them at the top of the chosen column. Keyboard moves (`Alt+arrows`, `[`/`]`) on a
  selected card move the whole selection and keep it selected, so you can press them again. `Esc` clears the
  selection (a second `Esc` closes the board). Cards hidden by a filter or a collapsed column leave the selection.
  Moving cards into or out of **Resolved** syncs each thread with Claude, like a single move.
* Keyboard: with the board open, the arrow keys move focus between cards (Up/Down within a column, Left/Right
  to the nearest card in the next non-empty column; the first press focuses the first card). `Enter` opens the
  focused card in the chat popup, `Shift+Enter` opens the full page, `Ctrl/Cmd+Enter` a new tab.
  `Alt+Left`/`Alt+Right` (or `[`/`]`) move the focused card to the previous/next column, and `Alt+Up`/`Alt+Down`
  move it within its column. This is the same as a drag, so moving into **Resolved** syncs with Claude.
  `N` edits the focused card's note and `/` focuses the search box. Shortcuts are ignored while you type in the search box or a column name field.
* Columns are customizable per project: **+ Add column** adds one (before **Resolved**), double-click a column
  title to rename it, and the **⋯** menu renames, recolors, moves a column left/right or deletes it. Deleting a
  column moves its cards to the bottom of **Open**. **Open** and **Resolved** can be renamed, recolored and moved
  but not deleted: new and reopened threads land in **Open**, and **Resolved** syncs with Claude.
* **Sort by last activity** / **Sort by title** in a column's **⋯** menu reorder that column's cards once (newest
  activity first, or A→Z) and save it as the column's manual order; dragging afterwards works as before. Cards
  without a known date go to the bottom. Nothing is sent to claude.ai.
* **Collapse column** in a column's **⋯** menu shows it as a narrow strip with the rotated title, its accent color
  and the card counter (red when over the WIP limit). Double-click the strip (or click **▸**) to expand it. Cards
  dropped on a collapsed column go to its top, and keyboard navigation skips it. The state is saved per project
  and included in export/import.
* **Set WIP limit…** in a column's **⋯** menu sets a work-in-progress limit (empty or 0 removes it). The counter
  then shows `cards / limit`, and when the column holds more cards than its limit the column turns red. Cards can
  still be dropped there. While a filter is on, the counter shows `shown · total / limit` and the limit is checked
  against the total, not the shown cards.
* **Board ▾ → Hide Resolved older than** (Off, 7 days, 30 days) hides **Resolved** cards with no activity for that
  long. The column footer shows `N older hidden · Show` to reveal them until you switch project, and the counter
  reads `shown / total` like a filter. Cards without a known date stay visible. Nothing is deleted or sent to
  claude.ai; the setting is saved per project.
* **Board ▾ → Mark stale after** (Off, 3 days, 7 days, 14 days) mutes cards outside **Resolved** with no activity
  for that long: they get a dashed border, muted text and a `🕒 Nd` badge ("No activity for N days"). A **Stale** chip
  next to the status chips (shown while the setting is on) shows only stale cards and combines with search and the
  other chips. Threads Claude is working on and cards without a known date are never stale. The setting is saved per
  project and included in export/import; nothing is sent to claude.ai.
* **Board ▾ → Export board** downloads the project's layout as a JSON file: columns (names, colors, WIP limits, collapsed state), the "Mark stale after" setting,
  which column each thread is in, the card order, the project's labels with their cards and card notes. Thread titles, messages and learned resolve requests are not
  included. **Board ▾ → Import board…** reads such a file and, after you confirm in the bar under the header,
  replaces this project's layout (and labels and notes, if the file has them) with it. Cards for threads that are not in this project are skipped, cards in
  columns the file doesn't define land in **Open**, and threads resolved in Claude stay in **Resolved**. Importing
  never sends resolve requests to Claude. A file from another project is accepted too: mostly its columns apply.
* Cards show a fragment of the thread's last message. It is fetched while the board is open, cached, and
  refetched only after new activity in the thread. Hover the text to see whether it is the first or the last message.
* Navigating to another project switches the board without a page reload.
* The DevTools console shows what the extension found: `[Claude Kanban] … thread(s) in project …` with a table
  of threads, which JSON responses contained threads, and which requests look like a "resolve".

### Resolve sync

The resolve endpoint is not hard-coded. The extension **learns** it: resolve any thread once in the regular
Claude UI, and the extension records that request as a template (with `{{threadId}}`/`{{projectId}}` placeholders).
From then on, dragging a card into **Resolved** replays it (and the inverse request when dragging a card out).
`Authorization`, cookies, tokens and similar headers are never stored; the request relies on your session cookies.
Until the template is learned, moving a card to **Resolved** is saved locally only.

Column rules: the native resolve status always wins. A thread resolved in Claude goes to **Resolved**; a thread
reopened in Claude goes back to **Open**. All other columns (including **In progress** and custom ones) are local only.
A new thread that is already working starts in **In progress** if that column still exists, otherwise in **Open**.

## Architecture

| File | Purpose |
| --- | --- |
| `src/shared/claude-endpoints.ts` | **All** assumptions about claude.ai: URLs, id formats, JSON field names, DOM selectors, resolve-detection rules. Fix breakages here. |
| `src/page/hook.ts` | Runs in the page's JS world: wraps `fetch`/`XHR`, forwards JSON containing threads and resolve-like requests, and replays requests. |
| `src/shared/extract.ts` | Heuristics that find thread-like objects in any JSON; learning the resolve template. |
| `src/shared/board-state.ts` | Card placement, card-order and multi-card move logic (unit tested). |
| `src/shared/columns.ts` | Custom columns: add, rename, recolor, reorder, delete, collapse, WIP limits (unit tested). |
| `src/shared/labels.ts` | Card labels: create, rename, recolor, delete, assign, `#label` search matching (unit tested). |
| `src/shared/notes.ts` | Private card notes: cleaning, length limit, set/clear (unit tested). |
| `src/shared/backup.ts` | Board export/import: file format, validation, applying a backup (unit tested). |
| `src/shared/keyboard.ts` | Keyboard shortcuts: key mapping, next focus target, keyboard moves (unit tested). |
| `src/content/*` | Content script: per-project routing, DOM fallback, storage, sync. |
| `src/board/*` | Board UI inside a Shadow DOM. `peek.ts` is the thread chat popup. |

```bash
npm run typecheck && npm test
```

## Privacy

See [PRIVACY.md](PRIVACY.md).

## Limitations

* Unofficial: it may break when claude.ai changes its markup or internal APIs (see `docs/RESEARCH.md`).
* Browser only; does not work in the desktop or mobile apps.
