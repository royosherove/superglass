import { describe, expect, it } from 'vitest'
import { SANKEY_LAYOUT_RULES as RULES, sankeyColumns, sankeyLayout } from './sankeyLayout'
import type { SankeyBandIn, SankeyBarIn, SankeyLayout, SankeyLayoutIn } from './sankeyLayout'

const THICK = 16

const bar = (id: string, more: Partial<SankeyBarIn> = {}): SankeyBarIn => ({ id, thickness: THICK, ...more })
const bars = (...ids: string[]): SankeyBarIn[] => ids.map((id) => bar(id))
const band = (id: string, amount: number, more: Partial<SankeyBandIn> = {}): SankeyBandIn => ({ id, from: id[0], to: id[1], amount, ...more })

/** A frame 440 long and 400 across. */
const laid = (barsIn: SankeyBarIn[], bandsIn: SankeyBandIn[], frame: Partial<SankeyLayoutIn> = {}): SankeyLayout =>
  sankeyLayout({ bars: barsIn, bands: bandsIn, along: 440, across: 400, ...frame })

const barOf = (layout: SankeyLayout, id: string) => layout.bars.get(id)!
const bandOf = (layout: SankeyLayout, id: string) => layout.bands.get(id)!
const topOf = (layout: SankeyLayout, id: string) => barOf(layout, id).z - barOf(layout, id).length / 2
const columnsOf = (layout: SankeyLayout) => Object.fromEntries([...layout.bars].map(([id, place]) => [id, place.column]))

/** Every number the layout answers, to see that none is the outcome of a division by nought. */
function numbersOf(layout: SankeyLayout): number[] {
  const all = [layout.scale ?? 0, layout.thin]
  for (const place of layout.bars.values()) all.push(place.column, place.x, place.z, place.length, place.in, place.out)
  for (const place of layout.bands.values()) all.push(place.width, place.from.x, place.from.z, place.to.x, place.to.z)
  return all
}
const expectSound = (layout: SankeyLayout) => expect(numbersOf(layout).filter((n) => !Number.isFinite(n))).toEqual([])

/** The same drawing again, each bar standing where the layout put it and each return marked. */
function again(input: SankeyLayoutIn, layout: SankeyLayout): SankeyLayoutIn {
  return {
    ...input,
    bars: input.bars.map((b) => ({ ...b, stands: barOf(layout, b.id).z })),
    bands: input.bands.map((b) => (bandOf(layout, b.id).back ? { ...b, back: true } : b)),
  }
}

