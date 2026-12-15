import { describe, expect, it, vi } from 'vitest'
import { homeLoopsOf, patchedHomeLoop, putHomeLoop } from '../model/homeLoop'
import type { ArchDocument, HomeLoop } from '../model/types'
import { HOME_LOOP_RULES, crowdedHomeLoops, homeLoopPlainHalfWidth, layoutHomeLoops } from './homeLoopLayout'
import type { LaidHomeLoop } from './homeLoopLayout'
import { HOME_LOOP_SNAP_PIXELS, homeLoopWidthByHand } from './homeLoopShape'
import type { HomeLoopWidthByHand } from './homeLoopShape'
import { drawingOf, sameNumbers } from './testing/homeLoops'
import type { Placed } from './testing/homeLoops'

/** What a hand that makes a loop wider or thinner is answered. Every call of the layout is counted, and is the real one. */
vi.mock('./homeLoopLayout', async (original) => {
  const real = await original<typeof import('./homeLoopLayout')>()
  return { ...real, layoutHomeLoops: vi.fn(real.layoutHomeLoops) }
})

const LEAST = HOME_LOOP_RULES.minHalfWidth
const HOME: Placed = { id: 'h', x: 0, z: 0 }

/** A loop `h>e` between two boxes whose half length is this (each tip lies 36 under its box), and a loop from `h` to each other shape. */
const loopOf = (rx: number, others: Placed[] = []): ArchDocument => drawingOf([HOME, { id: 'e', x: 2 * rx + 72, z: 0 }, ...others], [['h', 'e'], ...others.map((other) => ['h', other.id] as const)])
/** A loop `h>e` between two small boxes this far apart: its half length is half of that less 6. */
const smallLoop = (apart: number): ArchDocument => drawingOf([{ ...HOME, width: 20, depth: 20 }, { id: 'e', x: apart, z: 0, width: 20, depth: 20 }], [['h', 'e']])
/** A shorter loop that lies inside `h>e`, a loop beside it at its home that holds it thin, and one beside it that a wide `h>e` would take in and leave no room. */
const INSIDE: Placed = { id: 'i', x: 250, z: 60 }
const BESIDE: Placed = { id: 'n', x: 380, z: -200 }
const TAKEN_IN: Placed = { id: 'n', x: 200, z: -200 }

/** The same drawing, its shapes the very objects, with the loop `h>e` (or the one named) this wide; null gives it the usual width again. */
function written(doc: ArchDocument, wide: number | null, id = 'h>e'): ArchDocument {
  const after = { ...doc }
  putHomeLoop(after, patchedHomeLoop(doc, id, { wide }) as HomeLoop)
  return after
}

const laid = (doc: ArchDocument, id = 'h>e'): LaidHomeLoop => layoutHomeLoops(doc).get(id) as LaidHomeLoop
const everyShape = (doc: ArchDocument) => new Set(Object.keys(doc.nodes))
const asked = (doc: ArchDocument, halfWidth: number, reach?: number): HomeLoopWidthByHand => homeLoopWidthByHand(doc, 'h>e', halfWidth, everyShape(doc), reach)

/** The answer for a loop that takes a width. */
function taken(answer: HomeLoopWidthByHand): Extract<HomeLoopWidthByHand, { why: null }> {
  if (answer.why !== null) throw new Error(`The loop takes no width: ${answer.why}.`)
  return answer
}

const numbersOf = (one: LaidHomeLoop): number[] => [one.centre, one.along, one.across, one.homeTip, one.endTip].flatMap((v) => [v.x, v.z]).concat(one.rx, one.ry, one.length, one.natural)

