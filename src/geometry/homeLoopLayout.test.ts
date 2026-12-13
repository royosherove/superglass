import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import type { ArchDocument, NodeItem, Vec2 } from '../model/types'
import { HOME_LOOP_LOOK } from '../scene/homeLoops/drawn'
import { nameRoom } from '../scene/nodes/labelLayout'
import { rotateLocal, unrotateLocal } from '../model/geometry'
import { LIMITS } from '../model/validate'
import { archHeights, archPoints } from './homeLoopArch'
import { crowdedHomeLoops, HOME_LOOP_DRAFT, HOME_LOOP_RULES, homeLoopByHand, homeLoopCrossings, layoutHomeLoops, ringPoint, shownSpans, wayBackOutside } from './homeLoopLayout'
import type { HomeLoopSpan, LaidHomeLoop } from './homeLoopLayout'
import { nodeFootprint, outlineExit, pointInOutline } from './outline'
import { drawingOf, insideOf, movedTo, sameNumbers } from './testing/homeLoops'
import type { Placed } from './testing/homeLoops'

/** A diagram of these shapes with a loop from the first, named `h` in every row, to each of the others. */
const drawing = (shapes: Placed[]): ArchDocument => drawingOf(shapes, shapes.slice(1).map((end) => [shapes[0].id, end.id] as const))

const laidTo = (doc: ArchDocument, end: string): LaidHomeLoop => layoutHomeLoops(doc).get(`h>${end}`) as LaidHomeLoop
const near = (point: Vec2, x: number, z: number) => {
  expect(point.x).toBeCloseTo(x, 3)
  expect(point.z).toBeCloseTo(z, 3)
}

const HOME: Placed = { id: 'h', x: 0, z: 0 }

/** Every number that an entry holds. */
const numbersOf = (laid: LaidHomeLoop): number[] => [laid.centre, laid.along, laid.across, laid.homeTip, laid.endTip].flatMap((v) => [v.x, v.z]).concat(laid.rx, laid.ry, laid.length, laid.natural)

/** The whole ring of a laid loop at this many points, from the home's tip round to it. */
const ringOf = (laid: LaidHomeLoop, points = 96): Vec2[] => Array.from({ length: points + 1 }, (_, at) => ringPoint(laid, Math.PI + (2 * Math.PI * at) / points))

/** A point of the layer's plane in a shape's own frame. */
const inFrameOf = (shape: NodeItem, point: Vec2): Vec2 => unrotateLocal(shape, point.x - shape.position.x, point.z - shape.position.z)

describe('where a loop lies', () => {
  // The figures of the sample geometry these rules were taken from, for boxes: its tips, its half length, its
  // middle and the width a loop has by itself.
  it('has its tips, its length and its width as the sample geometry has them for boxes', () => {
    const doc = drawing([HOME, { id: 'e', x: 400, z: 0 }, { id: 'n', x: 0, z: -300 }, { id: 'sw', x: -300, z: 240, width: 160, depth: 60 }])
    const east = laidTo(doc, 'e')
    near(east.homeTip, 36, 0)
    near(east.endTip, 364, 0)
    near(east.centre, 200, 0)
    expect([east.rx, east.ry, east.natural, east.length]).toEqual([164, expect.closeTo(95.12, 3), expect.closeTo(95.12, 3), 400])
    const north = laidTo(doc, 'n')
    near(north.homeTip, 0, -24)
    near(north.endTip, 0, -276)
    expect([north.rx, north.ry]).toEqual([126, expect.closeTo(73.08, 3)])
    const southWest = laidTo(doc, 'sw')
    near(southWest.homeTip, -30, 24)
    near(southWest.endTip, -277.5, 222)
    near(southWest.centre, -153.75, 123)
    expect([southWest.rx, southWest.ry]).toEqual([expect.closeTo(158.4773, 3), expect.closeTo(91.9168, 3)])
    near(ringPoint(southWest, 1.5 * Math.PI), -96.33, 194.775)
    near(ringPoint(southWest, 2.5 * Math.PI), -211.17, 51.225)
  })

  it('the tips lie 0.6 of the way to the outline, whatever the shape and however it is turned', () => {
    const doc = drawing([{ ...HOME, kind: 'diamond', rotation: 30 }, { id: 'e', x: 500, z: 120, kind: 'cloud', width: 200, depth: 90, rotation: -45 }])
    const laid = laidTo(doc, 'e')
    for (const [shape, tip, sign] of [[doc.nodes.h, laid.homeTip, 1], [doc.nodes.e, laid.endTip, -1]] as const) {
      const turn = (-shape.rotation * Math.PI) / 180
      const dx = sign * laid.along.x
      const dz = sign * laid.along.z
      const exit = outlineExit(nodeFootprint(shape), dx * Math.cos(turn) - dz * Math.sin(turn), dx * Math.sin(turn) + dz * Math.cos(turn))
      const inset = Math.hypot(tip.x - shape.position.x, tip.z - shape.position.z)
      expect(inset).toBeCloseTo(HOME_LOOP_RULES.tipInset * Math.hypot(exit.x, exit.z), 6)
      // The tip is on the line from one middle to the other, on the side of the other shape.
      expect((tip.x - shape.position.x) * dx + (tip.z - shape.position.z) * dz).toBeCloseTo(inset, 6)
    }
  })

  it('a turned shape and a diamond take their real outline', () => {
    // A diamond of 120 by 120 turned an eighth is a square of 84.85 a side: its outline is 42.43 east of its middle.
    const doc = drawing([{ ...HOME, kind: 'diamond', width: 120, depth: 120, rotation: 45 }, { id: 'e', x: 400, z: 0 }])
    const laid = laidTo(doc, 'e')
    expect(laid.homeTip.x).toBeCloseTo(0.6 * 60 * Math.SQRT1_2, 6)
    // The line leaves the home on a side of that square, not where the diamond's tip or its box would be.
    const [out] = shownSpans(laid, doc.nodes.h, doc.nodes.e).wayOut
    const leaves = ringPoint(laid, out.from)
    expect(Math.max(Math.abs(leaves.x), Math.abs(leaves.z))).toBeCloseTo(60 * Math.SQRT1_2, 2)
  })

  it('two shapes that stand close keep their tips a quarter of the way in, and the loop is no thinner than the least', () => {
    const laid = laidTo(drawing([HOME, { id: 'near', x: 70, z: 10 }]), 'near')
    near(laid.homeTip, 17.5, 2.5)
    near(laid.endTip, 52.5, 7.5)
    expect(laid.rx).toBeCloseTo(17.6777, 3)
    expect(laid.ry).toBe(HOME_LOOP_RULES.minHalfWidth)
  })

  it('a long loop is no wider than the most', () => {
    expect(laidTo(drawing([HOME, { id: 'far', x: 4000, z: 0 }]), 'far').ry).toBe(HOME_LOOP_RULES.maxHalfWidth)
  })

  it('a loop that runs east goes out along the north and back along the south', () => {
    const east = laidTo(drawing([HOME, { id: 'e', x: 400, z: 0 }]), 'e')
    near(ringPoint(east, Math.PI), east.homeTip.x, east.homeTip.z)
    near(ringPoint(east, 2 * Math.PI), east.endTip.x, east.endTip.z)
    near(ringPoint(east, 3 * Math.PI), east.homeTip.x, east.homeTip.z)
    expect(ringPoint(east, 1.5 * Math.PI).z).toBeLessThan(0)
    expect(ringPoint(east, 2.5 * Math.PI).z).toBeGreaterThan(0)
  })

  it('every loop turns the same way: clockwise on the screen, wherever its end is', () => {
    const doc = drawing([HOME, { id: 'e', x: 400, z: 0 }, { id: 'n', x: 0, z: -300 }, { id: 'w', x: -400, z: 50 }, { id: 's', x: 30, z: 300 }])
    for (const end of ['e', 'n', 'w', 's']) {
      const laid = laidTo(doc, end)
      // The turn from "along" to the way out's side is the same quarter turn for all: x east, z south.
      const out = ringPoint(laid, 1.5 * Math.PI)
      const cross = laid.along.x * (out.z - laid.centre.z) - laid.along.z * (out.x - laid.centre.x)
      expect(cross).toBeLessThan(0)
    }
  })

  it('lays every loop of the diagram in the order they were made; one whose two middles are one place is unseen', () => {
    const doc = drawing([HOME, { id: 'e', x: 400, z: 0 }, { id: 'on', x: 0.5, z: 0 }, { id: 'n', x: 0, z: -300 }])
    const laid = layoutHomeLoops(doc)
    expect([...laid].map(([id, { unseen }]) => [id, unseen])).toEqual([['h>e', false], ['h>on', true], ['h>n', false]])
    expect(layoutHomeLoops(drawing([HOME])).size).toBe(0)
  })

  it('a loop whose two shapes lie on each other is unseen, and nothing of it is drawn', () => {
    // Ten apart, so the loop has a direction; but neither half of it comes out from under the two shapes.
    const doc = drawing([HOME, { id: 'on', x: 10, z: 0 }, { id: 'e', x: 400, z: 0 }])
    expect(laidTo(doc, 'on')).toMatchObject({ unseen: true, crowded: false })
    expect(shownSpans(laidTo(doc, 'on'), doc.nodes.h, doc.nodes.on)).toEqual({ wayOut: [], wayBack: [] })
    expect(laidTo(doc, 'e').unseen).toBe(false)
  })

  it('every number of every entry is finite, an unseen one\'s too; a loop at a shape with a number that is none is unseen, and the other loops are as they were', () => {
    const east: Placed = { id: 'e', x: 400, z: 0 }
    const odd: Placed[] = [
      { id: 'odd', x: Number.NaN, z: 300 },
      { id: 'odd', x: 0, z: Number.POSITIVE_INFINITY },
      { id: 'odd', x: 0, z: 300, rotation: Number.NaN },
    ]
    const alone = laidTo(drawing([HOME, east]), 'e')
    for (const one of odd) {
      const laid = layoutHomeLoops(drawing([HOME, east, one]))
      expect(laid.get('h>odd')?.unseen).toBe(true)
      expect([...laid.values()].flatMap(numbersOf).every(Number.isFinite)).toBe(true)
      expect(laid.get('h>e')).toEqual(alone)
    }
    // Two places so far apart that their distance is beyond every number; and two whose tips are numbers but whose middle is not.
    for (const [from, to] of [[-1e308, 1e308], [1e308, 1.5e308]]) {
      const [far] = layoutHomeLoops(drawing([{ id: 'h', x: from, z: 0 }, { id: 'e', x: to, z: 0 }])).values()
      expect(far.unseen).toBe(true)
      expect(numbersOf(far).every(Number.isFinite)).toBe(true)
    }
  })
})

