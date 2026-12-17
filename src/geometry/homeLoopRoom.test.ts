import { describe, expect, it } from 'vitest'
import { SLACK } from '../api/check'
import type { ArchDocument, NodeItem, Vec2 } from '../model/types'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { crowdedHomeLoops, HOME_LOOP_RULES, homeLoopByHand, layoutHomeLoops, ringPoint, shownSpans } from './homeLoopLayout'
import type { LaidHomeLoop } from './homeLoopLayout'
import { homeLoopRoom } from './homeLoopRoom'
import type { HomeLoopRoom, HomeLoopRoomAsked, NameUnder } from './homeLoopRoom'
import { drawingOf, movedTo } from './testing/homeLoops'
import type { Placed } from './testing/homeLoops'

/** Two boxes 560 apart: a loop from the first to the second is 464 long and 269.12 wide, its way out along the north. */
const BOX = { width: 160, depth: 80 }
const A: Placed = { id: 'A', x: 0, z: 0, ...BOX }
const B: Placed = { id: 'B', x: 560, z: 0, ...BOX }
const HALF_WIDTH = 134.56
/** A third box over the middle of the way out, its middle this far north. */
const third = (north = 120): Placed => ({ id: 'C', x: 280, z: -north, ...BOX })
const small = (id: string, x: number, z: number, side = 20): Placed => ({ id, x, z, width: side, depth: side })

function drawing(shapes: Placed[], pairs: (readonly [string, string])[] = [], grid = 20): ArchDocument {
  const doc = drawingOf(shapes, pairs)
  doc.settings.gridSize = grid
  return doc
}

/** What the release of a drag hands in: every shape shown, no layer out of hand and no name under a shape, unless told. */
function handed(doc: ArchDocument, more: Partial<HomeLoopRoomAsked> = {}): HomeLoopRoomAsked {
  const shown = more.shown ?? new Set(Object.keys(doc.nodes))
  return { shown, crowdedBefore: crowdedHomeLoops(layoutHomeLoops(doc, { shown })), inert: () => false, nameOnStage: () => null, ...more }
}

/** A name as it lies on the stage, level under a shape: this far either way of the shape's middle, from `top` to `bottom` south of it. */
function nameUnder(shape: NodeItem, halfWidth: number, top: number, bottom: number): NameUnder {
  const { x, z } = shape.position
  return { corners: [{ x: x - halfWidth, z: z + top }, { x: x + halfWidth, z: z + top }, { x: x + halfWidth, z: z + bottom }, { x: x - halfWidth, z: z + bottom }] }
}

const roomFor = (doc: ArchDocument, more: Partial<HomeLoopRoomAsked> = {}, home = 'A', end = 'B'): HomeLoopRoom => homeLoopRoom(doc, home, end, handed(doc, more))

/** The new loop as a hand would lay it. */
function laidBetween(doc: ArchDocument, home = 'A', end = 'B'): LaidHomeLoop {
  const answer = homeLoopByHand(doc, home, end, new Set(Object.keys(doc.nodes)))
  if (answer.why !== null) throw new Error(`No loop from ${home} to ${end}: ${answer.why}.`)
  return answer.laid
}

