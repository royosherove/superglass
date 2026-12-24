// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { strokeWidth, twoLines } from '../model/lineAtRest'
import type { TwoLines } from '../model/lineAtRest'
import type { ArchDocument, ArrowHead, DashStyle, EdgeRouting, EdgeStyle } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { pairInset, pairMeasure } from './flat/connectors'
import type { Pt } from './flat/path'
import { linePoints } from './flat/pptxSlide'
import type { FlatConnector, FlatLabel } from './flat/types'
import { connectorOnSlide, deckObjects, EMU_A_POINT, INCHES_A_UNIT, inchesAUnitOn, lettersOf, lineOf, slideObjects } from './testing/filesRead'
import type { SlideObject } from './testing/filesRead'

/*
 * A connector that means trust on a slide: the two lines of its pair as two objects by the measures of the
 * saved SVG (`pairMeasure`, `pairInset`, `pairLine`, `pairOfLines`), with one line end at an end, the dash word
 * of the one line and the cut at its label; and where no pair is laid, the one line as without the word.
 */

const NAME = 'Ferry to Pier'
const EMU_AN_INCH = 72 * EMU_A_POINT
/** A place on a slide is rounded to a ten thousandth of an inch, so two places agree to within this many of its units. */
const ROUNDING = 200

/** The pair of a connector that is `width` wide with the dashes `dash`, by the table of the stage. */
const pairAt = (width: number, dash: DashStyle = 'solid'): TwoLines => twoLines({ means: 'trusts' }, strokeWidth(dash, width)) as TwoLines

/** How wide the deck draws a line of `units` where a unit is `inchesAUnit`, in points. */
const pointsFor = (units: number, inchesAUnit = INCHES_A_UNIT): number => linePoints(units, { scale: inchesAUnit, x: Number, y: Number, fontFace: '' })

/** A connector of a flat drawing from a ferry to a pier along `points`, as the deck is handed it. */
function ferryLine(points: Pt[], said: Partial<FlatConnector> = {}): FlatConnector {
  return { id: 'moors', name: NAME, sourceId: 'ferry', targetId: 'pier', crossLayer: false, points, color: '#2f6f9f', width: 2.5, dash: 'solid', opacity: 1, startHead: 'none', endHead: 'none', label: null, ...said }
}

/** A level run of 300 units, and a run that turns a right angle after 200. */
const LEVEL: Pt[] = [{ x: 0, y: 40 }, { x: 300, y: 40 }]
const TURNED: Pt[] = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 150 }]

const names = (objects: SlideObject[]): string[] => objects.map((object) => object.name)
const near = (a: number, b: number): void => expect(Math.abs(a - b)).toBeLessThan(ROUNDING)
/** How long a line that runs along the page and down it is, by its box. */
const run = ({ box }: SlideObject): number => box.maxX - box.minX + (box.maxY - box.minY)

/** A harbour office and a pilot boat `apart` on one level with one connector, with the word or without it. */
function harbour(style: Partial<EdgeStyle>, { means, label = '', apart = 700 }: { means?: 'trusts'; label?: string; apart?: number } = {}): ArchDocument {
  const doc = createDocument('Who vouches at the harbour')
  const layerId = doc.layers[0].id
  doc.nodes.office = createNode({ id: 'office', kind: 'box', layerId, x: 0, z: 0, label: 'Harbour office' })
  doc.nodes.boat = createNode({ id: 'boat', kind: 'box', layerId, x: apart, z: 0, label: 'Pilot boat' })
  doc.edges.vouches = { ...createEdge({ id: 'vouches', source: 'office', target: 'boat', style, label }), ...(means && { means }) }
  return doc
}
const SHAPES = ['Harbour office', 'Pilot boat'] as const
const ofHarbourLine = ({ name }: SlideObject): boolean => name.startsWith('Harbour office to Pilot boat')

/** The connector of the harbour as the flat drawing says it. */
function flatOf(doc: ArchDocument): FlatConnector {
  return buildFlatDiagram(doc).layers.flatMap((layer) => layer.connectors)[0]
}