/** The shapes of the sample geometry, 56 across there, in the app's units: every length doubled. */
const kit = (id: string, x: number, z: number): Placed => ({ id, x: 2 * x, z: 2 * z, width: 112, depth: 112 })
const crossed = (doc: ArchDocument, laid = layoutHomeLoops(doc)) => homeLoopCrossings(doc, laid).map(({ a, b }) => `${a} x ${b}`)

describe('loops at one shape give way to each other', () => {
  describe('one direction', () => {
    const ends = ['a', 'b', 'c', 'd']
    const doc = drawing([kit('h', 100, 300), kit('a', 250, 300), kit('b', 360, 300), kit('c', 480, 300), kit('d', 620, 300)])
    const laid = layoutHomeLoops(doc)
    const list = ends.map((end) => laid.get(`h>${end}`) as LaidHomeLoop)

    it('one direction: a loop whose end is further away is longer and wider', () => {
      for (let at = 1; at < list.length; at++) {
        expect(list[at].rx).toBeGreaterThan(list[at - 1].rx)
        expect(list[at].ry).toBeGreaterThan(list[at - 1].ry)
      }
    })

    it('one direction: no loop is crowded', () => {
      expect(list.map((one) => [one.crowded, one.crowdedBy, one.crowdedAt])).toEqual(ends.map(() => [false, null, null]))
    })

    it('one direction: no two loops cross', () => {
      expect(crossed(doc, laid)).toEqual([])
    })

    it('one direction: each loop lies inside the next bigger one', () => {
      const home = doc.nodes.h.position
      for (let at = 1; at < list.length; at++) {
        expect(ringOf(list[at - 1]).every((point) => Math.hypot(point.x - home.x, point.z - home.z) < 80 || insideOf(list[at], point))).toBe(true)
      }
    })

    it('one direction: the sizes do not depend on which loop was made first', () => {
      const shuffled = layoutHomeLoops(drawingOf(Object.values(doc.nodes).map(({ id, position }) => kit(id, position.x / 2, position.z / 2)), ['c', 'a', 'd', 'b'].map((end) => ['h', end] as const)))
      for (const end of ends) expect(shuffled.get(`h>${end}`)?.ry).toBeCloseTo(laid.get(`h>${end}`)!.ry, 9)
    })
  })

  describe('a second loop from the same home', () => {
    const shapes = [kit('h', 100, 300), kit('first', 360, 300), kit('nearer', 230, 300), kit('further', 520, 300)]
    const nearer = drawingOf(shapes, [['h', 'first'], ['h', 'nearer']])
    const further = drawingOf(shapes, [['h', 'first'], ['h', 'further']])

    it('a second loop whose end is nearer is smaller than the first', () => {
      const laid = layoutHomeLoops(nearer)
      expect(laid.get('h>nearer')!.ry).toBeLessThan(laid.get('h>first')!.ry)
      expect(laid.get('h>nearer')!.rx).toBeLessThan(laid.get('h>first')!.rx)
    })

    it('a second loop whose end is further away is bigger than the first', () => {
      const laid = layoutHomeLoops(further)
      expect(laid.get('h>further')!.ry).toBeGreaterThan(laid.get('h>first')!.ry)
      expect(laid.get('h>further')!.rx).toBeGreaterThan(laid.get('h>first')!.rx)
    })

    it('neither crosses the first', () => {
      expect([crossed(nearer), crossed(further)]).toEqual([[], []])
    })

    it('an end shape of another size keeps further is bigger', () => {
      const laid = layoutHomeLoops(drawing([HOME, { id: 'big', x: 320, z: 0, width: 220, depth: 160 }, { id: 'small', x: 640, z: 0, width: 50, depth: 40 }]))
      expect(laid.get('h>small')!.rx).toBeGreaterThan(laid.get('h>big')!.rx)
      expect(laid.get('h>small')!.ry).toBeGreaterThan(laid.get('h>big')!.ry)
    })
  })

  describe('four directions', () => {
    const directions = [['right', 1, 0], ['up', 0, -1], ['left', -1, 0], ['down', 0, 1]] as const
    const shapes = [kit('h', 400, 400), ...directions.flatMap(([name, dx, dz]) => [kit(`${name}1`, 400 + dx * 150, 400 + dz * 150), kit(`${name}2`, 400 + dx * 290, 400 + dz * 290)])]
    const doc = drawing(shapes)
    const laid = layoutHomeLoops(doc)

    it('four directions: no two loops cross', () => {
      expect(crossed(doc, laid)).toEqual([])
    })

    it('four directions: no loop is crowded', () => {
      expect([...laid.values()].filter((one) => one.crowded)).toEqual([])
    })

    it('four directions: in each, the further loop is the bigger one', () => {
      for (const [name] of directions) expect(laid.get(`h>${name}2`)!.ry).toBeGreaterThan(laid.get(`h>${name}1`)!.ry)
    })
  })

  describe('a shape that is the end of one loop and the home of another, and two loops between the same two shapes', () => {
    const doc = drawingOf([kit('a', 100, 300), kit('b', 380, 300), kit('c', 380, 520)], [['a', 'b'], ['b', 'c'], ['b', 'a']])
    const laid = layoutHomeLoops(doc)

    it('end of one and home of another: no two loops cross', () => {
      expect(crossed(doc, laid)).toEqual([])
    })

    it('two loops between the same two shapes: one lies inside the other', () => {
      // Equally long: the one that was made first is the outer one.
      expect(laid.get('b>a')!.ry).toBeLessThan(laid.get('a>b')!.ry)
      expect(ringOf(laid.get('b>a')!).every((point) => insideOf(laid.get('a>b')!, point))).toBe(true)
    })

    it('none of them is crowded', () => {
      expect([...laid.values()].filter((one) => one.crowded)).toEqual([])
    })
  })

  it('400 made-up drawings: no two loops at one shape cross without one of them marked crowded', () => {
    const next = sameNumbers(20261212)
    let unsaid = 0
    let loops = 0
    let crowded = 0
    for (let scene = 0; scene < 400; scene++) {
      const shapes: Placed[] = []
      const want = 3 + Math.floor(next() * 5)
      for (let tries = 0; shapes.length < want && tries < 400; tries++) {
        const one = kit(`s${shapes.length}`, 60 + next() * 880, 60 + next() * 580)
        if (shapes.every((other) => Math.hypot(other.x - one.x, other.z - one.z) > 220)) shapes.push(one)
      }
      const pairs: [string, string][] = []
      const count = 2 + Math.floor(next() * 6)
      for (let at = 0; at < count; at++) {
        const home = shapes[Math.floor(next() * shapes.length)].id
        const end = shapes[Math.floor(next() * shapes.length)].id
        if (home !== end && !pairs.some(([h, e]) => h === home && e === end)) pairs.push([home, end])
      }
      const doc = drawingOf(shapes, pairs)
      const laid = layoutHomeLoops(doc)
      loops += laid.size
      crowded += [...laid.values()].filter((one) => one.crowded).length
      for (const { a, b } of homeLoopCrossings(doc, laid)) if (!laid.get(a)!.crowded && !laid.get(b)!.crowded) unsaid++
    }
    expect(unsaid).toBe(0)
    // The drawings are worth their name: well over a thousand loops, and some of them crowded.
    expect(loops).toBeGreaterThan(1200)
    expect(crowded).toBeGreaterThan(0)
  })

  it('a crowded loop names the loop that crowds it and the shape the two share', () => {
    // Two ends five degrees apart as their home sees them: neither loop can be thin enough.
    const fromHome = layoutHomeLoops(drawing([HOME, { id: 'a', x: 400, z: 0 }, { id: 'b', x: 398.5, z: 34.9 }]))
    expect(fromHome.get('h>a')).toMatchObject({ crowded: true, crowdedBy: 'h>b', crowdedAt: 'h', ry: HOME_LOOP_RULES.minHalfWidth })
    expect(fromHome.get('h>b')).toMatchObject({ crowded: true, crowdedBy: 'h>a', crowdedAt: 'h', ry: HOME_LOOP_RULES.minHalfWidth })
    // Two homes five degrees apart as their end sees them: the shape they share is the end.
    const toEnd = layoutHomeLoops(drawingOf([{ id: 'a', x: 400, z: 0 }, { id: 'b', x: 398.5, z: 34.9 }, { id: 'e', x: 0, z: 0 }], [['a', 'e'], ['b', 'e']]))
    expect(toEnd.get('a>e')).toMatchObject({ crowded: true, crowdedBy: 'b>e', crowdedAt: 'e' })
    expect(toEnd.get('b>e')).toMatchObject({ crowded: true, crowdedBy: 'a>e', crowdedAt: 'e' })
  })

  it('two loops that share no shape may cross, and neither is crowded', () => {
    const doc = drawingOf([{ id: 'w', x: 0, z: 0 }, { id: 'e', x: 400, z: 0 }, { id: 'n', x: 200, z: -260 }, { id: 's', x: 200, z: 260 }], [['w', 'e'], ['n', 's']])
    const laid = layoutHomeLoops(doc)
    const [across, down] = [laid.get('w>e')!, laid.get('n>s')!]
    // They do cross: the one that runs down has points inside the other and points outside it.
    expect(new Set(ringOf(down).map((point) => insideOf(across, point)))).toEqual(new Set([true, false]))
    expect([across, down].map((one) => [one.crowded, one.ry === one.natural])).toEqual([[false, true], [false, true]])
    expect(crossed(doc, laid)).toEqual([])
  })

  it('a nearer end inside a loop that a fan has squeezed', () => {
    // Ends round one home, 320 away: each loop is squeezed by its two neighbours. One end more, nearer, in the
    // direction of the first: its loop has to lie inside a loop that is thin already.
    const squeezed = (ends: number) => {
      const fan = Array.from({ length: ends }, (_, at) => ({ id: `f${at}`, x: Math.round(320 * Math.cos((at * 2 * Math.PI) / ends)), z: Math.round(320 * Math.sin((at * 2 * Math.PI) / ends)) }))
      const laid = layoutHomeLoops(drawing([HOME, ...fan, { id: 'nearer', x: 170, z: 0 }]))
      return [laid.get('h>f0')!, laid.get('h>nearer')!]
    }
    // Round eight ends it still fits, as a needle.
    const [outerOfEight, insideEight] = squeezed(8)
    expect([outerOfEight.ry, outerOfEight.crowded]).toEqual([expect.closeTo(34.067, 2), false])
    expect(insideEight).toMatchObject({ ry: expect.closeTo(13.755, 2), crowded: false })
    // Round ten it does not: it lies at the least width over the loop it should lie inside.
    const [outerOfTen, insideTen] = squeezed(10)
    expect([outerOfTen.ry, outerOfTen.crowded]).toEqual([expect.closeTo(25.753, 2), false])
    expect(insideTen).toMatchObject({ crowded: true, crowdedBy: 'h>f0', crowdedAt: 'h', ry: HOME_LOOP_RULES.minHalfWidth })
  })

  it('at a shape with more loops than are sized there, the longest are sized against each other and the others lie at the least width, crowded at that shape', () => {
    // Six ends more than are sized, in a row to the east of one home, the further the later: the longest are all but the first six.
    const most = HOME_LOOP_RULES.sizedAtShape
    const ends = Array.from({ length: most + 6 }, (_, at): Placed => ({ id: `e${at}`, x: 300 + 400 * at, z: 0 }))
    const doc = drawing([HOME, ...ends])
    const laid = layoutHomeLoops(doc)
    const sized = layoutHomeLoops(drawing([HOME, ...ends.slice(6)]))
    for (const { id } of ends.slice(6)) expect(laid.get(`h>${id}`)).toEqual(sized.get(`h>${id}`))
    // The six shortest are not asked against any: each names the sized loop nearest to it in direction, here the first of them all.
    for (const { id } of ends.slice(0, 6)) expect(laid.get(`h>${id}`)).toMatchObject({ ry: HOME_LOOP_RULES.minHalfWidth, crowded: true, crowdedAt: 'h', crowdedBy: `h>e${most + 5}` })
  })

  it('a loop to a shape that is not shown takes no room', () => {
    const doc = drawing([HOME, { id: 'a', x: 400, z: 0 }, { id: 'b', x: 398.5, z: 34.9 }])
    const laid = layoutHomeLoops(doc, { shown: new Set(['h', 'a']) })
    expect([...laid.keys()]).toEqual(['h>a'])
    expect(laid.get('h>a')).toMatchObject({ crowded: false, ry: laid.get('h>a')!.natural })
    expect(laid.get('h>a')).toEqual(laidTo(drawing([HOME, { id: 'a', x: 400, z: 0 }]), 'a'))
  })

  it('a draft is laid with the document\'s loops and is the last made', () => {
    const doc = drawingOf([HOME, { id: 'e', x: 400, z: 0 }], [['e', 'h']])
    const alone = layoutHomeLoops(doc).get('e>h')!
    const laid = layoutHomeLoops(doc, { draft: { home: 'h', end: { nodeId: 'e' } } })
    expect([...laid.keys()]).toEqual(['e>h', HOME_LOOP_DRAFT])
    // Between the same two shapes and as long: the loop that is there was made first, so the draft lies inside it.
    expect(laid.get('e>h')).toBe(alone)
    expect(laid.get(HOME_LOOP_DRAFT)).toMatchObject({ home: 'h', end: 'e', crowded: false })
    expect(laid.get(HOME_LOOP_DRAFT)!.ry).toBeLessThan(alone.ry)
    // An end that is a shape of no diagram yet, and an end that is a place: a place has no outline, so the tip is the place.
    const fresh = createNode({ id: 'new', layerId: doc.layers[0].id, kind: 'box', x: 0, z: 300, size: { width: 120, depth: 80 } })
    expect(layoutHomeLoops(doc, { draft: { home: 'h', end: { node: fresh } } }).get(HOME_LOOP_DRAFT)).toMatchObject({ home: 'h', end: 'new', unseen: false })
    const toPlace = layoutHomeLoops(doc, { draft: { home: 'h', end: { at: { x: 0, z: 300 } } } }).get(HOME_LOOP_DRAFT)!
    expect(toPlace).toMatchObject({ home: 'h', end: HOME_LOOP_DRAFT, endTip: { x: 0, z: 300 } })
    // No draft from a shape that is not there, or to the home itself.
    expect(layoutHomeLoops(doc, { draft: { home: 'gone', end: { nodeId: 'e' } } }).has(HOME_LOOP_DRAFT)).toBe(false)
    expect(layoutHomeLoops(doc, { draft: { home: 'h', end: { nodeId: 'h' } } }).has(HOME_LOOP_DRAFT)).toBe(false)
  })

  it('what did not change keeps its very entry: a moved shape lays anew its own loops and no other', () => {
    const doc = drawingOf([HOME, { id: 'e', x: 400, z: 0 }, { id: 'n', x: 0, z: -300 }, { id: 'x', x: 900, z: 600 }, { id: 'y', x: 1300, z: 600 }], [['h', 'e'], ['h', 'n'], ['x', 'y']])
    const before = layoutHomeLoops(doc)
    const again = layoutHomeLoops(doc)
    for (const [id, one] of before) expect(again.get(id)).toBe(one)
    // The end to the north moves a little, away from its neighbour at the home: that one is as wide as it was, and is the entry it was.
    const after = layoutHomeLoops(movedTo(doc, 'n', -40, -300))
    expect(after.get('h>e')).toBe(before.get('h>e'))
    expect(after.get('x>y')).toBe(before.get('x>y'))
    expect(after.get('h>n')).not.toBe(before.get('h>n'))
    expect(after.get('h>n')!.endTip.x).not.toBe(before.get('h>n')!.endTip.x)
    // Moved on top of its neighbour's direction it squeezes it: that entry is another now.
    const squeezed = layoutHomeLoops(movedTo(doc, 'n', 380, -90))
    expect(squeezed.get('h>e')).not.toBe(before.get('h>e'))
    expect(squeezed.get('h>e')!.ry).toBeLessThan(before.get('h>e')!.ry)
    expect(squeezed.get('x>y')).toBe(before.get('x>y'))
  })
})

