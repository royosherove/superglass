import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { isSankey } from '../model/sankey'
import { withSankeyOf, type Link } from '../model/testing/sankeys'
import type { ArchDocument, ID, Vec2 } from '../model/types'
import { hundredth, sankeyLaid } from './sankeyLaid'
import { pastANeighbour, reachOf } from './sankeySettle'
import { at, letGo, letGoAt, notAsLaid, said } from './testing/kilnSankey'
import { opened } from './testing/sankeys'
import { seeded } from './testing/sankeysByHand'

/**
 * Made Sankeys in which a bar that stands by hand is let go at seeded places on and beside the line of its
 * column: whatever the place, the drawing lies as its Sankey lays it and the bar did not travel.
 */

const pick = (random: () => number, from: number, to: number): number => from + Math.floor(random() * (to - from + 1))

/** A Sankey of three columns: a few sources feed one or two bars in the middle, which give out to a few more, in amounts that differ widely. */
function made(random: () => number): ArchDocument {
  const [sources, middles, outs] = [pick(random, 2, 5), pick(random, 1, 2), pick(random, 2, 6)]
  const links: Link[] = []
  for (let source = 0; source < sources; source++) links.push([`in${source}`, `mid${source % middles}`, pick(random, 1, 12)])
  for (let out = 0; out < outs; out++) links.push([`mid${out % middles}`, `out${out}`, pick(random, 4, 40)])
  return opened(withSankeyOf(createDocument('Seeded'), links))
}

/** Whether a bar that stands by hand is put in the lane of its column past the middle of a neighbour: it then changes places with it, and is laid in that order. */
function changesPlaces(placed: ArchDocument, bar: ID, put: Vec2): boolean {
  const laid = sankeyLaid(placed, 'sk1')!
  const line = laid.sankey.at.x + laid.hand.get(bar)!.laid.x
  return Math.abs(hundredth(put.x - line)) <= reachOf(placed.settings).lane && pastANeighbour(laid, bar, put.z - laid.sankey.at.z)
}

const within = (one: Vec2, other: Vec2, reach: number): boolean => Math.abs(hundredth(one.x - other.x)) <= reach && Math.abs(hundredth(one.z - other.z)) <= reach

/** One made Sankey with a seeded bar placed by hand and then let go at a seeded place on or beside the line of its column; undefined where the first place could not be kept. */
function letGoSeeded(seed: number): { start: ArchDocument; placed: ArchDocument; bar: ID; put: Vec2; back: ArchDocument } | undefined {
  const random = seeded(seed)
  const start = made(random)
  const bars = Object.keys(start.nodes)
  const bar = bars[pick(random, 0, bars.length - 1)]
  const lies = at(start, bar)
  const placed = letGoAt(start, bar, { x: lies.x + (random() < 0.5 ? -1 : 1) * pick(random, 30, 50), z: lies.z + pick(random, -90, 90) })
  if (!said(placed)?.[bar]) return undefined
  // On the line of its column or a little beside it, and across the flow near where it lay or anywhere along its column.
  const along = [0, 0, 0, pick(random, -10, 10), pick(random, -14, 14)][pick(random, 0, 4)]
  const across = random() < 0.7 ? pick(random, -1400, 1400) / 100 : pick(random, -80, 80)
  const put = { x: lies.x + along, z: hundredth(lies.z + across) }
  return { start, placed, bar, put, back: letGoAt(placed, bar, put) }
}

describe('a placed bar let go at seeded places on and beside the line of its column', () => {
  const SEEDS = 320
  const cases = Array.from({ length: SEEDS }, (_, seed) => letGoSeeded(seed + 1)).flatMap((one) => (one ? [one] : []))

  it('is tried in 200 made Sankeys at the least, and is laid again in some and stays by hand in others', () => {
    expect(cases.length).toBeGreaterThanOrEqual(200)
    const again = cases.filter(({ back, bar }) => !said(back)?.[bar]).length
    expect(again).toBeGreaterThan(20)
    expect(cases.length - again).toBeGreaterThan(20)
  })

  it('leaves every bar where its Sankey lays it, in a record that is a Sankey, and a second pass and an opening give the very drawing', () => {
    for (const { back } of cases) {
      expect(notAsLaid(back)).toEqual([])
      expect(isSankey(back.sankeys!.sk1)).toBe(true)
      expect(letGo(back, back)).toBe(back)
      expect(opened(back)).toBe(back)
    }
  })

  it('stands where it was put, or within the reach of there where its Sankey lays it, or where it stood before the hand took it; but for a bar that changes places in its column', () => {
    for (const { placed, bar, put, back } of cases) {
      if (changesPlaces(placed, bar, put)) continue
      const stands = at(back, bar)
      const byHand = said(back)?.[bar]
      const asSaid = byHand?.x !== undefined || byHand?.z !== undefined ? within(stands, put, 0.01) || within(stands, at(placed, bar), 0) : within(stands, put, reachOf(back.settings).laid)
      expect([bar, put, stands, asSaid]).toEqual([bar, put, stands, true])
    }
  })
})
