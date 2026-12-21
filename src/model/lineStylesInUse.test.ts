import { describe, expect, it } from 'vitest'
import { createLayer, createNode, DEFAULT_EDGE_STYLE } from './defaults'
import { LINE_MEANINGS } from './lineMeaning'
import { lineStylesInUse } from './lineStylesInUse'
import { drawing, wire } from './testing/drawing'
import { withSankeyOf } from './testing/sankeys'
import type { Link } from './testing/sankeys'
import type { ArchDocument, EdgeItem, EdgeStyle } from './types'

const SHAPES = ['kiln', 'press', 'dock', 'yard']

const GREEN = { color: '#2f6f4e', width: 2, dash: 'solid', arrowStart: 'none', arrowEnd: 'arrow' } as const
const TEAL = { color: '#1c7c8c', width: 2, dash: 'dotted', arrowStart: 'dot', arrowEnd: 'arrow' } as const
const WIDE = { color: 'auto', width: 6, dash: 'dashed', arrowStart: 'none', arrowEnd: 'bar', glow: 0.4 } as const

/** A connector from kiln to press that wears `style` over the usual one. */
const line = (id: string, style: Partial<EdgeStyle> = GREEN): EdgeItem => wire(id, 'kiln', 'press', '', undefined, style)

/** A drawing of the four shapes with these connectors, in this order. */
const drawn = (...edges: EdgeItem[]): ArchDocument => drawing(SHAPES, edges)

/** The answer for two connectors, `one` and `two`, of which the second is changed. */
const ofTwo = (change: (edge: EdgeItem) => EdgeItem) => lineStylesInUse(drawn(line('one'), change(line('two'))))

const ONE_ROW_OF_TWO = [{ ...GREEN, count: 2, ids: ['one', 'two'] }]

/** What a clay works takes in and where it goes: five amounts. */
const CLAY: readonly Link[] = [
  ['Pit', 'Mill', 70],
  ['Reclaim', 'Mill', 30],
  ['Mill', 'Tiles', 55],
  ['Mill', 'Bricks', 35],
  ['Mill', 'Waste', 10],
]
const CLAY_BANDS = ['e-Pit-Mill', 'e-Reclaim-Mill', 'e-Mill-Tiles', 'e-Mill-Bricks', 'e-Mill-Waste']

/** The row of the connectors that wear the usual style. */
const usualRow = (ids: string[]) => {
  const { color, width, dash, arrowStart, arrowEnd } = DEFAULT_EDGE_STYLE
  return { color, width, dash, arrowStart, arrowEnd, count: ids.length, ids }
}

/** Four connectors in green beside the clay works as a Sankey. */
const clayWorks = (): ArchDocument => withSankeyOf(drawn(line('g1'), line('g2'), line('g3'), line('g4')), CLAY)

function frozenWhole<T>(value: T): T {
  if (typeof value === 'object' && value !== null) Object.values(Object.freeze(value)).forEach(frozenWhole)
  return value
}

/** Numbers from 0 up to 1 that are the same at every run. */
function seeded(seed: number): () => number {
  let state = seed
  return () => (state = (state * 48271) % 2147483647) / 2147483647
}

/** For each word of a style, values that memory may hold, each beside what the function should take it for. */
const POOLS = {
  color: [['auto', 'auto'], ['#abc', 'aabbcc'], ['#AABBCC', 'aabbcc'], ['#aabbcd', 'aabbcd'], ['moss', 'moss']],
  width: [[1, 1], [11, 11], [2.5, 2.5], ['1', 'text 1']],
  dash: [['solid', 'solid'], ['1solid', '1solid'], ['solid none', 'solid none']],
  arrowStart: [['none', 'none'], ['arrow', 'arrow'], ['none arrow', 'none arrow']],
  arrowEnd: [['arrow', 'arrow'], ['arrow arrow', 'arrow arrow'], ['bar', 'bar']],
  glow: [[undefined, 'none'], [0, 'none'], [0.2, 0.2], [0.5, 0.5]],
  means: [[undefined, 'none'], ['trusts', 'trusts'], ['toString', 'none']],
} as const
type Word = keyof typeof POOLS
const WORDS = Object.keys(POOLS) as Word[]

