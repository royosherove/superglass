import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge } from '../../model/defaults'
import { patchedSankey, readSankeys, withSankey } from '../../model/sankey'
import { budget } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { rawOf, readRaw } from './sankeyRaw'
import { applyRaw } from './sankeyRawApply'

/*
 * A typed table laid onto its Sankey, on the real store: what stays, what comes, what goes, and that it is one
 * step that Undo takes back. Every name and amount is made up.
 */

const doc = (): ArchDocument => useDoc.getState().doc
const bars = (): string[] => readSankeys(doc()).barsOf('sk1').map((bar) => bar.label).sort()
const bands = (): string[] =>
  readSankeys(doc())
    .bandsOf('sk1')
    .map((band) => `${doc().nodes[band.source.nodeId].label} > ${doc().nodes[band.target.nodeId].label} = ${band.value}`)
    .sort()
const steps = (): number => useDoc.getState().past.length

/** A colour that a person gave one bar. */
const RED = '#aa2233'

/** Lays a text onto the Sankey of the budget as the raw view does: read by the one reader, against the table of the Sankey as it stands. */
function apply(text: string, about: ID = 'Budget'): boolean {
  const of = rawOf(doc(), { of: 'bar', id: about })
  const read = readRaw(text)
  if (!of?.own || read.is !== 'table') throw new Error('no table to lay')
  return applyRaw(of.sankey, of.own.table, read.table) === 'laid'
}

/** The table of the Sankey as it stands, a row turned by `turn`. */
const own = (turn: (line: string) => string | null = (line) => line): string =>
  rawOf(doc(), { of: 'bar', id: 'Budget' })!
    .own!.text.split('\n')
    .flatMap((line) => turn(line) ?? [])
    .join('\n')

beforeEach(() => {
  const drawing = budget()
  drawing.nodes.Rent = { ...drawing.nodes.Rent, style: { ...drawing.nodes.Rent.style, fill: RED } }
  // A plain connector at a bar, which is no band of the Sankey.
  drawing.edges.note = createEdge({ id: 'note', source: 'Fun', target: 'Rent' })
  useDoc.getState().setDocument(withSankey(drawing, patchedSankey(drawing, 'sk1', { unit: '$' })!))
})

