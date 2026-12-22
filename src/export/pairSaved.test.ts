import { describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { ownWidth, strokeWidth, twoLines } from '../model/lineAtRest'
import type { TwoLines } from '../model/lineAtRest'
import type { ArchDocument, DashStyle, EdgeStyle } from '../model/types'
import { holding } from '../ui/diagramPicture/testing/holding'
import { diagramPicture } from '../ui/diagramPicture/picture'
import { buildFlatDiagram } from './flat/build'
import { distanceToPolyline, headSize, pairMeasure } from './flat/connectors'
import { readableParts } from './flat/parts'
import type { Pt } from './flat/path'
import type { FlatConnector } from './flat/types'
import { renderSvg } from './svg'
import { withFileReader } from './testing/glbFile'

/*
 * A connector that means trust in a saved SVG and PDF: two thin lines side by side with the page between them,
 * by the measure of the stage (src/model/lineAtRest.ts).
 */

// A stand-in of the shipped sets: Reed says that its lines are drawn by hand.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['reed']) }))

const DASHES: DashStyle[] = ['solid', 'dashed', 'dotted']

/** A vault and a courier 600 apart on one layer, a depot below the courier, and one connector `pass` from the vault. */
function drawing(style: Partial<EdgeStyle> = {}, given: { to?: string; label?: string; means?: 'trusts' } = { means: 'trusts' }): ArchDocument {
  const doc = createDocument('Who holds the keys')
  const layerId = doc.layers[0].id
  for (const [id, x, z] of [['vault', 0, 0], ['courier', 600, 0], ['depot', 600, 400]] as const) doc.nodes[id] = createNode({ id, kind: 'box', layerId, x, z, label: '' })
  doc.edges.pass = { ...createEdge({ id: 'pass', source: 'vault', target: given.to ?? 'courier', style, label: given.label }), ...(given.means && { means: given.means }) }
  return doc
}

/** The same drawing without the word. */
function plainOf(doc: ArchDocument): ArchDocument {
  const plain = structuredClone(doc)
  for (const edge of Object.values(plain.edges)) delete edge.means
  return plain
}

const connectorsOf = (doc: ArchDocument): FlatConnector[] => buildFlatDiagram(doc).layers.flatMap((layer) => layer.connectors)

/** The pair of a connector of a drawing as the stage measures it, and what a writer lays of it. */
function measureOf(doc: ArchDocument, id = 'pass'): { line: number; apart: number } {
  const edge = doc.edges[id]
  return pairMeasure(twoLines(edge, strokeWidth(edge.style.dash, ownWidth(edge))) as TwoLines)
}

interface WrittenLine {
  width: number
  dashes: string | null
  ends: string | null
  /** The points of each run of the line: one run for each move. */
  runs: Pt[][]
}

/** The group of a connector in the text of an SVG. */
function groupOf(svg: string, id = 'pass'): string {
  const from = svg.indexOf(`data-id="${id}"`)
  expect(from).toBeGreaterThan(-1)
  return svg.slice(from, svg.indexOf('</g>', from))
}

/** The lines that the group of a connector strokes, and how many outlines it fills. */
function written(svg: string, id = 'pass'): { lines: WrittenLine[]; filled: number } {
  const paths = [...groupOf(svg, id).matchAll(/<path ([^>]*)\/>/g)].map(([, said]) => said)
  const lines = paths
    .filter((said) => said.includes('fill="none"'))
    .map((said) => ({
      width: Number(/stroke-width="([^"]+)"/.exec(said)?.[1]),
      dashes: /stroke-dasharray="([^"]+)"/.exec(said)?.[1] ?? null,
      ends: /stroke-linecap="([^"]+)"/.exec(said)?.[1] ?? null,
      runs: (/ d="([^"]+)"/.exec(` ${said}`)?.[1] ?? '')
        .split('M')
        .slice(1)
        .map((run) => [...run.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) }))),
    }))
  return { lines, filled: paths.length - lines.length }
}

const lastOf = <T>(list: readonly T[]): T => list[list.length - 1]
/** Where a written line ends: the last point of its last run. */
const endOf = (line: WrittenLine): Pt => lastOf(lastOf(line.runs))

