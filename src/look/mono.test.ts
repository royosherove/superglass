import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { holdsBoxCharacters, MONO_ADVANCE, MONO_LINE_HEIGHT, monoCovers, monoText } from './mono'

const NBSP = '\u00a0'

/** Adds the code points of a table of segments (format 4 of a font's `cmap`) that have a sign, each with its glyph. */
function addSegments(file: DataView, at: number, glyphs: Map<number, number>): void {
  const count = file.getUint16(at + 6) / 2
  const ends = at + 14
  const starts = ends + 2 * count + 2
  const deltas = starts + 2 * count
  const offsets = deltas + 2 * count
  for (let segment = 0; segment < count; segment++) {
    const start = file.getUint16(starts + 2 * segment)
    const offset = file.getUint16(offsets + 2 * segment)
    for (let code = start; code <= file.getUint16(ends + 2 * segment) && code < 0xffff; code++) {
      const listed = offset === 0 ? code : file.getUint16(offsets + 2 * segment + offset + 2 * (code - start))
      const glyph = listed === 0 ? 0 : (listed + file.getInt16(deltas + 2 * segment)) & 0xffff
      if (glyph !== 0) glyphs.set(code, glyph)
    }
  }
}

/** Adds the code points of a table of groups (format 12 of a font's `cmap`) that have a sign, each with its glyph. */
function addGroups(file: DataView, at: number, glyphs: Map<number, number>): void {
  for (let group = 0; group < file.getUint32(at + 12); group++) {
    const row = at + 16 + 12 * group
    const first = file.getUint32(row)
    for (let code = first; code <= file.getUint32(row + 4); code++) {
      const glyph = file.getUint32(row + 8) + code - first
      if (glyph !== 0) glyphs.set(code, glyph)
    }
  }
}

interface Cut {
  glyphOf: Map<number, number>
  advanceOf: (glyph: number) => number
  /** How far apart the font's own lines stand: its ascender and its descender. */
  lineDistance: number
  /** The typographic ascent and descent of the file, on which the scene stands a line. */
  typoAscent: number
  typoDescent: number
  /** How tall a glyph's outline is; 0 for a glyph that draws nothing. */
  heightOf: (glyph: number) => number
}

/** A cut of the font as its file has it: the glyph of every code point it draws, and its measures as shares of the font size. */
function cutOf(name: string): Cut {
  const bytes = readFileSync(new URL(`../assets/fonts/dejavu-sans-mono/${name}`, import.meta.url))
  const file = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tables = new Map<string, number>()
  for (let table = 0; table < file.getUint16(4); table++) tables.set(bytes.toString('latin1', 12 + 16 * table, 16 + 16 * table), file.getUint32(20 + 16 * table))
  const table = (tag: string): number => tables.get(tag) as number
  const glyphOf = new Map<number, number>()
  for (let sub = 0; sub < file.getUint16(table('cmap') + 2); sub++) {
    const at = table('cmap') + file.getUint32(table('cmap') + 8 + 8 * sub)
    if (file.getUint16(at) === 4) addSegments(file, at, glyphOf)
    if (file.getUint16(at) === 12) addGroups(file, at, glyphOf)
  }
  const unitsPerEm = file.getUint16(table('head') + 18)
  const measured = file.getUint16(table('hhea') + 34)
  // Where a glyph's outline begins in `glyf`: `loca` holds halves in its short form.
  const long = file.getInt16(table('head') + 50) === 1
  const outlineAt = (glyph: number): number => (long ? file.getUint32(table('loca') + 4 * glyph) : 2 * file.getUint16(table('loca') + 2 * glyph))
  return {
    glyphOf,
    // A glyph past the measured ones is as wide as the last of them.
    advanceOf: (glyph) => file.getUint16(table('hmtx') + 4 * Math.min(glyph, measured - 1)) / unitsPerEm,
    lineDistance: (file.getInt16(table('hhea') + 4) - file.getInt16(table('hhea') + 6)) / unitsPerEm,
    typoAscent: file.getInt16(table('OS/2') + 68) / unitsPerEm,
    typoDescent: -file.getInt16(table('OS/2') + 70) / unitsPerEm,
    heightOf: (glyph) => {
      const at = outlineAt(glyph)
      if (outlineAt(glyph + 1) === at) return 0
      return (file.getInt16(table('glyf') + at + 8) - file.getInt16(table('glyf') + at + 4)) / unitsPerEm
    },
  }
}