describe('the two lines of a connector that means trusts on a slide', () => {
  it.each([0.1, 1, 2.5, 6, 100])('are two objects at the width %s, as wide and as far apart as the one table of the pair says', async (width) => {
    const objects = await slideObjects(harbour({ width, arrowEnd: 'none' }, { means: 'trusts' }))
    const lines = objects.filter(ofHarbourLine)
    expect(names(lines)).toEqual(['Harbour office to Pilot boat', 'Harbour office to Pilot boat'])
    const scale = inchesAUnitOn(objects, SHAPES, 700)
    const { line, apart } = pairMeasure(pairAt(width))
    for (const object of lines) {
      expect(Math.abs(lineOf(object).points - pointsFor(line, scale))).toBeLessThan(0.011)
      expect(lineOf(object)).toMatchObject({ ends: [], freeform: false })
    }
    near(Math.abs(lines[0].box.minY - lines[1].box.minY), apart * scale * EMU_AN_INCH)
  })

  it('wears one arrowhead, on a short line as wide as the one line, and its tip is the tip without the word', async () => {
    const pair = pairAt(2.5)
    const [upper, lower, head, ...more] = await connectorOnSlide(ferryLine(LEVEL, { endHead: 'arrow', pair }))
    const [single] = await connectorOnSlide(ferryLine(LEVEL, { endHead: 'arrow' }))
    expect(names([upper, lower, head, ...more])).toEqual([NAME, NAME, `${NAME} (end)`])
    expect([upper, lower].map((object) => lineOf(object))).toEqual(Array(2).fill({ points: pointsFor(pairMeasure(pair).line), dash: 'solid', ends: [], freeform: false }))
    expect(lineOf(head)).toEqual({ points: pointsFor(2.5), dash: 'solid', ends: ['triangle'], freeform: false })
    expect(head.box.maxX).toBe(single.box.maxX)
    // The short line runs from where the two lines end to the tip.
    near(head.box.minX, upper.box.maxX)
    near(head.box.minX, lower.box.maxX)
    near(head.box.maxX - head.box.minX, pairInset('arrow', 2.5, pair, false) * INCHES_A_UNIT * EMU_AN_INCH)
  })

  it.each([
    ['arrow', 'triangle'],
    ['dot', 'oval'],
  ] as const)('wears one %s at each of its two ends, the one at the start first, and neither thin line wears one', async (head, word) => {
    const objects = await connectorOnSlide(ferryLine(LEVEL, { startHead: head, endHead: head, pair: pairAt(2.5) }))
    expect(names(objects)).toEqual([`${NAME} (start)`, NAME, NAME, `${NAME} (end)`])
    expect(objects.map((object) => lineOf(object).ends)).toEqual([[word], [], [], [word]])
    expect(objects[0].xml).toContain(`<a:headEnd type="${word}"/>`)
    expect(objects[3].xml).toContain(`<a:tailEnd type="${word}"/>`)
    // The two lines lie between the two short lines.
    near(objects[0].box.maxX, objects[1].box.minX)
    near(objects[3].box.minX, objects[1].box.maxX)
  })

  it('keeps a bar as the object that it is without the word, after the two lines', async () => {
    const withBar = (pair?: TwoLines): Promise<SlideObject[]> => connectorOnSlide(ferryLine(LEVEL, { endHead: 'bar', ...(pair && { pair }) }))
    const objects = await withBar(pairAt(2.5))
    expect(names(objects)).toEqual([NAME, NAME, `${NAME} (end bar)`])
    expect(lettersOf(objects[2])).toBe(lettersOf((await withBar())[1]))
  })

  it.each(['dashed', 'dotted'] as const)('says the dash word of the one line on both lines of a %s pair', async (dash) => {
    const width = strokeWidth(dash, 2.5)
    const [single] = await connectorOnSlide(ferryLine(LEVEL, { dash, width }))
    const objects = await connectorOnSlide(ferryLine(LEVEL, { dash, width, pair: pairAt(2.5, dash) }))
    expect(lineOf(single).dash).not.toBe('solid')
    expect(objects.map((object) => lineOf(object).dash)).toEqual([lineOf(single).dash, lineOf(single).dash])
  })

  it('goes round a right angle as two freeforms, the outer one the longer by twice their distance', async () => {
    const pair = pairAt(2.5)
    const objects = await connectorOnSlide(ferryLine(TURNED, { pair }))
    expect(objects.map((object) => lineOf(object).freeform)).toEqual([true, true])
    const [inner, outer] = objects.map(run).sort((a, b) => a - b)
    near(outer - inner, 2 * pairMeasure(pair).apart * INCHES_A_UNIT * EMU_AN_INCH)
  })

  it('stops at the plate of its label and goes on after it, and the label is the object that it is without the word', async () => {
    const style = { arrowEnd: 'none' } as const
    const objects = await slideObjects(harbour(style, { means: 'trusts', label: 'vouches for' }))
    const lines = objects.filter(ofHarbourLine)
    expect(names(lines)).toEqual([...Array(2).fill('Harbour office to Pilot boat (before the label)'), ...Array(2).fill('Harbour office to Pilot boat (after the label)')])
    const plate = objects.find((object) => object.name === 'Label: vouches for') as SlideObject
    for (const before of lines.slice(0, 2)) expect(before.box.maxX).toBeLessThan(plate.box.minX + ROUNDING)
    for (const after of lines.slice(2)) expect(after.box.minX).toBeGreaterThan(plate.box.maxX - ROUNDING)
    const single = await slideObjects(harbour(style, { label: 'vouches for' }))
    expect(lettersOf(plate)).toBe(lettersOf(single.find((object) => object.name === plate.name) as SlideObject))
  })
})

