'use strict'

// ── Safety ────────────────────────────────────────────
if (!window.api) {
  document.body.innerHTML =
    '<div style="padding:40px;color:#f88;font-family:monospace">' +
    '<b>window.api missing</b><br>Run <code>npm install</code> then restart.</div>'
  throw new Error('window.api missing')
}

// ── Markdown parser ───────────────────────────────────
// Prefer window.marked (loaded via <script src="../node_modules/marked/marked.min.js">)
// Fall back to the preload-exposed version if the <script> tag failed.
function parseMd(text) {
  const src = String(text || '')
  if (typeof window.marked !== 'undefined') {
    // Configure once, lazily
    if (!parseMd._configured) {
      window.marked.setOptions({ gfm: true, breaks: false })
      parseMd._configured = true
    }
    return window.marked.parse(src)
  }
  if (typeof window.api.parseMarkdownFallback === 'function') {
    return window.api.parseMarkdownFallback(src)
  }
  // Last-resort: wrap raw text
  return '<pre style="white-space:pre-wrap">' +
         src.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') +
         '</pre>'
}

// ── Accent helpers ────────────────────────────────────
function hexRgb(hex) {
  const n = parseInt(hex.replace('#',''), 16)
  return { r:(n>>16)&255, g:(n>>8)&255, b:n&255 }
}
function setAccent(hex) {
  const { r,g,b } = hexRgb(hex)
  const root = document.documentElement
  root.style.setProperty('--accent',   hex)
  root.style.setProperty('--ac-r',     r)
  root.style.setProperty('--ac-g',     g)
  root.style.setProperty('--ac-b',     b)
  root.style.setProperty('--ac-dim',   `rgba(${r},${g},${b},.28)`)
  root.style.setProperty('--ac-glow',  `rgba(${r},${g},${b},.10)`)
  // Accent lightened toward white, for text-on-dark that should still read as
  // "accent" (inline code). The background itself is NOT tinted by accent
  // (see applyCfg) so the transparency slider only ever changes alpha.
  const lighten = c => Math.round(c + (255 - c) * 0.55)
  root.style.setProperty('--ac-text', `rgb(${lighten(r)},${lighten(g)},${lighten(b)})`)
}

// ── Config ────────────────────────────────────────────
const ACCENTS = [
  { name:'Lavender', hex:'#8B7CF8' },
  { name:'Sky',      hex:'#38BDF8' },
  { name:'Mint',     hex:'#34D399' },
  { name:'Rose',     hex:'#FB7185' },
  { name:'Gold',     hex:'#FBBF24' },
  { name:'Fuchsia',  hex:'#E879F9' },
]

// Default transparency mode: Fade on Windows (always works), Blur on macOS
// (native vibrancy is reliable there). Set properly once window.api exists,
// in init(); this placeholder is overwritten before first applyCfg() call.
let cfg = { accent:'#8B7CF8', mode:'fade', bgOpacity:87, fontSize:13.5, zoom:1.0, vibrancy:'under-window' }

function applyCfg(patch) {
  Object.assign(cfg, patch)
  setAccent(cfg.accent)
  const root = document.documentElement
  const app  = document.getElementById('app')
  root.style.setProperty('--bg-opacity', cfg.bgOpacity / 100)
  root.style.setProperty('--editor-fs',  cfg.fontSize + 'px')
  app.classList.remove('mode-solid','mode-fade','mode-blur')
  app.classList.add('mode-' + cfg.mode)
  // Only touch the native material when mode/vibrancy actually changed (or on
  // initial load) — the opacity slider fires this on every tick and re-issuing
  // setBackgroundMaterial/setVibrancy repeatedly is needless IPC + can flicker.
  if ('mode' in patch || 'vibrancy' in patch) {
    window.api.setMaterial({ mode:cfg.mode, vibrancy:cfg.vibrancy })
  }
}

// ── Tabs ──────────────────────────────────────────────
let tabs = [], activeId = 0, tabCounter = 0

function mkTab(content='', path=null) {
  return { id:++tabCounter, content, path, dirty:false, prevOn:false, scroll:0 }
}
function activeTab() { return tabs.find(t => t.id === activeId) }

function saveEditorState() {
  const t = activeTab(); if (!t) return
  t.content = editor.value
  t.scroll  = editor.scrollTop
  t.prevOn  = isPreviewOn
  t.path    = currentPath
  t.dirty   = isDirty
}