describe('the two ends of the way of a hand that makes a loop wider or thinner', () => {
  it('asked for less than the least, a loop lies at the least and says the thinnest: it never turns over', () => {
    for (const halfWidth of [5, -40]) {
      const { laid: thin, wide, stopped } = taken(asked(loopOf(232), halfWidth))
      expect([thin.rx, thin.ry, stopped]).toEqual([232, LEAST, 'thinnest'])
      expect(wide).toBeCloseTo(LEAST / 232, 12)
    }
  })

  it('asked for half its length or more, a loop lies as a full circle, writes 1 and says the circle', () => {
    for (const halfWidth of [232, 900]) {
      const { laid: circle, wide, stopped } = taken(asked(loopOf(232), halfWidth))
      expect([circle.ry, wide, stopped]).toEqual([232, 1, 'circle'])
    }
  })

  it('a circle on a long loop is wider than the widest plain loop', () => {
    const { laid: circle, wide } = taken(asked(loopOf(600), 600))
    expect([circle.rx, circle.ry, wide]).toEqual([600, 600, 1])
    expect(circle.ry).toBeGreaterThan(HOME_LOOP_RULES.maxHalfWidth)
  })

  it('on a loop whose half length is under the least half width every ask is the plain loop', () => {
    const doc = smallLoop(28)
    expect(laid(doc).rx).toBe(8)
    for (const halfWidth of [5, 8, LEAST, 40]) expect(asked(doc, halfWidth)).toEqual({ why: null, laid: laid(doc), wide: null, stopped: null })
  })
})

describe('the plain width of a loop and its snap', () => {
  const PLAIN = homeLoopPlainHalfWidth(232)
  const REACH = HOME_LOOP_SNAP_PIXELS

  it('where the plain width is also the thinnest the answer is plain', () => {
    const doc = smallLoop(44)
    expect([laid(doc).rx, laid(doc).ry]).toEqual([16, LEAST])
    expect(asked(doc, 5)).toEqual({ why: null, laid: laid(doc), wide: null, stopped: null })
  })

  it('an ask just inside the reach, from either side, writes no width and lies as a loop that says none', () => {
    const wide = written(loopOf(232), 0.9)
    for (const halfWidth of [PLAIN - REACH + 0.1, PLAIN, PLAIN + REACH - 0.1]) expect(asked(wide, halfWidth, REACH)).toEqual({ why: null, laid: laid(loopOf(232)), wide: null, stopped: null })
  })

  it('an ask just outside the reach is a width of its own', () => {
    for (const halfWidth of [PLAIN - REACH - 0.1, PLAIN + REACH + 0.1]) {
      const answer = taken(asked(loopOf(232), halfWidth, REACH))
      expect(answer.wide).toBeCloseTo(halfWidth / 232, 12)
      expect(answer.laid.ry).toBeCloseTo(halfWidth, 9)
      expect(answer.stopped).toBeNull()
    }
  })

  it('a loop so long that its plain width is the most snaps to that width', () => {
    const doc = loopOf(600)
    expect(homeLoopPlainHalfWidth(600)).toBe(HOME_LOOP_RULES.maxHalfWidth)
    expect(taken(asked(doc, 297, REACH)).wide).toBeNull()
    expect(taken(asked(doc, 310, REACH)).wide).toBeCloseTo(310 / 600, 12)
  })

  it('a reach of nought snaps only at the very number', () => {
    expect(taken(asked(loopOf(232), PLAIN)).wide).toBeNull()
    expect(taken(asked(loopOf(232), PLAIN + 0.001)).wide).toBeCloseTo((PLAIN + 0.001) / 232, 12)
  })

  it.each([
    ['a loop beside it at its home', BESIDE],
    ['a loop beside it that it would take in', TAKEN_IN],
  ])('a loop that %s holds thinner than its plain width does not snap: every ask near the plain width says the neighbour and writes the width that lies', (_, neighbour) => {
    const doc = loopOf(232, [neighbour])
    const lies = laid(doc).ry
    expect(lies).toBeLessThan(PLAIN - 50)
    for (let halfWidth = 126; halfWidth <= 142; halfWidth++) {
      const answer = taken(asked(doc, halfWidth, REACH))
      expect([halfWidth, answer.stopped]).toEqual([halfWidth, 'neighbour'])
      expect(answer.laid.ry).toBeCloseTo(lies, 1)
      expect((answer.wide as number) * 232).toBeCloseTo(answer.laid.ry, 9)
    }
  })
})

