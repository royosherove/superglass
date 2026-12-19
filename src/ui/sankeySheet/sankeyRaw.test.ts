import { describe, expect, it } from 'vitest'
import { dice } from '../../docTabs/testing'
import { createDocument, createEdge } from '../../model/defaults'
import { patchedSankey, withSankey } from '../../model/sankey'
import { SANKEY_TABLE_LIMITS } from '../../model/sankeyTable'
import { BUDGET, budget, withSankeyOf } from '../../model/testing/sankeys'
import type { Link } from '../../model/testing/sankeys'
import type { ArchDocument } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { changes, othersGone, rawOf, rawPlan, readRaw } from './sankeyRaw'
import type { RawTable } from './sankeyRaw'
import { rawSaid } from './words'

/*
 * The whole Sankey as a text, what the one reader makes of a typed text, and what Apply would do: pure, no
 * window. Every name and amount here is made up.
 */

const ABOUT = { of: 'bar', id: 'Budget' } as const

/** The text of the raw view of a drawing, where its Sankey fits a table. */
const textOf = (doc: ArchDocument, bar = 'Budget'): string | undefined => rawOf(doc, { of: 'bar', id: bar })?.own?.text

const inDollars = (): ArchDocument => {
  const doc = budget()
  return withSankey(doc, patchedSankey(doc, 'sk1', { unit: '$' })!)
}

const table = (rows: ReadonlyArray<readonly [string, string, number]>, unit?: string): RawTable => ({ rows: rows.map(([from, to, value]) => ({ from, to, value })), ...(unit !== undefined && { unit }) })

/** A text of code points, so that no hostile mark stands in this file. */
const marks = (...codes: number[]): string => String.fromCodePoint(...codes)

describe('the whole Sankey as a text', () => {
  it('is a heading and a row a band between commas, in the order of the picture, the unit beside every amount', () => {
    const lines = textOf(inDollars())!.split('\n')
    expect(lines[0]).toBe('From, To, Amount')
    expect(lines).toHaveLength(1 + BUDGET.length)
    expect(lines).toContain('Salary, Budget, $80')
    // The bands of a bar stand together, under the bars of the column before it.
    expect(lines.indexOf('Salary, Budget, $80')).toBeLessThan(lines.indexOf('Budget, Rent, $30'))
  })

  it('is of the whole Sankey whichever bar or band the options are about', () => {
    const doc = inDollars()
    expect(rawOf(doc, { of: 'band', id: 'e-Salary-Budget' })?.own?.text).toBe(textOf(doc))
    expect(textOf(doc, 'Rent')).toBe(textOf(doc))
  })

  it('is none of a shape that is no bar', () => {
    expect(rawOf(createDocument('Empty'), ABOUT)).toBeNull()
  })

  it.each([
    ['two bars wear one name', (doc: ArchDocument) => void (doc.nodes.Rent.label = 'Food')],
    ['two bars differ in capitals alone', (doc: ArchDocument) => void (doc.nodes.Rent.label = 'FOOD')],
    ['a bar has no name', (doc: ArchDocument) => void (doc.nodes.Rent.label = '')],
    ['a name holds a mark that a table does not keep', (doc: ArchDocument) => void (doc.nodes.Rent.label = `Re${marks(7)}nt`)],
    ['two bands lead from one bar to the same bar', (doc: ArchDocument) => void (doc.edges.second = { ...doc.edges['e-Budget-Rent'], id: 'second' })],
  ])('is not offered where %s: such a table would not read back to the Sankey', (_, spoil) => {
    const doc = budget()
    spoil(doc)
    expect(rawOf(doc, ABOUT)).toEqual({ sankey: 'sk1', own: null })
  })

  it('reads back to the same Sankey for 500 Sankeys made by chance, and Apply would change nothing', () => {
    const NAMES = ['Intake', 'Sorting, first pass', 'Review; legal', 'The "big" queue', '2024', 'a -> b', 'Totals of May', 'From', 'Amount', '| pipe |', '12 TWh', 'Ünïcode ✓', '$', 'x'.repeat(60), 'sankey', '-5', '1e3', 'constructor', '__proto__', 'toString']
    const UNITS = [undefined, '$', 'TWh', '%', 'people a day']
    for (let seed = 1; seed <= 500; seed += 1) {
      const roll = dice(seed)
      const first = roll(NAMES.length)
      const names = [...NAMES.slice(first), ...NAMES.slice(0, first)].filter(() => roll(3) > 0).slice(0, 2 + roll(9))
      if (names.length < 2) continue
      const links: Link[] = []
      for (let from = 0; from < names.length - 1; from += 1) {
        for (let to = from + 1; to < names.length; to += 1) if (to === from + 1 || roll(4) === 0) links.push([names[from], names[to], roll(5) === 0 ? roll(1000) / 8 : 1 + roll(5000)])
      }
      // A bar by an id of its own: the names are its label alone.
      const idOf = (name: string): string => `bar${names.indexOf(name)}`
      const doc = withSankeyOf(createDocument(`By chance ${seed}`), links.map(([from, to, value]): Link => [idOf(from), idOf(to), value]))
      for (const name of names) doc.nodes[idOf(name)].label = name
      const unit = UNITS[roll(UNITS.length)]
      const drawn = unit === undefined ? doc : withSankey(doc, patchedSankey(doc, 'sk1', { unit })!)
      const own = rawOf(drawn, { of: 'bar', id: idOf(names[0]) })?.own
      expect(own, `seed ${seed}`).toBeTruthy()
      const read = readRaw(own!.text)
      expect(read.is, `seed ${seed}`).toBe('table')
      if (read.is !== 'table') continue
      const said = read.table.rows.map((row) => `${row.from} > ${row.to} = ${row.value}`).sort()
      expect(said, `seed ${seed}`).toEqual(links.map(([from, to, value]) => `${from} > ${to} = ${value}`).sort())
      expect(read.table.rows, `seed ${seed}`).toEqual(own!.table.rows)
      expect(read.table.unit, `seed ${seed}`).toBe(own!.table.unit)
      expect(changes(rawPlan(own!.table, read.table)), `seed ${seed}`).toBe(false)
    }
  })
})

