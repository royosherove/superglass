#!/usr/bin/env node
// Captures a tour of the app's key screens into a folder, for visual review.
//
//   node scripts/tour.mjs                 all shots → tmp/tour/
//   node scripts/tour.mjs --out tmp/t2    another folder
//   node scripts/tour.mjs --only 3d,flow  only shots whose name contains one of these words
//
// Writes one PNG per shot plus index.json (shot name → page errors seen while taking it).
// Exits 1 when any shot saw page errors.
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { CHROMIUM_ARGS, keepFlagsOff, startApp, waitForApp } from './lib/harness.mjs'

const args = process.argv.slice(2)
let outDir = 'tmp/tour'
let only = null
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') outDir = args[++i]
  else if (args[i] === '--only') only = args[++i].split(',')
}
fs.mkdirSync(outDir, { recursive: true })

const ui = 'window.__arch3d.useUI.getState()'
const doc = 'window.__arch3d.useDoc.getState()'
const firstNode = `Object.keys(${doc}.doc.nodes)[0]`
const firstEdge = `Object.keys(${doc}.doc.edges)[0]`

/** Each shot: a URL query, optional JS to run in the page, an optional wait, and a viewport size. */
const SHOTS = [
  { name: 'first-run-2d', query: '' },
  { name: 'first-run-3d', query: 'mode=3d', wait: 1200 },
  { name: 'workflow-2d', query: 'sample=workflow-3d&mode=2d' },
  { name: 'workflow-3d', query: 'sample=workflow-3d&mode=3d', wait: 1200 },
  { name: 'workflow-3d-top', query: 'sample=workflow-3d&mode=3d', evals: [`window.__arch3d.runCommand('view.top')`], wait: 1200 },
  { name: 'workflow-3d-front', query: 'sample=workflow-3d&mode=3d', evals: [`window.__arch3d.runCommand('view.front')`], wait: 1200 },
  { name: 'workflow-flat-2d', query: 'sample=dev-workflow&mode=2d' },
  { name: 'layered-3d', query: 'sample=layered-system&mode=3d', wait: 1200 },
  { name: 'layered-3d-flow', query: 'sample=layered-system&mode=3d', evals: [`window.__arch3d.runCommand('flow.toggle')`], wait: 4000 },
  { name: 'layered-2d-flow', query: 'sample=layered-system&mode=2d', evals: [`window.__arch3d.runCommand('flow.toggle')`], wait: 4000 },
  { name: 'pipeline-3d-flow', query: 'sample=event-pipeline&mode=3d', evals: [`window.__arch3d.runCommand('flow.toggle')`], wait: 4000 },
  { name: 'kitchen-2d', query: 'sample=kitchen&mode=2d' },
  { name: 'kitchen-3d', query: 'sample=kitchen&mode=3d', wait: 1200 },
  { name: 'kitchen-3d-light', query: 'sample=kitchen&mode=3d&theme=light', evals: [`${doc}.updateSettings({ background: '#f3f5f9' })`], wait: 1200 },
  { name: 'kitchen-2d-light', query: 'sample=kitchen&mode=2d&theme=light', evals: [`${doc}.updateSettings({ background: '#f3f5f9' })`] },
  { name: 'select-node-2d', query: 'sample=kitchen&mode=2d', evals: [`${ui}.select({ nodeIds: ['n_box'] })`] },
  { name: 'select-node-3d', query: 'sample=kitchen&mode=3d', evals: [`${ui}.select({ nodeIds: ['n_box'] })`], wait: 1200 },
  { name: 'select-many-2d', query: 'sample=kitchen&mode=2d', evals: [`${ui}.select({ nodeIds: ['n_box', 'n_diamond', 'n_cloud'] })`] },
  { name: 'select-edge-2d', query: 'sample=kitchen&mode=2d', evals: [`${ui}.select({ edgeIds: ['e_2'] })`] },
  { name: 'select-first-node-3d', query: 'sample=workflow-3d&mode=3d', evals: [`${ui}.select({ nodeIds: [${firstNode}] })`], wait: 1200 },
  { name: 'select-first-edge-3d', query: 'sample=workflow-3d&mode=3d', evals: [`${ui}.select({ edgeIds: [${firstEdge}] })`], wait: 1200 },
  { name: 'dialog-export', query: 'sample=workflow-3d&mode=3d', evals: [`${ui}.openDialog('export')`], wait: 1500 },
  { name: 'dialog-shortcuts', query: 'sample=workflow-3d', evals: [`${ui}.openDialog('shortcuts')`] },
  { name: 'dialog-palette', query: 'sample=workflow-3d', evals: [`${ui}.openDialog('palette')`] },
  { name: 'dialog-examples', query: 'sample=workflow-3d', evals: [`${ui}.openDialog('examples')`], wait: 1200 },
  { name: 'empty-2d', query: 'sample=tiny', evals: [`${doc}.newDocument()`] },
  { name: 'empty-2d-light', query: 'sample=tiny&theme=light', evals: [`${doc}.newDocument()`, `${doc}.updateSettings({ background: '#f3f5f9' })`] },
  { name: 'placing-2d', query: 'sample=tiny', evals: [`window.__arch3d.runCommand('insert.diamond')`] },
  { name: 'stage-only-3d', query: 'sample=workflow-3d&mode=3d&ui=0', wait: 1200 },
  { name: 'small-window-2d', query: 'sample=workflow-3d&mode=2d', size: [1280, 720] },
  { name: 'small-window-3d-light', query: 'sample=layered-system&mode=3d&theme=light', size: [1280, 720], wait: 1200 },
]

const shots = only ? SHOTS.filter((s) => only.some((w) => s.name.includes(w))) : SHOTS
const app = await startApp()
const browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS })
const index = {}
let failed = false
try {
  for (const shot of shots) {
    const [width, height] = shot.size ?? [1600, 1000]
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
    await keepFlagsOff(context)
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message.split('\n')[0]}`))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console.error: ${m.text().split('\n')[0]}`)
    })
    try {
      await page.goto(app.url + (shot.query ? `?${shot.query}` : ''))
      await waitForApp(page)
      for (const js of shot.evals ?? []) {
        await page.evaluate(js)
        await page.waitForTimeout(200)
      }
      await page.waitForTimeout(shot.wait ?? 500)
      await page.screenshot({ path: path.join(outDir, `${shot.name}.png`) })
    } catch (e) {
      errors.push(`harness: ${String(e).split('\n')[0]}`)
    }
    index[shot.name] = errors
    if (errors.length) failed = true
    console.log(`${errors.length ? '✗' : '✓'} ${shot.name}${errors.length ? `  (${errors.length} errors) ${errors[0]}` : ''}`)
    await context.close()
  }
} finally {
  await browser.close()
  await app.close()
}
fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify(index, null, 2))
console.log(`\n${shots.length} shots in ${outDir}`)
process.exit(failed ? 1 : 0)
