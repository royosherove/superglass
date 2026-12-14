import { describe, expect, it } from 'vitest'
import { archAt, archHeights, archMiddle, archPoints, archSpan, HOME_LOOP_ARCH, passedHeights } from '../../geometry/homeLoopArch'
import { layoutHomeLoops, ringPoint, ringRun, shownSpans, wayBackOutside } from '../../geometry/homeLoopLayout'
import type { HomeLoopSpan, LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { drawingOf, passing } from '../../geometry/testing/homeLoops'
import type { Placed } from '../../geometry/testing/homeLoops'
import { mix } from '../../model/colors'
import type { ArchDocument, NodeItem, Vec2, Vec3 } from '../../model/types'
import { pointInFootprint } from '../../model/geometry'
import { createDocument, createNode } from '../../model/defaults'
import { putHomeLoop } from '../../model/homeLoop'
import { layerElevation } from '../../model/layers'
import { loadSample, SAMPLES } from '../../samples'
import { laidHomeLoops } from '../../sim/loopsPlay'
import { shapesShownIn } from '../../store/selectors'
import { arrowSize, headThickness } from '../edges/look'
import { tintOn } from '../edges/tint'
import type { HeadPlacement } from '../edges/layout'
import { nameRoom } from '../nodes/labelLayout'
import { clipVolume } from '../stage/bounds'
import { standAsArch } from './arched'
import { archedHomeLoop, drawnHomeLoop, HOME_LOOP_LOOK, HOME_LOOP_SHADOW, HOME_LOOP_TRAVEL, lapSecondsOf, piecesOfHalf, ringHeads, ringLength, spanSegments, travellerAt } from './drawn'

// These rows hold the 3D drawing as it is with the way back chosen as the arch.
standAsArch('wayBack')

type Spans = ReturnType<typeof shownSpans>

/** A loop from a box of 120 by 80 at the middle to such a box this far east of it, as it lies, with what of it is shown. */
function east(distance: number): { laid: LaidHomeLoop; spans: Spans } {
  const doc = createDocument('Loop')
  const layerId = doc.layers[0].id
  doc.nodes.h = createNode({ id: 'h', layerId, kind: 'box', x: 0, z: 0, size: { width: 120, depth: 80 } })
  doc.nodes.e = createNode({ id: 'e', layerId, kind: 'box', x: distance, z: 0, size: { width: 120, depth: 80 } })
  putHomeLoop(doc, { id: 'h1', home: 'h', end: 'e', color: '#41e0ff' })
  const laid = layoutHomeLoops(doc).get('h1') as LaidHomeLoop
  return { laid, spans: shownSpans(laid, doc.nodes.h, doc.nodes.e) }
}

const Y = 7
const all = ({ wayOut, wayBack }: Spans): HomeLoopSpan[] => [...wayOut, ...wayBack]
/** One whole half of a loop, from tip to tip. */
const WAY_OUT: HomeLoopSpan = { from: Math.PI, to: 2 * Math.PI }

describe('the line of a loop', () => {
  it('runs outside its two shapes in pairs of points, from the home\'s outline to the end\'s and back, at the height it is given', () => {
    const { laid, spans } = east(400)
    const segments = spanSegments(laid, all(spans), Y)
    expect(segments.length % 2).toBe(0)
    expect(segments.every((point) => point.y === Y)).toBe(true)
    // Two stretches, the way out and the way back: within each, a piece begins where the piece before it ended.
    const breaks = segments.flatMap((point, at) => (at >= 2 && at % 2 === 0 && point !== segments[at - 1] ? [at] : []))
    expect(breaks).toHaveLength(1)
    // Each stretch begins and ends on a long side of a box, 40 from its middle line; no point is under a box.
    const [outFrom, outTo, backFrom, backTo] = [segments[0], segments[breaks[0] - 1], segments[breaks[0]], segments.at(-1)!]
    for (const [point, x, z] of [[outFrom, 0, -40], [outTo, 400, -40], [backFrom, 400, 40], [backTo, 0, 40]] as const) {
      expect(point.z).toBeCloseTo(z, 2)
      expect(Math.abs(point.x - x)).toBeLessThan(60)
    }
    for (const point of segments) {
      expect([0, 400].some((x) => Math.abs(point.x - x) < 59.99 && Math.abs(point.z) < 39.99)).toBe(false)
      const along = (point.x - laid.centre.x) / laid.rx
      const across = (point.z - laid.centre.z) / laid.ry
      expect(along * along + across * across).toBeCloseTo(1, 6)
    }
  })

  it('has a piece for about every 8 units of its length, and of each half no fewer than 16 and no more than 48; a stretch takes the cuts that lie in it', () => {
    const pieces = (distance: number, span = WAY_OUT) => spanSegments(east(distance).laid, [span], Y).length / 2
    expect(pieces(100)).toBe(HOME_LOOP_LOOK.leastPieces)
    // 260 apart: half its length 94 and half its width 54.52, so a half of about 241 units: 30 pieces.
    expect(pieces(260)).toBe(30)
    expect(pieces(4000)).toBe(HOME_LOOP_LOOK.mostPieces)
    // A stretch that begins half a piece in and ends a quarter of a piece after the third cut: a short piece, two whole ones, a short one.
    const step = Math.PI / 30
    expect(pieces(260, { from: Math.PI + 0.5 * step, to: Math.PI + 3.25 * step })).toBe(4)
  })

  it('a loop of which nothing is shown has no line and no arrowhead', () => {
    const { laid } = east(400)
    expect(spanSegments(laid, [], Y)).toEqual([])
    expect(ringHeads(laid, { wayOut: [], wayBack: [] }, Y)).toEqual([])
  })
})

describe('the arrowheads of a loop', () => {
  it('one stands about half-way out and one about half-way back, each on the line and pointing the way the loop runs', () => {
    const { laid, spans } = east(400)
    const [out, back] = ringHeads(laid, spans, Y)
    const size = arrowSize(HOME_LOOP_LOOK.width)
    for (const head of [out, back]) {
      expect(head).toMatchObject({ kind: 'arrow', length: size.length, width: size.width })
      expect(head.at.y).toBe(Y)
      const along = (head.at.x - laid.centre.x) / laid.rx
      const across = (head.at.z - laid.centre.z) / laid.ry
      expect(along * along + across * across).toBeCloseTo(1, 6)
      expect(Math.hypot(head.direction.x, head.direction.z)).toBeCloseTo(1, 6)
    }
    // Out along the north, pointing east at the end; back along the south, pointing west at the home.
    expect(out.at.z).toBeLessThan(0)
    expect(out.direction.x).toBeGreaterThan(0.99)
    expect(back.at.z).toBeGreaterThan(0)
    expect(back.direction.x).toBeLessThan(-0.99)
    // The tip is a little past the middle of its half, so that the head lies about the middle.
    const middleOut = ringPoint(laid, 1.5 * Math.PI)
    expect(out.at.x - middleOut.x).toBeCloseTo(HOME_LOOP_LOOK.headAhead, 0)
    const middleBack = ringPoint(laid, 2.5 * Math.PI)
    expect(middleBack.x - back.at.x).toBeCloseTo(HOME_LOOP_LOOK.headAhead, 0)
  })

  it('an arrowhead stands only where its line is drawn', () => {
    const { laid, spans } = east(400)
    // The way back has a gap about its middle, as a name under a shape leaves one: only the way out has its head.
    const gapped = ringHeads(laid, { wayOut: spans.wayOut, wayBack: [{ from: 2.05 * Math.PI, to: 2.4 * Math.PI }, { from: 2.6 * Math.PI, to: 2.95 * Math.PI }] }, Y)
    expect(gapped).toHaveLength(1)
    expect(gapped[0].at.z).toBeLessThan(0)
    // A line that ends under the head, a unit short of its tip, has none either.
    const tip = 1.5 * Math.PI + HOME_LOOP_LOOK.headAhead / laid.rx
    expect(ringHeads(laid, { wayOut: [{ from: 1.05 * Math.PI, to: tip - 1 / laid.rx }], wayBack: [] }, Y)).toEqual([])
    expect(ringHeads(laid, { wayOut: [{ from: 1.05 * Math.PI, to: tip }], wayBack: [] }, Y)).toHaveLength(1)
  })

  it('a loop shorter than 32 from its middle to a tip has none', () => {
    expect(east(100).laid.rx).toBeLessThan(HOME_LOOP_LOOK.leastHeadRx)
    expect(ringHeads(east(100).laid, { wayOut: [WAY_OUT], wayBack: [] }, Y)).toEqual([])
    expect(east(140).laid.rx).toBeGreaterThanOrEqual(HOME_LOOP_LOOK.leastHeadRx)
    expect(ringHeads(east(140).laid, { wayOut: [WAY_OUT], wayBack: [] }, Y)).toHaveLength(1)
  })
})

/** The arrowhead that travels this loop at a place of its lap, where the whole of each half is drawn unless `shown` says otherwise; null where none stands. */
function traveller(laid: LaidHomeLoop, place: number, shown: HomeLoopSpan[] = [WAY_OUT, { from: 2 * Math.PI, to: 3 * Math.PI }]): HeadPlacement | null {
  const head: HeadPlacement = { kind: 'arrow', at: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 }, length: 0, width: 0, thickness: 0 }
  return travellerAt(laid, shown, place, Y, head) ? head : null
}

