#!/usr/bin/env node
// Makes src/assets/fonts/dejavu-sans-mono/monoOutlines.ts: the outlines of the signs U+0020 to U+007E of the font
// DejaVu Sans Mono, in both cuts, as path data in the units of the font.
//
//   node scripts/gen-mono-outlines.mjs            writes the table and says its size
//   node scripts/gen-mono-outlines.mjs --print    prints the table and writes nothing
//
// Source: the two font files of that folder, read here from their own tables (cmap, head, hhea, hmtx, loca and
// glyf of a TrueType file): no package reads a font. A ring is written in the direction the font draws it, so a
// hole runs against the ring around it and a fill by the non-zero rule leaves it open.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const folder = 'src/assets/fonts/dejavu-sans-mono'
const CUTS = [
  ['regular', 'DejaVuSansMono.ttf'],
  ['bold', 'DejaVuSansMono-Bold.ttf'],
]
const FIRST_SIGN = 0x20
const LAST_SIGN = 0x7e

/** The glyph that a font file gives a code point of the basic plane, by the segments of its `cmap` (format 4). */
function glyphOf(file, cmap, code) {
  for (let part = 0; part < file.getUint16(cmap + 2); part++) {
    const at = cmap + file.getUint32(cmap + 8 + 8 * part)
    if (file.getUint16(at) !== 4) continue
    const count = file.getUint16(at + 6) / 2
    const ends = at + 14
    const starts = ends + 2 * count + 2
    const deltas = starts + 2 * count
    const offsets = deltas + 2 * count
    for (let segment = 0; segment < count; segment++) {
      if (code > file.getUint16(ends + 2 * segment)) continue
      const start = file.getUint16(starts + 2 * segment)
      if (code < start) break
      const offset = file.getUint16(offsets + 2 * segment)
      const listed = offset === 0 ? code : file.getUint16(offsets + 2 * segment + offset + 2 * (code - start))
      return listed === 0 ? 0 : (listed + file.getUint16(deltas + 2 * segment)) & 0xffff
    }
  }
  return 0
}

/** The rings of a glyph as `glyf` has them from `from` to `to`: each a list of points, on the outline or a control point between two that are. */
function ringsOf(file, from, to) {
  if (from === to) return []
  const count = file.getInt16(from)
  if (count < 0) throw new Error('a glyph that is made of other glyphs: this reader reads plain outlines alone')
  let at = from + 10
  const lasts = Array.from({ length: count }, (_, ring) => file.getUint16(at + 2 * ring))
  at += 2 * count
  at += 2 + file.getUint16(at)
  const flags = []
  while (flags.length <= lasts[count - 1]) {
    const flag = file.getUint8(at++)
    const times = flag & 8 ? file.getUint8(at++) + 1 : 1
    for (let time = 0; time < times; time++) flags.push(flag)
  }
  // Each coordinate is a step from the one before: a byte with its sign in a flag, two bytes, or no step at all.
  const steps = (short, sameOrPlus) => {
    let value = 0
    return flags.map((flag) => {
      if (flag & short) value += flag & sameOrPlus ? file.getUint8(at++) : -file.getUint8(at++)
      else if (!(flag & sameOrPlus)) {
        value += file.getInt16(at)
        at += 2
      }
      return value
    })
  }
  const xs = steps(2, 16)
  const ys = steps(4, 32)
  return lasts.map((last, ring) => {
    const first = ring === 0 ? 0 : lasts[ring - 1] + 1
    return flags.slice(first, last + 1).map((flag, index) => ({ x: xs[first + index], y: ys[first + index], on: (flag & 1) === 1 }))
  })
}

const halfway = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const place = ({ x, y }) => `${x} ${y}`

/** One ring as path data: lines between points of the outline, a curve by each control point; two control points in a row meet halfway. */
function ringPath(points) {
  const begin = points.findIndex((point) => point.on)
  const start = begin < 0 ? halfway(points.at(-1), points[0]) : points[begin]
  const after = begin < 0 ? points : [...points.slice(begin + 1), ...points.slice(0, begin)]
  let data = `M${place(start)}`
  let control = null
  for (const point of after) {
    if (point.on) data += control ? `Q${place(control)} ${place(point)}` : `L${place(point)}`
    else if (control) data += `Q${place(control)} ${place(halfway(control, point))}`
    control = point.on ? null : point
  }
  return `${data}${control ? `Q${place(control)} ${place(start)}` : ''}Z`
}

