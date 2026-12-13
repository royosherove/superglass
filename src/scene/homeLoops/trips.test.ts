import { afterEach, describe, expect, it } from 'vitest'
import { archHeights, archSpan } from '../../geometry/homeLoopArch'
import type { LoopTrip } from '../../geometry/homeLoopArch'
import { layoutHomeLoops, ringPoint, shownSpans } from '../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { drawingOf } from '../../geometry/testing/homeLoops'
import { mix } from '../../model/colors'
import { layerElevation } from '../../model/layers'
import type { Vec3 } from '../../model/types'
import type { HeadPlacement } from '../edges/layout'
import { tintOn } from '../edges/tint'
import { archedTrip, standAsArch } from './arched'
import { archedHomeLoop, HOME_LOOP_LOOK, HOME_LOOP_SHADOW, spanSegments, switchHeads, travellerAt } from './drawn'
import { homeLoopAt } from './homeLoopAt'
import { createHomeLoopSheaves, drawLoop, loopsToDraw, PIECE_NUMBERS } from './sheaves'

const TRIPS: LoopTrip[] = ['wayOut', 'wayBack']
const [COLOUR, BACKGROUND] = ['#41e0ff', '#101820'] as const

/** A loop from a box 28 high at the middle to a box 44 high at this place, on the layer above where told, as it lies, and as the 3D view draws it for a trip. */
function pair(x: number, z: number, endAbove = false) {
  const doc = drawingOf([{ id: 'h', x: 0, z: 0, height: 28 }, { id: 'e', x, z, height: 44, ...(endAbove ? { layer: 'upper' } : {}) }], [['h', 'e']])
  const laid = layoutHomeLoops(doc).get('h>e') as LaidHomeLoop
  const [home, end] = [doc.nodes.h, doc.nodes.e]
  const heights = archHeights(doc, laid)
  const level = layerElevation(doc, home.layerId)
  const drawn = (trip: LoopTrip) => archedHomeLoop(laid, home, end, COLOUR, BACKGROUND, level, heights, trip)
  return { doc, laid, home, end, heights, level, y: level + HOME_LOOP_LOOK.lift, spans: shownSpans(laid, home, end), drawn }
}

const gap = (one: Vec3, other: { x: number; z: number }): number => Math.hypot(one.x - other.x, one.z - other.z)

/** What stood before a row turned it. */
const before = archedTrip()
afterEach(() => standAsArch(before))

