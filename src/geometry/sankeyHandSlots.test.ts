import { describe, expect, it } from 'vitest'
import type { ArchDocument, ID, SankeyHand } from '../model/types'
import { serializeDocument } from '../model/validate'
import { BY_HAND, hundredth } from './sankeyLaid'
import { columnOf, fedOf, pass, recordKept, saidByHand, seeded } from './testing/sankeysByHand'

/**
 * A column of which some bars say by hand the slot of another bar of the column is the same drawing however
 * often it is opened: bars of one length above all, of which each can stand on the slot of each.
 */

type Hand = Record<ID, SankeyHand>

/** What four passes of the opening of a file do that a steady file does not: a pass that writes other bytes than the pass before, a record that changed. */
function unsteady(file: string): string[] {
  const texts = [pass(file)]
  for (let more = 0; more < 3; more++) texts.push(pass(texts[more]))
  const wrong = [2, 3, 4].flatMap((nth) => (texts[nth - 1] === texts[nth - 2] ? [] : [`pass ${nth} writes other bytes`]))
  if (!recordKept(file, texts)) wrong.push('the record changed')
  return wrong
}

/** The entries with which bars of a column say the slot so many places further down, or further up where the number is under nought: the bars by their number from the top. */
function sayingSlots(column: ArchDocument, slots: Readonly<Record<number, number>>): Hand {
  const fed = fedOf(column)
  return Object.fromEntries(Object.entries(slots).map(([nth, by]) => [fed[Number(nth)].id, { z: hundredth(fed[Number(nth) + by].z - fed[Number(nth)].z) }]))
}

/** The two files of a column with entries: every bar by hand where its entry says, and every bar where it is laid. */
const bothWays = (column: ArchDocument, hand: Hand): string[] => [serializeDocument(saidByHand(column, hand)), serializeDocument(saidByHand(column, hand, []))]

describe('bars of one length that say the slot of another bar of their column', () => {
  it.each<[number, Record<number, number>]>([
    [4, { 1: -1, 2: 1 }],
    [4, { 0: 2, 1: -1, 2: 1 }],
    [7, { 1: -1, 2: 1 }],
    [6, { 0: 2, 1: -1, 2: -2, 3: 1, 4: 1 }],
  ])('%i bars in a frame 400 across, the bars by their number so many slots on %j: four passes of the opening write the same bytes', (count, slots) => {
    const column = columnOf(count, 400)
    for (const file of bothWays(column, sayingSlots(column, slots))) expect(unsteady(file)).toEqual([])
  })
})

describe('a column whose looks are used up', () => {
  it('is not read again: it is laid as where no Sankey is ever read again', () => {
    const column = columnOf(4, 400)
    const [file] = bothWays(column, sayingSlots(column, { 1: -1, 2: 1 }))
    const bound: { heldToRead: number; again: number } = BY_HAND
    const { heldToRead, again } = bound
    try {
      bound.heldToRead = 0
      const laid = pass(file)
      bound.again = 0
      expect(pass(file)).toBe(laid)
    } finally {
      Object.assign(bound, { heldToRead, again })
    }
  })

  it.each<[number, Record<number, number>]>([
    [6, { 0: 2, 1: -1, 2: -2, 3: 1, 4: 1 }],
    [12, { 1: 2, 2: -1, 3: 1, 4: 1, 5: -2, 7: 1, 8: 1, 9: -3, 10: -1 }],
  ])('%i bars, so many slots on %j, with fewer looks: laid as a whole reading says, never as a reading during which the looks ran out', (count, slots) => {
    const column = columnOf(count, 400)
    const bound: { heldToRead: number; again: number } = BY_HAND
    const { heldToRead, again } = bound
    const laidWith = (looks: number, readAgain: number): string[] => {
      Object.assign(bound, { heldToRead: looks, again: readAgain })
      return bothWays(column, sayingSlots(column, slots)).map(pass)
    }
    try {
      /** What the two files are laid as after each count of whole readings. */
      const whole = [new Set<string>(), new Set<string>()]
      for (let readAgain = 0; readAgain <= again; readAgain++) laidWith(heldToRead, readAgain).forEach((laid, file) => whole[file].add(laid))
      const cutShort: number[] = []
      for (let looks = 1; looks <= 1500; looks += 3) {
        const first = laidWith(looks, 0)
        if (laidWith(looks, again).some((laid, file) => laid !== first[file] && !whole[file].has(laid))) cutShort.push(looks)
      }
      expect(cutShort).toEqual([])
    } finally {
      Object.assign(bound, { heldToRead, again })
    }
  })
})

