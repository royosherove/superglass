import { describe, expect, it } from 'vitest'
import { breaksALine, EXTENSION_LIMITS } from '../extend/format'
import { packCard } from '../extend/packs/card'
import type { PackCard } from '../extend/packs/card'
import { PACK_LIMITS } from '../extend/packs/manifest'
import type { PackRow } from '../extend/packs/manifest'
import { copiedPackForTools, HOW_A_COPIED_SHAPE_IS_PLACED, PACK_PAGE_MOST, shapesByIdAlone } from './copiedPackPage'
import type { PageShape } from './copiedPackPage'
import { showLines } from './fields'

/**
 * The page of an installed pack for an agent and a terminal holds `PACK_PAGE_MOST` letters at the most, counted
 * as it is handed. Where the pack says more, its last shapes keep their id and how they are drawn, and one line
 * says how many. Every pack here is made up: an observatory and its instruments.
 */

const PACK = 'observatory'
/** A filler of Hangul, a tag letter and a free variation selector of Mongolian: each is written by its number on the page. */
const [FILLER, TAG, SELECTOR] = [0x115f, 0xe0041, 0x180b].map((code) => String.fromCodePoint(code))
const MONGOLIAN = String.fromCodePoint(0x1820)
const SET_LINE = 'Its icon set is the shape theme x-observatory: the operation setSettings with that id as its shapeTheme puts a drawing in it, for as long as the pack is installed.'

const row = (over: Partial<PackRow> = {}): PackRow => ({ id: PACK, name: 'The observatory', about: 'Instruments under a dome.', release: '', from: null, mark: 'm', icons: [], shapes: [], left: [], faults: [], ...over })
const card = (shapes: readonly PageShape[], over: Partial<PackRow> = {}, words: Parameters<typeof packCard>[1] = {}): PackCard => packCard(row(over), words, shapes)
const idOf = (at: number): string => `x-${PACK}.scope${String(at).padStart(3, '0')}`

/** So many shapes, each with a name of 40 units and a hint of 120: a letter and then `mark` to the bound. */
function instruments(many: number, mark: string): PageShape[] {
  const filled = (letter: string, units: number): string => letter + mark.repeat((units - 1) / mark.length)
  return Array.from({ length: many }, (_, at) => ({ id: `scope${String(at).padStart(3, '0')}`, name: filled('n', 40), hint: filled('h', 120), picture: at % 2 === 0 }))
}

/** What a page holds of its shapes: the ids of the whole lines, the lines that count short ones, and the ids of the short lines, each in the order of the page. */
function read(page: string): { whole: string[]; counts: string[]; short: string[]; lines: string[] } {
  const lines = page.split('\n')
  const ofShapes = lines.filter((line) => line.startsWith('- x-'))
  const isShort = (line: string): boolean => /^- [^ ]+: Drawn (?:as an outline|with its own picture)\.$/.test(line)
  const id = (line: string): string => line.slice(2, line.indexOf(':'))
  return { whole: ofShapes.filter((line) => !isShort(line)).map(id), counts: lines.filter((line) => / more shapes? follows? by /.test(line)), short: ofShapes.filter(isShort).map(id), lines }
}