describe('which shapes the line of a new loop would cover', () => {
  it('a box that stands on the way out is covered, and the two ends of the loop are not', () => {
    expect(roomFor(drawing([A, B, third()])).covered).toEqual(['C'])
  })

  it('a shape that the line passes nearer than the gap between loops is covered, and one that it passes further off is not', () => {
    const southSideAt = (off: number) => third(HALF_WIDTH + off + BOX.depth / 2)
    expect(roomFor(drawing([A, B, southSideAt(HOME_LOOP_RULES.gap - 1)])).covered).toEqual(['C'])
    expect(roomFor(drawing([A, B, southSideAt(HOME_LOOP_RULES.gap + 1)])).covered).toEqual([])
  })

  it('a small shape between two of the points at which a long loop is held is covered', () => {
    const far: Placed = { ...B, x: 3200 }
    const laid = laidBetween(drawing([A, far]))
    const between = ringPoint(laid, 1.5 * Math.PI + Math.PI / HOME_LOOP_RULES.samples)
    expect(roomFor(drawing([A, far, small('S', between.x, between.z, 10)])).covered).toEqual(['S'])
  })

  it('a shape on the part of the line that is hidden under an end is not covered', () => {
    const { homeTip } = laidBetween(drawing([A, B]))
    expect(roomFor(drawing([A, B, small('S', homeTip.x, homeTip.z, 10)])).covered).toEqual([])
  })

  it('a shape on the part of the line that is hidden under the name of an end is not covered', () => {
    // A wide shape that wears a long name underneath, written large: the way back of its loop runs under that name for about 120.
    const named = (label: string, more: Placed[] = []): ArchDocument => {
      const doc = drawing([{ id: 'A', x: 0, z: 0, width: 600, depth: 80, kind: 'person' }, { ...B, x: 1400 }, ...more])
      Object.assign(doc.nodes.A, { label, style: { ...doc.nodes.A.style, fontSize: 40 } })
      return doc
    }
    const name = 'A name of several words that takes two lines or three'
    const doc = named(name)
    const laid = laidBetween(doc)
    const { wayBack } = shownSpans(laid, doc.nodes.A, doc.nodes.B)
    expect(wayBack).toHaveLength(2)
    const hidden = ringPoint(laid, (wayBack[0].to + wayBack[1].from) / 2)
    const onIt = small('S', hidden.x, hidden.z, 10)
    expect(roomFor(named(name, [onIt])).covered).toEqual([])
    expect(roomFor(named('', [onIt])).covered).toEqual(['S'])
  })

  it('a shape under whose name the line runs is covered', () => {
    const doc = drawing([A, B, third(HALF_WIDTH + 60)])
    expect(roomFor(doc).covered).toEqual([])
    expect(roomFor(doc, { nameOnStage: (shape) => (shape.id === 'C' ? nameUnder(shape, 60, 40, 70) : null) }).covered).toEqual(['C'])
  })

  it('the name under a turned shape is taken where it lies on the stage: no corner of it is turned again', () => {
    // A small shape turned a quarter, well north of the line; its name lies level under it, across the line.
    const doc = drawing([A, B, { ...small('C', 280, -(HALF_WIDTH + 60)), rotation: 90 }])
    expect(roomFor(doc).covered).toEqual([])
    expect(roomFor(doc, { nameOnStage: (shape) => (shape.id === 'C' ? nameUnder(shape, 30, 20, 70) : null) }).covered).toEqual(['C'])
    // The same room a quarter round the shape, as it would lie turned with it, is beside the line.
    const aside = (shape: NodeItem): NameUnder => ({ corners: nameUnder(shape, 30, 20, 70).corners.map(({ x, z }) => ({ x: shape.position.x - (z - shape.position.z), z: shape.position.z + (x - shape.position.x) })) })
    expect(roomFor(doc, { nameOnStage: (shape) => (shape.id === 'C' ? aside(shape) : null) }).covered).toEqual([])
  })

  it('a turned shape is asked as it stands', () => {
    const upright: Placed = { ...third(230), rotation: 90 }
    expect(roomFor(drawing([A, B, third(230)])).covered).toEqual([])
    expect(roomFor(drawing([A, B, upright])).covered).toEqual(['C'])
  })

  it('a shape wholly inside the ring is not covered', () => {
    expect(roomFor(drawing([A, B, third(0)])).covered).toEqual([])
  })

  it('a zone and a shape that is not shown are not covered', () => {
    expect(roomFor(drawing([A, B, { ...third(), kind: 'zone' }])).covered).toEqual([])
    expect(roomFor(drawing([A, B, third()]), { shown: new Set(['A', 'B']) }).covered).toEqual([])
  })

  it('a loop that covers nothing names no shape, and neither does one that a hand may not lay', () => {
    expect(roomFor(drawing([A, B])).covered).toEqual([])
    // The two have their loop; the two lie on each other; the end is no shape of the drawing.
    expect(roomFor(drawing([A, B, third()], [['A', 'B']])).covered).toEqual([])
    expect(roomFor(drawing([A, { ...A, id: 'B' }, third()])).covered).toEqual([])
    expect(roomFor(drawing([A, B, third()]), {}, 'A', 'nobody').covered).toEqual([])
  })

  it('the covered shapes are named innermost first, two as far in by their ids, whatever order the drawing stores them in', () => {
    // Their middles stand 90, 120, 120 and 140 north of the straight line from tip to tip.
    const inTheWay = [small('U', 280, -140), small('T', 380, -120), small('V', 120, -90), small('S', 180, -120)]
    const orders = [[A, B, ...inTheWay], [...inTheWay, B, A], [inTheWay[2], A, inTheWay[0], inTheWay[3], B, inTheWay[1]]]
    for (const shapes of orders) expect(roomFor(drawing(shapes)).covered).toEqual(['V', 'S', 'T', 'U'])
  })

  it('the drawing is what it was after the answer, every shape the very object', () => {
    const doc = drawing([A, B, third(), small('S', 180, -120)], [['B', 'C']])
    const [written, shapes] = [JSON.stringify(doc), { ...doc.nodes }]
    roomFor(doc)
    expect(JSON.stringify(doc)).toBe(written)
    for (const [id, shape] of Object.entries(shapes)) expect(doc.nodes[id]).toBe(shape)
  })
})

