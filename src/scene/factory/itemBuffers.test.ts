import { describe, expect, it } from 'vitest'
import type { MovingItem, RestingItem, RunFrame, StationNow } from '../../factory/engine'
import type { RoutedEdge } from '../../geometry/routeTypes'
import type { ArchDocument, EdgeItem, ID, Vec3, WorkMark } from '../../model/types'
import { ringAndForm } from '../../workMark/forms'
import { docOf, straightRoute } from '../../sim/testkit'
import { createCellBook } from './atlasCells'
import {
  badgeRise,
  CALL_HALF_BELOW,
  CALL_LEAST_PIXELS,
  CALL_MOST_PIXELS,
  CALL_SIZE,
  createItemBuffers,
  DOOR_CLEAR,
  DOOR_CLEAR_NORTH,
  doorOf,
  doorwayCode,
  doorwayIndex,
  foundBefore,
  GLYPH_FROM_PIXELS,
  glyphStrength,
  heldSpot,
  ITEM_GAP,
  ITEM_PITCH,
  ITEM_SIZE,
  LINE_ROW,
  LINE_ROW_LEAST,
  lineRow,
  lineSide,
  lineSpot,
  INSIDE_GLYPH,
  MAX_AT_SHAPE,
  REASON_GLYPHS,
  REST_LEAST_PIXELS,
  restAt,
  restByRow,
  restTallOnScreen,
  restWide,
  restWords,
  SPRITE_FLOATS,
  spriteCapacity,
  spritesFor,
  tileHalfOnScreen,
  WORK_LEAST_PIXELS,
  WORK_MOST_PIXELS,
  workRow,
  workSpot,
  writeItems,
} from './itemBuffers'
import type { ItemScene } from './itemBuffers'
import { hasMark, markNodes, UNKNOWN_MARK, WARNING_MARK } from './marks'
import { WORK_KINDS } from '../../model/factory'

/** A route through the given corners, measured by true distance. */
function polyRoute(id: string, corners: Vec3[]): RoutedEdge {
  const lengths = corners.slice(1).map((p, i) => Math.hypot(p.x - corners[i].x, p.y - corners[i].y, p.z - corners[i].z))
  const length = lengths.reduce((a, b) => a + b, 0)
  const pointAt = (t: number): Vec3 => {
    let d = Math.max(0, Math.min(1, t)) * length
    for (let i = 0; i < lengths.length; i++) {
      if (d <= lengths[i] || i === lengths.length - 1) {
        const k = lengths[i] > 0 ? d / lengths[i] : 0
        const a = corners[i]
        const b = corners[i + 1]
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k }
      }
      d -= lengths[i]
    }
    return corners[corners.length - 1]
  }
  return { ...straightRoute(id, corners[0], corners[corners.length - 1]), points: corners, samples: corners, length, pointAt }
}

/** Two boxes 160 × 80, `a` at the origin and `b` 400 to its east, joined by a connector from a to b. */
function twoBoxes(): { doc: ArchDocument; routes: Map<ID, RoutedEdge>; arrivals: Map<ID, EdgeItem[]> } {
  const doc = docOf(
    [
      { id: 'a', kind: 'box', x: 0, z: 0, size: { width: 160, depth: 80, height: 24 } },
      { id: 'b', kind: 'box', x: 400, z: 0, size: { width: 160, depth: 80, height: 24 } },
    ],
    [{ id: 'ab', source: 'a', target: 'b' }],
  )
  // From the east side of a to the west side of b, 12 above the layer.
  const routes = new Map<ID, RoutedEdge>([['ab', straightRoute('ab', { x: 80, y: 12, z: 0 }, { x: 320, y: 12, z: 0 })]])
  return { doc, routes, arrivals: new Map([['b', [doc.edges.ab]]]) }
}

const NOW: StationNow = { waiting: 0, working: 0, held: 0, inside: 0, load: 0, state: 'idle', oldest: 0, finished: 0, last: null, stirred: null }

function frameOf(moving: MovingItem[], resting: RestingItem[], stations: Record<ID, Partial<StationNow>> = {}): RunFrame {
  return {
    time: 0,
    moving,
    resting,
    stations: new Map(Object.entries(stations).map(([id, now]) => [id, { ...NOW, ...now }])),
    links: new Map(),
    counts: { started: 0, done: 0, failed: 0, dropped: 0, inside: 0, cost: 0, tokens: 0 },
  }
}

function sceneOf(doc: ArchDocument, routes: Map<ID, RoutedEdge>, arrivals: Map<ID, EdgeItem[]>, more: Partial<ItemScene> = {}): ItemScene {
  const glyphs = new Map<string, number>()
  return {
    doc,
    routes,
    arrivals,
    kind: (id) => ({ color: id === 'spec' ? '#ffffff' : '#2684ff', glyph: id }),
    cells: {
      glyph: (id) => {
        if (!glyphs.has(id)) glyphs.set(id, glyphs.size)
        return glyphs.get(id)!
      },
      // A number is its own cell; the count of the rest ("+28") is a thousand further on.
      text: (text) => (text.startsWith('+') ? 1100 : 100) + Number(text),
    },
    dark: true,
    nodeDrawn: () => true,
    edgeDrawn: () => true,
    edgeFade: null,
    layerFade: null,
    view: null,
    ...more,
  }
}

function moving(item: number, t: number, more: Partial<MovingItem> = {}): MovingItem {
  return { item, case: item, kind: 'task', edgeId: 'ab', t, back: false, call: false, count: 1, lap: 1, followed: false, ...more }
}

function resting(item: number, doing: RestingItem['doing'], slot: number, more: Partial<RestingItem> = {}): RestingItem {
  return { item, case: item, kind: 'task', nodeId: 'b', doing, slot, since: 0, call: false, count: 1, lap: 1, followed: false, ...more }
}

/** The sprites written, as objects. */
function sprites(data: Float32Array, count: number) {
  return Array.from({ length: count }, (_, i) => {
    const at = i * SPRITE_FLOATS
    return {
      x: data[at],
      y: data[at + 1],
      z: data[at + 2],
      half: data[at + 3],
      shiftX: data[at + 4],
      shiftY: data[at + 5],
      cell: data[at + 6],
      tileHalf: data[at + 7],
      opacity: data[at + 11],
      ring: data[at + 15],
    }
  })
}

