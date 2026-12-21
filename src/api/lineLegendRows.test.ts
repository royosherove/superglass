import { describe, expect, it, vi } from 'vitest'
import { INK_DARK } from '../model/colors'
import { meaningReads } from '../model/lineMeaning'
import { lineStylesInUse } from '../model/lineStylesInUse'
import type { LineStyleInUse } from '../model/lineStylesInUse'
import { drawing, wire } from '../model/testing/drawing'
import { withSankeyOf } from '../model/testing/sankeys'
import type { Link } from '../model/testing/sankeys'
import type { ArchDocument, EdgeItem, EdgeStyle } from '../model/types'
import { LEGEND_ROWS_MOST, legendLineSaid, legendSample, legendWords, lineLegendRows } from './lineLegendRows'
import { describeDocument } from './outline'
import { judgeSentArtwork } from './sentArtwork'

// The one function that reads the styles of a drawing, as it is, with its calls counted.
vi.mock('../model/lineStylesInUse', async (original) => {
  const real = await original<typeof import('../model/lineStylesInUse')>()
  return { ...real, lineStylesInUse: vi.fn(real.lineStylesInUse) }
})

const SHAPES = ['vat', 'sieve', 'loom', 'quay']

const RUST = { color: '#a4472c', width: 2, dash: 'dashed', arrowStart: 'none', arrowEnd: 'none' } as const
const SLATE = { ...RUST, color: '#44576b' } as const

/** A connector from vat to sieve that wears `style` over the usual one. */
const line = (id: string, style: Partial<EdgeStyle> = {}): EdgeItem => wire(id, 'vat', 'sieve', '', undefined, style)

/** A connector whose style holds, for some of its words, whatever memory may hold there. */
const lineOf = (id: string, held: Record<string, unknown>): EdgeItem => line(id, held as Partial<EdgeStyle>)

const drawn = (...edges: EdgeItem[]): ArchDocument => drawing(SHAPES, edges)

/** Twelve connectors in four styles: five usual ones, four in rust, two in slate, and one that says who trusts whom. */
const dyeWorks = (): ArchDocument =>
  drawn(
    line('u1'),
    line('r1', RUST),
    line('u2'),
    line('s1', SLATE),
    line('r2', RUST),
    { ...line('t1'), means: 'trusts' },
    line('u3'),
    line('r3', RUST),
    line('u4'),
    line('s2', SLATE),
    line('r4', RUST),
    line('u5'),
  )

/** The one style of a drawing with one connector. */
const styleOf = (edge: EdgeItem): LineStyleInUse => lineStylesInUse(drawn(edge))[0]

const ESCAPE = String.fromCharCode(0x1b)
const HIDDEN = [String.fromCharCode(0x202e), String.fromCharCode(0x200b), String.fromCodePoint(0xe0100)]
/** A text of a hundred thousand units: a line break, a control that a terminal obeys and three marks that nobody sees among its first. */
const LONG = `Zq Pay${ESCAPE}[2J\nown${HIDDEN[0]}line${HIDDEN[1]}${HIDDEN[2]}end `.padEnd(100_000, 'm')

