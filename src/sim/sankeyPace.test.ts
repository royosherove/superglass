import { describe, expect, it } from 'vitest'
import { SANKEY_RUN } from '../model/sankeyStyle'
import { SANKEY_ROUND_SECONDS, sankeyDotsASecond, sankeyPace } from './sankeyPace'
import type { SankeyPace, SankeyPaceBand, SankeyPaceIn } from './sankeyPace'

const CAP = 400
const ROOM = SANKEY_RUN.shareOfCap * CAP

const band = (from: string, amount: number, length = 220): SankeyPaceBand => ({ from, amount, length })
const paced = (bands: SankeyPaceBand[], more: Partial<SankeyPaceIn> = {}): SankeyPace =>
  sankeyPace({ bands, cap: CAP, others: 0, ...more })!

/** The dots that the bands keep alive at a pace. */
const alive = (pace: SankeyPace, bands: SankeyPaceBand[]): number =>
  bands.reduce((sum, b) => sum + (sankeyDotsASecond(pace, b.amount) * b.length) / SANKEY_RUN.speed, 0)

/** The most dots a second that leave one bar at a pace. */
function mostSent(pace: SankeyPace, bands: SankeyPaceBand[]): number {
  const sent = new Map<string, number>()
  for (const b of bands) sent.set(b.from, (sent.get(b.from) ?? 0) + sankeyDotsASecond(pace, b.amount))
  return Math.max(...sent.values())
}

const isPlain = (n: number): boolean => /^[125]e[+-]\d+$/.test(n.toExponential())

/** The plain amount next under a plain amount: 1 under 2, 2 under 5, 5 of the power below under 1. */
function finer(dot: number): number {
  const [digit, power] = dot.toExponential().split('e').map(Number)
  return digit === 1 ? Number(`5e${power - 1}`) : Number(`${digit === 5 ? 2 : 1}e${power}`)
}

const keepsBothBounds = (pace: SankeyPace, bands: SankeyPaceBand[], room = ROOM): boolean =>
  alive(pace, bands) <= room * (1 + 1e-9) && mostSent(pace, bands) <= SANKEY_RUN.dotsASecond * (1 + 1e-9)

// Salary and Other feed the Budget; six things are paid from it.
const budget = (length = 220): SankeyPaceBand[] => [
  band('salary', 80, length),
  band('other', 20, length),
  ...[30, 10, 15, 25, 15, 5].map((amount) => band('budget', amount, length)),
]

// Ten bars feed fifteen and those feed ten more: 300 bands of 1 to 13.
const threeHundred: SankeyPaceBand[] = Array.from({ length: 300 }, (_, i) =>
  band(i < 150 ? `first${i % 10}` : `middle${i % 15}`, 1 + ((i * 7) % 13)),
)

describe('a budget of 8 bands', () => {
  it('makes one dot a tenth where 100 flow over two rows of bands 220 long', () => {
    // 200 x 220 / 120 amount-seconds on the way, over room for 300 dots, in a round of 20 s: 0.061 at the least.
    expect(paced(budget())).toEqual({ dot: 0.1, round: 20 })
  })

  it('takes a round of the same seconds on every Sankey', () => {
    expect(paced(budget()).round).toBe(SANKEY_ROUND_SECONDS)
    expect(paced(threeHundred).round).toBe(SANKEY_ROUND_SECONDS)
  })

  it('keeps the dots alive under three quarters of the cap', () => {
    expect(alive(paced(budget()), budget())).toBeCloseTo(183.33, 2)
    expect(alive(paced(budget()), budget())).toBeLessThanOrEqual(ROOM)
  })

  it('leaves room for the dots of the other connectors', () => {
    const pace = paced(budget(), { others: 200 })
    expect(pace.dot).toBe(0.2)
    expect(alive(pace, budget()) + 200).toBeLessThanOrEqual(ROOM)
  })

  it('lets no bar send more than 100 dots a second where the bands are short', () => {
    const short = budget(12)
    expect(paced(short).dot).toBe(0.05)
    expect(mostSent(paced(short), short)).toBeCloseTo(SANKEY_RUN.dotsASecond, 9)
  })

  it('answers the least plain amount that keeps both bounds', () => {
    for (const bands of [budget(), budget(12), budget(3000)]) {
      const pace = paced(bands)
      expect(keepsBothBounds(pace, bands)).toBe(true)
      expect(keepsBothBounds({ ...pace, dot: finer(pace.dot) }, bands)).toBe(false)
    }
  })

  it('follows the size of the amounts by powers of ten', () => {
    for (const power of [-6, -3, 0, 3, 6, 12]) {
      const bands = budget().map((b) => ({ ...b, amount: b.amount * 10 ** power }))
      expect(paced(bands).dot).toBe(Number(`1e${power - 1}`))
    }
  })

  it('sends a band its amount in dots once a round', () => {
    const pace = paced(budget())
    expect(sankeyDotsASecond(pace, 80) * pace.round * pace.dot).toBeCloseTo(80, 9)
    expect(sankeyDotsASecond(pace, 80)).toBeCloseTo(2 * sankeyDotsASecond(pace, 40), 9)
  })
})

describe('300 bands', () => {
  const pace = paced(threeHundred)

  it('makes one dot a plain amount', () => {
    expect(isPlain(pace.dot)).toBe(true)
  })

  it('keeps both bounds, and the next finer dot would not', () => {
    expect(keepsBothBounds(pace, threeHundred)).toBe(true)
    expect(keepsBothBounds({ ...pace, dot: finer(pace.dot) }, threeHundred)).toBe(false)
  })

  it('reads the bands in any order alike', () => {
    expect(paced([...threeHundred].reverse())).toEqual(pace)
  })
})

