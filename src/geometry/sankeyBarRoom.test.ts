import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { budget, withSankeyOf, type Link } from '../model/testing/sankeys'
import type { ArchDocument, ID, SankeyHand, Vec2 } from '../model/types'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import * as bandFile from './sankeyBand'
import { barRoom, BY_HAND, sankeyLaid, type BarByHand, type BarRoom } from './sankeyLaid'
import * as layoutFile from './sankeyLayout'
import { withSankeysSettled } from './sankeySettle'
import { moved, opened } from './testing/sankeys'

/**
 * What keeps a bar of a Sankey from a place by hand: the rules by which the layout follows what a record says
 * (a file may say anything), and the room that a hand is given while it holds one bar (`barRoom`).
 */

vi.mock('./sankeyLayout', async (original) => {
  const file = await original<typeof layoutFile>()
  return { ...file, sankeyLayout: vi.fn(file.sankeyLayout) }
})
const layouts = vi.mocked(layoutFile.sankeyLayout)

vi.mock('./sankeyBand', async (original) => {
  const file = await original<typeof bandFile>()
  return { ...file, bandBetween: vi.fn(file.bandBetween) }
})
const lines = vi.mocked(bandFile.bandBetween)

/** The drawing with these bars of its Sankey by hand, each standing where its entry says. */
function byHand(doc: ArchDocument, hand: Record<ID, SankeyHand>): ArchDocument {
  const nodes = { ...doc.nodes }
  for (const [bar, { x = 0, z = 0 }] of Object.entries(hand)) nodes[bar] = { ...nodes[bar], position: { x: nodes[bar].position.x + x, z: nodes[bar].position.z + z } }
  return { ...doc, nodes, sankeys: { ...doc.sankeys, sk1: { ...doc.sankeys!.sk1, hand } } }
}

const handOf = (doc: ArchDocument, bar: ID): BarByHand => sankeyLaid(doc, 'sk1')!.hand.get(bar)!
const at = (doc: ArchDocument, bar: ID): Vec2 => doc.nodes[bar].position
const plus = (place: Vec2, step: Vec2): Vec2 => ({ x: place.x + step.x, z: place.z + step.z })
/** The step that takes the middle of one bar onto the middle of another. */
const onto = (doc: ArchDocument, bar: ID, other: ID): Vec2 => ({ x: at(doc, other).x - at(doc, bar).x, z: at(doc, other).z - at(doc, bar).z })

/** The budget as it lies once it is opened: a frame of 600 by 400, bars 16 thick. */
let was: ArchDocument
/** The drawing once a hand that put one bar at a place lets go. */
const putAt = (bar: ID, place: Vec2, start = was): ArchDocument => withSankeysSettled(start, moved(start, [bar], { x: place.x - at(start, bar).x, z: place.z - at(start, bar).z }), true)

beforeEach(() => {
  was = opened(budget())
  layouts.mockClear()
  lines.mockClear()
})