describe('where a line stands', () => {
  it('stands on the left of the way in, and never to the south of it', () => {
    // Travelling east: left is north.
    expect(lineSide(1, 0)).toEqual({ x: 0, z: -1 })
    // Travelling west: left would be south, so the line takes the north side there too.
    expect(lineSide(-1, 0).z).toBe(-1)
    // Travelling south (arriving at a north side): east. Travelling north: west.
    expect(lineSide(0, 1).x).toBe(1)
    expect(lineSide(0, -1).x).toBe(-1)
  })

  it('has its door where the first hand-off arrives, facing back along it', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const door = doorOf(doc, doc.nodes.b, arrivals.get('b')!, routes)
    expect([door.x, door.y, door.z]).toEqual([320, 12, 0])
    expect([door.outX, door.outZ]).toEqual([-1, -0])
    expect([door.sideX, door.sideZ]).toEqual([0, -1])
    expect(door.clear).toBe(DOOR_CLEAR)
    expect(door.perRow).toBe(LINE_ROW)
  })

  it('puts the next in line nearest the door, beside the connector, and the rest behind it', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const door = doorOf(doc, doc.nodes.b, arrivals.get('b')!, routes)
    const out = new Float32Array(3)
    lineSpot(door, 0, out)
    // Clear of the outline by DOOR_CLEAR, and to the north of the line by 5 and half a tile.
    expect(out[0]).toBeCloseTo(320 - DOOR_CLEAR - ITEM_SIZE / 2, 3)
    expect(out[1]).toBeCloseTo(12, 3)
    expect(out[2]).toBeCloseTo(-(5 + ITEM_SIZE / 2), 3)
    lineSpot(door, 1, out)
    expect(out[0]).toBeCloseTo(320 - DOOR_CLEAR - ITEM_SIZE / 2 - ITEM_PITCH, 3)
    expect(out[2]).toBeCloseTo(-(5 + ITEM_SIZE / 2), 3)
  })

  it('wraps into a second row further aside after six', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const door = doorOf(doc, doc.nodes.b, arrivals.get('b')!, routes)
    const first = new Float32Array(3)
    const seventh = new Float32Array(3)
    lineSpot(door, 0, first)
    lineSpot(door, LINE_ROW, seventh)
    expect(seventh[0]).toBeCloseTo(first[0], 3)
    expect(seventh[2]).toBeCloseTo(first[2] - ITEM_PITCH, 3)
    // No two of the twelve that are drawn stand on the same spot, and none stands on the connector's line.
    const seen = new Set<string>()
    const out = new Float32Array(3)
    for (let slot = 0; slot < MAX_AT_SHAPE; slot++) {
      lineSpot(door, slot, out)
      seen.add(`${out[0].toFixed(1)},${out[2].toFixed(1)}`)
      expect(Math.abs(out[2])).toBeGreaterThanOrEqual(ITEM_SIZE / 2 + 5 - 1e-3)
    }
    expect(seen.size).toBe(MAX_AT_SHAPE)
  })

  it('wraps sooner beside a short connector, but never into rows of fewer than three', () => {
    expect(lineRow(240)).toBe(LINE_ROW)
    expect(lineRow(120)).toBe(4)
    expect(lineRow(40)).toBe(LINE_ROW_LEAST)
    expect(lineRow(0)).toBe(LINE_ROW_LEAST)
  })

  it('follows a bend of the connector, staying on the same side of it', () => {
    const doc = twoBoxes().doc
    // Comes south down x = 240, then turns east into the west side of b.
    const routes = new Map<ID, RoutedEdge>([
      ['ab', polyRoute('ab', [{ x: 240, y: 12, z: -200 }, { x: 240, y: 12, z: 0 }, { x: 320, y: 12, z: 0 }])],
    ])
    const door = doorOf(doc, doc.nodes.b, [doc.edges.ab], routes)
    const out = new Float32Array(3)
    lineSpot(door, 0, out)
    // On the last leg (travelling east): north of it.
    expect(out[2]).toBeLessThan(-ITEM_SIZE / 2)
    lineSpot(door, 5, out)
    // Round the corner, on the leg that travels south: the same (left) side of travel is the east.
    expect(out[0]).toBeCloseTo(240 + 5 + ITEM_SIZE / 2, 1)
    // 118 back from the door along the connector: 80 on the last leg, then 38 up the one before.
    expect(out[2]).toBeCloseTo(-38, 1)
  })

  it('runs straight out from the west side of a shape nothing arrives at', () => {
    const { doc, routes } = twoBoxes()
    const door = doorOf(doc, doc.nodes.a, [], routes)
    expect(door.table).toBeNull()
    expect(door.x).toBeCloseTo(-80, 5)
    const out = new Float32Array(3)
    lineSpot(door, 2, out)
    expect(out[0]).toBeCloseTo(-80 - DOOR_CLEAR - ITEM_SIZE / 2 - 2 * ITEM_PITCH, 3)
    expect(out[2]).toBeCloseTo(-(5 + ITEM_SIZE / 2), 3)
  })

  it('begins beyond the badge at a door in the north side', () => {
    const doc = twoBoxes().doc
    const routes = new Map<ID, RoutedEdge>([['ab', straightRoute('ab', { x: 400, y: 12, z: -300 }, { x: 400, y: 12, z: -40 })]])
    const door = doorOf(doc, doc.nodes.b, [doc.edges.ab], routes)
    expect(door.clear).toBe(DOOR_CLEAR_NORTH)
    const out = new Float32Array(3)
    lineSpot(door, 0, out)
    expect(out[2]).toBeCloseTo(-40 - DOOR_CLEAR_NORTH - ITEM_SIZE / 2, 3)
    // East of the connector: the left of work travelling south.
    expect(out[0]).toBeCloseTo(400 + 5 + ITEM_SIZE / 2, 3)
  })

  it('asks the next connector when the first comes straight down on the shape', () => {
    const { doc, routes } = twoBoxes()
    const down = { ...doc.edges.ab, id: 'down' }
    routes.set('down', straightRoute('down', { x: 400, y: 240, z: 0 }, { x: 400, y: 24, z: 0 }))
    const door = doorOf(doc, doc.nodes.b, [down, doc.edges.ab], routes)
    expect([door.x, door.z]).toEqual([320, 0])
  })
})

describe('where work stands on a shape and beside it', () => {
  it('centres those being worked on along the north edge', () => {
    const { doc } = twoBoxes()
    const out = new Float32Array(3)
    workSpot(doc.nodes.b, 0, 1, out)
    expect(out[0]).toBeCloseTo(400, 5)
    expect(out[2]).toBeCloseTo(-40 + 3, 5)
    workSpot(doc.nodes.b, 0, 2, out)
    expect(out[0]).toBeCloseTo(400 - ITEM_PITCH / 2, 5)
    workSpot(doc.nodes.b, 1, 2, out)
    expect(out[0]).toBeCloseTo(400 + ITEM_PITCH / 2, 5)
  })

  it('wraps what does not fit side by side into rows further north', () => {
    const { doc } = twoBoxes()
    expect(workRow(160)).toBe(Math.floor((160 + ITEM_GAP) / ITEM_PITCH))
    expect(workRow(10)).toBe(1)
    const perRow = workRow(160)
    const out = new Float32Array(3)
    workSpot(doc.nodes.b, perRow, perRow + 1, out)
    // The one left over is alone in the second row: centred, one pitch further north.
    expect(out[0]).toBeCloseTo(400, 5)
    expect(out[2]).toBeCloseTo(-40 + 3 - ITEM_PITCH, 5)
  })

  it('turns with the shape', () => {
    const doc = docOf([{ id: 'r', kind: 'box', x: 0, z: 0, rotation: 90, size: { width: 160, depth: 80, height: 24 } }])
    const out = new Float32Array(3)
    workSpot(doc.nodes.r, 0, 1, out)
    // A quarter turn clockwise seen from above: the shape's north edge now faces east.
    expect(out[0]).toBeCloseTo(40 - 3, 4)
    expect(out[2]).toBeCloseTo(0, 4)
  })

  it('stands those held beside the north-east corner, four to a row', () => {
    const { doc } = twoBoxes()
    const out = new Float32Array(3)
    heldSpot(doc.nodes.b, 0, out)
    expect(out[0]).toBeCloseTo(400 + 80 + ITEM_GAP + ITEM_SIZE / 2, 5)
    expect(out[2]).toBeCloseTo(-40 + ITEM_SIZE / 2, 5)
    heldSpot(doc.nodes.b, 4, out)
    expect(out[0]).toBeCloseTo(400 + 80 + ITEM_GAP + ITEM_SIZE / 2, 5)
    expect(out[2]).toBeCloseTo(-40 + ITEM_SIZE / 2 - ITEM_PITCH, 5)
  })
})

