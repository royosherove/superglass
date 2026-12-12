import { describe, expect, it } from 'vitest'
import { layoutHomeLoops, ringPoint } from '../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { createDocument, createNode } from '../../model/defaults'
import { putHomeLoop } from '../../model/homeLoop'
import { arrowSize } from '../edges/look'
import { HOME_LOOP_LOOK, ringHeads, ringSegments } from './drawn'

/** A loop from a box at the middle to a box this far east of it, as it lies. */
function laidEast(distance: number): LaidHomeLoop {
  const doc = createDocument('Loop')
  const layerId = doc.layers[0].id
  doc.nodes.h = createNode({ id: 'h', layerId, kind: 'box', x: 0, z: 0, size: { width: 120, depth: 80 } })
  doc.nodes.e = createNode({ id: 'e', layerId, kind: 'box', x: distance, z: 0, size: { width: 120, depth: 80 } })
  putHomeLoop(doc, { id: 'h1', home: 'h', end: 'e', color: '#41e0ff' })
  return layoutHomeLoops(doc).get('h1') as LaidHomeLoop
}

const Y = 7

describe('the line of a loop', () => {
  it('runs round the whole ellipse in pairs of points, from the home\'s tip and back to it, at the height it is given', () => {
    const laid = laidEast(400)
    const segments = ringSegments(laid, Y)
    expect(segments.length % 2).toBe(0)
    expect(segments.every((point) => point.y === Y)).toBe(true)
    // Each piece begins where the piece before it ended, and the last ends where the first began.
    for (let at = 2; at < segments.length; at += 2) expect(segments[at]).toBe(segments[at - 1])
    for (const tip of [segments[0], segments.at(-1)!]) {
      expect(tip.x).toBeCloseTo(laid.homeTip.x, 6)
      expect(tip.z).toBeCloseTo(laid.homeTip.z, 6)
    }
    // Half-way round it is at the end's tip, and every point is on the ellipse.
    const half = segments[segments.length / 2]
    expect(half.x).toBeCloseTo(laid.endTip.x, 6)
    expect(half.z).toBeCloseTo(laid.endTip.z, 6)
    for (const point of segments) {
      const along = (point.x - laid.centre.x) / laid.rx
      const across = (point.z - laid.centre.z) / laid.ry
      expect(along * along + across * across).toBeCloseTo(1, 6)
    }
  })

  it('has a piece for about every 8 units of its length, and of each half no fewer than 16 and no more than 48', () => {
    const pieces = (distance: number) => ringSegments(laidEast(distance), Y).length / 2
    expect(pieces(100)).toBe(2 * HOME_LOOP_LOOK.leastPieces)
    // 260 apart: half its length 94 and half its width 54.52, so a half of about 241 units: 30 pieces.
    expect(pieces(260)).toBe(2 * 30)
    expect(pieces(4000)).toBe(2 * HOME_LOOP_LOOK.mostPieces)
  })
})

describe('the arrowheads of a loop', () => {
  it('one stands about half-way out and one about half-way back, each on the line and pointing the way the loop runs', () => {
    const laid = laidEast(400)
    const [out, back] = ringHeads(laid, Y)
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

  it('a loop shorter than 32 from its middle to a tip has none', () => {
    expect(laidEast(100).rx).toBeLessThan(HOME_LOOP_LOOK.leastHeadRx)
    expect(ringHeads(laidEast(100), Y)).toEqual([])
    expect(laidEast(140).rx).toBeGreaterThanOrEqual(HOME_LOOP_LOOK.leastHeadRx)
    expect(ringHeads(laidEast(140), Y)).toHaveLength(2)
  })
})