describe('what of a loop is shown', () => {
  it('the line begins and ends on the two outlines', () => {
    const doc = drawing([HOME, { id: 'e', x: 400, z: 0, kind: 'ellipse' }])
    const laid = laidTo(doc, 'e')
    const { wayOut, wayBack } = shownSpans(laid, doc.nodes.h, doc.nodes.e)
    expect([wayOut.length, wayBack.length]).toEqual([1, 1])
    // A step of the angle to either side of an end of the line is in the shape, or out of it.
    const step = 1e-4
    for (const [shape, leaves, enters] of [[doc.nodes.h, wayOut[0].from, wayBack[0].to], [doc.nodes.e, wayBack[0].from, wayOut[0].to]] as const) {
      const under = (a: number) => pointInOutline(nodeFootprint(shape), inFrameOf(shape, ringPoint(laid, a)))
      expect([under(leaves - step), under(leaves + step), under(enters - step), under(enters + step)]).toEqual([true, false, false, true])
    }
    // Out from the home's tip to the end's, and back: each half within its own half turn.
    expect(wayOut[0].from).toBeGreaterThan(Math.PI)
    expect(wayOut[0].to).toBeLessThan(2 * Math.PI)
    expect(wayBack[0].from).toBeGreaterThan(2 * Math.PI)
    expect(wayBack[0].to).toBeLessThan(3 * Math.PI)
  })

  it('the line leaves a gap at the name under its home', () => {
    const doc = drawing([HOME, { id: 's', x: 150, z: 400 }])
    const layerId = doc.layers[0].id
    // A shape of the house, with its name under it.
    doc.nodes.h = createNode({ id: 'h', layerId, concept: 'ephemeral-agent', x: 0, z: 0, label: 'Coding agent' })
    const room = nameRoom(doc.nodes.h, 4)!
    expect(room).not.toBeNull()
    const laid = laidTo(doc, 's')
    const spans = shownSpans(laid, doc.nodes.h, doc.nodes.s)
    const inRoom = (a: number, air = 0) => {
      const { x, z } = inFrameOf(doc.nodes.h, ringPoint(laid, a))
      return Math.abs(x) < room.halfWidth - air && z > room.top + air && z < room.bottom - air
    }
    // The loop runs down through the name: without the gap its line would cross the name's room.
    expect(Array.from({ length: 400 }, (_, at) => Math.PI + (2 * Math.PI * at) / 400).some((a) => inRoom(a, 1))).toBe(true)
    for (const span of [...spans.wayOut, ...spans.wayBack]) {
      for (let at = 0; at <= 50; at++) expect(inRoom(span.from + ((span.to - span.from) * at) / 50, 1e-6)).toBe(false)
    }
    // The line stops at the room's edge and goes on at its other edge.
    const cut = [spans.wayOut, spans.wayBack].find((half) => half.length > 1)!
    expect(cut).toBeDefined()
    expect(inRoom((cut[0].to + cut[1].from) / 2, 1)).toBe(true)
  })
})

