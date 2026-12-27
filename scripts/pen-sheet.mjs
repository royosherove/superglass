#!/usr/bin/env node
// Draws one sheet that shows the names of a small drawing in the letters of the pen (src/freehand/penSigns.ts)
// beside the same drawing in the usual letters, on a pale and on a dark canvas, as pixels at 100 per cent.
//
//   node scripts/pen-sheet.mjs <folder to write into>
//
// The usual side is the flat picture of the drawing as the app writes it, with the label font inside the file.
// The pen side is the same text with each text element taken out and paths of the pen laid where it stood: the
// signs of each line side by side, each in the advance of the label font for the cut of the name. Nothing else
// of the file changes, and the script stops where it cannot turn a text element.
//
// It writes the SVG files, the pictures (PNG, one device pixel a pixel), the page sheet.html that shows them
// all, and a folder "enlarged" with every pixel of each picture repeated three times.
//
// A second page, hand.html, shows the pen for words (src/freehand/penWords.ts), which draws each sign a little
// off its place as a hand does, beside the pen side of the first page: the same pictures, each with its SVG
// file, its picture and its enlarged copies under a name that begins with "hand-".
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const folder = process.argv[2]
if (!folder || folder.startsWith('--')) {
  console.error('Usage: node scripts/pen-sheet.mjs <folder to write into>')
  process.exit(2)
}

/** The widest picture, so that each opens unscaled. */
const WIDEST = 1280
/** How often a pixel is repeated in the enlarged copies, and how many pixels of a picture one of them shows across. */
const ENLARGED = { times: 3, across: 420 }
const HARD_CASES = 'illicit  Wi-Fi  rn m  0O 1lI  mmm www'
const HARD_SIZES = [9, 11, 13, 15, 22]

const stop = (sentence) => {
  throw new Error(sentence)
}

const server = await createServer({
  root: ROOT,
  configFile: path.join(ROOT, 'vite.config.ts'),
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
})
const load = (file) => server.ssrLoadModule(file)
const { PEN_LETTERS, PEN_SIGNS, penStretch, penStrokes, penWidth } = await load('/src/freehand/penSigns.ts')
const { penWords } = await load('/src/freehand/penWords.ts')
const { CUBIC } = await load('/src/freehand/line.ts')
const { bundledAdvance } = await load('/src/scene/nodes/fontMetrics.ts')
const { createDocument, createEdge, createNode } = await load('/src/model/defaults.ts')
const { parseDocument, serializeDocument } = await load('/src/model/validate.ts')
const { freehandSet } = await load('/src/freehand/on.ts')
const { loadSvgFonts, renderSvg } = await load('/src/export/svg.ts')
const { LABEL_FONT_FAMILY, LABEL_WEIGHT_BOLD, LABEL_WEIGHT_REGULAR } = await load('/src/export/text.ts')

// ---- the drawing: a bakery, made up here, in the signs of the first 70 alone

function drawing() {
  const set = freehandSet() ?? stop('No icon set draws by hand: there is no drawing to show.')
  const doc = createDocument('Bakery')
  doc.settings.shapeTheme = set
  const layerId = doc.layers[0].id
  const add = (shape) => {
    doc.nodes[shape.id] = shape
  }
  const box = (id, label, x, z, size = { width: 130, depth: 56 }) => add(createNode({ id, kind: 'roundedBox', layerId, label, x, z, size }))
  add(createNode({ id: 'n_line', kind: 'zone', layerId, label: 'Bakery line 2', x: 270, z: 150, size: { width: 540, depth: 270 } }))
  box('n_mixer', 'Mixer', 80, 110)
  box('n_proof', 'Proof box', 270, 110)
  box('n_oven', 'Oven 3', 460, 110)
  box('n_cool', 'Cooling tunnel no. 4', 460, 215, { width: 110, depth: 56 })
  box('n_weigh', 'Weigh and label every tray', 270, 215, { width: 130, depth: 34 })
  box('n_pack', 'Pack & ship', 80, 215)
  add(createNode({ id: 'n_baker', concept: 'agent', theme: set, layerId, label: 'Night baker', x: 150, z: 370 }))
  add(createNode({ id: 'n_timer', concept: 'alarm', theme: set, layerId, label: 'Timer: 45 min', x: 390, z: 370 }))
  const line = (id, source, target, label, fontSize) => {
    const connector = createEdge({ id, source, target, label })
    if (fontSize) connector.style.fontSize = fontSize
    doc.edges[id] = connector
  }
  line('e_dough', 'n_mixer', 'n_proof', 'dough')
  line('e_trays', 'n_proof', 'n_oven', 'trays')
  line('e_hot', 'n_oven', 'n_cool', 'hot')
  line('e_cooled', 'n_cool', 'n_weigh', 'cooled', 11)
  line('e_early', 'n_weigh', 'n_pack', 'by 6 am', 11)
  return parseDocument(serializeDocument(doc, { compact: true })).doc
}