const to = (id: string, x: number, z: number) => ({ id, to: { x, z } })

function locked(doc: ArchDocument, id: string): ArchDocument {
  doc.nodes[id].locked = true
  return doc
}

describe('where each covered shape steps aside', () => {
  const NAME_UNDER_C: Partial<HomeLoopRoomAsked> = { nameOnStage: (shape) => (shape.id === 'C' ? nameUnder(shape, 60, 40, 70) : null) }

  it('the box over the way out goes 80 north, and 120 with a name under it, whichever way the loop runs; its two ends stay', () => {
    const doc = drawing([A, B, third()])
    const laid = laidBetween(doc)
    expect([laid.rx, laid.centre.x, laid.centre.z]).toEqual([232, 280, 0])
    expect(laid.ry).toBeCloseTo(HALF_WIDTH, 9)
    expect(ringPoint(laid, 1.5 * Math.PI).z).toBeCloseTo(-HALF_WIDTH, 9)
    expect(ringPoint(laid, Math.PI + Math.acos(80 / 232)).z).toBeCloseTo(-126.31, 2)
    for (const [home, end] of [['A', 'B'], ['B', 'A']]) {
      expect(roomFor(doc, {}, home, end).moves).toEqual([to('C', 280, -200)])
      expect(roomFor(doc, NAME_UNDER_C, home, end).moves).toEqual([to('C', 280, -240)])
    }
  })

  it('a shape steps outward and never into the ring, also where that is the shorter way', () => {
    // 60 south would clear the line as well: the box would then stand inside the ring.
    expect(roomFor(drawing([A, B, third(60)])).covered).toEqual([])
    expect(roomFor(drawing([A, B, third()])).moves).toEqual([to('C', 280, -200)])
  })

  it('a shape whose middle stands on the straight line from tip to tip goes the way that takes fewer steps, and on the side of the way out where both take as many', () => {
    const across: Placed = { id: 'C', x: 280, z: 0, width: 40, depth: 300 }
    expect(roomFor(drawing([A, B, across])).moves).toEqual([to('C', 280, -320)])
    expect(roomFor(drawing([A, B, across]), { nameOnStage: (shape) => (shape.id === 'C' ? nameUnder(shape, 20, 150, 180) : null) }).moves).toEqual([to('C', 280, 320)])
  })

  it('a shape on which the moved one would lie goes on the same way', () => {
    const answer = roomFor(drawing([A, B, third(), { ...third(260), id: 'D' }]))
    expect(answer.covered).toEqual(['C'])
    expect(answer.moves).toEqual([to('C', 280, -200), to('D', 280, -280)])
  })

  it('two shapes may touch, and lie as far on each other as the check of a drawing lets them, before one pushes the other', () => {
    const beside = (over: number): Placed => ({ ...third(280 - over), id: 'D' })
    for (const over of [0, 2 * SLACK - 1]) expect(roomFor(drawing([A, B, third(), beside(over)])).moves).toEqual([to('C', 280, -200)])
    expect(roomFor(drawing([A, B, third(), beside(2 * SLACK + 1)])).moves).toHaveLength(2)
  })

  it('a shape that stays is gone round: the moved shape lands beyond it', () => {
    const doc = locked(drawing([A, B, third(), { ...third(260), id: 'D' }]), 'D')
    expect(roomFor(doc).moves).toEqual([to('C', 280, -340)])
  })

  it('a shape that is not shown is in the way of no move', () => {
    const doc = locked(drawing([A, B, third(), { ...third(260), id: 'D' }]), 'D')
    expect(roomFor(doc, { shown: new Set(['A', 'B', 'C']) }).moves).toEqual([to('C', 280, -200)])
  })

  it('a covered shape that has a place inside its zone moves within it, and the zone stays', () => {
    const zone: Placed = { id: 'Z', x: 280, z: -200, width: 200, depth: 400, kind: 'zone' }
    const answer = roomFor(drawing([A, B, third(), zone]))
    expect(answer.covered).toEqual(['C'])
    expect(answer.moves).toEqual([to('C', 280, -200)])
  })

  it('a place under the line of a loop that stands is no place: the shape lands beyond that line', () => {
    const others: Placed[] = [{ id: 'D', x: 100, z: -280 }, { id: 'E', x: 460, z: -280 }]
    expect(roomFor(drawing([A, B, third(), ...others])).moves).toEqual([to('C', 280, -200)])
    // The way back of the loop from D to E runs 3.5 south of the place that the box would take.
    expect(roomFor(drawing([A, B, third(), ...others], [['D', 'E']])).moves).toEqual([to('C', 280, -280)])
  })

  it('a loop of the moved shape itself bars no place', () => {
    // The loop from C to F runs under the place that C takes.
    expect(roomFor(drawing([A, B, third(), { id: 'F', x: 280, z: -520 }], [['C', 'F']])).moves).toEqual([to('C', 280, -200)])
  })

  it.each([30, 45])('on a loop that runs at %i degrees the moved shape keeps its offset to the grid, stands outward and clear, and one step less is no place', (degrees) => {
    const turn = (degrees * Math.PI) / 180
    const far: Placed = { ...B, x: 560 * Math.cos(turn), z: 560 * Math.sin(turn) }
    const laid = laidBetween(drawing([A, far]))
    const onTheWayOut = ringPoint(laid, 1.5 * Math.PI)
    const stood: Vec2 = { x: Math.round(onTheWayOut.x / 20) * 20 + 3, z: Math.round(onTheWayOut.z / 20) * 20 + 7 }
    const doc = drawing([A, far, small('C', stood.x, stood.z, 40)])
    const { covered, moves } = roomFor(doc)
    expect(covered).toEqual(['C'])
    expect(moves).toHaveLength(1)
    const [{ to: place }] = moves
    expect([(place.x - stood.x) % 20, (place.z - stood.z) % 20].map(Math.abs)).toEqual([0, 0])
    // The way out lies against the direction across the loop.
    const outward = (at: Vec2) => -((at.x - laid.centre.x) * laid.across.x + (at.z - laid.centre.z) * laid.across.z)
    expect(outward(place)).toBeGreaterThan(outward(stood))
    expect(roomFor(movedTo(doc, 'C', place.x, place.z)).covered).toEqual([])
    const stepped = (steps: number): Vec2 => ({ x: stood.x + 20 * Math.round(-steps * laid.across.x), z: stood.z + 20 * Math.round(-steps * laid.across.z) })
    const taken = Array.from({ length: 60 }, (_, at) => at + 1).find((steps) => stepped(steps).x === place.x && stepped(steps).z === place.z) ?? 0
    expect(taken).toBeGreaterThan(1)
    for (let steps = 1; steps < taken; steps++) expect(roomFor(movedTo(doc, 'C', stepped(steps).x, stepped(steps).z)).covered, `${steps} steps`).toEqual(['C'])
  })

  it.each([0, -5, Number.NaN])('on a grid of %d a shape steps by 1', (grid) => {
    // Its south side stands 5.44 off the line and must stand 20 off.
    expect(roomFor(drawing([A, B, third(180)], [], grid)).moves).toEqual([to('C', 280, -195)])
  })

  it('the answer is the same whatever order the shapes are stored in', () => {
    const others = [small('U', 280, -140), small('T', 380, -120), small('V', 120, -90), small('S', 180, -120), small('W', 280, -170), { id: 'D', x: 100, z: -480 }, { id: 'E', x: 460, z: -480 }, { id: 'G', x: 820, z: -480 }]
    const orders = [[A, B, ...others], [...others, B, A], [others[2], A, others[6], others[0], others[7], others[3], B, others[1], others[4], others[5]]]
    const [first, ...rest] = orders.map((shapes) => roomFor(drawing(shapes, [['D', 'E'], ['E', 'G']])))
    expect(first.moves.map((move) => move.id)).toEqual(['V', 'S', 'T', 'U', 'W'])
    for (const answer of rest) expect(answer).toEqual(first)
  })
})

