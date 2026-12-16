import { describe, expect, it } from 'vitest'
import { HOME_LOOP_BENDS, homeLoopBendAngle, homeLoopBends, homeLoopsOf, isHomeLoopBend, patchedHomeLoop, trueHomeLoopBends, withMember, withoutMember } from './homeLoop'
import type { LostBend } from './homeLoop'
import { ringed } from './testing/homeLoops'
import type { ArchDocument, HomeLoop, HomeLoopBendPoint } from './types'
import { LIMITS } from './validate'

/** The points that bend a side of a loop (`outBends`, `backBends`): what a point is, and what a loop keeps of them when it changes. */

/** The document of `ringed` whose loop holds this beside its keys. */
function holding(held: object, out: string[] = [], back: string[] = []): ArchDocument {
  const doc = ringed(out, back)
  doc.loops = { h1: { ...(doc.loops?.h1 as HomeLoop), ...held } }
  return doc
}
const read = (doc: ArchDocument): HomeLoop => homeLoopsOf(doc)[0]
const patched = (doc: ArchDocument, patch: Parameters<typeof patchedHomeLoop>[2]): HomeLoop => patchedHomeLoop(doc, 'h1', patch) as HomeLoop
const OUT: HomeLoopBendPoint[] = [{ at: 0.3, by: 1.5 }, { at: 0.6, by: 0.5 }]
const BACK: HomeLoopBendPoint[] = [{ at: 0.5, by: 2 }]
/** What the rule leaves out of a list, as `place why`. */
function left(list: unknown): string[] {
  const told: string[] = []
  trueHomeLoopBends(list, (place, lost: LostBend) => told.push(`${place} ${lost.why}${lost.why === 'near' ? ` ${lost.near}` : ''}`))
  return told
}

describe('what a point of a loop is', () => {
  it('a side takes six points, from the angle at which a passed shape may stand to as far before the other tip', () => {
    expect(LIMITS.loopBends).toBe(6)
    expect(HOME_LOOP_BENDS.least).toBe((1 - Math.cos(HOME_LOOP_BENDS.ease)) / 2)
    expect([HOME_LOOP_BENDS.least.toFixed(4), HOME_LOOP_BENDS.last.toFixed(4)]).toEqual(['0.1464', '0.8536'])
    expect(HOME_LOOP_BENDS.apart).toBe(Math.PI / 12)
  })

  it('`at` is the share of the straight way between the tips: the angle from the first tip has the cosine 1 - 2 at', () => {
    expect(homeLoopBendAngle(0.5)).toBeCloseTo(Math.PI / 2, 12)
    expect(homeLoopBendAngle(HOME_LOOP_BENDS.least)).toBeCloseTo(HOME_LOOP_BENDS.ease, 12)
    expect(homeLoopBendAngle(HOME_LOOP_BENDS.last)).toBeCloseTo(Math.PI - HOME_LOOP_BENDS.ease, 12)
    expect(Math.cos(homeLoopBendAngle(1 / 3))).toBeCloseTo(1 / 3, 12)
  })

  it('is two finite numbers, `at` within its bounds and `by` above 0', () => {
    for (const point of [{ at: 0.5, by: 1 }, { at: HOME_LOOP_BENDS.least, by: Number.MAX_VALUE }, { at: HOME_LOOP_BENDS.last, by: Number.MIN_VALUE }]) expect(isHomeLoopBend(point)).toBe(true)
    const none: unknown[] = [null, undefined, 'at', 5, [0.5, 1], {}, { at: 0.5 }, { by: 1 }, { at: '0.5', by: 1 }, { at: 0.5, by: true }, { at: Number.NaN, by: 1 }, { at: 0.5, by: Number.POSITIVE_INFINITY }]
    for (const value of [...none, { at: 0.1, by: 1 }, { at: 0.9, by: 1 }, { at: 0, by: 1 }, { at: 0.5, by: 0 }, { at: 0.5, by: -1 }, Object.create({ at: 0.5, by: 1 })]) expect(isHomeLoopBend(value)).toBe(false)
  })
})