function loadTab(tab) {
  editor.value     = tab.content
  editor.scrollTop = tab.scroll
  currentPath      = tab.path
  isDirty          = tab.dirty
  isPreviewOn      = tab.prevOn
  if (isPreviewOn) setMode('preview', true)
  else             setMode('edit',    true)
  updateWc()
}

function renderTabs() {
  const bar = document.getElementById('tabs-bar')
  bar.innerHTML = ''

  tabs.forEach(t => {
    const el = document.createElement('div')
    el.className = 'tab' + (t.id === activeId ? ' active' : '')

    const name = t.path ? t.path.replace(/\\/g,'/').split('/').pop() : 'untitled.md'
    const title = document.createElement('span')
    title.className = 'tab-title' + (t.dirty ? ' dirty' : '')
    title.textContent = name

    const x = document.createElement('button')
    x.className = 'tab-x'; x.title = 'Close (Ctrl+W)'; x.innerHTML = '&times;'
    x.addEventListener('click', e => { e.stopPropagation(); closeTab(t.id) })

    el.appendChild(title); el.appendChild(x)
    el.addEventListener('click', () => switchTab(t.id))
    bar.appendChild(el)
  })

  const add = document.createElement('button')
  add.className = 'tab-add'; add.title = 'New tab (Ctrl+T)'; add.textContent = '+'
  add.addEventListener('click', () => newTab())
  bar.appendChild(add)
}

function switchTab(id) {
  if (id === activeId) return
  saveEditorState()
  activeId = id
  loadTab(activeTab())
  renderTabs()
}

function newTab(content='', path=null) {
  saveEditorState()
  const t = mkTab(content, path)
  tabs.push(t)
  activeId = t.id
  loadTab(t)
  renderTabs()
  editor.focus()
}

function closeTab(id) {
  const idx = tabs.findIndex(t => t.id === id)
  if (idx < 0) return
  if (tabs.length === 1) { newTab(); tabs.splice(tabs.findIndex(t=>t.id===id),1); renderTabs(); return }
  const wasActive = id === activeId
  tabs.splice(idx, 1)
  if (wasActive) switchTab(tabs[Math.min(idx, tabs.length-1)].id)
  else renderTabs()
}

// ── DOM refs ──────────────────────────────────────────
const editor     = document.getElementById('editor')
const preview    = document.getElementById('preview')
const editorWrap = document.getElementById('editor-wrap')
const prevWrap   = document.getElementById('preview-wrap')
const wcEl       = document.getElementById('word-count')
const modeBtn    = document.getElementById('mode-btn')
const spPanel    = document.getElementById('settings-panel')
const dropOv     = document.getElementById('drop-overlay')

let currentPath = null, isDirty = false, isPreviewOn = false
let spOpen = false, wcTimer = null, currentZoom = 1.0

// ── Render helpers ────────────────────────────────────
function applyHljs() {
  if (!window.api.highlight) return
  preview.querySelectorAll('pre code').forEach(el => {
    const cls  = [...el.classList].find(c => c.startsWith('language-'))
    const lang = cls ? cls.replace('language-','') : ''
    const out  = window.api.highlight(el.textContent, lang)
    if (out !== null) { el.innerHTML = out; el.classList.add('hljs') }
  })
}

function renderPreview() {
  try {
    preview.innerHTML = parseMd(editor.value)
    applyHljs()
  } catch(e) {
    preview.innerHTML = `<pre style="color:var(--text-muted);font-size:12px;white-space:pre-wrap">Render error: ${e.message}</pre>`
  }
}

function setMode(mode, silent=false) {
  isPreviewOn = mode === 'preview'
  if (isPreviewOn) {
    renderPreview()
    editorWrap.classList.add('hidden')
    prevWrap.classList.remove('hidden')
    modeBtn.innerHTML = 'Edit <kbd>Ctrl+P</kbd>'
    modeBtn.setAttribute('data-mode','preview')
  } else {
    editorWrap.classList.remove('hidden')
    prevWrap.classList.add('hidden')
    modeBtn.innerHTML = 'Preview <kbd>Ctrl+P</kbd>'
    modeBtn.setAttribute('data-mode','edit')
    if (!silent) editor.focus()
  }
  const t = activeTab(); if (t) t.prevOn = isPreviewOn
}