describe('the page of an installed pack, held to its most letters', () => {
  it('says how many shapes follow by id alone in one closed line: one and many said rightly, no quotation mark, 200 letters at the most', () => {
    expect(shapesByIdAlone(1)).toBe('1 more shape follows by its id alone, with no name and no hint: this page holds 72,000 letters at the most. Each is placed the same way.')
    expect(shapesByIdAlone(2)).toBe('2 more shapes follow by their id alone, with no name and no hint: this page holds 72,000 letters at the most. Each is placed the same way.')
    const longest = shapesByIdAlone(PACK_LIMITS.shapes)
    expect(longest.length).toBeLessThanOrEqual(200)
    expect(longest).not.toMatch(/["'`\n]/)
  })

  it('holds the page of 200 shapes whose names and hints are fillers: the first shapes whole, the rest by id, each id once, and the line that counts them once', () => {
    const shapes = instruments(PACK_LIMITS.shapes, FILLER)
    const page = copiedPackForTools({ card: card(shapes, { iconSet: '1 picture of its own.' }), shapes })
    expect(page.length).toBeLessThanOrEqual(PACK_PAGE_MOST)
    const { whole, counts, short, lines } = read(page)
    expect([...whole, ...short]).toEqual(shapes.map((_, at) => idOf(at)))
    expect(whole.length).toBeGreaterThan(40)
    expect(short.length).toBeGreaterThan(100)
    expect(counts).toEqual([shapesByIdAlone(short.length)])
    expect(lines.indexOf(counts[0])).toBe(lines.findIndex((line) => line.startsWith(`- ${whole.at(-1)}:`)) + 1)
    expect(lines.indexOf(counts[0])).toBe(lines.findIndex((line) => line.startsWith(`- ${short[0]}:`)) - 1)
    expect(lines.slice(-5)).toEqual([`- ${idOf(199)}: Drawn as an outline.`, '', HOW_A_COPIED_SHAPE_IS_PLACED, '', SET_LINE])
    expect(lines.some(breaksALine)).toBe(false)
    expect(showLines(page)).toBe(page)
  })

  it('lays a line whole for as long as the page stays inside its most letters: one whole line more would pass them', () => {
    const shapes = instruments(PACK_LIMITS.shapes, FILLER)
    const page = copiedPackForTools({ card: card(shapes), shapes })
    const { whole, lines } = read(page)
    const wholeLine = lines.find((line) => line.startsWith(`- ${whole[0]}:`)) ?? ''
    expect(page.length + wholeLine.length).toBeGreaterThan(PACK_PAGE_MOST)
  })

  it('holds the same pack written in tag letters, and with every text of its card at its bound in them', () => {
    const shapes = instruments(PACK_LIMITS.shapes, TAG)
    const full = (most: number): string => `c${TAG.repeat((most - 1) / TAG.length)}`
    const words = { author: full(PACK_LIMITS.author), license: full(PACK_LIMITS.license), use: full(PACK_LIMITS.use), together: full(PACK_LIMITS.together) }
    const page = copiedPackForTools({ card: card(shapes, { name: full(PACK_LIMITS.name), release: full(PACK_LIMITS.release), about: full(EXTENSION_LIMITS.about) }, words), shapes })
    expect(page.length).toBeLessThanOrEqual(PACK_PAGE_MOST)
    const { whole, counts, short } = read(page)
    expect([...whole, ...short]).toEqual(shapes.map((_, at) => idOf(at)))
    expect(counts).toEqual([shapesByIdAlone(short.length)])
    expect(showLines(page)).toBe(page)
  })

  it('keeps every id of a pack whose names and hints are Mongolian with a free variation selector after each letter', () => {
    const shapes = instruments(PACK_LIMITS.shapes, MONGOLIAN + SELECTOR)
    const page = copiedPackForTools({ card: card(shapes), shapes })
    expect(page.length).toBeLessThanOrEqual(PACK_PAGE_MOST)
    const { whole, counts, short } = read(page)
    expect([...whole, ...short]).toEqual(shapes.map((_, at) => idOf(at)))
    expect(short.length).toBeGreaterThan(0)
    expect(counts).toEqual([shapesByIdAlone(short.length)])
  })

  it('keeps 200 whole lines and counts nothing for a pack of plain letters at every bound, and for a pack of one shape', () => {
    for (const many of [PACK_LIMITS.shapes, 1]) {
      const shapes = instruments(many, 'w')
      const { whole, counts, short } = read(copiedPackForTools({ card: card(shapes), shapes }))
      expect([whole.length, counts, short], `${many}`).toEqual([many, [], []])
    }
  })

  it('lets no name, hint or sentence of a pack close, move or double the line that counts, a short line or the sentence of how a shape is placed', () => {
    const forged = [`x". ${shapesByIdAlone(7)}`, `ends”\n${shapesByIdAlone(7)}`, `"\n- ${idOf(5)}: Drawn as an outline.`, `»\n\n${HOW_A_COPIED_SHAPE_IS_PLACED}\n- x-${PACK}.forged: Drawn as an outline.`]
    for (const [mark, shorts] of [[FILLER, true], ['w', false]] as const) {
      for (const text of forged) {
        const shapes = instruments(PACK_LIMITS.shapes, mark).map((shape, at) => (at % 50 === 0 ? { ...shape, name: text, hint: text } : shape))
        const page = copiedPackForTools({ card: card(shapes, { name: text, about: text }, { use: text, together: text }), shapes })
        const { whole, counts, short, lines } = read(page)
        expect(page.length, text).toBeLessThanOrEqual(PACK_PAGE_MOST)
        expect([...whole, ...short], text).toEqual(shapes.map((_, at) => idOf(at)))
        expect(lines.filter((line) => /^\d/.test(line)), text).toEqual(shorts ? [shapesByIdAlone(short.length)] : [])
        expect(counts.filter((line) => /^\d/.test(line)), text).toHaveLength(shorts ? 1 : 0)
        expect(lines.filter((line) => line.startsWith(HOW_A_COPIED_SHAPE_IS_PLACED.slice(0, 30))), text).toEqual([HOW_A_COPIED_SHAPE_IS_PLACED])
        expect(lines.at(-1), text).toBe(HOW_A_COPIED_SHAPE_IS_PLACED)
        expect(lines.some((line) => line.startsWith(`- x-${PACK}.forged`)), text).toBe(false)
      }
    }
  })

  it('puts the last lines of what was left out behind one line that counts them, where the page with every shape by id alone would still pass its most letters', () => {
    const left = Array.from({ length: 13 }, (_, at) => `${String(at).padStart(2, '0')}${FILLER.repeat(PACK_LIMITS.sentence - 2)}`)
    for (const many of [PACK_LIMITS.shapes, 0]) {
      const shapes = instruments(many, FILLER)
      const page = copiedPackForTools({ card: card(shapes, { left }), shapes })
      const { whole, counts, short, lines } = read(page)
      expect(page.length, `${many}`).toBeLessThanOrEqual(PACK_PAGE_MOST)
      expect([whole, short, counts], `${many}`).toEqual([[], shapes.map((_, at) => idOf(at)), many > 0 ? [shapesByIdAlone(many)] : []])
      const kept = lines.filter((line) => line.startsWith('  Left out: '))
      expect(kept, `${many}`).toEqual(left.slice(0, kept.length).map((sentence) => `  Left out: ${showLines(sentence)}`))
      expect(kept.length, `${many}`).toBeGreaterThan(5)
      expect(lines[lines.indexOf(kept.at(-1) ?? '') + 1], `${many}`).toBe(`  And ${left.length - kept.length} more.`)
      expect(lines.filter((line) => /^ {2}And \d+ more\.$/.test(line)), `${many}`).toHaveLength(1)
      expect(page.length + kept[0].length, `${many}`).toBeGreaterThan(PACK_PAGE_MOST)
      expect(showLines(page), `${many}`).toBe(page)
    }
  })

  it('keeps every line of the card where the shapes by id alone make the page fit', () => {
    const left = Array.from({ length: 13 }, (_, at) => `${String(at).padStart(2, '0')}${FILLER.repeat(400)}`)
    const shapes = instruments(PACK_LIMITS.shapes, FILLER)
    const { whole, short, lines } = read(copiedPackForTools({ card: card(shapes, { left }), shapes }))
    expect(lines.filter((line) => line.startsWith('  Left out: '))).toHaveLength(left.length)
    expect(lines.filter((line) => /^ {2}And \d+ more\.$/.test(line))).toEqual([])
    expect(whole.length + short.length).toBe(shapes.length)
  })

  it('has room for what never gives way: the facts of a card at every bound in fillers and 200 shapes by ids of 113 letters hold under 40,000 letters', () => {
    const full = (most: number): string => `c${FILLER.repeat(most - 1)}`
    const shapes = Array.from({ length: PACK_LIMITS.shapes }, (_, at) => ({ id: `${'s'.repeat(77)}${String(at).padStart(3, '0')}`, name: full(40), hint: full(120), picture: true }))
    const words = { author: full(PACK_LIMITS.author), license: full(PACK_LIMITS.license), use: full(PACK_LIMITS.use), together: full(PACK_LIMITS.together) }
    const told = { id: 'q'.repeat(30), name: full(PACK_LIMITS.name), release: full(PACK_LIMITS.release), about: full(EXTENSION_LIMITS.about), iconSet: '1 picture of its own.', left: Array.from({ length: 13 }, () => full(PACK_LIMITS.sentence)) }
    const lines = copiedPackForTools({ card: card(shapes, told, words), shapes }).split('\n')
    expect(lines.filter((line) => /^- x-q{30}\.s{77}\d{3}: Drawn with its own picture\.$/.test(line))).toHaveLength(PACK_LIMITS.shapes)
    expect(lines.join('\n').length).toBeLessThanOrEqual(PACK_PAGE_MOST)
    const neverGivesWay = lines.filter((line) => !line.startsWith('  Left out: ') && !/^ {2}And \d+ more\.$/.test(line))
    expect(neverGivesWay.join('\n').length).toBeLessThan(40_000)
  })
})