describe('the points of a side, by the one rule', () => {
  it('a loop that says none answers none, and a list that stands is handed on as the very list', () => {
    expect(homeLoopBends(read(ringed()), 'out')).toEqual([])
    const loop = read(holding({ outBends: OUT, backBends: BACK }))
    expect(homeLoopBends(loop, 'out')).toBe(OUT)
    expect(homeLoopBends(loop, 'back')).toBe(BACK)
    expect(left(OUT)).toEqual([])
  })

  it('a list is held in the order of `at`, whatever order it was written in', () => {
    const points = homeLoopBends(read(holding({ outBends: [{ at: 0.7, by: 2 }, { at: 0.2, by: 3 }, { at: 0.45, by: 1 }] })), 'out')
    expect(points).toEqual([{ at: 0.2, by: 3 }, { at: 0.45, by: 1 }, { at: 0.7, by: 2 }])
  })

  it('of more than six the first six as the list wrote them, and the rule is told once', () => {
    // Six that stand 17 degrees apart, out of order, and two more that are never read.
    const six = [97, 46, 131, 63, 114, 80].map((degrees) => (1 - Math.cos((degrees * Math.PI) / 180)) / 2)
    const eight = [...six, 0.5, 0.3].map((at) => ({ at, by: 1 }))
    expect(left(eight)).toEqual(['6 full'])
    expect(trueHomeLoopBends(eight).map((point) => point.at)).toEqual([...six].sort((one, other) => one - other))
  })

  it('of two points nearer to each other than a twelfth of a half turn the earlier in the list stays', () => {
    expect(left([{ at: 0.5, by: 2 }, { at: 0.5, by: 3 }, { at: 0.55, by: 1 }, { at: 0.3, by: 1 }])).toEqual(['1 near 0', '2 near 0'])
    expect(trueHomeLoopBends([{ at: 0.5, by: 2 }, { at: 0.5, by: 3 }, { at: 0.55, by: 1 }, { at: 0.3, by: 1 }])).toEqual([{ at: 0.3, by: 1 }, { at: 0.5, by: 2 }])
    // Six points at even angles from just inside one bound to just inside the other stand further apart than that: all six stay.
    const even = Array.from({ length: 6 }, (_, place) => ({ at: (1 - Math.cos(HOME_LOOP_BENDS.ease + 0.01 + (place * (Math.PI / 2 - 0.02)) / 5)) / 2, by: 1 }))
    expect(trueHomeLoopBends(even)).toBe(even)
  })

  it('what is no point is left out and said, and a point is copied with its two numbers alone', () => {
    const list = [null, 'x', 7, [], { at: 0.5, by: 2, glow: 1 }, { at: 0.05, by: 1 }]
    expect(left(list)).toEqual(['0 noPoint', '1 noPoint', '2 noPoint', '3 noPoint', '5 at'])
    expect(trueHomeLoopBends(list)).toEqual([{ at: 0.5, by: 2 }])
    expect(left([{ at: 0.5, by: 0 }, { at: 0.3, by: -2 }])).toEqual(['0 by', '1 by'])
    expect(trueHomeLoopBends([{ by: 2, at: 0.5 }]).map((point) => Object.keys(point))).toEqual([['at', 'by']])
  })

  it('whatever memory holds in the place of a list gives no point, and no more of a list is read than a side holds', () => {
    for (const held of [null, 'points', 5, true, {}, { length: 3, 0: { at: 0.5, by: 1 } }]) expect(homeLoopBends(read(holding({ outBends: held })), 'out')).toEqual([])
    let asked = 0
    const huge = new Proxy(Array.from({ length: 10_000 }, () => ({ at: 0.5, by: 1 })), {
      get: (list, key) => {
        if (typeof key === 'string' && /^\d+$/.test(key)) asked++
        return Reflect.get(list, key) as unknown
      },
    })
    expect(trueHomeLoopBends(huge)).toEqual([{ at: 0.5, by: 1 }])
    expect(asked).toBe(LIMITS.loopBends)
    expect(homeLoopBends(read(holding({}, [], [])), 'back')).toEqual([])
    expect(homeLoopBends(Object.create({ outBends: OUT }) as HomeLoop, 'out')).toEqual([])
  })
})

