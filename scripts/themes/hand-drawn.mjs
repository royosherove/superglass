#!/usr/bin/env node
// Hand-drawn: the app's own Pictograms, drawn again by a pen. Nothing here is drawn by a person and no number
// of the look is written here: how a line wobbles is the table FREEHAND (src/freehand/line.ts), how a picture
// is taken apart and put together is src/art/freehandArt.ts with its table FREEHAND_ART.
//
//   node scripts/themes/hand-drawn.mjs            writes builtin/hand-drawn/iconSet/<concept id>.svg and
//                                                 builtin/hand-drawn/superglass-pack.json
//   node scripts/themes/hand-drawn.mjs --count    writes nothing and prints the figures
//
// For every picture of builtin/pictograms/iconSet: its fills turn pale, its lines turn to ink and wobble, and
// the outline of its body is gone over twice. The seed of a picture is the id of its concept, so the same
// Pictogram and the same tables give the same bytes on every machine and at every run.
//
// Two bounds of the app's check of a set (src/art/check.ts, SET_RULES) are kept by giving up the second pass,
// never by drawing less of a picture:
//   - a picture that would be longer than a picture of a set may be is drawn with one pass;
//   - while the set would come nearer than ROOM to what a set may hold, its longest picture that still has a
//     second pass gives it up.
// The script stops, writing nothing, where a picture cannot be drawn, where one pass is still too long, where
// the app's check of the whole set finds a fault, or where the folder holds a file that it does not make.
// After a change of FREEHAND, FREEHAND_ART or a Pictogram: run it again, then `npx vitest run src/art/kept.test.ts -u`.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { TECH } from '../../src/name.mjs'
import { loadArt } from '../lib/art.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SOURCE = path.join(ROOT, 'builtin/pictograms/iconSet')
const OUT = path.join(ROOT, 'builtin/hand-drawn/iconSet')
const MANIFEST_FILE = path.join(ROOT, 'builtin/hand-drawn', TECH.packFile.written)
const MANIFEST = {
  format: `${TECH.fileMark.written}-pack`,
  version: 1,
  name: 'Hand-drawn',
  about: 'Drawn by hand: pictures and the outlines of shapes.',
  release: '1.0.0',
  brings: { iconSet: { contract: 1, order: 8, lines: 'freehand' } },
}
/** How far under what a set may hold the pictures stay, in characters: room for the pictures of new concepts. */
const ROOM = 40_000

const { parse, check, freehandArt, outline, close } = await loadArt()
const RULES = check.SET_RULES
const pen = { ring: outline.freehandRing, stroke: outline.freehandStroke }
const problems = []

/** A picture as the app writes it out, drawn with or without the second pass; null where the pen cannot draw it. */
function drawn(source, id, second) {
  const picture = freehandArt.freehandArtwork(source, id, pen, second)
  if (!picture) return null
  return { text: parse.serializeArtwork(picture), elements: picture.elements.length }
}

const rows = []
for (const file of fs.readdirSync(SOURCE).filter((f) => f.endsWith('.svg')).sort()) {
  const id = file.slice(0, -4)
  const read = parse.parseArtwork(fs.readFileSync(path.join(SOURCE, file), 'utf8'))
  if (!read.artwork || read.problems.length > 0) {
    problems.push(`${id}: its Pictogram does not read clean: ${read.problems.join(' ') || 'no picture'}`)
    continue
  }
  const twice = drawn(read.artwork, id, true)
  const once = drawn(read.artwork, id, false)
  if (!twice || !once) {
    problems.push(`${id}: the pen cannot draw its Pictogram`)
    continue
  }
  const row = { id, file, twice, once, second: twice.text.length <= RULES.picture }
  if (once.text.length > RULES.picture) problems.push(`${id}: ${once.text.length} characters with one pass (a picture of a set may be ${RULES.picture})`)
  rows.push(row)
}

const chosen = (row) => (row.second ? row.twice : row.once)
const sum = () => rows.reduce((all, row) => all + chosen(row).text.length, 0)
const tooLong = rows.filter((row) => !row.second).length
let forRoom = 0
for (const row of [...rows].sort((a, b) => b.twice.text.length - a.twice.text.length || (a.id < b.id ? -1 : 1))) {
  if (sum() <= RULES.set - ROOM) break
  if (!row.second) continue
  row.second = false
  forRoom++
}
if (sum() > RULES.set - ROOM) problems.push(`the set is ${sum()} characters with one pass everywhere (it stays under ${RULES.set - ROOM})`)

const files = new Map(rows.map((row) => [row.file, chosen(row).text.endsWith('\n') ? chosen(row).text : `${chosen(row).text}\n`]))
problems.push(...check.checkIconSet({ pictures: Object.fromEntries(rows.map((row) => [row.id, files.get(row.file)])) }, { builtIn: true }))
if (fs.existsSync(OUT)) {
  for (const file of fs.readdirSync(OUT)) if (!files.has(file)) problems.push(`builtin/hand-drawn/iconSet/${file} is not made by this script: take it out of the folder`)
}
await close()

/* ------------------------------------------------------------------ the report */

const most = (key) => rows.reduce((a, b) => (key(b) > key(a) ? b : a))
if (rows.length > 0) {
  const longest = most((row) => chosen(row).text.length)
  const fullest = most((row) => chosen(row).elements)
  const longestTwice = most((row) => row.twice.text.length)
  console.log(`${rows.length} pictures by hand from ${path.relative(ROOT, SOURCE)}`)
  console.log(`  with two passes everywhere: the longest ${longestTwice.id} ${longestTwice.twice.text.length} characters, the sum ${rows.reduce((all, row) => all + row.twice.text.length, 0)}; ${rows.filter((row) => row.twice.text.length > RULES.picture).length} over ${RULES.picture}`)
  console.log(`  as written: the most elements ${fullest.id} ${chosen(fullest).elements} (at most ${RULES.maxElements}); the longest ${longest.id} ${chosen(longest).text.length} characters (at most ${RULES.picture}); the sum ${sum()} (under ${RULES.set - ROOM} of ${RULES.set})`)
  console.log(`  one pass alone: ${tooLong} too long with two${tooLong ? ` (${rows.filter((row) => row.twice.text.length > RULES.picture).map((row) => row.id).join(', ')})` : ''}, ${forRoom} for the room of the set`)
}
if (problems.length) {
  for (const p of problems) console.error(p)
  console.error(`\n${problems.length} problem(s): nothing was written`)
  process.exit(1)
}
if (process.argv.includes('--count')) process.exit(0)

// Only what differs is written: a second run changes nothing.
const targets = new Map([...files].map(([file, text]) => [path.join(OUT, file), text]))
targets.set(MANIFEST_FILE, `${JSON.stringify(MANIFEST, null, 2)}\n`)
fs.mkdirSync(OUT, { recursive: true })
let written = 0
for (const [target, text] of targets) {
  if (fs.existsSync(target) && fs.readFileSync(target, 'utf8') === text) continue
  fs.writeFileSync(target, text)
  written++
}
console.log(`${files.size} pictures in ${path.relative(ROOT, OUT)} and ${path.relative(ROOT, MANIFEST_FILE)}: ${written} written`)
