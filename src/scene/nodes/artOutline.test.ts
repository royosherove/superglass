import { describe, expect, it } from 'vitest'
import { artworkFromText, packArtIds, packArtwork } from '../../art/registry'
import { artFootprint, buildRelief } from '../../art/relief'
import type { Vec2 } from '../../model/types'
import { artOutlines } from './artOutline'

/** The relief of a picture drawn at the size of its own frame, so that artwork units are footprint units. */
function reliefOf(body: string, width = 120, depth = 100) {
  const art = artworkFromText(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${depth}">${body}</svg>`)
  if (!art) throw new Error('not artwork')
  return buildRelief(art, { width, depth, height: 20 })
}

/** Positive for a ring that runs clockwise on screen, as a footprint does. */
function area(ring: readonly Vec2[]): number {
  let sum = 0
  ring.forEach((a, k) => {
    const b = ring[(k + 1) % ring.length]
    sum += a.x * b.z - b.x * a.z
  })
  return sum / 2
}

function bounds(ring: readonly Vec2[]) {
  const xs = ring.map((p) => p.x)
  const zs = ring.map((p) => p.z)
  return { west: Math.min(...xs), east: Math.max(...xs), north: Math.min(...zs), south: Math.max(...zs) }
}

describe('the outlines of what a picture paints', () => {
  it('goes round each separate part on its own, the largest first, clockwise like a footprint', () => {
    // A body with two small bubbles trailing off its lower left, as a thought bubble has.
    const outlines = artOutlines(
      reliefOf(
        '<rect x="30" y="10" width="80" height="50" fill="#88aaff" data-role="body"/>' +
          '<circle cx="20" cy="76" r="7" fill="#88aaff"/><circle cx="8" cy="90" r="4" fill="#88aaff"/>',
      ),
    )
    expect(outlines).toHaveLength(3)
    for (const ring of outlines) expect(area(ring)).toBeGreaterThan(0)
    expect(area(outlines[0])).toBeGreaterThan(area(outlines[1]))
    expect(area(outlines[1])).toBeGreaterThan(area(outlines[2]))
    // In footprint units the frame is centred: the body spans x -30 … 50, z -40 … 10.
    const body = bounds(outlines[0])
    expect(body.west).toBeCloseTo(-30, 0)
    expect(body.east).toBeCloseTo(50, 0)
    expect(body.north).toBeCloseTo(-40, 0)
    expect(body.south).toBeCloseTo(10, 0)
    // Nothing of it reaches out toward the bubbles, which a footprint seen from the middle does.
    for (const p of outlines[0]) expect(p.z).toBeLessThan(11)
    // The bubbles are round, and where they are drawn.
    for (const p of outlines[1]) expect(Math.hypot(p.x + 40, p.z - 26)).toBeCloseTo(7, 0)
    for (const p of outlines[2]) expect(Math.hypot(p.x + 52, p.z - 40)).toBeCloseTo(4, 0)
  })

  it('follows the edge closely: a circle comes out round, to a fraction of a unit', () => {
    const [ring] = artOutlines(reliefOf('<circle cx="60" cy="50" r="40" fill="#88aaff"/>'))
    expect(ring.length).toBeGreaterThan(24)
    for (const p of ring) expect(Math.abs(Math.hypot(p.x, p.z) - 40)).toBeLessThan(0.35)
    expect(area(ring)).toBeCloseTo(Math.PI * 40 * 40, -2)
  })

  it('takes parts that overlap or touch as one', () => {
    const outlines = artOutlines(
      reliefOf('<rect x="10" y="20" width="60" height="40" fill="#88aaff"/><rect x="50" y="40" width="60" height="40" fill="#ffaa88"/>'),
    )
    expect(outlines).toHaveLength(1)
    expect(bounds(outlines[0])).toMatchObject({ west: expect.closeTo(-50, 0), east: expect.closeTo(50, 0), north: expect.closeTo(-30, 0), south: expect.closeTo(30, 0) })
  })

  it('draws nothing round what lies on the body, nor round a hole in it', () => {
    // A face on a tile, and a ring drawn as a line: one loop each, the outer one.
    expect(
      artOutlines(reliefOf('<rect x="10" y="10" width="100" height="80" rx="12" fill="#88aaff"/><rect x="40" y="35" width="40" height="30" fill="#112233"/>')),
    ).toHaveLength(1)
    const ring = artOutlines(reliefOf('<circle cx="60" cy="50" r="30" fill="none" stroke="#112233" stroke-width="8"/>'))
    expect(ring).toHaveLength(1)
    for (const p of ring[0]) expect(Math.hypot(p.x, p.z)).toBeCloseTo(34, 0)
  })

  it('counts lines as wide as they are drawn: one that joins two parts makes them one, one that stands apart is a part', () => {
    const head = '<rect x="30" y="40" width="60" height="50" fill="#88aaff"/>'
    const ball = '<circle cx="60" cy="12" r="6" fill="#ffaa88"/>'
    const stem = '<path d="M60 18L60 40" fill="none" stroke="#112233" stroke-width="3"/>'
    expect(artOutlines(reliefOf(head + ball))).toHaveLength(2)
    expect(artOutlines(reliefOf(head + ball + stem))).toHaveLength(1)
    const [, dash] = artOutlines(reliefOf(head + '<path d="M100 10L112 10" fill="none" stroke="#112233" stroke-width="4" stroke-linecap="butt"/>'))
    const box = bounds(dash)
    // Half the width of the line on either side of it (and round its ends).
    expect(box.south - box.north).toBeCloseTo(4, 0)
    expect(box.east - box.west).toBeGreaterThanOrEqual(12)
    // The line along the edge of a filled part is part of it too.
    const [edged] = artOutlines(reliefOf('<rect x="20" y="20" width="80" height="60" fill="#88aaff" stroke="#112233" stroke-width="4"/>'))
    expect(bounds(edged).west).toBeCloseTo(-42, 0)
    expect(bounds(edged).north).toBeCloseTo(-32, 0)
  })

  it('is empty for a picture that paints nothing, and remembered for one that does', () => {
    expect(artOutlines({ layers: [], marks: [], height: 10 })).toEqual([])
    const relief = reliefOf('<rect x="10" y="10" width="100" height="80" fill="#88aaff"/>')
    expect(artOutlines(relief)).toBe(artOutlines(relief))
  })

  it('goes round the thought bubble of the Planning tile and each of its two small bubbles', () => {
    const art = packArtwork('tiles/planning')
    if (!art) throw new Error('tiles/planning is missing')
    const size = { width: art.width, depth: art.depth, height: 14 }
    const outlines = artOutlines(buildRelief(art, size))
    expect(outlines).toHaveLength(3)
    // The footprint reaches 83 units from the middle, out to the far small bubble; the cloud's own outline
    // ends well short of that, and the bubble out there has a loop of its own.
    const reach = (ring: readonly Vec2[]) => Math.max(...ring.map((p) => Math.hypot(p.x, p.z)))
    expect(reach(artFootprint(art, size.width, size.depth))).toBeGreaterThan(80)
    expect(reach(outlines[0])).toBeLessThan(72)
    // The cloud keeps clear of the first small bubble under its left shoulder (centred at -53, 40) and comes
    // nowhere near the far one (centred at -64, 48).
    expect(outlines[0].every((p) => Math.hypot(p.x + 53, p.z - 40) > 10)).toBe(true)
    expect(outlines[0].every((p) => Math.hypot(p.x + 64, p.z - 48) > 10)).toBe(true)
    expect(reach(outlines[2])).toBeGreaterThan(80)
    expect(bounds(outlines[2]).east - bounds(outlines[2]).west).toBeLessThan(13)
  })

  it('has an outline for every built-in picture, inside the bounds of its footprint', () => {
    const ids = packArtIds()
    expect(ids.length).toBeGreaterThan(400)
    for (const id of ids) {
      const art = packArtwork(id)
      if (!art) continue
      const size = { width: art.width, depth: art.depth, height: art.height ?? 20 }
      const outlines = artOutlines(buildRelief(art, size))
      expect(outlines.length, id).toBeGreaterThan(0)
      const frame = bounds(artFootprint(art, size.width, size.depth))
      for (const ring of outlines) {
        expect(area(ring), id).toBeGreaterThan(0)
        const box = bounds(ring)
        // A footprint is cut at the frame of the artwork; paint that pokes out of it is still outlined.
        expect(box.west, id).toBeGreaterThan(Math.min(frame.west, -size.width / 2) - 6)
        expect(box.east, id).toBeLessThan(Math.max(frame.east, size.width / 2) + 6)
        expect(box.north, id).toBeGreaterThan(Math.min(frame.north, -size.depth / 2) - 6)
        expect(box.south, id).toBeLessThan(Math.max(frame.south, size.depth / 2) + 6)
      }
    }
  })
})