describe('a hand that would make a loop wider or thinner stops at a neighbour', () => {
  /** Laid again with the width that the answer wrote, the loop lies where the answer said, to the number, and no loop is without room. */
  function liesAsWritten(doc: ArchDocument, answer: Extract<HomeLoopWidthByHand, { why: null }>): void {
    const again = layoutHomeLoops(written(doc, answer.wide))
    expect(again.get('h>e')).toEqual(answer.laid)
    expect([...crowdedHomeLoops(again)]).toEqual([])
  }

  it('a loop that a neighbour beside it holds thinner than asked is answered as it lies, and that width is the one to write', () => {
    const doc = loopOf(232, [BESIDE])
    const answer = taken(asked(doc, 100))
    expect(answer.stopped).toBe('neighbour')
    expect(answer.laid.ry).toBeLessThan(100)
    expect(answer.laid.ry).toBe(answer.laid.natural)
    expect(answer.laid.ry).toBeCloseTo(laid(doc).ry, 1)
    expect((answer.wide as number) * 232).toBeCloseTo(answer.laid.ry, 9)
    liesAsWritten(doc, answer)
  })

  it('made thinner, a loop waits where the shorter loop inside it still has room, wherever the pointer went', () => {
    const doc = loopOf(232, [INSIDE])
    expect([...crowdedHomeLoops(layoutHomeLoops(written(doc, 30 / 232)))]).toContain('h>i')
    const answer = taken(asked(doc, 30))
    expect(answer.stopped).toBe('neighbour')
    expect(answer.laid.ry).toBeGreaterThan(30)
    expect(answer.laid.ry).toBeLessThan(laid(doc).ry)
    liesAsWritten(doc, answer)
    // A little thinner than the stop, the loop inside has no room.
    expect([...crowdedHomeLoops(layoutHomeLoops(written(doc, (answer.laid.ry - 1) / 232)))]).toContain('h>i')
    expect(taken(asked(doc, 60)).laid.ry).toBeCloseTo(answer.laid.ry, 1)
  })

  it('made wider, a loop waits before it takes in a loop beside it that would have no room inside it', () => {
    const doc = loopOf(232, [TAKEN_IN])
    expect([...crowdedHomeLoops(layoutHomeLoops(written(doc, 220 / 232)))]).toContain('h>n')
    const answer = taken(asked(doc, 220))
    expect(answer.stopped).toBe('neighbour')
    expect(answer.laid.ry).toBeGreaterThanOrEqual(laid(doc).ry)
    expect(answer.laid.ry).toBeLessThan(220)
    liesAsWritten(doc, answer)
  })

  it('a loop is never laid thinner than the hand asked: it waits until the pointer is where it fits', () => {
    const doc = loopOf(232, [{ id: 'n', x: 300, z: -120 }])
    // At this width the neighbour is no longer inside the loop but beside it, and holds it far thinner.
    expect(laid(written(doc, 100 / 232)).ry).toBeLessThan(20)
    const waiting = taken(asked(doc, 100))
    expect(waiting.stopped).toBe('neighbour')
    expect(waiting.laid.ry).toBeGreaterThan(100)
    liesAsWritten(doc, waiting)
    const thin = taken(asked(doc, 16))
    expect(thin.stopped).toBeNull()
    expect(thin.laid.ry).toBeCloseTo(16, 9)
  })

  it('a loop that had no room before is nobody\'s stop, and the asker says which loops those were', () => {
    // Two ends five degrees apart as their home sees them: neither of those two loops can be thin enough.
    const doc = drawingOf([HOME, { id: 'e', x: 536, z: 0 }, { id: 'k', x: 0, z: 1000 }, { id: 'a', x: 400, z: 1000 }, { id: 'b', x: 398.5, z: 1034.9 }], [['h', 'e'], ['k', 'a'], ['k', 'b']])
    expect([...crowdedHomeLoops(layoutHomeLoops(doc))].sort()).toEqual(['k>a', 'k>b'])
    const free = taken(asked(doc, 60))
    expect(free.stopped).toBeNull()
    expect(free.laid.ry).toBeCloseTo(60, 9)
    expect(homeLoopWidthByHand(doc, 'h>e', 60, everyShape(doc), 0, new Set())).toEqual({ why: null, laid: laid(doc), wide: null, stopped: 'neighbour' })
  })
})