describe('the arrowheads that travel a loop while it plays', () => {
  it('a traveller runs out along the way out and back along the way back, pointing the way the loop runs', () => {
    const { laid } = east(400)
    // A quarter of the lap is the middle of the way out, which lies north of a loop that runs east; three quarters the middle of the way back.
    const out = traveller(laid, 0.25) as HeadPlacement
    const back = traveller(laid, 0.75) as HeadPlacement
    expect(out.at).toEqual({ ...ringPoint(laid, 1.5 * Math.PI), y: Y })
    expect(out.at.z).toBeLessThan(0)
    expect(out.direction.x).toBeCloseTo(1, 9)
    expect(out.direction.z).toBeCloseTo(0, 9)
    expect(back.at).toEqual({ ...ringPoint(laid, 2.5 * Math.PI), y: Y })
    expect(back.at.z).toBeGreaterThan(0)
    expect(back.direction.x).toBeCloseTo(-1, 9)
    // A little later it is further east on the way out, and it lies flat.
    const later = traveller(laid, 0.3) as HeadPlacement
    expect(later.at.x).toBeGreaterThan(out.at.x)
    expect(later.direction.x).toBeGreaterThan(0)
    expect(later.direction.z).toBeGreaterThan(0)
    expect(later.direction.y).toBe(0)
    expect(Math.hypot(later.direction.x, later.direction.z)).toBeCloseTo(1, 9)
  })

  it('a traveller is the house\'s arrowhead at 0.6 of the size of the two that stand: 9 long and 7.92 across', () => {
    const { laid, spans } = east(400)
    const [stands] = ringHeads(laid, spans, Y)
    const travels = traveller(laid, 0.25) as HeadPlacement
    expect(HOME_LOOP_TRAVEL.size).toBe(0.6)
    expect(travels.kind).toBe('arrow')
    expect(travels.length).toBeCloseTo(9, 9)
    expect(travels.width).toBeCloseTo(7.92, 9)
    for (const side of ['length', 'width', 'thickness'] as const) expect(travels[side]).toBeCloseTo(stands[side] * 0.6, 9)
  })

  it('a traveller stands only where its line is drawn', () => {
    const { laid, spans } = east(400)
    // Under the home and under the end nothing is drawn: at a tip there is no traveller.
    expect(traveller(laid, 0, all(spans))).toBeNull()
    expect(traveller(laid, 0.5, all(spans))).toBeNull()
    expect(traveller(laid, 0.25, all(spans))).not.toBeNull()
    // A stretch that ends a unit short of the tip has none; one that ends at the tip has it.
    const tip = 1.5 * Math.PI
    expect(traveller(laid, 0.25, [{ from: 1.05 * Math.PI, to: tip - 1 / laid.rx }])).toBeNull()
    expect(traveller(laid, 0.25, [{ from: 1.05 * Math.PI, to: tip }])).not.toBeNull()
    // Its foot is its length back along the line: a stretch that begins under it has none.
    const foot = tip - 9 / laid.rx
    expect(traveller(laid, 0.25, [{ from: foot + 1 / laid.rx, to: 2 * Math.PI }])).toBeNull()
    expect(traveller(laid, 0.25, [{ from: foot - 1 / laid.rx, to: 2 * Math.PI }])).not.toBeNull()
    // It does not stand over a gap, as a name under a shape leaves one.
    expect(traveller(laid, 0.25, [{ from: 1.05 * Math.PI, to: tip - 4 / laid.rx }, { from: tip - 2 / laid.rx, to: 2 * Math.PI }])).toBeNull()
  })

  it('near a tip, where the line runs little for the angle, the foot is still the traveller\'s length back along the line', () => {
    const { laid } = east(400)
    // A little past the home's tip: the line runs about `ry` there for each unit of the angle, far less than `rx`.
    const place = 0.02
    const a = Math.PI * (1 + 2 * place)
    const run = Math.hypot(laid.rx * Math.sin(a), laid.ry * Math.cos(a))
    const foot = a - 9 / run
    // By half the loop's length the foot would be a good deal nearer the tip.
    expect(a - 9 / laid.rx - foot).toBeGreaterThan(0.01)
    expect(traveller(laid, place, [{ from: foot + 0.001, to: 2 * Math.PI }])).toBeNull()
    expect(traveller(laid, place, [{ from: foot - 0.001, to: 2 * Math.PI }])).not.toBeNull()
  })

  it('the same place of a lap is the same angle of every ring, whatever its size', () => {
    // How long a loop takes to bring a traveller there is another matter: a longer loop takes more seconds for its lap.
    const [small, large] = [east(300).laid, east(900).laid]
    expect(large.rx).toBeGreaterThan(2 * small.rx)
    for (const place of [0.2, 0.25, 0.4, 0.7, 0.9]) {
      const a = Math.PI * (1 + 2 * place)
      expect(traveller(small, place)?.at).toEqual({ ...ringPoint(small, a), y: Y })
      expect(traveller(large, place)?.at).toEqual({ ...ringPoint(large, a), y: Y })
    }
  })

  it('a loop too short for arrowheads has no traveller', () => {
    expect(ringHeads(east(100).laid, { wayOut: [WAY_OUT], wayBack: [] }, Y)).toEqual([])
    expect(traveller(east(100).laid, 0.25)).toBeNull()
    expect(traveller(east(140).laid, 0.25)).not.toBeNull()
  })

  it('a loop whose way back never comes out has no traveller on its way back', () => {
    const { laid, spans } = east(400)
    const head: HeadPlacement = { kind: 'arrow', at: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 }, length: 0, width: 0, thickness: 0 }
    // As the 3D view hands such a loop on: its way out as the flat view draws it, and no arch.
    const seen = (from: number, to: number): number => Array.from({ length: 50 }, (_, at) => from + ((to - from) * at) / 50).filter((place) => travellerAt(laid, spans.wayOut, place, Y, head)).length
    expect(seen(0, 0.5)).toBeGreaterThan(20)
    expect(seen(0.5, 1)).toBe(0)
  })

  it('on a loop from a box to a zone 160 away a traveller is seen at more than half of the places of a lap, and the lap takes as long as the length of its ring says', () => {
    const doc = drawingOf([{ id: 'h', x: 460, z: 0, width: 160, depth: 80 }, { id: 'z', x: 0, z: 0, width: 440, depth: 300, kind: 'zone' }], [['h', 'z']])
    const laid = layoutHomeLoops(doc).get('h>z') as LaidHomeLoop
    const places = Array.from({ length: 200 }, (_, at) => (at + 0.5) / 200)
    expect(places.filter((place) => traveller(laid, place, all(shownSpans(laid, doc.nodes.h, doc.nodes.z)))).length / places.length).toBeCloseTo(0.56, 2)
    expect(lapSecondsOf(laid)).toBe(lapSecondsOf({ rx: laid.rx, ry: laid.ry }))
  })

  it('the arrowheads that stand are where they stood', () => {
    const { laid, spans } = east(400)
    const size = arrowSize(HOME_LOOP_LOOK.width)
    expect(size).toMatchObject({ length: 15, width: 13.2 })
    // Each by the sum that placed it before anything travelled: its tip 8 past the middle of its half, the way the angle grows.
    const stood = [1.5, 2.5].map((half) => {
      const a = half * Math.PI + HOME_LOOP_LOOK.headAhead / laid.rx
      const dx = -laid.along.x * laid.rx * Math.sin(a) + laid.across.x * laid.ry * Math.cos(a)
      const dz = -laid.along.z * laid.rx * Math.sin(a) + laid.across.z * laid.ry * Math.cos(a)
      const length = Math.hypot(dx, dz)
      return { kind: 'arrow', at: { ...ringPoint(laid, a), y: Y }, direction: { x: dx / length, y: 0, z: dz / length }, length: size.length, width: size.width, thickness: size.thickness }
    })
    expect(ringHeads(laid, spans, Y)).toEqual(stood)
  })
})

