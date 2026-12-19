import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import { MARKS_ALONE, PAYMENTS_WITH_MARKS } from '../model/testing/namesTyped'
import type { ArchDocument, CameraPose } from '../model/types'
import { readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { useDoc } from './docStore'

/** A name that a person typed or pasted is kept as a file keeps a name, at each action of the store that is handed one. */

const store = () => useDoc.getState()
const pose = (): CameraPose => ({ position: [0, 10, 10], target: [0, 0, 0], projection: 'perspective', zoom: 1 })

/** One shape that opens the one diagram of the drawing. */
function drawing(): ArchDocument {
  const doc = createDocument('Test')
  doc.diagrams = { g1: newSubDiagram('Inside', 'g1') }
  doc.nodes = { a: { ...createNode({ layerId: doc.layers[0].id, id: 'a' }), explodesTo: 'g1' } }
  return doc
}

beforeEach(() => store().setDocument(drawing()))

describe('a pasted name with letters that nobody sees', () => {
  it('names the drawing without them', () => {
    store().renameDocument(PAYMENTS_WITH_MARKS)
    expect(store().doc.name).toBe('Payments')
  })

  it('names a new saved view and a renamed one without them', () => {
    const id = store().saveView(PAYMENTS_WITH_MARKS, pose())
    expect(store().doc.views.map((view) => view.name)).toEqual(['Payments'])
    store().renameView(id, `${PAYMENTS_WITH_MARKS} due`)
    expect(store().doc.views.map((view) => view.name)).toEqual(['Payments due'])
  })

  it('names a diagram of the drawing without them', () => {
    store().renameSubDiagram('g1', PAYMENTS_WITH_MARKS)
    expect(store().doc.diagrams?.g1.name).toBe('Payments')
  })

  it('leaves a drawing that is read again as it was written, with no repair', () => {
    store().renameDocument(PAYMENTS_WITH_MARKS)
    store().renameView(store().saveView(PAYMENTS_WITH_MARKS, pose()), PAYMENTS_WITH_MARKS)
    store().renameSubDiagram('g1', PAYMENTS_WITH_MARKS)
    expect(readAgain(store().doc)).toMatchObject(READ_AS_WRITTEN)
  })
})

describe('a name of nothing but letters that nobody sees', () => {
  it('gives the drawing the name of a drawing without one', () => {
    store().renameDocument(MARKS_ALONE)
    expect(store().doc.name).toBe('Untitled diagram')
  })

  it('gives a new saved view its number and leaves a saved view its name', () => {
    const id = store().saveView(MARKS_ALONE, pose())
    store().renameView(id, MARKS_ALONE)
    expect(store().doc.views.map((view) => view.name)).toEqual(['View 1'])
  })

  it('leaves a diagram of the drawing its name', () => {
    store().renameSubDiagram('g1', MARKS_ALONE)
    expect(store().doc.diagrams?.g1.name).toBe('Inside')
  })
})

describe('an honest name', () => {
  it('is kept letter for letter, without the blanks at its ends', () => {
    store().renameDocument('  Orders of the day  ')
    expect(store().doc.name).toBe('Orders of the day')
  })
})
