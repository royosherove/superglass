import { describe, expect, it } from 'vitest'
import { shareSaid } from '../../commands/defs/sankeyWords'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { SANKEY_LIMITS } from '../../model/sankey'
import { band, budget, withSankeyOf } from '../../model/testing/sankeys'
import type { Link } from '../../model/testing/sankeys'
import type { ArchDocument } from '../../model/types'
import { sankeyPickSays } from '../chrome/sankeyPicked'
import { hasSheet, linesMounted, MOUNTED_MOST, sheetOf } from './rows'
import type { BandLine, SheetLine } from './rows'
import { rowName } from './words'

const bands = (lines: readonly SheetLine[]): BandLine[] => lines.filter((line): line is BandLine => line.kind === 'band')
/** A sheet as a person reads it down: a heading by its side, a row by its name, amount and share. */
const read = (lines: readonly SheetLine[]): string[] => lines.map((line) => (line.kind === 'head' ? line.side : `${rowName(line.names, line.back)} ${line.value} ${shareSaid(line.value, line.whole)}`))
const bar = (id: string) => ({ of: 'bar', id }) as const
const aBand = (id: string) => ({ of: 'band', id }) as const

describe('the rows of the amounts of a bar', () => {
  it('are, for the budget, what comes in and what goes out, a row a band with its amount and its share of that side, over the sums of the bar', () => {
    const sheet = sheetOf(budget(), bar('Budget'))!
    expect(sheet.sums).toEqual(['Budget'])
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
    expect(sheet.sums).toEqual(['Salary', 'Budget'])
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

describe('the lines of a sheet that are mounted', () => {
  /** One bar that as many bands reach as a Sankey can hold. */
  const fullest = (): ArchDocument => withSankeyOf(createDocument('Full'), Array.from({ length: SANKEY_LIMITS.bands }, (_, at): Link => [`s${at}`, 'All', 1]))

  it('are all of a sheet of 40 lines, and 40 of a bar of 2,000 bands wherever it is scrolled to', () => {
    const lines = sheetOf(fullest(), bar('All'))!.lines
    expect(lines).toHaveLength(SANKEY_LIMITS.bands + 1)
    expect(linesMounted(MOUNTED_MOST, 0)).toEqual({ from: 0, to: MOUNTED_MOST })
    for (const top of [0, 1, 37.5, 1000, lines.length - 1, lines.length + 500]) {
      const { from, to } = linesMounted(lines.length, top)
      expect(to - from, String(top)).toBe(MOUNTED_MOST)
      expect(from, String(top)).toBeGreaterThanOrEqual(0)
      expect(to, String(top)).toBeLessThanOrEqual(lines.length)
    }
  })

  it('hold the first line in sight, with lines above it for a small scroll back', () => {
    expect(linesMounted(2001, 0)).toEqual({ from: 0, to: 40 })
    expect(linesMounted(2001, 500)).toEqual({ from: 490, to: 530 })
    expect(linesMounted(2001, 2000)).toEqual({ from: 1961, to: 2001 })
  })
})
