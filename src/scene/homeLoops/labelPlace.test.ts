import { afterEach, describe, expect, it } from 'vitest'
import { archAt } from '../../geometry/homeLoopArch'
import { layoutHomeLoops, ringPoint, shownSpans } from '../../geometry/homeLoopLayout'
import type { HomeLoopSpan, LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { drawingOf, passing } from '../../geometry/testing/homeLoops'
import type { Placed } from '../../geometry/testing/homeLoops'
import { homeLoopLabelPatch, homeLoopsOf, patchedHomeLoop, putHomeLoop } from '../../model/homeLoop'
import type { HomeLoopTrip } from '../../model/homeLoop'
import { footprintBounds, pointInFootprint } from '../../model/geometry'
import type { ArchDocument, Vec3 } from '../../model/types'
import { homeLoops } from '../../samples/testing'
import type { HeadPlacement } from '../edges/layout'
import { EDGE_LABEL, estimateLabel } from '../edges/look'
import { standAsArch, USUAL_ARCH } from './arched'
import { HOME_LOOP_LOOK } from './drawn'
import { homeLoopAt } from './homeLoopAt'
import type { LineOfSight } from './homeLoopAt'
import { homeLoopLabelPlace, homeLoopTextSize, standingTrip, tripAtPlace } from './labelPlace'
import type { LabelPlate } from './labelPlace'
import { homeLoopTextBlock, homeLoopTextsOnStage, keepLoopTextBlock, loopForLabel, plateOfBlock } from './labelsDrawn'
import { createHomeLoopSheaves, drawLoop, loopsToDraw } from './sheaves'

/** Where the text of each trip of a loop stands, and which trip a drawn piece under the pointer is of. */

afterEach(() => standAsArch(USUAL_ARCH))

const SHAPES: Placed[] = [
  { id: 'h', x: 0, z: 0 },
  { id: 'e', x: 600, z: 0 },
  { id: 'p', x: 200, z: -260 },
  { id: 'q', x: 400, z: -260 },
  { id: 'r', x: 300, z: 260 },
]
const TRIPS: readonly HomeLoopTrip[] = ['out', 'back']
const HALF = { out: 'wayOut', back: 'wayBack' } as const
const plain = () => drawingOf(SHAPES, [['h', 'e']])
/** The same loop passing two shapes on its way out and one on its way back. */
const through = () => passing(passing(drawingOf(SHAPES, [['h', 'e']]), 'h>e', 'h', ['p', 'q']), 'h>e', 'e', ['r'])
/** A small shape on the corner of a large one: the way back of their loop never comes out from under them. */
const under = () => drawingOf([{ id: 'h', x: 0, z: 0, width: 300, depth: 200 }, { id: 'e', x: 180, z: 60, width: 80, depth: 60 }], [['h', 'e']])

/** The loop `h>e` of a drawing as the flat view (or the 3D view) draws it, as the place of a text asks it. */
function loopOf(doc: ArchDocument, arched = false) {
  const [loop] = loopsToDraw(doc, layoutHomeLoops(doc), 12, arched)
  return loopForLabel(loop)
}

/** The length of a stretch of the ring, walked in small steps. */
function lengthOf(laid: LaidHomeLoop, { from, to }: HomeLoopSpan, steps = 400): number {
  let length = 0
  for (let step = 0; step < steps; step++) {
    const [a, b] = [ringPoint(laid, from + ((to - from) * step) / steps), ringPoint(laid, from + ((to - from) * (step + 1)) / steps)]
    length += Math.hypot(b.x - a.x, b.z - a.z)
  }
  return length
}

/** The drawn stretch of a trip on which a place of the floor lies, and how much of its length lies before the place. */
function onStretch(doc: ArchDocument, trip: HomeLoopTrip, place: Vec3): { span: HomeLoopSpan; share: number } | undefined {
  const { laid, home, end } = loopOf(doc)
  for (const span of shownSpans(laid, home, end)[HALF[trip]]) {
    for (let step = 0; step <= 2000; step++) {
      const a = span.from + ((span.to - span.from) * step) / 2000
      const at = ringPoint(laid, a)
      if (Math.hypot(at.x - place.x, at.z - place.z) < 0.5) return { span, share: lengthOf(laid, { from: span.from, to: a }) / lengthOf(laid, span) }
    }
  }
  return undefined
}

describe('the place of the text of a trip of a loop', () => {
  it('in the flat view a loop between two shapes says its way out at the middle of that half, a little over the floor of its layer', () => {
    const loop = loopOf(plain())
    const out = homeLoopLabelPlace(loop, 'out')
    const tip = ringPoint(loop.laid, 1.5 * Math.PI)
    expect([out.x, out.z]).toEqual([expect.closeTo(tip.x, 1), expect.closeTo(tip.z, 1)])
    expect(out.y).toBe(HOME_LOOP_LOOK.lift)
  })

  it.each([['between two shapes', plain], ['passing two shapes out and one back', through]] as const)('%s: each text lies at the middle of the longest drawn stretch of its own trip, the first of equals', (_name, make) => {
    const doc = make()
    const { laid, home, end } = loopOf(doc)
    for (const trip of TRIPS) {
      const found = onStretch(doc, trip, homeLoopLabelPlace(loopOf(doc), trip))
      expect(found, trip).toBeDefined()
      expect(found?.share, trip).toBeCloseTo(0.5, 1)
      const spans = shownSpans(laid, home, end)[HALF[trip]]
      const longest = spans.reduce((best, span) => (lengthOf(laid, span) > lengthOf(laid, best) + 1e-6 ? span : best))
      expect(found?.span, trip).toEqual(longest)
    }
  })

  it('a text never lies under a shape of the drawing, whatever the loop passes', () => {
    const doc = through()
    for (const arched of [false, true]) {
      for (const trip of TRIPS) {
        const at = homeLoopLabelPlace(loopOf(doc, arched), trip)
        for (const shape of Object.values(doc.nodes)) expect(pointInFootprint(shape, { x: at.x, z: at.z }), `${trip} ${shape.id}`).toBe(false)
      }
    }
  })

  it.each([['wayOut', 'out', 'back'], ['wayBack', 'back', 'out']] as const)('in the 3D view with %s as the arch the text of the trip %s stands at the middle of the arch and the text of the trip %s on the floor where the flat view has it', (choice, stands, lies) => {
    standAsArch(choice)
    const doc = plain()
    const loop = loopOf(doc, true)
    expect(standingTrip(loop.arch)).toBe(stands)
    const { outside, heights } = loop.arch!
    const top = { x: 0, y: 0, z: 0 }
    archAt(loop.laid, outside, heights, (outside.from + outside.to) / 2, top, { x: 0, y: 0, z: 0 })
    expect(homeLoopLabelPlace(loop, stands)).toEqual(top)
    expect(top.y).toBeGreaterThan(Math.max(heights.homeTop, heights.endTop))
    expect(homeLoopLabelPlace(loop, lies)).toEqual(homeLoopLabelPlace(loopOf(doc), lies))
  })

  it('on a trip that stands and passes shapes the text stands at the top of the hop over its longest stretch, never on the foot of a hop', () => {
    const loop = loopOf(through(), true)
    const hops = loop.arch?.hops ?? []
    expect(hops.length).toBe(3)
    const at = homeLoopLabelPlace(loop, 'out')
    const tops = hops.map(({ outside, heights }) => {
      const top = { x: 0, y: 0, z: 0 }
      archAt(loop.laid, outside, heights, (outside.from + outside.to) / 2, top, { x: 0, y: 0, z: 0 })
      return top
    })
    const longest = hops.reduce((best, hop, index) => (lengthOf(loop.laid, hop.outside) > lengthOf(loop.laid, hops[best].outside) + 1e-6 ? index : best), 0)
    expect(at).toEqual(tops[longest])
    for (const { heights } of hops) expect(at.y).toBeGreaterThan(Math.max(heights.homeTop, heights.endTop))
  })

  it('a trip of which nothing is drawn has its place at the middle of its half of the ring, for whoever opens its text by a command', () => {
    const loop = loopOf(under())
    expect(shownSpans(loop.laid, loop.home, loop.end).wayBack).toEqual([])
    const middle = ringPoint(loop.laid, 2.5 * Math.PI)
    expect(homeLoopLabelPlace(loop, 'back')).toEqual({ x: middle.x, y: loop.height, z: middle.z })
  })
})

/** A box by its least and its most on each axis. */
interface Box {
  min: Vec3
  max: Vec3
}
const AXES = ['x', 'y', 'z'] as const
const boxOf = (points: readonly Vec3[]): Box => ({
  min: { x: Math.min(...points.map((p) => p.x)), y: Math.min(...points.map((p) => p.y)), z: Math.min(...points.map((p) => p.z)) },
  max: { x: Math.max(...points.map((p) => p.x)), y: Math.max(...points.map((p) => p.y)), z: Math.max(...points.map((p) => p.z)) },
})
/** Whether two boxes come nearer to each other than `gap` on every axis; `level`: seen from above, heights are not asked. */
const meet = (a: Box, b: Box, gap = 0, level = false): boolean => AXES.every((axis) => (level && axis === 'y') || (a.min[axis] - gap < b.max[axis] && a.max[axis] + gap > b.min[axis]))

/** The box of an arrowhead: its tip and the rim of its round base, a length behind the tip and half its width round the middle of the base. */
function headBox({ at, direction, length, width }: HeadPlacement): Box {
  const base = { x: at.x - direction.x * length, y: at.y - direction.y * length, z: at.z - direction.z * length }
  // Two ways across the way it points: one level, one square to both.
  const level = Math.hypot(direction.x, direction.z)
  const one = level > 1e-9 ? { x: -direction.z / level, y: 0, z: direction.x / level } : { x: 1, y: 0, z: 0 }
  const other = { x: direction.y * one.z - direction.z * one.y, y: direction.z * one.x - direction.x * one.z, z: direction.x * one.y - direction.y * one.x }
  const rim = Array.from({ length: 24 }, (_, at) => {
    const [c, r] = [(Math.cos((at * Math.PI) / 12) * width) / 2, (Math.sin((at * Math.PI) / 12) * width) / 2]
    return { x: base.x + one.x * c + other.x * r, y: base.y + one.y * c + other.y * r, z: base.z + one.z * c + other.z * r }
  })
  return boxOf([at, ...rim])
}

/**
 * The box of the plate of a text about its place. Lying flat (the flat view) it is as wide as the plate to the
 * east and as tall to the south. Facing the camera (the 3D view) it turns with the camera: on the floor it
 * reaches no farther than its diagonal, and up and down no farther than its height.
 */
function plateBox(at: Vec3, { halfWidth, halfHeight }: LabelPlate, facing: boolean): Box {
  const round = Math.hypot(halfWidth, halfHeight)
  const reach = facing ? { x: round, y: halfHeight, z: round } : { x: halfWidth, y: 0, z: halfHeight }
  return { min: { x: at.x - reach.x, y: at.y - reach.y, z: at.z - reach.z }, max: { x: at.x + reach.x, y: at.y + reach.y, z: at.z + reach.z } }
}

/** The plate of a text of a loop of a drawing as the stage draws it before the text is measured. */
function plateOf(doc: ArchDocument, text: string): LabelPlate {
  const { width, height } = estimateLabel(text, homeLoopTextSize(doc.settings))
  return { halfWidth: width / 2 + EDGE_LABEL.padX, halfHeight: height / 2 + EDGE_LABEL.padY }
}

/** A text of a word, of three, of sixty letters and of three lines. */
const TEXTS = ['answers', 'asks the planner', 'sixty letters of text on the way back of a short loop, here', 'one\ntwo\nthree']
/** The plate of a text comes no nearer to an arrowhead than this: `HOME_LOOP_TEXT.gap`, less what a sum of numbers loses. */
const GAP = 4 - 1e-6

/** Two shapes so near each other that a half of their loop is shorter than a line of text: side by side, and one north of the other. */
const shortEast = () => drawingOf([{ id: 'h', x: 0, z: 0 }, { id: 'e', x: 190, z: 0 }], [['h', 'e']])
const shortNorth = () => drawingOf([{ id: 'h', x: 0, z: 0 }, { id: 'e', x: 0, z: -200 }], [['h', 'e']])
const DRAWINGS = [['the example of loops', homeLoops], ['a short loop to the east', shortEast], ['a short loop to the north', shortNorth]] as const

/** Every loop of a drawing as a view draws it: as the place of a text asks it, and its arrowheads as they are drawn. */
function loopsOf(doc: ArchDocument, arched: boolean) {
  return loopsToDraw(doc, layoutHomeLoops(doc), 12, arched).map((loop) => ({ id: loop.id, loop: loopForLabel(loop), heads: drawLoop(loop).heads }))
}

describe('the text of a trip of a loop keeps clear of the arrowheads of its loop', () => {
  it.each(DRAWINGS)('in the flat view the plate of a text meets no arrowhead of its loop, and comes no nearer than the gap: %s', (_name, make) => {
    const doc = make()
    const loops = loopsOf(doc, false)
    expect(loops.flatMap(({ heads }) => heads).length).toBe(2 * loops.length)
    for (const { id, loop, heads } of loops) {
      for (const trip of TRIPS) {
        for (const text of TEXTS) {
          const plate = plateOf(doc, text)
          const box = plateBox(homeLoopLabelPlace(loop, trip, plate), plate, false)
          for (const head of heads) expect(meet(box, headBox(head), GAP, true), `${id} ${trip} ${JSON.stringify(text)}`).toBe(false)
        }
      }
    }
  })

  it.each(DRAWINGS.flatMap(([name, make]) => (['wayOut', 'wayBack'] as const).map((choice) => [name, choice, make] as const)))('in the 3D view the plate of a text meets no arrowhead of its loop, on the arch and on the floor: %s, %s as the arch', (_name, choice, make) => {
    standAsArch(choice)
    const doc = make()
    const loops = loopsOf(doc, true)
    expect(loops.flatMap(({ heads }) => heads).length).toBe(2 * loops.length)
    for (const { id, loop, heads } of loops) {
      for (const trip of TRIPS) {
        for (const text of TEXTS) {
          const plate = plateOf(doc, text)
          const box = plateBox(homeLoopLabelPlace(loop, trip, plate), plate, true)
          for (const head of heads) expect(meet(box, headBox(head), GAP), `${id} ${trip} ${JSON.stringify(text)}`).toBe(false)
        }
      }
    }
  })

  it('where its trip has the room, the text stands on its line before the arrowhead as the trip runs: its plate ends the gap before the arrowhead begins', () => {
    const doc = homeLoops()
    const { loop, heads } = loopsOf(doc, false).find(({ id }) => id === 'h_east')!
    // The way out of the loop from Home to East runs east along its north half, and the way back west along its south half.
    for (const [trip, head, runs] of [['out', heads[0], 1], ['back', heads[1], -1]] as const) {
      expect(head.direction.x).toBeCloseTo(runs, 1)
      const plate = plateOf(doc, 'asks the planner')
      const at = homeLoopLabelPlace(loop, trip, plate)
      const [onLine] = TRIPS.filter((one) => {
        const spans = shownSpans(loop.laid, loop.home, loop.end)[HALF[one]]
        return spans.some(({ from, to }) => Array.from({ length: 2001 }, (_, step) => ringPoint(loop.laid, from + ((to - from) * step) / 2000)).some((point) => Math.hypot(point.x - at.x, point.z - at.z) < 0.5))
      })
      expect(onLine, trip).toBe(trip)
      expect(at.y, trip).toBe(loop.height)
      const [text, arrow] = [plateBox(at, plate, false), headBox(head)]
      const between = runs === 1 ? arrow.min.x - text.max.x : text.min.x - arrow.max.x
      expect(between, trip).toBeGreaterThanOrEqual(GAP)
      // As near as it is clear: no farther than one step of the walk along the line.
      expect(between, trip).toBeLessThan(4 + 2.5)
    }
  })

  it('on a loop a thousand times as long the text is found as near to its arrowhead, at no more places than on a short one', () => {
    const doc = drawingOf([{ id: 'h', x: 0, z: 0 }, { id: 'e', x: 600_000, z: 0 }], [['h', 'e']])
    const [{ loop, heads }] = loopsOf(doc, false)
    const plate = plateOf(doc, 'asks the planner')
    const began = performance.now()
    const at = homeLoopLabelPlace(loop, 'out', plate)
    expect(performance.now() - began).toBeLessThan(1000)
    const between = headBox(heads[0]).min.x - plateBox(at, plate, false).max.x
    expect(between).toBeGreaterThanOrEqual(GAP)
    expect(between).toBeLessThan(4 + 2.5)
  })

  it('a text whose plate is in the way of no arrowhead stands at the middle of its trip: on the arch and on the floor beside it in the 3D view', () => {
    const doc = homeLoops()
    for (const { loop } of loopsOf(doc, true)) {
      for (const trip of TRIPS) expect(homeLoopLabelPlace(loop, trip, plateOf(doc, 'asks the planner'))).toEqual(homeLoopLabelPlace(loop, trip))
    }
  })

  it('on a trip too short for a text before its arrowhead the arrowhead wins: the text stands across the line, outside its loop, on no arrowhead and on neither of its shapes', () => {
    const doc = shortEast()
    const [{ loop, heads }] = loopsOf(doc, false)
    const long = TEXTS[2]
    for (const trip of TRIPS) {
      const plate = plateOf(doc, long)
      const middle = homeLoopLabelPlace(loop, trip)
      const at = homeLoopLabelPlace(loop, trip, plate)
      const { centre } = loop.laid
      // Straight out from the middle of the loop through the middle of the trip, and farther out than the line.
      const [out, moved] = [{ x: middle.x - centre.x, z: middle.z - centre.z }, { x: at.x - middle.x, z: at.z - middle.z }]
      expect(Math.abs(out.x * moved.z - out.z * moved.x), trip).toBeLessThan(1e-6)
      expect(out.x * moved.x + out.z * moved.z, trip).toBeGreaterThan(0)
      const box = plateBox(at, plate, false)
      for (const head of heads) expect(meet(box, headBox(head), GAP, true), trip).toBe(false)
      for (const shape of [loop.home, loop.end]) {
        const { minX, maxX, minZ, maxZ } = footprintBounds(shape)
        expect(meet(box, { min: { x: minX, y: 0, z: minZ }, max: { x: maxX, y: 0, z: maxZ } }, GAP, true), `${trip} ${shape.id}`).toBe(false)
      }
      // No farther than it must: by its own height, the gap and less than the width of an arrowhead.
      expect(Math.hypot(moved.x, moved.z), trip).toBeLessThan(plate.halfHeight + 4 + 13.2 + 1)
    }
  })

  it('in the 3D view a text whose plate has no room on its trip stands straight over the middle of the trip, as high as it is clear: over the top of a low arch, and over the dashed line of a short loop', () => {
    const doc = drawingOf([{ id: 'h', x: 0, z: 0 }, { id: 'e', x: 150, z: 0 }], [['h', 'e']])
    const [{ loop, heads }] = loopsOf(doc, true)
    const plate = plateOf(doc, 'one\ntwo\nthree\nfour\nfive')
    for (const trip of TRIPS) {
      const middle = homeLoopLabelPlace(loop, trip)
      const at = homeLoopLabelPlace(loop, trip, plate)
      expect(heads.some((head) => meet(plateBox(middle, plate, true), headBox(head), GAP)), trip).toBe(true)
      expect([at.x, at.z], trip).toEqual([middle.x, middle.z])
      expect(at.y, trip).toBeGreaterThan(middle.y)
      // No higher than its own height and the gap over the highest arrowhead.
      expect(at.y, trip).toBeLessThan(Math.max(...heads.map((head) => headBox(head).max.y)) + plate.halfHeight + 4 + 1)
      for (const head of heads) expect(meet(plateBox(at, plate, true), headBox(head), GAP), trip).toBe(false)
    }
  })
})

describe('the texts that the stage draws for its loops', () => {
  const saying = (doc: ArchDocument, out: string | null, back: string | null): ArchDocument => {
    putHomeLoop(doc, patchedHomeLoop(doc, 'h>e', { ...homeLoopLabelPatch('out', out), ...homeLoopLabelPatch('back', back) })!)
    return doc
  }
  const drawnFor = (doc: ArchDocument, arched = false) => homeLoopTextsOnStage(homeLoopsOf(doc), loopsToDraw(doc, layoutHomeLoops(doc), 12, arched))

  it('a loop that says nothing draws no text, and one that says both draws each on its trip in the colour of the loop, with the loop as the place of a text asks it', () => {
    expect(drawnFor(plain())).toEqual([])
    const doc = saying(plain(), 'asks', 'answers')
    const loop = loopOf(doc)
    expect(loop.heads).toHaveLength(2)
    expect(loop.facing).toBeUndefined()
    expect(drawnFor(doc)).toEqual([
      { id: 'h>e', trip: 'out', text: 'asks', color: '#41e0ff', asDrawn: loop },
      { id: 'h>e', trip: 'back', text: 'answers', color: '#41e0ff', asDrawn: loop },
    ])
    // In the 3D view the texts face the camera, and the place of each is asked so.
    expect(drawnFor(doc, true).map((one) => one.asDrawn.facing)).toEqual([true, true])
    // Each stands before the middle of its trip, where the arrowhead lies: the way out runs east, the way back west.
    expect(homeLoopLabelPlace(loop, 'out', plateOf(doc, 'asks')).x).toBeLessThan(homeLoopLabelPlace(loop, 'out').x)
    expect(homeLoopLabelPlace(loop, 'back', plateOf(doc, 'answers')).x).toBeGreaterThan(homeLoopLabelPlace(loop, 'back').x)
  })

  it('the size of a text that the text renderer measured is kept for whoever asks its plate, in place of the estimate, and a size within a twentieth of a unit is the one kept before', () => {
    const [text, size] = ['a text that only this row says', 13]
    expect(homeLoopTextBlock(text, size)).toEqual(estimateLabel(text, size))
    const kept = keepLoopTextBlock(text, size, 150, 16)
    expect(homeLoopTextBlock(text, size)).toBe(kept)
    expect(kept).toEqual({ width: 150, height: 16 })
    expect(keepLoopTextBlock(text, size, 150.04, 16.01)).toBe(kept)
    expect(keepLoopTextBlock(text, size, 151, 16)).toEqual({ width: 151, height: 16 })
    // Another size of text is another measure.
    expect(homeLoopTextBlock(text, 20)).toEqual(estimateLabel(text, 20))
    expect(plateOfBlock({ width: 151, height: 16 })).toEqual({ halfWidth: 151 / 2 + EDGE_LABEL.padX, halfHeight: 8 + EDGE_LABEL.padY })
  })

  it('the text of a trip that the loop hides is not drawn, and the other is', () => {
    const doc = saying(plain(), 'asks', 'answers')
    putHomeLoop(doc, patchedHomeLoop(doc, 'h>e', { hidden: 'out' })!)
    expect(drawnFor(doc).map(({ trip }) => trip)).toEqual(['back'])
    expect(drawnFor(doc, true).map(({ trip }) => trip)).toEqual(['back'])
  })

  it('the text of a trip of which nothing is drawn is not drawn', () => {
    expect(drawnFor(saying(under(), 'asks', 'answers')).map(({ trip }) => trip)).toEqual(['out'])
  })
})

describe('the trip of the piece of a loop under the pointer', () => {
  const all = () => true
  const over = ({ x, z }: Vec3): LineOfSight => ({ ray: { origin: { x, y: 10_000, z }, direction: { x: 0, y: -1, z: 0 } }, reach: () => 7 })
  const SLANT = { x: 0.48, y: -0.6, z: -0.64 }
  const through3d = (point: Vec3): LineOfSight => ({ ray: { origin: { x: point.x - 3000 * SLANT.x, y: point.y - 3000 * SLANT.y, z: point.z - 3000 * SLANT.z }, direction: SLANT }, reach: () => 7 })
  const drawnOf = (doc: ArchDocument, arched: boolean) => {
    const drawn = createHomeLoopSheaves()
    drawn.take(loopsToDraw(doc, layoutHomeLoops(doc), 12, arched))
    return drawn
  }

  it('a place of the floor is of the trip on whose half of the ring it lies', () => {
    const { laid } = loopOf(plain())
    for (const [angle, trip] of [[1.2, 'out'], [1.5, 'out'], [1.9, 'out'], [2.1, 'back'], [2.5, 'back'], [2.8, 'back']] as const) {
      const at = ringPoint(laid, angle * Math.PI)
      expect(tripAtPlace(laid, at.x, at.z), `${angle} PI`).toBe(trip)
    }
  })

  it.each([['between two shapes', plain], ['passing two shapes out and one back', through]] as const)('%s, in the flat view: a press on either half finds the loop with the trip of that half', (_name, make) => {
    const doc = make()
    const drawn = drawnOf(doc, false)
    for (const trip of TRIPS) expect(homeLoopAt(drawn, over(homeLoopLabelPlace(loopOf(doc), trip)), all)).toMatchObject({ id: 'h>e', trip })
  })

  it.each([['wayOut', 'out', 'back'], ['wayBack', 'back', 'out']] as const)('in the 3D view with %s as the arch: a press on the arch finds the trip %s, and one on the dashed line under it the trip %s', (choice, stands, lies) => {
    standAsArch(choice)
    for (const make of [plain, through]) {
      const doc = make()
      const drawn = drawnOf(doc, true)
      const loop = loopOf(doc, true)
      expect(homeLoopAt(drawn, through3d(homeLoopLabelPlace(loop, stands)), all)).toMatchObject({ id: 'h>e', trip: stands })
      expect(homeLoopAt(drawn, through3d(homeLoopLabelPlace(loop, lies)), all)).toMatchObject({ id: 'h>e', trip: lies })
    }
  })
})