describe('a connector that means trusts where a slide lays no pair, or less of it', () => {
  it('is the one line, to the letter, where the flat drawing says no pair: two shapes five units apart', async () => {
    const style = { arrowStart: 'arrow', arrowEnd: 'arrow' } as const satisfies Partial<EdgeStyle>
    const close = harbour(style, { means: 'trusts', apart: 165 })
    expect(flatOf(close).pair).toBeUndefined()
    const objects = await slideObjects(close)
    expect(objects.filter(ofHarbourLine).length).toBeGreaterThan(0)
    expect(objects.map((object) => object.xml)).toEqual((await slideObjects(harbour(style, { apart: 165 }))).map((object) => object.xml))
  })

  it('is the one line, whole, where the line as the slide simplifies it leaves no room between its line ends', async () => {
    // Fourteen small teeth: the line as it is written is longer than its arrowhead, and the slide draws it straight and shorter.
    const teeth: Pt[] = Array.from({ length: 15 }, (_, at) => ({ x: at * 0.5, y: at % 2 === 0 ? 0 : 0.25 }))
    const pair = pairAt(2.5)
    const letters = async (said: Partial<FlatConnector>): Promise<string[]> => (await connectorOnSlide(ferryLine(teeth, { endHead: 'arrow', ...said }))).map((object) => object.xml)
    expect(pairInset('arrow', 2.5, pair, false)).toBeGreaterThan(7)
    expect(await letters({ pair })).toEqual(await letters({}))
    expect(await letters({ pair })).toHaveLength(1)
  })

  it('lays its line ends alone where the plate of the label lies over all of its line', async () => {
    const labelled = flatOf(harbour({ arrowStart: 'dot' }, { means: 'trusts', label: 'vouches for' }))
    expect(labelled.pair).toBeDefined()
    const wide: FlatLabel = { ...(labelled.label as FlatLabel), width: 5000 }
    const objects = await connectorOnSlide({ ...labelled, label: wide })
    expect(names(objects)).toEqual(['Harbour office to Pilot boat (start)', 'Harbour office to Pilot boat (end)'])
    expect(objects.map((object) => lineOf(object).ends)).toEqual([['oval'], ['triangle']])
  })

  it('lays no object for a stretch that has no two points beside it', async () => {
    const nowhere: Pt[] = [{ x: 0, y: 0 }, { x: Number.NaN, y: 0 }]
    expect(await connectorOnSlide(ferryLine(nowhere, { pair: pairAt(2.5) }))).toEqual([])
  })

  it('lays the short line of a connector between two layers by the same rule, whole beside its label', async () => {
    const labelled = flatOf(harbour({}, { means: 'trusts', label: 'vouches for' }))
    const [upper, lower, head, ...more] = await connectorOnSlide({ ...labelled, upright: true })
    expect(names([upper, lower, head, ...more])).toEqual([...Array(2).fill('Harbour office to Pilot boat'), 'Harbour office to Pilot boat (end)'])
    const length = (labelled.points[1].x - labelled.points[0].x - pairInset('arrow', labelled.width, labelled.pair as TwoLines, false)) * INCHES_A_UNIT * EMU_AN_INCH
    for (const line of [upper, lower]) near(run(line), length)
  })

  it('still lays two objects with their gap where each line is as thin as a slide draws a line', async () => {
    // A unit so small that one line of the pair is under a quarter of a point, and their distance is not.
    const small = INCHES_A_UNIT / 5
    const pair = pairAt(0.1)
    const objects = await connectorOnSlide(ferryLine(LEVEL, { width: 0.1, pair }), small)
    expect(objects.map((object) => lineOf(object).points)).toEqual([0.25, 0.25])
    near(Math.abs(objects[0].box.minY - objects[1].box.minY), pairMeasure(pair).apart * small * EMU_AN_INCH)
    expect(Math.abs(objects[0].box.minY - objects[1].box.minY)).toBeGreaterThan(0.25 * EMU_A_POINT)
  })
})

