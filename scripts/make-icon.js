// One-off icon rasterizer: renders build/icon.svg to a 1024x1024 build/icon.png
// using an offscreen Electron BrowserWindow (no extra deps beyond the
// electron devDependency already installed). Re-run this after editing
// icon.svg; the PNG itself is committed so this script doesn't need to run
// as part of the normal build.
//
// Usage:  npx electron scripts/make-icon.js
'use strict'

const { app, BrowserWindow } = require('electron')
const path = require('path')
const fs   = require('fs')

const SIZE    = 1024
const svgPath = path.join(__dirname, '..', 'build', 'icon.svg')
const outPath = path.join(__dirname, '..', 'build', 'icon.png')

// This is a one-off dev-time rasterizer, not the real app — unlike main.js
// (see its comment on use-angle/d3d9), there's no transparent:true window
// here to protect, so disabling hardware acceleration is simply the most
// reliable way to get a software-rendered frame out of a throwaway window on
// machines with flaky offscreen-rendering GPU state.
app.disableHardwareAcceleration()

async function main() {
  await app.whenReady()

  const win = new BrowserWindow({
    width: SIZE, height: SIZE, show: false,
    useContentSize: true,
  })

  const svg = fs.readFileSync(svgPath, 'utf8')
  const html =
    `<!doctype html><html><head><style>
       html,body { margin:0; padding:0; width:${SIZE}px; height:${SIZE}px; background:transparent; }
       svg { display:block; width:${SIZE}px; height:${SIZE}px; }
     </style></head><body>${svg}</body></html>`

  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  await new Promise(r => setTimeout(r, 300)) // let layout/paint settle

  const image = await win.webContents.capturePage()
  fs.writeFileSync(outPath, image.toPNG())

  console.log('wrote', outPath)
  app.quit()
}

main().catch(e => { console.error('make-icon error:', e); process.exit(1) })
