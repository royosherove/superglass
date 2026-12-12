import { describe, expect, it } from 'vitest'
import { PULSES } from './choice'
import type { Pulses } from './choice'
import { BADGE, badgeAt, bearerOf, countOf, HOP_MS, HOP_PX, hopLift, hopNow, HOPS, hopsOf, lieOn, LIFT_MOST, routeMiddle, sameBox, standingOf, TIP_FARTHEST, TIP_GAP } from './place'
import type { Around, Box, Hopping } from './place'

const MEDIUM = { width: 32, height: 42 }
const STAGE = { width: 932, height: 614 }

/** A shape of 21 px in the middle of the stage with nothing round it: what a test changes one thing of. */
const around = (changes: Partial<Around> = {}): Around => ({ item: { x: 400, y: 300, width: 21, height: 21 }, own: null, ring: 0, marks: [], sign: null, size: MEDIUM, stage: STAGE, was: null, ...changes })

const stands = (changes: Partial<Around> = {}) => {
  const standing = standingOf(around(changes))
  if (!standing) throw new Error('no marker stands')
  return standing
}

/** A name of 37 x 16 px over a shape, 3 px from it, as the names stand. */
const nameOver = (item: Box): Box => ({ x: item.x + item.width / 2 - 18.5, y: item.y - 19, width: 37, height: 16 })

describe('which item bears the marker', () => {
  const selection = { nodeIds: ['a', 'b', 'c'], edgeIds: ['e', 'f'] }

  it('is the shape selected last', () => {
    expect(bearerOf({ pointedOut: null, ringed: null, ...selection })).toEqual({ id: 'c', kind: 'shape', by: 'selected' })
  })

  it('is the connector selected last where no shape is selected', () => {
    expect(bearerOf({ pointedOut: null, ringed: null, nodeIds: [], edgeIds: ['e', 'f'] })).toEqual({ id: 'f', kind: 'connector', by: 'selected' })
  })

  it('is the shape a going has just shown, before the selection it left as it was', () => {
    expect(bearerOf({ pointedOut: null, ringed: 'gone-to', ...selection })).toEqual({ id: 'gone-to', kind: 'shape', by: 'ringed' })
  })

  it('is the shape another part of the app points out, before both', () => {
    expect(bearerOf({ pointedOut: 'neighbour', ringed: 'gone-to', ...selection })).toEqual({ id: 'neighbour', kind: 'shape', by: 'pointed' })
  })

  it('is none where nothing is selected, shown or pointed out', () => {
    expect(bearerOf({ pointedOut: null, ringed: null, nodeIds: [], edgeIds: [] })).toBeNull()
  })

  it('is what is selected only while a going selected it, where the marker appears after going to an item', () => {
    const asked = { pointedOut: null, ringed: null, ...selection, appears: 'going' as const }
    expect(bearerOf(asked)).toBeNull()
    expect(bearerOf({ ...asked, byGoing: false })).toBeNull()
    expect(bearerOf({ ...asked, byGoing: true })).toEqual({ id: 'c', kind: 'shape', by: 'selected' })
    expect(bearerOf({ ...asked, nodeIds: [], byGoing: true })).toEqual({ id: 'f', kind: 'connector', by: 'selected' })
  })

  it('is what is selected, whether a going selected it or not, where the marker appears whenever something is selected', () => {
    for (const byGoing of [true, false]) expect(bearerOf({ pointedOut: null, ringed: null, ...selection, appears: 'selecting', byGoing })).toEqual({ id: 'c', kind: 'shape', by: 'selected' })
  })

  it('is a shape pointed out, or shown by a going that selected nothing, as ever: whatever selected what is selected', () => {
    for (const byGoing of [true, false]) {
      expect(bearerOf({ pointedOut: null, ringed: 'gone-to', ...selection, appears: 'going', byGoing })).toEqual({ id: 'gone-to', kind: 'shape', by: 'ringed' })
      expect(bearerOf({ pointedOut: 'neighbour', ringed: 'gone-to', ...selection, appears: 'going', byGoing })).toEqual({ id: 'neighbour', kind: 'shape', by: 'pointed' })
    }
  })

  it('counts the shapes and the connectors that are selected', () => {
    expect(countOf({ id: 'c', kind: 'shape', by: 'selected' }, selection.nodeIds, selection.edgeIds)).toBe(5)
  })

  it('counts one on a shape shown or pointed out, whatever is selected beside it', () => {
    for (const by of ['ringed', 'pointed'] as const) expect(countOf({ id: 'x', kind: 'shape', by }, selection.nodeIds, selection.edgeIds)).toBe(1)
  })
})