describe('a typed text, read by the one reader', () => {
  it('is a table where every line reads: rows between commas, between tabs, under any heading the reader knows', () => {
    expect(readRaw('From, To, Amount\nRent, Bills, 40\nRent, Heat, 12')).toEqual({ is: 'table', table: table([['Rent', 'Bills', 40], ['Rent', 'Heat', 12]]), totals: [] })
    expect(readRaw('Rent\tBills\t40\nRent\tHeat\t12')).toMatchObject({ is: 'table', table: table([['Rent', 'Bills', 40], ['Rent', 'Heat', 12]]) })
    expect(readRaw('Value, Source, Target\n40, Rent, Bills\n12, Rent, Heat')).toMatchObject({ is: 'table', table: table([['Rent', 'Bills', 40], ['Rent', 'Heat', 12]]) })
  })

  it('takes one row for a table', () => {
    expect(readRaw('From, To, Amount\nRent, Bills, 40')).toMatchObject({ is: 'table', table: table([['Rent', 'Bills', 40]]) })
  })

  it('says the unit that every amount says, and none where two rows differ', () => {
    expect(readRaw('Rent, Bills, 40 TWh\nRent, Heat, 12 TWh')).toMatchObject({ is: 'table', table: { unit: 'TWh' } })
    const mixed = readRaw('Rent, Bills, 40 TWh\nRent, Heat, 12')
    expect(mixed.is === 'table' && mixed.table.unit).toBe(undefined)
  })

  it('names EVERY line that does not read, with why, by its number in the text', () => {
    const text = ['From, To, Amount', 'Rent, Bills, 40', 'Rent, Heat, many', 'Rent, Rent, 3', ', Heat, 3', 'Rent, Water, -4', 'Rent, Gas, 12'].join('\n')
    expect(readRaw(text)).toEqual({
      is: 'faults',
      faults: [
        { line: 3, fault: 'number' },
        { line: 4, fault: 'itself' },
        { line: 5, fault: 'name' },
        { line: 6, fault: 'below' },
      ],
    })
  })

  it('names a line that is no row wherever it stands: first under the heading and last in the text, as between rows', () => {
    const rows = ['Rent, Bills, 40', 'Rent, Heat, 12', 'Rent, Gas, 7']
    const withLineAt = (place: number): string => ['From, To, Amount', ...rows.slice(0, place), 'Pond, Reed', ...rows.slice(place)].join('\n')
    for (const place of [0, 1, 2, 3]) expect(readRaw(withLineAt(place))).toEqual({ is: 'faults', faults: [{ line: place + 2, fault: 'cells' }] })
  })

  it('names the lines of words above and under the rows of a table', () => {
    const text = ['Here are my rows', 'Rent, Bills, 40', 'Rent, Heat, 12', 'Rent, Gas, 7', 'That is all.'].join('\n')
    expect(readRaw(text)).toEqual({
      is: 'faults',
      faults: [
        { line: 1, fault: 'cells' },
        { line: 5, fault: 'cells' },
      ],
    })
  })

  it('is no table where rows stand among lines that the reader cannot tell by their numbers: a text of the most characters', () => {
    const rows = 'Rent, Bills, 40\nRent, Heat, 12\nRent, Gas, 7\n'
    const text = `${rows}${'x'.repeat(SANKEY_TABLE_LIMITS.characters - rows.length)}`
    expect(text).toHaveLength(SANKEY_TABLE_LIMITS.characters)
    expect(readRaw(text)).toEqual({ is: 'outside' })
    expect(rawSaid(readRaw(text), undefined)).toBe('Some lines here are not rows. A row is a from, a to and an amount, like Rent, Bills, 40.')
  })

  it('leaves a row of totals out and says its line', () => {
    expect(readRaw('Rent, Bills, 40\nRent, Heat, 12\nTotal, , 52')).toMatchObject({ is: 'table', totals: [3] })
  })

  it('is no table where nothing reads as a row', () => {
    expect(readRaw('')).toEqual({ is: 'none' })
    expect(readRaw('a sentence without any row')).toEqual({ is: 'none' })
  })

  it('is refused past the bounds of the reader: 2,000 rows, 100,000 characters', () => {
    const rows = (count: number): string => Array.from({ length: count }, (_, at) => `Rent, Bill ${at}, 1`).join('\n')
    expect(readRaw(rows(SANKEY_TABLE_LIMITS.rows)).is).toBe('table')
    expect(readRaw(rows(SANKEY_TABLE_LIMITS.rows + 1))).toEqual({ is: 'rows' })
    expect(readRaw(`Rent, ${'b'.repeat(SANKEY_TABLE_LIMITS.characters)}, 1\nRent, Heat, 2`)).toEqual({ is: 'long' })
  })

  it.each([
    ['a name of 5,000 letters', `Rent, ${'n'.repeat(5000)}, 4\nRent, Heat, 2`],
    ['a turn of the line inside quotes', `Rent, "Bil${marks(0x0a)}ls", 4\nRent, Heat, 2`],
    ['a mark that turns the direction of the letters', `Rent, ${marks(0x202e)}slliB, 4\nRent, Heat, 2`],
    ['an amount of 1e308', 'Rent, Bills, 1e308\nRent, Heat, 2'],
    ['names of what every object has', 'constructor, __proto__, 4\n__proto__, toString, 2\nhasOwnProperty, valueOf, 1'],
    ['nothing but separators', ',,,\n,,,\n;;;\t\t'],
    ['a zero byte and a lone half of a pair', `Rent, B${marks(0)}ills${String.fromCharCode(0xd800)}, 4\nRent, Heat, 2`],
  ])('throws nothing at %s, and what it says holds no word of the text', (_, text) => {
    const read = readRaw(text)
    const said = rawSaid(read, read.is === 'table' ? rawPlan(table([['Rent', 'Heat', 2]]), read.table) : undefined)
    expect(said.length).toBeLessThan(400)
    expect(said).not.toMatch(/slliB|nnnn|constructor|__proto__/)
    if (read.is === 'table') for (const row of read.table.rows) expect(Math.max(row.from.length, row.to.length)).toBeLessThanOrEqual(LIMITS.label)
  })
})