describe('a place by hand that a record says', () => {
  /** How far Spending, the last bar of its column, is from standing level with Fun, the bar above it. */
  const levelWithFun = (): number => at(was, 'Fun').z - at(was, 'Spending').z

  it('is not followed where the bar would lie over another bar: the bar is laid, and the entry stays', () => {
    const plain = sankeyLaid(was, 'sk1')!.layout
    const step = { x: 4, z: levelWithFun() + 6 }
    const over = byHand(was, { Spending: step })
    const { x, z } = plain.bars.get('Spending')!
    expect(handOf(over, 'Spending')).toEqual({ laid: { x, z }, followed: false, stop: { why: 'beside', bar: 'Fun' } })
    expect(sankeyLaid(over, 'sk1')!.layout).toEqual(plain)
    expect(over.sankeys!.sk1.hand).toEqual({ Spending: step })
  })

  it('is followed where the two bars only touch, and not where they share a tenth of a unit', () => {
    const thick = was.nodes.Spending.size.width
    expect(handOf(byHand(was, { Spending: { x: thick, z: levelWithFun() } }), 'Spending').followed).toBe(true)
    expect(handOf(byHand(was, { Spending: { x: thick - 0.1, z: levelWithFun() } }), 'Spending').followed).toBe(false)
  })

  it('of two bars by hand that lie over each other the later one gives way, and the first then stands', () => {
    const free = { x: -150, z: -20 }
    const both = byHand(was, { Fun: free, Spending: plus(onto(was, 'Spending', 'Fun'), free) })
    expect(handOf(both, 'Fun').followed).toBe(true)
    expect(handOf(both, 'Spending')).toMatchObject({ followed: false, stop: { why: 'beside', bar: 'Fun' } })
  })

  it('a bar that gives way no longer counts where it stood by hand, and counts where it is laid', () => {
    // Fun is put half onto Savings and gives way. Spending beside the place that Fun left by hand then stands; on the laid place of Fun it does not.
    const fun = { x: 4, z: -17.5 }
    const beside = byHand(was, { Fun: fun, Spending: { x: 17, z: levelWithFun() } })
    expect(handOf(beside, 'Fun').stop).toEqual({ why: 'beside', bar: 'Savings' })
    expect(handOf(beside, 'Spending').followed).toBe(true)
    const onLaid = byHand(was, { Fun: fun, Spending: { x: 4, z: levelWithFun() + 6 } })
    expect(handOf(onLaid, 'Fun').stop).toEqual({ why: 'beside', bar: 'Savings' })
    expect(handOf(onLaid, 'Spending').stop).toEqual({ why: 'beside', bar: 'Fun' })
  })

  it('is followed in the slot that a bar left by hand', () => {
    const slot = byHand(was, { Fun: { x: -150, z: -20 }, Spending: { z: levelWithFun() + 6 } })
    expect(handOf(slot, 'Fun').followed).toBe(true)
    expect(handOf(slot, 'Spending').followed).toBe(true)
  })

  it('is followed as far outside the frame as its longer side, and no farther', () => {
    const { along } = was.sankeys!.sk1
    const laid = sankeyLaid(was, 'sk1')!.layout.bars.get('Spending')!
    const out = 2 * along - laid.x
    expect(handOf(byHand(was, { Spending: { x: out } }), 'Spending').followed).toBe(true)
    expect(handOf(byHand(was, { Spending: { x: out + 0.1 } }), 'Spending')).toMatchObject({ followed: false, stop: { why: 'far' } })
    expect(handOf(byHand(was, { Spending: { z: -along - laid.z - 0.1 } }), 'Spending').stop).toEqual({ why: 'far' })
  })

  it('says the band that keeps a bar clear of the bar that feeds it', () => {
    expect(handOf(byHand(was, { Spending: { x: -260, z: -30 } }), 'Spending').stop).toEqual({ why: 'feeds', from: 'Budget', to: 'Spending' })
    expect(handOf(byHand(was, { Budget: { x: 260 } }), 'Budget').stop).toMatchObject({ why: 'feeds', from: 'Budget' })
  })
})