describe('all that is drawn of a loop', () => {
  it('comes from one place: its pieces and its arrowheads a little over its layer, and its colour as the background of the diagram shows it', () => {
    const doc = createDocument('Loop')
    const layerId = doc.layers[0].id
    const [home, end] = [0, 400].map((x) => createNode({ id: `s${x}`, layerId, kind: 'box', x, z: 0, size: { width: 120, depth: 80 } }))
    Object.assign(doc.nodes, { [home.id]: home, [end.id]: end })
    putHomeLoop(doc, { id: 'h1', home: home.id, end: end.id, color: '#41e0ff' })
    const laid = layoutHomeLoops(doc).get('h1') as LaidHomeLoop
    const spans = shownSpans(laid, home, end)
    const y = 30 + HOME_LOOP_LOOK.lift
    const dark = drawnHomeLoop(laid, home, end, '#41e0ff', '#0b1220', 30)
    expect(dark).toEqual({ segments: spanSegments(laid, all(spans), y), heads: ringHeads(laid, spans, y), color: '#41e0ff', shown: all(spans), height: y })
    expect(dark.heads).toHaveLength(2)
    // On a light diagram the same loop is drawn deeper, where it was.
    const light = drawnHomeLoop(laid, home, end, '#41e0ff', '#f3f5f9', 30)
    expect(light.color).toBe(tintOn('#41e0ff', '#f3f5f9'))
    expect(light.color).not.toBe('#41e0ff')
    expect(light.segments).toEqual(dark.segments)
  })
})