describe('a longer column of which some bars stand where no entry says', () => {
  /** A column in a frame 2,000 or 400 across, what a few of its bars say by hand, and where every bar stands across the flow in the file. */
  const FILES: { count: number; across: number; hand: Record<ID, number>; stands: string }[] = [
    {
      count: 20,
      across: 2000,
      hand: { t6: 404.8, t9: -101.2, t14: 50.6, t10: 101.2, t16: -1518 },
      stands: 't0@38.6 t1@139.8 t16@139.8 t2@241 t3@342.2 t4@443.4 t5@544.6 t7@747 t8@848.2 t9@848.2 t6@1050.6 t10@1050.6 t11@1151.8 t12@1253 t13@1354.2 t14@1506 t15@1556.6 t17@1759 t18@1860.2 t19@1961.4',
    },
    {
      count: 15,
      across: 2000,
      hand: { t7: 134.93, t6: 404.8, t4: -134.93 },
      stands: 't0@55.47 t1@55.47 t2@325.33 t3@460.27 t4@595.2 t6@865.07 t9@1000 t7@1134.93 t8@1134.93 t5@1269.86 t10@1404.8 t11@1539.73 t12@1539.74 t13@1809.6 t14@1944.53',
    },
    {
      count: 14,
      across: 2000,
      hand: { t1: -144.57, t3: 144.57 },
      stands: 't8@-747.14 t1@60.29 t2@494 t3@494 t4@638.57 t5@783.14 t6@927.71 t7@1072.29 t9@1361.43 t10@1506 t11@1650.57 t12@1939.71 t13@1939.71 t0@40048.29',
    },
    {
      count: 56,
      across: 400,
      hand: { t20: 7.19, t19: -7.19 },
      stands:
        't1@-373.28 t14@-213.86 t44@-67.72 t0@2.14 t2@9.34 t5@38.12 t6@45.5 t8@56.1 t9@66.9 t10@66.9 t12@88.48 t13@94.3 t17@110.06 t15@117.25 t16@124.45 t18@131.65 t19@131.65 t21@146.04 t20@153.23 t7@153.24 ' +
        't22@160.43 t23@167.62 t24@174.82 t26@182.02 t25@189.2 t27@196.4 t4@217.98 t30@217.99 t31@228.78 t32@231.68 t33@239.57 t34@246.77 t35@253.96 t36@261.16 t55@261.16 t39@282.74 t40@282.75 t41@297.13 t43@311.52 ' +
        't45@325.91 t46@333.1 t47@340.3 t42@347.49 t48@347.49 t49@354.69 t50@361.88 t52@369.08 t51@376.27 t53@383.47 t54@391.52 t3@448.72 t11@541.72 t28@541.72 t29@40199.79 t37@40257.35 t38@40263.55',
    },
  ]

  it.each(FILES)('$count bars in a frame $across across, with the entries $hand: four passes of the opening write the same bytes', ({ count, across, hand, stands }) => {
    const column = columnOf(count, across)
    const nodes = { ...column.nodes }
    for (const [id, z] of stands.split(' ').map((bar) => bar.split('@'))) nodes[id] = { ...nodes[id], position: { ...nodes[id].position, z: Number(z) } }
    const said = Object.fromEntries(Object.entries(hand).map(([id, z]) => [id, { z }]))
    expect(Object.keys(nodes)).toHaveLength(count + 1)
    expect(unsteady(serializeDocument(saidByHand({ ...column, nodes }, said, [])))).toEqual([])
  })
})

