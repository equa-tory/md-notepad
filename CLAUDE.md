# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install          # install dependencies
npm start            # run the app (electron .)
npm run build:win    # Windows NSIS installer
npm run build:mac    # macOS universal DMG
npm run build:linux  # Linux AppImage
```

There are no tests or linting configured.

## Architecture

Three-layer Electron app with a strict IPC boundary:

- **`main.js`** — main process: creates the `BrowserWindow`, builds the native menu, handles all file I/O and settings persistence via `ipcMain.handle`. Settings are written to `app.getPath('userData')/settings.json`. Hardware acceleration is disabled on Windows to avoid GPU compositor crashes on transparent windows.

- **`preload.js`** — bridge: exposes a single `window.api` object via `contextBridge`. Provides `parseMarkdownFallback` (marked via `require`) and `highlight` (highlight.js), but these are fallbacks — the renderer prefers `window.marked` loaded directly from `node_modules/marked/marked.min.js` via a `<script>` tag (more reliable than preload require resolution).

- **`renderer/`** — renderer process (no Node access):
  - `index.html` loads marked.min.js as a plain script tag, then `renderer.js`
  - `renderer.js` owns all UI state: tabs array, active tab tracking, editor/preview mode, settings panel, drag-and-drop, keyboard shortcuts, zoom
  - `style.css` handles transparency via CSS `backdrop-filter: blur()` on Windows and relies on Electron's `vibrancy` for macOS

## Key design decisions

**Transparency**: Windows uses `frame:false` + `transparent:true` + CSS `backdrop-filter`. macOS uses native `vibrancy: 'under-window'` + `titleBarStyle: 'hiddenInset'`. The `backgroundMaterial` API is intentionally not used (incompatible with `transparent:true`).

**marked loading**: `window.marked` (from the `<script>` tag) takes priority over `window.api.parseMarkdownFallback` (from preload require). The preload version is only a backup. Both call `marked.parse()` with GFM enabled.

**Tab state**: Each tab object holds `{ id, content, path, dirty, prevOn, scroll }`. `saveEditorState()` snapshots the active tab before switching; `loadTab()` restores it.

**IPC channels**: All menu actions flow as IPC events from main → renderer (`menu:new-tab`, `menu:open`, `menu:save`, etc.). Window controls (minimize/maximize/close) flow renderer → main via `window.api.*` invoke calls.

**Platform branching**: `window.api.platform` is used in the renderer to show/hide Windows controls and the macOS vibrancy selector. Main process uses `isMac`/`isWin` constants.