describe('whether a hand may lay a loop between two shapes', () => {
  const all = (doc: ArchDocument): ReadonlySet<string> => new Set(Object.keys(doc.nodes))
  const EAST: Placed = { id: 'e', x: 400, z: 0 }
  /** Five degrees from `EAST` as the home sees them: two loops there cannot both be thin enough. */
  const BESIDE_EAST: Placed = { id: 'b', x: 398.5, z: 34.9 }
  const SOUTH: Placed = { id: 's', x: 0, z: 300 }

  it('a free pair is answered with the loop as it will lie', () => {
    const doc = drawingOf([HOME, EAST, SOUTH], [['h', 's']])
    const answer = homeLoopByHand(doc, 'h', 'e', all(doc))
    expect(answer).toEqual({ why: null, laid: layoutHomeLoops(doc, { draft: { home: 'h', end: { nodeId: 'e' } } }).get(HOME_LOOP_DRAFT) })
    // The loop back is another loop: a pair is taken one way only.
    expect(homeLoopByHand(doc, 's', 'h', all(doc)).why).toBe(null)
  })

  it('a pair that has a loop gets no second', () => {
    const doc = drawingOf([HOME, EAST], [['h', 'e']])
    expect(homeLoopByHand(doc, 'h', 'e', all(doc))).toEqual({ why: 'taken' })
  })

  it('a full diagram gets no loop, and being taken is said before being full', () => {
    const ends: Placed[] = Array.from({ length: LIMITS.loops }, (_, at) => ({ id: `e${at}`, x: 400 + at, z: 0 }))
    const doc = drawingOf([HOME, SOUTH, ...ends], ends.map((end) => ['h', end.id] as const))
    expect(homeLoopByHand(doc, 'h', 's', all(doc))).toEqual({ why: 'full' })
    expect(homeLoopByHand(doc, 'h', 'e0', all(doc))).toEqual({ why: 'taken' })
  })

  it('two shapes that lie on each other get no loop', () => {
    const doc = drawingOf([HOME, { id: 'on', x: 10, z: 5 }, { id: 'same', x: 0, z: 0 }], [])
    expect(homeLoopByHand(doc, 'h', 'on', all(doc))).toEqual({ why: 'onEachOther' })
    expect(homeLoopByHand(doc, 'h', 'same', all(doc))).toEqual({ why: 'onEachOther' })
  })

  it('a loop that would overlap another is not laid: neither one that has no room itself nor one that takes the room of a loop that had it', () => {
    const doc = drawingOf([HOME, EAST, BESIDE_EAST, SOUTH], [['h', 'e']])
    expect(crowdedHomeLoops(layoutHomeLoops(doc)).size).toBe(0)
    expect(homeLoopByHand(doc, 'h', 'b', all(doc))).toEqual({ why: 'noRoom' })
    // From the other shape to the same end the two meet at the end.
    expect(homeLoopByHand(drawingOf([EAST, BESIDE_EAST, { id: 'far', x: 0, z: 0 }], [['e', 'far']]), 'b', 'far', new Set(['e', 'b', 'far']))).toEqual({ why: 'noRoom' })
    expect(homeLoopByHand(doc, 'h', 's', all(doc)).why).toBe(null)
  })

  it('loops that had no room before do not bar a loop that takes none from them', () => {
    const doc = drawingOf([HOME, EAST, BESIDE_EAST, SOUTH], [['h', 'e'], ['h', 'b']])
    const before = crowdedHomeLoops(layoutHomeLoops(doc))
    expect([...before].sort()).toEqual(['h>b', 'h>e'])
    expect(homeLoopByHand(doc, 'h', 's', all(doc)).why).toBe(null)
    // Handed the loops that had no room, it answers the same and lays out once.
    expect(homeLoopByHand(doc, 'h', 's', all(doc), before)).toEqual(homeLoopByHand(doc, 'h', 's', all(doc)))
  })

  it('a shape that is not shown is no end, and its loops take no room', () => {
    const doc = drawingOf([HOME, EAST, BESIDE_EAST], [['h', 'e']])
    expect(homeLoopByHand(doc, 'h', 'b', new Set(['h', 'b'])).why).toBe(null)
    expect(homeLoopByHand(doc, 'h', 'b', new Set(['h', 'e']))).toEqual({ why: 'onEachOther' })
  })
})

