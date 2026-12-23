// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, ArrowHead } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { endDirections, headSize, polylineLength } from './flat/connectors'
import type { Pt } from './flat/path'
import { renderSvg } from './svg'
import { paintedInPdf } from './testing/filesRead'
import { withFileReader } from './testing/glbFile'

/*
 * A connector between two boxes that nearly touch, in a saved SVG and PDF: a line is written behind every line
 * end, and every line end is as the stage sizes it on a line that short: wide enough to read, no longer than the line.
 */

// A stand-in of the shipped sets: Reed says that its lines are drawn by hand.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['reed']) }))

interface Made {
  /** How far apart the two boxes stand, side to side. */
  gap: number
  heads: readonly [ArrowHead, ArrowHead]
  /** The connector turns once on its way, a little off the straight line. */
  bend: boolean
  set: 'classic' | 'reed'
}

const SORTS: readonly ArrowHead[] = ['arrow', 'dot', 'bar']
const HEADS = SORTS.flatMap((sort): (readonly [ArrowHead, ArrowHead])[] => [['none', sort], [sort, 'none'], [sort, sort]])
/** Every half from 1.5 to 15: a saved file lays no connector whose line is shorter than 1. */
const GAPS = Array.from({ length: 28 }, (_, step) => 1.5 + step * 0.5)
/** A box is this wide. */
const BOX = 160
/** What two decimals of a file may add to a measure. */
const WRITTEN_TO = 0.02
const ACROSS: Pt = { x: 1, y: 0 }
const UP: Pt = { x: 0, y: 1 }

function madeDrawings(gaps: readonly number[], sets: readonly Made['set'][]): Made[] {
  const made: Made[] = []
  for (const gap of gaps) for (const heads of HEADS) for (const bend of [false, true]) for (const set of sets) made.push({ gap, heads, bend, set })
  return made
}

function drawing({ gap, heads, bend, set }: Made, means?: 'trusts'): ArchDocument {
  const doc = createDocument('Who hands the parcel on')
  const layerId = doc.layers[0].id
  doc.nodes.porter = createNode({ id: 'porter', kind: 'box', layerId, x: 0, z: 0, label: '' })
  doc.nodes.clerk = createNode({ id: 'clerk', kind: 'box', layerId, x: BOX + gap, z: 0, label: '' })
  const turn = bend ? { routing: 'straight' as const, waypoints: [{ x: (BOX + gap) / 2, z: 3 }] } : {}
  doc.edges.parcel = { ...createEdge({ id: 'parcel', source: 'porter', target: 'clerk', style: { arrowStart: heads[0], arrowEnd: heads[1] }, ...turn }), ...(means && { means }) }
  doc.settings.shapeTheme = set
  return doc
}

/** What each path of the connector's group says, in the order of the file: none where the file has no group. */
function pathsOf(svg: string): string[] {
  const from = svg.indexOf('data-id="parcel"')
  const group = from < 0 ? '' : svg.slice(from, svg.indexOf('</g>', from))
  return [...group.matchAll(/<path ([^>]*)\/>/g)].map(([, said]) => said)
}

const dOf = (said: string): string => /(?:^| )d="([^"]*)"/.exec(said)?.[1] ?? ''

/** The points that a path names, its curves by their control points. */
function pointsOf(d: string): Pt[] {
  const numbers = [...d.matchAll(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g)].map(([n]) => Number(n))
  return Array.from({ length: Math.floor(numbers.length / 2) }, (_, i) => ({ x: numbers[2 * i], y: numbers[2 * i + 1] }))
}

/** How long a path is along `way`. */
function reachAlong(d: string, way: Pt): number {
  const along = pointsOf(d).map((p) => p.x * way.x + p.y * way.y)
  return Math.max(...along) - Math.min(...along)
}

const headsOf = ({ heads }: Made): number => heads.filter((head) => head !== 'none').length

/** The one connector of a made drawing as the saved file lays it. */
const laid = (doc: ArchDocument) => buildFlatDiagram(doc).layers.flatMap((layer) => layer.connectors)[0]