// ── Word count ────────────────────────────────────────
function updateWc() {
  const raw   = editor.value.trim()
  const words = raw ? raw.split(/\s+/).filter(Boolean).length : 0
  wcEl.textContent = words === 0
    ? '0 words'
    : `${words.toLocaleString()} word${words!==1?'s':''} · ${editor.value.length.toLocaleString()} ch`
}

// ── Zoom ─────────────────────────────────────────────
function setZoom(z) {
  currentZoom = Math.max(.5, Math.min(3, Math.round(z*20)/20))
  window.api.setZoom(currentZoom)
  cfg.zoom = currentZoom
  window.api.saveSettings(cfg)
  const el = document.getElementById('s-zoom'), v = document.getElementById('v-zoom')
  if (el) el.value = Math.round(currentZoom*100)
  if (v)  v.textContent = Math.round(currentZoom*100) + '%'
}

// ── Settings UI ───────────────────────────────────────
function buildSettings() {
  // ─ Swatches
  const box = document.getElementById('sp-swatches')
  box.innerHTML = ''
  ACCENTS.forEach(({name, hex}) => {
    const btn = document.createElement('button')
    btn.className = 'sp-sw' + (cfg.accent===hex?' active':'')
    btn.style.background = hex; btn.title = name
    btn.addEventListener('click', () => {
      applyCfg({ accent:hex }); window.api.saveSettings(cfg)
      box.querySelectorAll('.sp-sw').forEach(s=>s.classList.remove('active'))
      btn.classList.add('active')
      custom.value = hex
    })
    box.appendChild(btn)
  })
  const custom = document.createElement('input')
  custom.type='color'; custom.className='sp-sw-custom'; custom.value=cfg.accent; custom.title='Custom colour'
  custom.addEventListener('input',  () => { applyCfg({accent:custom.value}); box.querySelectorAll('.sp-sw').forEach(s=>s.classList.remove('active')) })
  custom.addEventListener('change', () => window.api.saveSettings(cfg))
  box.appendChild(custom)

  // ─ Transparency mode (Solid / Fade / Blur)
  const modeBox = document.getElementById('sp-modes')
  const opEl    = document.getElementById('s-opacity')
  const vRow    = document.getElementById('row-vibrancy')

  function refreshModeUI() {
    modeBox.querySelectorAll('.sp-mode').forEach(b => b.classList.toggle('active', b.dataset.mode===cfg.mode))
    opEl.disabled = cfg.mode === 'solid'
    vRow.style.display = (window.api.platform==='darwin' && cfg.mode==='blur') ? '' : 'none'
  }
  modeBox.querySelectorAll('.sp-mode').forEach(btn => {
    btn.addEventListener('click', () => {
      applyCfg({ mode:btn.dataset.mode })
      refreshModeUI()
      window.api.saveSettings(cfg)
    })
  })
  refreshModeUI()

  // ─ Opacity (renamed "Transparency" — only ever changes alpha, never colour)
  const opV=document.getElementById('v-opacity')
  opEl.value=cfg.bgOpacity; opV.textContent=cfg.bgOpacity+'%'
  opEl.oninput=() => { applyCfg({bgOpacity:+opEl.value}); opV.textContent=cfg.bgOpacity+'%'; window.api.saveSettings(cfg) }

  // ─ Vibrancy style (macOS, Blur mode only)
  if (window.api.platform==='darwin') {
    const vSel=document.getElementById('s-vibrancy')
    vSel.value=cfg.vibrancy||'under-window'
    vSel.onchange=() => { applyCfg({ vibrancy:vSel.value }); window.api.saveSettings(cfg) }
  }

  // ─ Font size
  const fsEl=document.getElementById('s-fs'), fsV=document.getElementById('v-fs')
  fsEl.value=cfg.fontSize; fsV.textContent=cfg.fontSize+'px'
  fsEl.oninput=() => { applyCfg({fontSize:+fsEl.value}); fsV.textContent=cfg.fontSize+'px'; window.api.saveSettings(cfg) }

  // ─ Zoom
  const zEl=document.getElementById('s-zoom')
  zEl.value=Math.round(currentZoom*100)
  zEl.oninput=() => setZoom(+zEl.value/100)
}

function toggleSettings() {
  spOpen = !spOpen
  spPanel.classList.toggle('hidden', !spOpen)
}

// ── Editor events ─────────────────────────────────────
function onEditorInput() {
  isDirty = true
  const t = activeTab(); if (t) { t.dirty=true; t.content=editor.value }
  renderTabs()
  clearTimeout(wcTimer); wcTimer = setTimeout(updateWc, 200)
  if (isPreviewOn) renderPreview()
}

