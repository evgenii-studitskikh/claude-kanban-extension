export const CSS = /* css */ `
:host { all: initial; }
* { box-sizing: border-box; }
.root {
  --bg: #f7f5f0; --panel: #efebe3; --card: #ffffff; --text: #1f1e1c; --muted: #6b6760;
  --border: #ddd8cc; --accent: #c96442; --accent-text: #fff; --drop: rgba(201,100,66,.14);
  --attention-bg: #fff6f1; --danger: #c0392b;
  font: 14px/1.4 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  color: var(--text);
}
@media (prefers-color-scheme: dark) {
  .root {
    --bg: #1f1e1c; --panel: #2a2926; --card: #34332f; --text: #ecebe6; --muted: #a39e94;
    --border: #45433e; --drop: rgba(217,119,87,.22); --attention-bg: #3b302a; --danger: #e5604f;
  }
}
.launcher {
  position: fixed; right: 20px; bottom: 20px; z-index: 2147483646;
  display: flex; align-items: center; gap: 6px;
  background: var(--accent); color: var(--accent-text); border: 0; border-radius: 999px;
  padding: 9px 14px; font: 600 13px/1 inherit; cursor: pointer;
  box-shadow: 0 4px 14px rgba(0,0,0,.25);
}
.launcher[hidden] { display: none; }
.launcher-badge {
  min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px;
  background: var(--accent-text); color: var(--accent); font: 700 11px/18px inherit; text-align: center;
}
.launcher-badge[hidden] { display: none; }
.overlay {
  position: fixed; inset: 0; z-index: 2147483647; background: var(--bg);
  display: flex; flex-direction: column;
}
.overlay[hidden] { display: none; }
header {
  position: relative; display: flex; align-items: center; gap: 12px; padding: 12px 20px;
  border-bottom: 1px solid var(--border);
}
header h1 { font-size: 16px; margin: 0; font-weight: 600; }
header .status { color: var(--muted); font-size: 12px; flex: 1; min-width: 0;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.search {
  width: 220px; min-width: 120px; background: var(--card); color: var(--text);
  border: 1px solid var(--border); border-radius: 8px; padding: 6px 10px; font: inherit; font-size: 13px;
}
.search:focus { outline: none; border-color: var(--accent); }
.chips { display: flex; gap: 6px; flex-wrap: wrap; }
.chip {
  background: transparent; border: 1px solid var(--border); color: var(--muted);
  border-radius: 999px; padding: 3px 10px; font: inherit; font-size: 12px; cursor: pointer;
}
.chip:hover { border-color: var(--accent); }
.chip[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--accent-text); }
button.ghost {
  background: transparent; border: 1px solid var(--border); color: var(--text);
  border-radius: 8px; padding: 6px 10px; font: inherit; font-size: 13px; cursor: pointer;
}
button.ghost:hover { background: var(--panel); }
.columns {
  flex: 1; display: grid; grid-template-columns: repeat(3, minmax(240px, 1fr)) 150px;
  align-items: stretch; gap: 14px; padding: 16px 20px; overflow: auto;
}
.column {
  background: var(--panel); border-radius: 12px; display: flex; flex-direction: column;
  min-height: 0; border: 2px solid transparent;
}
.column.drop-target { border-color: var(--accent); background: var(--drop); }
.column.colored { box-shadow: inset 0 4px 0 var(--col-color); }
.column h2 {
  position: relative;
  font-size: 13px; margin: 0; padding: 12px 8px 8px 14px; font-weight: 600;
  display: flex; align-items: center; gap: 6px; color: var(--muted);
  text-transform: uppercase; letter-spacing: .03em;
}
.column.colored h2 { color: var(--col-color); }
.column.over-limit:not(.drop-target) { border-color: var(--danger); }
.column.over-limit h2, .column.over-limit.colored h2 { color: var(--danger); }
.column.over-limit .count {
  background: var(--danger); color: #fff; border-radius: 999px; padding: 0 7px; font-weight: 700;
}
.column.collapsed { cursor: pointer; overflow: hidden; }
.column.collapsed h2 {
  flex-direction: column; align-items: center; gap: 8px; padding: 8px 0; flex: 1; min-height: 0;
}
.column.collapsed .col-title {
  flex: 0 1 auto; writing-mode: vertical-rl; cursor: pointer; max-height: 100%;
}
.column.collapsed .count { writing-mode: horizontal-tb; font-size: 12px; }
.column.collapsed .list { display: none; }
.col-expand-btn {
  background: transparent; border: 0; color: inherit; border-radius: 6px;
  width: 24px; height: 22px; padding: 0; font: 700 13px/1 inherit; cursor: pointer;
}
.col-expand-btn:hover { background: var(--card); }
.col-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: text; }
.col-menu-btn {
  background: transparent; border: 0; color: var(--muted); border-radius: 6px;
  width: 24px; height: 22px; padding: 0; font: 700 14px/1 inherit; cursor: pointer; opacity: .6;
}
.column:hover .col-menu-btn, .col-menu-btn[aria-expanded="true"] { opacity: 1; }
.col-menu-btn:hover, .col-menu-btn[aria-expanded="true"] { background: var(--card); }
.col-menu {
  position: absolute; top: 36px; right: 8px; z-index: 5; min-width: 180px;
  background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 6px;
  display: flex; flex-direction: column; gap: 2px; box-shadow: 0 8px 24px rgba(0,0,0,.18);
  text-transform: none; letter-spacing: 0; font-weight: 400;
}
.col-menu > button {
  background: transparent; border: 0; color: var(--text); text-align: left;
  border-radius: 6px; padding: 6px 8px; font: inherit; font-size: 13px; cursor: pointer;
}
.col-menu > button:hover:not(:disabled) { background: var(--panel); }
.col-menu > button:disabled { color: var(--muted); cursor: default; opacity: .6; }
.menu-label { color: var(--muted); font-size: 11.5px; padding: 6px 8px 2px; }
.menu-sep { height: 1px; background: var(--border); margin: 4px 2px; }
.old-footer { color: var(--muted); font-size: 12px; padding: 6px 14px 10px; border-top: 1px solid var(--border); }
button.link {
  background: none; border: 0; padding: 0; font: inherit; color: var(--accent); cursor: pointer; text-decoration: underline;
}
.board-menu { top: calc(100% - 6px); right: auto; }
button.primary {
  background: var(--accent); color: var(--accent-text); border: 0; border-radius: 8px;
  padding: 6px 12px; font: inherit; font-size: 13px; cursor: pointer;
}
.confirm-bar {
  display: flex; align-items: center; gap: 10px; padding: 8px 20px;
  background: var(--panel); border-bottom: 1px solid var(--border); font-size: 13px;
}
.confirm-bar[hidden] { display: none; }
.selection-bar {
  display: flex; align-items: center; gap: 10px; padding: 6px 20px;
  background: var(--panel); border-bottom: 1px solid var(--border); font-size: 13px;
}
.selection-bar[hidden] { display: none; }
.selection-count { font-weight: 600; }
.selection-move { font: inherit; font-size: 13px; padding: 3px 6px; border-radius: 6px; border: 1px solid var(--border); background: var(--card); color: inherit; }
.confirm-text { flex: 1; min-width: 0; }
.swatches { display: flex; flex-wrap: wrap; gap: 6px; padding: 6px 8px; }
.swatch {
  width: 18px; height: 18px; border-radius: 50%; border: 2px solid transparent; padding: 0; cursor: pointer;
  outline: 1px solid var(--border);
}
.swatch.selected { border-color: var(--card); outline: 2px solid var(--text); }
.swatch-none { background: linear-gradient(135deg, transparent 45%, var(--muted) 45%, var(--muted) 55%, transparent 55%), var(--card); }
.col-input {
  flex: 1; min-width: 0; background: var(--card); color: var(--text);
  border: 1px solid var(--accent); border-radius: 6px; padding: 3px 6px;
  font: inherit; font-size: 13px; text-transform: none; letter-spacing: 0;
}
.col-input:focus { outline: none; }
.add-column {
  align-self: start; background: transparent; border: 1px dashed var(--border); color: var(--muted);
  border-radius: 12px; padding: 12px; font: inherit; font-size: 13px; cursor: pointer; text-align: left;
}
.add-column:hover { border-color: var(--accent); color: var(--text); }
.columns > .col-input { align-self: start; padding: 10px 12px; }
.list { flex: 1; overflow-y: auto; padding: 4px 10px 12px; display: flex; flex-direction: column; gap: 8px; min-height: 60px; }
.card {
  background: var(--card); border: 1px solid var(--border); border-radius: 10px;
  padding: 10px 12px; cursor: grab; user-select: none;
}
.card:hover { border-color: var(--accent); }
.card:focus { outline: none; }
.card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-color: var(--accent); }
.card.needs-input { border-left: 4px solid var(--accent); padding-left: 9px; background: var(--attention-bg); }
.card.stale { border-style: dashed; }
.card.stale .title, .card.stale .snippet { color: var(--muted); }
.badge-stale { white-space: nowrap; }
.card.dragging { opacity: .4; }
.card.selected { outline: 2px solid var(--accent); outline-offset: 1px; }
.card.pending { opacity: .6; }
.card { position: relative; }
.card-menu-btn {
  position: absolute; top: 6px; right: 6px; background: transparent; border: 0; color: var(--muted);
  border-radius: 6px; width: 24px; height: 22px; padding: 0; font: 700 14px/1 inherit; cursor: pointer; opacity: 0;
}
.card:hover .card-menu-btn, .card:focus-within .card-menu-btn, .card-menu-btn[aria-expanded="true"] { opacity: 1; }
.card-menu-btn:hover, .card-menu-btn[aria-expanded="true"] { background: var(--panel); }
.card-menu { position: static; min-width: 0; margin-top: -4px; }
.label-rows { display: flex; flex-direction: column; gap: 2px; }
.label-row { display: flex; align-items: center; gap: 4px; }
.label-row > .label-dot { flex: none; width: 14px; height: 14px; margin: 0 4px; }
.label-row > .col-input { padding: 4px 6px; }
.label-toggle, .label-icon {
  background: transparent; border: 0; color: var(--text); text-align: left; border-radius: 6px;
  padding: 5px 6px; font: inherit; font-size: 13px; cursor: pointer;
}
.label-toggle { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.label-icon { color: var(--muted); flex: none; }
.label-toggle:hover, .label-icon:hover { background: var(--panel); color: var(--text); }
.label-new { margin: 4px 2px 2px; padding: 5px 8px; }
.labels { display: flex; flex-wrap: wrap; gap: 4px; margin: 0 0 6px; }
.label-pill {
  border-radius: 999px; padding: 0 7px; font-size: 11.5px; line-height: 18px; font-weight: 600;
  color: #fff; background: var(--label-color); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.card .title { padding-right: 20px; font-weight: 600; margin-bottom: 4px; word-break: break-word; }
.card .note {
  color: var(--muted); font-size: 12.5px; font-style: italic; margin: 0 0 6px; cursor: text; word-break: break-word;
}
.card .note::before { content: '✎ '; font-style: normal; }
.card .note:hover { color: var(--text); }
.card .note-input { display: block; width: 100%; box-sizing: border-box; margin: 0 0 6px; padding: 4px 6px; font-size: 12.5px; }
.note-item { flex: none; width: 100%; }
.card .meta { color: var(--muted); font-size: 12px; display: flex; gap: 8px; flex-wrap: wrap; }
.card .snippet { color: var(--muted); font-size: 12.5px; margin-top: 6px;
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.badge { border: 1px solid var(--border); border-radius: 999px; padding: 0 6px; }
.badge-attention { border-color: var(--accent); background: var(--accent); color: var(--accent-text); font-weight: 600; }
.placeholder { height: 4px; border-radius: 2px; background: var(--accent); }
.empty { color: var(--muted); font-size: 12.5px; text-align: center; padding: 18px 6px; }
.peek {
  position: absolute; inset: 0; z-index: 10; background: rgba(0,0,0,.45);
  display: flex; align-items: center; justify-content: center; padding: 3vh 3vw;
}
.peek[hidden] { display: none; }
.peek-panel {
  width: min(1000px, 100%); height: 100%; background: var(--bg); border: 1px solid var(--border);
  border-radius: 14px; overflow: hidden; display: flex; flex-direction: column;
  box-shadow: 0 12px 40px rgba(0,0,0,.35);
}
.peek-panel header { padding: 10px 14px; }
.peek-title { flex: 1; min-width: 0; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.peek-body { position: relative; flex: 1; min-height: 0; }
.peek-body iframe { width: 100%; height: 100%; border: 0; display: block; background: var(--bg); }
.peek-body iframe.loading { visibility: hidden; }
.peek-loading { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: var(--muted); }
.peek-loading[hidden] { display: none; }
.toast {
  position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%);
  background: var(--text); color: var(--bg); padding: 8px 14px; border-radius: 8px; font-size: 13px;
  max-width: 80vw;
}
.toast[hidden] { display: none; }
`;