describe('what the buffers hold for a picture', () => {
  it('puts a moving item on its connector, lifted to stand on the line', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(64)
    const counts = writeItems(frameOf([moving(1, 0.25)], []), sceneOf(doc, routes, arrivals), buffers)
    expect(counts).toEqual({ sprites: 1, faint: 0, unseen: 0 })
    const [tile] = sprites(buffers.data, 1)
    expect(tile.x).toBeCloseTo(80 + 240 * 0.25, 3)
    expect(tile.y).toBeCloseTo(12 + ITEM_SIZE / 2 + 1.5, 3)
    expect(tile.z).toBeCloseTo(0, 3)
    expect(tile.half).toBe(ITEM_SIZE / 2)
    expect(tile.tileHalf).toBe(0)
    expect(tile.opacity).toBe(1)
    expect(buffers.item[0]).toBe(1)
  })

  it('draws a call smaller than a piece of work, and an answer where its t says, the same way round', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(64)
    writeItems(frameOf([moving(1, 0.75, { call: true, back: true })], []), sceneOf(doc, routes, arrivals), buffers)
    const [tile] = sprites(buffers.data, 1)
    expect(tile.half).toBe(CALL_SIZE / 2)
    expect(tile.x).toBeCloseTo(80 + 240 * 0.75, 3)
  })

  it('draws work that carries a mark in the mark’s colour, with the mark’s glyph and in its form; the ring rides beside the form', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(64)
    const marks: Record<number, WorkMark> = { 1: { color: '#cc79a7' }, 2: { color: '#cc79a7', glyph: 'rocket', form: 'triangle' } }
    const scene = sceneOf(doc, routes, arrivals, { mark: (piece) => marks[piece.item] ?? null })
    writeItems(frameOf([moving(1, 0.2), moving(2, 0.5, { followed: true }), moving(3, 0.8)], []), scene, buffers)
    const [colourOnly, whole, unmarked] = sprites(buffers.data, 3)
    const fill = (sprite: number) => [...buffers.data.slice(sprite * SPRITE_FLOATS + 8, sprite * SPRITE_FLOATS + 11)]
    // The colour alone: the kind's glyph on the tile as it comes.
    expect(colourOnly.cell).toBe(scene.cells.glyph('task'))
    expect(colourOnly.ring).toBe(0)
    expect(fill(0)).toEqual(fill(1))
    expect(fill(0)).not.toEqual(fill(2))
    // The whole mark: its own glyph, its form, and the ring of the followed piece with it.
    expect(whole.cell).toBe(scene.cells.glyph('rocket'))
    expect(whole.ring).toBe(ringAndForm(true, 'triangle'))
    // No mark: as it always was.
    expect(unmarked.cell).toBe(scene.cells.glyph('task'))
    expect(unmarked.ring).toBe(0)
  })

  it('gives a batch its count, a lap beyond the first its number and the followed work a ring', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(64)
    const counts = writeItems(frameOf([moving(1, 0.5, { count: 20, lap: 3, followed: true })], []), sceneOf(doc, routes, arrivals), buffers)
    expect(counts.sprites).toBe(3)
    const [tile, count, lap] = sprites(buffers.data, 3)
    expect(tile.ring).toBe(1)
    // The count on the upper right corner, the lap on the lower right, each a chip of its tile.
    expect(count.cell).toBe(120)
    expect(count.tileHalf).toBe(ITEM_SIZE / 2)
    expect(count.shiftX).toBeGreaterThan(0)
    expect(count.shiftY).toBeGreaterThan(0)
    expect(lap.cell).toBe(103)
    expect(lap.shiftX).toBeGreaterThan(0)
    expect(lap.shiftY).toBeLessThan(0)
    expect(count.half).toBeLessThan(tile.half)
    // Only the tile itself can be pointed at.
    expect([buffers.item[0], buffers.item[1], buffers.item[2]]).toEqual([1, -1, -1])
  })

  it('stands resting work in line, on the shape and beside it, with a mark on what is held', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(64)
    const frame = frameOf([], [resting(1, 'waiting', 0), resting(2, 'waiting', 1), resting(3, 'working', 0), resting(4, 'held', 0, { reason: 'machine' })])
    const scene = sceneOf(doc, routes, arrivals)
    const counts = writeItems(frame, scene, buffers)
    // Four tiles and the mark of the one that is held.
    expect(counts.sprites).toBe(5)
    const [first, second, worked, held, mark] = sprites(buffers.data, 5)
    expect(first.x).toBeCloseTo(320 - DOOR_CLEAR - ITEM_SIZE / 2, 3)
    expect(second.x).toBeCloseTo(first.x - ITEM_PITCH, 3)
    // On the shape: above its top face, on its north edge.
    expect(worked.x).toBeCloseTo(400, 3)
    expect(worked.y).toBeCloseTo(24 + ITEM_SIZE / 2 + 1.5, 3)
    expect(worked.z).toBeCloseTo(-37, 3)
    // Beside it: on the layer, east of its north-east corner.
    expect(held.x).toBeCloseTo(480 + ITEM_GAP + ITEM_SIZE / 2, 3)
    expect(held.y).toBeCloseTo(ITEM_SIZE / 2 + 1.5, 3)
    expect(mark.cell).toBe(scene.cells.glyph('plug'))
    expect(mark.shiftX).toBeLessThan(0)
    expect(mark.shiftY).toBeGreaterThan(0)
  })

  it('draws at most twelve in a line, wherever the picture says the rest stand', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(256)
    const line = Array.from({ length: 20 }, (_, slot) => resting(slot, 'waiting', slot))
    expect(writeItems(frameOf([], line), sceneOf(doc, routes, arrivals), buffers).sprites).toBe(MAX_AT_SHAPE)
  })

  it('shows the work inside a shape as one tile on it, with how much there is', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(64)
    const scene = sceneOf(doc, routes, arrivals)
    const counts = writeItems(frameOf([], [resting(1, 'working', 0)], { b: { inside: 7, working: 1 } }), scene, buffers)
    expect(counts.sprites).toBe(3)
    const [worked, inside, chip] = sprites(buffers.data, 3)
    // The tile for what is inside is the first of the row; the one being worked on stands beside it.
    expect(inside.x).toBeCloseTo(400 - ITEM_PITCH / 2, 3)
    expect(worked.x).toBeCloseTo(400 + ITEM_PITCH / 2, 3)
    expect(inside.cell).toBe(scene.cells.glyph('custom:explode'))
    expect(chip.cell).toBe(107)
    // It is not a piece of work to follow: the pointer finds the shape it stands for, and nothing on its count.
    expect(buffers.item[0]).toBe(1)
    expect(buffers.doorways).toEqual(['b'])
    expect(buffers.item[1]).toBe(doorwayCode(0))
    expect(doorwayIndex(buffers.item[1])).toBe(0)
    expect(buffers.item[2]).toBe(-1)
    expect(doorwayIndex(-1)).toBe(-1)
    expect(doorwayIndex(7)).toBe(-1)
  })

  it('leaves out work whose shape or connector is not on the stage, and counts it', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(64)
    const frame = frameOf([moving(1, 0.5)], [resting(2, 'working', 0)])
    expect(writeItems(frame, sceneOf(doc, routes, arrivals, { nodeDrawn: () => false, edgeDrawn: () => false }), buffers)).toEqual({ sprites: 0, faint: 0, unseen: 2 })
    // A connector without a route carries nothing either.
    expect(writeItems(frame, sceneOf(doc, new Map(), arrivals), buffers).sprites).toBe(1)
  })

  it('fades work with its layer as packets do: a ghost is fainter and smaller, out of focus it is not drawn', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(64)
    const frame = frameOf([moving(1, 0.5)], [resting(2, 'working', 0)])
    const ghost = sceneOf(doc, routes, arrivals, {
      edgeFade: (_id, out) => {
        out.from.strength = out.to.strength = 0.34
        out.from.scale = out.to.scale = 0.8
      },
      layerFade: (_id, out) => {
        out.strength = 0.34
        out.scale = 0.8
      },
    })
    const counts = writeItems(frame, ghost, buffers)
    expect(counts).toEqual({ sprites: 2, faint: 2, unseen: 0 })
    for (const tile of sprites(buffers.data, 2)) {
      expect(tile.opacity).toBeCloseTo(0.34, 5)
      expect(tile.half).toBeCloseTo((ITEM_SIZE / 2) * 0.8, 5)
    }
    const gone = sceneOf(doc, routes, arrivals, {
      edgeFade: (_id, out) => {
        out.from.strength = out.to.strength = out.from.scale = out.to.scale = 0
      },
      layerFade: (_id, out) => {
        out.strength = out.scale = 0
      },
    })
    expect(writeItems(frame, gone, buffers)).toEqual({ sprites: 0, faint: 0, unseen: 2 })
  })

  it('draws the farthest first, and a chip after its own tile', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(64)
    // The camera looks east along the connector from x = -1000: the item further along is farther away.
    const view = { plan: false, eye: [-1000, 12, 0] as const, forward: [1, 0, 0] as const }
    const frame = frameOf([moving(1, 0.2, { count: 5 }), moving(2, 0.8)], [])
    writeItems(frame, sceneOf(doc, routes, arrivals, { view }), buffers)
    const [far, near, chip] = sprites(buffers.data, 3)
    expect(far.x).toBeCloseTo(80 + 240 * 0.8, 3)
    expect(near.x).toBeCloseTo(80 + 240 * 0.2, 3)
    expect(chip.tileHalf).toBe(ITEM_SIZE / 2)
    expect(chip.x).toBeCloseTo(near.x, 3)
  })

  it('rides the plan of a connector between two layers in the flat view', () => {
    const { doc, arrivals } = twoBoxes()
    // East for 100, straight up for 200, east for 100 more: half the way by true distance is half-way up the riser.
    const routes = new Map<ID, RoutedEdge>([
      ['ab', polyRoute('ab', [{ x: 0, y: 0, z: 0 }, { x: 100, y: 0, z: 0 }, { x: 100, y: 200, z: 0 }, { x: 200, y: 200, z: 0 }])],
    ])
    const buffers = createItemBuffers(64)
    writeItems(frameOf([moving(1, 0.25)], []), sceneOf(doc, routes, arrivals), buffers)
    expect(sprites(buffers.data, 1)[0].x).toBeCloseTo(100, 0)
    const plan = { plan: true, eye: [0, 1000, 0] as const, forward: [0, -1, 0] as const }
    writeItems(frameOf([moving(1, 0.25)], []), sceneOf(doc, routes, arrivals, { view: plan }), buffers)
    // Seen from above the trip is 200 long: a quarter of it is half-way to the riser.
    expect(sprites(buffers.data, 1)[0].x).toBeCloseTo(50, 0)
  })

  it('has room for every sprite a picture can need', () => {
    expect(spriteCapacity(0)).toBe(256)
    expect(spriteCapacity(257)).toBe(512)
    expect(spriteCapacity(9000)).toBe(16384)
    // A moving tile with its count and lap; a resting one with those and a reason; a shape's tile for the work
    // inside it, with its count, and the counts of the work that stands there undrawn, one for each of its rows.
    const frame = frameOf([moving(1, 0.5)], [resting(2, 'held', 0)], { b: {} })
    expect(spritesFor(frame)).toBe(3 + 4 + 5)
  })
})

