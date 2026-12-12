import { describe, expect, it } from 'vitest'
import { layoutHomeLoops, ringPoint, shownSpans } from '../../geometry/homeLoopLayout'
import type { HomeLoopSpan, LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { createDocument, createNode } from '../../model/defaults'
import { putHomeLoop } from '../../model/homeLoop'
import { arrowSize } from '../edges/look'
import { tintOn } from '../edges/tint'
import { drawnHomeLoop, HOME_LOOP_LOOK, ringHeads, spanSegments } from './drawn'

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
    expect(dark).toEqual({ segments: spanSegments(laid, all(spans), y), heads: ringHeads(laid, spans, y), color: '#41e0ff' })
    expect(dark.heads).toHaveLength(2)
    // On a light diagram the same loop is drawn deeper, where it was.
    const light = drawnHomeLoop(laid, home, end, '#41e0ff', '#f3f5f9', 30)
    expect(light.color).toBe(tintOn('#41e0ff', '#f3f5f9'))
    expect(light.color).not.toBe('#41e0ff')
    expect(light.segments).toEqual(dark.segments)
  })
})
