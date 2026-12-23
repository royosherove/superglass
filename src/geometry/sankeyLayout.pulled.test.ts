import { describe, expect, it, vi } from 'vitest'
import { SANKEY_LAYOUT_RULES as RULES, sankeyLayout } from './sankeyLayout'
import type { SankeyBandIn, SankeyLayout, SankeyLayoutIn } from './sankeyLayout'
import { dealtPicture } from './testing/sankeyPictures'
import { MADE_SANKEYS, askedOfPicture, columnsOf, slantOf } from './testing/sankeysAsked'

/**
 * The pull of the layout: asked with `pulled`, each bar goes across the flow toward where its bands run level.
 * Asked without it the layout answers as it did before the word was there.
 */

/** Two hundred dealt pictures of 2 to 6 columns, 1 to 4 bars a column and 4 to 26 bands, each as what the layout is asked with. */
const DEALT = Array.from({ length: 200 }, (_, nth) => nth + 1)
const dealt = (seed: number): SankeyLayoutIn => askedOfPicture(dealtPicture(seed, 2 + (seed % 5), 1 + (seed % 4), 4 + (seed % 23)))
const pulled = (input: SankeyLayoutIn): SankeyLayout => sankeyLayout({ ...input, pulled: true })

const THICK = 16
const bars = (...ids: string[]) => ids.map((id) => ({ id, thickness: THICK }))
const band = (id: string, amount: number, more: Partial<SankeyBandIn> = {}): SankeyBandIn => ({ id, from: id[0], to: id[1], amount, ...more })
const framed = (barsIn: SankeyLayoutIn['bars'], bandsIn: SankeyBandIn[], frame: Partial<SankeyLayoutIn> = {}): SankeyLayoutIn => ({ bars: barsIn, bands: bandsIn, along: 440, across: 400, ...frame })

const topOf = (layout: SankeyLayout, id: string) => layout.bars.get(id)!.z - layout.bars.get(id)!.length / 2
const acrossOf = (layout: SankeyLayout) => [...layout.bars].map(([id, place]) => [id, place.z])

/** Every number the layout answers. */
function numbersOf(layout: SankeyLayout): number[] {
  const all = [layout.scale ?? 0, layout.thin, ...(layout.evenly?.values() ?? [])]
  for (const place of layout.bars.values()) all.push(place.column, place.x, place.z, place.length, place.in, place.out)
  for (const place of layout.bands.values()) all.push(place.width, place.from.x, place.from.z, place.to.x, place.to.z)
  return all
}
const expectSound = (layout: SankeyLayout) => expect(numbersOf(layout).filter((n) => !Number.isFinite(n))).toEqual([])

/** What a layout answers but the places across the flow: of the bars, of the bands, and the rest. */
const butAcross = (layout: SankeyLayout) => ({
  bars: [...layout.bars].map(([id, { z: _, ...rest }]) => [id, rest]),
  bands: [...layout.bands].map(([id, place]) => [id, place.width, place.back, place.from.x, place.to.x]),
  scale: layout.scale,
  thin: layout.thin,
  notes: [layout.taken, layout.notKept, layout.pastLast, layout.leftOut],
})

/** An answer written out key by key, in the order of its keys. */
const written = (layout: SankeyLayout): string =>
  JSON.stringify([
    Object.keys(layout),
    [...layout.bars].map(([id, place]) => [id, Object.entries(place)]),
    [...layout.bands].map(([id, place]) => [id, Object.entries(place).map(([key, value]) => [key, typeof value === 'object' ? Object.entries(value) : value])]),
    layout.scale,
    layout.thin,
    layout.taken,
    layout.notKept,
    layout.pastLast,
    layout.leftOut,
  ])

/** A mark of 32 bits of a text, carried on from the mark of the texts before it. */
function markOf(text: string, mark: number): number {
  for (let i = 0; i < text.length; i++) mark = Math.imul(mark ^ text.charCodeAt(i), 0x01000193) >>> 0
  return mark
}