describe('a typed table laid onto its Sankey', () => {
  it('changes nothing and is no step where the table is that of the Sankey', () => {
    const before = doc()
    expect(apply(own())).toBe(false)
    expect(doc()).toBe(before)
    expect(steps()).toBe(0)
  })

  it('writes another amount, in one step that Undo takes back', () => {
    const before = bands()
    expect(apply(own((line) => line.replace('Salary, Budget, $80', 'Salary, Budget, $95')))).toBe(true)
    expect(bands()).toContain('Salary > Budget = 95')
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(bands()).toEqual(before)
  })

  it('keeps the colour, the column and the height of a bar that keeps its name', () => {
    const rent = doc().nodes.Rent
    apply(`${own()}\nBudget, Pets, $4`)
    expect(doc().nodes.Rent).toMatchObject({ id: rent.id, style: { fill: RED }, size: { height: rent.size.height }, position: { x: rent.position.x }, layerId: rent.layerId })
    expect(bars()).toContain('Pets')
    expect(bands()).toContain('Budget > Pets = 4')
  })

  it('takes away a bar whose name went, with its bands and every other connector at it, and adds a bar for a new name: one step', () => {
    // Pets stands beside another bar than Fun stood beside: no rename.
    apply(own((line) => (line.includes('Fun') ? null : line)) + '\nSalary, Pets, $4')
    expect(bars()).not.toContain('Fun')
    expect(bars()).toContain('Pets')
    expect(doc().nodes.Fun).toBeUndefined()
    expect(doc().edges.note).toBeUndefined()
    expect(bands().some((band) => band.includes('Fun'))).toBe(false)
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(doc().nodes.Fun).toBeDefined()
    expect(doc().edges.note).toBeDefined()
    expect(bars()).not.toContain('Pets')
  })

  it('takes the column that a person set for a bar out of the record where the bar goes: the file then needs no repair', () => {
    const columns = (): unknown => doc().sankeys?.sk1.columns
    useDoc.getState().setDocument(withSankey(doc(), patchedSankey(doc(), 'sk1', { columns: { Fun: 3, Rent: 2 } })!))
    expect(columns()).toEqual({ Fun: 3, Rent: 2 })
    apply(own((line) => (line.includes('Fun') ? null : line)))
    expect(columns()).toEqual({ Rent: 2 })
    expect(parseDocument(JSON.parse(serializeDocument(doc()))).repairs).toBe(0)
    apply(own((line) => (line.includes('Rent') ? null : line)))
    expect(columns()).toBeUndefined()
    useDoc.getState().undo()
    expect(columns()).toEqual({ Rent: 2 })
  })

  it('takes away a band whose row went and leaves its bars where other bands hold them', () => {
    const before = bands().length
    apply(own((line) => (line.startsWith('Other, Budget') ? null : line)))
    expect(bands()).toHaveLength(before - 1)
    expect(bars()).not.toContain('Other')
    expect(bars()).toContain('Budget')
  })

  it('renames a bar whose name is typed anew in every row of it: the same shape, its colour and its bands kept', () => {
    const count = Object.keys(doc().nodes).length
    const rent = doc().nodes.Rent
    apply(own((line) => line.replaceAll('Rent', 'Housing')))
    expect(doc().nodes.Rent).toMatchObject({ label: 'Housing', style: { fill: RED }, size: rent.size, position: rent.position })
    expect(Object.keys(doc().nodes)).toHaveLength(count)
    expect(doc().edges.note).toBeDefined()
    expect(steps()).toBe(1)
  })

  it('writes the unit that every amount says, and keeps the unit under a table that says none', () => {
    apply(own((line) => line.replace('$', '') + (line.startsWith('From') ? '' : ' TWh')))
    expect(doc().sankeys?.sk1.unit).toBe('TWh')
    apply(own((line) => line.replace(' TWh', '')))
    expect(doc().sankeys?.sk1.unit).toBe('TWh')
  })

  it('lays the table of an answer that names one bar alone anew', () => {
    apply('Wages, Budget, 10\nBudget, Rent, 10')
    expect(bars()).toEqual(['Budget', 'Rent', 'Wages'])
    expect(bands()).toEqual(['Budget > Rent = 10', 'Wages > Budget = 10'])
  })

  it('lays nothing where the Sankey would not end as the rows of the table: two bars of one name', () => {
    // A second bar under the name of Rent: a row of that name finds one bar, and what no row names is told by the other.
    useDoc.getState().setDocument({ ...doc(), nodes: { ...doc().nodes, Food: { ...doc().nodes.Food, label: 'Rent' } } })
    const before = doc()
    expect(applyRaw('sk1', { rows: [{ from: 'Budget', to: 'Rent', value: 30 }] }, { rows: [{ from: 'Budget', to: 'Rent', value: 31 }] })).toBe('differs')
    expect(doc()).toBe(before)
    expect(steps()).toBe(0)
  })

  it('changes nothing of a drawing that holds no such Sankey', () => {
    useDoc.getState().setDocument(createDocument('Empty'))
    expect(applyRaw('sk1', { rows: [] }, { rows: [{ from: 'a', to: 'b', value: 1 }] })).toBe('room')
    expect(steps()).toBe(0)
  })
})

describe('a typed table and a Sankey of which a bar is locked', () => {
  /** The drawing of these rows with the bar Rent locked. */
  function lockRent(): void {
    const drawing = structuredClone(doc())
    drawing.nodes.Rent.locked = true
    useDoc.getState().setDocument(drawing)
  }
  const applied = (text: string) => {
    const of = rawOf(doc(), { of: 'bar', id: 'Budget' })!
    const read = readRaw(text)
    if (!of.own || read.is !== 'table') throw new Error('no table to lay')
    return applyRaw(of.sankey, of.own.table, read.table)
  }

  it.each([
    ['another amount', () => own((line) => line.replace('Salary, Budget, $80', 'Salary, Budget, $95'))],
    ['no row of the locked bar', () => own((line) => (line.includes('Rent') ? null : line))],
    ['a row more', () => `${own()}\nBudget, Pets, $4`],
  ])('is not laid where it has %s: the drawing is the one that stood, the locked bar in it, and no step is made', (_what, text) => {
    lockRent()
    const before = doc()
    expect(applied(text())).toBe('locked')
    expect(doc()).toBe(before)
    expect(bars()).toContain('Rent')
    expect(steps()).toBe(0)
  })

  it('is the same as before where the table is that of the Sankey', () => {
    lockRent()
    expect(applied(own())).toBe('same')
  })
})
