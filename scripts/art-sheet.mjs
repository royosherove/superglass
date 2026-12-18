#!/usr/bin/env node
// Draws a contact sheet of theme artwork exactly as the app will show it, and screenshots it.
//
//   node scripts/art-sheet.mjs <theme folder> --out <file.png> [--only id,id,…] [--title "Pictograms"]
//
// For every concept with a file in the folder, grouped by concept section: the artwork at 1:1 with its caption
// on the navy and on the paper background; then everything at 40% with no captions (the squint test); then a
// relief preview built from the app's own relief data (each filled element as a slab, drawn obliquely), which is
// how the shape will stand in 3D. Also writes <file>.html next to the PNG.
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { loadArt } from './lib/art.mjs'

const args = process.argv.slice(2)
const folder = args.find((a, i) => !a.startsWith('--') && !['--out', '--only', '--title'].includes(args[i - 1]))
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const out = opt('--out')
if (!folder || !out) {
  console.error('Usage: node scripts/art-sheet.mjs <theme folder> --out <file.png> [--only id,id] [--title text]')
  process.exit(2)
}
const only = opt('--only')?.split(',')
const { parse, relief, svg, painted, defaults, close } = await loadArt()

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
const shade = (hex, k) => {
  const n = Number.parseInt(hex.slice(1), 16)
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, '0')
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`
}

/** An oblique view of the relief: slabs rise up and to the left. */
function reliefSvg(art, label) {
  const size = { width: art.width, depth: art.depth, height: art.height ?? 22 }
  const r = relief.buildRelief(art, size)
  const k = 0.55 // screen offset per unit of height
  const pad = r.height * k + 6
  const w = art.width + pad + 6
  const h = art.depth + pad + 6
  const pathOf = (region, dy) => {
    const ring = (pts) => 'M' + pts.map((p) => `${(p.x + art.width / 2 + pad - dy * 0.5).toFixed(1)} ${(p.z + art.depth / 2 + pad - dy).toFixed(1)}`).join('L') + 'Z'
    return ring(region.outer) + region.holes.map(ring).join('')
  }
  let body = ''
  for (const layer of r.layers) {
    const side = shade(layer.color, 0.62)
    const top = layer.top * k
    for (const region of layer.regions) {
      for (let y = 0; y < top; y += 1.5) body += `<path d="${pathOf(region, y)}" fill="${side}" fill-rule="evenodd"/>`
      body += `<path d="${pathOf(region, top)}" fill="${layer.color}" fill-rule="evenodd" opacity="${layer.opacity}"${layer.outline ? ` stroke="${layer.outline.color}" stroke-width="${layer.outline.width.toFixed(1)}" stroke-linejoin="round"` : ''}/>`
    }
  }
  for (const mark of r.marks) {
    const dy = mark.y * k
    for (const line of mark.lines) {
      const d = 'M' + line.points.map((p) => `${(p.x + art.width / 2 + pad - dy * 0.5).toFixed(1)} ${(p.z + art.depth / 2 + pad - dy).toFixed(1)}`).join('L') + (line.closed ? 'Z' : '')
      body += `<path d="${d}" fill="none" stroke="${mark.color}" stroke-width="${mark.width.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`
    }
  }
  return `<figure><svg width="${w.toFixed(0)}" height="${h.toFixed(0)}" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}">${body}</svg><figcaption>${esc(label)}</figcaption></figure>`
}

const groups = []
let count = 0
for (const group of defaults.CONCEPT_GROUPS) {
  const items = []
  for (const concept of defaults.CONCEPTS.filter((c) => c.group === group)) {
    if (only && !only.includes(concept.id)) continue
    const file = path.join(folder, `${concept.id}.svg`)
    if (!fs.existsSync(file)) continue
    const { artwork } = parse.parseArtwork(fs.readFileSync(file, 'utf8'))
    if (!artwork) continue
    items.push({ concept, artwork })
    count++
  }
  if (items.length) groups.push({ group, items })
}

/** The two canvases of the sheet. A picture is painted for the one it stands on, as every painter of the app paints it. */
const CANVAS = { navy: '#0f2440', paper: '#f3f5f9' }
const on = (art, canvas) => painted.paintedArtwork({ kind: 'art', artSvg: parse.serializeArtwork(art), style: {} }, canvas)
const flat = (art, canvas, scale = 1) => svg.artSvg(on(art, canvas), { size: Math.max(art.width, art.depth) * scale })
const cell = ({ concept, artwork }, canvas) =>
  `<figure>${flat(artwork, canvas)}${artwork.label === 'face' ? '' : `<figcaption>${esc(concept.label || concept.name)}</figcaption>`}<small>${esc(concept.id)}</small></figure>`
const section = (canvas) =>
  groups.map((g) => `<h2>${esc(g.group)} <span>${g.items.length}</span></h2><div class="row">${g.items.map((item) => cell(item, canvas)).join('')}</div>`).join('')

const html = `<!doctype html><meta charset="utf-8"><title>${esc(opt('--title') ?? path.basename(folder))}</title>
<style>
  body{margin:0;font:13px/1.3 'Barlow Semi Condensed','Arial Narrow',Arial,sans-serif}
  h1{margin:0;padding:18px 28px;font-size:22px;background:#0a1628;color:#e8eefb}
  .halves{display:grid;grid-template-columns:1fr 1fr}
  .half{padding:8px 28px 28px}
  .navy{background:${CANVAS.navy};color:#e8eefb}.paper{background:${CANVAS.paper};color:#13223a}
  h2{font-size:15px;margin:22px 0 8px;border-bottom:1px solid rgba(128,128,128,.35);padding-bottom:4px}
  h2 span{font-weight:400;opacity:.6}
  .row{display:flex;flex-wrap:wrap;gap:14px 18px;align-items:flex-end}
  figure{margin:0;display:flex;flex-direction:column;align-items:center;gap:4px}
  figcaption{font-weight:500;text-align:center;max-width:150px}
  small{font-size:9px;opacity:.45}
  .strip{padding:18px 28px;display:flex;flex-wrap:wrap;gap:10px;align-items:center}
  .strip h2{flex-basis:100%;margin:0 0 6px}
</style>
<h1>${esc(opt('--title') ?? path.basename(folder))} · ${count} concepts, as the app draws them</h1>
<div class="halves"><div class="half navy">${section(CANVAS.navy)}</div><div class="half paper">${section(CANVAS.paper)}</div></div>
<div class="strip paper"><h2>At 40%, no captions</h2>${groups.flatMap((g) => g.items).map((i) => flat(i.artwork, CANVAS.paper, 0.4)).join('')}</div>
<div class="strip navy"><h2>At 40%, no captions</h2>${groups.flatMap((g) => g.items).map((i) => flat(i.artwork, CANVAS.navy, 0.4)).join('')}</div>
<div class="strip paper"><h2>Standing in 3D (relief preview)</h2>${groups.flatMap((g) => g.items).map((i) => reliefSvg(i.artwork, i.concept.label || i.concept.name)).join('')}</div>`

const htmlFile = out.replace(/\.png$/i, '') + '.html'
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
fs.writeFileSync(htmlFile, html)
await close()
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 2200, height: 1200 } })
await page.goto('file://' + path.resolve(htmlFile))
await page.screenshot({ path: out, fullPage: true })
await browser.close()
console.log(`drew ${count} concepts → ${out} (and ${htmlFile})`)