describe('twelve at a shape, the rest as a count', () => {
  /** What the reader gives for 39 in line and 1 being worked on: the twelve places, shared. */
  function fortyAtB() {
    const all = [...Array.from({ length: 11 }, (_, slot) => resting(slot, 'waiting', slot)), resting(50, 'working', 0)]
    return frameOf([], all, { b: { waiting: 39, working: 1 } })
  }

  it('says no count of the rest at a shape whose sign says how many stand there: one number at a shape', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const frame = fortyAtB()
    const chipsWith = (counted: ItemScene['counted']): number => {
      const buffers = createItemBuffers(256)
      const counts = writeItems(frame, sceneOf(doc, routes, arrivals, { counted }), buffers)
      const all = sprites(buffers.data, counts.sprites)
      // The twelve tiles stay whatever is said of the rest.
      expect(all.filter((sprite) => sprite.tileHalf === 0)).toHaveLength(MAX_AT_SHAPE)
      return all.filter((sprite) => sprite.tileHalf > 0).length
    }
    expect(chipsWith(undefined)).toBe(1)
    expect(chipsWith(null)).toBe(1)
    expect(chipsWith(() => false)).toBe(1)
    expect(chipsWith((id) => id === 'a')).toBe(1)
    expect(chipsWith((id) => id === 'b')).toBe(0)
  })

  it('says on the last tile of the line how many more stand there than are drawn: 39 waiting and 1 working is twelve tiles and "+28"', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(256)
    const frame = fortyAtB()
    const counts = writeItems(frame, sceneOf(doc, routes, arrivals), buffers)
    const all = sprites(buffers.data, counts.sprites).map((sprite, index) => ({ ...sprite, item: buffers.item[index] }))
    const tiles = all.filter((sprite) => sprite.tileHalf === 0)
    const chips = all.filter((sprite) => sprite.tileHalf > 0)
    expect(tiles).toHaveLength(MAX_AT_SHAPE)
    expect(chips).toHaveLength(1)
    const [chip] = chips
    expect(restWords(28)).toBe('+28')
    expect(chip.cell).toBe(1128)
    // On the upper edge of the last tile of the line (the eleventh: the one furthest back): a lozenge twice as
    // wide as it is tall for its three characters, lower than its tile, its middle over the tile's.
    const last = tiles.find((tile) => tile.item === 10)!
    expect([chip.x, chip.y, chip.z]).toEqual([last.x, last.y, last.z])
    expect(chip.tileHalf).toBe(ITEM_SIZE / 2)
    expect(chip.shiftX).toBe(0)
    expect(chip.shiftY).toBeGreaterThan(0)
    expect(chip.half).toBeLessThan(last.half)
    expect(chip.ring).toBe(restWide('+28'))
    expect(restWide('+28')).toBe(2)
    // It covers the tile's upper edge and none of its glyph, which reaches seven tenths of the way out.
    expect(chip.shiftY - chip.half).toBeGreaterThan(last.half * 0.7)
    expect(chip.shiftY - chip.half).toBeLessThan(last.half)
    // Wider than its tile by about the gap to the next on either side: of a neighbour in the row it covers a hair of one corner.
    expect(chip.half * chip.ring - last.half - ITEM_GAP).toBeLessThan(0.5)
    // It is part of its tile's picture: nothing to point at.
    expect(chip.item).toBe(-1)
    // And the picture had room for it.
    expect(counts.sprites).toBeLessThanOrEqual(spritesFor(frame))
  })

  it('says nothing while twelve places hold all that stands there', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(256)
    const line = Array.from({ length: 12 }, (_, slot) => resting(slot, 'waiting', slot))
    const counts = writeItems(frameOf([], line, { b: { waiting: 12 } }), sceneOf(doc, routes, arrivals), buffers)
    expect(counts.sprites).toBe(MAX_AT_SHAPE)
    // One of a short line is still on its connector: it is counted at the shape, drawn on its way, and no "+1" says otherwise.
    const arriving = [resting(1, 'waiting', 1), resting(2, 'waiting', 2)]
    expect(writeItems(frameOf([moving(0, 0.9)], arriving, { b: { waiting: 3 } }), sceneOf(doc, routes, arrivals), buffers).sprites).toBe(3)
  })

  it('counts what waits, what is being worked on and what is held, less the tiles drawn', () => {
    expect(restAt({ ...NOW, waiting: 39, working: 1 }, 12, false)).toBe(28)
    expect(restAt({ ...NOW, waiting: 20, working: 7, held: 23 }, 12, false)).toBe(38)
    // The tile for the work inside the shape takes one of the twelve places.
    expect(restAt({ ...NOW, waiting: 12, inside: 3 }, 11, true)).toBe(1)
    expect(restAt({ ...NOW, waiting: 12, inside: 0 }, 12, false)).toBe(0)
    expect(restAt({ ...NOW, waiting: 245, working: 1, inside: 1 }, 11, true)).toBe(235)
    expect(restAt(undefined, 3, false)).toBe(0)
    expect(restWords(235)).toBe('+235')
    expect(restWords(1260)).toBe('+1.2k')
  })

  it('puts the count on the last of those being worked on when no line is drawn, and on the last of those held after that', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(256)
    const worked = Array.from({ length: 12 }, (_, slot) => resting(slot, 'working', slot))
    let counts = writeItems(frameOf([], worked, { b: { working: 30 } }), sceneOf(doc, routes, arrivals), buffers)
    let all = sprites(buffers.data, counts.sprites).map((sprite, index) => ({ ...sprite, item: buffers.item[index] }))
    let chip = all.find((sprite) => sprite.tileHalf > 0)!
    let last = all.find((sprite) => sprite.item === 11)!
    expect(chip.cell).toBe(1118)
    expect([chip.x, chip.y, chip.z]).toEqual([last.x, last.y, last.z])

    const held = Array.from({ length: 12 }, (_, slot) => resting(slot, 'held', slot, { reason: 'hours' }))
    counts = writeItems(frameOf([], held, { b: { held: 50 } }), sceneOf(doc, routes, arrivals), buffers)
    all = sprites(buffers.data, counts.sprites).map((sprite, index) => ({ ...sprite, item: buffers.item[index] }))
    chip = all.find((sprite) => sprite.tileHalf > 0 && sprite.cell === 1138)!
    last = all.find((sprite) => sprite.item === 11)!
    expect(chip).toBeDefined()
    expect([chip.x, chip.y, chip.z]).toEqual([last.x, last.y, last.z])
    // The mark of why it is held is on the tile's upper left corner: the count lies above it, clear of it.
    const mark = all.find((sprite) => sprite.tileHalf > 0 && sprite.cell !== 1138 && sprite.x === last.x && sprite.z === last.z && sprite.y === last.y)!
    expect(mark.shiftX).toBeLessThan(0)
    expect(chip.shiftX).toBe(0)
    expect(chip.shiftY - chip.half).toBeGreaterThan(mark.shiftY + mark.half)
  })

  it('stands on the row it counts: what is held is counted on the held, what waits in line on the line', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(256)
    // A thousand agents on a hundred computers, at one shape: 4 at work and 733 held for a machine. The twelve
    // places are shared: the four that work, and eight of the held.
    const swarm = [
      ...Array.from({ length: 4 }, (_, slot) => resting(slot, 'working', slot)),
      ...Array.from({ length: 8 }, (_, slot) => resting(100 + slot, 'held', slot, { reason: 'machine' })),
    ]
    let frame = frameOf([], swarm, { b: { working: 4, held: 733 } })
    let counts = writeItems(frame, sceneOf(doc, routes, arrivals), buffers)
    let all = sprites(buffers.data, counts.sprites).map((sprite, index) => ({ ...sprite, item: buffers.item[index] }))
    // One count, "+725", on the last of the held: none on the work that is being done, which is all drawn.
    let rests = all.filter((sprite) => sprite.tileHalf > 0 && sprite.cell >= 1100)
    expect(rests.map((chip) => chip.cell)).toEqual([1100 + 725])
    let last = all.find((sprite) => sprite.item === 107)!
    expect([rests[0].x, rests[0].y, rests[0].z]).toEqual([last.x, last.y, last.z])
    expect(counts.sprites).toBeLessThanOrEqual(spritesFor(frame))

    // Two rows with more than is drawn: each says its own, and together they are the count as it was.
    const both = [
      ...Array.from({ length: 6 }, (_, slot) => resting(slot, 'waiting', slot)),
      ...Array.from({ length: 6 }, (_, slot) => resting(100 + slot, 'held', slot, { reason: 'machine' })),
    ]
    frame = frameOf([], both, { b: { waiting: 40, held: 30 } })
    counts = writeItems(frame, sceneOf(doc, routes, arrivals), buffers)
    all = sprites(buffers.data, counts.sprites).map((sprite, index) => ({ ...sprite, item: buffers.item[index] }))
    rests = all.filter((sprite) => sprite.tileHalf > 0 && sprite.cell >= 1100)
    expect(rests.map((chip) => chip.cell).sort()).toEqual([1100 + 24, 1100 + 34])
    expect(24 + 34).toBe(restAt({ ...NOW, waiting: 40, held: 30 }, 12, false))
    const inLine = rests.find((chip) => chip.cell === 1134)!
    const beside = rests.find((chip) => chip.cell === 1124)!
    last = all.find((sprite) => sprite.item === 5)!
    expect([inLine.x, inLine.y, inLine.z]).toEqual([last.x, last.y, last.z])
    last = all.find((sprite) => sprite.item === 105)!
    expect([beside.x, beside.y, beside.z]).toEqual([last.x, last.y, last.z])
    expect(counts.sprites).toBeLessThanOrEqual(spritesFor(frame))
  })

  it('shares the rest out by row, and the rows add up to the one count', () => {
    expect(restByRow({ waiting: 39, working: 1, held: 0 }, [11, 1, 0], 28)).toEqual([28, 0, 0])
    expect(restByRow({ waiting: 0, working: 4, held: 733 }, [0, 4, 8], 725)).toEqual([0, 0, 725])
    expect(restByRow({ waiting: 40, working: 0, held: 30 }, [6, 0, 6], 58)).toEqual([34, 0, 24])
    expect(restByRow({ waiting: 20, working: 7, held: 23 }, [4, 4, 4], 38)).toEqual([16, 3, 19])
    // A row that has no tile cannot say its count: the first row that has one says it too.
    expect(restByRow({ waiting: 30, working: 5, held: 0 }, [12, 0, 0], 23)).toEqual([23, 0, 0])
    expect(restByRow({ waiting: 9, working: 30, held: 0 }, [0, 12, 0], 27)).toEqual([0, 27, 0])
    // A piece of work that is counted at the shape and still on its way: the first row carries the difference.
    expect(restByRow({ waiting: 20, working: 3, held: 0 }, [8, 4, 0], 11)).toEqual([11, 0, 0])
    // Nothing drawn: nothing to stand on.
    expect(restByRow({ waiting: 20, working: 0, held: 0 }, [0, 0, 0], 20)).toEqual([0, 0, 0])
    for (const [now, drawn] of [
      [{ waiting: 245, working: 1, held: 0 }, [10, 1, 0]],
      [{ waiting: 3, working: 100, held: 819 }, [3, 4, 5]],
      [{ waiting: 0, working: 0, held: 50 }, [0, 0, 12]],
    ] as Array<[{ waiting: number; working: number; held: number }, [number, number, number]]>) {
      const rest = now.waiting + now.working + now.held - (drawn[0] + drawn[1] + drawn[2])
      const rows = restByRow(now, drawn, rest)
      expect(rows[0] + rows[1] + rows[2]).toBe(rest)
    }
  })

  it('lies above the count of a last tile that carries a count of its own', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(256)
    const line = Array.from({ length: 12 }, (_, slot) => resting(slot, 'waiting', slot, slot === 11 ? { count: 8 } : {}))
    const counts = writeItems(frameOf([], line, { b: { waiting: 20 } }), sceneOf(doc, routes, arrivals), buffers)
    const chips = sprites(buffers.data, counts.sprites).filter((sprite) => sprite.tileHalf > 0)
    expect(chips.map((chip) => chip.cell).sort()).toEqual([108, 1108])
    const own = chips.find((chip) => chip.cell === 108)!
    const rest = chips.find((chip) => chip.cell === 1108)!
    expect([own.shiftX > 0, own.shiftY > 0]).toEqual([true, true])
    expect(rest.shiftX).toBe(0)
    expect(rest.shiftY - rest.half).toBeGreaterThan(own.shiftY + own.half)
    expect(rest.ring).toBe(restWide('+8'))
  })

  it('is wider for a longer number, and a disc is no lozenge', () => {
    expect([restWide('+5'), restWide('+28'), restWide('+372'), restWide('+1.2k')]).toEqual([1.5, 2, 2.4, 2.8])
    // A batch's count, a lap and a reason stay discs: what they carry in the last place is 0.
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(256)
    const counts = writeItems(frameOf([moving(1, 0.5, { count: 4, lap: 3 })], [resting(2, 'held', 0, { reason: 'hours' })]), sceneOf(doc, routes, arrivals), buffers)
    const chips = sprites(buffers.data, counts.sprites).filter((sprite) => sprite.tileHalf > 0)
    expect(chips).toHaveLength(3)
    expect(chips.every((chip) => chip.ring === 0)).toBe(true)
  })

  it('is a number to be read: never under 15 px tall on screen, and its share of its tile from there up', () => {
    expect(REST_LEAST_PIXELS).toBe(15)
    // At 100% a tile is 18 px: its share would be 12 px, with a number of 6 px that is a guess at its true size.
    expect(restTallOnScreen(18)).toBe(15)
    // On a tile at its floor, zoomed far out, it is as tall: the count can be read at every zoom.
    expect(restTallOnScreen(WORK_LEAST_PIXELS)).toBe(15)
    // From where its share is more than that it keeps its share: on a tile at its ceiling, 19 px.
    expect(restTallOnScreen(WORK_MOST_PIXELS)).toBeCloseTo(0.68 * 28)
    expect(restTallOnScreen(24)).toBeCloseTo(0.68 * 24)
  })

  it('fades and steps back with its shape, and is gone with it', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(256)
    const frame = fortyAtB()
    let counts = writeItems(frame, sceneOf(doc, routes, arrivals, { nodeEmphasis: () => 0.25 }), buffers)
    const chip = sprites(buffers.data, counts.sprites).find((sprite) => sprite.tileHalf > 0)!
    expect(chip.opacity).toBeCloseTo(0.25)
    counts = writeItems(frame, sceneOf(doc, routes, arrivals, { nodeDrawn: () => false }), buffers)
    expect(counts.sprites).toBe(0)
  })
})