describe('a hand that asks for more on a loop that its neighbours hold', () => {
  /** A shorter loop that lies inside `h>e` while that loop is plain, and a loop beside the two that holds `h>e` thin. */
  const WITHIN: Placed = { id: 'm', x: 300, z: 120 }
  const HOLDS: Placed = { id: 'f', x: 400, z: 400 }

  it('a plain loop that would lie thinner with the width asked for is answered as it stands, and says the neighbour', () => {
    const doc = loopOf(232, [WITHIN, HOLDS])
    const lies = laid(doc)
    expect(lies.ry).toBeLessThan(lies.natural - 50)
    // With a width of its own the loop no longer takes the shorter one in: that one stands beside it and holds it far thinner.
    expect(laid(written(doc, (lies.ry + 5) / 232)).ry).toBeLessThan(lies.ry - 20)
    for (const more of [5, 20, 60]) expect([more, asked(doc, lies.ry + more, HOME_LOOP_SNAP_PIXELS)]).toEqual([more, { why: null, laid: lies, wide: null, stopped: 'neighbour' }])
    const thinner = taken(asked(doc, lies.ry - 30))
    expect([thinner.stopped, thinner.laid.ry]).toEqual([null, lies.ry - 30])
  })

  /** Two to six plain loops of one home whose ends stand a tenth to half a radian apart, 260 to 760 from it. */
  function fan(next: () => number): ArchDocument {
    const ends = 2 + Math.floor(next() * 5)
    const [first, step] = [next() * 2 * Math.PI, 0.1 + next() * 0.45]
    const shapes = Array.from({ length: ends }, (_, at): Placed => {
      const far = 260 + next() * 500
      return { id: `e${at}`, x: Math.cos(first + at * step) * far, z: Math.sin(first + at * step) * far }
    })
    return drawingOf([HOME, ...shapes], shapes.map((shape) => ['h', shape.id] as const))
  }

  it('over 150 fans of plain loops no pull outward lays a loop thinner than it lay at the press by half a unit, move after move, and a pull inward never lays it wider and lays most of them thinner', () => {
    const next = sameNumbers(20261215)
    let [loops, held, thinner] = [0, 0, 0]
    for (let made = 0; made < 150; made++) {
      const doc = fan(next)
      const shown = everyShape(doc)
      const atPress = layoutHomeLoops(doc)
      const crowded = crowdedHomeLoops(atPress)
      for (const { id } of homeLoopsOf(doc)) {
        const lay = atPress.get(id) as LaidHomeLoop
        const ask = (drawing: ArchDocument, travel: number): HomeLoopWidthByHand => homeLoopWidthByHand(drawing, id, lay.ry + travel, shown, HOME_LOOP_SNAP_PIXELS, crowded)
        if (ask(doc, 0).why !== null) continue
        loops++
        if (lay.ry < lay.natural) held++
        // As a drag asks: every ask is the width at the press and the travel, on the drawing as the last move left it.
        let moved = doc
        for (const outward of [5, 6, 20, 60, 160, 5]) {
          moved = written(moved, taken(ask(moved, outward)).wide, id)
          expect([made, id, outward, laid(moved, id).ry >= lay.ry - 0.5]).toEqual([made, id, outward, true])
        }
        const inward = taken(ask(doc, -5)).laid.ry
        expect([made, id, inward <= lay.ry]).toEqual([made, id, true])
        if (inward < lay.ry - 0.5) thinner++
      }
    }
    expect(held).toBeGreaterThan(300)
    expect(thinner).toBeGreaterThan(loops / 2)
  })
})