describe('why no shape steps aside', () => {
  const stopped = (why: string, shape: string, covered = [shape]): HomeLoopRoom => ({ covered, moves: [], refused: { why, shape } }) as HomeLoopRoom
  const FAR = { inert: (layer: string) => layer === 'far' }

  it('every covered shape that is cleared is no reason', () => {
    expect(roomFor(drawing([A, B])).refused).toBeNull()
    expect(roomFor(drawing([A, B, third()])).refused).toBeNull()
  })

  it('a covered shape that is locked, or whose layer is, stops every move', () => {
    const others = [small('S', 180, -120)]
    expect(roomFor(locked(drawing([A, B, third(), ...others]), 'S'))).toEqual(stopped('locked', 'S', ['C', 'S']))
    const doc = drawing([A, B, third(), { ...others[0], layer: 'far' }])
    Object.assign(doc.layers.find((layer) => layer.id === 'far') ?? {}, { locked: true })
    expect(roomFor(doc)).toEqual(stopped('locked', 'S', ['C', 'S']))
  })

  it('a covered shape whose layer takes no press stops every move, and one that is not covered stays and is gone round', () => {
    expect(roomFor(drawing([A, B, { ...third(), layer: 'far' }]), FAR)).toEqual(stopped('inert', 'C'))
    const answer = roomFor(drawing([A, B, third(), { ...third(260), id: 'D', layer: 'far' }]), FAR)
    expect(answer).toEqual({ covered: ['C'], moves: [to('C', 280, -340)], refused: null })
  })

  it('a shape whose nearest clear place lies outside its zone, or in a zone that it did not stand in, is held by its zone', () => {
    const own: Placed = { id: 'Z', x: 280, z: -120, width: 200, depth: 120, kind: 'zone' }
    expect(roomFor(drawing([A, B, third(), own]))).toEqual(stopped('zone', 'C'))
    const another: Placed = { id: 'Z', x: 280, z: -220, width: 200, depth: 100, kind: 'zone' }
    expect(roomFor(drawing([A, B, third(), another]))).toEqual(stopped('zone', 'C'))
  })

  it('eight shapes step aside, and a ninth stops every move', () => {
    const laid = laidBetween(drawing([A, B]))
    const onTheLine = Array.from({ length: 9 }, (_, at) => {
      const { x, z } = ringPoint(laid, Math.PI + ((40 + 12.5 * at) * Math.PI) / 180)
      return small(`S${at + 1}`, x, z)
    })
    const eight = roomFor(drawing([A, B, ...onTheLine.slice(0, 8)]))
    expect(eight.refused).toBeNull()
    expect(eight.moves.map((move) => move.id).sort()).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'])
    // The one over the middle of the way out stands furthest from the line from tip to tip: its turn is the ninth.
    const nine = roomFor(drawing([A, B, ...onTheLine]))
    expect(nine.covered).toHaveLength(9)
    expect(nine).toEqual(stopped('tooMany', 'S5', [...nine.covered]))
  })

  it('a shape with no place within sixty steps of the grid stops every move', () => {
    // On a grid of 1 the box would have to go 75 steps.
    expect(roomFor(drawing([A, B, third()], [], 1))).toEqual(stopped('noPlace', 'C'))
    expect(roomFor(drawing([A, B, third(194)], [], 1)).moves).toEqual([to('C', 280, -195)])
  })

  it('a shape with no place says what barred the nearest place that is clear of the new line', () => {
    // A locked shape lies over every place from 250 north on; nearer, the way back of the loop from D to E is in the way.
    const others: Placed[] = [{ id: 'D', x: 100, z: -280 }, { id: 'E', x: 460, z: -280 }, { id: 'W', x: 280, z: -975, width: 160, depth: 1450 }]
    expect(roomFor(locked(drawing([A, B, third(), ...others], [['D', 'E']]), 'W'))).toEqual(stopped('line', 'C'))
    // A locked shape lies over every place from 160 north on.
    expect(roomFor(locked(drawing([A, B, third(), { id: 'W', x: 280, z: -930, width: 160, depth: 1540 }]), 'W'))).toEqual(stopped('noPlace', 'C'))
  })

  it('moves after which the new loop would cover a shape are not made', () => {
    // The loop from C to B lies inside the new one while C stands near. With C 80 further north it lies beside it at B, and the new loop is 39.3 wide a side, not 134.56.
    expect(roomFor(drawing([A, B, third()], [['C', 'B']]))).toEqual({ covered: ['C'], moves: [to('C', 280, -200)], refused: null })
    expect(roomFor(drawing([A, B, third(), small('U', 280, -40)], [['C', 'B']]))).toEqual(stopped('line', 'U', ['C']))
  })

  it('moves that would crowd a loop that had room are not made', () => {
    const south = (apart: number): Placed[] => [{ id: 'E', x: 280 - apart, z: 400, width: 40, depth: 40 }, { id: 'F', x: 280 + apart, z: 400, width: 40, depth: 40 }]
    const pairs: [string, string][] = [['C', 'E'], ['C', 'F']]
    // Two loops from C to two shapes side by side in the south have less room between them the further north C stands.
    expect(roomFor(drawing([A, B, third(), ...south(100)], pairs))).toEqual({ covered: ['C'], moves: [to('C', 280, -200)], refused: null })
    expect(roomFor(drawing([A, B, third(), ...south(90)], pairs))).toEqual(stopped('line', 'C'))
  })

  it('a covered shape that never moves is said before a shape that finds no place, whichever stands further in', () => {
    const held: Placed = { id: 'Z', x: 120, z: -90, width: 40, depth: 40, kind: 'zone' }
    const doc = drawing([A, B, third(), small('V', 120, -90), held])
    expect(roomFor(doc)).toEqual(stopped('zone', 'V', ['V', 'C']))
    expect(roomFor(locked(doc, 'C'))).toEqual(stopped('locked', 'C', ['V', 'C']))
    expect(roomFor(locked(doc, 'V'))).toEqual(stopped('locked', 'V', ['V', 'C']))
  })

  it.each<[string, Placed[], (readonly [string, string])[], string, string]>([
    ['a place that is no number', [A, B, { ...third(), x: Number.NaN }], [], 'A', 'B'],
    ['an end at a place that is no number', [{ ...A, z: Number.NaN }, B, third()], [], 'A', 'B'],
    ['a size that is no number', [A, B, { ...third(), width: Number.NaN }], [], 'A', 'B'],
    ['a shape of no size', [A, B, { id: 'C', x: 280, z: -HALF_WIDTH, width: 0, depth: 0 }], [], 'A', 'B'],
    ['a turned shape', [A, B, { ...third(), rotation: 33 }], [], 'A', 'B'],
    ['two shapes at one place', [A, B, third(), { ...third(), id: 'D' }], [], 'A', 'B'],
    ['a loop round two shapes of two layers that lie over each other', [A, { ...A, id: 'B', layer: 'far' }, { ...third(60), x: 0 }], [], 'A', 'B'],
    ['a covered shape of 100,000 by 100,000', [A, B, { ...third(), width: 100000, depth: 100000 }], [], 'A', 'B'],
    ['a loop of the covered shape', [A, B, third()], [['C', 'A'], ['B', 'C']], 'A', 'B'],
  ])('nothing is thrown and every number of the answer is finite: %s', (_, shapes, pairs, home, end) => {
    for (const grid of [20, 0, Number.POSITIVE_INFINITY]) {
      const answer = roomFor(drawing(shapes, pairs, grid), {}, home, end)
      for (const { to: place } of answer.moves) expect([place.x, place.z].every(Number.isFinite), JSON.stringify(answer)).toBe(true)
      expect(answer.moves.length === 0 || answer.refused === null).toBe(true)
    }
  })

  it('a shape too large to clear the line stops every move', () => {
    expect(roomFor(drawing([A, B, { ...third(), width: 100000, depth: 100000 }])).refused).toEqual({ why: 'noPlace', shape: 'C' })
  })
})