// ---- the pen side of a flat picture

const TEXT = /<text([^>]*)>([\s\S]*?)<\/text>/g
const SPAN = /<tspan([^>]*)>([^<]*)<\/tspan>/g
const PEN_GROUP = /<g class="pen-name"[^>]*>(?:<path [^>]*\/>)*<\/g>/g
const ESCAPES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const attributesOf = (text) => Object.fromEntries([...text.matchAll(/([\w:-]+)="([^"]*)"/g)].map((found) => [found[1], found[2]]))
const escaped = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
const unescaped = (text) =>
  text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, name) => {
    if (name[0] !== '#') return ESCAPES[name] ?? stop(`A name holds the escape ${whole}, which this script does not read.`)
    return String.fromCodePoint(name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1)))
  })
const rounded = (n) => String(Math.round(n * 100) / 100)

/** The attributes of a text element that the pen knows how to draw; any other stops the script. */
const KNOWN = new Set(['text-anchor', 'font-size', 'font-weight', 'font-style', 'fill'])

/** One line of a name as the path of the pen: the signs side by side from `x` (or centred on it), on the base line `y`. */
function linePath(words, x, y, size, cut, centred) {
  const italic = cut === 'italic' || cut === 'boldItalic'
  const unit = size / PEN_LETTERS.units
  const signs = [...words].map((sign) => {
    const code = sign.codePointAt(0)
    const advance = bundledAdvance(code, cut)
    const strokes = sign === ' ' ? [] : penStrokes(code)
    if (advance === undefined || strokes === null) stop(`The name "${words}" holds the sign "${sign}" (${code}), which the letters of the pen lack: it would stay unseen on the pen side.`)
    return { code, advance, strokes }
  })
  const width = signs.reduce((sum, sign) => sum + sign.advance, 0) * unit
  let left = centred ? x - width / 2 : x
  const parts = []
  for (const { code, advance, strokes } of signs) {
    const regular = bundledAdvance(code, 'regular')
    const at = (px, py) => `${rounded(left + (penStretch(px, regular, advance) + (italic ? PEN_LETTERS.lean * py : 0)) * unit)} ${rounded(y - py * unit)}`
    for (const stroke of strokes) {
      parts.push(`M${at(stroke.from[0], stroke.from[1])}`)
      for (const step of stroke.steps) parts.push(step.length === 2 ? `L${at(step[0], step[1])}` : `Q${at(step[0], step[1])} ${at(step[2], step[3])}`)
    }
    left += advance * unit
  }
  return parts.join('')
}

/** The lines of a name with its signs as the table has them: a path a line. */
const byTheTable = (lines, { size, cut, centred }) => lines.map(({ words, x, y }) => linePath(words, x, y, size, cut, centred))

/**
 * The same lines by the pen for words: a path a line. The seed text of a name is the number of its text element
 * in the file, which says no id beside a name: the same at every run.
 */