describe('the points of a loop through a change of the loop', () => {
  const doc = () => holding({ outBends: OUT, backBends: BACK, wide: 0.4, outLabel: 'asks' }, ['p1'], ['p2'])

  it('stand after the width and before the texts', () => {
    expect(Object.keys(patched(doc(), { color: '#ff8fb1' }))).toEqual(['id', 'home', 'end', 'color', 'out', 'back', 'wide', 'outBends', 'backBends', 'outLabel'])
  })

  it.each<[string, Parameters<typeof patchedHomeLoop>[2]]>([
    ['another colour', { color: '#ff8fb1' }],
    ['a text', { backLabel: 'answers' }],
    ['another width', { wide: 1 }],
    ['no width', { wide: null }],
    ['a hidden trip', { hidden: 'out' }],
  ])('%s: the points stay, the very lists', (_, patch) => {
    const after = patched(doc(), patch)
    expect([after.outBends, after.backBends]).toEqual([OUT, BACK])
    expect(after.outBends).toBe(OUT)
  })

  it('a shape that joins or leaves a trip: the points stay', () => {
    const loop = read(doc())
    for (const after of [withMember(loop, 'p3', 'p1'), withoutMember(loop, 'p1'), withoutMember(loop, 'p2')]) {
      expect(after).not.toBe(loop)
      expect([after.outBends, after.backBends]).toEqual([OUT, BACK])
    }
  })

  it('a loop turned round: the two lists change places, each as it is, as the lists of shapes and the texts do', () => {
    const after = patched(doc(), { home: 'b', end: 'a' })
    expect(after).toMatchObject({ home: 'b', end: 'a', out: ['p2'], back: ['p1'], backLabel: 'asks', wide: 0.4 })
    expect(after.outBends).toBe(BACK)
    expect(after.backBends).toBe(OUT)
    const one = patched(holding({ outBends: OUT }), { home: 'b', end: 'a' })
    expect(Object.keys(one)).toEqual(['id', 'home', 'end', 'color', 'backBends'])
  })

  it.each<[string, Parameters<typeof patchedHomeLoop>[2]]>([
    ['the end becomes another shape', { end: 'p5' }],
    ['the home becomes another shape', { home: 'p5' }],
    ['both become other shapes', { home: 'p5', end: 'p6' }],
  ])('%s: the points go and the width stays', (_, patch) => {
    const after = patched(doc(), patch)
    expect('outBends' in after || 'backBends' in after).toBe(false)
    expect(after.wide).toBe(0.4)
  })

  it('null takes the points of a side away, of the trip as the patched loop has it, and leaves no key', () => {
    expect(Object.keys(patched(doc(), { outBends: null }))).toEqual(['id', 'home', 'end', 'color', 'out', 'back', 'wide', 'backBends', 'outLabel'])
    const plain = patched(doc(), { wide: null, outBends: null, backBends: null })
    expect(plain).toEqual({ id: 'h1', home: 'a', end: 'b', color: read(doc()).color, out: ['p1'], back: ['p2'], outLabel: 'asks' })
    const turned = patched(doc(), { home: 'b', end: 'a', outBends: null })
    expect([turned.outBends, turned.backBends]).toEqual([undefined, OUT])
  })

  it('a patch that changes nothing hands back the very loop', () => {
    const document = doc()
    expect(patchedHomeLoop(document, 'h1', {})).toBe(read(document))
    const none = holding({ wide: 0.4 })
    expect(patchedHomeLoop(none, 'h1', { outBends: null, backBends: null })).toBe(read(none))
  })

  it('a loop that is made from a loop holds its lists to the rule', () => {
    const after = patched(holding({ outBends: [{ at: 0.6, by: 2 }, { at: 0.3, by: 1 }, 'x'], backBends: ['x'] }), { color: '#ff8fb1' })
    expect(after.outBends).toEqual([{ at: 0.3, by: 1 }, { at: 0.6, by: 2 }])
    expect('backBends' in after).toBe(false)
  })
})

describe('a patch that gives a side of a loop its points', () => {
  it('lays the list in the place of the points of that side, held to the one rule, and keeps the other side', () => {
    const doc = holding({ outBends: OUT, backBends: BACK })
    const loop = patched(doc, { outBends: [{ at: 0.7, by: 3 }, { at: 0.2, by: 1 }, { at: 0.21, by: 5 }, { at: 0.99, by: 1 }] })
    expect([homeLoopBends(loop, 'out'), homeLoopBends(loop, 'back')]).toEqual([[{ at: 0.2, by: 1 }, { at: 0.7, by: 3 }], BACK])
    expect(loop.backBends).toBe(read(doc).backBends)
    const seven = [46, 63, 80, 97, 114, 131, 148].map((degrees) => ({ at: (1 - Math.cos((degrees * Math.PI) / 180)) / 2, by: 1 }))
    expect(homeLoopBends(patched(doc, { backBends: seven }), 'back')).toHaveLength(LIMITS.loopBends)
  })

  it('a list that says the points that stand hands back the very loop, an empty list leaves the side plain, and null still takes the points away', () => {
    const doc = holding({ outBends: OUT })
    expect(patched(doc, { outBends: OUT.map((point) => ({ ...point })) })).toBe(read(doc))
    expect(patched(doc, { backBends: [] })).toBe(read(doc))
    expect(Object.hasOwn(patched(doc, { outBends: [] }), 'outBends')).toBe(false)
    expect(Object.hasOwn(patched(doc, { outBends: null }), 'outBends')).toBe(false)
  })

  it('a list is of the trip as the patched loop has it, and goes where the home or the end becomes another shape', () => {
    const doc = holding({ outBends: OUT })
    const { home, end } = read(doc)
    const turned = patched(doc, { home: end, end: home, outBends: BACK })
    expect([homeLoopBends(turned, 'out'), homeLoopBends(turned, 'back')]).toEqual([BACK, OUT])
    const other = Object.keys(doc.nodes).find((id) => id !== home && id !== end) as string
    const moved = patched(doc, { end: other, outBends: BACK })
    expect([homeLoopBends(moved, 'out'), homeLoopBends(moved, 'back')]).toEqual([[], []])
  })

  it('what is no list of points gives the side no point, and nothing throws', () => {
    const doc = holding({ outBends: OUT })
    for (const held of ['points', 5, {}, [null, 'x', { at: 0.5 }]]) expect(homeLoopBends(patched(doc, { outBends: held as never }), 'out')).toEqual([])
  })
})