describe('what Apply would do, told from the table of the Sankey and the table typed', () => {
  const was = table([['Salary', 'Budget', 80], ['Other', 'Budget', 20], ['Budget', 'Rent', 30], ['Budget', 'Food', 10]], '$')
  const now = (rows: ReadonlyArray<readonly [string, string, number]>, unit: string | undefined = '$'): RawTable => table(rows, unit)
  const told = (plan: ReturnType<typeof rawPlan>) => ({ names: [...plan.names], added: plan.added, gone: plan.gone, amounts: plan.amounts, unit: plan.unit })
  const NOTHING = { names: [], added: { bars: 0, bands: 0 }, gone: { bars: 0, bands: 0 }, amounts: 0, unit: false }

  it('is nothing for the same rows, in any order and with or without the unit', () => {
    const turned = [...was.rows].reverse().map((row): [string, string, number] => [row.from, row.to, row.value])
    expect(told(rawPlan(was, now(turned)))).toEqual(NOTHING)
    expect(changes(rawPlan(was, now(turned)))).toBe(false)
    expect(changes(rawPlan(was, now(turned, undefined)))).toBe(false)
  })

  it('counts the amounts that change, the bands and the bars that come and go', () => {
    const plan = rawPlan(was, now([['Salary', 'Budget', 90], ['Other', 'Budget', 20], ['Budget', 'Rent', 30], ['Budget', 'Travel', 5], ['Budget', 'Fun', 5], ['Salary', 'Rent', 1]]))
    expect(told(plan)).toEqual({ ...NOTHING, added: { bars: 2, bands: 3 }, gone: { bars: 1, bands: 1 }, amounts: 1 })
    expect(changes(plan)).toBe(true)
  })

  it('counts the other connectors of the drawing at the bars that go: no band, and none at a bar that stays or is renamed', () => {
    const doc = budget()
    for (const [id, from, to] of [['a', 'Fun', 'Rent'], ['b', 'Spending', 'Fun'], ['c', 'Rent', 'Food'], ['d', 'Travel', 'Savings']] as const) doc.edges[id] = createEdge({ id, source: from, target: to })
    const own = rawOf(doc, ABOUT)!.own!.table
    const without = (...names: string[]): RawTable => ({ rows: own.rows.filter((row) => !names.includes(row.to)) })
    const gone = (typed: RawTable): number => othersGone(doc, 'sk1', rawPlan(own, typed))
    expect(gone(own)).toBe(0)
    expect(gone(without('Fun'))).toBe(2)
    expect(gone(without('Fun', 'Spending'))).toBe(2)
    expect(gone(without('Fun', 'Travel'))).toBe(3)
    // Travel is typed anew as Trips in its one row: the same bar, and the connector at it stays.
    expect(gone({ rows: own.rows.map((row) => (row.to === 'Travel' ? { ...row, to: 'Trips' } : row)) })).toBe(0)
  })

  it('takes a name typed anew in every row of a bar for the same bar', () => {
    const plan = rawPlan(was, now([['Pay', 'Budget', 80], ['Other', 'Budget', 20], ['Budget', 'Rent', 30], ['Budget', 'Food', 10]]))
    expect(told(plan)).toEqual({ ...NOTHING, names: [['salary', 'Pay']] })
  })

  it('takes a rename with another amount in the same step', () => {
    const plan = rawPlan(was, now([['Salary', 'Household', 85], ['Other', 'Household', 20], ['Household', 'Rent', 30], ['Household', 'Food', 10]]))
    expect(told(plan)).toEqual({ ...NOTHING, names: [['budget', 'Household']], amounts: 1 })
  })

  it('tells two renames apart by the bars that each stands beside', () => {
    const plan = rawPlan(was, now([['Pay', 'Budget', 80], ['Other', 'Budget', 20], ['Budget', 'Home', 30], ['Budget', 'Food', 10]]))
    expect(new Map(plan.names)).toEqual(new Map([['salary', 'Pay'], ['rent', 'Home']]))
    expect(plan.added.bars + plan.gone.bars).toBe(0)
  })

  it('takes no rename where it cannot be told: two names went and came beside the same bars', () => {
    const plan = rawPlan(was, now([['Pay', 'Budget', 80], ['Gifts', 'Budget', 20], ['Budget', 'Rent', 30], ['Budget', 'Food', 10]]))
    expect(told(plan)).toEqual({ ...NOTHING, added: { bars: 2, bands: 2 }, gone: { bars: 2, bands: 2 } })
  })

  it('takes no rename where the new name stands beside other bars', () => {
    const plan = rawPlan(was, now([['Other', 'Budget', 20], ['Budget', 'Rent', 30], ['Budget', 'Food', 10], ['Food', 'Pay', 80]]))
    expect(plan.names.size).toBe(0)
    expect([plan.added.bars, plan.gone.bars]).toEqual([1, 1])
  })

  it('writes a name as it is typed where only its capitals or blanks differ', () => {
    const plan = rawPlan(was, now([['SALARY', 'Budget', 80], ['Other', 'Budget', 20], ['Budget', 'Rent', 30], ['Budget', 'Food', 10]]))
    expect(told(plan)).toEqual({ ...NOTHING, names: [['salary', 'SALARY']] })
  })

  it('changes the unit where every amount says another one, and keeps it where the table says none', () => {
    expect(rawPlan(was, { ...was, unit: 'TWh' }).unit).toBe(true)
    expect(rawPlan(was, { rows: was.rows }).unit).toBe(false)
  })
})

