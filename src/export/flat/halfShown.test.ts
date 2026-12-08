import { describe, expect, it } from 'vitest'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { HEAD_IN_FLIGHT } from '../../geometry/shownStretch'
import { mix } from '../../model/colors'
import type { Vec3 } from '../../model/types'
import { dashPattern, headSize, polylineLength } from './connectors'
import { fadingFrom, piecesOf } from './halfShown'
import type { FlatConnector, FlatLabel } from './types'

/**
 * A connector of which one end is on the page, as a flat drawing lays it: pieces of one strength each. The route
 * is laid by hand: level for 100 units on the sheet of its source, up a riser of 240, level for 100 more.
 */

function routeAlong(samples: Vec3[]): RoutedEdge {
  const middle = samples[Math.floor(samples.length / 2)]
  return { id: 'ab', points: samples, samples, length: 0, pointAt: () => middle, tangentAt: () => ({ x: 1, y: 0, z: 0 }), labelAt: middle, sourceSide: 'e', targetSide: 'w' }
}

const UP = routeAlong([
  { x: 0, y: 12, z: 0 },
  { x: 100, y: 12, z: 0 },
  { x: 100, y: 252, z: 0 },
  { x: 200, y: 252, z: 0 },
])

/** The connector seen from above, cut at the outlines of its two shapes: the riser is a point. */
function whole(given: Partial<FlatConnector> = {}): FlatConnector {
  return {
    id: 'ab',
    name: 'A to B',
    sourceId: 'a',
    targetId: 'b',
    crossLayer: true,
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 200, y: 0 },
    ],
    color: '#ffffff',
    width: 2,
    dash: 'solid',
    opacity: 1,
    startHead: 'none',
    endHead: 'none',
    label: null,
    ...given,
  }
}

const LABEL: FlatLabel = {
  text: 'reads',
  lines: ['reads'],
  x: 50,
  y: 0,
  align: 'middle',
  valign: 'middle',
  maxWidth: 120,
  fontSize: 10,
  lineHeight: 12,
  bold: false,
  italic: false,
  color: '#ffffff',
  width: 30,
  height: 12,
  plate: { color: '#000000', opacity: 1, padX: 2, padY: 1, radius: 2 },
}

/** The pieces of the line itself: every piece but the head in flight. */
const lineOf = (connector: FlatConnector) => (connector.pieces ?? []).filter((piece) => !piece.name.endsWith('(head)'))
const firstOf = (piece: FlatConnector) => piece.points[0]
const lastOf = (piece: FlatConnector) => piece.points[piece.points.length - 1]

