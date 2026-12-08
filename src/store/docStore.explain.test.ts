import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { explanationOf, shownBy } from '../model/explanation'
import type { ArchDocument, Explanation, ExplanationBlock } from '../model/types'
import { useDoc } from './docStore'

const text = (words: string): ExplanationBlock[] => [{ block: 'text', runs: [{ text: words }] }]
const WORDS: Explanation = { id: 'x_1', blocks: text('Writes the change.') }

/** Three shapes (a, b, c) and a connector a to b, on the stage, with an empty history. */
function drawing(): ArchDocument {
  const doc = createDocument()
  for (const id of ['a', 'b', 'c']) doc.nodes[id] = createNode({ layerId: doc.layers[0].id, id })
  doc.edges.ab = createEdge({ source: 'a', target: 'b', id: 'ab' })
  return doc
}

const store = () => useDoc.getState()
const doc = () => store().doc

describe('explanations in the store', () => {
  beforeEach(() => store().setDocument(drawing()))

  it('stores an explanation and names it on the items in one undo step, and redo brings it back', () => {
    store().explain(['a', 'b'], ['ab'], WORDS)
    expect(doc().explanations).toEqual({ x_1: WORDS })
    expect(shownBy(doc(), 'x_1').map((item) => item.id)).toEqual(['a', 'b', 'ab'])
    expect(store().past).toHaveLength(1)
    store().undo()
    expect(doc().explanations).toBeUndefined()
    expect(doc().nodes.a.explainedBy).toBeUndefined()
    store().redo()
    expect(doc().explanations).toEqual({ x_1: WORDS })
    expect(doc().nodes.a.explainedBy).toBe('x_1')
  })

  it('names an explanation the document has by its id, and null takes the name off', () => {
    store().explain(['a'], [], WORDS)
    store().explain(['c'], [], 'x_1')
    expect(doc().nodes.c.explainedBy).toBe('x_1')
    store().explain(['c'], [], 'x_none')
    expect(doc().nodes.c.explainedBy).toBe('x_1')
    store().explain(['a', 'c'], [], null)
    expect(doc().explanations).toBeUndefined()
  })

  it('an explanation goes with the last item that shows it, in the same edit, and one undo brings both back', () => {
    store().explain(['a', 'b'], [], WORDS)
    store().removeNodes(['a'])
    expect(doc().explanations).toEqual({ x_1: WORDS })
    const steps = store().past.length
    store().removeNodes(['b'])
    expect('explanations' in doc()).toBe(false)
    expect(store().past).toHaveLength(steps + 1)
    store().undo()
    expect(doc().nodes.b.explainedBy).toBe('x_1')
    expect(doc().explanations).toEqual({ x_1: WORDS })
  })

  it('what the shapes of a removed diagram inside showed goes with the diagram, and comes back with it', () => {
    store().createSubDiagram('a')
    expect(store().enterDiagram('a')).toBe(true)
    const inner = store().addNode({ layerId: doc().layers[0].id })
    store().explain([inner], [], WORDS)
    // While the diagram is open its live shapes are on the stage: the explanation stays.
    expect(doc().explanations).toEqual({ x_1: WORDS })
    store().exitDiagram()
    expect(doc().explanations).toEqual({ x_1: WORDS })
    store().linkSubDiagram(['a'], null)
    expect(doc().diagrams).toBeUndefined()
    expect(doc().explanations).toBeUndefined()
    store().undo()
    expect(doc().explanations).toEqual({ x_1: WORDS })
  })

  it('changes one explanation for every item that shows it, in one undo step', () => {
    store().explain(['a', 'b'], ['ab'], WORDS)
    const steps = store().past.length
    store().setExplanation({ id: 'x_1', blocks: text('Never merges.') })
    expect(explanationOf(doc(), 'x_1')?.blocks).toEqual(text('Never merges.'))
    expect(shownBy(doc(), 'x_1')).toHaveLength(3)
    expect(store().past).toHaveLength(steps + 1)
    store().setExplanation({ id: 'x_1', blocks: [] })
    expect(doc().explanations).toBeUndefined()
    expect([doc().nodes.a.explainedBy, doc().edges.ab.explainedBy]).toEqual([undefined, undefined])
  })

  it('a copy shows the same explanation as its original', () => {
    store().explain(['a'], [], WORDS)
    const { nodeIds } = store().insertFragment({ nodes: [doc().nodes.a], edges: [] }, { fallbackLayerId: doc().layers[0].id, offset: { x: 40, z: 40 } })
    expect(doc().nodes[nodeIds[0]].explainedBy).toBe('x_1')
    expect(shownBy(doc(), 'x_1')).toHaveLength(2)
    // Words of its own for the copy: a second explanation, and the original reads as before.
    store().explain(nodeIds, [], { id: 'x_2', blocks: text('The copy.') })
    expect(explanationOf(doc(), 'x_1')).toEqual(WORDS)
    expect(shownBy(doc(), 'x_2')).toHaveLength(1)
  })

  it('an edit that touches no explanation leaves the document’s explanations the very same object', () => {
    store().explain(['a'], [], WORDS)
    const before = doc().explanations
    store().updateNode('b', { label: 'Renamed' })
    expect(doc().explanations).toBe(before)
  })
})