describe('the room of a bar under a hand', () => {
  /** Spending: the last bar of the last column, 17 long, fed by Budget through a band that is 17 wide. */
  const BAR = 'Spending'
  const BAND = 'e-Budget-Spending'
  let room: BarRoom
  let stands: Vec2
  /** How far across the flow the bar stands where its band runs level. */
  let level: number
  beforeEach(() => {
    const laid = sankeyLaid(was, 'sk1')!
    room = barRoom(laid, BAR)!
    stands = at(was, BAR)
    const band = laid.layout.bands.get(BAND)!
    level = band.from.z - band.to.z
  })

  it('is asked of a bar of the Sankey alone, and says where the bar is laid', () => {
    expect(barRoom(sankeyLaid(was, 'sk1')!, 'nobody')).toBeUndefined()
    expect(room.laid).toEqual(stands)
    const held = putAt(BAR, plus(stands, { x: -100, z: -60 }))
    expect(at(held, BAR)).toEqual(plus(stands, { x: -100, z: -60 }))
    expect(barRoom(sankeyLaid(held, 'sk1')!, BAR)!.laid).toEqual(stands)
  })

  it('gives a free place as it was asked, to the last digit', () => {
    const wanted = plus(stands, { x: -100.123, z: -60.5 })
    const given = room.at(wanted, stands)
    expect(given.place).toBe(wanted)
    expect(given.stop).toBeUndefined()
  })

  it('stops the bar 24 clear of the bar that feeds it, and that place is followed', () => {
    const given = room.at(plus(stands, { x: -400, z: level }), stands)
    expect(given).toEqual({ place: plus(stands, { x: -252, z: level }), stop: { why: 'feeds', from: 'Budget', to: BAR } })
    expect(putAt(BAR, given.place).sankeys!.sk1.hand).toEqual({ [BAR]: { x: -252, z: level } })
  })

  it('stops a bar that feeds another 24 clear of it, as the one that is fed', () => {
    const pair = opened(withSankeyOf(createDocument('Pair'), [['a', 'b', 10]]))
    const laid = sankeyLaid(pair, 'sk1')!
    const { from, to } = laid.layout.bands.get('e-a-b')!
    const most = to.x - from.x - 24
    const [a, b] = [at(pair, 'a'), at(pair, 'b')]
    expect(barRoom(laid, 'a')!.at(plus(a, { x: 5000, z: 0 }), a)).toEqual({ place: plus(a, { x: most, z: 0 }), stop: { why: 'feeds', from: 'a', to: 'b' } })
    expect(barRoom(laid, 'b')!.at(plus(b, { x: -5000, z: 0 }), b)).toEqual({ place: plus(b, { x: -most, z: 0 }), stop: { why: 'feeds', from: 'a', to: 'b' } })
  })

  it('puts a bar that is asked over another bar beside it, 8 apart, and that place is followed', () => {
    expect(BY_HAND.apart).toBe(8)
    const [thick, travel] = [was.nodes[BAR].size.width, at(was, 'Travel')]
    // From the west, a little above the middle of Travel: north and south of it other bars stand, so the nearest free place is west of it.
    const given = room.at(plus(travel, { x: -10, z: -3 }), plus(travel, { x: -100, z: -3 }))
    expect(given).toEqual({ place: plus(travel, { x: -thick - 8, z: -3 }), stop: { why: 'beside', bar: 'Travel' } })
    const after = putAt(BAR, given.place)
    expect(at(after, BAR)).toEqual(given.place)
    expect(handOf(after, BAR).followed).toBe(true)
  })

  it('puts a bar that slips onto its neighbour in the column 8 apart from it', () => {
    const fun = was.nodes.Fun
    const given = room.at(plus(stands, { x: 0, z: -15 }), stands)
    expect(given).toEqual({ place: { x: stands.x, z: fun.position.z + fun.size.depth / 2 + 8 + was.nodes[BAR].size.depth / 2 }, stop: { why: 'beside', bar: 'Fun' } })
  })

  it('leaves the bar where it stands where that is nearer than any free place beside the other bar', () => {
    // East of Rent, 20 from its middle: asked 3 from the middle, the free places beside Rent are 21 away and more.
    const from = plus(at(was, 'Rent'), { x: 20, z: 0 })
    expect(room.at(plus(at(was, 'Rent'), { x: 3, z: 0 }), from)).toEqual({ place: from, stop: { why: 'beside', bar: 'Rent' } })
  })

  it('keeps a bar to its column where it is asked so: beside another bar it stands across the flow from where it is asked, or stays', () => {
    const fun = was.nodes.Fun
    const below = fun.position.z + fun.size.depth / 2 + 8 + was.nodes[BAR].size.depth / 2
    // Onto Fun by 18 of its 51: the free place west of Fun is nearer than the one below it.
    const wanted = plus(stands, { x: 0, z: -30 })
    expect(room.at(wanted, stands).place.x).toBeLessThan(stands.x)
    expect(room.at(wanted, stands, true)).toEqual({ place: { x: stands.x, z: below }, stop: { why: 'beside', bar: 'Fun' } })
  })

  it('stops the bar where a band of it would be drawn thinner than its amount', () => {
    const band = sankeyLaid(was, 'sk1')!.layout.bands.get(BAND)!
    // 24 clear of Budget and far across: a band 17 wide cannot keep its width on so short a run.
    const from = plus(stands, { x: -252, z: level })
    const given = room.at(plus(from, { x: 0, z: 330 }), from)
    expect(given.stop).toEqual({ why: 'thinner', band: BAND })
    expect(given.place.x).toBe(from.x)
    expect(given.place.z).toBeGreaterThan(from.z)
    expect(given.place.z).toBeLessThan(from.z + 330)
    const thinnerAt = (z: number): boolean => bandFile.bandBetween({ ...band.from, y: 0 }, { x: band.to.x - 252, y: 0, z: band.to.z + z }, band.width).simple
    expect(thinnerAt(given.place.z - stands.z)).toBe(false)
    expect(thinnerAt(given.place.z - stands.z + 330 / 2 ** BY_HAND.halvings + 0.02)).toBe(true)
  })

  it('keeps the bar as near to its frame as a bar goes', () => {
    const { along, across } = was.sankeys!.sk1
    const given = room.at(plus(stands, { x: 5000, z: -5000 }), stands)
    expect(given).toEqual({ place: { x: 2 * along, z: -Math.max(along, across) }, stop: { why: 'far' } })
    expect(handOf(putAt(BAR, given.place), BAR).followed).toBe(true)
  })

  it('gives no place that is not followed once the hand lets go: a walk over the whole frame and past it', () => {
    let from = plus(stands, { x: -60, z: 0 })
    const stops = new Set<string>()
    for (let x = -900; x <= 1500; x += 37) {
      for (let z = -700; z <= 1100; z += 41) {
        const given = room.at({ x, z }, from)
        if (given.stop) stops.add(given.stop.why)
        // The lane of the column has a rule of its own: there a drop may change places.
        if (Math.abs(given.place.x - stands.x) <= 10) continue
        const after = putAt(BAR, given.place)
        expect(at(after, BAR), `${x} ${z}`).toEqual({ x: Math.round(given.place.x * 100) / 100, z: Math.round(given.place.z * 100) / 100 })
        expect(handOf(after, BAR).followed, `${x} ${z}`).toBe(true)
        from = given.place
      }
    }
    expect([...stops].sort()).toEqual(['beside', 'far', 'feeds', 'thinner'])
  })
})

