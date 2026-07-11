const { contextBridge, ipcRenderer } = require('electron')

// Markdown is now handled directly in the renderer via
//   <script src="../node_modules/marked/marked.min.js">
// which is far more reliable than require()-ing through the preload.
// We keep a lightweight fallback here in case node_modules can't be loaded.

let _preloadParseMd = null
try {
  const { marked } = require('marked')
  marked.use({ gfm:true })
  _preloadParseMd = txt => marked.parse(String(txt||''))
} catch (e) {
  console.warn('[preload] marked not available via require:', e.message)
}

// highlight.js — loaded in preload for post-render syntax colouring
let _hljs = null
try { _hljs = require('highlight.js') } catch {}

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,

  // Called by renderer; renderer prefers window.marked directly
  // This is only a backup if the <script> tag fails to load marked
  parseMarkdownFallback: _preloadParseMd,

  highlight: (code, lang) => {
    if (!_hljs) return null
    try {
      const l = lang && _hljs.getLanguage(lang) ? lang : 'plaintext'
      return _hljs.highlight(code,{language:l,ignoreIllegals:true}).value
    } catch { return null }
  },

  minimize:    () => ipcRenderer.invoke('window:minimize'),
  maximize:    () => ipcRenderer.invoke('window:maximize'),
  close:       () => ipcRenderer.invoke('window:close'),
  setMaterial: opts => ipcRenderer.invoke('window:set-material', opts),
  setZoom:     f  => ipcRenderer.invoke('zoom:set', f),
  getZoom:     ()  => ipcRenderer.invoke('zoom:get'),
  openFile:    ()  => ipcRenderer.invoke('file:open'),
  saveFile:    d   => ipcRenderer.invoke('file:save', d),
  loadSettings:()  => ipcRenderer.invoke('settings:load'),
  saveSettings:s   => ipcRenderer.invoke('settings:save', s),

  on: (ch, cb) => {
    const ok = [
      'menu:new-tab','menu:open','menu:save','menu:save-as','menu:close-tab',
      'menu:toggle-preview','menu:zoom-in','menu:zoom-out','menu:zoom-reset',
    ]
    if (ok.includes(ch)) ipcRenderer.on(ch, () => cb())
  },
})
