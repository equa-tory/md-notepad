const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron')
const path = require('path')
const fs   = require('fs')

const isMac = process.platform === 'darwin'
const isWin = process.platform === 'win32'

// ─────────────────────────────────────────────────────────────────────────────
// WINDOWS GPU FIX — must happen before ANYTHING else, before app.whenReady()
//
// The crash "vector[] index out of bounds / GPU process exited -1073740791"
// is a Chromium GPU process crash during compositor init on some Windows
// driver configs. disableHardwareAcceleration() stops the GPU process from
// ever starting. Software compositing still supports transparent windows and
// backdrop-filter blur — perfectly fine for a text editor.
// ─────────────────────────────────────────────────────────────────────────────
if (isWin) {
  app.disableHardwareAcceleration()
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

    // ── macOS: native traffic lights + vibrancy ──────────────────────────────
    // ── Windows: frameless + DWM acrylic (backgroundMaterial is DWM-level,
    //    independent of Chromium's GPU pipeline, so it works even with
    //    hardware acceleration disabled). Falls back to solid material when
    //    the user has transparency effects off in system settings. ────────────
    ...(isMac ? {
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x:16, y:15 },
    } : {
      frame: false,
      backgroundMaterial: 'acrylic',
    }),

    transparent:     true,
    backgroundColor: '#00000000',

    ...(isMac ? {
      vibrancy:           saved.vibrancy || 'under-window',
      visualEffectState:  'active',
    } : {}),

    webPreferences: {
      preload:          path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration:  false,
    },
  })

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'))
  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
    if (saved.zoom) mainWindow.webContents.setZoomFactor(saved.zoom)
  })

  mainWindow.webContents.on('will-navigate',  e => e.preventDefault())
  mainWindow.webContents.on('will-redirect',  e => e.preventDefault())
  mainWindow.webContents.setWindowOpenHandler(() => ({ action:'deny' }))

  buildMenu()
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
ipcMain.handle('window:set-vibrancy', (_,t)=> { if(isMac&&mainWindow) mainWindow.setVibrancy(t==='none'?null:t) })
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