describe('a loop between two shapes of two layers', () => {
  /** The same shape on a second layer. */
  const above = (shape: Placed): Placed => ({ ...shape, layer: 'upper' })
  const all = (doc: ArchDocument): ReadonlySet<string> => new Set(Object.keys(doc.nodes))
  const under = (shape: NodeItem, point: Vec2) => pointInOutline(nodeFootprint(shape), inFrameOf(shape, point))

  /** What is drawn of the loop from `h`: its entry, and points of each stretch of its line from end to end. */
  function drawnTo(doc: ArchDocument, end: string): { laid: LaidHomeLoop; wayOut: HomeLoopSpan[]; wayBack: HomeLoopSpan[]; points: Vec2[] } {
    const laid = laidTo(doc, end)
    const { wayOut, wayBack } = shownSpans(laid, doc.nodes.h, doc.nodes[end])
    const points = [...wayOut, ...wayBack].flatMap(({ from, to }) => Array.from({ length: 41 }, (_, at) => ringPoint(laid, from + ((to - from) * at) / 40)))
    return { laid, wayOut, wayBack, points }
  }

  const { roundAir: AIR, drawsInOver: DRAWS_IN } = HOME_LOOP_RULES
  const cornersOf = (shape: NodeItem): Vec2[] => nodeFootprint(shape).map((corner) => {
    const turned = rotateLocal(shape, corner.x, corner.z)
    return { x: shape.position.x + turned.x, z: shape.position.z + turned.z }
  })
  /** How far a point is from the line of a ring, by 720 points of the line. */
  const offLine = (laid: LaidHomeLoop, point: Vec2) => Math.min(...ringOf(laid, 720).map((at) => Math.hypot(at.x - point.x, at.z - point.z)))
  /** The furthest that a point of one line lies from the other line. */
  const moved = (now: Vec2[], before: Vec2[]) => Math.max(...now.map((point) => Math.min(...before.map((at) => Math.hypot(at.x - point.x, at.z - point.z)))))
  const inNameRoom = (shape: NodeItem, point: Vec2): boolean => {
    const room = nameRoom(shape, 4)
    const { x, z } = inFrameOf(shape, point)
    return room !== null && Math.abs(x) <= room.halfWidth + 1e-6 && z >= room.top - 1e-6 && z <= room.bottom + 1e-6
  }

  /**
   * The loop goes round both shapes: every corner of both outlines lies inside it, none nearer to its line than
   * the air and the nearest no further than twice the air. Its whole line is drawn, each half from tip to tip
   * less the room of a name, and no point of it lies under either shape.
   */
  function goesRound(doc: ArchDocument, end: string): LaidHomeLoop {
    const { laid, wayOut, wayBack, points } = drawnTo(doc, end)
    const [home, other] = [doc.nodes.h, doc.nodes[end]]
    expect(laid).toMatchObject({ id: `h>${end}`, home: 'h', end, unseen: false, crowded: false })
    expect(numbersOf(laid).every(Number.isFinite)).toBe(true)
    const corners = [home, other].flatMap(cornersOf)
    for (const corner of corners) expect(insideOf(laid, corner)).toBe(true)
    const nearest = Math.min(...corners.map((corner) => offLine(laid, corner)))
    expect(nearest).toBeGreaterThanOrEqual(AIR)
    expect(nearest).toBeLessThanOrEqual(2 * AIR)
    for (const point of ringOf(laid, 720)) expect(under(home, point) || under(other, point)).toBe(false)
    for (const [half, begins] of [[wayOut, Math.PI], [wayBack, 2 * Math.PI]] as const) {
      expect(half[0].from).toBe(begins)
      expect(half[half.length - 1].to).toBe(begins + Math.PI)
      // Between two stretches of a half stands a name.
      half.slice(1).forEach((span, at) => {
        const gap = ringPoint(laid, (half[at].to + span.from) / 2)
        expect(inNameRoom(home, gap) || inNameRoom(other, gap)).toBe(true)
      })
    }
    expect(points.length).toBeGreaterThan(0)
    for (const tip of [laid.homeTip, laid.endTip]) expect(under(home, tip) || under(other, tip)).toBe(false)
    expect(laid.rx).toBeGreaterThanOrEqual(HOME_LOOP_RULES.roundLeastHalfLength)
    return laid
  }

  it('two shapes that stand apart: the loop lies, to the number, as between the same two shapes on one layer', () => {
    const shapes: Placed[] = [HOME, { id: 'e', x: 400, z: 0 }, { id: 's', x: 60, z: 300, kind: 'diamond' }]
    const [flat, layered] = [drawing(shapes), drawing([HOME, ...shapes.slice(1).map(above)])]
    for (const end of ['e', 's']) {
      expect(laidTo(layered, end)).toEqual(laidTo(flat, end))
      expect(shownSpans(laidTo(layered, end), layered.nodes.h, layered.nodes[end])).toEqual(shownSpans(laidTo(flat, end), flat.nodes.h, flat.nodes[end]))
    }
  })

  it('one shape at the very place of the other: one ring round that outline, its long side the long way of the shape', () => {
    const laid = goesRound(drawing([HOME, above({ id: 'on', x: 0, z: 0 })]), 'on')
    near(laid.centre, 0, 0)
    expect(Math.abs(laid.along.x)).toBeCloseTo(1, 9)
    // Round a box of 120 by 80: the least ellipse through its corners, 84.85 by 56.57, with its air.
    expect(laid.rx).toBeCloseTo(Math.SQRT2 * (60 + AIR), 6)
    expect(laid.ry).toBeCloseTo(Math.SQRT2 * (40 + AIR), 6)
    expect(laid.length).toBe(2 * laid.rx)
  })

  it('40 and 120 to the east: the ring grows longer with the pair and holds both, its first tip on the side of the home', () => {
    const [near40, near120] = [40, 120].map((x) => goesRound(drawing([HOME, above({ id: 'on', x, z: 0 })]), 'on'))
    near(near40.centre, 20, 0)
    near(near120.centre, 60, 0)
    expect(near120.rx).toBeGreaterThan(near40.rx + 30)
    for (const laid of [near40, near120]) {
      near(laid.along, 1, 0)
      expect(laid.homeTip.x).toBeLessThan(-60)
      expect(laid.endTip.x).toBeGreaterThan(laid.centre.x + 60)
    }
  })

  it('a lower shape larger than the upper: the ring goes round the larger, whichever of the two is the home', () => {
    const [small, large]: Placed[] = [{ id: 'h', x: 0, z: 0, width: 60, depth: 40 }, { id: 'on', x: 0, z: 0, width: 300, depth: 200 }]
    const smallHome = goesRound(drawing([above(small), large]), 'on')
    const largeHome = goesRound(drawing([{ ...large, id: 'h' }, above({ ...small, id: 'on' })]), 'on')
    expect(numbersOf(largeHome)).toEqual(numbersOf(smallHome))
    // The least ellipse round the larger, 300 by 200, with its air.
    expect(smallHome.rx).toBeGreaterThan(Math.SQRT2 * 150)
    expect(smallHome.rx).toBeLessThan(Math.SQRT2 * 150 + 2 * AIR)
    // A small shape off the middle of the large one: still one ring round both.
    goesRound(drawing([large, above({ ...small, id: 'h', x: 90, z: -50 })].reverse()), 'on')
  })

  it('the home on the upper layer or on the lower: the same ring', () => {
    const lowerHome = goesRound(drawing([HOME, above({ id: 'on', x: 30, z: 10 })]), 'on')
    const upperHome = goesRound(drawing([above(HOME), { id: 'on', x: 30, z: 10 }]), 'on')
    expect(numbersOf(upperHome)).toEqual(numbersOf(lowerHome))
  })

  it('a shape that is turned turns its ring, and a diamond under an ellipse has its ring: nothing of the line lies on either', () => {
    const turned = goesRound(drawing([{ ...HOME, width: 200, depth: 60, rotation: 35 }, above({ id: 'on', x: 0, z: 0, width: 200, depth: 60, rotation: 35 })]), 'on')
    expect(Math.abs(Math.atan2(turned.along.z, turned.along.x) * (180 / Math.PI))).toBeCloseTo(35, 6)
    goesRound(drawing([HOME, above({ id: 'on', x: 0, z: 0, width: 200, depth: 60, rotation: 35 })]), 'on')
    goesRound(drawing([{ ...HOME, kind: 'diamond', rotation: 20 }, above({ id: 'on', x: 12, z: -9, kind: 'ellipse' })]), 'on')
  })

  it('the long side follows the pair, not the way a shape was moved: the upper shape moved by 2 any of eight ways moves no point of the ring by more than 4', () => {
    const box: Placed = { id: 'h', x: 0, z: 0, width: 160, depth: 80 }
    const at = (x: number, z: number) => ringOf(laidTo(drawing([box, above({ ...box, id: 'on', x, z })]), 'on'), 360)
    const rest = at(0, 0)
    for (let way = 0; way < 8; way++) {
      const [x, z] = [2 * Math.cos((way * Math.PI) / 4), 2 * Math.sin((way * Math.PI) / 4)]
      expect(Math.max(moved(at(x, z), rest), moved(rest, at(x, z)))).toBeLessThanOrEqual(4)
    }
  })

  it('half the length of a ring round its pair is never under the least on which the view stands arrowheads', () => {
    expect(HOME_LOOP_RULES.roundLeastHalfLength).toBe(HOME_LOOP_LOOK.leastHeadRx)
    const tiny: Placed = { id: 'h', x: 0, z: 0, width: 24, depth: 24 }
    const laid = laidTo(drawing([tiny, above({ ...tiny, id: 'on' })]), 'on')
    expect(laid.rx).toBeCloseTo(HOME_LOOP_LOOK.leastHeadRx, 9)
    expect(laid).toMatchObject({ unseen: false, crowded: false })
  })

  it('as one shape is moved off the other the ring follows with no jump, east, south and along a diagonal: round both while they overlap, drawn in evenly once they part, and from there on the usual ring to the number', () => {
    // Between two places 1 apart no point of the ring moves further than this.
    const MOST_MOVED = 4
    // How far the upper shape is moved until the two outlines part on the line through their middles: boxes of 120 by 80.
    for (const [x, z, parts] of [[1, 0, 120], [0, 1, 80], [0.8, 0.6, 80 / 0.6]] as const) {
      const at = (far: number) => drawing([HOME, above({ id: 'on', x: x * far, z: z * far })])
      let before: Vec2[] | null = null
      for (let far = 0; far <= 400; far++) {
        const doc = at(far)
        const { laid, wayOut, wayBack, points } = drawnTo(doc, 'on')
        const ring = ringOf(laid, 192)
        if (before) expect(Math.max(moved(ring, before), moved(before, ring)), `at ${far}`).toBeLessThanOrEqual(MOST_MOVED)
        before = ring
        expect(laid.unseen, `at ${far}`).toBe(false)
        // Nothing that is drawn lies under either shape, at any place.
        const shapes = [doc.nodes.h, doc.nodes.on]
        const onAFace = [...wayOut, ...wayBack].flatMap(({ from, to }) => [0.02, 0.25, 0.5, 0.75, 0.98].map((share) => ringPoint(laid, from + (to - from) * share))).filter((point) => shapes.some((shape) => under(shape, point)))
        expect(onAFace, `at ${far}`).toEqual([])
        expect(points.length, `at ${far}`).toBeGreaterThan(0)
        if (far <= parts) for (const corner of shapes.flatMap(cornersOf)) expect(insideOf(laid, corner), `at ${far}`).toBe(true)
        if (far >= parts + DRAWS_IN) expect(laid, `at ${far}`).toEqual(laidTo(drawing([HOME, { id: 'on', x: x * far, z: z * far }]), 'on'))
      }
      // Moved back it is what it was on the way out: the form is a fact of the two shapes alone.
      for (const far of [0, 60, parts + 1, parts + 50, parts + DRAWS_IN - 1]) expect(numbersOf(laidTo(at(far), 'on'))).toEqual(numbersOf(laidTo(at(far), 'on')))
      // Half-way in, the ring is no longer round both and not yet the usual one.
      const halfWay = laidTo(at(parts + DRAWS_IN / 2), 'on')
      const usual = laidTo(drawing([HOME, { id: 'on', x: x * (parts + DRAWS_IN / 2), z: z * (parts + DRAWS_IN / 2) }]), 'on')
      expect(halfWay.rx).toBeGreaterThan(usual.rx)
      expect(insideOf(halfWay, { x: -60, z: -40 })).toBe(false)
    }
  })

  it('the arch of the 3D view reads one stretch of the way back: the whole of it round a pair, from the first place outside both shapes to the last on the way in, and every number of the arch is finite', () => {
    for (const far of [0, 60, 125, 150, 200, 240]) {
      const doc = drawing([HOME, above({ id: 'on', x: far, z: 0 })])
      const laid = laidTo(doc, 'on')
      const back = wayBackOutside(laid, doc.nodes.h, doc.nodes.on) as HomeLoopSpan
      expect(back.to).toBeGreaterThan(back.from)
      if (far <= 120) expect(back).toEqual({ from: 2 * Math.PI, to: 3 * Math.PI })
      const heights = archHeights(doc, laid)
      const arch = archPoints(laid, doc.nodes.h, doc.nodes.on, heights, Math.PI / 24, 'wayBack')
      expect(arch.length).toBeGreaterThan(2)
      expect([heights.endTop, heights.homeTop, heights.rise, ...arch.flatMap(({ x, y, z }) => [x, y, z])].every(Number.isFinite)).toBe(true)
    }
  })

  it('a ring that lies as it lay is handed its very entry', () => {
    const doc = drawing([HOME, above({ id: 'on', x: 0, z: 0 }), { id: 'e', x: 400, z: 0 }])
    const first = layoutHomeLoops(doc)
    expect(layoutHomeLoops(movedTo(doc, 'e', 420, 0)).get('h>on')).toBe(first.get('h>on'))
    expect(layoutHomeLoops(movedTo(doc, 'on', 0, 2)).get('h>on')).not.toBe(first.get('h>on'))
  })

  it('a ring round its pair is held against no loop to a third shape: north, east, south or west of the pair, made before the ring or after it, that loop is as wide to the number as without the ring, and a hand may lay either', () => {
    const pair: Placed[] = [HOME, above({ id: 'on', x: 20, z: 0 })]
    for (const third of [{ id: 't', x: 0, z: -300 }, { id: 't', x: 400, z: 0 }, { id: 't', x: 0, z: 300 }, { id: 't', x: -400, z: 0 }]) {
      for (const from of ['h', 'on']) {
        const alone = layoutHomeLoops(drawingOf([...pair, third], [[from, 't']])).get(`${from}>t`)
        const ringOnly = layoutHomeLoops(drawingOf([...pair, third], [['h', 'on']])).get('h>on')
        const made: (readonly [string, string])[][] = [[['h', 'on'], [from, 't']], [[from, 't'], ['h', 'on']]]
        for (const loops of made) {
          const doc = drawingOf([...pair, third], loops)
          const laid = layoutHomeLoops(doc)
          expect(crowdedHomeLoops(laid).size).toBe(0)
          expect(laid.get(`${from}>t`)).toEqual(alone)
          expect(laid.get('h>on')).toEqual(ringOnly)
        }
        const withThird = drawingOf([...pair, third], [[from, 't']])
        expect(homeLoopByHand(withThird, 'h', 'on', all(withThird))).toMatchObject({ why: null, laid: { unseen: false, crowded: false } })
        const withRing = drawingOf([...pair, third], [['h', 'on']])
        expect(homeLoopByHand(withRing, from, 't', all(withRing))).toMatchObject({ why: null, laid: { ry: alone?.ry } })
      }
    }
  })

  it('a hand may lay it wherever the two overlap, and two shapes of one layer at one place are refused as they were', () => {
    for (const x of [0, 10, 100]) {
      const doc = drawingOf([HOME, above({ id: 'on', x, z: 0 }), { id: 's', x: 0, z: 300 }], [['h', 's']])
      expect(homeLoopByHand(doc, 'h', 'on', all(doc))).toEqual({ why: null, laid: layoutHomeLoops(doc, { draft: { home: 'h', end: { nodeId: 'on' } } }).get(HOME_LOOP_DRAFT) })
      expect(homeLoopByHand(doc, 'h', 'on', all(doc))).toMatchObject({ laid: { unseen: false, crowded: false } })
    }
    const flat = drawingOf([HOME, { id: 'on', x: 0, z: 0 }], [])
    expect(homeLoopByHand(flat, 'h', 'on', all(flat))).toEqual({ why: 'onEachOther' })
  })

  it('the loop back would be the same ring until the ring is the usual one: the second made lies over the first and is named, a hand gets none; from there on it lies inside the first as between any two shapes', () => {
    const pair = (x: number): Placed[] => [HOME, above({ id: 'on', x, z: 0 })]
    // At one place, a little apart, and parted but not yet by the distance over which the ring draws in.
    for (const x of [0, 10, 119, 121, 120 + DRAWS_IN - 1]) {
      const laid = layoutHomeLoops(drawingOf(pair(x), [['h', 'on'], ['on', 'h']]))
      expect([...crowdedHomeLoops(laid)]).toEqual(['on>h'])
      const [first, back] = [laid.get('h>on') as LaidHomeLoop, laid.get('on>h') as LaidHomeLoop]
      expect(back).toMatchObject({ crowdedBy: 'h>on', crowdedAt: 'on', unseen: false })
      expect([back.rx, back.ry]).toEqual([first.rx, first.ry])
      near(back.centre, first.centre.x, first.centre.z)
      expect(homeLoopByHand(drawingOf(pair(x), [['h', 'on']]), 'on', 'h', new Set(['h', 'on']))).toEqual({ why: 'noRoom' })
      // The first made is the one that stands, whichever way it runs.
      expect([...crowdedHomeLoops(layoutHomeLoops(drawingOf(pair(x), [['on', 'h'], ['h', 'on']])))]).toEqual(['h>on'])
    }
    const usual = drawingOf(pair(120 + DRAWS_IN), [['h', 'on']])
    expect(homeLoopByHand(usual, 'on', 'h', new Set(['h', 'on'])).why).toBe(null)
  })
})

describe('what is drawn of a loop that is drawn out to a place', () => {
  it('runs from the outline of its home to the place and back, with no shape at its end', () => {
    const doc = drawingOf([HOME], [])
    const laid = layoutHomeLoops(doc, { draft: { home: 'h', end: { at: { x: 400, z: 0 } } } }).get(HOME_LOOP_DRAFT) as LaidHomeLoop
    near(laid.endTip, 400, 0)
    const { wayOut, wayBack } = shownSpans(laid, doc.nodes.h, null)
    // Each half is one stretch that ends, or begins, at the tip of the end: 2 PI on the way out and on the way back.
    expect(wayOut).toHaveLength(1)
    expect(wayBack).toHaveLength(1)
    expect(wayOut[0].to).toBeCloseTo(2 * Math.PI, 6)
    expect(wayBack[0].from).toBeCloseTo(2 * Math.PI, 6)
    // At its other end each stretch stands where the line comes out from under the home: on the outline of a box of 120 by 80.
    for (const a of [wayOut[0].from, wayBack[0].to]) {
      const { x, z } = ringPoint(laid, a)
      expect(Math.max(Math.abs(x) / 60, Math.abs(z) / 40)).toBeCloseTo(1, 1)
    }
  })
})
