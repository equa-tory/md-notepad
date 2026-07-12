const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron')
const path = require('path')
const fs   = require('fs')

const isMac = process.platform === 'darwin'
const isWin = process.platform === 'win32'

// Some Windows GPU driver configs crash Chromium's GPU process during
// compositor init on the default D3D11 ANGLE backend
// ("GPU process exited unexpectedly: exit_code=-1073740791", repeating in a
// loop). app.disableHardwareAcceleration() "fixes" this by never starting the
// GPU process at all, but that's the wrong fix here: on Windows it also kills
// real per-pixel-alpha compositing for transparent:true windows (a known
// Electron limitation — the window renders solid/white instead of
// transparent, and can even get stuck never emitting 'ready-to-show').
// Forcing ANGLE onto the D3D9 backend avoids the D3D11 compositor crash while
// keeping the GPU process — and therefore real window transparency — alive.
if (isWin) {
  app.commandLine.appendSwitch('use-angle', 'd3d9')
}

let mainWindow

const settingsPath = path.join(app.getPath('userData'), 'settings.json')
const loadSettings  = () => { try { return JSON.parse(fs.readFileSync(settingsPath,'utf-8')) } catch { return {} } }
const saveSettings_ = (s)=> { try { fs.writeFileSync(settingsPath, JSON.stringify(s,null,2)) } catch {} }

function createWindow() {
  const saved = loadSettings()

  mainWindow = new BrowserWindow({
    width:900, height:680, minWidth:480, minHeight:400,
    show:false, hasShadow:true,
    // Drives the Windows/Linux titlebar+taskbar icon; macOS uses the app
    // bundle's icon (set via package.json build.mac.icon) instead.
    icon: path.join(__dirname, 'build', 'icon.png'),

    // ── macOS: native traffic lights. Windows: frameless. ────────────────────
    // Native material (acrylic/vibrancy) is NOT set here — it's applied after
    // creation via applyMaterial(), driven by the user's transparency mode
    // (solid/fade/blur). Setting backgroundMaterial:'acrylic' at creation time
    // alongside transparent:true caused DWM to paint a white fallback whenever
    // the user had system "Transparency effects" off and lowered the opacity
    // slider — the slider only touches alpha now, never the native material.
    ...(isMac ? {
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x:16, y:15 },
    } : {
      frame: false,
    }),

    transparent:     true,
    backgroundColor: '#00000000',

    webPreferences: {
      preload:          path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration:  false,
    },
  })

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'))

  // Show on 'ready-to-show' (first paint — no flash) with a 'did-finish-load'
  // fallback. On Windows, disableHardwareAcceleration() + transparent:true +
  // frame:false can mean the compositor never emits the first-paint signal
  // 'ready-to-show' waits for, so the window would stay hidden forever if we
  // relied on it alone — did-finish-load fires reliably (CSS is already
  // loaded by then since style.css is a blocking <link> in <head>, so the
  // fallback path shows fully-styled content, not a flash of unstyled one).
  let shown = false
  const showWindow = () => {
    if (shown || mainWindow.isDestroyed()) return
    shown = true
    applyMaterial(saved.mode || (isMac ? 'blur' : 'fade'), saved.vibrancy, saved.winMaterial)
    mainWindow.show()
    if (saved.zoom) mainWindow.webContents.setZoomFactor(saved.zoom)
  }
  mainWindow.once('ready-to-show', showWindow)
  mainWindow.webContents.once('did-finish-load', () => setTimeout(showWindow, 50))

  mainWindow.webContents.on('will-navigate',  e => e.preventDefault())
  mainWindow.webContents.on('will-redirect',  e => e.preventDefault())
  mainWindow.webContents.setWindowOpenHandler(() => ({ action:'deny' }))

  buildMenu()
}

// Applies the native transparency material for the given mode.
// 'blur' = OS-level blur (acrylic/mica/tabbed on Windows, vibrancy on macOS);
// anything else clears it so the window is a plain alpha-composited surface
// (fade) or fully opaque (solid, handled by the renderer's CSS alpha).
// Windows has no arbitrary vibrancy API like macOS — only these fixed DWM
// backgroundMaterial values, hence the separate winMaterial param/selector
// (Mica in particular bleeds less white than Acrylic at low opacity).
function applyMaterial(mode, vibrancy, winMaterial) {
  if (!mainWindow) return
  if (isMac) {
    mainWindow.setVibrancy(mode === 'blur' ? (vibrancy || 'under-window') : null)
  } else {
    mainWindow.setBackgroundMaterial(mode === 'blur' ? (winMaterial || 'acrylic') : 'none')
  }
}