describe('where the marker stands over a shape', () => {
  it('points down at the middle of the shape\'s upper edge, 8 px over it, at shapes of any size', () => {
    for (const width of [6, 8, 21, 100, 430]) for (const height of [5, 14, 21, 100]) {
      const item = { x: 300, y: 250, width, height }
      const { tip, side } = stands({ item })
      expect(side).toBe('down')
      expect(tip).toEqual({ x: 300 + width / 2, y: 250 - TIP_GAP })
    }
  })

  it('is as large as it was chosen, its tip the middle of its lower edge', () => {
    for (const size of [{ width: 28, height: 36 }, MEDIUM, { width: 40, height: 52 }]) {
      const { box, tip } = stands({ size })
      expect(box).toEqual({ x: tip.x - size.width / 2, y: tip.y - size.height, ...size })
    }
  })

  it('stands 8 px over the shape\'s own name where the name stands over the shape, and never lies on it', () => {
    for (const offset of [-12, -4, 0, 4, 12]) for (const gap of [0, 3, 9, 30]) for (const height of [16, 34]) {
      const { item } = around()
      const own = { x: nameOver(item).x + offset, y: item.y - gap - height, width: 37, height }
      const { box, tip } = stands({ own })
      expect(tip.y).toBe(own.y - TIP_GAP)
      expect(lieOn(box, own)).toBe(false)
    }
  })

  it('stands where it stands with no name, for a name under the shape, on its face or beside the marker\'s way', () => {
    const { item } = around()
    const bare = stands()
    const under = { x: item.x - 8, y: item.y + item.height + 3, width: 37, height: 16 }
    const onFace = { x: item.x + 2, y: item.y + 4, width: 17, height: 12 }
    const beside = { x: item.x + item.width / 2 + 16, y: item.y - 19, width: 37, height: 16 }
    for (const own of [under, onFace, beside]) expect(stands({ own })).toEqual(bare)
  })

  it('stands clear of the ring of a shape at work by 2 px, from the thinnest ring to the widest', () => {
    const { item } = around()
    for (const ring of [7.75, 10.25, 21]) expect(stands({ ring }).tip.y).toBe(item.y - ring - 2)
    expect(stands({ ring: 3 }).tip.y).toBe(item.y - TIP_GAP)
  })

  it('stands over whichever is highest of the shape, its ring and its name', () => {
    const { item } = around()
    const own = nameOver(item)
    expect(stands({ own, ring: 21 }).tip.y).toBe(item.y - 27)
    expect(stands({ own: { ...own, y: item.y - 10, height: 7 }, ring: 21 }).tip.y).toBe(item.y - 23)
  })
})

