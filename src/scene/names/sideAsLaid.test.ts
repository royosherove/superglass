import { describe, expect, it } from 'vitest'
import { sankeyLaid } from '../../geometry/sankeyLaid'
import { budget } from '../../model/testing/sankeys'
import type { ArchDocument, ID, SankeyHand } from '../../model/types'
import type { Box } from '../factory/plateLayout'
import { layOutNames, namesAlone } from './nameRules'
import type { NameAsk, NamePlace, NameRank, NameStage } from './nameRules'
import { barsByHand, sidesAsLaid } from './sideAsLaid'
import type { BarAsLaid } from './sideAsLaid'

/*
 * The readable name of a bar of a Sankey keeps the side that it has in the drawing as laid, whatever bar of its
 * Sankey a hand has moved since.
 */

const FRAME = { width: 1280, height: 720 }
const BAR = { width: 8, height: 40 }
const NAME = { width: 40, height: 16 }
/** A bar of a column as it is seen in the flat view: the nth from the top, 4 px under the bar before it. */
const inColumn = (nth: number, x = 600): Box => ({ x, y: 100 + nth * (BAR.height + 4), ...BAR })

type Named = NameRank & { ask: NameAsk }
const named = (id: ID, shape: Box, index: number): Named => ({
  id,
  pointed: false,
  selected: false,
  lit: false,
  sign: null,
  ends: false,
  zone: false,
  degree: 1,
  area: 320,
  index,
  ask: { id, ...NAME, lies: 'under', shape },
})
const stageOf = (shapes: readonly Named[]): NameStage => ({ frame: FRAME, before: [], signs: [], tabs: [], lines: [], shapes: shapes.map(({ id, ask }) => ({ id, box: ask.shape })) })
const sidesOf = (places: ReadonlyMap<ID, NamePlace>): Record<ID, NamePlace> => Object.fromEntries(places)

/** Three bars of one column. The first has no room under it, the second none under it nor over it, the last has. */
const column = (): Named[] => [named('top', inColumn(0), 0), named('middle', inColumn(1), 1), named('last', inColumn(2), 2)]
/** The same three with the top bar 200 px west of its column, as a hand left it. */
const WEST = -200
const topMoved = (): Named[] => column().map((bar) => (bar.id === 'top' ? { ...bar, ask: { ...bar.ask, shape: inColumn(0, 600 + WEST) } } : bar))
/** A bar as it is seen where the layout lays it, in the flat view. */
const seenAs = (box: Box): BarAsLaid => ({ box, shape: box })
const LAID = new Map([['top', seenAs(inColumn(0))]])
const BARS = new Set(['top', 'middle', 'last'])

describe('the side of a name in the drawing as laid', () => {
  it('is the place the name has with every bar by hand back where the layout lays it', () => {
    const laid = sidesOf(namesAlone(column(), stageOf(column())))
    expect(laid).toEqual({ top: 'over', middle: 'right', last: 'under' })
    expect(sidesOf(sidesAsLaid(topMoved(), stageOf(topMoved()), LAID, BARS))).toEqual(laid)
  })

  it('is said of the bars it is asked for alone', () => {
    expect(sidesOf(sidesAsLaid(topMoved(), stageOf(topMoved()), LAID, new Set(['middle'])))).toEqual({ middle: 'right' })
  })

  it('in the 3D view is worked out with the body of a bar that stands by hand where the layout lays it, and as large as it is seen there', () => {
    const corners = ({ x, y, width, height }: Box) => [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ]
    /** The stage of the 3D view: every bar has its body where it is seen. */
    const inDepth = (shapes: readonly Named[]): NameStage => ({ ...stageOf(shapes), shapes: shapes.map(({ id, ask }) => ({ id, box: ask.shape, body: corners(ask.shape) })) })
    // The top bar is wide, and the name over the middle bar would touch its body.
    const beside: Box = { x: 400, y: inColumn(1).y - 34, width: 200, height: 30 }
    const asLaid = column().map((bar) => (bar.id === 'top' ? { ...bar, ask: { ...bar.ask, shape: beside } } : bar))
    const laid = sidesOf(namesAlone(asLaid, inDepth(asLaid)))
    expect(laid.middle).toBe('right')
    // By hand it stands far west and nearer the eye: larger than where it is laid.
    const near: Box = { x: 200, y: 300, width: 90, height: 60 }
    const moved = asLaid.map((bar) => (bar.id === 'top' ? { ...bar, ask: { ...bar.ask, shape: near } } : bar))
    const sides = sidesAsLaid(moved, inDepth(moved), new Map([['top', { ...seenAs(beside), body: corners(beside) }]]), BARS)
    expect(sidesOf(sides)).toEqual(laid)
    // Were its body left where the hand put it, the name of the middle bar would lie on it.
    const left = sidesAsLaid(moved, inDepth(moved), new Map([['top', { ...seenAs(beside), body: corners(near) }]]), BARS)
    expect(left.get('middle')).toBe('over')
  })

  it('moves the top of a name that lies under its bar back with the bar', () => {
    const lower = topMoved().map((bar) => (bar.id === 'top' ? { ...bar, ask: { ...bar.ask, shape: { ...bar.ask.shape, y: 400 }, top: 400 + BAR.height + 3 } } : bar))
    const laid = new Map([['top', { ...seenAs(inColumn(0)), top: 100 + BAR.height + 3 }]])
    expect(sidesOf(sidesAsLaid(lower, stageOf(lower), laid, BARS))).toEqual({ top: 'over', middle: 'right', last: 'under' })
  })
})