/** The same drawing again, each bar standing where the layout put it and each return marked. */
function again(input: SankeyLayoutIn, layout: SankeyLayout): SankeyLayoutIn {
  return {
    ...input,
    bars: input.bars.map((b) => ({ ...b, stands: layout.bars.get(b.id)!.z })),
    bands: input.bands.map((b) => (layout.bands.get(b.id)!.back ? { ...b, back: true } : b)),
  }
}

/** On each side of each bar the bands hang edge to edge from the top of the bar, the returns first. */
function expectHungFromTheTop(input: SankeyLayoutIn, layout: SankeyLayout): void {
  for (const [id] of layout.bars) {
    for (const side of ['from', 'to'] as const) {
      const hung = input.bands.flatMap((b) => (b[side] === id && layout.bands.has(b.id) ? [layout.bands.get(b.id)!] : [])).sort((a, b) => a[side].z - b[side].z)
      let at = topOf(layout, id)
      let forward = false
      for (const place of hung) {
        expect(place[side].z - place.width / 2).toBeCloseTo(at, 6)
        if (place.width > 0) expect(place.back && forward).toBe(false)
        forward ||= !place.back && place.width > 0
        at += place.width
      }
    }
  }
}

/** A Sankey of so many bands in 12 columns, each band from a bar of one column to a bar of the next. */
function layered(count: number): SankeyLayoutIn {
  const columns = 12
  const each = Math.round(count / 50)
  const ids = Array.from({ length: columns * each }, (_, i) => `n${i}`)
  const bands: SankeyBandIn[] = []
  for (let i = 0; i < count; i++) {
    const column = i % (columns - 1)
    bands.push({ id: `e${i}`, from: ids[column * each + ((i * 7) % each)], to: ids[(column + 1) * each + ((i * 13) % each)], amount: 1 + (i % 9) })
  }
  return { bars: ids.map((id) => ({ id, thickness: THICK })), bands, along: 2640, across: 900 }
}

/** How often the layout reads a value of what it is given, and how often one of its sorts compares two things. */
function workOf(input: SankeyLayoutIn): number {
  let work = 0
  const counted = <T extends object>(item: T): T =>
    new Proxy(item, {
      get(target, key, receiver) {
        work++
        return Reflect.get(target, key, receiver)
      },
    })
  const sort = Array.prototype.sort
  const spy = vi.spyOn(Array.prototype, 'sort').mockImplementation(function (this: unknown[], compare) {
    const countedCompare = (a: unknown, b: unknown) => {
      work++
      return compare!(a, b)
    }
    return sort.call(this, countedCompare)
  })
  try {
    sankeyLayout({ ...input, bars: input.bars.map(counted), bands: input.bands.map(counted) })
  } finally {
    spy.mockRestore()
  }
  return work
}

describe('asked without the word', () => {
  it('answers the very keys and numbers that it answered before the word was there, over 200 dealt pictures', () => {
    let mark = 0x811c9dc5
    for (const seed of DEALT) mark = markOf(written(sankeyLayout(dealt(seed))), mark)
    // Written down before the pull was built: the mark of the 200 answers, and numbers of three of them.
    expect(mark).toBe(4128602279)
    const seventh = sankeyLayout(dealt(7))
    expect(seventh.scale).toBe(17.523809523809526)
    expect(seventh.bars.get('c3b3')).toMatchObject({ z: 412.69047619047615, length: 140.1904761904762 })
    expect(seventh.bands.get('dealt10')).toMatchObject({ from: { z: 491.23809523809524 }, to: { z: 474.0238095238095 } })
    expect(sankeyLayout(dealt(58)).bands.get('dealt15')).toMatchObject({ from: { z: 451 }, to: { z: 175.5 } })
    expect(sankeyLayout(dealt(173)).bars.get('c4b1')).toMatchObject({ z: 431.75, length: 136.5 })
    expect(sankeyLayout(dealt(173)).bands.get('dealt15')).toMatchObject({ from: { z: 309.75 }, to: { z: 238.625 } })
  })

  it('answers the same with the word said false, and no key more', () => {
    for (const seed of DEALT.slice(0, 20)) expect(written(sankeyLayout({ ...dealt(seed), pulled: false }))).toBe(written(sankeyLayout(dealt(seed))))
    expect(Object.keys(sankeyLayout(dealt(7)))).not.toContain('evenly')
  })
})

