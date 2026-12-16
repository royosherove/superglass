import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from './defaults'
import { diagramAsDocument, newSubDiagram, openedDiagrams } from './diagrams'
import type { ArchDocument } from './types'

/** A drawing whose shape a opens the diagram g_a, whose shape in opens g_b; g_lost is kept and no shape opens it. */
function drawing(): ArchDocument {
  const doc = createDocument()
  doc.nodes.a = { ...createNode({ layerId: doc.layers[0].id, id: 'a' }), explodesTo: 'g_a' }
  const inside = newSubDiagram('Inside a', 'g_a')
  inside.nodes.in = { ...createNode({ layerId: inside.layers[0].id, id: 'in' }), explodesTo: 'g_b' }
  const lost = newSubDiagram('Kept', 'g_lost')
  lost.nodes.deep = { ...createNode({ layerId: lost.layers[0].id, id: 'deep' }), explodesTo: 'g_under' }
  doc.diagrams = { g_a: inside, g_b: newSubDiagram('Inside in', 'g_b'), g_lost: lost, g_under: newSubDiagram('Under kept', 'g_under') }
  return doc
}

describe('the diagrams a person can reach', () => {
  it('are those a shape opens, and those their shapes open', () => {
    expect([...openedDiagrams(drawing())].sort()).toEqual(['g_a', 'g_b'])
    expect(openedDiagrams(createDocument()).size).toBe(0)
  })

  it('are not the ones the document keeps after their shape was deleted, nor what only those open', () => {
    const doc = drawing()
    delete doc.nodes.a
    expect(openedDiagrams(doc).size).toBe(0)
  })

  it('are the open one and the ones underneath it, whose shapes are the document’s and the trail’s', () => {
    const doc = drawing()
    const { diagrams, ...root } = doc
    const inside = diagrams?.g_a
    if (!inside) throw new Error('no diagram inside')
    // g_a is open: its entry in `diagrams` is out of date (there its shape still opens g_b; on the stage it was deleted).
    const open: ArchDocument = { ...doc, ...inside, nodes: {}, openDiagramId: 'g_a', trail: [{ ...root, diagramId: null, viaNodeId: 'a' }] }
    expect([...openedDiagrams(open)]).toEqual(['g_a'])
    expect([...openedDiagrams({ ...open, nodes: inside.nodes })].sort()).toEqual(['g_a', 'g_b'])
  })

  it('names no diagram that the document does not hold', () => {
    const doc = drawing()
    doc.nodes.a.explodesTo = 'g_nowhere'
    expect(openedDiagrams(doc).size).toBe(0)
  })
})

describe('a diagram inside a shape as a document of its own', () => {
  it('is made of the diagram that the drawing holds under the id, and is none for an id that it does not hold', () => {
    expect(diagramAsDocument(drawing(), 'g_a')).toMatchObject({ id: 'g_a', name: 'Inside a', nodes: { in: { id: 'in' } } })
    expect(diagramAsDocument(drawing(), 'nope')).toBeNull()
  })

  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf'])('is none for %s, as for any id that the drawing does not hold', (word) => {
    expect(diagramAsDocument(drawing(), word)).toBeNull()
  })

  it('is made of the diagram that the drawing holds under such a word as a key of its own', () => {
    const doc = drawing()
    const own: string = 'constructor'
    doc.diagrams = { ...doc.diagrams, [own]: newSubDiagram('Own', own) }
    expect(diagramAsDocument(doc, own)).toMatchObject({ id: own, name: 'Own' })
  })
})