describe('how large a tile is on screen', () => {
  const work = ITEM_SIZE / 2
  const call = CALL_SIZE / 2

  it('is as large as it is in the world between its floor and its ceiling', () => {
    // At 100% one world unit is one pixel: 18 px, and a call 11.
    expect(tileHalfOnScreen(work, 1) * 2).toBe(18)
    expect(tileHalfOnScreen(call, 1) * 2).toBe(11)
    expect(tileHalfOnScreen(work, 0.75) * 2).toBeCloseTo(13.5)
    expect(tileHalfOnScreen(work, 1.5) * 2).toBeCloseTo(27)
  })

  it('is never under 9 px across, a call never under 6', () => {
    for (const zoom of [0.5, 0.4, 0.2, 0.05, 0.001]) {
      expect(tileHalfOnScreen(work, zoom) * 2).toBe(WORK_LEAST_PIXELS)
      expect(tileHalfOnScreen(call, zoom) * 2).toBe(CALL_LEAST_PIXELS)
    }
    expect(WORK_LEAST_PIXELS).toBe(9)
    expect(CALL_LEAST_PIXELS).toBe(6)
  })

  it('is never over 28 px across, a call never over 17, however far the view is zoomed in', () => {
    for (const zoom of [1.6, 2, 4, 40]) {
      expect(tileHalfOnScreen(work, zoom) * 2).toBe(WORK_MOST_PIXELS)
      expect(tileHalfOnScreen(call, zoom) * 2).toBe(CALL_MOST_PIXELS)
    }
    expect(WORK_MOST_PIXELS).toBe(28)
    expect(CALL_MOST_PIXELS).toBe(17)
  })

  it('keeps the limits of a piece of work for work on a layer that is a ghost, and those of a call for a call there', () => {
    // On a ghosted layer work is drawn at eight tenths of its size: still a piece of work, still a call.
    expect(work * 0.8).toBeGreaterThan(CALL_HALF_BELOW)
    expect(call).toBeLessThan(CALL_HALF_BELOW)
    expect(tileHalfOnScreen(work * 0.8, 0.1) * 2).toBe(WORK_LEAST_PIXELS)
    expect(tileHalfOnScreen(work * 0.8, 10) * 2).toBe(WORK_MOST_PIXELS)
    expect(tileHalfOnScreen(call * 0.8, 0.1) * 2).toBe(CALL_LEAST_PIXELS)
    expect(tileHalfOnScreen(call * 0.8, 10) * 2).toBe(CALL_MOST_PIXELS)
  })

  it('prints the glyph from 14 px across up, and none at the floor: the tile is its colour alone', () => {
    expect(GLYPH_FROM_PIXELS).toBe(14)
    expect(glyphStrength(14)).toBe(1)
    expect(glyphStrength(28)).toBe(1)
    expect(glyphStrength(WORK_LEAST_PIXELS)).toBe(0)
    expect(glyphStrength(CALL_LEAST_PIXELS)).toBe(0)
    // Fading out over the one pixel below 14, never back in.
    const fading = [13.75, 13.5, 13.25].map(glyphStrength)
    for (let i = 0; i < fading.length; i++) {
      expect(fading[i]).toBeGreaterThan(0)
      expect(fading[i]).toBeLessThan(i === 0 ? 1 : fading[i - 1])
    }
    // "Below that it is its kind's colour" (6.4): a tile of 13 px or less carries nothing, not even a faint glyph.
    for (const across of [13, 12.6, 12, 11, 10.8]) expect(glyphStrength(across)).toBe(0)
    // A call at 100% is 11 px: no glyph; a piece of work is 18: its glyph in full.
    expect(glyphStrength(tileHalfOnScreen(call, 1) * 2)).toBe(0)
    expect(glyphStrength(tileHalfOnScreen(work, 1) * 2)).toBe(1)
  })
})