describe('the marker goes higher to lie on neither a breakpoint\'s mark nor a wait\'s sign', () => {
  const { item } = around()
  const foot = item.y - TIP_GAP
  /** A box in the marker's way whose top is `over` px over the marker's foot. */
  const inTheWay = (over: number, high = 20): Box => ({ x: item.x, y: foot - over, width: 22, height: high })

  it('goes just over a breakpoint\'s mark', () => {
    const mark = inTheWay(27, 27)
    const { box, tip } = stands({ marks: [mark] })
    expect(tip.y).toBe(mark.y)
    expect(lieOn(box, mark)).toBe(false)
  })

  it('goes just over the wait\'s sign of its shape', () => {
    const sign = inTheWay(20)
    const { box, tip } = stands({ sign })
    expect(tip.y).toBe(sign.y)
    expect(lieOn(box, sign)).toBe(false)
  })

  it('goes over both where 48 px are enough', () => {
    const mark = inTheWay(27, 27)
    const sign = inTheWay(45, 18)
    const { box, tip } = stands({ marks: [mark], sign })
    expect(foot - tip.y).toBe(45)
    expect(lieOn(box, mark) || lieOn(box, sign)).toBe(false)
  })

  it('stays where a mark and a sign are not in its way', () => {
    const aside = { x: item.x + 60, y: foot - 30, width: 22, height: 27 }
    expect(stands({ marks: [aside], sign: { ...aside, x: item.x - 80 } }).tip.y).toBe(foot)
  })

  it('never goes higher than 48 px: what that cannot clear is lain on', () => {
    for (let over = 1; over <= 120; over++) {
      const { tip } = stands({ marks: [inTheWay(over, over)] })
      expect(foot - tip.y).toBe(over <= LIFT_MOST ? over : 0)
    }
  })

  it('lies on the sign before it lies on a mark, where 48 px clear only one of them', () => {
    const mark = inTheWay(30, 30)
    const sign = inTheWay(80, 50)
    const { box } = stands({ marks: [mark], sign })
    expect(lieOn(box, mark)).toBe(false)
    expect(lieOn(box, sign)).toBe(true)
  })
})

describe('the marker at the stage\'s edges', () => {
  /** The shape with its upper edge `under` px under the stage's top. */
  const at = (under: number, was: Around['was'] = null) => stands({ item: { x: 400, y: under, width: 21, height: 21 }, was })

  it('stands under its shape and points up where less than 4 px of the stage would be over its top', () => {
    expect(at(TIP_GAP + MEDIUM.height + 4).side).toBe('down')
    const turned = at(TIP_GAP + MEDIUM.height + 3)
    expect(turned.side).toBe('up')
    expect(turned.tip).toEqual({ x: 410.5, y: TIP_GAP + MEDIUM.height + 3 + 21 + TIP_GAP })
    expect(turned.box).toEqual({ x: turned.tip.x - 16, y: turned.tip.y, ...MEDIUM })
  })

  it('goes back over its shape only once 16 px would be to spare above', () => {
    expect(at(TIP_GAP + MEDIUM.height + 15, 'up').side).toBe('up')
    expect(at(TIP_GAP + MEDIUM.height + 16, 'up').side).toBe('down')
  })

  it('changes side once, not back and forth, as the shape is panned down from the top edge by 2 px a step', () => {
    let was: Around['was'] = null
    let changes = 0
    for (let step = 0; step <= 40; step++) {
      const { side } = at(10 + step * 2, was)
      if (was !== null && side !== was) changes += 1
      was = side
    }
    expect(was).toBe('down')
    expect(changes).toBe(1)
  })

  it('stands 8 px under the name where the name stands under the shape, when it points up', () => {
    const item = { x: 400, y: 10, width: 21, height: 21 }
    const own = { x: 392, y: 34, width: 37, height: 16 }
    const { tip, box, side } = stands({ item, own })
    expect(side).toBe('up')
    expect(tip.y).toBe(own.y + own.height + TIP_GAP)
    expect(lieOn(box, own)).toBe(false)
  })

  it('goes lower, when it points up, to lie on neither a mark nor a sign', () => {
    const item = { x: 400, y: 10, width: 21, height: 21 }
    const mark = { x: 400, y: 39, width: 22, height: 27 }
    const { tip, box } = stands({ item, marks: [mark] })
    expect(tip.y).toBe(mark.y + mark.height)
    expect(lieOn(box, mark)).toBe(false)
  })

  it('does not stand where the point it would point at is out of the stage', () => {
    const out: Box[] = [{ x: -40, y: 300, width: 21, height: 21 }, { x: 940, y: 300, width: 21, height: 21 }, { x: 400, y: -30, width: 21, height: 21 }, { x: 400, y: 620, width: 21, height: 21 }]
    for (const item of out) expect(standingOf(around({ item }))).toBeNull()
  })

  it('may be cut by a side edge up to its half: it stands while the middle of its shape is on the stage', () => {
    expect(stands({ item: { x: -8, y: 300, width: 21, height: 21 } }).box.x).toBe(-13.5)
  })

  it('never stands with its tip further from its item than these rules say, whatever stands round it', () => {
    const { item } = around()
    for (const ring of [0, 7.75, 21, 400]) for (const high of [10, 60, 200]) for (const gap of [0, 40, 90]) for (const over of [10, 40]) {
      const own = { x: item.x - 8, y: item.y - gap - high, width: 37, height: high }
      const standing = stands({ own, ring, marks: [{ x: item.x, y: item.y - 150 - over, width: 22, height: 150 }] })
      expect(item.y - standing.tip.y).toBeLessThanOrEqual(TIP_FARTHEST)
      expect(item.y - standing.tip.y).toBeGreaterThanOrEqual(TIP_GAP)
    }
  })
})