describe('a budget worked out by hand', () => {
  // Salary and Other feed the Budget; six things are paid from it.
  const outs = [30, 10, 15, 25, 15, 5]
  const budgetBars = bars('S', 'O', 'B', ...outs.map((_, i) => `${i}`))
  const budgetBands = [band('SB', 80), band('OB', 20), ...outs.map((amount, i) => band(`B${i}`, amount))]
  const layout = laid(budgetBars, budgetBands)

  it('has the scale of its fullest column', () => {
    expect(layout.scale).toBeCloseTo(3.4, 10)
  })

  it('gives each bar the length of its amount', () => {
    expect(barOf(layout, 'B').length).toBeCloseTo(340, 10)
    expect(barOf(layout, 'S').length).toBeCloseTo(272, 10)
    expect(barOf(layout, '5').length).toBeCloseTo(17, 10)
  })

  it('says what comes into a bar and what goes out of it', () => {
    expect(barOf(layout, 'B')).toMatchObject({ in: 100, out: 100 })
    expect(barOf(layout, 'S')).toMatchObject({ in: 0, out: 80 })
    expect(barOf(layout, '0')).toMatchObject({ in: 30, out: 0 })
  })

  it('stands in three columns, the first at the start of the frame and the last at its end', () => {
    expect(columnsOf(layout)).toMatchObject({ S: 0, O: 0, B: 1, 0: 2, 5: 2 })
    expect(barOf(layout, 'S').x).toBeCloseTo(THICK / 2, 10)
    expect(barOf(layout, 'B').x).toBeCloseTo(220, 10)
    expect(barOf(layout, '0').x).toBeCloseTo(440 - THICK / 2, 10)
  })

  it('stacks each column with a gap of 12 and centres it across the frame', () => {
    expect(topOf(layout, 'S')).toBeCloseTo(24, 10)
    expect(topOf(layout, 'O')).toBeCloseTo(24 + 272 + 12, 10)
    expect(barOf(layout, 'B').z).toBeCloseTo(200, 10)
    // The fullest column takes the whole room.
    expect(topOf(layout, '0')).toBeCloseTo(0, 10)
    expect(barOf(layout, '5').z + barOf(layout, '5').length / 2).toBeCloseTo(400, 10)
  })

  it('lays each band edge to edge on the bars at its ends', () => {
    expect(bandOf(layout, 'SB')).toMatchObject({ width: 272, back: false })
    expect(bandOf(layout, 'SB').from.x).toBeCloseTo(THICK, 10)
    expect(bandOf(layout, 'SB').from.z).toBeCloseTo(24 + 136, 10)
    expect(bandOf(layout, 'SB').to.x).toBeCloseTo(220 - THICK / 2, 10)
    expect(bandOf(layout, 'SB').to.z).toBeCloseTo(30 + 136, 10)
    expect(bandOf(layout, 'OB').to.z).toBeCloseTo(30 + 272 + 34, 10)
    expect(bandOf(layout, 'B5').from.z).toBeCloseTo(30 + 340 - 8.5, 10)
  })

  it('answers the same for the same drawing, and leaves what it was given as it was', () => {
    const frozen = { bars: Object.freeze(budgetBars.map((b) => Object.freeze({ ...b }))), bands: Object.freeze(budgetBands.map((b) => Object.freeze({ ...b }))), along: 440, across: 400 }
    expect(sankeyLayout(frozen)).toEqual(layout)
  })

  it('changes nothing when it lays out what it laid out', () => {
    const input = { bars: budgetBars, bands: budgetBands, along: 440, across: 400 }
    expect(sankeyLayout(again(input, layout))).toEqual(layout)
  })
})

describe('a ring', () => {
  it('sends the band of the smallest amount back', () => {
    const { back, taken, column } = sankeyColumns(bars('a', 'b', 'c'), [band('ab', 10), band('bc', 5), band('ca', 8)])
    expect([...back]).toEqual(['bc'])
    expect(taken).toEqual(['bc'])
    expect(Object.fromEntries(column)).toEqual({ c: 0, a: 1, b: 2 })
  })

  it('of equal amounts sends the band made last back', () => {
    expect(sankeyColumns(bars('a', 'b', 'c'), [band('ab', 7), band('bc', 7), band('ca', 7)]).taken).toEqual(['ca'])
    expect(sankeyColumns(bars('a', 'b', 'c'), [band('ca', 7), band('ab', 7), band('bc', 7)]).taken).toEqual(['bc'])
  })

  it('in which every bar is fed is walked from the bar made first, and every bar has a column', () => {
    // Two rings share the band from a to b, the smallest of the first ring but not of the second.
    const bands = [band('ab', 2), band('ba', 3), band('bc', 1), band('ca', 5)]
    const walked = sankeyColumns(bars('a', 'b', 'c'), bands)
    expect(walked.taken).toEqual(['ab'])
    expect(Object.fromEntries(walked.column)).toEqual({ b: 0, a: 2, c: 1 })
  })

  it('keeps a marked band as the return when an amount changes', () => {
    const marked = (amount: number) => [band('ab', 10), band('bc', amount, { back: true }), band('ca', 8)]
    for (const amount of [5, 50]) {
      const { back, taken } = sankeyColumns(bars('a', 'b', 'c'), marked(amount))
      expect([...back]).toEqual(['bc'])
      expect(taken).toEqual([])
    }
  })

  it('beside a ring is taken too: each ring gives one band back', () => {
    const { taken } = sankeyColumns(bars('a', 'b', 'c', 'd'), [band('ab', 4), band('ba', 3), band('cd', 1), band('dc', 2)])
    expect(taken).toEqual(['ba', 'cd'])
  })

  it('counts the band that goes back on both bars and gives it the top slot on each', () => {
    // b and c feed each other; the smaller of the two goes back.
    const layout = laid(bars('a', 'b', 'c', 'd'), [band('ab', 10), band('bc', 10), band('cd', 6), band('cb', 4)])
    expect(bandOf(layout, 'cb').back).toBe(true)
    expect(barOf(layout, 'b')).toMatchObject({ in: 14, out: 10 })
    expect(barOf(layout, 'c')).toMatchObject({ in: 10, out: 10 })
    expect(barOf(layout, 'b').length).toBeCloseTo(14 * layout.scale!, 10)
    const width = bandOf(layout, 'cb').width
    // It leaves c above the band to d, though it was made after it, and reaches b above the band from a.
    expect(bandOf(layout, 'cb').from.z).toBeCloseTo(topOf(layout, 'c') + width / 2, 10)
    expect(bandOf(layout, 'cd').from.z).toBeCloseTo(topOf(layout, 'c') + width + bandOf(layout, 'cd').width / 2, 10)
    expect(bandOf(layout, 'cb').to.z).toBeCloseTo(topOf(layout, 'b') + width / 2, 10)
    expect(bandOf(layout, 'ab').to.z).toBeCloseTo(topOf(layout, 'b') + width + bandOf(layout, 'ab').width / 2, 10)
    // It runs against the flow: from the east edge of c to the west edge of b.
    expect(bandOf(layout, 'cb').from.x).toBeGreaterThan(bandOf(layout, 'cb').to.x)
  })

  it('stands still when its own answer is laid out again', () => {
    const input = { bars: bars('a', 'b', 'c', 'd'), bands: [band('ab', 10), band('bc', 10), band('cd', 6), band('cb', 4)], along: 440, across: 400 }
    const first = sankeyLayout(input)
    const second = sankeyLayout(again(input, first))
    expect(second).toEqual({ ...first, taken: [] })
  })
})