/** A Sankey of so many bars: each bar of a first column feeds one bar of a second, and every one says a place by hand. */
function allByHand(bars: number): ArchDocument {
  const links = Array.from({ length: bars / 2 }, (_, nth): Link => [`s${nth}`, `t${nth}`, 1 + (nth % 5)])
  const doc = opened(withSankeyOf(createDocument('Many'), links))
  const hand: Record<ID, SankeyHand> = {}
  for (const bar of Object.keys(doc.nodes)) hand[bar] = bar.startsWith('s') ? { x: -40 } : { x: 40 }
  return byHand(doc, hand)
}

/** A Sankey in which one bar feeds so many others. */
const fan = (bands: number): ArchDocument => opened(withSankeyOf(createDocument('Fan'), Array.from({ length: bands }, (_, nth): Link => ['hub', `t${nth}`, 1 + (nth % 5)])))

describe('what the rules of a bar by hand cost', () => {
  it('2,000 entries that are all followed are laid by one layout', () => {
    const doc = allByHand(2000)
    layouts.mockClear()
    const laid = sankeyLaid(doc, 'sk1')!
    expect(laid.hand.size).toBe(2000)
    expect([...laid.hand.values()].every((bar) => bar.followed)).toBe(true)
    expect(layouts).toHaveBeenCalledTimes(1)
  })

  it('2,000 entries of which one is not followed are laid by one layout: nothing is laid again for the bar that loses its place', () => {
    const doc = allByHand(2000)
    const { hand } = doc.sankeys!.sk1
    const over = byHand({ ...doc, sankeys: { sk1: { ...doc.sankeys!.sk1, hand: undefined } } }, { ...hand, t7: { x: -1000 } })
    layouts.mockClear()
    const laid = sankeyLaid(over, 'sk1')!
    expect([...laid.hand].filter(([, bar]) => !bar.followed).map(([bar]) => bar)).toEqual(['t7'])
    expect(layouts).toHaveBeenCalledTimes(1)
  })

  // Measured on a machine with other work on every core: 17 ms with the entries, 5 ms without them.
  itByTheClock('2,000 entries cost less than ten times the layout of the same Sankey without them', () => {
    const plain = (run: number): ArchDocument => ({ ...allByHand(2000), name: `plain ${run}`, sankeys: { sk1: { ...allByHand(2000).sankeys!.sk1, hand: undefined } } })
    const [without, withHand] = [Array.from({ length: 5 }, (_, run) => plain(run)), Array.from({ length: 5 }, () => allByHand(2000))]
    const bare = quickestOf(5, (run) => sankeyLaid(without[run], 'sk1'), steadyMs)
    const said = quickestOf(5, (run) => sankeyLaid(withHand[run], 'sk1'), steadyMs)
    expect(said).toBeLessThan(bare * 10)
  })

  it('a place of a bar with 2,000 bands asks one line for each band, and a stop no more than eleven', () => {
    const doc = fan(2000)
    const room = barRoom(sankeyLaid(doc, 'sk1')!, 'hub')!
    const hub = at(doc, 'hub')
    expect(lines).toHaveBeenCalledTimes(2000)
    lines.mockClear()
    expect(room.at(plus(hub, { x: -30, z: 5 }), hub).stop).toBeUndefined()
    expect(lines).toHaveBeenCalledTimes(2000)
    lines.mockClear()
    expect(room.at(plus(hub, { x: 500, z: 3000 }), hub).stop).toBeDefined()
    expect(lines.mock.calls.length).toBeLessThanOrEqual(2000 * (BY_HAND.halvings + 3))
  })

  // Measured on a machine with other work on every core: 36 ms, the line of each of the 2,000 bands once.
  itByTheClock('a place of a bar with 2,000 bands is given within 150 ms', () => {
    const doc = fan(2000)
    const room = barRoom(sankeyLaid(doc, 'sk1')!, 'hub')!
    const hub = at(doc, 'hub')
    expect(quickestOf(5, (run) => room.at(plus(hub, { x: -30 - run, z: 5 }), hub))).toBeLessThan(150)
  })
})