describe('a loop as the 3D view draws it with the way back chosen as its arch', () => {
  /** A loop from a box 28 high at the middle to such a box at this place, either on the layer above where told, as it lies and as the 3D view draws it. */
  function standing(x: number, z: number, endAbove = false, homeAbove = false) {
    const on = (above: boolean) => (above ? { layer: 'upper' } : {})
    const doc = drawingOf([{ id: 'h', x: 0, z: 0, height: 28, ...on(homeAbove) }, { id: 'e', x, z, height: 28, ...on(endAbove) }], [['h', 'e']])
    const laid = layoutHomeLoops(doc).get('h>e') as LaidHomeLoop
    const heights = archHeights(doc, laid)
    const level = layerElevation(doc, doc.nodes.h.layerId)
    return { doc, laid, heights, level, drawn: archedHomeLoop(laid, doc.nodes.h, doc.nodes.e, '#41e0ff', '#101820', level, heights) }
  }

  it('in the 3D view a loop with an arch is drawn as its arch alone: no piece of it lies on the floor', () => {
    for (const above of [false, true]) {
      const { doc, laid, heights, drawn } = standing(400, 0, above)
      // The arch, piece after piece, cut where the flat way back is cut, from the top of the end to the top of the home.
      const arch = archPoints(laid, doc.nodes.h, doc.nodes.e, heights, Math.PI / piecesOfHalf(laid), 'wayBack')
      expect(arch.length).toBeGreaterThan(2)
      expect(drawn.segments).toEqual(arch.slice(1).flatMap((point, at) => [arch[at], point]))
      expect(drawn.segments[0].y).toBe(above ? 268 : 28)
      expect(drawn.segments.at(-1)!.y).toBeCloseTo(28, 9)
      expect(Math.max(...drawn.segments.map((point) => point.y))).toBeGreaterThan(above ? 268 : 28)
      // Where the flat view draws the way out, a little over the plane of the home's layer, nothing of the loop is drawn.
      expect(drawn.segments.every((point) => point.y > HOME_LOOP_LOOK.lift)).toBe(true)
    }
  })

  it('the arrowhead of the arch stands at its last point, on the home, along its last piece, and the other lies on the floor with its tip where the dashed curve ends at the end, pointing along the curve into the end', () => {
    const { doc, laid, drawn } = standing(400, 0)
    expect(drawn.heads).toHaveLength(2)
    const size = arrowSize(HOME_LOOP_LOOK.width)
    // The dashed curve runs from the home to the end, which stands to the east: its last piece ends on the outline of the end.
    const [towardEnd, atEnd] = drawn.shadow!.pieces.slice(-2)
    const along = Math.hypot(atEnd.x - towardEnd.x, atEnd.z - towardEnd.z)
    const out = drawn.heads[0]
    expect(out.at).toEqual(atEnd)
    expect(out.at.y).toBe(HOME_LOOP_LOOK.lift)
    // It points the way the ring runs at its tip: nearly along the last piece, and into the end.
    const [ahead, behind] = [ringPoint(laid, drawn.arch!.floor.at(-1)!.to + 1e-6), ringPoint(laid, drawn.arch!.floor.at(-1)!.to - 1e-6)]
    const runs = Math.hypot(ahead.x - behind.x, ahead.z - behind.z)
    expect(out.direction.x).toBeCloseTo((ahead.x - behind.x) / runs, 5)
    expect(out.direction.y).toBe(0)
    expect(out.direction.z).toBeCloseTo((ahead.z - behind.z) / runs, 5)
    expect((out.direction.x * (atEnd.x - towardEnd.x) + out.direction.z * (atEnd.z - towardEnd.z)) / along).toBeGreaterThan(0.99)
    expect(out.direction.x * (doc.nodes.e.position.x - atEnd.x) + out.direction.z * (doc.nodes.e.position.z - atEnd.z)).toBeGreaterThan(0)
    expect(out).toMatchObject({ kind: 'arrow', length: size.length, width: size.width, thickness: headThickness(size.width, 0) })
    const [before, last] = drawn.segments.slice(-2)
    const landing = drawn.heads[1]
    expect(landing.at).toEqual(last)
    const run = Math.hypot(last.x - before.x, last.y - before.y, last.z - before.z)
    expect(landing.direction.x).toBeCloseTo((last.x - before.x) / run, 9)
    expect(landing.direction.y).toBeCloseTo((last.y - before.y) / run, 9)
    expect(landing.direction.z).toBeCloseTo((last.z - before.z) / run, 9)
    // It comes down onto the home.
    expect(landing.direction.y).toBeLessThan(0)
    expect(landing).toMatchObject({ kind: 'arrow', length: size.length, width: size.width, thickness: headThickness(size.width, Math.abs(landing.direction.y)) })
  })

  it('every number of the arrowhead on the dashed line is finite, and none stands where the last stretch of the curve is shorter than the arrowhead', () => {
    // Two shapes side by side, from nearly touching to far apart: between near ones the curve from outline to outline is shorter than an arrowhead.
    const { length } = arrowSize(HOME_LOOP_LOOK.width)
    let [short, long] = [0, 0]
    for (let x = 122; x <= 400; x += 2) {
      const { laid, drawn } = standing(x, 0)
      for (const { at, direction } of drawn.heads) expect([at.x, at.y, at.z, direction.x, direction.y, direction.z].every(Number.isFinite)).toBe(true)
      const last = drawn.arch?.floor.at(-1)
      if (!last || laid.rx < HOME_LOOP_LOOK.leastHeadRx) continue
      const lying = drawn.heads.filter(({ at }) => at.y === HOME_LOOP_LOOK.lift)
      const stretch = spanSegments(laid, [last], HOME_LOOP_LOOK.lift)
      const runs = stretch.reduce((sum, point, at) => (at % 2 ? sum + Math.hypot(point.x - stretch[at - 1].x, point.z - stretch[at - 1].z) : sum), 0)
      if (runs < length) {
        short++
        expect(lying).toEqual([])
      } else if (runs > 1.1 * length) {
        long++
        expect(lying.map(({ at }) => at)).toEqual([stretch.at(-1)])
      }
    }
    expect(short).toBeGreaterThan(0)
    expect(long).toBeGreaterThan(0)
  })

  it('a loop too short for arrowheads stands as an arch with none', () => {
    const { laid, drawn } = standing(20, 104)
    expect(laid.rx).toBeLessThan(HOME_LOOP_LOOK.leastHeadRx)
    expect(drawn.heads).toEqual([])
    expect(Math.max(...drawn.segments.map((point) => point.y))).toBeGreaterThan(28)
  })

  it('the shadow of an arch is the arch laid on its side: it lies on the floor where the flat view draws the way out, from the home to the end, with its gaps at the names', () => {
    // A home of the house with its name under it and an end beside or below it: the way out of one of them runs through the name.
    const cut = [0, 60, -60, 150, -150, 400, -400]
      .flatMap((x) => [400, 150, 0].map((z) => ({ x, z })))
      .filter(({ x, z }) => x !== 0 || z !== 0)
      .map(({ x, z }) => {
        const doc = drawingOf([{ id: 'h', x: 0, z: 0 }, { id: 'e', x, z }], [['h', 'e']])
        doc.nodes.h = createNode({ id: 'h', layerId: doc.layers[0].id, concept: 'ephemeral-agent', x: 0, z: 0, label: 'Coding agent' })
        const laid = layoutHomeLoops(doc).get('h>e') as LaidHomeLoop
        return { doc, laid, drawn: archedHomeLoop(laid, doc.nodes.h, doc.nodes.e, '#41e0ff', '#101820', 0, archHeights(doc, laid)) }
      })
      .find(({ drawn }) => drawn.arch !== undefined && drawn.arch.floor.length > 1)!
    expect(cut).toBeDefined()
    const { doc, laid, drawn } = cut
    // Point for point what the flat view draws of the way out, at the same height: the half of the ring that the arch is not.
    const flat = drawnHomeLoop(laid, doc.nodes.h, doc.nodes.e, '#41e0ff', '#101820', 0)
    const wayOut = shownSpans(laid, doc.nodes.h, doc.nodes.e).wayOut
    const line = spanSegments(laid, wayOut, HOME_LOOP_LOOK.lift)
    expect(drawn.arch!.floor).toEqual(wayOut)
    expect(drawn.shadow!.pieces).toEqual(line)
    expect(flat.segments.slice(0, line.length)).toEqual(line)
    expect(line.every((point) => point.y === HOME_LOOP_LOOK.lift)).toBe(true)
    // It bows out to one side of the straight line between the two feet of the arch, further than a few units, and never lies on it.
    const arch = archPoints(laid, doc.nodes.h, doc.nodes.e, archHeights(doc, laid), Math.PI / piecesOfHalf(laid), 'wayBack')
    const [leaves, lands] = [arch[0], arch.at(-1)!]
    const apart = Math.hypot(lands.x - leaves.x, lands.z - leaves.z)
    const aside = line.map((point) => ((point.x - leaves.x) * (lands.z - leaves.z) - (point.z - leaves.z) * (lands.x - leaves.x)) / apart)
    expect(Math.max(...aside.map(Math.abs))).toBeGreaterThan(5)
    expect(aside.every((by) => by * aside[0] > 0)).toBe(true)
    // The name under the home cuts it, and no place of it lies in the room of the name.
    const room = nameRoom(doc.nodes.h, 0)!
    // A piece may end on the very edge of the room: a place counts as in it from a millionth inside.
    const inRoom = ({ x, z }: { x: number; z: number }) => Math.abs(x) < room.halfWidth - 1e-6 && z > room.top + 1e-6 && z < room.bottom - 1e-6
    for (let at = 0; at < line.length; at += 2) {
      const [from, to] = [line[at], line[at + 1]]
      for (let share = 0; share <= 1; share += 0.05) expect(inRoom({ x: from.x + share * (to.x - from.x), z: from.z + share * (to.z - from.z) })).toBe(false)
    }
    // Nothing of it stands among the pieces of the loop: they are the arch.
    expect(drawn.segments).toHaveLength(2 * (arch.length - 1))
  })

  it('no upright piece stands under the middle of an upright arch, on one layer or between two; under an arch that winds round its pair one stands from its middle straight down to the floor', () => {
    const level = standing(400, 0)
    expect(level.drawn.shadow!.pieces).toEqual(spanSegments(level.laid, level.drawn.arch!.floor, HOME_LOOP_LOOK.lift))
    expect(level.drawn.shadow!.pieces.every((point) => point.y === HOME_LOOP_LOOK.lift)).toBe(true)
    // Between two layers the curve is followed by the piece to the base of the end alone.
    const between = standing(400, 0, true)
    const curve = spanSegments(between.laid, between.drawn.arch!.floor, HOME_LOOP_LOOK.lift)
    expect(between.drawn.shadow!.pieces).toHaveLength(curve.length + 2)
    expect(between.drawn.shadow!.pieces.slice(0, curve.length)).toEqual(curve)
    const { doc, laid, heights, drawn } = standing(0, 0, true)
    const middle = archMiddle(laid, doc.nodes.h, doc.nodes.e, heights, 'wayBack')!
    const under = spanSegments(laid, drawn.arch!.floor, HOME_LOOP_LOOK.lift)
    // After the line under the arch, and before the piece to the base of the end.
    expect(drawn.shadow!.pieces.slice(under.length, under.length + 2)).toEqual([middle, { x: middle.x, y: HOME_LOOP_LOOK.lift, z: middle.z }])
    expect(middle.y).toBeGreaterThan(28)
  })

  it('between two layers one upright piece joins the end of the dashed line to the height of the base of its end, up where the end stands above and down where it stands below, and on one layer there is none', () => {
    for (const [endAbove, homeAbove, from, to] of [[true, false, HOME_LOOP_LOOK.lift, 240], [false, true, 240 + HOME_LOOP_LOOK.lift, 0]] as const) {
      const { laid, drawn } = standing(400, 0, endAbove, homeAbove)
      // The dashed curve ends at the end of the loop: there the arrowhead on the floor has its tip, and there the upright piece starts.
      const atEnd = spanSegments(laid, drawn.arch!.floor, from).at(-1)!
      expect(atEnd.y).toBe(from)
      expect(atEnd.x).toBeGreaterThan(200)
      expect(drawn.heads[0].at).toEqual(atEnd)
      expect(drawn.shadow?.pieces.slice(-2)).toEqual([atEnd, { x: atEnd.x, y: to, z: atEnd.z }])
    }
    // On one layer every piece lies on the floor.
    expect(standing(400, 0).drawn.shadow!.pieces.every((point) => point.y === HOME_LOOP_LOOK.lift)).toBe(true)
  })

  it('a loop whose way back never comes out has no shadow and no upright piece, and the flat loop has neither', () => {
    const under = standing(10, 0)
    expect(archPoints(under.laid, under.doc.nodes.h, under.doc.nodes.e, under.heights, Math.PI / 16, 'wayBack')).toEqual([])
    expect(under.drawn.shadow?.pieces).toEqual([])
    const { doc, laid } = standing(400, 0)
    expect(drawnHomeLoop(laid, doc.nodes.h, doc.nodes.e, '#41e0ff', '#101820', 0).shadow).toBeUndefined()
  })

  it('a loop whose way back never comes out is drawn as before: what shows of its way out, and no arch', () => {
    // Two shapes that lie on each other on one layer, from 10 to 100 apart: where the way back stays under them there is no arch.
    let seen = 0
    for (let x = 10; x <= 100; x += 10) {
      const { doc, laid, drawn } = standing(x, 0)
      if (wayBackOutside(laid, doc.nodes.h, doc.nodes.e)) continue
      seen++
      const spans = shownSpans(laid, doc.nodes.h, doc.nodes.e)
      expect(drawn.segments).toEqual(spanSegments(laid, spans.wayOut, HOME_LOOP_LOOK.lift))
      expect(drawn.heads).toEqual(ringHeads(laid, { wayOut: spans.wayOut, wayBack: [] }, HOME_LOOP_LOOK.lift))
      expect('arch' in drawn).toBe(false)
      expect(drawn.shadow?.pieces).toEqual([])
    }
    expect(seen).toBeGreaterThan(0)
  })

  it('a loop round two shapes that stand over each other keeps its way out, its arch and its dashed line', () => {
    const { doc, laid, heights, drawn } = standing(0, 0, true)
    expect(drawn.arch?.outside.winds).toBe(true)
    const spans = shownSpans(laid, doc.nodes.h, doc.nodes.e)
    const wayOut = spanSegments(laid, spans.wayOut, HOME_LOOP_LOOK.lift)
    const arch = archPoints(laid, doc.nodes.h, doc.nodes.e, heights, Math.PI / piecesOfHalf(laid), 'wayBack')
    expect(wayOut.length).toBeGreaterThan(0)
    expect(drawn.segments).toEqual([...wayOut, ...arch.slice(1).flatMap((point, at) => [arch[at], point])])
    // Its way out keeps its arrowhead about half-way out, and its arch the one where it lands.
    expect(drawn.heads).toHaveLength(2)
    expect(drawn.heads[0]).toEqual(ringHeads(laid, { wayOut: spans.wayOut, wayBack: [] }, HOME_LOOP_LOOK.lift)[0])
    expect(drawn.heads[1].at).toEqual(arch.at(-1))
    // Its dashed line lies under the arch as the ring is cut, and the upright piece to its end starts where the way out ends.
    const under = spanSegments(laid, drawn.arch!.floor, HOME_LOOP_LOOK.lift)
    expect(under.length).toBeGreaterThan(0)
    expect(drawn.shadow!.pieces.slice(0, under.length)).toEqual(under)
    const last = wayOut.at(-1)!
    expect(drawn.shadow!.pieces.slice(-2)).toEqual([last, { x: last.x, y: heights.endBase, z: last.z }])
  })

  it('an arch hands on the one stretch of its way back outside both shapes, its heights and the stretches of its dashed line on the floor; a way back that never comes out hands on none, and neither does the flat loop', () => {
    const { doc, laid, heights, drawn } = standing(400, 0, true)
    // The dashed line of an upright arch is the way out as the flat view draws it.
    const outside = wayBackOutside(laid, doc.nodes.h, doc.nodes.e)
    expect(drawn.arch).toEqual({ outside, heights, floor: shownSpans(laid, doc.nodes.h, doc.nodes.e).wayOut })
    expect(drawn.arch?.floor.length).toBeGreaterThan(0)
    expect(drawn.arch?.outside).not.toBeNull()
    expect('arch' in standing(10, 0).drawn).toBe(false)
    expect('arch' in drawnHomeLoop(laid, doc.nodes.h, doc.nodes.e, '#41e0ff', '#101820', 0)).toBe(false)
  })

  it('the shadow has the colour of its loop mixed 0.3 toward the background: nearer to its arch than to the floor', () => {
    expect(HOME_LOOP_SHADOW.toBackground).toBe(0.3)
    const { doc, laid, heights, drawn } = standing(400, 0)
    expect(drawn.shadow?.color).toBe(mix('#41e0ff', '#101820', 0.3))
    const light = archedHomeLoop(laid, doc.nodes.h, doc.nodes.e, '#41e0ff', '#f3f5f9', 0, heights)
    expect(light.shadow?.color).toBe(mix(tintOn('#41e0ff', '#f3f5f9'), '#f3f5f9', 0.3))
    expect(light.shadow?.color).not.toBe(light.color)
  })

  it('the room over the top layer is no more than what the stage keeps in view over a drawing', () => {
    expect(HOME_LOOP_ARCH.openRoom).toBeLessThanOrEqual(clipVolume(createDocument('Empty')).reach)
  })
})