describe('the column of a bar', () => {
  const chain = [band('ab', 5), band('bc', 5), band('ad', 5)]

  it('is one more than the farthest of its feeders, and a bar that feeds nothing stands in the last', () => {
    expect(Object.fromEntries(sankeyColumns(bars('a', 'b', 'c', 'd'), chain).column)).toEqual({ a: 0, b: 1, c: 2, d: 2 })
  })

  it('is the one set by hand while that is right of its feeders', () => {
    const { column, notKept } = sankeyColumns([bar('a'), bar('b', { column: 3 }), bar('c'), bar('d', { column: 1 })], chain)
    expect(Object.fromEntries(column)).toEqual({ a: 0, b: 3, c: 4, d: 1 })
    expect(notKept).toEqual([])
  })

  it('is its own again, with a note, where the one set by hand is not right of its feeders', () => {
    const { column, notKept } = sankeyColumns([bar('a'), bar('b'), bar('c', { column: 1 }), bar('d')], chain)
    expect(Object.fromEntries(column)).toEqual({ a: 0, b: 1, c: 2, d: 2 })
    expect(notKept).toEqual(['c'])
  })

  it.each([-1, 1.5, 64, Number.NaN])('is its own, with a note, where %s was set by hand', (column) => {
    const answer = sankeyColumns([bar('a'), bar('b', { column }), bar('c'), bar('d')], chain)
    expect(Object.fromEntries(answer.column)).toEqual({ a: 0, b: 1, c: 2, d: 2 })
    expect(answer.notKept).toEqual(['b'])
  })

  it('is 0 for a bar that no band touches', () => {
    expect(sankeyColumns(bars('a', 'b', 'x'), [band('ab', 5)]).column.get('x')).toBe(0)
  })

  it('is the last for every bar past the 64 columns, with a note', () => {
    const ids = Array.from({ length: 66 }, (_, i) => `n${i}`)
    const links = ids.slice(1).map((to, i) => ({ id: `e${i}`, from: ids[i], to, amount: 1 }))
    const { column, pastLast } = sankeyColumns(ids.map((id) => bar(id)), links)
    expect(column.get('n63')).toBe(RULES.columns - 1)
    expect(column.get('n64')).toBe(RULES.columns - 1)
    expect(column.get('n65')).toBe(RULES.columns - 1)
    expect(pastLast).toEqual(['n64', 'n65'])
    expectSound(sankeyLayout({ bars: ids.map((id) => bar(id)), bands: links, along: 4000, across: 400 }))
  })
})