describe('a connector between two boxes that nearly touch, in a saved SVG', () => {
  withFileReader()

  it('writes a line behind its line ends, over 1,008 made drawings', () => {
    const made = madeDrawings(GAPS, ['classic', 'reed'])
    expect(made).toHaveLength(1008)
    let noLine = 0
    let emptyPath = 0
    for (const one of made) {
      const paths = pathsOf(renderSvg(drawing(one)).svg)
      if (paths.some((said) => dOf(said).trim() === '')) emptyPath++
      // The line is one path, and each line end one more.
      if (paths.length !== headsOf(one) + 1) noLine++
    }
    expect({ noLine, emptyPath }).toEqual({ noLine: 0, emptyPath: 0 })
  })

  it('writes no line end longer than the line, nor than half of it beside another, over 504 made drawings', () => {
    const made = madeDrawings(GAPS, ['classic'])
    expect(made).toHaveLength(504)
    let tooLong = 0
    for (const one of made) {
      const doc = drawing(one)
      const { points } = laid(doc)
      const most = polylineLength(points) / headsOf(one) + WRITTEN_TO
      // A dot is as long every way: it is measured across the page, where the points of its curves lie on it.
      const ways = one.heads.includes('dot') ? { start: ACROSS, end: ACROSS } : endDirections(points)
      const filled = pathsOf(renderSvg(doc).svg).filter((said) => !said.includes('fill="none"')).map(dOf)
      const ends = [one.heads[0] === 'none' ? null : ways.start, one.heads[1] === 'none' ? null : ways.end].filter((way) => way !== null)
      expect(filled).toHaveLength(ends.length)
      if (filled.some((d, at) => reachAlong(d, ends[at]) > most)) tooLong++
    }
    expect(tooLong).toBe(0)
  })

  it('writes an arrowhead and a dot at least three times as wide as the line, at 3 to 20 apart', () => {
    for (const gap of [3, 6, 10, 15, 20]) {
      for (const width of [1, 2.5, 6]) {
        for (const sort of ['arrow', 'dot'] as const) {
          const doc = drawing({ gap, heads: ['none', sort], bend: false, set: 'classic' })
          doc.edges.parcel = { ...doc.edges.parcel, style: { ...doc.edges.parcel.style, width } }
          const length = polylineLength(laid(doc).points)
          const [head] = pathsOf(renderSvg(doc).svg).filter((said) => !said.includes('fill="none"')).map(dOf)
          const said = `${sort} ${gap} apart, a line of ${width}`
          // A dot stays round: on a line shorter than three times its width it is as wide as the line is long.
          expect(reachAlong(head, UP), said).toBeGreaterThanOrEqual(Math.min(3 * width, sort === 'dot' ? length : Infinity) - WRITTEN_TO)
          expect(reachAlong(head, ACROSS), said).toBeLessThanOrEqual(length + WRITTEN_TO)
        }
      }
    }
  })

  it('keeps a whole line end where the line has room for it', () => {
    for (const sort of SORTS) {
      const doc = drawing({ gap: 90, heads: ['none', sort], bend: false, set: 'classic' })
      const { points, width } = laid(doc)
      const [head] = pathsOf(renderSvg(doc).svg).filter((said) => !said.includes('fill="none"')).map(dOf)
      expect(reachAlong(head, endDirections(points).end)).toBeCloseTo(headSize(sort, width).length, 1)
    }
  })

  it('keeps a whole arrowhead on the short line of a connector between two layers, however wide its line', () => {
    const doc = createDocument('Who signs for the parcel')
    const upper = createLayer('Counter', 1, 'counter')
    doc.layers.push(upper)
    doc.nodes.cellar = createNode({ id: 'cellar', kind: 'box', layerId: doc.layers[0].id, label: '' })
    doc.nodes.desk = createNode({ id: 'desk', kind: 'box', layerId: upper.id, label: '' })
    doc.edges.parcel = createEdge({ id: 'parcel', source: 'desk', target: 'cellar', style: { width: 12 } })
    const mark = buildFlatDiagram(doc).layers.flatMap((layer) => layer.connectors)[0]
    expect(mark).toMatchObject({ upright: true, endHead: 'arrow' })
    // Its line of 68 would leave a head of 40 only 30.6: the mark is laid with room for the whole head.
    const [head] = pathsOf(renderSvg(doc).svg).filter((said) => !said.includes('fill="none"')).map(dOf)
    expect(reachAlong(head, endDirections(mark.points).end)).toBeCloseTo(headSize('arrow', 12).length, 1)
  })

  it('writes a connector that means trusts with its line, over 168 made drawings', () => {
    const made = madeDrawings(GAPS, ['classic']).filter(({ heads }) => heads.includes('arrow'))
    expect(made).toHaveLength(168)
    let noLine = 0
    let otherThanOneLine = 0
    for (const one of made) {
      const trusts = drawing(one, 'trusts')
      const paths = pathsOf(renderSvg(trusts).svg)
      const lines = laid(trusts).pair ? 2 : 1
      if (paths.length !== headsOf(one) + lines) noLine++
      // Without room for its pair it is written to the letter as the connector without the word.
      if (lines === 1 && paths.join() !== pathsOf(renderSvg(drawing(one)).svg).join()) otherThanOneLine++
    }
    expect({ noLine, otherThanOneLine }).toEqual({ noLine: 0, otherThanOneLine: 0 })
  })
})

describe('a connector between two boxes that nearly touch, in a PDF', () => {
  it('strokes its line, over 6 made drawings', async () => {
    // The boxes 2 and 6 apart, an arrowhead, a dot and a bar at the far end: a PDF takes a second to make.
    const made = madeDrawings([2, 6], ['classic']).filter(({ heads, bend }) => heads[0] === 'none' && !bend)
    expect(made).toHaveLength(6)
    let noLine = 0
    for (const one of made) {
      const bare = await paintedInPdf(drawing({ ...one, heads: ['none', 'none'] }))
      const withHead = await paintedInPdf(drawing(one))
      if (withHead.stroked < bare.stroked) noLine++
    }
    expect(noLine).toBe(0)
  }, 120_000)
})