describe('a connector with one end on the page, in a flat drawing', () => {
  it('is laid from the shape on the page as eight pieces end to end, each at one strength, from full to faint', () => {
    const fading = fadingFrom(whole(), 'source', UP)!
    const line = lineOf(fading)
    expect(line).toHaveLength(8)
    expect(firstOf(line[0])).toEqual({ x: 0, y: 0 })
    for (let k = 1; k < line.length; k++) expect(firstOf(line[k]).x).toBeCloseTo(lastOf(line[k - 1]).x, 9)
    const strengths = line.map((piece) => piece.opacity)
    // Whole for its lead of 28 units, then fainter piece by piece.
    expect(strengths.slice(0, 2)).toEqual([1, 1])
    for (let k = 2; k < strengths.length; k++) expect(strengths[k]).toBeLessThan(strengths[k - 1])
    expect(strengths[strengths.length - 1]).toBeLessThan(0.1)
    expect(strengths[strengths.length - 1]).toBeGreaterThan(0)
    expect(line.map((piece) => piece.name)).toEqual(['A to B (1 of 8)', 'A to B (2 of 8)', 'A to B (3 of 8)', 'A to B (4 of 8)', 'A to B (5 of 8)', 'A to B (6 of 8)', 'A to B (7 of 8)', 'A to B (8 of 8)'])
  })

  it('ends where the flat view lets the line go: where it left its level, and nothing of it beyond', () => {
    const fading = fadingFrom(whole(), 'source', UP)!
    expect(lastOf(fading)).toEqual({ x: 100, y: 0 })
    expect(polylineLength(fading.points)).toBeCloseTo(100, 9)
    for (const piece of fading.pieces!) for (const point of piece.points) expect(point.x).toBeLessThanOrEqual(100 + 1e-9)
  })

  it('is as see-through as the connector is, times the strength of each piece', () => {
    const line = lineOf(fadingFrom(whole({ opacity: 0.5 }), 'source', UP)!)
    expect(line[0].opacity).toBe(0.5)
    expect(line[7].opacity).toBeLessThan(0.05)
  })

  it('keeps the head at the end that is on the page whole, and lays the other at the end of the line, fainter, pointing on', () => {
    const fading = fadingFrom(whole({ startHead: 'dot', endHead: 'arrow' }), 'source', UP)!
    const line = lineOf(fading)
    expect(line.map((piece) => piece.startHead)).toEqual(['dot', 'none', 'none', 'none', 'none', 'none', 'none', 'none'])
    expect(line.every((piece) => piece.endHead === 'none')).toBe(true)
    const head = fading.pieces![fading.pieces!.length - 1]
    expect(head.name).toBe('A to B (head)')
    expect([head.startHead, head.endHead]).toEqual(['none', 'arrow'])
    expect(head.opacity).toBe(HEAD_IN_FLIGHT)
    // Its tip stands where the line is gone, and it points on, toward the shape that is not drawn.
    expect(lastOf(head)).toEqual({ x: 100, y: 0 })
    expect(firstOf(head).x).toBeLessThan(100)
  })

  it('shown at its target runs the other way: faint first, whole at the shape, the other head pointing back', () => {
    const fading = fadingFrom(whole({ startHead: 'arrow', endHead: 'arrow' }), 'target', UP)!
    expect(firstOf(fading)).toEqual({ x: 100, y: 0 })
    expect(lastOf(fading)).toEqual({ x: 200, y: 0 })
    const line = lineOf(fading)
    const strengths = line.map((piece) => piece.opacity)
    for (let k = 1; k < strengths.length - 2; k++) expect(strengths[k]).toBeGreaterThan(strengths[k - 1])
    expect(strengths[strengths.length - 1]).toBe(1)
    expect(line[line.length - 1].endHead).toBe('arrow')
    expect(line.every((piece) => piece.startHead === 'none')).toBe(true)
    const head = fading.pieces![fading.pieces!.length - 1]
    expect([head.startHead, head.endHead]).toEqual(['arrow', 'none'])
    expect(firstOf(head)).toEqual({ x: 100, y: 0 })
    expect(lastOf(head).x).toBeGreaterThan(100)
  })

  it('has no head in flight where the connector has none at that end', () => {
    const fading = fadingFrom(whole({ startHead: 'arrow' }), 'source', UP)!
    expect(fading.pieces!.some((piece) => piece.name.endsWith('(head)'))).toBe(false)
  })

  it('gives a bar in flight no shape to lie against, and the bar at the shape on the page its own', () => {
    const facing = { x: -1, y: 0 }
    const fading = fadingFrom(whole({ startHead: 'bar', endHead: 'bar', startFacing: facing, endFacing: { x: 1, y: 0 } }), 'source', UP)!
    expect(fading.pieces![0].startFacing).toEqual(facing)
    const head = fading.pieces![fading.pieces!.length - 1]
    expect(head.endHead).toBe('bar')
    expect('endFacing' in head || 'startFacing' in head).toBe(false)
  })

  it('cuts a dashed line only where a dash begins, and ends each piece in the gap before the next: no dash is laid twice', () => {
    const [dash, gap] = dashPattern('dashed', 2)!
    const line = lineOf(fadingFrom(whole({ dash: 'dashed' }), 'source', UP)!)
    expect(line.length).toBeGreaterThan(4)
    for (let k = 1; k < line.length; k++) {
      const begins = firstOf(line[k]).x
      expect(begins / (dash + gap)).toBeCloseTo(Math.round(begins / (dash + gap)), 9)
      expect(lastOf(line[k - 1]).x).toBeCloseTo(begins - gap / 2, 9)
    }
    expect(lastOf(line[line.length - 1]).x).toBeCloseTo(100, 9)
  })

  it('counts the dashes from where the line begins to draw: behind the head at the shape on the page', () => {
    const [dash, gap] = dashPattern('dashed', 2)!
    const inset = headSize('dot', 2).inset
    expect(inset).toBeGreaterThan(0)
    const line = lineOf(fadingFrom(whole({ dash: 'dashed', startHead: 'dot' }), 'source', UP)!)
    for (let k = 1; k < line.length; k++) {
      const dashes = (firstOf(line[k]).x - inset) / (dash + gap)
      expect(dashes).toBeCloseTo(Math.round(dashes), 9)
    }
  })

  it('lays a short dotted line as fewer pieces rather than as pieces with no dot of their own', () => {
    const short = routeAlong([
      { x: 0, y: 12, z: 0 },
      { x: 30, y: 12, z: 0 },
      { x: 30, y: 252, z: 0 },
    ])
    const line = lineOf(fadingFrom(whole({ dash: 'dotted', width: 2.5, points: [{ x: 0, y: 0 }, { x: 30, y: 0 }] }), 'source', short)!)
    expect(line.length).toBeLessThan(8)
    expect(line.length).toBeGreaterThan(1)
    for (let k = 1; k < line.length; k++) expect(firstOf(line[k]).x).toBeGreaterThan(firstOf(line[k - 1]).x)
  })

  it('keeps its label where that lies on the stretch, as strong as the line is there, and on no piece', () => {
    const fading = fadingFrom(whole({ label: LABEL }), 'source', UP)!
    // Half way: 50.5 units along a line that is whole for 28 and gone at 101.
    expect(fading.label?.color).toBe(mix('#000000', '#ffffff', 1 - (50.5 - 28) / (101 - 28)))
    expect(fading.pieces!.every((piece) => piece.label === null)).toBe(true)
  })

  it('is drawn as the pieces it was laid as, while it is the connector it was laid as', () => {
    const fading = fadingFrom(whole({ endHead: 'arrow' }), 'source', UP)!
    expect(piecesOf(fading)).toEqual(fading.pieces)
  })

  it('given another line since it was laid, is drawn in that line: every piece as wide as it is, and without a name where it has none', () => {
    const fading = fadingFrom(whole({ endHead: 'arrow' }), 'source', UP)!
    const thin = piecesOf({ ...fading, name: '', width: 0.5 })
    expect(thin.map((piece) => [piece.name, piece.width])).toEqual(fading.pieces!.map(() => ['', 0.5]))
    // Where each lies and how strong it is are the piece's own.
    expect(thin.map((piece) => [piece.points, piece.opacity])).toEqual(fading.pieces!.map((piece) => [piece.points, piece.opacity]))
  })

  it('cut to a part of a page since it was laid, is drawn where its line still lies and nowhere else', () => {
    const fading = fadingFrom(whole({ startHead: 'dot', endHead: 'arrow' }), 'source', UP)!
    const end = lastOf(fading).x
    // As a deck in parts leaves it (parts.ts): one part keeps its line from 30 to 70 units, the next the rest.
    const [middle, rest] = [[30, 70], [70, end]].map(([from, to]) => piecesOf({ ...fading, points: [{ x: from, y: 0 }, { x: to, y: 0 }] }))
    const lengthOf = (pieces: FlatConnector[]) => pieces.filter((piece) => !piece.name.endsWith('(head)')).reduce((sum, piece) => sum + lastOf(piece).x - firstOf(piece).x, 0)
    expect(Math.min(...middle.map((piece) => firstOf(piece).x))).toBeCloseTo(30, 9)
    expect(Math.max(...middle.map((piece) => lastOf(piece).x))).toBeCloseTo(70, 9)
    expect(lengthOf(middle)).toBeCloseTo(40, 9)
    // Neither its beginning at the shape nor its end in the air is in the middle part: no head there.
    expect(middle.every((piece) => piece.startHead === 'none' && piece.endHead === 'none')).toBe(true)
    // The rest is laid once, and the head in flight goes with the part that holds the line's end.
    expect(Math.min(...rest.map((piece) => firstOf(piece).x))).toBeCloseTo(70, 9)
    expect(lengthOf(rest)).toBeCloseTo(end - 70, 9)
    expect(rest.filter((piece) => piece.endHead === 'arrow')).toHaveLength(1)
  })

  it('has no label where that lies beyond the stretch', () => {
    expect(fadingFrom(whole({ label: { ...LABEL, x: 150 } }), 'source', UP)!.label).toBeNull()
  })

  it('is nothing at all for one shape standing over the other, and for a stretch too short to be a line', () => {
    const upright = routeAlong([
      { x: 0, y: 12, z: 0 },
      { x: 0, y: 252, z: 0 },
    ])
    expect(fadingFrom(whole({ points: [{ x: 0, y: 0 }, { x: 0.5, y: 0 }] }), 'source', upright)).toBeNull()
    const short = routeAlong([
      { x: 0, y: 12, z: 0 },
      { x: 8, y: 12, z: 0 },
      { x: 8, y: 252, z: 0 },
    ])
    expect(fadingFrom(whole({ points: [{ x: 0, y: 0 }, { x: 8, y: 0 }] }), 'source', short)).toBeNull()
  })
})