describe('the order in a column', () => {
  const fan = [band('ab', 5), band('ac', 5), band('ad', 5)]
  const order = (layout: SankeyLayout, ...ids: string[]) => [...ids].sort((p, q) => barOf(layout, p).z - barOf(layout, q).z)

  it('is the order made where no bar stands anywhere yet', () => {
    expect(order(laid(bars('a', 'd', 'c', 'b'), fan), 'b', 'c', 'd')).toEqual(['d', 'c', 'b'])
  })

  it('is the order in which the bars stand', () => {
    const standing = [bar('a'), bar('b', { stands: 300 }), bar('c', { stands: -20 }), bar('d', { stands: 10 })]
    expect(order(laid(standing, fan), 'b', 'c', 'd')).toEqual(['c', 'd', 'b'])
  })

  it('is the order made for bars that stand at one place, and a bar that stands nowhere comes last', () => {
    const standing = [bar('a'), bar('b'), bar('c', { stands: 7 }), bar('d', { stands: 7 })]
    expect(order(laid(standing, fan), 'b', 'c', 'd')).toEqual(['c', 'd', 'b'])
  })
})

describe('the slots on a bar', () => {
  it('follow where the far ends stand, topmost first', () => {
    const standing = [bar('a'), bar('b', { stands: 3 }), bar('c', { stands: 2 }), bar('d', { stands: 1 })]
    const layout = laid(standing, [band('ab', 5), band('ac', 5), band('ad', 5)])
    const from = (id: string) => bandOf(layout, id).from.z
    expect(from('ad')).toBeLessThan(from('ac'))
    expect(from('ac')).toBeLessThan(from('ab'))
  })

  it('keep the order made for two bands to the same bar', () => {
    const two = (first: string, second: string) =>
      laid(bars('a', 'b'), [{ id: first, from: 'a', to: 'b', amount: 3 }, { id: second, from: 'a', to: 'b', amount: 7 }])
    const layout = two('p', 'q')
    expect(bandOf(layout, 'p').from.z).toBeLessThan(bandOf(layout, 'q').from.z)
    expect(bandOf(layout, 'p').to.z).toBeLessThan(bandOf(layout, 'q').to.z)
    const turned = two('q', 'p')
    expect(bandOf(turned, 'q').from.z).toBeLessThan(bandOf(turned, 'p').from.z)
  })

  it('leave the bare part of a bar in one piece at its bottom', () => {
    // Ten come into b and four go on.
    const layout = laid(bars('a', 'b', 'c'), [band('ab', 10), band('bc', 4)])
    const width = bandOf(layout, 'bc').width
    expect(width).toBeCloseTo(4 * layout.scale!, 10)
    expect(bandOf(layout, 'bc').from.z).toBeCloseTo(topOf(layout, 'b') + width / 2, 10)
    expect(barOf(layout, 'b').length - width).toBeCloseTo(6 * layout.scale!, 10)
  })

  it('give an amount of nought no room, and it keeps its place in the order', () => {
    const layout = laid(bars('a', 'b', 'c', 'd'), [band('ab', 5), band('ac', 0), band('ad', 5)])
    const top = topOf(layout, 'a')
    const half = bandOf(layout, 'ab').width
    expect(bandOf(layout, 'ac').width).toBe(0)
    expect(bandOf(layout, 'ab').from.z).toBeCloseTo(top + half / 2, 10)
    expect(bandOf(layout, 'ac').from.z).toBeCloseTo(top + half, 10)
    expect(bandOf(layout, 'ad').from.z).toBeCloseTo(top + half * 1.5, 10)
    expect(columnsOf(layout)).toEqual({ a: 0, b: 1, c: 1, d: 1 })
  })
})