const CUTS = ['DejaVuSansMono.ttf', 'DejaVuSansMono-Bold.ttf']
const LAST_CODE_POINT = 0x10ffff
/** Every code point `monoCovers` passes, but for the line break, which no font draws. */
const COVERED = Array.from({ length: LAST_CODE_POINT + 1 }, (_, code) => code).filter((code) => code >= 0x20 && monoCovers(String.fromCodePoint(code)))
const hex = (code: number): string => `U+${code.toString(16).toUpperCase().padStart(4, '0')}`

describe('a label in the monospace font', () => {
  it('keeps the spaces before a line and every run of spaces, and drops only the ends of lines and the empty lines at the head and the foot', () => {
    const drawn = monoText('\n┌────┐  \n│ ab │\n    four\n\n')
    expect(drawn.split('\n')).toEqual(['┌────┐', '│ ab │', `${NBSP.repeat(4)}four`])
    expect(monoText('a  b c')).toBe(`a${NBSP.repeat(2)}b c`)
  })

  it('is covered by the font for Latin, box-drawing and block characters, and not for what the font has no sign for', () => {
    expect(monoCovers(`ARCH3D ┌─┐ │█│ └─┘ → é${NBSP}`)).toBe(true)
    expect(monoCovers('日本')).toBe(false)
  })

  it('is not covered for the four signs the font lacks among its punctuation, and still is for their neighbours', () => {
    for (const lacking of [0x2024, 0x2025, 0x2027, 0x2038]) expect(monoCovers(String.fromCodePoint(lacking)), hex(lacking)).toBe(false)
    expect(monoCovers('\u2026\u2039')).toBe(true)
  })

  it('is covered for the euro sign, the trade mark sign, the minus sign and the division slash, which both cuts draw', () => {
    expect(monoCovers('€ ™ − ∕')).toBe(true)
    for (const neighbour of [0x20ab, 0x20ad, 0x2121, 0x2123, 0x2211, 0x2213, 0x2214, 0x2216]) expect(monoCovers(String.fromCodePoint(neighbour)), hex(neighbour)).toBe(false)
  })

  it.each(CUTS)('is covered only where %s has a sign: every code point is asked of the file\'s own table', (name) => {
    const { glyphOf } = cutOf(name)
    expect(COVERED).toContain(0x41)
    expect(COVERED.filter((code) => !glyphOf.has(code)).map(hex)).toEqual([])
  })

  it.each(CUTS)('is one advance wide for every character it covers, as the widths in %s say', (name) => {
    const { glyphOf, advanceOf } = cutOf(name)
    expect([...new Set(COVERED.map((code) => advanceOf(glyphOf.get(code) as number)))]).toEqual([MONO_ADVANCE])
  })
})

describe('the faces of the monospace font that the page declares for the field in which a text is typed', () => {
  const faces = readFileSync(new URL('../assets/fonts/dejavu-sans-mono/mono.css', import.meta.url), 'utf8').split('@font-face').slice(1)
  const share = (ofTheSize: number) => `${Math.round(ofTheSize * 100_000) / 1000}%`

  it.each(CUTS)('stand a line on the typographic ascent and descent of %s, as the scene does: on the taller pair that a page reads by itself the letters stand lower in the field than the scene draws them', (name) => {
    const { typoAscent, typoDescent } = cutOf(name)
    const face = faces.find((one) => one.includes(`'./${name}'`))
    expect(face).toContain(`ascent-override: ${share(typoAscent)};`)
    expect(face).toContain(`descent-override: ${share(typoDescent)};`)
  })
})

describe('a frame of box characters in the monospace font', () => {
  it.each(CUTS)('stands at the font\'s own line distance, which %s says', (name) => {
    expect(cutOf(name).lineDistance).toBe(MONO_LINE_HEIGHT)
  })

  it.each(CUTS)('meets from line to line there: every box-drawing and block character of %s that stands from one line to the next is taller than that distance', (name) => {
    const { glyphOf, heightOf } = cutOf(name)
    const heights = Array.from({ length: 0x25a0 - 0x2500 }, (_, index) => heightOf(glyphOf.get(0x2500 + index) as number))
    // The others stand on a part of their line (a corner, a level line, seven eighths of a block): the tallest is 1.08 font sizes.
    const fromLineToLine = heights.filter((height) => height > 1.1)
    expect(fromLineToLine.length).toBeGreaterThan(50)
    expect(Math.min(...fromLineToLine)).toBeGreaterThan(MONO_LINE_HEIGHT)
  })

  it('is known by its characters: U+2500 to U+259F', () => {
    expect(['┌', 'a│b', '█', '▟', '\u2500', '\u259f'].map(holdsBoxCharacters)).toEqual(Array(6).fill(true))
    expect(['', 'abc → é', '\u24ff', '\u25a0'].map(holdsBoxCharacters)).toEqual(Array(4).fill(false))
  })
})