describe('the marker of a connector', () => {
  const middle = { x: 500, y: 320, width: 0, height: 0 }

  it('stands 8 px over the middle of the connector\'s line', () => {
    expect(stands({ item: middle }).tip).toEqual({ x: 500, y: 312 })
  })

  it('stands over the connector\'s own label where the label is in its way', () => {
    const own = { x: 470, y: 311, width: 60, height: 18 }
    const { box, tip } = stands({ item: middle, own })
    expect(tip.y).toBe(own.y - TIP_GAP)
    expect(lieOn(box, own)).toBe(false)
  })

  it('stays for a label that stands elsewhere on the line', () => {
    expect(stands({ item: middle, own: { x: 560, y: 300, width: 60, height: 18 } }).tip.y).toBe(312)
  })

  it('finds the middle of a straight line', () => {
    expect(routeMiddle([{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }])).toEqual({ x: 5, y: 0, z: 0 })
  })

  it('finds the middle by the length of the line, not by its count of bends', () => {
    const route = [{ x: 0, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }, { x: 2, y: 0, z: 1 }, { x: 2, y: 0, z: 2 }, { x: 2, y: 10, z: 2 }]
    expect(routeMiddle(route)).toEqual({ x: 2, y: 3, z: 2 })
  })

  it('answers the one point of a line of no length, and nothing for no line', () => {
    const point = { x: 3, y: 4, z: 5 }
    expect(routeMiddle([point])).toEqual(point)
    expect(routeMiddle([point, point, point])).toEqual(point)
    expect(routeMiddle([])).toBeNull()
  })
})

describe('the badge that says how many are selected', () => {
  it('is 18 px, at the right of the head of a marker that points down, a little out of its box', () => {
    expect(badgeAt({ x: 100, y: 200, ...MEDIUM }, 'down')).toEqual({ x: 120, y: 194, width: BADGE, height: BADGE })
  })

  it('is at the head, which is the lower end, of a marker that points up', () => {
    expect(badgeAt({ x: 100, y: 200, ...MEDIUM }, 'up')).toEqual({ x: 120, y: 230, width: BADGE, height: BADGE })
  })
})

