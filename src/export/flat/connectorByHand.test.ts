import { describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { CUBIC, FREEHAND } from '../../freehand/line'
import { FREEHAND_FULL } from '../../freehand/on'
import { nameSeed } from '../../freehand/penWords'
import { strokesOf } from '../../freehand/pieces'
import { CABLE } from '../../geometry/bundles'
import { exactRoutes } from '../../geometry/routing'
import { INK_DARK, INK_LIGHT } from '../../model/colors'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, EdgeStyle, Vec3 } from '../../model/types'
import { layoutEdge } from '../../scene/edges/layout'
import { CABLE_STRANDS, cableDrawing } from '../../testing/cableDrawing'
import { renderSvg } from '../svg'
import { buildFlatDiagram } from './build'
import { distanceToPolyline, headSize, shortenPolyline } from './connectors'
import { headByHand, connectorLineByHand } from './freehand'
import type { PathCommand, Pt } from './path'
import type { FlatConnector } from './types'

/*
 * The line of a connector as a hand draws it, in the flat drawing that the SVG and the PDF are written from.
 */

// A stand-in of the shipped sets: Quill says that its lines are drawn by hand.
const QUILL = 'quill'
vi.mock('../../art/shippedSets', async (original) => ({ ...(await original<typeof import('../../art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

const WHITE = '#ffffff'
const BLUEPRINT = '#0f2440'

/** Two boxes 600 apart on one layer and a third below the second, with the connectors asked for, under the stand-in set or another. */
function drawing(edges: ReadonlyArray<{ id: string; to?: string; label?: string; style?: Partial<EdgeStyle> }>, theme = QUILL, background = WHITE): ArchDocument {
  const doc = createDocument('Lines by hand')
  doc.settings.shapeTheme = theme
  doc.settings.background = background
  const layerId = doc.layers[0].id
  for (const [id, x, z] of [['n-from', 0, 0], ['n-to', 600, 0], ['n-below', 600, 400]] as const) doc.nodes[id] = createNode({ id, kind: 'box', layerId, x, z, label: '' })
  for (const { id, to, style, label } of edges) doc.edges[id] = createEdge({ id, source: 'n-from', target: to ?? 'n-to', style, label })
  return doc
}

const connectorsOf = (doc: ArchDocument, options?: Parameters<typeof buildFlatDiagram>[1]): FlatConnector[] => buildFlatDiagram(doc, options).layers.flatMap((layer) => layer.connectors)

/** The group of a connector in the text of an SVG. */
function groupOf(svg: string, id: string): string {
  const from = svg.indexOf(`data-id="${id}"`)
  expect(from).toBeGreaterThan(-1)
  return svg.slice(from, svg.indexOf('</g>', from))
}

/** The line of a connector as the file says it: the strokes of its first path, each a list of points, and the attributes of that path. */
function lineOf(svg: string, id: string): { strokes: Pt[][]; path: string } {
  const path = /<path[^>]*\/>/.exec(groupOf(svg, id))?.[0] ?? ''
  const strokes: Pt[][] = []
  for (const [, op, x, y] of (/ d="([^"]*)"/.exec(path)?.[1] ?? '').matchAll(/([ML]) (-?[\d.]+) (-?[\d.]+)/g)) {
    if (op === 'M') strokes.push([])
    strokes[strokes.length - 1].push({ x: Number(x), y: Number(y) })
  }
  return { strokes, path }
}

/**
 * The line of the stage for the same connector, seen from above, as its pairs of points: the whole of it, from
 * one shape to the other (the stage and the file cut a line for its heads at places of their own).
 */
function stageLine(doc: ArchDocument, id: string, passes: 1 | 2): Pt[] {
  const route = exactRoutes(doc).get(id)
  expect(route).toBeDefined()
  const { segments } = layoutEdge(route!, { ...doc.edges[id].style, arrowStart: 'none', arrowEnd: 'none' }, { sheets: [], label: null, byHand: passes })
  return segments.map((at: Vec3) => ({ x: at.x, y: at.z }))
}

/** How far a point lies from the nearest of the pairs of points of a line. */
function offPairs(p: Pt, pairs: readonly Pt[]): number {
  let least = Infinity
  for (let i = 0; i + 1 < pairs.length; i += 2) least = Math.min(least, distanceToPolyline(p, [pairs[i], pairs[i + 1]]))
  return least
}

describe('the line of a connector in the flat drawing, under a set that draws lines by hand', () => {
  it('writes the line of a straight connector between two boxes as the stage draws it, to the two decimals of the file, in two strokes', () => {
    const doc = drawing([{ id: 'e-line' }])
    const { strokes, path } = lineOf(renderSvg(doc).svg, 'e-line')
    expect(strokes).toHaveLength(2)
    const stage = stageLine(doc, 'e-line', 2)
    const written = strokes.flat()
    expect(written.length).toBeGreaterThan(40)
    // Every point between the two ends of a stroke is a point of the stage's line; an end is cut anew, where the
    // head of the file begins, and lies on the pen's curve between two such points.
    const inner = strokes.flatMap((stroke) => stroke.slice(1, -1))
    expect(Math.max(...inner.map((p) => Math.min(...stage.map((q) => Math.hypot(p.x - q.x, p.y - q.y)))))).toBeLessThan(0.01)
    expect(Math.max(...written.map((p) => offPairs(p, stage)))).toBeLessThan(0.5)
    // And it is no ruled line: somewhere the pen is well off the straight way between the two boxes.
    expect(Math.max(...written.map((p) => Math.abs(p.y)))).toBeGreaterThan(0.5)
    expect(path).toContain('stroke-linecap="round"')
    expect(path).toContain('fill="none"')
  })

  it.each(['dashed', 'dotted'] as const)('writes a %s line so that it meets its solid arrowhead on the axis of the head, with the points of the stage', (dash) => {
    for (const id of ['e-1', 'e-2', 'e-3', 'e-4']) {
      const doc = drawing([{ id, style: { dash } }])
      const [connector] = connectorsOf(doc)
      // The connector says how far its line lies still: before the head at its end, and not at all at its bare start.
      expect(connector.byHand?.still?.[0]).toBe(0)
      expect(connector.byHand?.still?.[1]).toBeGreaterThan(10)
      const { strokes } = lineOf(renderSvg(doc).svg, id)
      expect(strokes).toHaveLength(1)
      const [stroke] = strokes
      // The two boxes stand on z = 0, so the axis of the head is y = 0 in the file.
      expect(Math.abs(stroke[stroke.length - 1].y)).toBe(0)
      expect(Math.max(...stroke.map((p) => Math.abs(p.y)))).toBeGreaterThan(0.5)
      const stage = layoutEdge(exactRoutes(doc).get(id)!, doc.edges[id].style, { sheets: [], label: null, byHand: 1 }).segments.map((at: Vec3) => ({ x: at.x, y: at.z }))
      // The stage cuts the line for its head at a place of its own: as far as its line goes, the points are the same.
      const reach = Math.max(...stage.map((q) => q.x))
      const shared = stroke.slice(1, -1).filter((p) => p.x <= reach)
      expect(shared.length).toBeGreaterThan(20)
      expect(Math.max(...shared.map((p) => Math.min(...stage.map((q) => Math.hypot(p.x - q.x, p.y - q.y)))))).toBeLessThan(0.01)
    }
  })

  it('never strays further from the exact line than the push of the pen, round a corner too', () => {
    const doc = drawing([{ id: 'e-corner', to: 'n-below' }])
    const [connector] = connectorsOf(doc)
    expect(connector.points.length).toBeGreaterThan(4)
    const { strokes } = lineOf(renderSvg(doc).svg, 'e-corner')
    expect(strokes).toHaveLength(2)
    const off = strokes.flat().map((p) => distanceToPolyline(p, connector.points))
    expect(Math.max(...off)).toBeLessThanOrEqual(FREEHAND.runAmp + 0.03)
    expect(Math.max(...off)).toBeGreaterThan(0.5)
  })

  it('keeps a dot, a bar, the label and the room of the connector where the exact drawing has them', () => {
    const edges = [{ id: 'e-line', label: 'orders', style: { arrowStart: 'dot', arrowEnd: 'bar' } as const }]
    const byHand = renderSvg(drawing(edges)).svg
    const exact = renderSvg(drawing(edges, CLASSIC_THEME)).svg
    const heads = (svg: string): string[] => [...groupOf(svg, 'e-line').matchAll(/<path[^>]*\/>/g)].map((found) => found[0]).slice(1)
    expect(heads(byHand)).toHaveLength(2)
    expect(heads(byHand)).toEqual(heads(exact))
    const [drawn] = connectorsOf(drawing(edges))
    const [ruled] = connectorsOf(drawing(edges, CLASSIC_THEME))
    // The label says the seed text of the pen, and is the label of the exact drawing else.
    expect(drawn.label?.penSeed).toBe(nameSeed('e-line'))
    expect({ ...drawn, byHand: undefined, label: { ...drawn.label, penSeed: undefined } }).toEqual({ ...ruled, byHand: undefined, label: { ...ruled.label, penSeed: undefined } })
    expect(drawn.byHand?.passes).toBe(2)
    expect(ruled.byHand).toBeUndefined()
  })

  it.each([
    ['dashed', false],
    ['dotted', true],
  ] as const)('draws a %s connector once and keeps its pattern', (dash, round) => {
    const doc = drawing([{ id: 'e-line', style: { dash } }])
    const { strokes, path } = lineOf(renderSvg(doc).svg, 'e-line')
    expect(strokes).toHaveLength(1)
    expect(strokes[0].length).toBeGreaterThan(20)
    expect(path).toContain('stroke-dasharray="')
    expect(path.includes('stroke-linecap="round"')).toBe(round)
    expect(/ stroke-dasharray="[^"]*"/.exec(path)?.[0]).toBe(/ stroke-dasharray="[^"]*"/.exec(lineOf(renderSvg(drawing([{ id: 'e-line', style: { dash } }], CLASSIC_THEME)).svg, 'e-line').path)?.[0])
  })

  it.each([
    [WHITE, INK_DARK],
    [BLUEPRINT, INK_LIGHT],
  ])('draws a connector with no colour of its own in the ink of the canvas %s, and a colour that a person gave as it is', (background, ink) => {
    const svg = renderSvg(drawing([{ id: 'e-auto' }, { id: 'e-own', to: 'n-below', style: { color: '#c2410c' } }], QUILL, background)).svg
    expect(lineOf(svg, 'e-auto').path).toContain(`stroke="${ink}"`)
    expect(lineOf(svg, 'e-own').path).toContain('stroke="#c2410c"')
  })

  it('goes over the line twice either side of the label of the connector, and not under its plate', () => {
    const doc = drawing([{ id: 'e-line', label: 'orders' }])
    const label = connectorsOf(doc)[0].label!
    const reach = label.width / 2 + label.plate!.padX
    const { strokes } = lineOf(renderSvg(doc).svg, 'e-line')
    expect(strokes).toHaveLength(4)
    expect(strokes.flat().filter((p) => Math.abs(p.x - label.x) < reach - FREEHAND.runAmp)).toEqual([])
  })

  it('draws every connector exact under a set that does not say so, and for a writer that asks for exact lines', () => {
    const ruled = lineOf(renderSvg(drawing([{ id: 'e-line' }], CLASSIC_THEME)).svg, 'e-line')
    expect(ruled.strokes).toHaveLength(1)
    expect(ruled.strokes[0]).toHaveLength(2)
    expect(ruled.path).not.toContain('stroke-linecap')
    expect(connectorsOf(drawing([{ id: 'e-line' }]), { lines: 'exact' }).map((connector) => connector.byHand)).toEqual([undefined])
  })

  it('draws every line once in a drawing over the budget, and that stroke is the first of the two', () => {
    const light = drawing([{ id: 'e-line' }])
    const heavy = drawing([{ id: 'e-line' }])
    const layerId = heavy.layers[0].id
    for (let k = 0; k * 50 <= FREEHAND_FULL; k++) heavy.nodes[`n-far-${k}`] = createNode({ id: `n-far-${k}`, kind: 'ellipse', layerId, x: 0, z: 4000 + k * 200, label: '' })
    const twice = lineOf(renderSvg(light).svg, 'e-line').strokes
    const once = lineOf(renderSvg(heavy).svg, 'e-line').strokes
    expect(once).toHaveLength(1)
    expect(once[0]).toEqual(twice[0])
  })

  it('gives another connector on the same way another line, and the same connector the same line again', () => {
    const one = lineOf(renderSvg(drawing([{ id: 'e-one' }])).svg, 'e-one').strokes
    expect(lineOf(renderSvg(drawing([{ id: 'e-one' }])).svg, 'e-one').strokes).toEqual(one)
    expect(lineOf(renderSvg(drawing([{ id: 'e-two' }])).svg, 'e-two').strokes).not.toEqual(one)
  })

  it('writes the two strokes of a connector between two boxes 600 apart in under 800 letters', () => {
    const { path } = lineOf(renderSvg(drawing([{ id: 'e-line' }])).svg, 'e-line')
    expect((/ d="([^"]*)"/.exec(path)?.[1] ?? '').length).toBeLessThan(800)
  })
})

describe('a stretch of a connector that a writer lays by hand', () => {
  const whole = (): FlatConnector => connectorsOf(drawing([{ id: 'e-corner', to: 'n-below' }]))[0]
  const points = (connector: FlatConnector, line: readonly Pt[]): Pt[] => (connectorLineByHand(connector, line) ?? []).map((command) => ('x' in command ? { x: command.x, y: command.y } : { x: Number.NaN, y: Number.NaN }))

  it('has the wobble of the whole line wherever it is cut: its points are points of the whole line', () => {
    const connector = whole()
    const all = points(connector, connector.points)
    const stretch = shortenPolyline(connector.points, 137, 91) as Pt[]
    const cut = points(connector, stretch)
    expect(cut.length).toBeGreaterThan(20)
    // But for the two ends of each stroke, which are cut anew, every point is a point of the whole line to the bit.
    const inner = cut.filter((p, at) => at > 0 && at < cut.length - 1 && all.some((q) => q.x === p.x && q.y === p.y))
    expect(inner.length).toBeGreaterThanOrEqual(cut.length - 4)
  })

  it('is drawn once where the connector fades toward a layer that is not on the page, as pieces that are each by hand', () => {
    const doc = drawing([{ id: 'e-up' }])
    const upper = createLayer('Upper', 1, 'l-upper')
    doc.layers.push({ ...upper, visible: false })
    doc.nodes['n-to'] = { ...doc.nodes['n-to'], layerId: upper.id }
    const [fading] = connectorsOf(doc)
    expect(fading.pieces?.length).toBeGreaterThan(2)
    expect(fading.pieces?.every((piece) => piece.byHand?.passes === 1)).toBe(true)
    const first = fading.pieces?.[0] as FlatConnector
    const line = shortenPolyline(first.points, headSize(first.startHead, first.width).inset, 0) as Pt[]
    expect(connectorLineByHand(first, line)?.filter((command) => command.op === 'M')).toHaveLength(1)
  })

  it('is left to the writer as it is where the pen has no say: no pen, a stretch that is off the route, a route with a number that is not finite', () => {
    const connector = whole()
    expect(connectorLineByHand({ ...connector, byHand: undefined }, connector.points)).toBeNull()
    expect(connectorLineByHand(connector, connector.points.map((p) => ({ x: p.x + 5, y: p.y + 5 })))).toBeNull()
    expect(connectorLineByHand(connector, [connector.points[0]])).toBeNull()
    const way = (connector.byHand?.way ?? []).map((at, k) => (k === 1 ? { ...at, x: Number.NaN } : at))
    expect(connectorLineByHand({ ...connector, byHand: { way, passes: 2 } }, connector.points)).toBeNull()
  })

  it('lays a stretch of 300 units in no more than 21 points a stroke', () => {
    const connector = connectorsOf(drawing([{ id: 'e-line' }]))[0]
    const short = shortenPolyline(connector.points, 0, 140) as Pt[]
    const strokes = connectorLineByHand(connector, short) ?? []
    expect(strokes.filter((command) => command.op === 'M')).toHaveLength(2)
    expect(strokes.length).toBeLessThanOrEqual(2 * 21)
  })

  it('is the piece that it was cut from where the route passes one place twice: its ends are found by its length', () => {
    // A route of 550 units that crosses its first stretch at 100, 0: it is there at station 100 and again at station 500.
    const flat: Pt[] = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 100 },
      { x: 100, y: 100 },
      { x: 100, y: -50 },
    ]
    const crossing: Pt = { x: 100, y: 0 }
    const connector = { id: 'e-cross', dash: 'dashed', byHand: { way: flat.map((at): Vec3 => ({ x: at.x, y: 0, z: at.y })), passes: 1 } } as const
    const long = (stretch: readonly Pt[]): number => {
      const drawn = (connectorLineByHand(connector, stretch) ?? []).flatMap((command) => ('x' in command ? [command] : []))
      return drawn.reduce((sum, at, k) => (k === 0 ? 0 : sum + Math.hypot(at.x - drawn[k - 1].x, at.y - drawn[k - 1].y)), 0)
    }
    // From the start to the first time at the crossing, and to the second time.
    expect(Math.abs(long([flat[0], crossing]) - 100)).toBeLessThan(3)
    expect(Math.abs(long([...flat.slice(0, 4), crossing]) - 500)).toBeLessThan(10)
    // From the second time at the crossing to the end, and from the first time.
    expect(Math.abs(long([crossing, flat[4]]) - 50)).toBeLessThan(3)
    expect(Math.abs(long([crossing, ...flat.slice(1)]) - 450)).toBeLessThan(10)
    // Between the two times at the crossing: the whole loop, and never a stretch of no length.
    expect(Math.abs(long([crossing, ...flat.slice(1, 4), crossing]) - 400)).toBeLessThan(10)
  })

  it('lays a route of 200,000 stations as one stroke that keeps every one of them', () => {
    const way: Vec3[] = Array.from({ length: 200_000 }, (_, k) => ({ x: k * 20, y: 0, z: (k % 2) * 0.5 }))
    const ends: Pt[] = [way[0], way[way.length - 1]].map((at) => ({ x: at.x, y: at.z }))
    const stroke = connectorLineByHand({ id: 'e-long', dash: 'dashed', byHand: { way, passes: 1 } }, ends) ?? []
    expect(stroke.filter((command) => command.op === 'M')).toHaveLength(1)
    expect(stroke.length).toBeGreaterThanOrEqual(200_000)
  })
})

/** The paths of the group of a connector after its line: its heads. */
const headsOf = (svg: string, id: string): string[] => [...groupOf(svg, id).matchAll(/<path[^>]*\/>/g)].map((found) => found[0]).slice(1)

/** The moves and cubics of a path as the numbers of the pen: 8 a cubic. */
function cubicsOf(path: readonly PathCommand[]): Float64Array {
  const numbers: number[] = []
  let from = { x: Number.NaN, y: Number.NaN }
  for (const command of path) {
    if (command.op === 'C') numbers.push(from.x, from.y, command.x1, command.y1, command.x2, command.y2, command.x, command.y)
    if (command.op === 'M' || command.op === 'C') from = { x: command.x, y: command.y }
  }
  return Float64Array.from(numbers)
}

describe('the arrowhead of a connector in the flat drawing, under a set that draws lines by hand', () => {
  it('writes an arrow as two strokes of the pen, each twice, stroked as the line is with round ends, and the line runs to the tip', () => {
    const doc = drawing([{ id: 'e-line' }])
    const svg = renderSvg(doc).svg
    const [connector] = connectorsOf(doc)
    const tip = connector.points[connector.points.length - 1]
    const { strokes, path } = lineOf(svg, 'e-line')
    for (const stroke of strokes) expect(Math.hypot(stroke[stroke.length - 1].x - tip.x, stroke[stroke.length - 1].y - tip.y)).toBeLessThan(0.01)
    const heads = headsOf(svg, 'e-line')
    expect(heads).toHaveLength(1)
    expect(heads[0].match(/M /g)).toHaveLength(4)
    expect(heads[0].match(/C /g)).toHaveLength(4)
    for (const said of ['fill="none"', 'stroke-linecap="round"', 'stroke-linejoin="round"', / stroke="[^"]+"/.exec(path)?.[0] ?? 'no colour', / stroke-width="[^"]+"/.exec(path)?.[0] ?? 'no width']) expect(heads[0]).toContain(said)
    // Under another set the head is the filled triangle, and the line stops inside it.
    const ruled = renderSvg(drawing([{ id: 'e-line' }], CLASSIC_THEME)).svg
    expect(headsOf(ruled, 'e-line')[0]).not.toContain('stroke')
    const [end] = lineOf(ruled, 'e-line').strokes.map((stroke) => stroke[stroke.length - 1])
    expect(Math.hypot(end.x - tip.x, end.y - tip.y)).toBeCloseTo(headSize('arrow', connector.width).inset, 1)
  })

  it('writes the strokes that the stage draws: the pieces of the head on the stage are the cubics of the file, cut', () => {
    const doc = drawing([{ id: 'e-both', to: 'n-below', style: { arrowStart: 'arrow' } }])
    const [connector] = connectorsOf(doc)
    const route = exactRoutes(doc).get('e-both')
    const stage = layoutEdge(route!, doc.edges['e-both'].style, { sheets: [], label: null, byHand: 2, openHeads: true })
    expect(stage.heads.map((head) => head.byHand)).toEqual([true, true])
    const written = (['start', 'end'] as const).flatMap((end) => strokesOf(cubicsOf(headByHand(connector, end) ?? [])))
    expect(written).toHaveLength(8)
    // The last pairs of the stage's line are its heads: 6 pieces a stroke.
    const pairs = stage.segments.slice(-written.length * 12)
    const drawn = written.flatMap((stroke) => Array.from({ length: 6 }, (_, k) => [stroke[k * 2], stroke[k * 2 + 1], stroke[k * 2 + 2], stroke[k * 2 + 3]]).flat())
    expect(drawn).toHaveLength(pairs.length * 2)
    expect(Math.max(...pairs.map((at, k) => Math.hypot(at.x - drawn[k * 2], at.z - drawn[k * 2 + 1])))).toBeLessThan(1e-9)
  })

  it('draws each stroke once in a drawing over the budget: the first pass of the two', () => {
    const [connector] = connectorsOf(drawing([{ id: 'e-line' }]))
    const twice = cubicsOf(headByHand(connector, 'end') ?? [])
    const once = cubicsOf(headByHand({ ...connector, byHand: { ...connector.byHand!, passes: 1 } }, 'end') ?? [])
    expect(twice).toHaveLength(4 * CUBIC)
    expect(Array.from(once)).toEqual([...twice.subarray(0, CUBIC), ...twice.subarray(2 * CUBIC, 3 * CUBIC)])
  })

  it.each(['dashed', 'dotted'] as const)('keeps the filled triangle of a %s line', (dash) => {
    const edges = [{ id: 'e-line', style: { dash } }]
    expect(headsOf(renderSvg(drawing(edges)).svg, 'e-line')).toEqual(headsOf(renderSvg(drawing(edges, CLASSIC_THEME)).svg, 'e-line'))
    expect(headByHand(connectorsOf(drawing(edges))[0], 'end')).toBeNull()
  })

  it('keeps the heads of today on a connector that fades toward a layer that is not on the page', () => {
    const doc = drawing([{ id: 'e-up', style: { arrowStart: 'arrow' } }])
    const upper = createLayer('Upper', 1, 'l-upper')
    doc.layers.push({ ...upper, visible: false })
    doc.nodes['n-to'] = { ...doc.nodes['n-to'], layerId: upper.id }
    const [fading] = connectorsOf(doc)
    expect(fading.pieces?.length).toBeGreaterThan(2)
    expect(fading.pieces?.every((piece) => piece.byHand?.heads === undefined && headByHand(piece, 'start') === null && headByHand(piece, 'end') === null)).toBe(true)
    expect(headsOf(renderSvg(doc).svg, 'e-up').every((head) => !head.includes('stroke'))).toBe(true)
  })

  it('is left to the writer where the pen has no say: no pen, no arrow, an end that is not the end of the route, a head that rises, a number that is not finite', () => {
    const [connector] = connectorsOf(drawing([{ id: 'e-line' }]))
    const pen = connector.byHand!
    expect(headByHand(connector, 'end')).not.toBeNull()
    expect(headByHand(connector, 'start')).toBeNull()
    expect(headByHand({ ...connector, byHand: undefined }, 'end')).toBeNull()
    expect(headByHand({ ...connector, byHand: { way: pen.way, passes: 2 } }, 'end')).toBeNull()
    expect(headByHand({ ...connector, endHead: 'dot' }, 'end')).toBeNull()
    expect(headByHand({ ...connector, points: connector.points.map((at) => ({ x: at.x - 40, y: at.y })) }, 'end')).toBeNull()
    const last = pen.way[pen.way.length - 1]
    expect(headByHand({ ...connector, byHand: { ...pen, way: [...pen.way.slice(0, -1), { ...last, y: last.y + 5 }] } }, 'end')).toBeNull()
    expect(headByHand({ ...connector, byHand: { ...pen, way: [{ ...pen.way[0], x: Number.NaN }, ...pen.way.slice(1)] } }, 'end')).toBeNull()
    expect(headByHand({ ...connector, byHand: { ...pen, way: [last] } }, 'end')).toBeNull()
  })
})

describe('the strands of a cable in the flat drawing, under a set that draws lines by hand', () => {
  it('writes each strand as the stage draws it, and on the trunk the three of the made-up drawing one lane apart', () => {
    const doc = cableDrawing(true)
    doc.settings.shapeTheme = QUILL
    const svg = renderSvg(doc).svg
    // The trunk of this drawing lies between 300 and 460 along x: across it is y in the file.
    const onTrunk = CABLE_STRANDS.map((id) => {
      const { strokes } = lineOf(svg, id)
      expect(strokes).toHaveLength(2)
      const stage = stageLine(doc, id, 2)
      const inner = strokes.flatMap((stroke) => stroke.slice(1, -1))
      expect(Math.max(...inner.map((p) => Math.min(...stage.map((q) => Math.hypot(p.x - q.x, p.y - q.y)))))).toBeLessThan(0.01)
      return strokes.map((stroke) => stroke.filter((p) => p.x > 301 && p.x < 459))
    })
    const lanes = onTrunk.toSorted((p, q) => p[0][0].y - q[0][0].y)
    for (let lane = 1; lane < lanes.length; lane++) {
      lanes[lane].forEach((stroke, pass) => {
        expect(stroke.length).toBeGreaterThan(6)
        for (const p of stroke) {
          const beside = lanes[lane - 1][pass].find((q) => Math.abs(q.x - p.x) < 0.011)
          expect(beside).toBeDefined()
          // To the two decimals of the file.
          expect(Math.abs(p.y - beside!.y - CABLE.lane)).toBeLessThan(0.021)
        }
      })
    }
  })
})