function onEditorKeydown(e) {
  const mod = e.metaKey || e.ctrlKey
  if (e.key==='Tab') {
    e.preventDefault()
    const s=editor.selectionStart, end=editor.selectionEnd
    if (s!==end) {
      const lines = editor.value.substring(s,end).split('\n')
      const out   = lines.map(l=>e.shiftKey?l.replace(/^ {1,2}/,''):'  '+l).join('\n')
      editor.value = editor.value.substring(0,s)+out+editor.value.substring(end)
      editor.selectionStart=s; editor.selectionEnd=s+out.length
    } else {
      editor.value=editor.value.substring(0,s)+'  '+editor.value.substring(end)
      editor.selectionStart=editor.selectionEnd=s+2
    }
    onEditorInput(); return
  }
  if (mod&&e.key==='b') { e.preventDefault(); wrapSel('**','**') }
  if (mod&&e.key==='i') { e.preventDefault(); wrapSel('*','*') }
  if (mod&&e.key==='`') { e.preventDefault(); wrapSel('`','`') }
}

function wrapSel(a,b) {
  const s=editor.selectionStart, e2=editor.selectionEnd
  const sel=editor.value.substring(s,e2)
  editor.value=editor.value.substring(0,s)+a+sel+b+editor.value.substring(e2)
  editor.selectionStart=s+a.length; editor.selectionEnd=s+a.length+sel.length
  onEditorInput()
}

// ── Global keyboard ───────────────────────────────────
document.addEventListener('keydown', e => {
  const mod = e.metaKey||e.ctrlKey
  if (mod&&e.key==='t')             { e.preventDefault(); newTab() }
  if (mod&&e.key==='w')             { e.preventDefault(); closeTab(activeId) }
  if (mod&&e.key==='o')             { e.preventDefault(); openFile() }
  if (mod&&e.key==='s')             { e.preventDefault(); saveFile(e.shiftKey) }
  if (mod&&e.key==='p')             { e.preventDefault(); setMode(isPreviewOn?'edit':'preview') }
  if (mod&&e.key===',')             { e.preventDefault(); toggleSettings() }
  if (mod&&(e.key==='='||e.key==='+')){ e.preventDefault(); setZoom(currentZoom+.1) }
  if (mod&&(e.key==='-'||e.key==='_')){ e.preventDefault(); setZoom(currentZoom-.1) }
  if (mod&&e.key==='0')             { e.preventDefault(); setZoom(1.0) }
  if (e.key==='Escape') {
    if (spOpen)      { toggleSettings(); return }
    if (isPreviewOn) setMode('edit')
  }
})

// Ctrl+scroll zoom
window.addEventListener('wheel', e => {
  if (!e.ctrlKey) return
  e.preventDefault()
  setZoom(currentZoom + (e.deltaY<0?.05:-.05))
}, { passive:false })

// ── Drag & drop ───────────────────────────────────────
window.addEventListener('dragover', e => e.preventDefault())
window.addEventListener('drop',     e => { e.preventDefault(); e.stopPropagation() })
window.addEventListener('dragenter', e => {
  if (e.dataTransfer?.types?.includes('Files')) dropOv.classList.remove('hidden')
})
window.addEventListener('dragleave', e => {
  if (!e.relatedTarget) dropOv.classList.add('hidden')
})

document.getElementById('content').addEventListener('drop', e => {
  e.preventDefault(); e.stopPropagation()
  dropOv.classList.add('hidden')
  const file = e.dataTransfer?.files?.[0]; if (!file) return
  const ok = /\.(md|markdown|txt|js|ts|jsx|tsx|py|css|json|yaml|yml|html|sh|rb|go|rs|c|cpp|java)$/i.test(file.name)
          || file.type?.startsWith('text/')
  if (!ok) return
  new FileReader().onload = ev => {
    const content = ev.target.result, path = file.path
    const t = activeTab()
    if (t && !t.content && !t.path) {
      editor.value=content; currentPath=path; isDirty=false
      t.content=content; t.path=path; t.dirty=false
    } else { newTab(content, path); return }
    currentPath=path; isDirty=false
    if (isPreviewOn) renderPreview()
    renderTabs(); updateWc(); if (!isPreviewOn) editor.focus()
  };
  // (FileReader ref kept to avoid GC before onload fires)
  const fr = new FileReader(); fr.onload = ev => {
    const content = ev.target.result, path = file.path
    const t = activeTab()
    if (t && !t.content && !t.path) {
      editor.value=content; currentPath=path; isDirty=false
      t.content=content; t.path=path; t.dirty=false
      if (isPreviewOn) renderPreview()
      renderTabs(); updateWc(); if (!isPreviewOn) editor.focus()
    } else {
      newTab(content, path)
      editor.value=content; currentPath=path; isDirty=false
      if (isPreviewOn) renderPreview()
      renderTabs(); updateWc()
    }
  }; fr.readAsText(file)
})