/** One cut as its file has it: how far it sets its signs apart, and the path data of each sign from U+0020 to U+007E. */
function cutOf(name) {
  const bytes = fs.readFileSync(path.join(root, folder, name))
  const file = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tables = new Map()
  for (let table = 0; table < file.getUint16(4); table++) tables.set(bytes.toString('latin1', 12 + 16 * table, 16 + 16 * table), file.getUint32(20 + 16 * table))
  const table = (tag) => {
    if (!tables.has(tag)) throw new Error(`${name} has no table ${tag}`)
    return tables.get(tag)
  }
  const measured = file.getUint16(table('hhea') + 34)
  const long = file.getInt16(table('head') + 50) === 1
  const outlineAt = (glyph) => table('glyf') + (long ? file.getUint32(table('loca') + 4 * glyph) : 2 * file.getUint16(table('loca') + 2 * glyph))
  const advances = new Set()
  const signs = {}
  for (let code = FIRST_SIGN; code <= LAST_SIGN; code++) {
    const glyph = glyphOf(file, table('cmap'), code)
    if (glyph === 0) throw new Error(`${name} draws no sign for U+${code.toString(16).padStart(4, '0')}`)
    advances.add(file.getUint16(table('hmtx') + 4 * Math.min(glyph, measured - 1)))
    signs[String.fromCharCode(code)] = ringsOf(file, outlineAt(glyph), outlineAt(glyph + 1)).map(ringPath).join('')
  }
  if (advances.size !== 1) throw new Error(`${name} sets its signs ${[...advances].join(' and ')} units apart: the table says one advance for a cut`)
  return { unitsPerEm: file.getUint16(table('head') + 18), advance: [...advances][0], signs }
}

const cuts = CUTS.map(([cut, name]) => [cut, cutOf(name)])
const units = new Set(cuts.map(([, cut]) => cut.unitsPerEm))
if (units.size !== 1) throw new Error(`the two cuts are drawn in ${[...units].join(' and ')} units: the table says one`)

const lines = [
  `// MADE by scripts/gen-mono-outlines.mjs from ${CUTS.map(([, name]) => name).join(' and ')} of this folder. Do not edit by hand: run the script.`,
  '// Outlines of the signs of the font DejaVu Sans Mono.',
  '',
  '/** The outlines of one cut of the font. */',
  'export interface MonoOutlineCut {',
  '  /** How far the cut sets a sign from the one before it, in units of the font. */',
  '  readonly advance: number',
  '  /**',
  '   * The path data of every sign from U+0020 to U+007E, by its character, in units of the font from the base line,',
  '   * y rising: M, L, Q and Z alone, every pair of numbers a point. A ring runs as the font draws it, a hole',
  '   * against the ring around it.',
  '   */',
  '  readonly signs: Readonly<Record<string, string>>',
  '}',
  '',
  'export const MONO_OUTLINES: { readonly unitsPerEm: number; readonly regular: MonoOutlineCut; readonly bold: MonoOutlineCut } = {',
  `  unitsPerEm: ${[...units][0]},`,
  ...cuts.flatMap(([cut, { advance, signs }]) => [
    `  ${cut}: {`,
    `    advance: ${advance},`,
    '    signs: {',
    ...Object.entries(signs).map(([sign, data]) => `      ${JSON.stringify(sign)}: ${JSON.stringify(data)},`),
    '    },',
    '  },',
  ]),
  '}',
  '',
]
const text = lines.join('\n')

if (process.argv.includes('--print')) process.stdout.write(text)
else {
  fs.writeFileSync(path.join(root, folder, 'monoOutlines.ts'), text)
  for (const [cut, { signs }] of cuts) {
    const paths = Object.values(signs).join('')
    console.log(`${cut}: ${Object.keys(signs).length} signs, ${paths.length} characters of path data, ${gzipSync(paths, { level: 9 }).length} bytes packed`)
  }
  console.log(`wrote ${folder}/monoOutlines.ts: ${text.length} characters`)
}
