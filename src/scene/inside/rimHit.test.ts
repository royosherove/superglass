import { describe, expect, it } from 'vitest'
import { hitRank } from '../handles/crowding'
import { IN_FRONT } from '../handles/HitArea'
import { PRIORITY } from '../handles/metrics'
import { arrowHeads, headsOnNames, headUnder, PLATE_AHEAD, rimAhead } from './rimHit'
import type { SeenHead } from './rimHit'
import type { SeenLine, SeenPlate } from './rimLayout'

describe('the head of an arrow that moves a selected shape, and the name on a plate', () => {
  // "from Source control": the ring's square is the plate's first 20 px; the name stands 46 to 124 px along it.
  const plate: SeenPlate = { key: 'a.target', x: 100, y: 100, width: 131, height: 20, name: { from: 46, to: 124 } }
  const shaft: SeenLine = { key: 'a.target', part: 'shaft', ax: 231, ay: 125, bx: 151, by: 125, words: 'Go to Source control' }
  /** The stage's top left-hand corner on the page. */
  const ORIGIN = { x: 52, y: 96 }
  /** An arrow upright on the page, as its handle says it: from 9 px over its foot to its tip 56 px over it; its head is the last 12 px. */
  const arrowAt = (id: string, x: number, tipY: number) => ({ entry: { id }, ends: [{ x: x + ORIGIN.x, y: tipY + 47 + ORIGIN.y }, { x: x + ORIGIN.x, y: tipY + ORIGIN.y }] })
  const headsOf = (...arrows: Array<ReturnType<typeof arrowAt>>): SeenHead[] => arrowHeads(arrows, ORIGIN)
  const seenWith = (heads: SeenHead[]) => ({ plates: [plate], lines: [shaft], heads })
  const arrowsBest = IN_FRONT + hitRank(PRIORITY.arrow, 0)

  it('the heads are read from the handles as they stand on the page: the last 12 px of the lift arrow and of the gizmo’s two, in pixels of the stage; no other handle has one', () => {
    const heads = headsOf(arrowAt('lift', 200, 114), arrowAt('axis:x', 300, 300), arrowAt('axis:z', 340, 300), arrowAt('resize:se', 400, 300), { entry: { id: 'lift' }, ends: [{ x: 1, y: 1 }] })
    expect(heads.map((head) => head.id)).toEqual(['lift', 'axis:x', 'axis:z'])
    expect([heads[0].ax, Math.round(heads[0].ay), heads[0].bx, heads[0].by]).toEqual([200, 126, 200, 114])
  })

  it('a head on the plate’s first word: the head has the press there, the plate everywhere else on it; the arrow is drawn as ever', () => {
    // The tip stands at 130,114: on "from", between the ring's square and the name.
    const heads = headsOf(arrowAt('lift', 130, 114))
    expect(rimAhead(seenWith(heads), 'a.target', { x: 130, y: 116 })).toBe(PLATE_AHEAD)
    expect(PLATE_AHEAD).toBeGreaterThan(IN_FRONT + hitRank(PRIORITY.arrow, Infinity))
    expect(rimAhead(seenWith(heads), 'a.target', { x: 160, y: 110 })).toBeLessThan(arrowsBest)
    expect(headsOnNames(heads, [plate])).toEqual([])
  })

  it('a head on the name itself: the name has the press, and the arrow is drawn faint', () => {
    const heads = headsOf(arrowAt('lift', 200, 114))
    expect(rimAhead(seenWith(heads), 'a.target', { x: 200, y: 116 })).toBeLessThan(arrowsBest)
    expect(headsOnNames(heads, [plate])).toEqual(['lift'])
  })

  it('a head on the ring’s square: the ring keeps the list, and the arrow is drawn faint', () => {
    const heads = headsOf(arrowAt('axis:z', 110, 114))
    expect(rimAhead(seenWith(heads), 'a.target', { x: 110, y: 116 })).toBeLessThan(arrowsBest)
    expect(headsOnNames(heads, [plate])).toEqual(['axis:z'])
  })

  it('a head on the link’s shaft has the press there; beside the head the shaft keeps it', () => {
    // The shaft runs at y 125 from x 151 to 231: the tip stands on it at x 180.
    const heads = headsOf(arrowAt('axis:x', 180, 125))
    expect(rimAhead(seenWith(heads), 'a.target', { x: 180, y: 126 })).toBe(PLATE_AHEAD)
    expect(rimAhead(seenWith(heads), 'a.target', { x: 215, y: 126 })).toBeLessThan(arrowsBest)
    expect(headUnder(heads, { x: 215, y: 126 })).toBeNull()
  })

  it('the shaft of such an arrow across the plate, its head 30 px over it: the plate, as before', () => {
    const heads = headsOf(arrowAt('lift', 130, 70))
    expect(rimAhead(seenWith(heads), 'a.target', { x: 130, y: 110 })).toBeLessThan(arrowsBest)
    expect(headsOnNames(heads, [plate])).toEqual([])
  })
})