describe('where the pointer finds a tile that is drawn over something else', () => {
  it('finds it where it is when nothing it is drawn over lies in front of it', () => {
    expect(foundBefore(5215, [])).toBe(5215)
    // A name tab behind the tile is found after it either way.
    expect(foundBefore(5215, [6000])).toBe(5215)
  })

  it('finds it just in front of the name tab of the sheet above, which it is drawn over', () => {
    // Work on its way between two layers, seen past the edge of the sheet above (the reference, 3D at 20%).
    expect(foundBefore(5215.47, [4403.9])).toBeLessThan(4403.9)
    expect(foundBefore(5215.47, [4403.9])).toBeGreaterThan(4403.9 - 2)
  })

  it('finds it in front of the nearest of several, in whatever order they are given', () => {
    const at = foundBefore(5215, [4403, 3900, 7000])
    expect(at).toBeLessThan(3900)
    expect(foundBefore(5215, [3900, 7000, 4403])).toBe(at)
  })

  it('never finds it behind the eye', () => {
    expect(foundBefore(3, [0.2])).toBe(0)
  })
})

/** The items of the tiles written, in the order they were staged (no camera: that is the order drawn). */
function tilesOf(buffers: ReturnType<typeof createItemBuffers>, count: number) {
  return sprites(buffers.data, count)
    .map((sprite, index) => ({ ...sprite, item: buffers.item[index] }))
    .filter((sprite) => sprite.tileHalf === 0)
}

