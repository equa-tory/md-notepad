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

- **`main.js`** — main process: creates the `BrowserWindow`, builds the native menu, handles all file I/O and settings persistence via `ipcMain.handle`. Settings are written to `app.getPath('userData')/settings.json`. On Windows, forces ANGLE onto the D3D9 backend (`app.commandLine.appendSwitch('use-angle', 'd3d9')`) — some Windows GPU driver configs crash Chromium's GPU process on the default D3D11 backend during compositor init (`GPU process exited unexpectedly: exit_code=-1073740791`, repeating in a loop). **Do not "fix" this crash with `app.disableHardwareAcceleration()`** — it stops the crash but also kills real per-pixel-alpha compositing for `transparent:true` windows on Windows (a known Electron limitation: the window renders solid/white instead of transparent, and can get stuck never emitting `ready-to-show`, leaving the window permanently hidden with no error). The D3D9 switch avoids the crash while keeping the GPU process — and therefore real transparency — alive. `createWindow()` still shows the window on **either** `ready-to-show` **or** a `did-finish-load` fallback (whichever fires first, guarded so it only runs once), kept as a safety net against that hang.

- **`preload.js`** — bridge: exposes a single `window.api` object via `contextBridge`. Provides `parseMarkdownFallback` (marked via `require`) and `highlight` (highlight.js), but these are fallbacks — the renderer prefers `window.marked` loaded directly from `node_modules/marked/marked.min.js` via a `<script>` tag (more reliable than preload require resolution).

- **`renderer/`** — renderer process (no Node access):
  - `index.html` loads marked.min.js as a plain script tag, then `renderer.js`
  - `renderer.js` owns all UI state: tabs array, active tab tracking, editor/preview mode, settings panel, drag-and-drop, keyboard shortcuts, zoom, transparency mode
  - `style.css` renders the app background as a fixed-hue, variable-alpha overlay (`--app-alpha`); real blur comes from the OS material set in `main.js`, not from `backdrop-filter` (which cannot blur the desktop behind a `transparent:true` window — only in-page layers)

## Key design decisions

**Transparency modes (Solid / Fade / Blur)**: `transparent:true` + `backgroundColor:'#00000000'` is set once at window creation and never changes. The native compositing material (DWM `backgroundMaterial` on Windows, `vibrancy` on macOS) is applied *after* creation and changed at runtime via `setBackgroundMaterial()`/`setVibrancy()`, driven by `main.js`'s `applyMaterial(mode, vibrancy)` and exposed as the unified `window:set-material` IPC handler (`ipcMain.handle('window:set-material', ...)` in `main.js`, `setMaterial()` in `preload.js`). Solid/Fade set the material to `none`/`null` — the window is then a plain alpha-composited surface, so the transparency slider (`cfg.bgOpacity`, `--bg-opacity`) only ever changes alpha via `.app.mode-{solid,fade,blur}` CSS classes, never the background's hue. Blur applies the real OS material on top of that same alpha. This split exists because an earlier version set `backgroundMaterial:'acrylic'` at window-creation time unconditionally alongside `transparent:true`; when the user had Windows "Transparency effects" off, DWM's acrylic fallback painted solid near-white through the low-alpha overlay, which looked like "the slider turns the background white." Default mode is `fade` on Windows (`blur` needs the system transparency setting on to render real blur, otherwise it's just a solid fallback) and `blur` on macOS (native vibrancy is reliable there). macOS additionally uses `titleBarStyle:'hiddenInset'` for native traffic lights.

**Accent theming**: the accent picker (`setAccent()` in `renderer.js`) drives `--accent`/`--ac-r/g/b`/`--ac-dim`/`--ac-glow` and a derived `--ac-text` (accent lightened ~55% toward white, for accent-colored text like inline code) — these reach every accent-styled element (tabs, links, code, carets, markers, buttons, the box-shadow crown). It deliberately does **not** touch `--text`/`--text-muted`/`--text-faint` or the background hue (`--bg-r/g/b`, fixed neutral) — those used to be tinted toward the accent hue, which left non-Lavender accents looking only partially applied (icons/backgrounds shifted, body text stayed purple-gray).

**marked loading**: `renderer/index.html` loads `../node_modules/marked/marked.min.js` directly via a `<script>` tag (`window.marked`), which takes priority over `window.api.parseMarkdownFallback` (from preload `require`) — the preload version is only a backup if the script tag fails. Both call `marked.parse()` with GFM enabled. The page's CSP allows `unsafe-eval` specifically so marked's UMD wrapper can run; `connect-src 'none'` blocks all network access from renderer scripts.

**Tab state**: Each tab object holds `{ id, content, path, dirty, prevOn, scroll }`. `saveEditorState()` snapshots the active tab before switching; `loadTab()` restores it.

**IPC channels**: All menu actions flow as IPC events from main → renderer (`menu:new-tab`, `menu:open`, `menu:save`, etc.). Window controls (minimize/maximize/close) flow renderer → main via `window.api.*` invoke calls.

**Platform branching**: `window.api.platform` is used in the renderer to show/hide Windows controls and the macOS vibrancy selector. Main process uses `isMac`/`isWin` constants.