describe('the seconds that a lap of a loop takes', () => {
  type Ring = Pick<LaidHomeLoop, 'rx' | 'ry'>
  /** A ring of this length, twice as long as it is wide. */
  const ringOf = (length: number): Ring => {
    const ry = length / (2 * Math.PI * Math.sqrt(2.5))
    return { rx: 2 * ry, ry }
  }
  /** How far an arrowhead goes along the line of a loop in a second at speed 1. */
  const alongASecond = (ring: Ring): number => ringLength(ring) / lapSecondsOf(ring)
  const { lapSeconds, lapLength, lapPower, leastLap, mostLap } = HOME_LOOP_TRAVEL

  /** The rings of the loops of each example of the tab "Loop engineering", the shortest first. */
  const examples = SAMPLES.filter(({ category }) => category === 'loop-engineering').map(({ id }) => {
    const doc = loadSample(id)!
    return [...laidHomeLoops(doc, shapesShownIn(doc, null)).values()].sort((one, other) => ringLength(one) - ringLength(other))
  })

  it('the length of a ring is the outline of its ellipse, and the pieces of its line go by half of it', () => {
    expect(ringLength({ rx: 100, ry: 100 })).toBeCloseTo(2 * Math.PI * 100, 9)
    expect(ringLength(ringOf(1234))).toBeCloseTo(1234, 9)
    expect(ringLength({ rx: 240, ry: 90 })).toBeCloseTo(2 * ringLength({ rx: 120, ry: 45 }), 9)
    const laid = east(300).laid
    expect(piecesOfHalf(laid)).toBe(Math.round(ringLength(laid) / 2 / HOME_LOOP_LOOK.pieceLength))
    expect(piecesOfHalf(laid)).toBeLessThan(HOME_LOOP_LOOK.mostPieces)
  })

  it('of two loops of one drawing the shorter is round sooner, and its arrowhead covers more of its line in a second', () => {
    const [short, long] = [east(300).laid, east(900).laid]
    expect(ringLength(long)).toBeGreaterThan(2 * ringLength(short))
    expect(lapSecondsOf(short)).toBeLessThan(lapSecondsOf(long))
    expect(alongASecond(short)).toBeGreaterThan(alongASecond(long))
  })

  it('a loop of the six-second length takes six seconds for a lap at speed 1, and one twice as long more than twice that', () => {
    expect(lapSeconds).toBe(6)
    expect(lapSecondsOf(ringOf(lapLength))).toBeCloseTo(lapSeconds, 9)
    expect(lapPower).toBeGreaterThan(1)
    expect(lapSecondsOf(ringOf(2 * lapLength)) / lapSeconds).toBeCloseTo(2 ** lapPower, 9)
  })

  it('no lap takes less than the least or more than the most, however short or long its loop', () => {
    for (const length of [0, 1, 40, 300, lapLength / 4]) expect(lapSecondsOf(ringOf(length))).toBe(leastLap)
    for (const length of [4 * lapLength, 1e6, Number.MAX_VALUE, Number.POSITIVE_INFINITY]) expect(lapSecondsOf(ringOf(length))).toBe(mostLap)
    expect(lapSecondsOf(ringOf(Number.NaN))).toBe(leastLap)
    // Under the least and over the most the order gives way: a loop that is held at a bound may run slower along its line than a longer one.
    expect(alongASecond(ringOf(150))).toBeLessThan(alongASecond(ringOf(300)))
  })

  it('on each of the five examples of Loop engineering no loop runs slower along its line than a longer loop of the same drawing', () => {
    expect(examples).toHaveLength(5)
    for (const rings of examples) {
      expect(rings.length).toBeGreaterThan(1)
      for (const ring of rings) {
        // Neither bound holds a loop of an example: the rule alone says its seconds.
        expect(lapSecondsOf(ring)).toBeGreaterThan(leastLap)
        expect(lapSecondsOf(ring)).toBeLessThan(mostLap)
      }
      rings.slice(1).forEach((longer, at) => {
        expect(lapSecondsOf(rings[at])).toBeLessThanOrEqual(lapSecondsOf(longer))
        expect(alongASecond(rings[at])).toBeGreaterThanOrEqual(alongASecond(longer))
      })
    }
    // On the first, five rings inside each other, the difference is plain to see: the shortest runs over one and a half times as fast as the longest.
    const [shortest, longest] = [examples[0][0], examples[0].at(-1)!]
    expect(alongASecond(shortest) / alongASecond(longest)).toBeGreaterThan(1.6)
    expect(lapSecondsOf(longest) / lapSecondsOf(shortest)).toBeGreaterThan(5)
  })
})

