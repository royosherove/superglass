import { describe, expect, it } from 'vitest'
import { FREEHAND } from '../../freehand/line'
import { FREEHAND_MOST, freehandSet } from '../../freehand/on'
import { freehandOutline } from '../../freehand/outline'
import { strokesOf } from '../../freehand/pieces'
import { bodyOutlines } from '../../geometry/shapes3d'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, ShapeKind, Size3 } from '../../model/types'
import { outlinePasses } from './freehandLine'
import { WIRE_PIECE, wireByHand, wiredByHand } from './wireLine'

/*
 * The wire of a plain shape as a hand draws it: the pieces that the 3D view draws under the line round its top.
 */

const SIZE: Size3 = { width: 160, depth: 80, height: 60 }

/** The pieces of a wire, each as its six numbers. */
function piecesOf(kind: ShapeKind, passes: 1 | 2 = 2, id = 'shape', size = SIZE): number[][] {
  const wire = wireByHand(id, kind, size, passes)?.pieces ?? []
  return Array.from({ length: wire.length / WIRE_PIECE }, (_, at) => wire.slice(at * WIRE_PIECE, (at + 1) * WIRE_PIECE))
}
/** Whether a piece lies on the floor of its shape. */
const onTheFloor = (piece: number[]): boolean => piece[1] === 0 && piece[4] === 0

/** A drawing under the set by hand of so many shapes of a kind and so many connectors between the first two. */
function drawing(shapes: number, kind: ShapeKind, connectors: number): ArchDocument {
  const doc = createDocument('Wires')
  doc.settings.shapeTheme = freehandSet()!
  const layerId = doc.layers[0].id
  for (let at = 0; at < shapes; at++) doc.nodes[`n${at}`] = createNode({ id: `n${at}`, kind, layerId })
  for (let at = 0; at < connectors; at++) doc.edges[`e${at}`] = { id: `e${at}`, source: { nodeId: 'n0' }, target: { nodeId: 'n1' } } as ArchDocument['edges'][string]
  return doc
}