describe('at most twelve at a shape, the followed work among them', () => {
  it('draws followed work that stands further back in the last place of the line, with its ring', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(256)
    const line = Array.from({ length: 12 }, (_, slot) => resting(slot, 'waiting', slot))
    // As the reader gives it: after the twelve, with its true place in the line.
    line.push(resting(99, 'waiting', 30, { followed: true }))
    const counts = writeItems(frameOf([], line, { b: { waiting: 39 } }), sceneOf(doc, routes, arrivals), buffers)
    const tiles = tilesOf(buffers, counts.sprites)
    expect(tiles).toHaveLength(MAX_AT_SHAPE)
    expect(tiles.map((tile) => tile.item)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 99])
    expect(tiles.filter((tile) => tile.ring === 1).map((tile) => tile.item)).toEqual([99])
    // Where the twelfth of the line would stand.
    const last = new Float32Array(3)
    lineSpot(doorOf(doc, doc.nodes.b, arrivals.get('b')!, routes), 11, last)
    expect(tiles[11].x).toBeCloseTo(last[0], 3)
    expect(tiles[11].z).toBeCloseTo(last[2], 3)
  })

  it('leaves followed work where it stands when its own place is drawn', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(256)
    const line = Array.from({ length: 12 }, (_, slot) => resting(slot, 'waiting', slot, { followed: slot === 3 }))
    const counts = writeItems(frameOf([], line), sceneOf(doc, routes, arrivals), buffers)
    const tiles = tilesOf(buffers, counts.sprites)
    expect(tiles.map((tile) => tile.item)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    expect(tiles.filter((tile) => tile.ring === 1).map((tile) => tile.item)).toEqual([3])
  })

  it('keeps a place for followed work among those worked on and among those held', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(256)
    const worked = Array.from({ length: 12 }, (_, slot) => resting(slot, 'working', slot))
    worked.push(resting(99, 'working', 20, { followed: true }))
    let counts = writeItems(frameOf([], worked, { b: { working: 30 } }), sceneOf(doc, routes, arrivals), buffers)
    let tiles = tilesOf(buffers, counts.sprites)
    expect(tiles.map((tile) => tile.item)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 99])
    expect(tiles.filter((tile) => tile.ring === 1)).toHaveLength(1)
    const held = Array.from({ length: 12 }, (_, slot) => resting(slot, 'held', slot, { reason: 'answer' }))
    held.push(resting(99, 'held', 40, { reason: 'answer', followed: true }))
    counts = writeItems(frameOf([], held, { b: { held: 50 } }), sceneOf(doc, routes, arrivals), buffers)
    tiles = tilesOf(buffers, counts.sprites)
    expect(tiles).toHaveLength(MAX_AT_SHAPE)
    expect(tiles[11].item).toBe(99)
    expect(tiles[11].ring).toBe(1)
  })

  it('gives several pieces of followed work the last places, in their order, and no more than are needed', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(256)
    const line = Array.from({ length: 12 }, (_, slot) => resting(slot, 'waiting', slot))
    line.push(resting(98, 'waiting', 40, { followed: true }), resting(99, 'waiting', 41, { followed: true }))
    const counts = writeItems(frameOf([], line), sceneOf(doc, routes, arrivals), buffers)
    const tiles = tilesOf(buffers, counts.sprites)
    expect(tiles.map((tile) => tile.item)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 98, 99])
    expect(tiles.filter((tile) => tile.ring === 1)).toHaveLength(2)
  })

  it('counts the line, the work on the shape, the work held and the tile for the work inside as one twelve', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(512)
    const all = []
    for (let i = 0; i < 12; i++) all.push(resting(i, 'waiting', i), resting(100 + i, 'working', i), resting(200 + i, 'held', i, { reason: 'answer' }))
    const counts = writeItems(frameOf([], all, { b: { waiting: 12, working: 12, held: 12, inside: 3 } }), sceneOf(doc, routes, arrivals), buffers)
    const tiles = tilesOf(buffers, counts.sprites)
    expect(tiles).toHaveLength(MAX_AT_SHAPE)
    // Shared as the reader shares its twelve: none of the three is crowded out, and the first of each are the ones drawn.
    expect(tiles.filter((tile) => tile.item >= 0 && tile.item < 100).map((tile) => tile.item)).toEqual([0, 1, 2, 3])
    expect(tiles.filter((tile) => tile.item >= 100 && tile.item < 200).map((tile) => tile.item)).toEqual([100, 101, 102, 103])
    expect(tiles.filter((tile) => tile.item >= 200).map((tile) => tile.item)).toEqual([200, 201, 202])
    expect(tiles.filter((tile) => tile.item === doorwayCode(0))).toHaveLength(1)
  })

  it('gives a short line all it asks for and the long one the rest', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(256)
    // What the reader gives for a long line at a shape with one being worked on, inside its own diagram.
    const all = [...Array.from({ length: 11 }, (_, slot) => resting(slot, 'waiting', slot)), resting(50, 'working', 0)]
    const counts = writeItems(frameOf([], all, { b: { waiting: 245, working: 1, inside: 1 } }), sceneOf(doc, routes, arrivals), buffers)
    const tiles = tilesOf(buffers, counts.sprites)
    expect(tiles).toHaveLength(MAX_AT_SHAPE)
    expect(tiles.filter((tile) => tile.item >= 0 && tile.item < 50)).toHaveLength(10)
  })

  it('keeps the place of work that is still arriving: the line is drawn as far as its places go', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(256)
    // The first in line is still on its connector: the picture has the places 1 to 11 at the door.
    const line = Array.from({ length: 11 }, (_, i) => resting(i + 1, 'waiting', i + 1))
    const counts = writeItems(frameOf([], line), sceneOf(doc, routes, arrivals), buffers)
    expect(tilesOf(buffers, counts.sprites).map((tile) => tile.item)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  })
})

