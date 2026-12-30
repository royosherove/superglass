import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { checkDocument } from './check'
import { applyOps } from './ops'

/** What the answer of a batch says of the names that it left in a colour that cannot be read. The drawings are of a bakery on a white canvas. */

const LABELS = ['Oven', 'Pantry', 'Counter', 'Mill', 'Cellar']

/** Tiles in a row, each with its name under it: n1, n2 and so on. */
const bakery = (count = LABELS.length): ArchDocument =>
  applyOps(createDocument('Bakery'), [
    { op: 'setSettings', background: '#ffffff', shapeTheme: 'tiles' },
    ...Array.from({ length: count }, (_, at) => ({ op: 'addShape', concept: 'database', label: LABELS[at] ?? `Shelf ${at}`, id: `n${at + 1}`, position: { x: at * 500, z: 0 } })),
  ]).doc

const said = (doc: ArchDocument, ...ops: unknown[]): string[] => applyOps(doc, ops).warnings.filter((line) => line.includes('cannot be read'))
const operationIn = (line: string): unknown => JSON.parse(line.slice(line.indexOf('{ "op"'), line.lastIndexOf(' } }') + 4))
const found = (doc: ArchDocument): number => checkDocument(doc).filter(({ kind }) => kind === 'name-unread').length
const white = { textColor: '#ffffff' }

describe('a batch that leaves a name in a colour that cannot be read', () => {
  it('says the sentence of the check', () => {
    const op = { op: 'updateShape', shape: 'n1', style: white }
    const { doc } = applyOps(bakery(), [op])
    expect(said(bakery(), op)).toEqual([checkDocument(doc)[0].message])
    expect(said(bakery(), { op: 'addShape', kind: 'text', label: 'Fresh at six', position: { x: 0, z: 900 }, style: white })).toHaveLength(1)
  })

  it('says it once for several, names them, and gives one operation that cures them all', () => {
    const op = { op: 'updateWhere', shapes: {}, set: { style: white } }
    const lines = said(bakery(), op)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('"Oven" (n1) cannot be read: #ffffff on #ffffff')
    expect(lines[0]).toContain('So it is with 4 more: n2, n3, n4, n5. Let the app choose: { "op": "updateShape", "shapes": ["n1", "n2", "n3", "n4", "n5"], ')
    const { doc } = applyOps(bakery(), [op])
    expect(found(doc)).toBe(5)
    expect(found(applyOps(doc, [operationIn(lines[0])]).doc)).toBe(0)
  })

  it('counts them where they are many, and names the check', () => {
    const [line, ...rest] = said(bakery(20), { op: 'updateWhere', shapes: {}, set: { style: white } })
    expect(rest).toEqual([])
    expect(line).toMatch(/So it is with 19 more: the check gives the operation for each\.$/)
    expect(operationIn(line)).toMatchObject({ shape: 'n1' })
  })

  it('says it where the canvas under the names is what changed', () => {
    const { doc } = applyOps(bakery(2), [{ op: 'updateWhere', shapes: {}, set: { style: { textColor: '#16181d' } } }])
    expect(said(doc, { op: 'setSettings', background: '#14161a' })).toHaveLength(1)
  })

  it('says it of the label of a connector', () => {
    expect(said(bakery(2), { op: 'connect', from: 'n1', to: 'n2', label: 'flour', style: white })[0]).toMatch(/^The label "flour" of connector \S+ cannot be read: /)
  })

  it('says nothing of a colour that reads, of one that stood so before, and of one that the same batch cures', () => {
    expect(said(bakery(), { op: 'updateWhere', shapes: {}, set: { style: { textColor: '#0c2340' } } })).toEqual([])
    const { doc } = applyOps(bakery(), [{ op: 'updateShape', shape: 'n1', style: white }])
    expect(said(doc, { op: 'updateShape', shape: 'n2', label: 'Store' })).toEqual([])
    expect(said(bakery(), { op: 'updateShape', shape: 'n1', style: white }, { op: 'updateShape', shape: 'n1', style: { textColor: 'auto' } })).toEqual([])
  })
})
