import { describe, expect, it } from 'vitest'
import { shareSaid } from '../../commands/defs/sankeyWords'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { sankeyLaid } from '../../geometry/sankeyLaid'
import { band, budget, withSankeyOf } from '../../model/testing/sankeys'
import type { Link } from '../../model/testing/sankeys'
import type { ArchDocument } from '../../model/types'
import { sankeyPickSays } from '../chrome/sankeyPicked'
import { barsHaveSheet, hasSheet, sheetOf } from './rows'
import type { BandLine, SheetLine } from './rows'
import { rowName } from './words'

const bands = (lines: readonly SheetLine[]): BandLine[] => lines.filter((line): line is BandLine => line.kind === 'band')
/** A sheet as a person reads it down: a heading by its side, a row by its name, amount and share. */
const read = (lines: readonly SheetLine[]): string[] => lines.map((line) => (line.kind === 'head' ? line.side : line.kind === 'bar' ? line.name : `${rowName(line.names, line.back)} ${line.value} ${shareSaid(line.value, line.whole)}`))
const bar = (id: string) => ({ of: 'bar', id }) as const
const aBand = (id: string) => ({ of: 'band', id }) as const

describe('the rows of the amounts of a bar', () => {
  it('are, for the budget, what comes in and what goes out, a row a band with its amount and its share of that side, over the sums of the bar', () => {
    const sheet = sheetOf(budget(), bar('Budget'))!
    expect(sheet.sums).toEqual([['Budget']])
    expect(read(sheet.lines)).toEqual([
      'in',
      'Salary 80 80%',
      'Other 20 20%',
      'out',
      'Rent 30 30%',
      'Food 10 10%',
      'Travel 15 15%',
      'Savings 25 25%',
      'Fun 15 15%',
      'Spending 5 5%',
    ])
  })

  it('have no heading over a side that has no band: a first bar only sends on, a last bar only takes in', () => {
    expect(read(sheetOf(budget(), bar('Salary'))!.lines)).toEqual(['out', 'Budget 80 100%'])
    expect(read(sheetOf(budget(), bar('Rent'))!.lines)).toEqual(['in', 'Budget 30 100%'])
  })

  it('go by the id of the band where two bars wear one name', () => {
    const doc = withSankeyOf(createDocument('Twins'), [
      ['Pay', 'a', 60],
      ['Pay', 'b', 40],
    ])
    doc.nodes.a.label = 'Rent'
    doc.nodes.b.label = 'Rent'
    const rows = bands(sheetOf(doc, bar('Pay'))!.lines)
    expect(rows.map((row) => [row.band, rowName(row.names, row.back), row.value])).toEqual([
      ['e-Pay-a', 'Rent', 60],
      ['e-Pay-b', 'Rent', 40],
    ])
    expect(new Set(rows.map((row) => row.key)).size).toBe(2)
  })

  it('say a band that goes back after its name, a bar without a name as a bar, and no share of an amount of nought', () => {
    const doc = withSankeyOf(createDocument('Ring'), [
      ['Make', 'Check', 10],
      ['Make', 'Bin', 0],
    ])
    doc.edges.again = { ...band('sk1', ['Check', 'Make', 4], 'again'), back: true }
    doc.nodes.Bin.label = ' '
    expect(read(sheetOf(doc, bar('Make'))!.lines)).toEqual(['in', 'Check, goes back 4 100%', 'out', 'Check 10 100%', 'A bar 0 null'])
  })

  it('are not there for a plain shape, nor for a shape that the drawing does not hold', () => {
    const doc = budget()
    doc.nodes.plain = createNode({ id: 'plain', layerId: doc.layers[0].id, x: 0, z: 0, label: 'A box' })
    for (const id of ['plain', 'gone', '__proto__', 'e-Salary-Budget']) {
      expect(sheetOf(doc, bar(id)), id).toBeNull()
      expect(hasSheet(doc, bar(id)), id).toBe(false)
    }
    expect(hasSheet(doc, bar('Budget'))).toBe(true)
  })
})

describe('the row of the amount of a band', () => {
  it('is the band by both its bars with the share that the status line says of it, over the sums of both', () => {
    const doc = budget()
    const sheet = sheetOf(doc, aBand('e-Salary-Budget'))!
    expect(read(sheet.lines)).toEqual(['Salary to Budget 80 80%'])
    expect(sheet.sums).toEqual([['Salary'], ['Budget']])
    const [row] = bands(sheet.lines)
    expect(sankeyPickSays(doc, { nodeIds: [], edgeIds: [row.band] }, undefined)).toContain(`${shareSaid(row.value, row.whole)} of what`)
  })

  it('is not there for a plain connector, nor for a connector that the drawing does not hold', () => {
    const doc = budget()
    doc.edges.plain = createEdge({ id: 'plain', source: 'Salary', target: 'Rent' })
    for (const id of ['plain', 'gone', '__proto__', 'Budget']) {
      expect(sheetOf(doc, aBand(id)), id).toBeNull()
      expect(hasSheet(doc, aBand(id)), id).toBe(false)
    }
  })

  it('carries the unit of its Sankey, and none where the Sankey has none', () => {
    const doc: ArchDocument = budget()
    expect(sheetOf(doc, aBand('e-Salary-Budget'))!.unit).toBeUndefined()
    doc.sankeys!.sk1 = { ...doc.sankeys!.sk1, unit: 'TWh' }
    expect(sheetOf(doc, bar('Budget'))!.unit).toBe('TWh')
  })
})

/** A whole sheet as a person reads it down: the head of a group by its bar and what it sends on, a row by the bar that it reaches. */
const readWhole = (lines: readonly SheetLine[]): string[] =>
  lines.map((line) => (line.kind === 'band' ? `to ${line.names[1]} ${line.value} ${shareSaid(line.value, line.whole)}` : line.kind === 'bar' ? `${line.name}: ${line.sendsOn}` : line.side))
