import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, SubDiagram } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import type { ApplyResult } from './ops'
import type { Originals } from './originals'
import { describeDocument } from './outline'

const drawn = (name: string, ops: unknown[]): ArchDocument => applyOps(createDocument(name), ops).doc

/** A bakery: a counter and an oven, with the dough inside the oven. */
const BAKERY = [
  { op: 'addShape', id: 'counter', kind: 'box', label: 'Counter', position: { x: 0, z: 0 } },
  { op: 'addShape', id: 'oven', kind: 'box', label: 'Oven', position: { x: 300, z: 0 } },
  { op: 'addShape', id: 'cellar', kind: 'box', label: 'Cellar', position: { x: 600, z: 0 } },
  { op: 'connect', id: 'loaves', from: 'oven', to: 'counter', label: 'loaves' },
  { op: 'createSubDiagram', shape: 'oven', name: 'In the oven' },
  { op: 'addShape', id: 'dough', kind: 'box', label: 'Dough', diagram: 'g1' },
]
const bakery = drawn('Our bakery', BAKERY)
const later = (ops: unknown[], from = bakery): ArchDocument => applyOps(from, ops).doc

const kept = (read: Record<string, ArchDocument>, more: Partial<Originals> = {}): Originals => ({ itself: 'street', read: new Map(Object.entries(read).map(([id, doc]) => [id, { doc }])), there: [], ...more })
const apply = (doc: ArchDocument, ops: unknown[], original: ArchDocument | Record<string, ArchDocument> = bakery): ApplyResult => applyOps(doc, ops, { originals: kept('format' in original ? { bakery: original as ArchDocument } : (original as Record<string, ArchDocument>)) })
const street = drawn('Street', [{ op: 'addShape', id: 'bread', kind: 'box', label: 'Bread' }, { op: 'addShape', id: 'milk', kind: 'box', label: 'Milk' }])
const town = apply(street, [{ op: 'insertDiagram', from: 'bakery', shape: 'bread' }]).doc

const copyIn = (doc: ArchDocument, shape = 'bread'): SubDiagram => (doc.diagrams as Record<string, SubDiagram>)[doc.nodes[shape].explodesTo as string]
const inOven = (doc: ArchDocument): SubDiagram => (doc.diagrams as Record<string, SubDiagram>)[copyIn(doc).nodes.oven.explodesTo as string]
const COPY = copyIn(town).id

describe('the note of a copy', () => {
  it('names the original and what was copied, and stands in the file', () => {
    expect(copyIn(town)).toMatchObject({ copyOf: 'bakery' })
    expect(copyIn(town).copyPrint?.split(' ').map((entry) => entry.split('=')[0]).sort()).toEqual(['d:name', 'e:loaves', expect.stringMatching(/^l:/), 'n:cellar', 'n:counter', 'n:oven'])
    expect(inOven(town)).toMatchObject({ copyLevel: 'g1' })
    const read = parseDocument(serializeDocument(town))
    expect(read.warnings).toEqual([])
    expect(serializeDocument(read.doc)).toBe(serializeDocument(town))
  })

  it('says a phase that was asked for', () => {
    const grown = later([{ op: 'setPhase', name: 'After the winter' }])
    expect(copyIn(apply(street, [{ op: 'insertDiagram', from: 'bakery', shape: 'bread', phase: 'After the winter' }], grown).doc)).toMatchObject({ copyPhase: 'After the winter' })
  })

  it('is told by the outline, with what was changed here', () => {
    expect(describeDocument(town)).toContain(`(${COPY}), opened from bread "Bread", a copy of bakery\n`)
    const changed = applyOps(town, [{ op: 'updateShape', shape: 'counter', diagram: COPY, label: 'Till' }, { op: 'addShape', kind: 'box', label: 'Chair', diagram: COPY }]).doc
    expect(describeDocument(changed)).toContain('a copy of bakery, changed here (2 shapes)\n')
  })

  it('counts no place, no look and no tidying as a change', () => {
    const ops = [
      { op: 'updateWhere', shapes: { kind: 'box' }, diagram: COPY, set: { style: { fill: '#aa3344' }, size: { width: 200 } } },
      { op: 'updateShape', shape: 'counter', diagram: COPY, position: { x: 40, z: 900 }, style: { fill: '#224466' }, lift: 20, rotation: 90 },
      { op: 'updateConnector', connector: 'loaves', diagram: COPY, style: { color: '#ff0000' }, waypoints: [{ x: 10, z: 500 }] },
      { op: 'layout', diagram: COPY },
      { op: 'fix' },
      { op: 'setSettings', palette: 'dark' },
      { op: 'setSettings', palette: 'neon' },
      { op: 'setSettings', shapeTheme: 'tiles' },
      { op: 'setNotation', to: 'c4' },
      { op: 'markIntended' },
      { op: 'setSettings', diagram: COPY, background: 'paper' },
      { op: 'alignShapes', shapes: ['counter', 'oven'], how: 'left', diagram: COPY },
    ]
    for (const one of ops) {
      const outline = describeDocument(applyOps(town, [one]).doc)
      expect(outline, JSON.stringify(one)).toContain('a copy of bakery')
      expect(outline, JSON.stringify(one)).not.toContain('changed here')
    }
  })

  it('is in the list of changes', () => {
    expect(describeChanges(street, town).join('\n')).toContain(`added sub-diagram ${COPY} "Our bakery", a copy of bakery with 3 shapes and 1 connector`)
  })
})