describe('who has the press where a handle of a selected shape lies on the rim', () => {
  const seen: { plates: SeenPlate[]; lines: SeenLine[]; heads: SeenHead[] } = {
    plates: [{ key: 'a.target', x: 100, y: 100, width: 80, height: 20 }],
    lines: [
      { key: 'a.target', part: 'shaft', ax: 180, ay: 125, bx: 240, by: 125, words: 'Go to A' },
      { key: 'a.target', part: 'tie', ax: 240, ay: 125, bx: 400, by: 300, words: 'Go to A' },
    ],
    heads: [],
  }
  const onPlate = { x: 140, y: 110 }
  const onShaft = { x: 210, y: 128 }
  const onTie = { x: 320, y: 212.5 }
  /** How near a handle of a rank reports (HitArea.tsx): the pointer on its middle, and at the end of its reach. */
  const handle = (rank: number) => ({ nearest: IN_FRONT + hitRank(rank, 0), farthest: IN_FRONT + hitRank(rank, Infinity) })

  it('a plate under the arrow that lifts a selected shape: the plate is nearer, wherever on the arrow the pointer is', () => {
    expect(rimAhead(seen, 'a.target', onPlate)).toBeLessThan(handle(PRIORITY.arrow).nearest)
  })

  it('the shaft of a rim arrow under that arrow: the shaft is nearer', () => {
    expect(rimAhead(seen, 'a.target', onShaft)).toBeLessThan(handle(PRIORITY.arrow).nearest)
  })

  it('the part of the handle the plate leaves free: beside the plate and the shaft the rim answers nothing, so the arrow is alone there and lifts', () => {
    expect(rimAhead(seen, 'a.target', { x: 140, y: 140 })).toBeNull()
  })

  it('the line on to a shape ends where that shape’s arrows stand: along it every handle keeps the press', () => {
    expect(rimAhead(seen, 'a.target', onTie)).toBe(PLATE_AHEAD)
    expect(PLATE_AHEAD).toBeGreaterThan(handle(PRIORITY.ghost).farthest)
  })

  it('every other handle keeps the press over a plate, as before (all the flat view has): an end or a bend, a corner, a side, the square that moves on the layer', () => {
    const plate = rimAhead(seen, 'a.target', onPlate)!
    for (const rank of [PRIORITY.point, PRIORITY.corner, PRIORITY.side, PRIORITY.plane]) expect(plate).toBeGreaterThan(handle(rank).farthest)
  })

  it('a plate with no handle near is in front of anything real; the press object of another arrow answers nothing for it', () => {
    expect(rimAhead(seen, 'a.target', onPlate)).toBeLessThan(0)
    expect(rimAhead(seen, 'b.source', onPlate)).toBeNull()
    expect(rimAhead(seen, 'b.source', onShaft)).toBeNull()
  })
})

describe('a kept stretch of a line at its own shape is nobody’s press', () => {
  const kept: SeenLine = { key: 'a.target', part: 'tie', ax: 0, ay: 0, bx: 6, by: 0, along: 0, kept: true, words: 'Go to Source control' }
  const beyond: SeenLine = { key: 'a.target', part: 'tie', ax: 6, ay: 0, bx: 60, by: 0, along: 6, words: 'Go to Source control' }
  const neighbour: SeenLine = { key: 'b.target', part: 'tie', ax: 0, ay: 3, bx: 60, by: 3, along: 6, words: 'Go to Unit tests' }
  const seen = { plates: [], lines: [kept, beyond, neighbour], heads: [] }

  it('no arrow’s press object reports on it: what lies under it, the shape or the stage, has the press', () => {
    expect(rimAhead(seen, 'a.target', { x: 2, y: 0 })).toBeNull()
    expect(rimAhead(seen, 'b.target', { x: 2, y: 0 })).toBeNull()
  })

  it('past it the line reports as every line on to a shape does, and the neighbour on its own', () => {
    expect(rimAhead(seen, 'a.target', { x: 8, y: 0 })).toBe(PLATE_AHEAD)
    expect(rimAhead(seen, 'b.target', { x: 2, y: 3 })).toBe(PLATE_AHEAD)
  })
})