describe('asked to pull', () => {
  it.each(MADE_SANKEYS)('lays %s with a smaller slant than the even stack', (_, asked) => {
    expect(slantOf(asked.bands, pulled(asked))).toBeLessThan(slantOf(asked.bands, sankeyLayout(asked)) * 0.9)
  })

  it('stands two small sources beside the part of the long bar that they feed', () => {
    const [, asked] = MADE_SANKEYS[0]
    const layout = pulled(asked)
    expect(topOf(layout, 'Well')).toBeCloseTo(topOf(layout, 'Tank'), 6)
    expect(topOf(sankeyLayout(asked), 'Well') - topOf(sankeyLayout(asked), 'Tank')).toBeGreaterThan(100)
  })

  it('never lays a dealt picture with a larger slant than the even stack, and most that are no chain with a smaller', () => {
    let smaller = 0
    let noChain = 0
    for (const seed of DEALT) {
      const asked = dealt(seed)
      const after = slantOf(asked.bands, pulled(asked))
      const before = slantOf(asked.bands, sankeyLayout(asked))
      expect(after).toBeLessThanOrEqual(before + 1e-6)
      if (after < before * 0.99) smaller++
      if (columnsOf(sankeyLayout(asked)).some((column) => column.length > 1)) noChain++
    }
    expect(noChain).toBeGreaterThan(100)
    expect(smaller).toBeGreaterThan(noChain * 0.6)
  })

  it('moves nothing but places across the flow, and the bands still hang from the top of their bars', () => {
    for (const asked of [...MADE_SANKEYS.map(([, made]) => made), ...DEALT.map(dealt)]) {
      const layout = pulled(asked)
      expect(butAcross(layout)).toEqual(butAcross(sankeyLayout(asked)))
      expectHungFromTheTop(asked, layout)
    }
  })

  it('keeps the order of every column', () => {
    for (const seed of DEALT) expect(columnsOf(pulled(dealt(seed)))).toEqual(columnsOf(sankeyLayout(dealt(seed))))
  })

  it('keeps the gap of a column between two neighbours and every bar inside the frame', () => {
    for (const asked of [...MADE_SANKEYS.map(([, made]) => made), ...DEALT.map(dealt)]) {
      const layout = pulled(asked)
      const even = sankeyLayout(asked)
      columnsOf(layout).forEach((column) => {
        const gap = column.length > 1 ? topOf(even, column[1]) - topOf(even, column[0]) - even.bars.get(column[0])!.length : 0
        column.forEach((id, place) => {
          const bar = layout.bars.get(id)!
          expect(topOf(layout, id)).toBeGreaterThanOrEqual(-1e-6)
          expect(topOf(layout, id) + bar.length).toBeLessThanOrEqual(asked.across + 1e-6)
          if (place > 0) expect(topOf(layout, id) - topOf(layout, column[place - 1]) - layout.bars.get(column[place - 1])!.length).toBeGreaterThanOrEqual(gap - 1e-6)
        })
      })
    }
  })

  it('leaves a column that is fuller than its room as the even stack lays it', () => {
    // Forty bars of nought beside one that is fed: their least lengths and gaps take more than the room across.
    const crowd = Array.from({ length: 40 }, (_, i) => `x${i}`)
    const asked = framed(bars('a', 'b', 'c', ...crowd), [band('ab', 5), band('ac', 1), ...crowd.map((id) => ({ id: `to${id}`, from: 'a', to: id, amount: 0 }))], { across: 60 })
    const even = sankeyLayout(asked)
    const layout = pulled(asked)
    expect(topOf(even, 'b')).toBeLessThan(0)
    for (const id of ['b', 'c', ...crowd]) expect(layout.bars.get(id)!.z).toBe(even.bars.get(id)!.z)
    expectSound(layout)
  })

  it('pulls no bar that only a return, an amount of nought or no band at all touches', () => {
    // b is fed by a return alone, c by nought, d by nothing; e is fed, in a column of its own beside them.
    const asked = framed(bars('a', 'b', 'c', 'd', 'e', 'f'), [band('ab', 4, { back: true }), band('ac', 0), band('ae', 9), band('ef', 2), band('af', 30)])
    const even = sankeyLayout(asked)
    const layout = pulled(asked)
    for (const id of ['b', 'c', 'd']) expect(layout.bars.get(id)!.z).toBe(even.bars.get(id)!.z)
    expect(slantOf(asked.bands, layout)).toBeLessThan(slantOf(asked.bands, even))
  })

  it('lays every column as the even stack does where nothing pulls', () => {
    const asked = framed(bars('a', 'b', 'c', 'd'), [band('ab', 0), band('ac', 0), band('cd', 3, { back: true }), band('bd', Number.NaN)])
    expect(acrossOf(pulled(asked))).toEqual(acrossOf(sankeyLayout(asked)))
  })

  it('lays a chain, in which every column holds one bar, as the even stack does, to the last number', () => {
    // A funnel: each bar passes on less than it took in. Pulled, its bars would hang from the top of the frame.
    const funnel = framed(bars('a', 'b', 'c', 'd'), [band('ab', 60), band('bc', 35), band('cd', 10)])
    const { evenly, ...answer } = pulled(funnel)
    expect(written(answer)).toBe(written(sankeyLayout(funnel)))
    expect([...evenly!]).toEqual(acrossOf(answer))
  })

  it('pulls a Sankey in which one column alone holds two bars', () => {
    const forked = framed(bars('a', 'b', 'c', 'd'), [band('ab', 60), band('bc', 35), band('bd', 10)])
    expect(slantOf(forked.bands, pulled(forked))).toBeLessThan(slantOf(forked.bands, sankeyLayout(forked)))
  })

  it('says where the even stack lays each bar', () => {
    for (const asked of [MADE_SANKEYS[0][1], dealt(7), dealt(58)]) {
      expect([...pulled(asked).evenly!]).toEqual(acrossOf(sankeyLayout(asked)))
    }
  })

  it('answers its own answer when it is laid again, the same answer twice, and leaves what it was handed as it was', () => {
    for (const asked of [...MADE_SANKEYS.map(([, made]) => made), ...DEALT.slice(0, 60).map(dealt)]) {
      const frozen: SankeyLayoutIn = Object.freeze({ ...asked, pulled: true, bars: Object.freeze(asked.bars.map((b) => Object.freeze({ ...b }))), bands: Object.freeze(asked.bands.map((b) => Object.freeze({ ...b }))) })
      const layout = sankeyLayout(frozen)
      expect(sankeyLayout(frozen)).toEqual(layout)
      const second = sankeyLayout(again(frozen, layout))
      expect(second.taken).toEqual([])
      expect({ ...second, taken: layout.taken }).toEqual(layout)
    }
  })

  it.each([
    ['a frame of no size', framed(bars('a', 'b', 'c'), [band('ab', 3), band('ac', 2)], { along: 0, across: 0 })],
    ['one column', framed(bars('a', 'b', 'c'), [])],
    ['every amount nought', framed(bars('a', 'b', 'c'), [band('ab', 0), band('bc', 0)])],
    ['a huge amount beside a tiny one', framed(bars('a', 'b', 'c', 'd'), [band('ab', 1e15), band('ac', 1e-300), band('bd', 1e-300), band('cd', 5e-324)])],
    ['more columns than there are', { bars: Array.from({ length: 80 }, (_, i) => ({ id: `n${i}`, thickness: THICK })), bands: Array.from({ length: 79 }, (_, i) => ({ id: `e${i}`, from: `n${i}`, to: `n${i + 1}`, amount: 1 + (i % 7) })), along: 2000, across: 300 }],
    ['2,000 bands', layered(2000)],
  ])('answers no number that is not finite for %s', (_, asked) => {
    const layout = pulled(asked)
    expectSound(layout)
    expect(slantOf(asked.bands, layout)).toBeLessThanOrEqual(slantOf(asked.bands, sankeyLayout(asked)))
  })

  it('is about twice the work for twice the bands, in a fixed number of rounds', () => {
    const work = workOf({ ...layered(2000), pulled: true })
    const even = workOf(layered(2000))
    expect(work).toBeGreaterThan(even)
    expect(workOf({ ...layered(4000), pulled: true }) / work).toBeLessThan(2.5)
    // The slots are stacked once for the even stack, once after each half of a round and once for the answer.
    expect(work).toBeLessThan(even * (2 * RULES.pullRounds + 2))
  })
})