describe('the name of a bar beside a bar that a hand moved out of the column', () => {
  const put = (asks: readonly NameAsk[], shapes: readonly Named[]): Record<ID, NamePlace> => sidesOf(new Map([...layOutNames(asks, stageOf(shapes)).names].map(([id, name]) => [id, name.place])))

  it('by the order alone takes the room that the moved bar left over it', () => {
    const shapes = topMoved()
    expect(put(shapes.map((bar) => bar.ask), shapes).middle).toBe('over')
  })

  it('keeps the side it has as laid', () => {
    const shapes = topMoved()
    const sides = sidesAsLaid(shapes, stageOf(shapes), LAID, BARS)
    const asks = shapes.map((bar) => ({ ...bar.ask, asLaid: sides.get(bar.id) }))
    expect(put(asks, shapes)).toEqual({ top: 'over', middle: 'right', last: 'under' })
  })

  it('leaves that side where it would lie over a bar', () => {
    // The moved bar stands where the name of the middle bar stands as laid: right of it.
    const shapes = column().map((bar) => (bar.id === 'top' ? { ...bar, ask: { ...bar.ask, shape: { ...inColumn(1, 620) } } } : bar))
    const byTheOrder = put(shapes.map((bar) => bar.ask), shapes)
    expect(byTheOrder.middle).not.toBe('right')
    const asks = shapes.map((bar) => ({ ...bar.ask, asLaid: bar.id === 'middle' ? ('right' as const) : undefined }))
    expect(put(asks, shapes)).toEqual(byTheOrder)
  })

  it('keeps the place it stands at before the side it has as laid: a name that stands does not change sides', () => {
    const shapes = topMoved()
    const asks = shapes.map((bar) => ({ ...bar.ask, asLaid: 'right' as const, was: bar.id === 'middle' ? ('over' as const) : null }))
    expect(put(asks, shapes).middle).toBe('over')
  })
})

describe('the bars of a drawing that keep the side of their names', () => {
  const byHand = (hand: Record<ID, SankeyHand>): ArchDocument => {
    const doc = budget()
    return { ...doc, sankeys: { ...doc.sankeys, sk1: { ...doc.sankeys!.sk1, hand } } }
  }

  it('are none in a drawing with no bar by hand', () => {
    expect(barsByHand(budget())).toEqual({ back: new Map(), bars: new Set() })
  })

  it('are every bar of a Sankey with a bar by hand, which lies as far back as the hand moved it', () => {
    const doc = byHand({ Rent: { x: -60, z: 30 } })
    expect(sankeyLaid(doc, 'sk1')!.hand.get('Rent')!.followed).toBe(true)
    const { back, bars } = barsByHand(doc)
    expect([...back.keys()]).toEqual(['Rent'])
    expect(back.get('Rent')!.x).toBeCloseTo(60)
    expect(back.get('Rent')!.z).toBeCloseTo(-30)
    expect([...bars].sort()).toEqual(Object.keys(doc.nodes).sort())
  })

  it('are none where the place by hand is not followed, nor where a hand set the height of a bar alone', () => {
    const blocked = byHand({ Rent: { x: -4000 } })
    expect(sankeyLaid(blocked, 'sk1')!.hand.get('Rent')!.followed).toBe(false)
    expect(barsByHand(blocked).bars.size).toBe(0)
    expect(barsByHand(byHand({ Rent: { height: 90 } })).bars.size).toBe(0)
  })
})

describe('what the side as laid costs, by a count of the boxes read', () => {
  /** 1,000 bars in 25 columns of 40. */
  const many = (): Named[] => Array.from({ length: 1000 }, (_, nth) => named(`bar${nth}`, { ...inColumn(nth % 40, 40 + Math.floor(nth / 40) * 48), height: 12, y: 20 + (nth % 40) * 17 }, nth))
  const counted = (shapes: readonly Named[]): { stage: NameStage; reads: () => number } => {
    let reads = 0
    const stage = stageOf(shapes)
    const read = stage.shapes.map(({ id, box: own }) => ({
      id,
      get box(): Box {
        reads += 1
        return own
      },
    }))
    return { stage: { ...stage, shapes: read }, reads: () => reads }
  }

  it('with no bar by hand nothing is read: the names are laid once, as before', () => {
    const { stage, reads } = counted(many())
    expect(sidesAsLaid(many(), stage, new Map(), new Set()).size).toBe(0)
    expect(reads()).toBe(0)
  })

  it('with a bar by hand among 1,000 it is one more layout of the names, no more', () => {
    const shapes = many()
    const once = counted(shapes)
    namesAlone(shapes, once.stage)
    const again = counted(shapes)
    const sides = sidesAsLaid(shapes, again.stage, new Map([['bar500', seenAs({ ...shapes[500].ask.shape, x: shapes[500].ask.shape.x + 9 })]]), new Set(shapes.map((bar) => bar.id)))
    expect(sides.size).toBeGreaterThan(0)
    expect(once.reads()).toBeGreaterThan(1000)
    // The layout reads what one layout of the same names reads, give or take the bar that lies elsewhere.
    expect(again.reads()).toBeLessThan(once.reads() * 1.5)
  })
})