describe('the hop of a marker that comes to an item', () => {
  it('rises 8 px and falls three times in 2.4 s', () => {
    let rises = 0
    let highest = 0
    let last = 0
    let rising = false
    for (let elapsed = 0; elapsed < HOPS * HOP_MS; elapsed += 4) {
      const lift = hopLift(elapsed, HOPS, false) ?? Number.NaN
      expect(lift).toBeGreaterThanOrEqual(0)
      expect(lift).toBeLessThanOrEqual(HOP_PX)
      if (lift > last && !rising) rises += 1
      rising = lift > last
      highest = Math.max(highest, lift)
      last = lift
    }
    expect(HOPS * HOP_MS).toBe(2400)
    expect(rises).toBe(3)
    expect(highest).toBe(HOP_PX)
  })

  it('begins and ends on its place', () => {
    expect(hopLift(0, HOPS, false)).toBe(0)
    expect(hopLift(HOPS * HOP_MS - 1, HOPS, false)).toBeLessThan(0.05)
  })

  it('is over after its last hop: the marker stands and asks no further frame', () => {
    for (const elapsed of [HOPS * HOP_MS, HOPS * HOP_MS + 1, 60_000]) expect(hopLift(elapsed, HOPS, false)).toBeNull()
  })

  it('is one hop on a shape another part of the app points out, three on any other', () => {
    expect(hopsOf('pointed')).toBe(1)
    expect(hopsOf('ringed')).toBe(3)
    expect(hopsOf('selected')).toBe(3)
    expect(hopLift(HOP_MS / 2, hopsOf('pointed'), false)).toBe(HOP_PX)
    expect(hopLift(HOP_MS, hopsOf('pointed'), false)).toBeNull()
  })

  it('does not happen where less motion is asked, nor for a marker that is not to hop', () => {
    for (let elapsed = 0; elapsed < 3000; elapsed += 100) {
      expect(hopLift(elapsed, HOPS, true)).toBeNull()
      expect(hopLift(elapsed, 0, false)).toBeNull()
    }
  })
})

describe('the hop by what a person chose under "Pulses"', () => {
  const hop = (pulses: Pulses, elapsed: number, more: Partial<Hopping> = {}) => hopNow({ pulses, by: 'selected', elapsed, lessMotion: false, standsBack: false, ...more })

  it('goes on with "Always": the marker still rises ten seconds and more than a minute after it came', () => {
    expect(hop('showing', 10_000).lift).toBeCloseTo(HOP_PX, 6)
    expect(hop('showing', 60_200).lift).toBeGreaterThan(0)
  })

  it('is on its place, and not over, a whole number of hops after the marker came', () => {
    expect(hop('showing', 60_000).lift).toBe(0)
  })

  it('is the hop of a marker that comes for as long as that one lasts, whichever of the two is chosen', () => {
    for (let elapsed = 0; elapsed < HOPS * HOP_MS; elapsed += 100) {
      expect(hop('showing', elapsed).lift).toBe(hopLift(elapsed, HOPS, false))
      expect(hop('arriving', elapsed).lift).toBe(hopLift(elapsed, HOPS, false))
    }
  })

  it('is over after the first hops with "When it arrives", and never begins with "Never"', () => {
    expect(hop('arriving', HOPS * HOP_MS)).toEqual({ lift: null, landed: true })
    expect(hop('off', HOP_MS / 2)).toEqual({ lift: null, landed: true })
  })

  it('does not happen where less motion is asked, whatever is chosen', () => {
    for (const pulses of PULSES) for (const elapsed of [0, HOP_MS / 2, 10_000]) expect(hop(pulses, elapsed, { lessMotion: true })).toEqual({ lift: null, landed: true })
  })

  it('rests with "Always" while a hand works on the item', () => {
    expect(hop('showing', 10_000, { standsBack: true }).lift).toBeNull()
  })

  it('has landed once the hops of a marker that comes are over: three, or one on a shape pointed out', () => {
    expect(hop('showing', HOPS * HOP_MS - 1).landed).toBe(false)
    expect(hop('showing', HOPS * HOP_MS).landed).toBe(true)
    expect(hop('showing', HOP_MS - 1, { by: 'pointed' }).landed).toBe(false)
    expect(hop('showing', HOP_MS, { by: 'pointed' })).toEqual({ lift: 0, landed: true })
  })
})

describe('two boxes that are one place', () => {
  const box: Box = { x: 10, y: 20, width: 30, height: 40 }

  it('are the same where their four numbers are, and none is the same as none', () => {
    expect(sameBox(box, { ...box })).toBe(true)
    expect(sameBox(null, null)).toBe(true)
  })

  it('differ by any one number, and a box differs from none', () => {
    for (const key of ['x', 'y', 'width', 'height'] as const) expect(sameBox(box, { ...box, [key]: box[key] + 1 })).toBe(false)
    expect(sameBox(box, null)).toBe(false)
    expect(sameBox(null, box)).toBe(false)
  })
})
