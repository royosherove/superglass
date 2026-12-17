import { describe, expect, it } from 'vitest'
import { createEdge } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'
import { shapesNamed } from './testing/large'

/*
 * A batch on a drawing that holds as many shapes, or as many connectors, as the file of a drawing may: what the
 * batch leaves is a drawing whose file opens, or the batch is refused. Each drawing is made in memory.
 */

const BOUND = /^ops\[0\] \(batch\): this batch would leave the drawing with ([\d,]+) (shapes|connectors), and a drawing holds ([\d,]+) at the most, so nothing was changed\. Remove some first, or put part of it into another drawing\.$/

/** What a batch is answered: its document, or the sentence that refused it. */
function answered(doc: ArchDocument, ops: unknown[]): { doc?: ArchDocument; refused?: string } {
  try {
    return { doc: applyOps(doc, ops).doc }
  } catch (error) {
    return { refused: (error as Error).message }
  }
}

/** Whether the file of a drawing is read again. */
function opens(doc: ArchDocument): boolean {
  try {
    parseDocument(serializeDocument(doc))
    return true
  } catch {
    return false
  }
}

/** A drawing of as many shapes as a drawing may hold; made once, changed by no row. */
let full: ArchDocument | undefined
const fullOfShapes = (): ArchDocument => (full ??= shapesNamed(LIMITS.nodes, 'n'))

/** A drawing of two shapes with as many connectors between them as a drawing may hold; made once, changed by no row. */
let joined: ArchDocument | undefined
function fullOfConnectors(): ArchDocument {
  if (joined) return joined
  const doc = shapesNamed(2, 'n')
  const [from, to] = Object.keys(doc.nodes)
  for (let at = 0; at < LIMITS.edges; at++) {
    const edge = createEdge({ id: `c${at}`, source: from, target: to })
    doc.edges[edge.id] = edge
  }
  return (joined = doc)
}

describe('a batch on a drawing that holds as many shapes as a drawing may', () => {
  it('is refused where it adds one more, in a sentence that names both counts, and the drawing is what it was', () => {
    const doc = fullOfShapes()
    expect(opens(doc)).toBe(true)
    const { refused } = answered(doc, [{ op: 'addShape', id: 'onemore', label: 'One more' }])
    expect(BOUND.exec(refused ?? '')?.slice(1)).toEqual(['20,001', 'shapes', '20,000'])
    expect(Object.keys(doc.nodes)).toHaveLength(LIMITS.nodes)
    expect(doc.nodes.onemore).toBeUndefined()
  })

  it('is refused whole where its first operations were good: nothing of it stands', () => {
    const doc = fullOfShapes()
    const { refused } = answered(doc, [{ op: 'rename', name: 'Renamed' }, { op: 'addShape', id: 'onemore', label: 'One more' }])
    expect(refused).toMatch(BOUND)
    expect(doc.name).toBe('Large')
  })

  it('is taken where it removes a shape before it adds one, and what it leaves opens', () => {
    const { doc } = answered(fullOfShapes(), [{ op: 'removeShape', shape: 's10000' }, { op: 'addShape', id: 'onemore', label: 'One more' }])
    expect(Object.keys(doc?.nodes ?? {})).toHaveLength(LIMITS.nodes)
    expect(doc && opens(doc)).toBe(true)
  })

  it('is taken where it changes a shape and adds none', () => {
    const { doc } = answered(fullOfShapes(), [{ op: 'updateShape', shape: 's10000', label: 'Renamed' }])
    expect(doc?.nodes.s10000.label).toBe('Renamed')
  })
})

describe('a batch on a drawing that holds as many connectors as a drawing may', () => {
  it('is refused where it adds one more, and the drawing is what it was', () => {
    const doc = fullOfConnectors()
    expect(opens(doc)).toBe(true)
    const [from, to] = Object.keys(doc.nodes)
    const { refused } = answered(doc, [{ op: 'connect', id: 'onemore', from, to }])
    expect(BOUND.exec(refused ?? '')?.slice(1)).toEqual(['40,001', 'connectors', '40,000'])
    expect(Object.keys(doc.edges)).toHaveLength(LIMITS.edges)
  })
})

describe('a batch that opens a diagram inside each of its shapes', () => {
  /** One operation for each of so many shapes of a drawing, each opening a diagram inside its shape. */
  const diagramsInside = (doc: ArchDocument, count: number): unknown[] => Object.keys(doc.nodes).slice(0, count).map((shape) => ({ op: 'createSubDiagram', shape }))

  it('is taken up to as many diagrams as a drawing may hold, and what it leaves opens', () => {
    const doc = shapesNamed(LIMITS.diagrams + 1, 'n')
    const { doc: left } = answered(doc, diagramsInside(doc, LIMITS.diagrams))
    expect(Object.keys(left?.diagrams ?? {})).toHaveLength(LIMITS.diagrams)
    expect(left && opens(left)).toBe(true)
  })

  it('is refused at the operation that would make one more, in a sentence that names the bound', () => {
    const doc = shapesNamed(LIMITS.diagrams + 1, 'n')
    const { refused } = answered(doc, diagramsInside(doc, LIMITS.diagrams + 1))
    expect(refused).toBe(`ops[${LIMITS.diagrams}] (createSubDiagram): the document holds 1000 diagrams inside shapes, as many as a file may (1000): createSubDiagram makes one more.`)
    expect(doc.diagrams).toBeUndefined()
  })
})

describe('a drawing that already holds more shapes than its file may', () => {
  it('takes a batch that leaves it no larger: one shape removed', () => {
    const doc = shapesNamed(LIMITS.nodes + 2, 'n')
    const { doc: left, refused } = answered(doc, [{ op: 'removeShape', shape: 's10000' }])
    expect(refused).toBeUndefined()
    expect(Object.keys(left?.nodes ?? {})).toHaveLength(LIMITS.nodes + 1)
  })
})