describe('the words of a row of a legend of connectors', () => {
  it('reads twelve connectors in four styles as four rows, the most worn first', () => {
    expect(lineStylesInUse(dyeWorks()).map(legendWords)).toEqual([
      'solid (5 connectors)',
      'dashed, no arrowheads (4 connectors)',
      'dashed, no arrowheads (2 connectors)',
      `${meaningReads('trusts', 'start', 'end')} (1 connector)`,
    ])
  })

  it('says a meaning by the table of meanings, the start first', () => {
    expect(legendWords(styleOf({ ...line('t'), means: 'trusts' }))).toBe('start trusts end (1 connector)')
  })

  it('says a glow after the dash and the heads', () => {
    expect(legendWords(styleOf(line('g', { glow: 0.4 })))).toBe('solid, glows (1 connector)')
    expect(legendWords(styleOf(line('g', { dash: 'dotted', arrowStart: 'bar', glow: 1 })))).toBe('dotted, bar at its start, glows (1 connector)')
    expect(legendWords(styleOf(lineOf('g', { glow: 'bright' })))).toBe('solid (1 connector)')
  })

  it('says every dash and every pair of heads in the words that the outline has for them', () => {
    for (const dash of ['solid', 'dashed', 'dotted'] as const) {
      for (const arrowStart of ['none', 'arrow', 'dot', 'bar'] as const) {
        for (const arrowEnd of ['none', 'arrow', 'dot', 'bar'] as const) {
          // The hyphen stands in no id that the app makes up, so no other row of the outline can hold this one.
          const doc = drawn(line('wq-1', { dash, arrowStart, arrowEnd }))
          const outlined = describeDocument(doc).split('\n').filter((row) => row.includes('wq-1'))
          expect(outlined).toHaveLength(1)
          const words = legendWords(lineStylesInUse(doc)[0]).replace(' (1 connector)', '')
          if (words === 'solid') {
            expect([dash, arrowStart, arrowEnd]).toEqual(['solid', 'none', 'arrow'])
            expect(outlined[0]).not.toMatch(/dashed|dotted|arrow|at its|at both/)
          } else {
            for (const word of words.split(', ')) expect(outlined[0]).toContain(word)
            expect(words.includes(dash)).toBe(dash !== 'solid')
          }
        }
      }
    }
  })

  it('reads a dash that is no dash as solid and a head that is no head as none', () => {
    expect(legendWords(styleOf(lineOf('x', { dash: 'wavy' })))).toBe('solid (1 connector)')
    expect(legendWords(styleOf(lineOf('x', { dash: ['dashed'], arrowEnd: 'claw' })))).toBe('no arrowheads (1 connector)')
    expect(legendWords(styleOf(lineOf('x', { arrowStart: LONG, arrowEnd: 7 })))).toBe('no arrowheads (1 connector)')
  })
})

describe('the line of a row for an agent', () => {
  it('holds the words of the row, then the colour and the width', () => {
    expect(lineStylesInUse(dyeWorks()).map(legendLineSaid)).toEqual([
      'solid (5 connectors), colour auto, width 2.5',
      'dashed, no arrowheads (4 connectors), colour #a4472c, width 2',
      'dashed, no arrowheads (2 connectors), colour #44576b, width 2',
      'start trusts end (1 connector), solid, colour auto, width 2.5',
    ])
  })

  it('says a colour in any spelling in six small digits and a width to two decimals', () => {
    expect(legendLineSaid(styleOf(line('c', { color: '#ABC', width: 1.23456 })))).toBe('solid (1 connector), colour #aabbcc, width 1.23')
  })

  it('says a colour or a width that is no colour and no number as any value is shown', () => {
    expect(legendLineSaid(styleOf(lineOf('c', { color: 'moss', width: '4' })))).toBe('solid (1 connector), colour "moss", width "4"')
    expect(legendLineSaid(styleOf(lineOf('c', { color: ['#aabbcc'], width: Number.NaN })))).toBe('solid (1 connector), colour a list, width NaN')
    expect(legendLineSaid(styleOf(lineOf('c', { color: undefined, width: null })))).toBe('solid (1 connector), colour nothing, width null')
  })

  it.each(['color', 'width'])('says a %s of a hundred thousand letters short, on one line and in letters alone', (word) => {
    const said = legendLineSaid(styleOf(lineOf('c', { [word]: LONG })))
    expect(said.length).toBeLessThan(200)
    expect(said).not.toContain(ESCAPE)
    expect(said).not.toMatch(/[\n\r]/)
    for (const mark of HIDDEN) expect(said).not.toContain(mark)
    expect(said).toContain('Zq Pay')
    expect(said.match(/m+/g)?.every((run) => run.length <= 60) ?? true).toBe(true)
  })
})

/** The sample of the one style of a drawing with one connector. */
const sampleOf = (held: Record<string, unknown> = {}): string => legendSample(styleOf(lineOf('k', held)))