describe('the line under the field', () => {
  const was = table([['Salary', 'Budget', 80], ['Budget', 'Rent', 30]])
  const said = (text: string): string => {
    const read = readRaw(text)
    return rawSaid(read, read.is === 'table' ? rawPlan(was, read.table) : undefined)
  }

  it('says that the rows are those of the Sankey', () => {
    expect(said('Salary, Budget, 80\nBudget, Rent, 30')).toBe('2 rows, the same as the Sankey.')
  })

  it('says what Apply does, each part once and only the parts that happen', () => {
    expect(said('Salary, Budget, 85\nBudget, Rent, 30')).toBe('Reads as 2 rows. Apply changes 1 amount.')
    expect(said('Pay, Budget, 80\nBudget, Rent, 30')).toBe('Reads as 2 rows. Apply renames 1 bar.')
    expect(said('Salary, Budget, 80\nBudget, Food, 10\nBudget, Fun, 5')).toBe('Reads as 3 rows. Apply adds 2 bars and 2 bands and takes away 1 bar and 1 band.')
    expect(said('Salary, Budget, 80 TWh\nBudget, Rent, 30 TWh')).toBe('Reads as 2 rows. Apply changes the unit.')
    expect(said('Salary, Budget, 81\nBudget, Rent, 30\nSalary, Rent, 2')).toBe('Reads as 3 rows. Apply adds 1 band and changes 1 amount.')
  })

  it('says after the bars that go how many other connectors go with them', () => {
    const wide = table([['Salary', 'Budget', 80], ['Other', 'Budget', 20], ['Budget', 'Rent', 30]])
    const line = (over: RawTable, text: string, others: number): string => {
      const read = readRaw(text)
      return rawSaid(read, read.is === 'table' ? rawPlan(over, read.table) : undefined, others)
    }
    expect(line(was, 'Salary, Budget, 80', 0)).toBe('Reads as 1 row. Apply takes away 1 bar and 1 band.')
    expect(line(was, 'Salary, Budget, 80', 1)).toBe('Reads as 1 row. Apply takes away 1 bar and 1 band with 1 other connector at it.')
    expect(line(was, 'Salary, Budget, 81', 4)).toBe('Reads as 1 row. Apply takes away 1 bar and 1 band with 4 other connectors at it and changes 1 amount.')
    expect(line(wide, 'Budget, Rent, 30', 3)).toBe('Reads as 1 row. Apply takes away 2 bars and 2 bands with 3 other connectors at them.')
  })

  it('says a row of totals that is left out', () => {
    expect(said('Salary, Budget, 80\nBudget, Rent, 30\nTotal, , 110')).toBe('2 rows, the same as the Sankey. Line 3 is a total and is left out.')
  })

  it('names the first three lines that do not read, each with why, then how many more, then what a row is', () => {
    expect(said('Salary, Budget, 80\nBudget, Rent, lots')).toBe('Line 2 does not read: no amount. A row is a from, a to and an amount, like Rent, Bills, 40.')
    expect(said('Salary, Budget, 80\nBudget, Rent, 30\nPond, Reed')).toBe('Line 3 does not read: too few cells. A row is a from, a to and an amount, like Rent, Bills, 40.')
    expect(said('Salary, Budget, 80\nBudget, Rent, lots\nRent, Rent, 1\n, Rent, 1\nRent, Heat, -1\nRent, Gas, x')).toBe(
      'Line 2 does not read: no amount. Line 3 does not read: from a bar to itself. Line 4 does not read: no name. And 2 more lines do not read. A row is a from, a to and an amount, like Rent, Bills, 40.',
    )
  })

  it('says a text that is no table, and a table past a bound with the bound', () => {
    expect(said('nothing here')).toBe('This does not read as a table yet. A row is a from, a to and an amount, like Rent, Bills, 40.')
    expect(said(Array.from({ length: 2001 }, (_, at) => `Rent, Bill ${at}, 1`).join('\n'))).toBe('A table is 2,000 rows at the most.')
    expect(said('x'.repeat(100_001))).toBe('A table is 100,000 characters at the most.')
  })
})