const whole = (find?: string) => ({ reach: 'whole', find }) as const

describe('the rows of a whole Sankey', () => {
  /** The budget, where the rent goes on to two bars. */
  const onward = (): ArchDocument => withSankeyOf(budget(), [['Rent', 'Landlord', 20], ['Rent', 'Agency', 10]])

  it('are every band under the bar that it leaves, with its share of what that bar sends on, whichever bar or band the sheet was opened of', () => {
    const doc = onward()
    const sheet = sheetOf(doc, bar('Food'), whole())!
    expect(readWhole(sheet.lines)).toEqual([
      'Salary: 80',
      'to Budget 80 100%',
      'Other: 20',
      'to Budget 20 100%',
      'Budget: 100',
      'to Food 10 10%',
      'to Travel 15 15%',
      'to Savings 25 25%',
      'to Fun 15 15%',
      'to Spending 5 5%',
      // Rent stands low, beside the two bars that it feeds: its band leaves Budget last.
      'to Rent 30 30%',
      'Rent: 30',
      'to Landlord 20 67%',
      'to Agency 10 33%',
    ])
    expect(sheetOf(doc, aBand('e-Salary-Budget'), whole())).toEqual(sheet)
    expect([sheet.bands, sheet.of]).toEqual([10, 10])
    // One sentence under the rows, of every bar of the Sankey: the status line's own of a whole Sankey.
    expect(sheet.sums).toHaveLength(1)
    expect(sankeyPickSays(doc, { nodeIds: sheet.sums[0], edgeIds: [] }, undefined)).toBe('Sankey: 11 bars, 10 bands, 100 in all.')
  })

  it('stand in the order of the picture: the bars by column and then from top to bottom, the bands of a bar from top to bottom where they leave it', () => {
    // Made in another order than they stand: First, Last, Second, End, and Second sends on before First does.
    const doc = withSankeyOf(createDocument('Order'), [['Second', 'Last', 5], ['First', 'Last', 7], ['Last', 'End', 12]])
    const lines = sheetOf(doc, bar('End'), whole())!.lines
    const { layout } = sankeyLaid(doc, 'sk1')!
    const heads = lines.flatMap((line) => (line.kind === 'bar' ? [line.bar] : []))
    expect(heads.at(-1)).toBe('Last')
    expect(heads.map((id) => layout.bars.get(id)!.column)).toEqual([0, 0, 1])
    expect(layout.bars.get(heads[0])!.z).toBeLessThan(layout.bars.get(heads[1])!.z)
    let above = -Infinity
    for (const line of sheetOf(onward(), bar('Budget'), whole())!.lines) {
      if (line.kind !== 'band') above = -Infinity
      else {
        const { z } = sankeyLaid(onward(), 'sk1')!.layout.bands.get(line.band)!.from
        expect(z, line.band).toBeGreaterThan(above)
        above = z
      }
    }
  })

  it('show, where a bar is looked for in a sheet of 13 rows or more, the bands that leave or reach a bar with those letters in any case, and count them', () => {
    const doc = withSankeyOf(onward(), [['Agency', 'Clerk', 4], ['Agency', 'Office', 3], ['Landlord', 'Bank', 9]])
    const found = sheetOf(doc, bar('Budget'), whole(' LAND '))!
    expect(readWhole(found.lines)).toEqual(['Rent: 30', 'to Landlord 20 67%', 'Landlord: 9', 'to Bank 9 100%'])
    expect([found.finds, found.bands, found.of]).toEqual([true, 2, 13])
    const none = sheetOf(doc, bar('Budget'), whole('zebra'))!
    expect([none.lines, none.bands, none.of]).toEqual([[], 0, 13])
    // Of one bar: by the bar at the other end; a side that shows no row has no heading.
    const grid = withSankeyOf(createDocument('Grid'), [['Gas', 'Grid', 91], ...Array.from({ length: 13 }, (_, at): Link => ['Grid', `Town ${at + 1}`, at + 1])])
    expect(read(sheetOf(grid, bar('Grid'), { find: 'town 12' })!.lines)).toEqual(['out', 'Town 12 12 13%'])
    expect(read(sheetOf(grid, bar('Grid'), { find: 'gas' })!.lines)).toEqual(['in', 'Gas 91 100%'])
  })

  it('show every row of a sheet of 12 rows or fewer whatever is looked for: it has no field to look in', () => {
    const short = sheetOf(onward(), bar('Budget'), { find: 'zebra' })!
    expect([short.finds, short.bands, short.of]).toEqual([false, 8, 8])
    const all = sheetOf(onward(), bar('Budget'), whole('zebra'))!
    expect([all.finds, all.bands, all.of]).toEqual([false, 10, 10])
  })
})

describe('several shapes', () => {
  it('have one sheet where each is a bar of the same Sankey', () => {
    const doc = withSankeyOf(budget(), [['Mill', 'Flour', 40]], 'sk2')
    doc.nodes.plain = createNode({ id: 'plain', layerId: doc.layers[0].id, x: 0, z: 0, label: 'Plain' })
    expect(barsHaveSheet(doc, ['Budget'])).toBe(true)
    expect(barsHaveSheet(doc, ['Budget', 'Rent', 'Salary'])).toBe(true)
    expect(barsHaveSheet(doc, ['Mill', 'Flour'])).toBe(true)
    expect(barsHaveSheet(doc, ['Budget', 'Mill'])).toBe(false)
    expect(barsHaveSheet(doc, ['Budget', 'plain'])).toBe(false)
    expect(barsHaveSheet(doc, ['plain'])).toBe(false)
    expect(barsHaveSheet(doc, [])).toBe(false)
  })
})