function byTheHand(lines, { size, cut, centred, number }) {
  const words = lines.map((line) => line.words)
  const laid = penWords(words, size, cut, `${number}|name`, bundledAdvance) ?? stop(`The pen for words refuses the name "${words.join(' / ')}": it would stay unseen on its side.`)
  return laid.map(({ cubics, width }, row) => {
    const left = centred ? lines[row].x - width / 2 : lines[row].x
    const at = (k) => `${rounded(left + cubics[k])} ${rounded(lines[row].y - cubics[k + 1])}`
    const parts = []
    for (let k = 0; k < cubics.length; k += CUBIC) {
      const goesOn = k > 0 && cubics[k] === cubics[k - 2] && cubics[k + 1] === cubics[k - 1]
      parts.push(`${goesOn ? '' : `M${at(k)}`}C${at(k + 2)} ${at(k + 4)} ${at(k + 6)}`)
    }
    return parts.join('')
  })
}

/** The flat picture with pen paths where its text elements stood, laid by `pathsOf`, and how many were turned. */
function penSide(usual, pathsOf) {
  let turned = 0
  const pen = usual.replace(TEXT, (whole, head, inner) => {
    const attributes = attributesOf(head)
    const unknown = Object.keys(attributes).filter((name) => !KNOWN.has(name))
    if (unknown.length) stop(`A text element says ${unknown.join(', ')}, which this script does not turn: ${whole.slice(0, 120)}`)
    if (inner.replace(SPAN, '').trim()) stop(`A text element holds more than plain lines (a span with an ink of its own?): ${whole.slice(0, 160)}`)
    const size = Number(attributes['font-size'])
    const bold = Number(attributes['font-weight']) === LABEL_WEIGHT_BOLD
    const italic = attributes['font-style'] === 'italic'
    const cut = bold ? (italic ? 'boldItalic' : 'bold') : italic ? 'italic' : 'regular'
    const lines = [...inner.matchAll(SPAN)].map(([, spanHead, words]) => {
      const place = attributesOf(spanHead)
      const more = Object.keys(place).filter((name) => name !== 'x' && name !== 'y')
      if (more.length) stop(`A line of a name says ${more.join(', ')}, which this script does not turn: ${whole.slice(0, 160)}`)
      return { words: unescaped(words), x: Number(place.x), y: Number(place.y) }
    })
    if (!lines.length) stop(`A text element has no line: ${whole.slice(0, 120)}`)
    const paths = pathsOf(lines, { size, cut, centred: attributes['text-anchor'] === 'middle', number: turned }).map((d) => `<path d="${d}"/>`)
    turned += 1
    return `<g class="pen-name" fill="none" stroke="${escaped(attributes.fill)}" stroke-width="${rounded(penWidth(size, bold))}" stroke-linecap="round" stroke-linejoin="round">${paths.join('')}</g>`
  })
  const texts = [...usual.matchAll(TEXT)].length
  const groups = [...pen.matchAll(PEN_GROUP)].length
  if (texts === 0) stop('The flat picture holds no text element: there is no name to show.')
  if (groups !== texts || turned !== texts) stop(`The pen side has ${groups} pen groups for ${texts} text elements.`)
  if (pen.replace(PEN_GROUP, '') !== usual.replace(TEXT, '')) stop('The pen side differs from the usual side in more than its names.')
  if (/<text[\s>]/.test(pen)) stop('A text element stands on the pen side.')
  return { pen, texts }
}

// ---- the rows of signs and of the hard cases, written as the flat picture writes a name

const held = Object.keys(PEN_SIGNS).map(Number)
const heldIn = (first, last) => held.filter((code) => code >= first && code <= last).map((code) => String.fromCodePoint(code)).join('')
const marks = held.map((code) => String.fromCodePoint(code)).filter((sign) => !/[A-Za-z0-9]/.test(sign))
/** The marks that stand on the line of the digits; the rest have a line of their own. */
const MARKS_BESIDE_DIGITS = 16
const SIGN_LINES = [heldIn(65, 90), heldIn(97, 122), `${heldIn(48, 57)} ${marks.slice(0, MARKS_BESIDE_DIGITS).join(' ')}`, marks.slice(MARKS_BESIDE_DIGITS).join(' ')].filter(Boolean)
const ALL_INKED = 126 - 33 + 1