// ── File operations ───────────────────────────────────
async function openFile() {
  const r = await window.api.openFile(); if (!r) return
  const existing = tabs.find(t=>t.path===r.filePath)
  if (existing) { switchTab(existing.id); return }
  const t = activeTab()
  if (t && !t.content && !t.path) {
    editor.value=r.content; currentPath=r.filePath; isDirty=false
    t.content=r.content; t.path=r.filePath; t.dirty=false
    if (isPreviewOn) renderPreview()
    renderTabs(); updateWc()
  } else {
    newTab(r.content, r.filePath)
    editor.value=r.content; currentPath=r.filePath; isDirty=false
    if (isPreviewOn) renderPreview()
    renderTabs(); updateWc()
  }
}

async function saveFile(saveAs=false) {
  const p = await window.api.saveFile({filePath:currentPath, content:editor.value, saveAs})
  if (p) {
    currentPath=p; isDirty=false
    const t=activeTab(); if(t){t.path=p;t.dirty=false}
    renderTabs()
  }
}

// ── Boot ──────────────────────────────────────────────
async function init() {
  document.body.classList.add('platform-'+window.api.platform)

  // Default transparency mode is platform-dependent: Blur is reliable native
  // vibrancy on macOS, but on Windows it only renders real blur when the user
  // has system "Transparency effects" on, so Fade (plain alpha, always works)
  // is the safer default there.
  cfg.mode = window.api.platform === 'darwin' ? 'blur' : 'fade'

  // Load & apply saved settings
  const saved = await window.api.loadSettings().catch(()=>({}))
  applyCfg({ ...cfg, ...saved })
  currentZoom = cfg.zoom ?? 1.0
  window.api.setZoom(currentZoom)

  // First tab
  newTab()
  buildSettings()

  // Wire window controls (Windows only — macOS uses native traffic lights)
  if (window.api.platform !== 'darwin') {
    document.getElementById('btn-close')   ?.addEventListener('click', ()=>window.api.close())
    document.getElementById('btn-minimize')?.addEventListener('click', ()=>window.api.minimize())
    document.getElementById('btn-maximize')?.addEventListener('click', ()=>window.api.maximize())
  } else {
    const wc = document.getElementById('win-controls'); if (wc) wc.style.display='none'
  }

  // Toolbar
  document.getElementById('btn-open')    ?.addEventListener('click', openFile)
  document.getElementById('btn-save')    ?.addEventListener('click', ()=>saveFile())
  document.getElementById('btn-settings')?.addEventListener('click', e=>{e.stopPropagation();toggleSettings()})
  modeBtn.addEventListener('click', ()=>setMode(isPreviewOn?'edit':'preview'))

  // Close settings on outside click
  document.addEventListener('click', e => {
    if (spOpen && !spPanel.contains(e.target) && e.target.id!=='btn-settings') toggleSettings()
  })

  // Editor events
  editor.addEventListener('input',   onEditorInput)
  editor.addEventListener('keydown', onEditorKeydown)

  // Menu events from main
  window.api.on('menu:new-tab',        ()=>newTab())
  window.api.on('menu:open',           ()=>openFile())
  window.api.on('menu:save',           ()=>saveFile())
  window.api.on('menu:save-as',        ()=>saveFile(true))
  window.api.on('menu:close-tab',      ()=>closeTab(activeId))
  window.api.on('menu:toggle-preview', ()=>setMode(isPreviewOn?'edit':'preview'))
  window.api.on('menu:zoom-in',        ()=>setZoom(currentZoom+.1))
  window.api.on('menu:zoom-out',       ()=>setZoom(currentZoom-.1))
  window.api.on('menu:zoom-reset',     ()=>setZoom(1.0))

  updateWc()
  editor.focus()
}

init()
