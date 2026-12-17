import { beforeEach, describe, expect, it } from 'vitest'
import { shapesNamed } from '../api/testing/large'
import type { Block } from '../model/block'
import { createEdge } from '../model/defaults'
import { flattenToRoot, newSubDiagram } from '../model/diagrams'
import type { ArchDocument, ID } from '../model/types'
import { LIMITS } from '../model/validate'
import { blockDocument } from '../patterns/block'
import { loadSample } from '../samples'
import { useDoc } from './docStore'
import { useUI } from './uiStore'

/*
 * A change of the page that would leave more shapes, connectors or diagrams inside shapes than the file of a
 * drawing may hold is not done, and one message says so. The drawings are made in memory.
 */

const NO_MORE_SHAPES = 'This drawing holds 20,000 shapes at the most, so nothing was changed. Remove some first, or put part of it into another drawing.'
const NO_MORE_CONNECTORS = 'This drawing holds 40,000 connectors at the most, so nothing was changed. Remove some first, or put part of it into another drawing.'
const NO_MORE_DIAGRAMS = 'This drawing holds 1,000 diagrams inside shapes at the most, so nothing was changed. Remove some first.'

const s = () => useDoc.getState()
const said = () => useUI.getState().toasts.map(({ message, tone }) => ({ message, tone }))
const shapes = (): number => Object.keys(s().doc.nodes).length
const layer = (): ID => s().doc.layers[0].id
const add = (): ID => s().addNode({ layerId: layer(), x: 0, z: 0, label: 'One more' })

/** Opens a drawing of so many shapes and so many connectors between its first two. */
function open(count: number, connectors = 0): ArchDocument {
  const doc = shapesNamed(count, 'a')
  const [source, target] = Object.keys(doc.nodes)
  for (let at = 0; at < connectors; at++) doc.edges[`c${at}`] = createEdge({ id: `c${at}`, source, target })
  s().setDocument(doc)
  return s().doc
}

beforeEach(() => useUI.setState({ toasts: [] }))

describe('a drawing that holds as many shapes as its file may', () => {
  it('takes the last shape that fits and not one more, and says why once', () => {
    open(LIMITS.nodes - 1)
    add()
    expect(shapes()).toBe(20_000)
    expect(said()).toEqual([])
    const full = s()

    const refused = add()
    add()

    expect(s().doc).toBe(full.doc)
    expect(s().doc.nodes[refused]).toBeUndefined()
    expect(s().past).toBe(full.past)
    expect(said()).toEqual([{ message: NO_MORE_SHAPES, tone: 'error' }])
  })

  it('lays no copy of a paste that would not fit whole, and hands back none', () => {
    const doc = open(LIMITS.nodes - 1)
    const [one, two] = Object.values(doc.nodes)

    const created = s().insertFragment({ nodes: [one, two], edges: [] }, { offset: { x: 40, z: 40 }, fallbackLayerId: layer() })

    expect(created).toEqual({ nodeIds: [], edgeIds: [] })
    expect(s().doc).toBe(doc)
    expect(said()).toEqual([{ message: NO_MORE_SHAPES, tone: 'error' }])
  })

  it('counts the shapes of the diagrams inside shapes, whichever diagram is open', () => {
    const doc = open(LIMITS.nodes - 1)
    const holder = Object.keys(doc.nodes)[0]
    s().createSubDiagram(holder)
    s().enterDiagram(holder)
    add()
    expect(shapes()).toBe(1)

    add()

    expect(shapes()).toBe(1)
    expect(said()).toEqual([{ message: NO_MORE_SHAPES, tone: 'error' }])
    expect(Object.keys(flattenToRoot(s().doc).nodes)).toHaveLength(LIMITS.nodes - 1)
  })

  it('wraps no shapes into one more shape, and hands back none', () => {
    const doc = open(LIMITS.nodes)

    expect(s().wrapNodes(Object.keys(doc.nodes).slice(0, 2), { concept: 'step', label: 'Step' })).toBeNull()

    expect(s().doc).toBe(doc)
    expect(said()).toEqual([{ message: NO_MORE_SHAPES, tone: 'error' }])
  })

  it('inserts no block whose shapes fit the open diagram and not the whole drawing, and hands back none', () => {
    const made = blockDocument('release-gate')
    if ('refused' in made) throw new Error(made.refused)
    const block: Block = { name: made.doc.name, doc: made.doc, ways: made.ways }
    const sample = loadSample('ticket-to-pull-request') as ArchDocument
    const holder = Object.keys(sample.nodes)[0]
    const inside = { ...newSubDiagram('Inside'), nodes: shapesNamed(LIMITS.nodes - Object.keys(sample.nodes).length, 'a').nodes }
    s().setDocument({ ...sample, nodes: { ...sample.nodes, [holder]: { ...sample.nodes[holder], explodesTo: inside.id } }, diagrams: { [inside.id]: inside } })
    const doc = s().doc
    const main = Object.values(doc.nodes).find((node) => node.label === 'Main branch') as { id: ID }
    const [cut] = Object.values(doc.edges).filter((edge) => edge.target.nodeId === main.id)

    expect(s().insertBlock(block, { on: cut.id })).toBeNull()

    expect(s().doc).toBe(doc)
    expect(said()).toEqual([{ message: NO_MORE_SHAPES, tone: 'error' }])
  })

  it('still takes every change that adds nothing, and a shape again once one is removed', () => {
    const doc = open(LIMITS.nodes)
    const [first, second] = Object.keys(doc.nodes)

    s().updateNode(first, { label: 'Renamed' })
    s().removeNodes([second])
    add()

    expect(s().doc.nodes[first].label).toBe('Renamed')
    expect(shapes()).toBe(20_000)
    expect(said()).toEqual([])
  })
})

