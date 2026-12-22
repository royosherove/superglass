import { describe, expect, it } from 'vitest'
import { FREEHAND } from '../freehand/line'
import type { ShapeKind, Vec2 } from '../model/types'
import { bodyOutlines } from './shapes3d'
import { WIRE_RINGS, wireEdges } from './wireEdges'

/** The wire of a kind at a size, from the outlines of its body. */
function wireOf(kind: ShapeKind, width = 160, depth = 80, height = 60) {
  return wireEdges(kind, bodyOutlines(kind, width, depth), height)
}

/** A ring of so many points that turns one way round the origin, made of sums alone. */
function ringOf(points: number): Vec2[] {
  return Array.from({ length: points }, (_, at) => {
    const share = at / points
    const side = Math.floor(share * 4)
    const along = share * 4 - side
    const corners = [
      [-50, -30],
      [50, -30],
      [50, 30],
      [-50, 30],
    ]
    const [fromX, fromZ] = corners[side]
    const [toX, toZ] = corners[(side + 1) % 4]
    return { x: fromX + (toX - fromX) * along, z: fromZ + (toZ - fromZ) * along }
  })
}

/** A ring that counts every point read of it. */
function counted(ring: Vec2[]): { ring: Vec2[]; read: () => number } {
  let read = 0
  const watched = new Proxy(ring, {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/.test(key)) read += 1
      return Reflect.get(target, key, receiver)
    },
  })
  return { ring: watched, read: () => read }
}

describe('the foot and the uprights of a kind', () => {
  it.each([
    ['box', 4],
    ['diamond', 4],
    ['parallelogram', 4],
    ['hexagon', 6],
  ] as const)('a %s has %i uprights, one at each corner of its outline', (kind, corners) => {
    const rings = bodyOutlines(kind, 160, 80)
    const wire = wireEdges(kind, rings, 60)
    expect(rings).toHaveLength(1)
    expect(rings[0]).toHaveLength(corners)
    expect(wire.uprights).toEqual(rings[0])
    expect(wire.round).toEqual([])
    expect(wire.height).toBe(60)
  })

  it.each(['roundedBox', 'ellipse', 'cloud', 'cylinder'] as const)('a %s has a round ring: its foot, no upright, and the ring named for its two side lines', (kind) => {
    const rings = bodyOutlines(kind, 160, 80)
    const wire = wireEdges(kind, rings, 60)
    expect(rings[0].length).toBeGreaterThan(FREEHAND.sides)
    expect(wire.foot).toHaveLength(1)
    expect(wire.uprights).toEqual([])
    expect(wire.round).toHaveLength(1)
    expect(wire.round[0]).toBe(rings[0])
  })

  it('hands the rings on as its foot, the same arrays in the same order', () => {
    const rings = [ringOf(4), ringOf(40), ringOf(6)]
    const wire = wireEdges('box', rings, 20)
    expect(wire.foot).toHaveLength(3)
    wire.foot.forEach((ring, at) => expect(ring).toBe(rings[at]))
    expect(wire.uprights).toEqual([...rings[0], ...rings[2]])
    expect(wire.round).toEqual([rings[1]])
  })

  it('stands an upright on a ring of as many points as the pen draws side by side, and on none of one point more', () => {
    expect(wireEdges('box', [ringOf(FREEHAND.sides)], 20).uprights).toHaveLength(FREEHAND.sides)
    expect(wireEdges('box', [ringOf(FREEHAND.sides + 1)], 20).uprights).toEqual([])
  })

  it('gives a zone its foot and no upright, whatever its ring', () => {
    const wire = wireEdges('zone', [ringOf(4)], 12)
    expect(wire.foot).toHaveLength(1)
    expect(wire.uprights).toEqual([])
    expect(wireOf('zone', 600, 400, 12).uprights).toEqual([])
    expect(wireOf('zone', 600, 400, 12).round).toEqual([])
  })

  it('is no wire for a height that is not over nought or is no number', () => {
    for (const height of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(wireEdges('box', [ringOf(4)], height)).toEqual({ foot: [], uprights: [], round: [], height: 0 })
    }
    expect(wireOf('pipe', 160, 80, 0).foot).toEqual([])
  })

  it('leaves out a ring of under three points, and a ring of sides with a number that is not finite', () => {
    const broken = ringOf(4)
    broken[2] = { x: Number.NaN, z: 0 }
    const endless = ringOf(6)
    endless[5] = { x: 0, z: Number.POSITIVE_INFINITY }
    const sound = ringOf(4)
    const wire = wireEdges('box', [ringOf(4).slice(0, 2), broken, sound, endless], 20)
    expect(wire.foot).toEqual([sound])
    expect(wire.uprights).toEqual(sound)
  })
})

describe('what the wire of a shape costs', () => {
  it(`reads ${WIRE_RINGS} rings at the most and stands 48 uprights at the most`, () => {
    expect(WIRE_RINGS).toBe(4)
    const wire = wireEdges(
      'box',
      Array.from({ length: 1_000 }, () => ringOf(FREEHAND.sides)),
      20,
    )
    expect(wire.foot).toHaveLength(WIRE_RINGS)
    expect(wire.uprights).toHaveLength(WIRE_RINGS * FREEHAND.sides)
  })

  it('reads no point of a round ring, however long, and each point of a ring of sides once', () => {
    const round = counted(ringOf(100_000))
    const sides = counted(ringOf(FREEHAND.sides))
    const wire = wireEdges('box', [round.ring, sides.ring], 20)
    expect(round.read()).toBe(0)
    expect(sides.read()).toBeLessThanOrEqual(2 * FREEHAND.sides)
    expect(wire.foot).toHaveLength(2)
    expect(wire.uprights).toHaveLength(FREEHAND.sides)
  })

  it('makes nothing anew for a thousand shapes but their short lists', () => {
    const ring = ringOf(4)
    const wires = Array.from({ length: 1_000 }, () => wireEdges('box', [ring], 60))
    expect(wires.reduce((sum, wire) => sum + wire.uprights.length, 0)).toBe(4_000)
    expect(wires.every((wire) => wire.foot[0] === ring)).toBe(true)
  })
})