/** The rows as one flat picture in the usual letters: `fontCss` is the font of the app as the drawing carries it. */
function rowsSvg(ground, ink, fontCss) {
  const rows = []
  let y = 0
  const row = (words, size, bold, italic) => {
    y += Math.round(size * 1.7)
    const font = `font-size="${size}" font-weight="${bold ? LABEL_WEIGHT_BOLD : LABEL_WEIGHT_REGULAR}"${italic ? ' font-style="italic"' : ''} fill="${ink}"`
    rows.push(`<text ${font}><tspan x="16" y="${y}">${escaped(words)}</tspan></text>`)
  }
  for (const line of SIGN_LINES) row(line, 15, false, false)
  y += 8
  for (const line of SIGN_LINES) row(line, 15, true, false)
  y += 8
  for (const line of SIGN_LINES) row(line, 22, true, true)
  y += 8
  for (const size of HARD_SIZES) row(HARD_CASES, size, false, false)
  const width = 620
  const height = y + 20
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${LABEL_FONT_FAMILY}">${fontCss}<rect width="${width}" height="${height}" fill="${ground}"/>${rows.join('')}</svg>`
}

// ---- the files

const out = path.resolve(folder)
const enlarged = path.join(out, 'enlarged')
fs.mkdirSync(enlarged, { recursive: true })
const write = (name, text) => fs.writeFileSync(path.join(out, name), text)

await loadSvgFonts()
const doc = drawing()
const GROUNDS = [
  { key: 'pale', background: 'light', words: 'pale canvas' },
  { key: 'dark', background: 'dark', words: 'dark canvas' },
]
const pictures = []
const hands = []
const said = []
/** One picture of the first page, and one of the second: the same names by the pen for words beside its pen side. */
const pair = (name, title, usual, sizes, canvas) => {
  const { pen, texts } = penSide(usual, byTheTable)
  const hand = penSide(usual, byTheHand).pen
  write(`${name}-usual.svg`, usual)
  write(`${name}-pen.svg`, pen)
  write(`hand-${name}.svg`, hand)
  said.push(`${name}: ${texts} text elements, ${texts} pen groups, the two texts equal beside them, on both pages`)
  const side = (letters, svg) => ({ words: `${letters}: ${sizes}; ${canvas}`, svg })
  pictures.push({ name, title, sides: [side('Pen letters', pen), side('Usual letters', usual)] })
  hands.push({ name: `hand-${name}`, title, sides: [side('Pen letters as a hand writes them', hand), side('Pen letters as the table has them', pen)] })
}
const drawn = (ground, scale) => renderSvg(doc, { background: ground.background, scale, embedFont: true }).svg
const first = (text, pattern, what) => text.match(pattern)?.[1] ?? stop(`The flat picture has no ${what}.`)

const whole = {}
for (const ground of GROUNDS) {
  whole[ground.key] = drawn(ground, 1)
  pair(`drawing-${ground.key}`, 'The drawing at 100 per cent', whole[ground.key], 'names at 15, labels at 13 and at 11', ground.words)
}
for (const ground of GROUNDS) {
  const usual = whole[ground.key]
  const fontCss = usual.match(/<defs><style>[\s\S]*?<\/style><\/defs>/)?.[0] ?? stop('The flat picture carries no font.')
  const page = first(usual, /<rect[^>]* fill="([^"]+)"/, 'page')
  const ink = first(usual, /<text[^>]* fill="([^"]+)"/, 'name')
  const lacking = ALL_INKED - held.length
  const title = `${held.length} of the ${ALL_INKED} signs${lacking ? ` (${lacking} are not drawn yet)` : ''} and the hard cases`
  pair(`signs-${ground.key}`, title, rowsSvg(page, ink, fontCss), `every sign at 15, bold at 15, bold slanted at 22; the hard cases at ${HARD_SIZES.join(', ')}`, ground.words)
}
for (const ground of GROUNDS) {
  pair(`drawing-75-${ground.key}`, 'The drawing at 75 per cent', drawn(ground, 0.75), 'names at about 11, labels at about 10 and 8', ground.words)
}
await server.close()