describe('which trip of a loop stands as its arch in the 3D view', () => {
  it('with the way out chosen the arch stands from the top of the home to the top of the end over the line between the two feet of the way out, and the dashed curve lies where the flat view draws the way back', () => {
    const { laid, home, end, heights, y, spans, drawn } = pair(400, 0)
    const { segments, shadow, arch } = drawn('wayOut')
    const outside = archSpan(laid, home, end, 'wayOut')
    const [leaves, lands] = [ringPoint(laid, outside?.from ?? 0), ringPoint(laid, outside?.to ?? 0)]
    expect(segments[0]).toEqual({ x: leaves.x, y: heights.homeTop, z: leaves.z })
    expect(gap(segments.at(-1) as Vec3, lands)).toBeLessThan(1e-9)
    expect(segments.at(-1)?.y).toBeCloseTo(heights.endTop, 9)
    // The loop is its arch and that curve alone: every solid piece stands over the floor.
    expect(Math.min(...segments.map((point) => point.y))).toBeGreaterThanOrEqual(Math.min(heights.homeTop, heights.endTop))
    expect(shadow?.pieces).toEqual(spanSegments(laid, spans.wayBack, y))
    expect(arch).toEqual({ outside, heights, floor: spans.wayBack })
  })

  it('with the way back chosen the arch stands from the top of the end to the top of the home and the dashed curve lies where the flat view draws the way out', () => {
    const { laid, home, end, heights, y, spans, drawn } = pair(400, 0)
    const { segments, shadow, arch } = drawn('wayBack')
    expect(segments[0].y).toBe(heights.endTop)
    expect(segments.at(-1)?.y).toBeCloseTo(heights.homeTop, 9)
    expect(shadow?.pieces).toEqual(spanSegments(laid, spans.wayOut, y))
    expect(arch).toEqual({ outside: archSpan(laid, home, end, 'wayBack'), heights, floor: spans.wayOut })
  })

  it('the arrowhead of the arch stands where it lands and the arrowhead of the dashed curve at its end, each pointing the way its trip runs, with either choice', () => {
    const { home, end, drawn } = pair(400, 0)
    for (const trip of TRIPS) {
      const { segments, shadow, heads } = drawn(trip)
      const [lands, begins] = trip === 'wayOut' ? [end, home] : [home, end]
      const [onFloor, onArch] = heads
      expect(heads).toHaveLength(2)
      expect(onArch.at).toEqual(segments.at(-1))
      expect(onArch.direction.y).toBeLessThan(0)
      expect(gap(onArch.at, lands.position)).toBeLessThan(gap(onArch.at, begins.position))
      // The dashed curve ends at the shape where the arch began, and its arrowhead points into that shape.
      expect(onFloor.at).toEqual(shadow?.pieces.at(-1))
      expect(onFloor.direction.y).toBe(0)
      expect(gap(onFloor.at, begins.position)).toBeLessThan(gap(onFloor.at, lands.position))
      expect(onFloor.direction.x * (begins.position.x - onFloor.at.x) + onFloor.direction.z * (begins.position.z - onFloor.at.z)).toBeGreaterThan(0)
    }
  })

  it('the dashed curve wears the colour of its loop mixed 0.3 toward the background, whichever trip it is', () => {
    const { drawn } = pair(400, 0)
    for (const trip of TRIPS) {
      expect(drawn(trip).color).toBe(tintOn(COLOUR, BACKGROUND))
      expect(drawn(trip).shadow?.color).toBe(mix(tintOn(COLOUR, BACKGROUND), BACKGROUND, HOME_LOOP_SHADOW.toBackground))
    }
  })

  it('between two layers the upright dashed piece stands at the end of the loop with either choice, from where the dashed curve meets the end to the height of the base of the end', () => {
    const { end, heights, y, drawn } = pair(400, 0, true)
    for (const trip of TRIPS) {
      const pieces = drawn(trip).shadow?.pieces ?? []
      const [foot, top] = pieces.slice(-2)
      expect(top).toEqual({ x: foot.x, y: heights.endBase, z: foot.z })
      expect(foot.y).toBe(y)
      // With the way out as the arch the dashed curve begins there; with the way back it ends there.
      expect(foot).toEqual(trip === 'wayOut' ? pieces[0] : pieces.at(-3))
      expect(gap(foot, end.position)).toBeLessThan(120)
    }
  })

  it('a loop round a pair that stand over each other has the chosen trip as its arch with the dashed line under it and one upright piece from its middle, and keeps the other half as the flat view draws it', () => {
    const { laid, y, spans, drawn } = pair(0, 0, true)
    for (const trip of TRIPS) {
      const [stands, lies] = trip === 'wayOut' ? [spans.wayOut, spans.wayBack] : [spans.wayBack, spans.wayOut]
      const { segments, shadow, arch, heads } = drawn(trip)
      const flat = spanSegments(laid, lies, y)
      expect(arch?.outside.winds).toBe(true)
      expect(arch?.floor).toEqual(stands)
      expect(segments.slice(0, flat.length)).toEqual(flat)
      const under = spanSegments(laid, stands, y)
      expect(shadow?.pieces.slice(0, under.length)).toEqual(under)
      const [middle, below] = shadow?.pieces.slice(under.length, under.length + 2) ?? []
      expect(below).toEqual({ x: middle.x, y, z: middle.z })
      expect(middle.y).toBeGreaterThan(y)
      expect(heads.length).toBeGreaterThan(0)
    }
  })

  it('a loop whose arch never comes out from under its shapes has no arch and keeps the other half as the flat view draws it, with either choice', () => {
    const { laid, y, spans, drawn } = pair(10, 0)
    for (const trip of TRIPS) {
      const { segments, arch } = drawn(trip)
      expect(arch).toBeUndefined()
      expect(segments).toEqual(spanSegments(laid, trip === 'wayOut' ? spans.wayBack : spans.wayOut, y))
    }
  })

  it('a loop too short for arrowheads stands as its arch and its dashed curve with none, with either choice', () => {
    // The nearest pair whose loop still comes out from under its two shapes.
    const { laid, drawn } = [122, 126, 130, 134, 138].map((x) => pair(x, 0)).find((one) => one.drawn('wayOut').arch && one.drawn('wayBack').arch) ?? pair(150, 0)
    expect(laid.rx).toBeLessThan(HOME_LOOP_LOOK.leastHeadRx)
    for (const trip of TRIPS) {
      expect(drawn(trip).heads).toEqual([])
      expect(drawn(trip).arch).toBeDefined()
      expect(drawn(trip).shadow?.pieces.length).toBeGreaterThan(0)
    }
  })

  it('a small arrowhead goes out over the arch and back along the dashed curve with the way out chosen, and the other way round with the way back chosen, at the same places of the lap', () => {
    const { laid, home, end, y, drawn } = pair(400, 0)
    const head: HeadPlacement = { kind: 'arrow', at: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 }, length: 0, width: 0, thickness: 0 }
    const toEnd = { x: end.position.x - home.position.x, z: end.position.z - home.position.z }
    for (const trip of TRIPS) {
      const { shown, arch } = drawn(trip)
      for (const place of [0.2, 0.25, 0.3, 0.7, 0.75, 0.8]) {
        const out = place < 0.5
        expect(travellerAt(laid, shown, place, y, head, arch), `${trip} ${place}`).toBe(true)
        // The first half of a lap goes toward the end and the second toward the home, whichever trip stands.
        expect(Math.sign(head.direction.x * toEnd.x + head.direction.z * toEnd.z)).toBe(out ? 1 : -1)
        const onArch = out === (trip === 'wayOut')
        if (onArch) expect(head.at.y).toBeGreaterThan(y)
        else expect([head.at.y, head.direction.y]).toEqual([y, 0])
      }
    }
  })

  it('round a pair that stand over each other a small arrowhead climbs the arch on the trip that stands and comes the other way on the dashed line under it', () => {
    const { laid, y, drawn } = pair(0, 0, true)
    const head: HeadPlacement = { kind: 'arrow', at: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 }, length: 0, width: 0, thickness: 0 }
    for (const trip of TRIPS) {
      const { shown, arch } = drawn(trip)
      const heights = (places: number[]) => places.filter((place) => travellerAt(laid, shown, place, y, head, arch)).map(() => head.at.y)
      const [over, under] = trip === 'wayOut' ? [[0.15, 0.25, 0.35], [0.65, 0.75, 0.85]] : [[0.65, 0.75, 0.85], [0.15, 0.25, 0.35]]
      expect(heights(over).length).toBeGreaterThan(0)
      expect(Math.min(...heights(over))).toBeGreaterThan(y)
      expect(new Set(heights(under))).toEqual(new Set([y]))
    }
  })

  it('in the switch the half that stands as the arch is the half that rises, and the other fades into the dashed curve', () => {
    const { doc, laid, home, end, heights, y, spans } = pair(400, 0)
    const all = layoutHomeLoops(doc)
    for (const trip of TRIPS) {
      standAsArch(trip)
      const sheaves = createHomeLoopSheaves()
      sheaves.take(loopsToDraw(doc, all, 4, true))
      const [sheaf] = [...sheaves.sheaves.values()]
      const stands = sheaves.standing.get('h>e')
      const pieces = (): number[] => [...sheaf.points.slice(0, (stands?.pieces ?? 0) * PIECE_NUMBERS)]
      const shadow = [...sheaf.shadows]
      const upright = pieces()
      const outside = archSpan(laid, home, end, trip)
      const [leaves, lands] = [ringPoint(laid, outside?.from ?? 0), ringPoint(laid, outside?.to ?? 0)]
      // No point is ever higher than where it ends, and the line keeps its two feet through the switch.
      let top = y
      for (const flat of [0.9, 0.6, 0.3, 0.1]) {
        sheaves.turn(flat)
        const now = pieces()
        const heights3 = now.filter((_, at) => at % 3 === 1)
        expect(Math.max(...heights3)).toBeGreaterThanOrEqual(top)
        top = Math.max(...heights3)
        now.forEach((height, at) => at % 3 === 1 && expect(height).toBeLessThanOrEqual(Math.max(y, upright[at]) + 1e-3))
        expect(Math.hypot(now[0] - leaves.x, now[2] - leaves.z)).toBeLessThan(1e-3)
        expect(Math.hypot(now.at(-3)! - lands.x, now.at(-1)! - lands.z)).toBeLessThan(1e-3)
        // The other half stays where it lies: no number of the dashed curve moves.
        expect([...sheaf.shadows]).toEqual(shadow)
      }
      expect(top).toBeGreaterThan(Math.max(heights.homeTop, heights.endTop))
      // Lying, the half that rises is its half of the ring as the flat view draws it; upright again, its arch to the number.
      sheaves.turn(0)
      expect(pieces()).toEqual(upright)
      expect(sheaf.shadows.slice(0, 6)).toEqual(new Float32Array(spanSegments(laid, trip === 'wayOut' ? spans.wayBack : spans.wayOut, y).slice(0, 2).flatMap(({ x, y: height, z }) => [x, height, z])))
    }
  })

  it('through the switch each arrowhead slides along its own half: the one of the half that rises ends where the arch lands, the other at the end of the dashed curve', () => {
    const { laid, home, end, spans, drawn } = pair(400, 0)
    for (const trip of TRIPS) {
      const { arch } = drawn(trip)
      const { lies, rises } = switchHeads(laid, home, end, arch, trip)
      const [risen, lying] = trip === 'wayOut' ? [spans.wayOut, spans.wayBack] : [spans.wayBack, spans.wayOut]
      const within = (angle: number | null, half: typeof risen) => angle !== null && half[0].from <= angle && angle <= (half.at(-1)?.to ?? 0)
      expect(rises.standing).toBe(arch?.outside.to)
      expect(lies.standing).toBe(lying.at(-1)?.to)
      expect([within(rises.lying, risen), within(lies.lying, lying)]).toEqual([true, true])
      // A loop with no arch keeps the arrowhead of the half that lies where it is, and the other is gone in the 3D view.
      const none = switchHeads(laid, home, end, undefined, trip)
      expect([none.lies.standing, none.rises.standing]).toEqual([none.lies.lying, null])
    }
  })

  it('a loop is found on its arch and on its dashed curve with either choice, and not beside them', () => {
    const { doc, laid, drawn } = pair(400, 0)
    const all = layoutHomeLoops(doc)
    /** A line of sight that comes down aslant through a place. */
    const through = (place: Vec3) => ({ ray: { origin: { x: place.x + 300, y: place.y + 1000, z: place.z + 400 }, direction: { x: -300 / Math.hypot(300, 1000, 400), y: -1000 / Math.hypot(300, 1000, 400), z: -400 / Math.hypot(300, 1000, 400) } }, reach: () => 5 })
    for (const trip of TRIPS) {
      standAsArch(trip)
      const sheaves = createHomeLoopSheaves()
      sheaves.take(loopsToDraw(doc, all, 4, true))
      const { segments, shadow, height } = drawn(trip)
      const onArch = segments[segments.length / 2]
      const onFloor = shadow?.pieces[Math.floor((shadow?.pieces.length ?? 0) / 4) * 2] as Vec3
      expect(homeLoopAt(sheaves, through(onArch), () => true)?.piece[0].y).toBeGreaterThan(height)
      expect(homeLoopAt(sheaves, through(onFloor), () => true)?.piece.map((end) => end.y)).toEqual([height, height])
      // On the floor under the middle of the arch nothing of the loop is drawn: the half that stands has left it.
      const beside = { x: laid.centre.x + (onArch.x - laid.centre.x) * 3, y: height, z: laid.centre.z + (onArch.z - laid.centre.z) * 3 }
      expect(homeLoopAt(sheaves, through(beside), () => true)).toBeNull()
    }
  })

  it('the ghost of a pull stands as the arch of the trip that is chosen: what draws a loop for the stage and for the ghost asks one function, and draws the trip that it is handed', () => {
    const { laid, home, end, heights, level, drawn } = pair(400, 0)
    const loop = { laid, home, end, color: COLOUR, background: BACKGROUND, level, arch: heights }
    // Where nobody chose, the arch of a loop is its way out.
    expect(before).toBe('wayOut')
    for (const trip of TRIPS) {
      standAsArch(trip)
      expect(archedTrip()).toBe(trip)
      expect(drawLoop(loop)).toEqual(drawn(trip))
      expect(archedHomeLoop(laid, home, end, COLOUR, BACKGROUND, level, heights)).toEqual(drawn(trip))
    }
    expect(drawLoop(loop, 'wayOut')).toEqual(drawn('wayOut'))
  })

  it('a turn of the choice writes each standing loop once and nothing in the flat view', () => {
    const { doc } = pair(400, 0)
    const laid = layoutHomeLoops(doc)
    for (const [arched, written] of [[true, 1], [false, 0]] as const) {
      const sheaves = createHomeLoopSheaves()
      standAsArch('wayOut')
      sheaves.take(loopsToDraw(doc, laid, 4, arched))
      const was = { ...sheaves.writes }
      standAsArch('wayBack')
      sheaves.take(loopsToDraw(doc, laid, 4, arched))
      expect(sheaves.writes.points - was.points).toBe(written)
      expect(sheaves.writes.colours).toBe(was.colours)
      // Taken again with nothing turned, nothing is written.
      sheaves.take(loopsToDraw(doc, laid, 4, arched))
      expect(sheaves.writes.points - was.points).toBe(written)
    }
  })

  it('in the middle of a switch a turn of the choice writes each standing loop anew once, the next frame turns it once to where the switch has come, and then nothing is written', () => {
    const { doc, home, end, heights } = pair(400, 0)
    const laid = layoutHomeLoops(doc)
    const sheaves = createHomeLoopSheaves()
    standAsArch('wayOut')
    sheaves.take(loopsToDraw(doc, laid, 4, true))
    sheaves.turn(0.5)
    const [sheaf] = [...sheaves.sheaves.values()]
    const firstFoot = () => ({ x: sheaf.points[0], z: sheaf.points[2] })
    expect(gap({ ...firstFoot(), y: 0 }, home.position)).toBeLessThan(gap({ ...firstFoot(), y: 0 }, end.position))
    const was = sheaves.writes.points
    standAsArch('wayBack')
    sheaves.take(loopsToDraw(doc, laid, 4, true))
    expect(sheaves.writes.points - was).toBe(1)
    sheaves.turn(0.5)
    expect(sheaves.writes.points - was).toBe(2)
    // The half that turns now leaves the end, half-way up to its arch.
    expect(gap({ ...firstFoot(), y: 0 }, end.position)).toBeLessThan(gap({ ...firstFoot(), y: 0 }, home.position))
    const top = Math.max(...[...sheaf.points.slice(0, (sheaves.standing.get('h>e')?.pieces ?? 0) * PIECE_NUMBERS)].filter((_, at) => at % 3 === 1))
    expect(top).toBeGreaterThan(Math.max(heights.homeTop, heights.endTop) / 2)
    expect(top).toBeLessThan(Math.max(heights.homeTop, heights.endTop) + heights.rise)
    sheaves.turn(0.5)
    sheaves.take(loopsToDraw(doc, laid, 4, true))
    expect(sheaves.writes.points - was).toBe(2)
  })
})