describe('asked to pull about bars that a hand holds', () => {
  /** Two small sources, Well above Spring, feed one long bar. */
  const [, asked] = MADE_SANKEYS[0]
  const heldBy = (by: Record<string, { x: number; z: number }>): SankeyLayout => sankeyLayout({ ...asked, pulled: true, held: () => new Map(Object.entries(by)) })
  const evenOf = (id: string): number => sankeyLayout(asked).bars.get(id)!.z

  it('asks once which bars are held, with the Sankey as the even stack lays it, and pulls as ever where none is', () => {
    const held = vi.fn((_evenly: SankeyLayout) => new Map<string, { x: number; z: number }>())
    const layout = sankeyLayout({ ...asked, pulled: true, held })
    expect(held).toHaveBeenCalledTimes(1)
    expect(acrossOf(held.mock.calls[0][0])).toEqual(acrossOf(sankeyLayout(asked)))
    expect(written(layout)).toBe(written(pulled(asked)))
  })

  it('answers a held bar at its place of the even stack, and keeps the bars of its column clear of that place and of where it stands', () => {
    const layout = heldBy({ Spring: { x: 0, z: 60 } })
    const spring = layout.bars.get('Spring')!
    expect(spring.z).toBe(evenOf('Spring'))
    const well = layout.bars.get('Well')!
    expect(well.z + well.length / 2).toBeLessThanOrEqual(spring.z - spring.length / 2 - RULES.leastGap + 1e-9)
    // Its band hangs on it: the layout answers the end at the bar's place of the stack.
    const band = layout.bands.get('row1')!
    expect(Math.abs(band.from.z - spring.z)).toBeLessThanOrEqual(spring.length / 2)
  })

  it('pulls the bar that a held bar feeds toward where the held bar stands', () => {
    const [low, high] = [heldBy({ Well: { x: 0, z: 0.5 }, Spring: { x: 0, z: 40 } }), heldBy({ Well: { x: 0, z: 0.5 }, Spring: { x: 0, z: -40 } })]
    expect(low.bars.get('Tank')!.z).toBeGreaterThanOrEqual(high.bars.get('Tank')!.z)
    expect(slantOf(asked.bands, low)).toBeLessThanOrEqual(slantOf(asked.bands, sankeyLayout(asked)))
  })

  it('leaves a column as the even stack where a bar of another column is held in its line', () => {
    const pitch = sankeyLayout(asked).bars.get('Tank')!.x - sankeyLayout(asked).bars.get('Spring')!.x
    const layout = heldBy({ Spring: { x: 2 * pitch, z: -500 } })
    for (const id of ['Baths', 'Kitchen', 'Garden', 'Laundry', 'Trough', 'Fountain']) expect([id, layout.bars.get(id)!.z]).toEqual([id, evenOf(id)])
  })

  it('still lays a chain as the even stack', () => {
    const funnel = framed(bars('a', 'b', 'c'), [band('ab', 60), band('bc', 35)])
    expect(acrossOf(sankeyLayout({ ...funnel, pulled: true, held: () => new Map([['b', { x: 0, z: 50 }]]) }))).toEqual(acrossOf(sankeyLayout(funnel)))
  })
})