describe('the gap between the bars of a column', () => {
  const gapOf = (across: number, count = 2) => {
    const ids = Array.from({ length: count }, (_, i) => `t${i}`)
    const layout = sankeyLayout({ bars: [bar('s'), ...ids.map((id) => bar(id))], bands: ids.map((to) => ({ id: `s${to}`, from: 's', to, amount: 1 })), along: 440, across })
    return topOf(layout, 't1') - (barOf(layout, 't0').z + barOf(layout, 't0').length / 2)
  }

  it('is 3 percent of the room across', () => {
    expect(gapOf(400)).toBeCloseTo(12, 10)
  })

  it('is never under 8 and never over 24', () => {
    expect(gapOf(100)).toBeCloseTo(RULES.leastGap, 10)
    expect(gapOf(4000)).toBeCloseTo(RULES.mostGap, 10)
  })

  it('shrinks where the gaps of a column would take more than 40 percent of the room', () => {
    // 51 bars: 50 gaps of 12 would be 600 of 400.
    expect(gapOf(400, 51)).toBeCloseTo((400 * RULES.gapsShare) / 50, 10)
  })
})

describe('where nothing flows', () => {
  it('a column of nought is left out of the scale', () => {
    const layout = laid(bars('a', 'b', 'c'), [band('ab', 10), band('bc', 0)])
    expect(layout.scale).toBeCloseTo(40, 10)
    expect(barOf(layout, 'c').length).toBe(RULES.leastBar)
    expectSound(layout)
  })

  it('in any column there is no scale, and every bar is 2 long', () => {
    const layout = laid(bars('a', 'b', 'c'), [band('ab', 0), band('bc', 0)])
    expect(layout.scale).toBeNull()
    expect([...layout.bars.values()].map((place) => place.length)).toEqual([2, 2, 2])
    expect([...layout.bands.values()].map((place) => place.width)).toEqual([0, 0])
    expect(layout.thin).toBe(0)
    expectSound(layout)
  })

  it('through a bar, the bar is 2 long and its 2 and its gap are counted in the room', () => {
    const layout = laid(bars('a', 'b', 'x'), [band('ab', 10), band('ax', 0)])
    // b and x share a column: 400 less a gap of 12 and the 2 of x.
    expect(layout.scale).toBeCloseTo((400 - 12 - 2) / 10, 10)
    expect(barOf(layout, 'x').length).toBe(2)
    expect(topOf(layout, 'x')).toBeCloseTo(barOf(layout, 'b').z + barOf(layout, 'b').length / 2 + 12, 10)
    expect(barOf(layout, 'x').z + 1).toBeCloseTo(400, 10)
  })

  it('an amount that is no number from nought to the most is nought', () => {
    for (const amount of [Number.NaN, -5, Number.POSITIVE_INFINITY, 1e16]) {
      const layout = laid(bars('a', 'b', 'c'), [band('ab', 10), band('ac', amount)])
      expect(bandOf(layout, 'ac').width).toBe(0)
      expect(barOf(layout, 'a').out).toBe(10)
      expectSound(layout)
    }
  })
})

describe('no division by nought', () => {
  it('with nothing at all', () => {
    const layout = laid([], [])
    expect(layout.bars.size).toBe(0)
    expect(layout.scale).toBeNull()
    expectSound(layout)
  })

  it('with one bar and no band', () => {
    const layout = laid(bars('a'), [])
    expect(barOf(layout, 'a')).toEqual({ column: 0, x: THICK / 2, z: 200, length: 2, in: 0, out: 0 })
  })

  it('with one column: bars that only returns touch', () => {
    const layout = laid(bars('a', 'b'), [band('ab', 5, { back: true })])
    expect(columnsOf(layout)).toEqual({ a: 0, b: 0 })
    expectSound(layout)
  })

  it('with a frame of no size', () => {
    const layout = laid(bars('a', 'b', 'c'), [band('ab', 5), band('ac', 5)], { along: 0, across: 0 })
    expectSound(layout)
    expectSound(laid(bars('a', 'b', 'c'), [band('ab', 5), band('ac', 5)], { along: Number.NaN, across: Number.NaN }))
  })

  it('with bars of no thickness, or of none that is a number', () => {
    expectSound(laid([bar('a', { thickness: 0 }), bar('b', { thickness: Number.NaN })], [band('ab', 5)]))
  })

  it('with a column that its gaps and bars of nought fill: its amounts keep a tenth of the room', () => {
    const idle = Array.from({ length: 60 }, (_, i) => `x${i}`)
    const layout = sankeyLayout({ bars: [...bars('a', 'b'), ...idle.map((id) => bar(id))], bands: [band('ab', 10), ...idle.map((to) => ({ id: `a${to}`, from: 'a', to, amount: 0 }))], along: 440, across: 80 })
    expect(layout.scale).toBeCloseTo((80 * RULES.leastRoomShare) / 10, 10)
    expectSound(layout)
  })
})