describe('the styles of connector that a diagram uses', () => {
  it('gives a row for each style with its count and its ids: most connectors first, a tie in the order of the diagram', () => {
    const doc = drawn(
      line('t1', TEAL), line('g1'), line('w1', WIDE), line('g2'), line('t2', TEAL), line('g3'),
      line('w2', WIDE), line('g4'), line('t3', TEAL), line('g5'), line('w3', WIDE), line('g6'),
    )
    expect(lineStylesInUse(doc)).toEqual([
      { ...GREEN, count: 6, ids: ['g1', 'g2', 'g3', 'g4', 'g5', 'g6'] },
      { ...TEAL, count: 3, ids: ['t1', 't2', 't3'] },
      { ...WIDE, count: 3, ids: ['w1', 'w2', 'w3'] },
    ])
  })

  it.each([
    ['color', '#aa3311'],
    ['width', 4],
    ['dash', 'dashed'],
    ['arrowStart', 'bar'],
    ['arrowEnd', 'none'],
    ['glow', 0.5],
  ] as const)('two connectors that differ in %s alone are two styles', (word, value) => {
    expect(ofTwo((edge) => ({ ...edge, style: { ...edge.style, [word]: value } }))).toEqual([
      { ...GREEN, count: 1, ids: ['one'] },
      { ...GREEN, [word]: value, count: 1, ids: ['two'] },
    ])
  })

  it('takes a glow of nought for no glow', () => {
    expect(ofTwo((edge) => ({ ...edge, style: { ...edge.style, glow: 0 } }))).toEqual(ONE_ROW_OF_TWO)
  })

  it.each<[string, (edge: EdgeItem) => EdgeItem]>([
    ['opacity', (edge) => ({ ...edge, style: { ...edge.style, opacity: 0.3 } })],
    ['the size of its text', (edge) => ({ ...edge, style: { ...edge.style, fontSize: 20 } })],
    ['the colour of its text', (edge) => ({ ...edge, style: { ...edge.style, textColor: '#112233' } })],
    ['the plate under its text', (edge) => ({ ...edge, style: { ...edge.style, textBackground: '#445566' } })],
    ['the colour it was drawn in', (edge) => ({ ...edge, style: { ...edge.style, colorDrawn: '#778899' } })],
    ['a property of the style that this build does not know', (edge) => ({ ...edge, style: { ...edge.style, shimmer: 'slow' } as EdgeStyle })],
    ['the kind of line', (edge) => ({ ...edge, routing: 'curved' })],
    ['its text', (edge) => ({ ...edge, label: 'fired ware' })],
    ['its bend points', (edge) => ({ ...edge, waypoints: [{ x: 60, z: 45 }] })],
    ['its flow', (edge) => ({ ...edge, flow: { speed: 9 } })],
    ['its role in a run', (edge) => ({ ...edge, factory: { share: 3 } })],
    ['its phase', (edge) => ({ ...edge, phase: 'later' })],
  ])('two connectors that differ in %s alone are one style', (_what, change) => {
    expect(ofTwo(change)).toEqual(ONE_ROW_OF_TWO)
  })

  it('counts a connector whose shapes are on a layer that is not shown', () => {
    const doc = drawn(line('one'))
    const unseen = { ...createLayer('Cellar', 1, 'cellar'), visible: false }
    doc.layers.push(unseen)
    for (const id of ['vat', 'sump']) doc.nodes[id] = createNode({ id, layerId: unseen.id, kind: 'box' })
    doc.edges.two = wire('two', 'vat', 'sump', '', undefined, GREEN)
    expect(lineStylesInUse(doc)).toEqual(ONE_ROW_OF_TWO)
  })

  it('takes auto for a colour of its own beside a colour said in digits', () => {
    expect(ofTwo((edge) => ({ ...edge, style: { ...edge.style, color: 'auto' } }))).toEqual([
      { ...GREEN, count: 1, ids: ['one'] },
      { ...GREEN, color: 'auto', count: 1, ids: ['two'] },
    ])
  })

  it('takes three spellings of one colour for one colour and says it in six small digits', () => {
    const doc = drawn(line('one', { ...GREEN, color: '#C3A' }), line('two', { ...GREEN, color: '#cc33aa' }), line('three', { ...GREEN, color: '#CC33AA' }))
    expect(lineStylesInUse(doc)).toEqual([{ ...GREEN, color: '#cc33aa', count: 3, ids: ['one', 'two', 'three'] }])
  })

  it('compares what is neither auto nor a colour in digits by its letters as they stand', () => {
    const doc = drawn(line('one', { ...GREEN, color: 'moss' }), line('two', { ...GREEN, color: 'rust' }), line('three', { ...GREEN, color: 'moss' }))
    expect(lineStylesInUse(doc)).toEqual([
      { ...GREEN, color: 'moss', count: 2, ids: ['one', 'three'] },
      { ...GREEN, color: 'rust', count: 1, ids: ['two'] },
    ])
  })

  it.each(LINE_MEANINGS)('takes a connector that says %s and one that says nothing for two styles', (means) => {
    expect(ofTwo((edge) => ({ ...edge, means }))).toEqual([
      { ...GREEN, count: 1, ids: ['one'] },
      { ...GREEN, means, count: 1, ids: ['two'] },
    ])
  })

  it.each(['__proto__', 'constructor', 'toString', 7])('takes %s in the place of the meaning for nothing said', (held) => {
    expect(ofTwo((edge) => ({ ...edge, means: held as EdgeItem['means'] }))).toEqual(ONE_ROW_OF_TWO)
  })

  it('leaves the bands of a Sankey out', () => {
    expect(lineStylesInUse(clayWorks())).toEqual([{ ...GREEN, count: 4, ids: ['g1', 'g2', 'g3', 'g4'] }])
  })

  it('counts a band as a plain connector once its Sankey is out of the record', () => {
    expect(lineStylesInUse({ ...clayWorks(), sankeys: {} })).toEqual([usualRow(CLAY_BANDS), { ...GREEN, count: 4, ids: ['g1', 'g2', 'g3', 'g4'] }])
  })

  it('counts a connector that says an amount and names no Sankey', () => {
    expect(ofTwo((edge) => ({ ...edge, value: 12 }))).toEqual(ONE_ROW_OF_TWO)
  })

  it('answers a diagram without connectors with an empty list', () => {
    expect(lineStylesInUse(drawn())).toEqual([])
    expect(lineStylesInUse({})).toEqual([])
  })

  it('leaves out what is no connector or has no style, and throws on none of it', () => {
    const held = { one: line('one'), gap: null, word: 'line', bare: { id: 'bare' }, styled: { id: 'styled', style: 4 }, listed: { id: 'listed', style: [] }, row: [], two: line('two') }
    expect(lineStylesInUse({ edges: held as unknown as ArchDocument['edges'] })).toEqual(ONE_ROW_OF_TWO)
  })

  it('answers a frozen drawing and leaves it as it was', () => {
    const doc = frozenWhole(clayWorks())
    const before = structuredClone(doc)
    expect(lineStylesInUse(doc)).toHaveLength(1)
    expect(doc).toEqual(before)
  })

  it('gives the same answer whatever the order of the words inside a style', () => {
    const turned = (edge: EdgeItem): EdgeItem => ({ ...edge, style: Object.fromEntries(Object.entries(edge.style).reverse()) as unknown as EdgeStyle })
    const edges = [line('t1', TEAL), line('g1'), line('w1', WIDE), line('g2'), line('w2', WIDE)]
    expect(lineStylesInUse(drawn(...edges.map(turned)))).toEqual(lineStylesInUse(drawn(...edges)))
  })

  it('never lays two styles in one row nor one style in two, for five hundred made styles', () => {
    const random = seeded(20261)
    const picks = Array.from({ length: 500 }, () => WORDS.map((word) => POOLS[word][Math.floor(random() * POOLS[word].length)]))
    const edges = picks.map((pick, at) => {
      const { means, ...style } = Object.fromEntries(WORDS.map((word, n) => [word, pick[n][0]]))
      return { ...line(`s${at}`), means, style } as unknown as EdgeItem
    })
    const rowOf = new Map(lineStylesInUse(drawn(...edges)).flatMap((row, at) => row.ids.map((id) => [id, at] as const)))
    expect(rowOf.size).toBe(500)
    expect(new Set(rowOf.values()).size).toBeLessThan(500)
    const wrong: string[] = []
    picks.forEach((one, a) => {
      for (let b = a + 1; b < picks.length; b++) {
        const oneStyle = WORDS.every((_word, n) => one[n][1] === picks[b][n][1])
        if (oneStyle !== (rowOf.get(`s${a}`) === rowOf.get(`s${b}`))) wrong.push(`s${a} and s${b}`)
      }
    })
    expect(wrong).toEqual([])
  })

  it('answers 20,000 connectors in four styles and reads the record of Sankeys once', () => {
    const styles = [GREEN, TEAL, WIDE, { ...GREEN, width: 9 }]
    const doc = withSankeyOf(drawn(), CLAY)
    for (let at = 0; at < 20_000; at++) doc.edges[`n${at}`] = line(`n${at}`, styles[at % 7 < 4 ? 0 : (at % 7) - 3])
    const record = doc.sankeys
    let reads = 0
    Object.defineProperty(doc, 'sankeys', { get: () => (reads++, record) })
    const rows = lineStylesInUse(doc)
    expect(rows.map((row) => row.count)).toEqual([11_429, 2_857, 2_857, 2_857])
    expect(rows.reduce((sum, row) => sum + row.count, 0)).toBe(20_000)
    expect(reads).toBe(1)
  })
})