function buildMenu() {
  const send = ch => () => { if (mainWindow&&!mainWindow.isDestroyed()) mainWindow.webContents.send(ch) }
  const tmpl = [
    ...(isMac ? [{ label:app.name, submenu:[{role:'about'},{type:'separator'},{role:'quit'}] }] : []),
    { label:'File', submenu:[
      { label:'New Tab',   accelerator:'CmdOrCtrl+T',      click:send('menu:new-tab') },
      { label:'Open…',    accelerator:'CmdOrCtrl+O',       click:send('menu:open') },
      { type:'separator' },
      { label:'Save',     accelerator:'CmdOrCtrl+S',       click:send('menu:save') },
      { label:'Save As…', accelerator:'CmdOrCtrl+Shift+S', click:send('menu:save-as') },
      { type:'separator' },
      { label:'Close Tab',accelerator:'CmdOrCtrl+W',       click:send('menu:close-tab') },
      ...(!isMac ? [{type:'separator'},{role:'quit'}] : []),
    ]},
    { label:'Edit', submenu:[
      {role:'undo'},{role:'redo'},{type:'separator'},
      {role:'cut'},{role:'copy'},{role:'paste'},{type:'separator'},{role:'selectAll'},
    ]},
    { label:'View', submenu:[
      { label:'Toggle Preview', accelerator:'CmdOrCtrl+P',  click:send('menu:toggle-preview') },
      { type:'separator' },
      { label:'Zoom In',        accelerator:'CmdOrCtrl+=',  click:send('menu:zoom-in') },
      { label:'Zoom Out',       accelerator:'CmdOrCtrl+-',  click:send('menu:zoom-out') },
      { label:'Reset Zoom',     accelerator:'CmdOrCtrl+0',  click:send('menu:zoom-reset') },
      { type:'separator' },
      { role:'togglefullscreen' },
    ]},
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(tmpl))
}

ipcMain.handle('window:minimize',     ()  => mainWindow?.minimize())
ipcMain.handle('window:maximize',     ()  => mainWindow?.isMaximized() ? mainWindow.unmaximize() : mainWindow?.maximize())
ipcMain.handle('window:close',        ()  => mainWindow?.close())
ipcMain.handle('window:set-material', (_,{mode,vibrancy,winMaterial}={}) => applyMaterial(mode, vibrancy, winMaterial))
ipcMain.handle('zoom:set', (_,f) => mainWindow?.webContents.setZoomFactor(Math.max(.5,Math.min(3,f))))
ipcMain.handle('zoom:get', ()   => mainWindow?.webContents.getZoomFactor()??1)
ipcMain.handle('settings:load', ()    => loadSettings())
ipcMain.handle('settings:save', (_,s) => { saveSettings_(s); return true })

ipcMain.handle('file:open', async () => {
  const r = await dialog.showOpenDialog(mainWindow, {
    properties:['openFile'],
    filters:[
      {name:'Markdown',  extensions:['md','markdown']},
      {name:'Text',      extensions:['txt']},
      {name:'All Files', extensions:['*']},
    ],
  })
  if (r.canceled||!r.filePaths.length) return null
  try { return { filePath:r.filePaths[0], content:fs.readFileSync(r.filePaths[0],'utf-8') } }
  catch { return null }
})

ipcMain.handle('file:save', async (_,{filePath,content,saveAs}) => {
  let target = (!saveAs&&filePath) ? filePath : null
  if (!target) {
    const r = await dialog.showSaveDialog(mainWindow, {
      defaultPath: filePath||'untitled.md',
      filters:[{name:'Markdown',extensions:['md','markdown']},{name:'Text',extensions:['txt']}],
    })
    if (r.canceled||!r.filePath) return null
    target = r.filePath
  }
  try { fs.writeFileSync(target,content,'utf-8'); return target } catch { return null }
})

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow() })
})
app.on('window-all-closed', () => { if (!isMac) app.quit() })