describe('every column of 3 to 8 bars of which each bar says nought or whole slots', () => {
  const NEAR = [1, -1]
  const WIDE = [1, -1, 2, -2]

  /** Every way but the empty one to give each of so many bars nought or one of these steps to a slot of the column. */
  function* everyWay(count: number, steps: readonly number[]): Generator<Record<number, number>> {
    for (let code = 1; code < (steps.length + 1) ** count; code++) {
      const slots: Record<number, number> = {}
      let rest = code
      for (let nth = 0; nth < count; nth++, rest = Math.floor(rest / (steps.length + 1))) if (rest % (steps.length + 1) > 0) slots[nth] = steps[(rest % (steps.length + 1)) - 1]
      if (Object.entries(slots).every(([nth, by]) => Number(nth) + by >= 0 && Number(nth) + by < count)) yield slots
    }
  }

  /** The amounts of the bars of a column: all one, or one, one and three in turn. */
  const AMOUNTS = { 'one length': () => 1, 'two lengths': (nth: number) => [1, 1, 3][nth % 3] }
  type Lengths = keyof typeof AMOUNTS

  /** The columns by the count of their bars, their lengths and the steps of a bar, each cut into as many rows as keep a row short. */
  const COLUMNS: [count: number, lengths: Lengths, steps: readonly number[], rows: number][] = [
    [3, 'one length', WIDE, 1],
    [4, 'one length', WIDE, 1],
    [5, 'one length', WIDE, 1],
    [6, 'one length', WIDE, 4],
    [7, 'one length', NEAR, 1],
    [8, 'one length', NEAR, 3],
    [4, 'two lengths', WIDE, 1],
    [5, 'two lengths', WIDE, 1],
  ]

  it('makes 18,470 files, each with its bars where the entries say and where they are laid', () => {
    const files = COLUMNS.map(([count, , steps]) => 2 * [...everyWay(count, steps)].length)
    expect(files).toEqual([52, 286, 1438, 7198, 1942, 5830, 286, 1438])
    expect(files.reduce((sum, count) => sum + count)).toBe(18_470)
  })

  it.each(COLUMNS.flatMap(([count, lengths, steps, rows]) => Array.from({ length: rows }, (_, row): [number, Lengths, readonly number[], number, number] => [count, lengths, steps, row + 1, rows])))(
    '%i bars of %s, steps of %j slots, row %i of %i: four passes of the opening of every file write the same bytes, and the record is kept',
    (count, lengths, steps, row, rows) => {
      const column = columnOf(count, 400, AMOUNTS[lengths])
      const wrong: string[] = []
      let nth = 0
      for (const slots of everyWay(count, steps)) {
        if (nth++ % rows !== row - 1) continue
        for (const file of bothWays(column, sayingSlots(column, slots))) if (unsteady(file).length > 0) wrong.push(JSON.stringify(slots))
      }
      expect(wrong).toEqual([])
    },
  )
})

describe('a column of 12 to 60 bars of one length with 2 to 40 places by hand, most of them whole slots', () => {
  /**
   * The text of a file that follows from a seed. A bar says the slot of a bar up to three places away or of any
   * bar of the column; two neighbours say each other's slots; three say each other's in a ring; a bar says a small
   * step, or a place past the end of the column. The bars stand where their entries say in all, in none or in half.
   */
  function seededColumn(seed: number): string {
    const next = seeded(seed)
    const below = (count: number): number => Math.floor(next() * count)
    const count = 12 + below(49)
    const column = columnOf(count, [80, 400, 2000, 40_000][below(4)])
    const fed = fedOf(column)
    const slots: Record<number, number> = {}
    const other: Hand = {}
    const free = (...bars: number[]): boolean => bars.every((nth) => nth < count && !(nth in slots) && !(fed[nth].id in other))
    for (let entries = 2 + below(39); entries > 0; entries--) {
      const nth = below(count)
      const kind = below(10)
      const to = kind < 4 ? nth + (1 + below(3)) * (below(2) === 0 ? 1 : -1) : below(count)
      if (kind < 6 && free(nth) && to !== nth && to >= 0 && to < count) slots[nth] = to - nth
      else if (kind === 6 && free(nth, nth + 1)) Object.assign(slots, { [nth]: 1, [nth + 1]: -1 })
      else if (kind === 7 && free(nth, nth + 1, nth + 2)) Object.assign(slots, { [nth]: 1, [nth + 1]: 1, [nth + 2]: -2 })
      else if (kind === 8 && free(nth)) other[fed[nth].id] = { z: 3 }
      else if (kind === 9 && free(nth)) other[fed[nth].id] = { z: hundredth(fed[count - 1].z + 20 + below(40) * (fed[nth].length + 9) - fed[nth].z) }
    }
    const hand = { ...sayingSlots(column, slots), ...other }
    return serializeDocument(saidByHand(column, hand, Object.keys(hand).filter(() => seed % 3 === 0 || (seed % 3 === 2 && below(2) === 0))))
  }

  it.each([1, 501, 1001, 1501, 2001, 2501])('500 seeded columns from seed %i: four passes of the opening write the same bytes, and the record is kept', (from) => {
    const wrong: number[] = []
    for (let seed = from; seed < from + 500; seed++) if (unsteady(seededColumn(seed)).length > 0) wrong.push(seed)
    expect(wrong).toEqual([])
  })
})