describe('a connector that means trusts in a saved SVG', () => {
  withFileReader()

  it.each([0.25, 1, 2.5, 6, 20])('is two lines at a width of %d, each as wide as one line of the pair of the stage and their middles a gap and a line apart, solid, dashed and dotted', (width) => {
    for (const dash of DASHES) {
      const doc = drawing({ width, dash })
      const { line, apart } = measureOf(doc)
      const { lines } = written(renderSvg(doc).svg)
      const plain = written(renderSvg(plainOf(doc)).svg).lines
      expect(lines).toHaveLength(2)
      expect(plain).toHaveLength(1)
      for (const drawn of lines) {
        expect(Math.abs(drawn.width - line)).toBeLessThan(0.006)
        // The dashes of the one line, from the beginning of each of the two; round points for a dotted one.
        expect(drawn.dashes).toBe(plain[0].dashes)
        expect(drawn.ends).toBe(dash === 'dotted' ? 'round' : null)
        expect(drawn.runs).toHaveLength(1)
      }
      expect(Math.abs(Math.abs(lines[0].runs[0][0].y - lines[1].runs[0][0].y) - apart)).toBeLessThan(0.011)
      expect(lines[0].runs[0][0].x).toBe(lines[1].runs[0][0].x)
    }
  })

  it('writes a dotted pair of the usual width as two rows of round points 1.62 wide, 4.23 from middle to middle', () => {
    const doc = drawing({ dash: 'dotted' })
    expect(measureOf(doc)).toEqual({ line: expect.closeTo(1.625, 9), apart: expect.closeTo(4.225, 9) })
    expect(written(renderSvg(doc).svg).lines.map((line) => [line.width, line.dashes, line.ends])).toEqual([[1.62, '0.01 5.5', 'round'], [1.62, '0.01 5.5', 'round']])
  })

  it('stops both lines at the plate of its label at the same two places, where the one line stops, and goes on after it', () => {
    const doc = drawing({}, { label: 'may sign', means: 'trusts' })
    const { lines } = written(renderSvg(doc).svg)
    const [one] = written(renderSvg(plainOf(doc)).svg).lines
    expect(one.runs).toHaveLength(2)
    for (const line of lines) {
      expect(line.runs).toHaveLength(2)
      expect(lastOf(line.runs[0]).x).toBe(lastOf(one.runs[0]).x)
      expect(line.runs[1][0].x).toBe(one.runs[1][0].x)
    }
  })

  it.each([0.25, 1, 2.5, 6, 10])('ends both lines inside the arrowhead at a width of %d: no end stands beside the head or past its base', (width) => {
    for (const dash of DASHES) {
      const doc = drawing({ width, dash, arrowEnd: 'arrow' })
      const tip = lastOf(connectorsOf(doc)[0].points)
      const head = headSize('arrow', width)
      const { lines, filled } = written(renderSvg(doc).svg)
      expect(filled).toBe(1)
      for (const line of lines) {
        const end = endOf(line)
        const back = tip.x - end.x
        const across = Math.abs(end.y - tip.y)
        expect(back).toBeLessThanOrEqual(head.length + 0.01)
        // Half the head at the place where the line ends, and the edge of the head from the middle of that end.
        const room = (head.halfWidth * back) / head.length
        if (dash === 'dotted') expect((room - across) / Math.hypot(1, head.halfWidth / head.length)).toBeGreaterThanOrEqual(line.width / 2 - 0.02)
        else expect(across + line.width / 2).toBeLessThanOrEqual(room + 0.02)
      }
    }
  })

  it.each(['none', 'dot', 'bar'] as const)('ends both lines square to the line where the one line ends, at an end that wears %s', (arrowEnd) => {
    for (const width of [1, 2.5, 6]) {
      const doc = drawing({ width, arrowEnd })
      const { lines } = written(renderSvg(doc).svg)
      const [one] = written(renderSvg(plainOf(doc)).svg).lines
      for (const line of lines) expect(endOf(line).x).toBe(endOf(one).x)
    }
  })

  it('is one line where it fades toward a layer that is not on the page: the same bytes as without the word', () => {
    const doc = drawing({}, { to: 'depot', means: 'trusts' })
    const below = createLayer('Cellar', 1)
    below.visible = false
    doc.layers.push(below)
    doc.nodes.depot.layerId = below.id
    const svg = renderSvg(doc).svg
    expect(svg).toContain('(1 of ')
    expect(connectorsOf(doc)[0].pieces?.length).toBeGreaterThan(1)
    expect(svg).toBe(renderSvg(plainOf(doc)).svg)
  })

  it('is a pair in each part of a page that is cut in parts', () => {
    const doc = createDocument('A long corridor')
    for (let at = 0; at < 30; at++) {
      doc.nodes[`room${at}`] = createNode({ id: `room${at}`, kind: 'box', layerId: doc.layers[0].id, x: at * 400, z: (at % 5) * 300, label: `Room ${at}` })
      if (at > 0) doc.edges[`door${at}`] = { ...createEdge({ id: `door${at}`, source: `room${at - 1}`, target: `room${at}` }), means: 'trusts' }
    }
    const parts = readableParts(buildFlatDiagram(doc), { width: 12.4, height: 6.15 }, 6 / (15 * 72))
    expect(parts.length).toBeGreaterThan(1)
    const inParts = parts.flatMap((part) => part.layers.flatMap((layer) => layer.connectors))
    expect(inParts.length).toBeGreaterThanOrEqual(29)
    for (const connector of inParts) expect(connector.pair).toEqual(twoLines({ means: 'trusts' }, connector.width))
  })

  it('stays one hairline in the small picture of a diagram: the same bytes as without the word', () => {
    const inside = drawing({}, { to: 'depot', means: 'trusts' })
    const picture = diagramPicture(holding(inside), 'inner')
    expect(picture).toContain('<path')
    expect(picture).toBe(diagramPicture(holding(plainOf(inside)), 'inner'))
  })

  it('is one pass of the pen under a set that draws lines by hand: two lines off the one wobble, and a whole head', () => {
    const doc = drawing({}, { to: 'depot', means: 'trusts' })
    doc.settings.shapeTheme = 'reed'
    const [connector] = connectorsOf(doc)
    expect(connector.byHand).toMatchObject({ passes: 1 })
    expect(connector.byHand?.heads).toBeUndefined()
    const { apart, line } = measureOf(doc)
    const { lines, filled } = written(renderSvg(doc).svg)
    expect(filled).toBe(1)
    expect(lines).toHaveLength(2)
    for (const drawn of lines) {
      expect(drawn.runs).toHaveLength(1)
      expect(drawn.width).toBe(line)
      expect(drawn.ends).toBe('round')
    }
    // The pen wobbles: its line is not the exact one. And the two keep their distance along all of it.
    const exact = written(renderSvg({ ...doc, settings: { ...doc.settings, shapeTheme: 'classic' } }).svg).lines
    expect(lines[0].runs[0].length).toBeGreaterThan(exact[0].runs[0].length)
    for (const point of lines[0].runs[0]) expect(Math.abs(distanceToPolyline(point, lines[1].runs[0]) - apart)).toBeLessThan(apart * 0.05)
  })

  it('writes one path more for each of 2,000 pairs than for 2,000 single lines, in a file less than half as large again', () => {
    const doc = createDocument('Two thousand keys')
    const layerId = doc.layers[0].id
    for (const [id, x] of [['lender', 0], ['holder', 900]] as const) doc.nodes[id] = createNode({ id, kind: 'box', layerId, x, z: 0, label: '' })
    for (let at = 0; at < 2000; at++) doc.edges[`key${at}`] = { ...createEdge({ id: `key${at}`, source: 'lender', target: 'holder' }), means: 'trusts' }
    const pairs = renderSvg(doc).svg
    const singles = renderSvg(plainOf(doc)).svg
    const paths = (svg: string): number => svg.split('<path').length - 1
    expect(paths(pairs) - paths(singles)).toBe(2000)
    expect(pairs.length / singles.length).toBeLessThan(1.5)
    expect(pairs.length / singles.length).toBeGreaterThan(1)
  })
})