describe('what is drawn of a loop that passes more shapes than its two', () => {
  // Two boxes of 160 by 80 that stand 560 apart: half the length of their loop is 232 and half its width 134.56.
  const H: Placed = { id: 'h', x: 0, z: 0, width: 160, depth: 80 }
  const E: Placed = { id: 'e', x: 560, z: 0, width: 160, depth: 80 }
  const RY = 0.58 * 232
  const HEAD = arrowSize(HOME_LOOP_LOOK.width)

  /** The two boxes with a loop from the first to the second that passes these shapes on its trip out and those on its trip back: the drawing, the loop as it lies and what of it is shown. */
  function through(out: Placed[], back: Placed[] = []): { doc: ArchDocument; laid: LaidHomeLoop; spans: Spans } {
    const doc = drawingOf([H, E, ...out, ...back], [['h', 'e']])
    passing(doc, 'h>e', 'h', out.map(({ id }) => id))
    passing(doc, 'h>e', 'e', back.map(({ id }) => id))
    const laid = layoutHomeLoops(doc).get('h>e') as LaidHomeLoop
    return { doc, laid, spans: shownSpans(laid, doc.nodes.h, doc.nodes.e) }
  }
  const lengthOfRun = (laid: LaidHomeLoop, a: number): number => Math.hypot(ringRun(laid, a).x, ringRun(laid, a).z)
  /** By how many degrees a direction on the floor is off the way the line is drawn at an angle: the way from a little before it to a little after. */
  const offLine = (laid: LaidHomeLoop, a: number, direction: Vec3): number => {
    const [from, to] = [ringPoint(laid, a - 1e-4), ringPoint(laid, a + 1e-4)]
    const [x, z] = [to.x - from.x, to.z - from.z]
    return (Math.abs(Math.atan2(direction.x * z - direction.z * x, direction.x * x + direction.z * z)) * 180) / Math.PI
  }
  const under = (shape: NodeItem, { x, z }: Vec2): boolean => pointInFootprint(shape, { x, z })

  it('each half keeps one arrowhead: a half that passes a shape has it about the middle of its last stretch, its tip 8 past that middle, and a half that passes none has it where it was, to the number', () => {
    const { laid, spans } = through([{ id: 't', x: 280, z: -RY - 60 }])
    const two = through([])
    const heads = ringHeads(laid, spans, Y)
    expect([heads.length, spans.wayOut.length, spans.wayBack.length]).toEqual([2, 2, 1])
    const last = spans.wayOut[1]
    const middle = (last.from + last.to) / 2
    const tip = ringPoint(laid, middle + HOME_LOOP_LOOK.headAhead / lengthOfRun(laid, middle))
    expect([heads[0].at.x, heads[0].at.z]).toEqual([tip.x, tip.z])
    expect(heads[1]).toEqual(ringHeads(two.laid, two.spans, Y)[1])
  })

  it('where the last stretch of a half is shorter than two arrowheads its arrowhead stands on the stretch before, and none stands where no stretch has the room', () => {
    // The third box ends 8 before the end of the loop: what runs between them is shorter than two arrowheads.
    const near = through([{ id: 't', x: 412, z: -60 }])
    expect(near.spans.wayOut).toHaveLength(2)
    const heads = ringHeads(near.laid, near.spans, Y)
    expect(heads).toHaveLength(2)
    const [before, last] = near.spans.wayOut
    expect(last.to - last.from).toBeLessThan((2 * HEAD.length) / lengthOfRun(near.laid, (last.from + last.to) / 2))
    const middle = (before.from + before.to) / 2
    const tip = ringPoint(near.laid, middle + HOME_LOOP_LOOK.headAhead / lengthOfRun(near.laid, middle))
    expect([heads[0].at.x, heads[0].at.z]).toEqual([tip.x, tip.z])
    // Three boxes that fill the way from the home to the end but for gaps of 10: no stretch has room for an arrowhead.
    const full = through([{ id: 't', x: 150, z: -60 }, { id: 'u', x: 280, z: -60 }, { id: 'v', x: 410, z: -60 }])
    expect(full.spans.wayOut.length).toBeGreaterThan(2)
    const left = ringHeads(full.laid, full.spans, Y)
    expect(left).toHaveLength(1)
    expect(left[0].at.z).toBeGreaterThan(0)
  })

  it('an arrowhead that stands and a small one that travels point along the line as it is drawn there, to a degree, where the line is bent to a shape 80 off its ellipse', () => {
    const { laid, spans } = through([{ id: 't', x: 200, z: -RY - 80 }], [{ id: 'v', x: 330, z: RY - 80 }])
    for (const head of ringHeads(laid, spans, Y)) {
      const a = Array.from({ length: 20001 }, (_, at) => Math.PI + (2 * Math.PI * at) / 20000).reduce((best, one) => (Math.hypot(ringPoint(laid, one).x - head.at.x, ringPoint(laid, one).z - head.at.z) < Math.hypot(ringPoint(laid, best).x - head.at.x, ringPoint(laid, best).z - head.at.z) ? one : best))
      expect(offLine(laid, a, head.direction)).toBeLessThan(1)
    }
    const head: HeadPlacement = { kind: 'arrow', at: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 }, length: 0, width: 0, thickness: 0 }
    let drawn = 0
    for (let at = 0; at < 200; at++) {
      const place = (at + 0.5) / 200
      if (!travellerAt(laid, all(spans), place, Y, head)) continue
      drawn++
      expect(offLine(laid, Math.PI * (1 + 2 * place), head.direction), `at ${place} of the lap`).toBeLessThan(1)
      expect(Math.hypot(head.direction.x, head.direction.z)).toBeCloseTo(1, 9)
    }
    // Drawn at most places of the lap: not under the four shapes, and not where its foot would be.
    expect(drawn).toBeGreaterThan(90)
  })

  it('while it plays a small arrowhead does not rest at a shape that its loop passes: it is at the same angle of the ring as on a loop of two, drawn up to the near outline of the shape and again from its far one, never under it', () => {
    const { doc, laid, spans } = through([{ id: 't', x: 280, z: -RY - 60 }])
    const head: HeadPlacement = { kind: 'arrow', at: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 }, length: 0, width: 0, thickness: 0 }
    const traveller = arrowSize(HOME_LOOP_LOOK.width).length * HOME_LOOP_TRAVEL.size
    const seen: boolean[] = []
    for (let at = 0; at < 1000; at++) {
      const place = at / 2000
      const a = Math.PI * (1 + 2 * place)
      const foot = a - traveller / lengthOfRun(laid, a)
      const whole = spans.wayOut.some((span) => span.from <= foot && a <= span.to)
      expect(travellerAt(laid, all(spans), place, Y, head), `at ${place} of the lap`).toBe(whole)
      seen.push(whole)
      if (!whole) continue
      expect([head.at.x, head.at.z]).toEqual([ringPoint(laid, a).x, ringPoint(laid, a).z])
      expect(under(doc.nodes.t, head.at)).toBe(false)
    }
    // Seen, then not under the shape, then seen again: once on each side of it.
    const changes = seen.filter((one, at) => at > 0 && one !== seen[at - 1]).length
    expect(changes).toBe(4)
  })

  it('a lap goes by the length of the line as it lies: a shape on the ellipse changes no lap to a millionth, the lap grows evenly as the shape is moved off, and the length of a loop of two is the outline of its ellipse to the last digit', () => {
    const two = through([]).laid
    expect(two.bend).toBeUndefined()
    expect(ringLength(two)).toBe(2 * Math.PI * Math.sqrt((two.rx * two.rx + two.ry * two.ry) / 2))
    const on = through([{ id: 't', ...ringPoint(two, 1.4 * Math.PI) }]).laid
    expect(on.bend?.out).toHaveLength(1)
    expect(Math.abs(lapSecondsOf(on) - lapSecondsOf(two))).toBeLessThan(1e-6)
    const laps = Array.from({ length: 11 }, (_, at) => lapSecondsOf(through([{ id: 't', x: 280, z: -RY - 20 * at }]).laid))
    const gains = laps.slice(1).map((lap, at) => lap - laps[at])
    expect(Math.abs(laps[0] - lapSecondsOf(two))).toBeLessThan(1e-6)
    for (const [at, gain] of gains.entries()) {
      expect(gain).toBeGreaterThan(0)
      if (at > 0) expect(gain / gains[at - 1]).toBeLessThan(1.6)
    }
    const bent = through([{ id: 't', x: 280, z: -RY - 200 }]).laid
    expect(ringLength(bent)).toBe(ringLength(two) * (bent.bend?.longer ?? 0))
    // The least and the most hold a line however short or long it lies.
    const { leastLap, mostLap } = HOME_LOOP_TRAVEL
    const as = (longer: number): LaidHomeLoop => ({ ...bent, bend: { ...bent.bend!, longer } })
    expect([lapSecondsOf(as(0.001)), lapSecondsOf(as(1000))]).toEqual([leastLap, mostLap])
  })

  it('in the 3D view the half that lies on the floor is the bent line of the flat view, dashed, cut at the foot of the shape it passes, with its arrowhead at its end, and the half that stands is two hops: it comes down on the top of the shape that it passes and rises again, with one arrowhead where the last hop lands: with either trip as the arch', () => {
    const { doc, laid, spans } = through([{ id: 't', x: 280, z: -RY - 60 }], [{ id: 'v', x: 280, z: RY + 60 }])
    const heights = archHeights(doc, laid)
    for (const trip of ['wayOut', 'wayBack'] as const) {
      const drawn = archedHomeLoop(laid, doc.nodes.h, doc.nodes.e, '#41e0ff', '#0f2440', 0, heights, trip, passedHeights(doc, laid))
      const [lies, passed, hopped] = trip === 'wayOut' ? [spans.wayBack, doc.nodes.v, doc.nodes.t] : [spans.wayOut, doc.nodes.t, doc.nodes.v]
      const floor = drawn.shadow?.pieces ?? []
      expect(lies).toHaveLength(2)
      expect(floor).toEqual(spanSegments(laid, lies, drawn.height))
      // One gap, at the shape: every other piece begins where the piece before it ended.
      const breaks = floor.filter((point, at) => at >= 2 && at % 2 === 0 && (point.x !== floor[at - 1].x || point.z !== floor[at - 1].z))
      expect(breaks).toHaveLength(1)
      for (let piece = 0; piece < floor.length; piece += 2) {
        const [from, to] = [floor[piece], floor[piece + 1]]
        expect(under(passed, { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 })).toBe(false)
      }
      expect(under(passed, ringPoint(laid, (lies[0].to + lies[1].from) / 2))).toBe(true)
      // The trip that stands is two lines with one gap, at the shape that it passes: each rises once and comes down once.
      const arch = drawn.segments
      const gaps = arch.flatMap((point, at) => (at >= 2 && at % 2 === 0 && point !== arch[at - 1] ? [at] : []))
      expect(gaps).toHaveLength(1)
      const hops = [arch.slice(0, gaps[0]), arch.slice(gaps[0])]
      for (const hop of hops) {
        expect(hop.length / 2).toBeGreaterThanOrEqual(HOME_LOOP_LOOK.leastHopPieces)
        const tops = hop.filter((point, at) => at % 2 === 1 && at + 2 < hop.length && point.y > hop[at - 1].y && point.y >= hop[at + 2].y)
        expect(tops).toHaveLength(1)
        expect(tops[0].y).toBeGreaterThan(drawn.height + 60)
        // Nothing of it is drawn over the shape.
        for (let piece = 0; piece < hop.length; piece += 2) expect(under(hopped, { x: (hop[piece].x + hop[piece + 1].x) / 2, z: (hop[piece].z + hop[piece + 1].z) / 2 })).toBe(false)
      }
      // The two feet at the gap stand at the height of the top of that shape, at its outline, one on each side of it.
      const [lands, leaves] = [hops[0][hops[0].length - 1], hops[1][0]]
      expect([lands.y, leaves.y].map((y) => Math.round(y * 1e6) / 1e6)).toEqual([28, 28])
      const beyond = (foot: Vec3, way: number): Vec2 => ({ x: foot.x + way * Math.sign(foot.x - hopped.position.x), z: foot.z })
      expect([lands, leaves].map((foot) => [under(hopped, beyond(foot, -1)), under(hopped, beyond(foot, 1))])).toEqual([[true, false], [true, false]])
      expect(Math.sign(lands.x - hopped.position.x)).toBe(-Math.sign(leaves.x - hopped.position.x))
      // What travels on it and what turns it read the two hops; the heights of the loop are the four of its one arch.
      expect(drawn.arch?.hops).toHaveLength(2)
      expect(drawn.arch?.outside).toEqual({ from: drawn.arch?.hops?.[0].outside.from, to: drawn.arch?.hops?.[1].outside.to, ...(trip === 'wayOut' && { wayOut: true }) })
      expect(drawn.arch?.heights).toBe(heights)
      // Its arrowheads: one flat at the end of the dashed line, one where the arch lands.
      const end = ringPoint(laid, lies[1].to)
      expect(drawn.heads).toHaveLength(2)
      expect([drawn.heads[0].at.x, drawn.heads[0].at.z, drawn.heads[0].direction.y]).toEqual([end.x, end.z, 0])
      expect(drawn.heads[1].at).toBe(arch.at(-1))
      expect(HEAD.length).toBe(drawn.heads[0].length)
    }
  })

  it('a loop that passes a shape on its other trip alone stands as the one arch of before, to the number, and hands on the very keys of a loop of two shapes in their order: with either trip as the arch', () => {
    for (const trip of ['wayOut', 'wayBack'] as const) {
      const { doc, laid, spans } = trip === 'wayOut' ? through([], [{ id: 'v', x: 280, z: RY + 60 }]) : through([{ id: 't', x: 280, z: -RY - 60 }])
      const { h, e } = doc.nodes
      const heights = archHeights(doc, laid)
      const drawn = archedHomeLoop(laid, h, e, '#41e0ff', '#0f2440', 0, heights, trip, passedHeights(doc, laid))
      const arch = archPoints(laid, h, e, heights, Math.PI / piecesOfHalf(laid), trip)
      expect(arch.length).toBeGreaterThan(16)
      expect(drawn.segments).toEqual(arch.slice(1).flatMap((point, at) => [arch[at], point]))
      expect(drawn.heads[1].at).toEqual(arch[arch.length - 1])
      const lies = trip === 'wayOut' ? spans.wayBack : spans.wayOut
      expect(JSON.stringify(drawn.arch)).toBe(JSON.stringify({ outside: archSpan(laid, h, e, trip), heights, floor: lies }))
      // With nothing handed of the shapes that it passes, as a loop of two is drawn: the same loop, number for number and key for key.
      expect(JSON.stringify(drawn)).toBe(JSON.stringify(archedHomeLoop(laid, h, e, '#41e0ff', '#0f2440', 0, heights, trip)))
      const two = through([])
      expect(Object.keys(archedHomeLoop(two.laid, two.doc.nodes.h, two.doc.nodes.e, '#41e0ff', '#0f2440', 0, archHeights(two.doc, two.laid), trip, passedHeights(two.doc, two.laid)).arch ?? {})).toEqual(['outside', 'heights', 'floor'])
    }
  })

  it('beside its hops the trip that lies is what it is beside one arch: its dashed line with its cuts, its arrowhead and, between two layers, its upright piece: with either trip as the arch', () => {
    for (const upper of [false, true]) {
      const doc = drawingOf([H, { ...E, ...(upper && { layer: 'upper' }) }, { id: 't', x: 280, z: -RY - 60 }, { id: 'v', x: 280, z: RY + 60 }], [['h', 'e']])
      passing(passing(doc, 'h>e', 'h', ['t']), 'h>e', 'e', ['v'])
      const laid = layoutHomeLoops(doc).get('h>e') as LaidHomeLoop
      const heights = archHeights(doc, laid)
      for (const trip of ['wayOut', 'wayBack'] as const) {
        const hopping = archedHomeLoop(laid, doc.nodes.h, doc.nodes.e, '#41e0ff', '#0f2440', 0, heights, trip, passedHeights(doc, laid))
        const oneArch = archedHomeLoop(laid, doc.nodes.h, doc.nodes.e, '#41e0ff', '#0f2440', 0, heights, trip)
        expect(hopping.arch?.hops).toHaveLength(2)
        expect(oneArch.arch?.hops).toBeUndefined()
        expect(hopping.shadow).toEqual(oneArch.shadow)
        expect(hopping.heads[0]).toEqual(oneArch.heads[0])
        expect([hopping.shown, hopping.height, hopping.color, hopping.arch?.floor]).toEqual([oneArch.shown, oneArch.height, oneArch.color, oneArch.arch?.floor])
        const pieces = hopping.shadow?.pieces ?? []
        expect(pieces.filter((point, at) => at % 2 === 0 && point.y !== pieces[at + 1].y)).toHaveLength(upper ? 1 : 0)
        // One arrowhead more, where the last hop lands: on the top of the shape at which the trip ends.
        expect(hopping.heads).toHaveLength(2)
        expect(hopping.heads[1].at).toBe(hopping.segments[hopping.segments.length - 1])
        expect(hopping.heads[1].at.y).toBeCloseTo(trip === 'wayOut' ? heights.endTop : heights.homeTop, 6)
        expect(hopping.heads[1].direction.y).toBeLessThan(0)
      }
    }
  })

  it('while it plays a small arrowhead of the trip that stands is on a hop or is not drawn: at forty places its tip is on that hop to a hundredth and within 1 of the pieces that are drawn, it is drawn on every hop, never over the shape, and a thousandth of a lap on it is never at the same point: with either trip as the arch', () => {
    const { doc, laid } = through([{ id: 't', x: 280, z: -RY - 60 }], [{ id: 'v', x: 280, z: RY + 60 }])
    const heights = archHeights(doc, laid)
    const head: HeadPlacement = { kind: 'arrow', at: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 }, length: 0, width: 0, thickness: 0 }
    const [on, runs] = [0, 0].map((): Vec3 => ({ x: 0, y: 0, z: 0 }))
    for (const trip of ['wayOut', 'wayBack'] as const) {
      const drawn = archedHomeLoop(laid, doc.nodes.h, doc.nodes.e, '#41e0ff', '#0f2440', 0, heights, trip, passedHeights(doc, laid))
      const hops = drawn.arch?.hops ?? []
      const hopped = trip === 'wayOut' ? doc.nodes.t : doc.nodes.v
      const first = trip === 'wayOut' ? 0 : 0.5
      const at = (place: number): Vec3 | null => (travellerAt(laid, drawn.shown, place, drawn.height, head, drawn.arch) ? { ...head.at } : null)
      const offPieces = (tip: Vec3): number => {
        let least = Infinity
        for (let piece = 0; piece < drawn.segments.length; piece += 2) {
          const [from, to] = [drawn.segments[piece], drawn.segments[piece + 1]]
          const run = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }
          const share = Math.max(0, Math.min(1, ((tip.x - from.x) * run.x + (tip.y - from.y) * run.y + (tip.z - from.z) * run.z) / (run.x * run.x + run.y * run.y + run.z * run.z)))
          least = Math.min(least, Math.hypot(tip.x - from.x - run.x * share, tip.y - from.y - run.y * share, tip.z - from.z - run.z * share))
        }
        return least
      }
      const seen = new Set<number>()
      for (let which = 0; which < 40; which++) {
        const place = first + (which + 0.5) / 80
        const tip = at(place)
        if (!tip) continue
        const a = Math.PI * (1 + 2 * place)
        const hop = hops.findIndex(({ outside }) => outside.from <= a && a <= outside.to)
        expect(hop, `at ${place} of the lap`).toBeGreaterThanOrEqual(0)
        seen.add(hop)
        archAt(laid, hops[hop].outside, hops[hop].heights, a, on, runs)
        expect(Math.hypot(tip.x - on.x, tip.y - on.y, tip.z - on.z)).toBeLessThan(0.01)
        expect(offPieces(tip)).toBeLessThan(1)
        expect(under(hopped, tip)).toBe(false)
        expect(Math.sign(head.direction.y)).toBe(a < (hops[hop].outside.from + hops[hop].outside.to) / 2 ? 1 : -1)
      }
      expect([...seen].sort()).toEqual([0, 1])
      // It rests nowhere: wherever it is drawn at two places a thousandth of a lap apart, it has moved.
      let moved = 0
      for (let which = 0; which < 500; which++) {
        const [was, next] = [at(first + which / 1000), at(first + (which + 1) / 1000)]
        if (!was || !next) continue
        moved++
        expect(Math.hypot(next.x - was.x, next.y - was.y, next.z - was.z)).toBeGreaterThan(0.2)
      }
      expect(moved).toBeGreaterThan(200)
      // While its angle lies under the shape it is not drawn.
      const middle = (hops[0].outside.to + hops[1].outside.from) / 2
      expect(at((middle / Math.PI - 1) / 2)).toBeNull()
    }
  })

  it('an arch that winds round its pair stays one arch over its line where its loop passes a shape too: it has no hops and every number of it is finite, with either trip as the arch', () => {
    for (const trip of ['wayOut', 'wayBack'] as const) {
      const doc = passing(drawingOf([{ id: 'h', x: 0, z: 0 }, { id: 'e', x: 30, z: 20, layer: 'upper' }, { id: 't', x: 150, z: trip === 'wayOut' ? -90 : 90 }], [['h', 'e']]), 'h>e', trip === 'wayOut' ? 'h' : 'e', ['t'])
      const laid = layoutHomeLoops(doc).get('h>e') as LaidHomeLoop
      const drawn = archedHomeLoop(laid, doc.nodes.h, doc.nodes.e, '#41e0ff', '#0f2440', 0, archHeights(doc, laid), trip, passedHeights(doc, laid))
      expect(drawn.arch?.outside.winds).toBe(true)
      expect(drawn.arch?.hops).toBeUndefined()
      expect(drawn.segments.length).toBeGreaterThan(20)
      expect([...drawn.segments, ...(drawn.shadow?.pieces ?? []), ...drawn.heads.map(({ at }) => at)].flatMap(({ x, y, z }) => [x, y, z]).every(Number.isFinite)).toBe(true)
    }
  })

  it('while it plays over a shape of another layer a small arrowhead of the trip that stands is on a hop or is not drawn: at forty places its tip is on that hop to a hundredth, it is drawn on both hops, and a lap takes the seconds of the same loop on one layer', () => {
    const onOne = through([{ id: 't', x: 280, z: -RY - 60 }], [{ id: 'v', x: 280, z: RY + 60 }])
    const { doc, laid } = through([{ id: 't', x: 280, z: -RY - 60, layer: 'upper' }], [{ id: 'v', x: 280, z: RY + 60, layer: 'upper' }])
    expect(lapSecondsOf(laid)).toBe(lapSecondsOf(onOne.laid))
    const heights = archHeights(doc, laid)
    const head: HeadPlacement = { kind: 'arrow', at: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 }, length: 0, width: 0, thickness: 0 }
    const [on, runs] = [0, 0].map((): Vec3 => ({ x: 0, y: 0, z: 0 }))
    for (const trip of ['wayOut', 'wayBack'] as const) {
      const drawn = archedHomeLoop(laid, doc.nodes.h, doc.nodes.e, '#41e0ff', '#0f2440', 0, heights, trip, passedHeights(doc, laid))
      const hops = drawn.arch?.hops ?? []
      expect(hops).toHaveLength(2)
      const first = trip === 'wayOut' ? 0 : 0.5
      const seen = new Set<number>()
      let highest = 0
      for (let which = 0; which < 40; which++) {
        const place = first + (which + 0.5) / 80
        if (!travellerAt(laid, drawn.shown, place, drawn.height, head, drawn.arch)) continue
        const a = Math.PI * (1 + 2 * place)
        const hop = hops.findIndex(({ outside }) => outside.from <= a && a <= outside.to)
        expect(hop, `at ${place} of the lap`).toBeGreaterThanOrEqual(0)
        seen.add(hop)
        archAt(laid, hops[hop].outside, hops[hop].heights, a, on, runs)
        expect(Math.hypot(head.at.x - on.x, head.at.y - on.y, head.at.z - on.z)).toBeLessThan(0.01)
        highest = Math.max(highest, head.at.y)
      }
      expect([...seen].sort()).toEqual([0, 1])
      // It climbs to the shape: its highest tip is over the top of the shape on the upper layer.
      expect(highest).toBeGreaterThan(240 + 28)
    }
  })

  it('at a shape of another layer that the dashed line passes, an upright piece stands at each of the two places where the line is cut at it, from the floor to the height of its base: up where the shape stands above and down where it stands below, with either trip as the arch; none at a shape of the layer of the home, and none in the flat view', () => {
    /** The two boxes on one layer and the two shapes that the loop passes on the other, or all four on one. */
    const lay = (homeAbove: boolean, passedAbove: boolean) => {
      const on = (shape: Placed, above: boolean): Placed => (above ? { ...shape, layer: 'upper' } : shape)
      const doc = drawingOf([on(H, homeAbove), on(E, homeAbove), on({ id: 't', x: 280, z: -RY - 60 }, passedAbove), on({ id: 'v', x: 280, z: RY + 60 }, passedAbove), { id: 'roof', x: 5000, z: 5000, layer: 'upper' }], [['h', 'e']])
      passing(doc, 'h>e', 'h', ['t'])
      passing(doc, 'h>e', 'e', ['v'])
      const laid = layoutHomeLoops(doc).get('h>e') as LaidHomeLoop
      const level = layerElevation(doc, doc.nodes.h.layerId)
      const drawnWith = (trip: 'wayOut' | 'wayBack') => archedHomeLoop(laid, doc.nodes.h, doc.nodes.e, '#41e0ff', '#0f2440', level, archHeights(doc, laid), trip, passedHeights(doc, laid))
      return { doc, laid, level, drawnWith, spans: shownSpans(laid, doc.nodes.h, doc.nodes.e) }
    }
    for (const trip of ['wayOut', 'wayBack'] as const) {
      for (const [homeAbove, passedAbove, floor, base] of [[false, true, 0, 240], [true, false, 240, 0]] as const) {
        const { doc, laid, level, drawnWith, spans } = lay(homeAbove, passedAbove)
        const drawn = drawnWith(trip)
        expect([level, drawn.height]).toEqual([floor, floor + HOME_LOOP_LOOK.lift])
        const lies = trip === 'wayOut' ? spans.wayBack : spans.wayOut
        // The dashed line is cut once, at the shape: where its first stretch ends and where its second begins.
        expect(lies).toHaveLength(2)
        const dashed = spanSegments(laid, lies, drawn.height)
        const cuts = [lies[0].to, lies[1].from].map((a): Vec3 => ({ ...ringPoint(laid, a), y: drawn.height }))
        const pieces = drawn.shadow?.pieces ?? []
        expect(pieces.slice(0, dashed.length)).toEqual(dashed)
        expect(pieces.slice(dashed.length)).toEqual(cuts.flatMap((cut) => [cut, { ...cut, y: base }]))
        // Each stands at the outline of the shape, and none on the trip that stands.
        const passed = trip === 'wayOut' ? doc.nodes.v : doc.nodes.t
        for (const cut of cuts) expect(Math.hypot(cut.x - passed.position.x, cut.z - passed.position.z)).toBeLessThan(80)
        expect(drawnHomeLoop(laid, doc.nodes.h, doc.nodes.e, '#41e0ff', '#0f2440', level).shadow).toBeUndefined()
      }
      for (const above of [false, true]) {
        const { laid, drawnWith, spans } = lay(above, above)
        const drawn = drawnWith(trip)
        expect(drawn.shadow?.pieces).toEqual(spanSegments(laid, trip === 'wayOut' ? spans.wayBack : spans.wayOut, drawn.height))
      }
    }
  })

  it('a shape of another layer that stands right over the home, the end or another shape that the loop passes: every number of what is drawn is finite and nothing throws, with either trip as the arch', () => {
    for (const trip of ['wayOut', 'wayBack'] as const) {
      for (const under of [H, E, { x: 280, z: -RY - 60 }, { x: 280, z: RY + 60 }]) {
        const { doc, laid } = through([{ id: 't', x: 280, z: -RY - 60 }, { id: 'o', x: under.x, z: under.z, layer: 'upper' }], [{ id: 'v', x: 280, z: RY + 60 }, { id: 'p', x: under.x, z: under.z + 1, layer: 'upper' }])
        const drawn = archedHomeLoop(laid, doc.nodes.h, doc.nodes.e, '#41e0ff', '#0f2440', 0, archHeights(doc, laid), trip, passedHeights(doc, laid))
        const points = [...drawn.segments, ...(drawn.shadow?.pieces ?? []), ...drawn.heads.map(({ at }) => at)]
        expect(points.length).toBeGreaterThan(20)
        expect(points.flatMap(({ x, y, z }) => [x, y, z]).every(Number.isFinite)).toBe(true)
      }
    }
  })
})