describe('a loop that takes no width by hand', () => {
  it('a ring round its two shapes says so, also while it draws in', () => {
    for (const x of [30, 130]) {
      const doc = drawingOf([HOME, { id: 'e', x, z: 0, layer: 'upper' }], [['h', 'e']])
      expect(asked(doc, 50)).toEqual({ why: 'round' })
    }
  })

  it('a loop of which nothing shows says so', () => {
    expect(asked(drawingOf([HOME, { id: 'e', x: 30, z: 0 }], [['h', 'e']]), 50)).toEqual({ why: 'unseen' })
  })

  it('a loop with an end that is not shown says the same', () => {
    const doc = loopOf(232)
    expect(homeLoopWidthByHand(doc, 'h>e', 50, new Set(['h']))).toEqual({ why: 'unseen' })
  })

  it('an id that is no loop of the diagram says so', () => {
    expect(homeLoopWidthByHand(loopOf(232), 'h>x', 50, new Set(['h', 'e']))).toEqual({ why: 'noLoop' })
  })

  it('a loop that has no room as it stands says so, whatever is asked', () => {
    const doc = drawingOf([HOME, { id: 'e', x: 400, z: 0 }, { id: 'b', x: 398.5, z: 34.9 }], [['h', 'e'], ['h', 'b']])
    for (const halfWidth of [5, 50, 900]) expect(asked(doc, halfWidth)).toEqual({ why: 'crowded' })
  })

  it('an ask that is no finite number is answered with the loop as it lies and the width that stands', () => {
    const doc = written(loopOf(232), 0.5)
    for (const halfWidth of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) expect(asked(doc, halfWidth)).toEqual({ why: null, laid: laid(doc), wide: 0.5, stopped: null })
  })
})

describe('an answer about the width of a loop changes nothing and is bounded', () => {
  const ASKS = [Number.NaN, -40, 5, 30, 60, 100, 134, 220, 232, 900]
  const DRAWINGS = [loopOf(232), loopOf(232, [INSIDE]), loopOf(232, [BESIDE]), loopOf(232, [TAKEN_IN])]

  it('the document is the very one it was, its loops the very loops, and it lies afterwards as it lay', () => {
    for (const doc of DRAWINGS) {
      const [said, loops, lay] = [JSON.stringify(doc), homeLoopsOf(doc), JSON.stringify([...layoutHomeLoops(doc)])]
      for (const halfWidth of ASKS) asked(doc, halfWidth, HOME_LOOP_SNAP_PIXELS)
      expect(JSON.stringify(doc)).toBe(said)
      homeLoopsOf(doc).forEach((loop, at) => expect(loop).toBe(loops[at]))
      expect(JSON.stringify([...layoutHomeLoops(doc)])).toBe(lay)
    }
  })

  it('every number of an answer is finite, for the smallest and the largest ask on a very long loop and on a very short one', () => {
    const far = drawingOf([HOME, { id: 'e', x: 100000, z: 0 }], [['h', 'e']])
    for (const doc of [far, smallLoop(28)]) {
      for (const halfWidth of [0.000001, 1000000000]) {
        const { laid: one, wide } = taken(asked(doc, halfWidth))
        expect(numbersOf(one).every(Number.isFinite)).toBe(true)
        expect(wide === null || (wide > 0 && wide <= 1)).toBe(true)
      }
    }
  })

  it('one answer lays the loops twice where nothing stops the hand, once where it writes what stands, and never more than twice and the halvings of the layout', () => {
    const layouts = (doc: ArchDocument, halfWidth: number, reach?: number): number => {
      vi.mocked(layoutHomeLoops).mockClear()
      asked(doc, halfWidth, reach)
      return vi.mocked(layoutHomeLoops).mock.calls.length
    }
    for (const halfWidth of [-40, 5, 60, 100, 220, 232, 900]) expect(layouts(loopOf(232), halfWidth)).toBe(2)
    expect(layouts(loopOf(232), homeLoopPlainHalfWidth(232))).toBe(1)
    expect(layouts(loopOf(232, [BESIDE]), 100)).toBe(3)
    const most = 2 + HOME_LOOP_RULES.halvings
    expect(layouts(loopOf(232, [INSIDE]), 30)).toBe(most)
    for (const doc of DRAWINGS) for (const halfWidth of ASKS) expect(layouts(doc, halfWidth, HOME_LOOP_SNAP_PIXELS)).toBeLessThanOrEqual(most)
  })
})