describe('what an answer costs', () => {
  /** Boxes in rows of twenty south of the new loop, a loop between every fourth box and the next, and eight small shapes on the way out. */
  function crowd(boxes: number): ArchDocument {
    const laid = laidBetween(drawing([A, B]))
    const inTheWay = Array.from({ length: 8 }, (_, at) => {
      const { x, z } = ringPoint(laid, Math.PI + ((40 + 12.5 * at) * Math.PI) / 180)
      return small(`S${at}`, x, z)
    })
    const rows = Array.from({ length: boxes }, (_, at): Placed => ({ id: `n${at}`, x: 300 * (at % 20), z: 600 + 200 * Math.floor(at / 20) }))
    const pairs = rows.flatMap((_, at): [string, string][] => (at % 4 === 0 ? [[`n${at}`, `n${at + 1}`]] : []))
    return drawing([A, B, ...inTheWay, ...rows], pairs)
  }

  it('400 and 4,000 shapes and loops are each answered with eight moves', () => {
    for (const doc of [crowd(4000), crowd(400)]) expect(homeLoopRoom(doc, 'A', 'B', handed(doc)).moves).toHaveLength(8)
  })

  // The quickest of a dozen runs on each side, and a bound of 50: a busy machine does not turn the row, and an answer that grew by the square (100 times) still does.
  itByTheClock('ten times the shapes and loops take under 50 times as long to answer', () => {
    const [many, few] = [crowd(4000), crowd(400)].map((doc) => ({ doc, hand: handed(doc) }))
    const [ofMany, ofFew] = [quickestOf(12, () => homeLoopRoom(many.doc, 'A', 'B', many.hand), steadyMs), quickestOf(12, () => homeLoopRoom(few.doc, 'A', 'B', few.hand), steadyMs)]
    expect(ofMany / ofFew, `${ofMany.toFixed(1)} ms against ${ofFew.toFixed(2)} ms`).toBeLessThan(50)
  })
})