describe('a drawing that lies past what its file may hold', () => {
  it('can be changed and made smaller, and takes no shape until it holds fewer than a file may', () => {
    const doc = open(LIMITS.nodes + 2)
    const [first, second, third] = Object.keys(doc.nodes)

    s().renameDocument('Too large')
    s().updateNode(first, { label: 'Renamed' })
    s().removeNodes([second])
    expect(shapes()).toBe(20_001)
    expect(said()).toEqual([])

    add()
    expect(shapes()).toBe(20_001)
    expect(said()).toEqual([{ message: NO_MORE_SHAPES, tone: 'error' }])

    s().removeNodes([first, third])
    add()
    expect(shapes()).toBe(20_000)
    expect(s().doc.name).toBe('Too large')
  })

  it('steps back and forward through the states that stood', () => {
    open(LIMITS.nodes + 1)
    s().removeNodes([Object.keys(s().doc.nodes)[0]])

    s().undo()
    expect(shapes()).toBe(20_001)
    s().redo()
    expect(shapes()).toBe(20_000)
  })
})

describe('a drawing that holds as many connectors as its file may', () => {
  it('takes the last connector that fits and not one more', () => {
    const doc = open(2, LIMITS.edges - 1)
    const [source, target] = Object.keys(doc.nodes)

    expect(s().addEdge({ source, target })).not.toBeNull()
    expect(said()).toEqual([])
    expect(s().addEdge({ source, target })).toBeNull()

    expect(Object.keys(s().doc.edges)).toHaveLength(40_000)
    expect(said()).toEqual([{ message: NO_MORE_CONNECTORS, tone: 'error' }])
  })
})

describe('a drawing that holds as many diagrams inside shapes as its file may', () => {
  it('makes no diagram inside one more shape, and hands back none', () => {
    const doc = shapesNamed(LIMITS.diagrams + 1, 'a')
    const [last, ...holders] = Object.keys(doc.nodes)
    doc.diagrams = {}
    for (const holder of holders) {
      const inside = newSubDiagram('Inside')
      doc.diagrams[inside.id] = inside
      doc.nodes[holder].explodesTo = inside.id
    }
    s().setDocument(doc)

    expect(s().createSubDiagram(last)).toBeNull()

    expect(Object.keys(s().doc.diagrams ?? {})).toHaveLength(1_000)
    expect(s().doc.nodes[last].explodesTo).toBeUndefined()
    expect(s().enterDiagram(last)).toBe(false)
    expect(said()).toEqual([{ message: NO_MORE_DIAGRAMS, tone: 'error' }])
  })
})