describe('what is lit', () => {
  it('steps work back with the shape it is at and the connector it is on', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(64)
    const frame = frameOf([moving(1, 0.5, { count: 4 })], [resting(2, 'working', 0), resting(3, 'waiting', 0)], { b: { inside: 2 } })
    const dimmed = sceneOf(doc, routes, arrivals, { nodeEmphasis: () => 0.25, edgeEmphasis: () => 0.25 })
    const counts = writeItems(frame, dimmed, buffers)
    // The moving tile and its count, two resting tiles, the tile for the work inside and its count.
    expect(counts.sprites).toBe(6)
    expect(counts.faint).toBe(6)
    for (const sprite of sprites(buffers.data, 6)) expect(sprite.opacity).toBeCloseTo(0.25, 5)
    // What is lit, and everything when nothing is: as usual.
    const lit = sceneOf(doc, routes, arrivals, { nodeEmphasis: (id) => (id === 'b' ? 1 : 0.25), edgeEmphasis: () => 1 })
    writeItems(frame, lit, buffers)
    for (const sprite of sprites(buffers.data, 6)) expect(sprite.opacity).toBe(1)
    writeItems(frame, sceneOf(doc, routes, arrivals), buffers)
    for (const sprite of sprites(buffers.data, 6)) expect(sprite.opacity).toBe(1)
  })

  it('steps back with a fading layer and with what is lit at once', () => {
    const { doc, routes, arrivals } = twoBoxes()
    const buffers = createItemBuffers(64)
    const scene = sceneOf(doc, routes, arrivals, {
      nodeEmphasis: () => 0.25,
      layerFade: (_id, out) => {
        out.strength = 0.4
        out.scale = 1
      },
    })
    writeItems(frameOf([], [resting(2, 'working', 0)]), scene, buffers)
    expect(sprites(buffers.data, 1)[0].opacity).toBeCloseTo(0.1, 5)
  })
})

describe('the marks the run prints', () => {
  it('can draw every mark it names as itself', () => {
    for (const [reason, glyph] of Object.entries(REASON_GLYPHS)) expect(hasMark(glyph), `held for ${reason}: ${glyph}`).toBe(true)
    expect(hasMark(INSIDE_GLYPH)).toBe(true)
    expect(hasMark(WARNING_MARK)).toBe(true)
    expect(hasMark(UNKNOWN_MARK)).toBe(true)
  })

  it('says what held work waits for, not only that something is wrong: coins for the budget, a bolt for a crash', () => {
    expect(REASON_GLYPHS.budget).toBe('coins')
    expect(REASON_GLYPHS.crash).toBe('zap')
    // No reason is a warning sign: those say that something is wrong and not what.
    for (const glyph of Object.values(REASON_GLYPHS)) expect(['triangle-alert', 'octagon-alert']).not.toContain(glyph)
    // Two coins: one whole, and as much of the other as shows past it.
    expect(markNodes('coins')).toEqual([
      ['circle', { cx: '8', cy: '8', r: '6' }],
      ['path', { d: 'M18.09 10.37A6 6 0 1 1 10.34 18' }],
    ])
    // The bolt is the glyph set's own.
    expect(markNodes('zap')?.[0][0]).toBe('path')
    // A kind of work may still name the octagon as its glyph.
    expect(hasMark('octagon-alert')).toBe(true)
  })

  it('has the three marks the design names, and a warning that is a triangle, not a tick', () => {
    expect(REASON_GLYPHS.answer).toBe('hourglass')
    expect(REASON_GLYPHS.machine).toBe('plug')
    expect(REASON_GLYPHS.hours).toBe('moon')
    expect(WARNING_MARK).toBe('triangle-alert')
    expect(markNodes(WARNING_MARK)).not.toEqual(markNodes('square-check'))
    expect(markNodes(WARNING_MARK)?.[0][1].d).toContain('21.73 18')
  })

  it('can draw the glyph of every built-in kind of work', () => {
    for (const kind of WORK_KINDS) expect(hasMark(kind.glyph), `${kind.id}: ${kind.glyph}`).toBe(true)
  })

  it('has no drawing for a glyph nobody has: the caller draws the dot', () => {
    expect(markNodes('no-such-glyph')).toBeNull()
    expect(markNodes(UNKNOWN_MARK)).not.toBeNull()
  })
})

describe('the cells of the atlas', () => {
  it('gives each key a cell, paints it once, and keeps the first for the spare', () => {
    const painted: Array<[string, number]> = []
    const book = createCellBook(4, (key, cell) => painted.push([key, cell]), 'spare')
    expect(painted).toEqual([['spare', 0]])
    expect(book.cellOf('a')).toBe(1)
    expect(book.cellOf('b')).toBe(2)
    expect(book.cellOf('a')).toBe(1)
    expect(painted).toEqual([
      ['spare', 0],
      ['a', 1],
      ['b', 2],
    ])
  })

  it('prints over the cell that has gone longest unasked, never over one asked for in the same frame', () => {
    const painted: Array<[string, number]> = []
    const book = createCellBook(4, (key, cell) => painted.push([key, cell]), 'spare')
    book.begin()
    const a = book.cellOf('a')
    const b = book.cellOf('b')
    const c = book.cellOf('c')
    expect([a, b, c]).toEqual([1, 2, 3])
    // Every cell is in use in this frame: a fourth key gets the spare, and what was staged keeps its drawing.
    expect(book.cellOf('d')).toBe(0)
    expect(book.cellOf('a')).toBe(a)
    expect(book.cellOf('b')).toBe(b)
    expect(book.cellOf('c')).toBe(c)
    // The next frame shows b and c only: d takes the cell of a, which nothing shows any more.
    book.begin()
    book.cellOf('b')
    book.cellOf('c')
    expect(book.cellOf('d')).toBe(a)
    expect(painted[painted.length - 1]).toEqual(['d', a])
    // And a, asked for again in that same frame, finds every cell in use.
    expect(book.cellOf('a')).toBe(0)
    const keys: string[] = []
    book.each((key) => keys.push(key))
    expect(keys.sort()).toEqual(['b', 'c', 'd', 'spare'])
  })
})

describe('how high a badge stands', () => {
  it('stands over the rows of work on the shape, one row when there is no run', () => {
    const { doc } = twoBoxes()
    const node = doc.nodes.b
    const none = badgeRise(node, null, true)
    expect(badgeRise(node, { ...NOW, working: 3 }, true)).toBe(none)
    // Seven fit side by side on a shape 160 wide: the eighth starts a second row.
    expect(workRow(160)).toBe(7)
    expect(badgeRise(node, { ...NOW, working: 8 }, true)).toBe(none + ITEM_PITCH)
    // The tile for the work inside the shape counts as one of them.
    expect(badgeRise(node, { ...NOW, working: 7, inside: 2 }, true)).toBe(none + ITEM_PITCH)
    expect(badgeRise(node, null, false)).toBeGreaterThan(none)
  })
})