describe('what the layout leaves out', () => {
  it('is a band of a bar that is not there, a band from a bar to itself and a second band of one id', () => {
    const layout = laid(bars('a', 'b'), [band('ab', 5), band('az', 5), band('aa', 5), { id: 'ab', from: 'b', to: 'a', amount: 9 }])
    expect(layout.leftOut).toEqual(['az', 'aa', 'ab'])
    expect([...layout.bands.keys()]).toEqual(['ab'])
    expect(barOf(layout, 'a')).toMatchObject({ in: 0, out: 5 })
  })

  it('is the second bar of one id', () => {
    const layout = laid([bar('a'), bar('b'), bar('a', { column: 9 })], [band('ab', 5)])
    expect(columnsOf(layout)).toEqual({ a: 0, b: 1 })
  })

  it('never reads an id as a key of an object', () => {
    const layout = laid([bar('__proto__'), bar('constructor')], [{ id: 'toString', from: '__proto__', to: 'constructor', amount: 5 }])
    expect(columnsOf(layout)).toEqual({ ['__proto__']: 0, constructor: 1 })
    expect(bandOf(layout, 'toString').width).toBeCloseTo(400, 10)
  })
})

describe('one huge amount beside tiny ones', () => {
  it('keeps one scale, and says how many bands are thinner than 1', () => {
    const layout = laid(bars('a', 'b', 'c', 'd'), [band('ab', 1e15), band('ac', 1), band('ad', 1e-3)])
    expect(layout.thin).toBe(2)
    expect(bandOf(layout, 'ac').width / bandOf(layout, 'ab').width).toBeCloseTo(1e-15, 20)
    // A bar is never under 2 long, so that it is seen.
    expect(barOf(layout, 'd').length).toBe(RULES.leastBar)
    expectSound(layout)
  })
})

describe('a large Sankey', () => {
  it('of 2,000 bands in 12 columns stands whole', () => {
    const columns = 12
    const each = 40
    const ids = Array.from({ length: columns * each }, (_, i) => `n${i}`)
    const links: SankeyBandIn[] = []
    for (let i = 0; links.length < 2000; i++) {
      const column = i % (columns - 1)
      links.push({ id: `e${i}`, from: ids[column * each + ((i * 7) % each)], to: ids[(column + 1) * each + ((i * 13) % each)], amount: 1 + (i % 9) })
    }
    const layout = sankeyLayout({ bars: ids.map((id) => bar(id)), bands: links, along: 2640, across: 900 })
    expect(layout.bands.size).toBe(2000)
    expect(layout.taken).toEqual([])
    expectSound(layout)
    // Every band lies within its two bars.
    for (const [id, place] of layout.bands) {
      const link = links.find((l) => l.id === id)!
      for (const [end, slot] of [[link.from, place.from], [link.to, place.to]] as const) {
        expect(slot.z - place.width / 2).toBeGreaterThanOrEqual(topOf(layout, end) - 1e-9)
        expect(slot.z + place.width / 2).toBeLessThanOrEqual(topOf(layout, end) + barOf(layout, end).length + 1e-9)
      }
    }
  })

  it('of 4,000 bars in one line does not run out of stack', () => {
    const ids = Array.from({ length: 4000 }, (_, i) => `n${i}`)
    const links = ids.slice(1).map((to, i) => ({ id: `e${i}`, from: ids[i], to, amount: 1 }))
    // The last bar feeds the first: one ring through all of them.
    links.push({ id: 'round', from: ids[3999], to: ids[0], amount: 0.5 })
    const layout = sankeyLayout({ bars: ids.map((id) => bar(id)), bands: links, along: 40000, across: 400 })
    expect(layout.taken).toEqual(['round'])
    expect(layout.pastLast).toHaveLength(4000 - RULES.columns)
    expectSound(layout)
  })
})