describe('one huge band beside a tiny one', () => {
  const huge = band('source', 1e12, 440)
  const tiny = band('source', 1, 440)

  it('takes the amount of a dot from the huge band', () => {
    expect(paced([huge, tiny])).toEqual(paced([huge]))
    expect(paced([huge, tiny]).dot).toBe(1e9)
  })

  it('sends the tiny band less than one dot a round, and never none', () => {
    const pace = paced([huge, tiny])
    const dotsARound = sankeyDotsASecond(pace, tiny.amount) * pace.round
    expect(dotsARound).toBeGreaterThan(0)
    expect(dotsARound).toBeLessThan(1)
  })
})

describe('nothing flows', () => {
  it('has no pace where there is no band', () => {
    expect(sankeyPace({ bands: [], cap: CAP, others: 0 })).toBeNull()
  })

  it('has no pace where every amount is nought', () => {
    expect(sankeyPace({ bands: [band('a', 0), band('b', 0)], cap: CAP, others: 0 })).toBeNull()
  })

  it('counts an amount that is no number above nought as nought, never as its size', () => {
    for (const amount of [-80, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(sankeyPace({ bands: [band('a', amount)], cap: CAP, others: 0 })).toBeNull()
      expect(paced([...budget(), band('budget', amount)])).toEqual(paced(budget()))
    }
  })

  it('sends nothing for an amount that is no number above nought', () => {
    for (const amount of [0, -80, Number.NaN, Number.POSITIVE_INFINITY]) expect(sankeyDotsASecond(paced(budget()), amount)).toBe(0)
  })

  it('reckons by the bars alone where no band has a length', () => {
    for (const length of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) expect(paced(budget(length)).dot).toBe(0.05)
  })
})

describe('a drawing with no room', () => {
  it('keeps one dot alive where the cap is nought', () => {
    const pace = paced(budget(), { cap: 0 })
    expect(isPlain(pace.dot)).toBe(true)
    expect(keepsBothBounds(pace, budget(), 1)).toBe(true)
    expect(keepsBothBounds({ ...pace, dot: finer(pace.dot) }, budget(), 1)).toBe(false)
  })

  it('keeps one dot alive where the other connectors fill the cap', () => {
    expect(paced(budget(), { others: 5000 })).toEqual(paced(budget(), { cap: 0 }))
  })

  it('reads a cap or a count of other dots that is no number as nought', () => {
    expect(paced(budget(), { cap: Number.NaN })).toEqual(paced(budget(), { cap: 0 }))
    expect(paced(budget(), { cap: Number.POSITIVE_INFINITY })).toEqual(paced(budget(), { cap: 0 }))
    expect(paced(budget(), { others: Number.NaN })).toEqual(paced(budget()))
    expect(paced(budget(), { others: -200 })).toEqual(paced(budget()))
  })
})

describe('amounts with no unit', () => {
  it('makes one dot a plain amount under 1 where the amounts are shares of 1', () => {
    const shares = [band('all', 0.5), band('all', 0.3), band('all', 0.2)]
    expect(paced(shares).dot).toBe(0.0005)
    expect(keepsBothBounds(paced(shares), shares)).toBe(true)
  })
})

describe('amounts that sum to a plain number', () => {
  it('gives the same dot in whatever order they are added', () => {
    // 57.2 + 28.6 + 14.2 is 100.00000000000001 as numbers are added, and 100 the other way round.
    const parts = [57.2, 28.6, 14.2].map((amount) => band('all', amount, 12))
    expect(paced(parts).dot).toBe(0.05)
    expect(paced([...parts].reverse()).dot).toBe(0.05)
  })
})

describe('the most that a drawing holds', () => {
  it('stays a number for 2,000 bands of the largest amount and length', () => {
    const most = Array.from({ length: 2000 }, (_, i) => band(`bar${i % 64}`, 1e15, 40_000))
    const pace = paced(most)
    expect(isPlain(pace.dot)).toBe(true)
    expect(keepsBothBounds(pace, most)).toBe(true)
  })

  it('has no pace where the amounts sum past what a number holds', () => {
    expect(sankeyPace({ bands: [band('a', 1e308), band('a', 1e308)], cap: CAP, others: 0 })).toBeNull()
  })

  it('has no pace where the amounts are too small to reckon with', () => {
    expect(sankeyPace({ bands: [band('a', 5e-324, 0)], cap: CAP, others: 0 })).toBeNull()
  })

  it('counts a bar whose id is a name of every object as any other bar', () => {
    // "__proto__" and "constructor", made from their code points.
    const proto = String.fromCodePoint(95, 95, 112, 114, 111, 116, 111, 95, 95)
    const maker = String.fromCodePoint(99, 111, 110, 115, 116, 114, 117, 99, 116, 111, 114)
    const plainIds = [band('a', 80, 12), band('a', 20, 12), band('b', 60, 12)]
    const named = [band(proto, 80, 12), band(proto, 20, 12), band(maker, 60, 12)]
    expect(paced(named)).toEqual(paced(plainIds))
    expect(mostSent(paced(named), named)).toBeCloseTo(SANKEY_RUN.dotsASecond, 9)
  })
})