describe('the wire of a plain shape by hand', () => {
  it('a box has 8 edges: 16 cubics and 96 pieces in two passes, 48 in one, and every piece of one pass is a piece of two', () => {
    expect(FREEHAND.pieces).toBe(6)
    const two = piecesOf('box', 2)
    const one = piecesOf('box', 1)
    expect([two.length, one.length]).toEqual([96, 48])
    const drawnTwice = new Set(two.map((piece) => piece.join(' ')))
    expect(one.filter((piece) => !drawnTwice.has(piece.join(' ')))).toEqual([])
    // The foot first, four sides a pass; then the four uprights.
    expect(two.filter(onTheFloor)).toHaveLength(48)
    expect(two.slice(0, 48).every(onTheFloor)).toBe(true)
  })

  it.each([
    ['diamond', 96],
    ['parallelogram', 96],
    ['hexagon', 144],
  ] as const)('a %s has %i pieces in two passes: its sides at its foot and an upright at each corner', (kind, pieces) => {
    const wire = piecesOf(kind)
    expect(wire).toHaveLength(pieces)
    expect(wire.filter(onTheFloor)).toHaveLength(pieces / 2)
  })

  it.each(['roundedBox', 'ellipse', 'cloud', 'cylinder'] as const)('a %s has its loop again at its foot and two side lines as its last pieces: 24 in two passes, 12 in one, each within 4 of the upright line at its home', (kind) => {
    const two = piecesOf(kind, 2)
    const one = piecesOf(kind, 1)
    const { home, each } = wireByHand('shape', kind, SIZE, 2)!.flanks!
    expect([two.filter((piece) => !onTheFloor(piece)).length, one.filter((piece) => !onTheFloor(piece)).length]).toEqual([24, 12])
    expect(two.slice(0, -24).every(onTheFloor)).toBe(true)
    expect([each, wireByHand('shape', kind, SIZE, 1)!.flanks!.each]).toEqual([12 * WIRE_PIECE, 6 * WIRE_PIECE])
    const drawnTwice = new Set(two.map((piece) => piece.join(' ')))
    expect(one.filter((piece) => !drawnTwice.has(piece.join(' ')))).toEqual([])
    two.slice(-24).forEach((piece, at) => {
      const place = home[Math.floor(at / 12)]
      for (const [x, y, z] of [piece.slice(0, 3), piece.slice(3)]) {
        expect(Math.hypot(x - place.x, z - place.z)).toBeLessThanOrEqual(4)
        expect(y).toBeGreaterThanOrEqual(-4)
        expect(y).toBeLessThanOrEqual(SIZE.height + 4)
      }
    })
    // The two stand on opposite sides of the shape, and reach from its foot to its top line.
    expect(home[0].x - home[1].x).toBeGreaterThan(SIZE.width / 2)
    const heights = two.slice(-24).flatMap((piece) => [piece[1], piece[4]])
    expect([Math.min(...heights) < 4, Math.max(...heights) > SIZE.height - 4]).toEqual([true, true])
  })

  it('a shape with corners has no side lines; a round shape of no height has no wire', () => {
    expect((['box', 'diamond', 'parallelogram', 'hexagon'] as const).map((kind) => wireByHand('shape', kind, SIZE, 2)!.flanks)).toEqual([null, null, null, null])
    expect(wireByHand('shape', 'cylinder', { ...SIZE, height: 0 }, 2)).toBeNull()
  })

  it('the same round shape has the same two side lines always, with a form of their own each; another shape has others', () => {
    const lines = (id: string): number[][] => piecesOf('ellipse', 2, id).slice(-24)
    expect(lines('a')).toEqual(lines('a'))
    expect(lines('a')).not.toEqual(lines('b'))
    const { home } = wireByHand('a', 'ellipse', SIZE, 2)!.flanks!
    const form = (side: number): number[] => lines('a').slice(side * 12, side * 12 + 12).flatMap((piece) => [piece[0] - home[side].x, piece[1], piece[2] - home[side].z])
    expect(form(0)).not.toEqual(form(1))
  })

  it('an upright stands at its corner from the foot to the top line, and no piece is further than 4 from its clean edge', () => {
    const corners = bodyOutlines('box', SIZE.width, SIZE.depth)[0]
    const uprights = piecesOf('box').filter((piece) => !onTheFloor(piece))
    expect(uprights).toHaveLength(48)
    for (const [x, y, z] of uprights.flatMap((piece) => [piece.slice(0, 3), piece.slice(3)])) {
      const off = Math.min(...corners.map((corner) => Math.hypot(x - corner.x, z - corner.z)))
      expect(off).toBeLessThanOrEqual(4)
      expect(y).toBeGreaterThanOrEqual(-4)
      expect(y).toBeLessThanOrEqual(SIZE.height + 4)
    }
    for (const piece of piecesOf('box').filter(onTheFloor)) {
      expect(Math.abs(piece[0])).toBeLessThanOrEqual(SIZE.width / 2 + 4)
      expect(Math.abs(piece[2])).toBeLessThanOrEqual(SIZE.depth / 2 + 4)
    }
  })

  it('the foot is drawn by seeds of its own: it is not the line round the top again', () => {
    for (const kind of ['box', 'roundedBox'] as const) {
      const top = strokesOf(freehandOutline('shape', bodyOutlines(kind, SIZE.width, SIZE.depth), 2)).flatMap((stroke) => Array.from(stroke))
      const foot = piecesOf(kind).filter(onTheFloor)
      const topPoints = new Set(Array.from({ length: top.length / 2 }, (_, at) => `${top[at * 2]} ${top[at * 2 + 1]}`))
      const shared = foot.filter((piece) => topPoints.has(`${piece[0]} ${piece[2]}`))
      expect(shared.length).toBeLessThan(foot.length / 10)
    }
  })

  it('the same shape has the same wire always, wherever it stands; another shape has another', () => {
    expect(piecesOf('box', 2, 'a')).toEqual(piecesOf('box', 2, 'a'))
    expect(piecesOf('box', 2, 'a')).not.toEqual(piecesOf('box', 2, 'b'))
  })

  it.each([
    ['a height of nought', { ...SIZE, height: 0 }],
    ['a height under nought', { ...SIZE, height: -5 }],
    ['a height that is no number', { ...SIZE, height: Number.NaN }],
    ['a width of nought', { ...SIZE, width: 0 }],
    ['a depth that is no number', { ...SIZE, depth: Number.NaN }],
    ['a width without end', { ...SIZE, width: Number.POSITIVE_INFINITY }],
  ])('there is no wire for %s', (_, size) => {
    expect(wireByHand('shape', 'box', size, 2)).toBeNull()
  })

  it('a pipe and free text, whose line lies on the ground, have no wire', () => {
    expect(wireByHand('shape', 'pipe', SIZE, 2)).toBeNull()
    expect(wireByHand('shape', 'text', SIZE, 2)).toBeNull()
  })
})

describe('which shapes of a drawing wear a wire', () => {
  it('a box and a can under the set by hand do; a zone, a person, an image, a pipe and a note do not; no shape does under another set', () => {
    const doc = drawing(2, 'box', 1)
    const kinds: ShapeKind[] = ['box', 'cylinder', 'zone', 'person', 'image', 'pipe', 'note']
    expect(kinds.filter((kind) => wiredByHand(doc, kind))).toEqual(['box', 'cylinder'])
    expect(kinds.filter((kind) => wiredByHand({ ...doc, settings: { ...doc.settings, shapeTheme: 'classic' } }, kind))).toEqual([])
  })

  it('8,000 round shapes weigh the most that has every line by hand and wear their wires; with one connector more the edges are exact and the outlines keep their pass', () => {
    const atTheMost = drawing(8_000, 'roundedBox', 0)
    const over = drawing(8_000, 'roundedBox', 1)
    expect(FREEHAND_MOST).toBe(400_000)
    expect([wiredByHand(atTheMost, 'roundedBox'), outlinePasses(atTheMost, 'roundedBox')]).toEqual([true, 1])
    expect([wiredByHand(over, 'roundedBox'), outlinePasses(over, 'roundedBox')]).toEqual([false, 1])
  })
})
