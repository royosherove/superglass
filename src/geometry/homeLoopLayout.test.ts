import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import type { ArchDocument, NodeItem, Vec2 } from '../model/types'
import { nameRoom } from '../scene/nodes/labelLayout'
import { unrotateLocal } from '../model/geometry'
import { LIMITS } from '../model/validate'
import { crowdedHomeLoops, HOME_LOOP_DRAFT, HOME_LOOP_RULES, homeLoopByHand, homeLoopCrossings, layoutHomeLoops, ringPoint, shownSpans } from './homeLoopLayout'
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
  const NORTH = { x: 0, z: -1 }

  /** What is drawn of the loop from `h`: its entry, and points of each stretch of its line from end to end. */
  function drawnTo(doc: ArchDocument, end: string): { laid: LaidHomeLoop; wayOut: HomeLoopSpan[]; wayBack: HomeLoopSpan[]; points: Vec2[] } {
    const laid = laidTo(doc, end)
    const { wayOut, wayBack } = shownSpans(laid, doc.nodes.h, doc.nodes[end])
    const points = [...wayOut, ...wayBack].flatMap(({ from, to }) => Array.from({ length: 41 }, (_, at) => ringPoint(laid, from + ((to - from) * at) / 40)))
    return { laid, wayOut, wayBack, points }
  }

  /** The ring lies beside the pair: it leaves this way, one stretch of each half shows, round its outer tip, and no point of them is under either shape. */
  function liesBeside(doc: ArchDocument, end: string, way: Vec2): void {
    const { laid, wayOut, wayBack, points } = drawnTo(doc, end)
    expect(laid).toMatchObject({ id: `h>${end}`, home: 'h', end, unseen: false, crowded: false, rx: HOME_LOOP_RULES.besideHalfLength })
    near(laid.along, way.x, way.z)
    expect([wayOut.length, wayBack.length]).toEqual([1, 1])
    expect(wayOut[0].to).toBe(2 * Math.PI)
    expect(wayBack[0].from).toBe(2 * Math.PI)
    for (const point of points.slice(1, -1)) expect(under(doc.nodes.h, point) || under(doc.nodes[end], point)).toBe(false)
    // Its first tip is under the pair and its second is out beside it.
    expect(under(doc.nodes.h, laid.homeTip) || under(doc.nodes[end], laid.homeTip)).toBe(true)
    expect(under(doc.nodes.h, laid.endTip) || under(doc.nodes[end], laid.endTip)).toBe(false)
    expect(numbersOf(laid).every(Number.isFinite)).toBe(true)
  }

  it('two shapes that stand apart: the loop lies, to the number, as between the same two shapes on one layer', () => {
    const shapes: Placed[] = [HOME, { id: 'e', x: 400, z: 0 }, { id: 's', x: 60, z: 300, kind: 'diamond' }]
    const [flat, layered] = [drawing(shapes), drawing([HOME, ...shapes.slice(1).map(above)])]
    for (const end of ['e', 's']) {
      expect(laidTo(layered, end)).toEqual(laidTo(flat, end))
      expect(shownSpans(laidTo(layered, end), layered.nodes.h, layered.nodes[end])).toEqual(shownSpans(laidTo(flat, end), flat.nodes.h, flat.nodes[end]))
    }
  })

  it('one shape at the very place of the other: the ring comes out to the north of both', () => {
    const doc = drawing([HOME, above({ id: 'on', x: 0, z: 0 })])
    liesBeside(doc, 'on', NORTH)
    const { laid, wayOut, wayBack } = drawnTo(doc, 'on')
    // A quarter of its length is under the pair: its middle stands half its half length north of the outline, 40 from the middle.
    near(laid.centre, 0, -40 - HOME_LOOP_RULES.besideHalfLength / 2)
    near(laid.homeTip, 0, -40 + HOME_LOOP_RULES.besideHalfLength / 2)
    expect(laid.ry).toBeCloseTo(HOME_LOOP_RULES.aspect * HOME_LOOP_RULES.besideHalfLength, 9)
    // Each half shows from the outline on: the middle of each half, where its arrowhead stands, is drawn.
    expect(wayOut[0].from).toBeLessThan(1.4 * Math.PI)
    expect(wayBack[0].to).toBeGreaterThan(2.6 * Math.PI)
  })

  it('ten apart: the ring comes out beyond both shapes on the side of the end', () => {
    const doc = drawing([HOME, above({ id: 'on', x: 10, z: 0 })])
    liesBeside(doc, 'on', { x: 1, z: 0 })
    // East of the end's outline, which is the outer one: 10 + 60 from the home's middle.
    near(laidTo(doc, 'on').centre, 70 + HOME_LOOP_RULES.besideHalfLength / 2, 0)
  })

  it('a lower shape larger than the upper: the ring comes out from under the larger, whichever of the two is the home', () => {
    const [small, large]: Placed[] = [{ id: 'h', x: 0, z: 0, width: 60, depth: 40 }, { id: 'on', x: 0, z: 0, width: 300, depth: 200 }]
    const smallHome = drawing([above(small), large])
    liesBeside(smallHome, 'on', NORTH)
    const largeHome = drawing([{ ...large, id: 'h' }, above({ ...small, id: 'on' })])
    liesBeside(largeHome, 'on', NORTH)
    for (const doc of [smallHome, largeHome]) near(laidTo(doc, 'on').centre, 0, -100 - HOME_LOOP_RULES.besideHalfLength / 2)
  })

  it('the home on the upper layer or on the lower: the same ring, with the two shapes the other way round', () => {
    const lowerHome = drawing([HOME, above({ id: 'on', x: 10, z: 0 })])
    const upperHome = drawing([above(HOME), { id: 'on', x: 10, z: 0 }])
    liesBeside(upperHome, 'on', { x: 1, z: 0 })
    expect(numbersOf(laidTo(upperHome, 'on'))).toEqual(numbersOf(laidTo(lowerHome, 'on')))
  })

  it('a shape that is turned: nothing of the line is drawn across it', () => {
    liesBeside(drawing([HOME, above({ id: 'on', x: 0, z: 0, width: 200, depth: 60, rotation: 35 })]), 'on', NORTH)
    liesBeside(drawing([{ ...HOME, kind: 'diamond', rotation: 20 }, above({ id: 'on', x: 12, z: -9, kind: 'ellipse' })]), 'on', { x: 0.8, z: -0.6 })
  })

  it('as one shape is moved off the other, the ring beside the pair gives way to the ring between the two where that one shows', () => {
    const at = (x: number) => drawing([HOME, above({ id: 'on', x, z: 0 })])
    // Boxes of 120: they overlap until they stand 120 apart, and the ring between them is wholly under the two until then.
    expect(laidTo(at(119), 'on').rx).toBe(HOME_LOOP_RULES.besideHalfLength)
    expect(laidTo(at(121), 'on')).toEqual(laidTo(drawing([HOME, { id: 'on', x: 121, z: 0 }]), 'on'))
  })

  it('a ring that lies as it lay is handed its very entry', () => {
    const doc = drawing([HOME, above({ id: 'on', x: 0, z: 0 }), { id: 'e', x: 400, z: 0 }])
    const first = layoutHomeLoops(doc)
    expect(layoutHomeLoops(movedTo(doc, 'e', 420, 0)).get('h>on')).toBe(first.get('h>on'))
    expect(layoutHomeLoops(movedTo(doc, 'on', 0, 2)).get('h>on')).not.toBe(first.get('h>on'))
  })

  it('at its end the ring leaves the way it leaves its home: a loop of the end to the other side keeps its width, one the same way has no room', () => {
    const pair: Placed[] = [HOME, above({ id: 'on', x: 0, z: 0 })]
    const south = drawingOf([...pair, { id: 's', x: 0, z: 300 }], [['h', 'on'], ['on', 's']])
    expect(crowdedHomeLoops(layoutHomeLoops(south)).size).toBe(0)
    expect(layoutHomeLoops(south).get('on>s')).toMatchObject({ ry: layoutHomeLoops(drawingOf([...pair, { id: 's', x: 0, z: 300 }], [['on', 's']])).get('on>s')?.ry })
    const north = drawingOf([...pair, { id: 'n', x: 0, z: -300 }], [['h', 'on'], ['on', 'n']])
    expect([...crowdedHomeLoops(layoutHomeLoops(north))].sort()).toEqual(['h>on', 'on>n'])
  })

  it('a hand may lay it, and is refused where it would have no room or take the room of a loop that had it', () => {
    const pair: Placed[] = [HOME, above({ id: 'on', x: 0, z: 0 })]
    const free = drawingOf([...pair, { id: 's', x: 0, z: 300 }], [['h', 's']])
    expect(homeLoopByHand(free, 'h', 'on', all(free))).toEqual({ why: null, laid: layoutHomeLoops(free, { draft: { home: 'h', end: { nodeId: 'on' } } }).get(HOME_LOOP_DRAFT) })
    expect(homeLoopByHand(free, 'h', 'on', all(free))).toMatchObject({ laid: { unseen: false, rx: HOME_LOOP_RULES.besideHalfLength } })
    // A loop from the home to the north leaves the same way: the two would lie on each other.
    const taken = drawingOf([...pair, { id: 'n', x: 0, z: -300 }], [['h', 'n']])
    expect(homeLoopByHand(taken, 'h', 'on', all(taken))).toEqual({ why: 'noRoom' })
    // Two shapes of one layer at one place are refused as they were.
    const flat = drawingOf([HOME, { id: 'on', x: 0, z: 0 }], [])
    expect(homeLoopByHand(flat, 'h', 'on', all(flat))).toEqual({ why: 'onEachOther' })
  })

  it('the loop back comes out on the other side where the two stand a little apart; at one place it would lie on the first, and a hand gets none', () => {
    const pair = (x: number): Placed[] => [HOME, above({ id: 'on', x, z: 0 })]
    const laid = layoutHomeLoops(drawingOf(pair(10), [['h', 'on'], ['on', 'h']]))
    expect(crowdedHomeLoops(laid).size).toBe(0)
    near((laid.get('on>h') as LaidHomeLoop).along, -1, 0)
    expect((laid.get('on>h') as LaidHomeLoop).ry).toBe((laid.get('h>on') as LaidHomeLoop).ry)
    expect(homeLoopByHand(drawingOf(pair(10), [['h', 'on']]), 'on', 'h', new Set(['h', 'on'])).why).toBe(null)
    expect(homeLoopByHand(drawingOf(pair(0), [['h', 'on']]), 'on', 'h', new Set(['h', 'on']))).toEqual({ why: 'noRoom' })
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
