#!/usr/bin/env node
// Draws the glyph table (scripts/themes/glyphs.json) as a sheet, family by family, and screenshots it.
//
//   node scripts/themes/glyph-sheet.mjs [--out tmp/themes-pro/glyphs/sheet.png] [--pieces 4] [--table <file.json>]
//
// For every concept in the table, in the catalogue's order: its glyph at 30 px, dark on paper, and at 13 px,
// light on the app's navy (what is left of it at 40% zoom), with the concept's name and the glyph's name under
// them. A glyph the catalogue itself names (`ConceptSpec.glyph`) has its name in blue: those are not this
// table's to choose. A glyph that does not load is a red question mark (scripts/themes/check-glyphs.mjs says
// why). With --pieces n the sheet is also cut into n pictures at family boundaries (<out>-1.png …), for looking
// at it a part at a time. Also writes <out>.html next to the PNG.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import { loadArt } from '../lib/art.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const iconsDir = path.join(root, 'node_modules/lucide-react/dist/esm/icons')
const args = process.argv.slice(2)
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const out = path.resolve(opt('--out') ?? path.join(root, 'tmp/themes-pro/glyphs/sheet.png'))
const pieces = Math.max(1, Number(opt('--pieces') ?? 1) || 1)
const table = JSON.parse(fs.readFileSync(opt('--table') ? path.resolve(opt('--table')) : path.join(root, 'src/art/signs.json'), 'utf8'))

const { defaults, close } = await loadArt()
const concepts = defaults.CONCEPTS.filter((c) => c.id in table)
await close()

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

/** The glyph as an inline SVG of the given size, or a red question mark when the name does not load. */
async function glyph(name, size, color) {
  const file = path.join(iconsDir, `${name}.mjs`)
  const nodes = fs.existsSync(file) ? (await import(pathToFileURL(file).href)).__iconData?.node : null
  if (!Array.isArray(nodes)) return `<b style="color:#e5383b;font-size:${size * 0.8}px">?</b>`
  const inner = nodes
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([k]) => k !== 'key').map(([k, v]) => `${k}="${esc(v)}"`).join(' ')}/>`)
    .join('')
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`
}

const groups = []
for (const concept of concepts) {
  const last = groups[groups.length - 1]
  const group = last?.name === concept.group ? last : groups[groups.push({ name: concept.group, cells: [] }) - 1]
  const name = table[concept.id].glyph
  group.cells.push(
    `<figure title="${esc(table[concept.id].why ?? '')}"><div class="pair"><i class="paper">${await glyph(name, 30, '#13223a')}</i>` +
      `<i class="navy">${await glyph(name, 13, '#e8eefb')}</i></div><figcaption>${esc(concept.label || concept.name)}</figcaption>` +
      `<small${concept.glyph ? ' class="given"' : ''}>${esc(name)}</small></figure>`,
  )
}

const html = `<!doctype html><meta charset="utf-8"><title>Glyphs</title>
<style>
  body{margin:0;padding:0 0 14px;font:11px/1.2 'Barlow Semi Condensed','Arial Narrow',Arial,sans-serif;background:#f3f5f9;color:#13223a}
  h1{margin:0;padding:10px 20px;font-size:16px;background:#0a1628;color:#e8eefb}
  h1 span{font-weight:400;opacity:.7}
  section{padding:0 20px}
  h2{font-size:13px;margin:12px 0 6px;border-bottom:1px solid rgba(128,128,128,.35);padding-bottom:3px}
  h2 span{font-weight:400;opacity:.6}
  .row{display:flex;flex-wrap:wrap;gap:8px 4px}
  figure{margin:0;width:109px;display:flex;flex-direction:column;align-items:center;gap:2px}
  .pair{display:flex;align-items:flex-end;gap:5px}
  i{display:flex;align-items:center;justify-content:center;border-radius:8px}
  .paper{width:46px;height:46px;background:#fff;border:1px solid #cfd6e2}
  .navy{width:24px;height:24px;background:#0f2440;border-radius:5px}
  figcaption{font-weight:600;text-align:center;max-width:107px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  small{font-size:10px;color:#5b6478;max-width:107px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  small.given{color:#2f5fd0}
</style>
<h1>Glyphs of the generated themes · ${concepts.length} concepts <span>· 30 px on paper, 13 px on navy · a name in blue is the catalogue's own glyph</span></h1>
${groups.map((g) => `<section><h2>${esc(g.name)} <span>${g.cells.length}</span></h2><div class="row">${g.cells.join('')}</div></section>`).join('')}`

fs.mkdirSync(path.dirname(out), { recursive: true })
const htmlFile = out.replace(/\.png$/i, '') + '.html'
fs.writeFileSync(htmlFile, html)
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
await page.goto('file://' + htmlFile)
await page.screenshot({ path: out, fullPage: true })
const written = [out]
if (pieces > 1) {
  // Cut where a family ends, each piece as near an equal share of the height as the families allow.
  const { ends, height } = await page.evaluate(() => ({
    ends: [...document.querySelectorAll('section')].map((s) => Math.ceil(s.getBoundingClientRect().bottom + window.scrollY)),
    height: document.documentElement.scrollHeight,
  }))
  const cuts = [0]
  for (let i = 1; i < pieces; i++) {
    const want = (height * i) / pieces
    const cut = ends.reduce((best, y) => (Math.abs(y - want) < Math.abs(best - want) ? y : best), ends[0])
    if (cut > cuts[cuts.length - 1]) cuts.push(cut)
  }
  cuts.push(height)
  for (let i = 0; i + 1 < cuts.length; i++) {
    const file = out.replace(/\.png$/i, '') + `-${i + 1}.png`
    await page.screenshot({ path: file, fullPage: true, clip: { x: 0, y: cuts[i] + (i ? 4 : 0), width: 1400, height: cuts[i + 1] - cuts[i] } })
    written.push(file)
  }
}
await browser.close()
console.log(`drew ${concepts.length} glyphs in ${groups.length} families → ${written.map((f) => path.relative(root, f)).join(', ')} (and ${path.relative(root, htmlFile)})`)