/** A chance that is the same at every run: numbers from 0 up to 1 by the seed. */
function chanceBy(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

const ROUTINGS: EdgeRouting[] = ['straight', 'orthogonal', 'curved']
const DASHES: DashStyle[] = ['solid', 'dashed', 'dotted']
const HEADS: ArrowHead[] = ['none', 'arrow', 'dot', 'bar']
const WIDTHS = [0.1, 0.4, 1, 2.5, 6, 23, 100]
const BUOYS = ['Red buoy', 'Green buoy', 'Yellow buoy', 'White buoy']

/** Four buoys on a grid, the last on a second layer in every other drawing, and a chain of three connectors that mean trust with whatever look the chance gives them. */
function madeUp(chance: () => number): ArchDocument {
  const pick = <T>(of: readonly T[]): T => of[Math.floor(chance() * of.length)]
  const doc = createDocument('Buoys in the fairway')
  const below = createLayer('Below the water', 1)
  const twoLayers = chance() < 0.5
  if (twoLayers) doc.layers.push(below)
  const cells = Array.from({ length: 12 }, (_, at) => at).sort(() => chance() - 0.5)
  BUOYS.forEach((label, at) => {
    const layerId = twoLayers && at === 3 ? below.id : doc.layers[0].id
    doc.nodes[`buoy${at}`] = createNode({ id: `buoy${at}`, kind: 'box', layerId, x: (cells[at] % 4) * 260 + chance() * 40, z: Math.floor(cells[at] / 4) * 240 + chance() * 40, label })
  })
  for (let at = 0; at < 3; at++) {
    const style: Partial<EdgeStyle> = { width: pick(WIDTHS), dash: pick(DASHES), arrowStart: pick(HEADS), arrowEnd: pick(HEADS) }
    const waypoints = Array.from({ length: Math.floor(chance() * 3) }, () => ({ x: chance() * 900, z: chance() * 600 }))
    const edge = createEdge({ id: `line${at}`, source: `buoy${at}`, target: `buoy${at + 1}`, routing: pick(ROUTINGS), style, label: chance() < 0.5 ? 'marks' : '', waypoints })
    doc.edges[edge.id] = { ...edge, means: 'trusts' }
  }
  return doc
}

/** The most objects that a connector with the word lays on a slide: two lines to either side of its label, and a line end or a bar at each end. */
const MOST_OBJECTS = 6

describe('many made-up drawings with connectors that mean trusts as decks', () => {
  it('300 drawings by one seed: every slide is whole, a freeform has two points or more, and a connector lays six objects at the most', async () => {
    const chance = chanceBy(20261224)
    let pairs = 0
    for (let made = 0; made < 300; made++) {
      // `deckObjects` holds that no slide says a number that is none.
      for (const slide of await deckObjects(madeUp(chance))) {
        for (let at = 0; at < 3; at++) {
          const name = `${BUOYS[at]} to ${BUOYS[at + 1]}`
          const laid = slide.filter((object) => object.name === name || object.name.startsWith(`${name} (`))
          expect(laid.length).toBeLessThanOrEqual(MOST_OBJECTS)
          for (const object of laid) if (lineOf(object).freeform) expect((object.xml.match(/<a:(?:moveTo|lnTo)>/g) ?? []).length).toBeGreaterThan(1)
          // Two objects that bear the bare name of the connector are the two lines of a pair that no label cuts.
          if (laid.filter((object) => object.name === name).length === 2) pairs++
        }
      }
    }
    expect(pairs).toBeGreaterThan(300)
  }, 600_000)

  it('500 connectors on one slide lay at most three times the objects and the letters with the word', async () => {
    const drawing = (means?: 'trusts'): ArchDocument => {
      const doc = createDocument('A crowded fairway')
      const layerId = doc.layers[0].id
      for (let at = 0; at < 25; at++) doc.nodes[`mark${at}`] = createNode({ id: `mark${at}`, kind: 'box', layerId, x: (at % 5) * 300, z: Math.floor(at / 5) * 260, label: `Mark ${at}` })
      for (let from = 0; from < 25; from++) {
        for (let step = 1; step <= 20; step++) {
          const edge = createEdge({ id: `l${from}-${step}`, source: `mark${from}`, target: `mark${(from + step) % 25}` })
          doc.edges[edge.id] = { ...edge, ...(means && { means }) }
        }
      }
      return doc
    }
    const lines = (objects: SlideObject[]): SlideObject[] => objects.filter((object) => / to Mark \d+/.test(object.name))
    const letters = (objects: SlideObject[]): number => objects.reduce((sum, object) => sum + object.xml.length, 0)
    const pair = lines(await slideObjects(drawing('trusts')))
    const single = lines(await slideObjects(drawing()))
    expect(single.length).toBeGreaterThanOrEqual(500)
    expect(pair.length).toBeGreaterThan(single.length)
    expect(pair.length).toBeLessThanOrEqual(3 * single.length)
    expect(letters(pair)).toBeLessThanOrEqual(3 * letters(single))
  }, 240_000)
})