const DASH_WORDS = ['solid', 'dashed', 'dotted'] as const
const HEAD_WORDS = ['none', 'arrow', 'dot', 'bar'] as const
/** Every dash with every pair of heads: forty-eight styles. */
const EVERY_LOOK = DASH_WORDS.flatMap((dash) => HEAD_WORDS.flatMap((arrowStart) => HEAD_WORDS.map((arrowEnd) => ({ dash, arrowStart, arrowEnd }))))

/** The elements of a sample, each as its tag and what it says, where the picture is a root of the one size with plain elements; else nothing. */
function elementsOf(sample: string): { tag: string; says: Record<string, string> }[] | null {
  const whole = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 64 16">\n((?: {2}<[a-z]+ [^<>]*\/>\n)+)<\/svg>\n$/.exec(sample)
  if (!whole) return null
  return whole[1]
    .trimEnd()
    .split('\n')
    .map((row) => {
      const [, tag, rest] = /^ {2}<([a-z]+) (.*)\/>$/.exec(row)!
      return { tag, says: Object.fromEntries([...rest.matchAll(/([a-z0-9-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value])) }
    })
}

/** What an element of a sample may say: a number or a row of numbers for its place, and for the rest a word of the format or a colour in six small digits. */
const PLACES = ['x1', 'y1', 'x2', 'y2', 'points', 'cx', 'cy', 'r', 'stroke-width']
const WORDS: Record<string, RegExp> = { fill: /^none$/, stroke: /^#[0-9a-f]{6}$/, 'stroke-linecap': /^(butt|round)$/, 'stroke-linejoin': /^round$/, 'data-line': /^canvas$/ }

function onlyTheFormat(sample: string): boolean {
  const elements = elementsOf(sample)
  if (!elements) return false
  return elements.every(
    ({ tag, says }) => ['line', 'polyline', 'circle'].includes(tag) && Object.entries(says).every(([name, value]) => (PLACES.includes(name) ? /^[0-9]+(\.[0-9]+)?( [0-9]+(\.[0-9]+)?)*$/.test(value) : (WORDS[name]?.test(value) ?? false))),
  )
}

/** The widths of the strokes of a sample. */
const widthsOf = (sample: string): number[] => (elementsOf(sample) ?? []).map(({ says }) => Number(says['stroke-width']))

describe('the sample of a row of a legend of connectors', () => {
  it('draws each style of twelve connectors in one size, and two styles that differ in colour alone as two pictures', () => {
    const styles = lineStylesInUse(dyeWorks())
    const samples = styles.map(legendSample)
    expect(samples.map(onlyTheFormat)).toEqual([true, true, true, true])
    expect(legendWords(styles[1]).replace('4', '2')).toBe(legendWords(styles[2]))
    expect(samples[1]).not.toBe(samples[2])
    expect(samples[1].replaceAll('#a4472c', '#44576b')).toBe(samples[2])
    // The style that says a meaning wears the usual look, and is drawn as the usual one.
    expect(samples[3]).toBe(samples[0])
  })

  it('is kept to the letter by the judge of a sent picture, with no warning, for every dash and every pair of heads', () => {
    for (const color of ['#2f6f4e', 'auto']) {
      const samples = EVERY_LOOK.map((look) => sampleOf({ ...look, color }))
      for (const sample of samples) {
        expect(onlyTheFormat(sample)).toBe(true)
        expect(judgeSentArtwork(sample)).toEqual({ artSvg: sample, warnings: [] })
      }
      expect(new Set(samples).size).toBe(EVERY_LOOK.length)
    }
  })

  it('draws a solid line as one stroke, a dashed one as four and a dotted one as eleven dots at the usual width, and each head as one element more', () => {
    const count = (held: Record<string, unknown>) => elementsOf(sampleOf({ arrowEnd: 'none', ...held }))?.length
    expect([count({}), count({ dash: 'dashed' }), count({ dash: 'dotted' })]).toEqual([1, 4, 11])
    expect([count({ arrowEnd: 'arrow' }), count({ arrowStart: 'dot', arrowEnd: 'bar' })]).toEqual([2, 3])
    expect(elementsOf(sampleOf({ arrowStart: 'arrow', arrowEnd: 'dot' }))?.map(({ tag }) => tag)).toEqual(['line', 'polyline', 'circle'])
  })

  it.each([1, 2, 2.5, 3.3, 5])('draws the dashes of a line of width %s about three widths long, from end to end, with gaps three quarters as long', (width) => {
    const strokes = elementsOf(sampleOf({ width, dash: 'dashed', arrowEnd: 'none' }))!.map(({ tag, says }) => ({ tag, from: Number(says.x1), to: Number(says.x2), wide: Number(says['stroke-width']) }))
    expect(strokes.every(({ tag, wide }) => tag === 'line' && wide === width)).toBe(true)
    expect([strokes[0].from, strokes.at(-1)!.to]).toEqual([6, 58])
    const long = strokes[0].to - strokes[0].from
    expect(long / width).toBeGreaterThan(2.4)
    expect(long / width).toBeLessThan(4.2)
    strokes.forEach(({ from, to }, at) => {
      expect(to - from).toBeCloseTo(long, 2)
      if (at > 0) expect(from - strokes[at - 1].to).toBeCloseTo(long * 0.75, 2)
    })
  })

  it.each([1, 2, 2.5, 3.3, 5])('draws the dots of a line of width %s round and as wide as the line, from end to end, about two widths apart', (width) => {
    const dots = elementsOf(sampleOf({ width, dash: 'dotted', arrowEnd: 'none' }))!.map(({ tag, says }) => ({ tag, at: Number(says.cx), reach: Number(says.r) + Number(says['stroke-width']) / 2, hole: Number(says.r) - Number(says['stroke-width']) / 2 }))
    expect(dots.every(({ tag, reach, hole }) => tag === 'circle' && Math.abs(reach - width / 2) < 0.002 && Math.abs(hole) < 0.002)).toBe(true)
    expect([dots[0].at, dots.at(-1)!.at]).toEqual([6, 58])
    const apart = dots[1].at - dots[0].at
    expect(apart / width).toBeGreaterThan(1.8)
    expect(apart / width).toBeLessThanOrEqual(2.21)
    dots.forEach(({ at }, n) => expect(at).toBeCloseTo(6 + (n * 52) / (dots.length - 1), 2))
  })

  it('draws a colour of six digits in that colour, in small digits, and marks no stroke for the ink of the canvas', () => {
    for (const color of ['#2F6F4E', '#2f6f4e']) {
      const elements = elementsOf(sampleOf({ color, arrowStart: 'dot' }))!
      expect(elements.map(({ says }) => says.stroke)).toEqual(['#2f6f4e', '#2f6f4e', '#2f6f4e'])
      expect(elements.some(({ says }) => 'data-line' in says)).toBe(false)
    }
    expect(sampleOf({ color: '#ABC' })).toBe(sampleOf({ color: '#aabbcc' }))
  })

  it('draws the colour auto as strokes alone in the dark ink, each marked for the ink of the canvas', () => {
    for (const look of EVERY_LOOK) {
      const elements = elementsOf(sampleOf({ ...look, color: 'auto' }))!
      expect(elements.every(({ says }) => says.fill === 'none' && says.stroke === INK_DARK && says['data-line'] === 'canvas')).toBe(true)
    }
  })

  it.each([
    ['a name', 'crimson'],
    ['a text with a bracket and a quote', `">${String.fromCharCode(60)}script x='`],
    ['a number', 7],
    ['a list', ['#aabbcc']],
    ['nothing', undefined],
    ['a hundred thousand letters', LONG],
  ])('draws a colour that is %s as the colour auto: no letter of the value stands in the picture', (_, color) => {
    expect(sampleOf({ color, dash: 'dashed', arrowStart: 'dot' })).toBe(sampleOf({ color: 'auto', dash: 'dashed', arrowStart: 'dot' }))
  })

  it('draws a width within its bound, whatever stands for it', () => {
    const drawn = (width: unknown) => [...new Set(widthsOf(sampleOf({ width, arrowEnd: 'none' })))]
    expect([drawn(1), drawn(2.5), drawn(3.14159), drawn(5)]).toEqual([[1], [2.5], [3.142], [5]])
    expect([drawn(1e308), drawn(Number.POSITIVE_INFINITY), drawn(11)]).toEqual([[5], [5], [5]])
    expect([drawn(-0), drawn(0), drawn(-40), drawn(Number.NEGATIVE_INFINITY)]).toEqual([[1], [1], [1], [1]])
    expect([drawn(Number.NaN), drawn('4'), drawn(LONG), drawn(undefined), drawn([3])]).toEqual([[2.5], [2.5], [2.5], [2.5], [2.5]])
    for (const width of [1e308, -0, Number.NaN, LONG, 0.001, 4.9999]) {
      for (const look of EVERY_LOOK) {
        const sample = sampleOf({ ...look, width })
        expect(judgeSentArtwork(sample)).toEqual({ artSvg: sample, warnings: [] })
        expect(widthsOf(sample).every((drawnWidth) => drawnWidth >= 0.5 && drawnWidth <= 8)).toBe(true)
      }
    }
  })

  it('draws a dash that is no dash as a solid line and a head that is no head as none', () => {
    expect(sampleOf({ dash: 'wavy', arrowStart: LONG, arrowEnd: 7 })).toBe(sampleOf({ dash: 'solid', arrowStart: 'none', arrowEnd: 'none' }))
    expect(sampleOf({ dash: ['dashed'], arrowEnd: { arrow: true } })).toBe(sampleOf({ arrowEnd: 'none' }))
  })

  it('does not draw a glow', () => {
    expect(sampleOf({ glow: 0.8, dash: 'dotted' })).toBe(sampleOf({ dash: 'dotted' }))
  })
})

describe('the line for an agent of a style that says a meaning', () => {
  it('adds the dash and the heads to the meaning, and leaves the words of the row the meaning alone', () => {
    const style = styleOf({ ...line('t', { dash: 'dashed', arrowStart: 'bar' }), means: 'trusts' })
    expect(legendWords(style)).toBe('start trusts end (1 connector)')
    expect(legendLineSaid(style)).toBe('start trusts end (1 connector), dashed, bar at its start, colour auto, width 2.5')
    expect(legendLineSaid(styleOf({ ...line('t', { glow: 0.4 }), means: 'trusts' }))).toBe('start trusts end (1 connector), solid, glows, colour auto, width 2.5, glow 0.4')
  })

  it('says how strongly a style glows, with or without a meaning', () => {
    expect(legendLineSaid(styleOf(line('g', { glow: 0.8, dash: 'dotted' })))).toBe('dotted, glows (1 connector), colour auto, width 2.5, glow 0.8')
    expect(legendLineSaid(styleOf(lineOf('g', { glow: LONG })))).toBe('solid (1 connector), colour auto, width 2.5')
  })

  it('gives no two styles of one drawing the same line: every dash, pair of heads, colour, width and glow, with a meaning and without', () => {
    const edges: EdgeItem[] = []
    for (const look of EVERY_LOOK) {
      for (const color of ['auto', '#44576b']) {
        for (const width of [2, 3.5]) {
          for (const glow of [undefined, 0.4, 0.8]) {
            for (const means of [undefined, 'trusts'] as const) {
              const edge = line(`e${edges.length}`, { ...look, color, width, ...(glow === undefined ? {} : { glow }) })
              edges.push(means ? { ...edge, means } : edge)
            }
          }
        }
      }
    }
    const styles = lineStylesInUse(drawn(...edges))
    expect(styles).toHaveLength(48 * 2 * 2 * 3 * 2)
    expect(new Set(styles.map(legendLineSaid)).size).toBe(styles.length)
  })
})

/** What a tannery takes in and where it goes: four amounts, drawn as a Sankey. */
const TANNERY: readonly Link[] = [
  ['Hides', 'Drum', 80],
  ['Bark', 'Drum', 20],
  ['Drum', 'Leather', 65],
  ['Drum', 'Offcuts', 35],
]

/** A drawing of `count` connectors, each in a style of its own: the widths differ. */
const everyOneItsOwn = (count: number): ArchDocument => drawn(...Array.from({ length: count }, (_, at) => line(`w${at}`, { width: 1 + at / 1000 })))

function frozenWhole<T>(value: T): T {
  if (typeof value === 'object' && value !== null) Object.values(Object.freeze(value)).forEach(frozenWhole)
  return value
}

describe('the rows of a legend of connectors', () => {
  it('gives each style in use its words, its line for an agent, its sample and its count, in the order of the styles', () => {
    const styles = lineStylesInUse(dyeWorks())
    const legend = lineLegendRows(dyeWorks())
    expect(legend.unlisted).toBe(0)
    expect(legend.rows.map((row) => row.count)).toEqual([5, 4, 2, 1])
    expect(legend.rows).toEqual(styles.map((style) => ({ words: legendWords(style), said: legendLineSaid(style), sample: legendSample(style), count: style.count })))
  })

  it('lists thirty styles at the most, the most worn, and says how many it does not list', () => {
    expect(LEGEND_ROWS_MOST).toBe(30)
    expect(lineLegendRows(everyOneItsOwn(30))).toMatchObject({ unlisted: 0, rows: { length: 30 } })
    // Thirty-one styles, of which the last that the drawing meets is worn twice: it is listed first, and the last of the others is not listed.
    const doc = everyOneItsOwn(31)
    doc.edges.twin = line('twin', { width: 1 + 30 / 1000 })
    const legend = lineLegendRows(doc)
    expect(legend.unlisted).toBe(1)
    expect(legend.rows).toHaveLength(30)
    expect(legend.rows[0]).toMatchObject({ count: 2, said: 'solid (2 connectors), colour auto, width 1.03' })
    expect(legend.rows.slice(1).map((row) => row.count)).toEqual(Array.from({ length: 29 }, () => 1))
    expect(legend.rows[29].sample).toBe(legendSample(styleOf(line('k', { width: 1 + 28 / 1000 }))))
  })

  it('reads the styles of twenty thousand connectors once, whatever the drawing holds', () => {
    const doc = everyOneItsOwn(20_000)
    vi.mocked(lineStylesInUse).mockClear()
    const legend = lineLegendRows(doc)
    expect(lineStylesInUse).toHaveBeenCalledTimes(1)
    expect(legend.rows).toHaveLength(30)
    expect(legend.unlisted).toBe(19_970)
  })

  it('has no row and nothing not listed where no connector wears a style', () => {
    const NOTHING = { rows: [], unlisted: 0 }
    expect(lineLegendRows(drawn())).toEqual(NOTHING)
    expect(lineLegendRows(withSankeyOf(drawn(), TANNERY))).toEqual(NOTHING)
    expect(lineLegendRows({ ...drawn(line('gone')), edges: undefined } as unknown as ArchDocument)).toEqual(NOTHING)
    // Beside a Sankey the connectors that are no bands are listed alone.
    expect(lineLegendRows(withSankeyOf(drawn(line('own')), TANNERY)).rows.map((row) => row.words)).toEqual(['solid (1 connector)'])
  })

  it('changes nothing of a frozen drawing and gives the same rows and pictures to the letter twice', () => {
    const doc = frozenWhole(withSankeyOf(dyeWorks(), TANNERY))
    const before = JSON.stringify(doc)
    const first = lineLegendRows(doc)
    const second = lineLegendRows(doc)
    expect(JSON.stringify(doc)).toBe(before)
    expect(first.rows).toHaveLength(4)
    expect(second).toEqual(first)
    expect(JSON.stringify(second)).toBe(JSON.stringify(first))
  })
})