const inline = (svg) => svg.replace(/^<\?xml[^>]*\?>\s*/, '')
/** One page that shows pictures, each with its two sides. */
const pageOf = (heading, shown) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${heading}</title>
<style>
  body { margin: 0; background: #d9dce2; font: 13px/1.4 system-ui, sans-serif; color: #1c2230; }
  section { width: ${WIDEST}px; box-sizing: border-box; padding: 10px 8px 14px; background: #f3f4f6; margin: 0 0 12px; }
  h2 { font-size: 14px; margin: 0 0 6px; }
  .sides { display: flex; gap: 8px; align-items: flex-start; }
  .side { flex: none; }
  .side p { margin: 0 0 4px; max-width: 620px; }
  .side svg { display: block; }
  .note { margin: 8px 0 0; }
</style></head><body>
${shown
  .map(
    (picture) => `<section id="${picture.name}"><h2>${picture.title}</h2><div class="sides">
${picture.sides.map((side) => `<div class="side"><p>${side.words}</p>${inline(side.svg)}</div>`).join('\n')}</div>
<p class="note">One device pixel a pixel. The sheet flatters the stage a little: a browser smooths a path better than the ribbon of the stage does.</p></section>`,
  )
  .join('\n')}
</body></html>
`
const PAGES = [
  { file: 'sheet.html', heading: 'Pen letters beside the usual letters', shown: pictures },
  { file: 'hand.html', heading: 'Pen letters as a hand writes them beside the letters of the table', shown: hands },
]
for (const { file, heading, shown } of PAGES) write(file, pageOf(heading, shown))

const browser = await chromium.launch()
try {
  for (const { file, shown } of PAGES) {
    const page = await browser.newPage({ viewport: { width: WIDEST, height: 900 }, deviceScaleFactor: 1 })
    await page.goto(pathToFileURL(path.join(out, file)).href)
    await page.evaluate(() => document.fonts.ready)
    for (const picture of shown) {
      const section = page.locator(`#${picture.name}`)
      const box = await section.boundingBox()
      if (!box || box.width > WIDEST) stop(`The picture ${picture.name} is wider than ${WIDEST} pixels.`)
      await section.screenshot({ path: path.join(out, `${picture.name}.png`) })
    }
    await page.close()
  }
  const times = ENLARGED.times
  for (const { name } of [...pictures, ...hands]) {
    const file = path.join(enlarged, `${name}.html`)
    fs.writeFileSync(file, `<!doctype html><body style="margin:0"><img src="../${name}.png" style="display:block;image-rendering:pixelated">`)
    const large = await browser.newPage({ viewport: { width: ENLARGED.across * times, height: 900 }, deviceScaleFactor: 1 })
    await large.goto(pathToFileURL(file).href)
    // The picture's own count of pixels, so that every pixel is repeated a whole number of times.
    const { width, height } = await large.evaluate(async (by) => {
      const image = document.querySelector('img')
      await image.decode()
      image.style.width = `${image.naturalWidth * by}px`
      image.style.height = `${image.naturalHeight * by}px`
      return { width: image.naturalWidth, height: image.naturalHeight }
    }, times)
    for (let from = 0, part = 1; from < width; from += ENLARGED.across, part++) {
      const across = Math.min(ENLARGED.across, width - from)
      await large.screenshot({ path: path.join(enlarged, `${name}-${part}.png`), fullPage: true, clip: { x: from * times, y: 0, width: across * times, height: height * times } })
    }
    await large.close()
  }
} finally {
  await browser.close()
}
for (const line of said) console.log(line)
console.log(`drew ${held.length} of the ${ALL_INKED} signs and ${pictures.length + hands.length} pictures into ${out}`)
