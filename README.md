# MD Notepad

Minimal transparent Markdown editor built with Electron.  
**Primary target: Windows** (native CSS blur) · **macOS supported** (native vibrancy).

---

## Quick start

```bash
npm install
npm start
```

---

## What was fixed

- **Close/Minimize/Maximize** — Windows-style controls (top right, Windows only)
- **Preview** — fixed marked renderer setup; syntax highlighting via highlight.js
- **Drag & drop** — prevented Electron from navigating to dropped file (the "design-less window" bug); drop overlay shows when dragging files in; text drags are ignored
- **Multiple windows** — `setWindowOpenHandler` + `will-navigate` prevention stops any new window creation
- **macOS** — native `vibrancy: 'under-window'` + `titleBarStyle: 'hiddenInset'` (real traffic lights); no fake mac buttons on Windows
- **Transparency** — Windows: CSS `backdrop-filter: blur()` on transparent window; macOS: OS-level vibrancy
- **Settings** — accent color, background opacity, blur amount (Windows), font size; saved to `userData/settings.json`

---

## Keyboard shortcuts

| Action          | Windows       | macOS        |
|-----------------|---------------|--------------|
| New             | Ctrl+N        | ⌘N           |
| Open            | Ctrl+O        | ⌘O           |
| Save            | Ctrl+S        | ⌘S           |
| Save As         | Ctrl+Shift+S  | ⇧⌘S          |
| Toggle Preview  | Ctrl+P        | ⌘P           |
| Bold            | Ctrl+B        | ⌘B           |
| Italic          | Ctrl+I        | ⌘I           |
| Code            | Ctrl+`        | ⌘`           |
| Exit Preview    | Esc           | Esc          |
| Settings        | click ⚙       | click ⚙      |

---

## Build

```bash
npm run build:win   # Windows NSIS installer
npm run build:mac   # macOS universal DMG
npm run build:linux # Linux AppImage
```

Add `assets/icon.ico` (Win), `assets/icon.icns` (Mac), `assets/icon.png` 512×512 (Linux) for custom icons.

---

## Tech

- Electron 27 · marked 4 · highlight.js 11
- Inter + JetBrains Mono (Google Fonts, loaded at runtime)
