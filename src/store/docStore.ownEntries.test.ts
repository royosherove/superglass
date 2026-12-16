import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument, ID } from '../model/types'
import { ANSWERED_BY_EVERY_OBJECT } from '../testing/answeredByEveryObject'
import { useDoc } from './docStore'

/**
 * An action of the store changes only what the drawing holds as its own entry. A name that every object answers to
 * is the name of no shape, no connector and no diagram: an action that is handed one leaves the drawing as it is.
 */

const store = () => useDoc.getState()

/** Two layers; two shapes joined by one connector; the first shape opens the one diagram of the drawing. */
function drawing(): ArchDocument {
  const doc = createDocument()
  const layerId = doc.layers[0].id
  doc.layers = [...doc.layers, createLayer('Above', 1, 'above')]
  doc.diagrams = { g1: newSubDiagram('Inside', 'g1') }
  doc.nodes = { a: { ...createNode({ layerId, id: 'a' }), explodesTo: 'g1' }, b: createNode({ layerId, id: 'b', x: 300 }) }
  doc.edges = { e: createEdge({ id: 'e', source: 'a', target: 'b' }) }
  return doc
}

/** Each action that is handed the name of a shape, a connector or a diagram, with how a row calls it. */
const ACTIONS: ReadonlyArray<readonly [action: string, call: (name: ID) => unknown]> = [
  ['updateNode', (name) => store().updateNode(name, { label: 'Turned' })],
  ['updateNodes', (name) => store().updateNodes([name], { label: 'Turned' })],
  ['becomeShape', (name) => store().becomeShape([name], { kind: 'cylinder' })],
  ['moveNodesToLayer', (name) => store().moveNodesToLayer([name], 'above')],
  ['addEdge from the name', (name) => store().addEdge({ source: name, target: 'b' })],
  ['addEdge to the name', (name) => store().addEdge({ source: 'a', target: name })],
  ['updateEdges', (name) => store().updateEdges([name], { label: 'Turned' })],
  ['removeItems of a shape', (name) => store().removeItems([name], [])],
  ['removeItems of a connector', (name) => store().removeItems([], [name])],
  ['createSubDiagram', (name) => store().createSubDiagram(name)],
  ['linkSubDiagram', (name) => store().linkSubDiagram([name], 'g1')],
  ['renameSubDiagram', (name) => store().renameSubDiagram(name, 'Turned')],
  ['enterDiagram', (name) => store().enterDiagram(name)],
  ['discardEmptySubDiagram', (name) => store().discardEmptySubDiagram(name)],
]

type Stood = ReadonlyArray<readonly [one: object, had: Map<string, PropertyDescriptor>]>

const namesAndValues = (one: object): Map<string, PropertyDescriptor> => new Map(Object.entries(Object.getOwnPropertyDescriptors(one)))

/** The object that every object stands on and each value that it holds under its own names, each with its own names and values. */
function standsUnderEveryObject(): Stood {
  const root: object = Object.prototype
  const held = [...namesAndValues(root).values()].map((entry) => entry.value as unknown).filter((value): value is object => typeof value === 'function')
  return [root, ...held].map((one) => [one, namesAndValues(one)] as const)
}

const same = (was: PropertyDescriptor | undefined, is: PropertyDescriptor | undefined): boolean => Object.is(was?.value, is?.value) && was?.get === is?.get && was?.set === is?.set && (was === undefined) === (is === undefined)

/** The names under which they differ from what they were, each put back as it was. */
function putBack(stood: Stood): string[] {
  const differ: string[] = []
  for (const [one, had] of stood) {
    const has = namesAndValues(one)
    for (const name of new Set([...had.keys(), ...has.keys()])) {
      const was = had.get(name)
      if (same(was, has.get(name))) continue
      differ.push(name)
      if (was) Object.defineProperty(one, name, was)
      else Reflect.deleteProperty(one, name)
    }
  }
  return differ
}

describe.each(ACTIONS)('%s', (_action, call) => {
  // One step to undo and one to redo, so that a step laid or lost is seen in the counts.
  beforeEach(() => {
    store().setDocument(drawing())
    store().updateNode('b', { label: 'Named' })
    store().updateNode('b', { label: 'Named again' })
    store().undo()
  })

  it.each(ANSWERED_BY_EVERY_OBJECT)('leaves the drawing as it is for a name that the drawing does not hold: name %i', (_place, name) => {
    const before = store().doc
    const steps = [store().past.length, store().future.length, store().dirty]
    const stood = standsUnderEveryObject()
    let differ: string[] = []
    try {
      call(name)
    } finally {
      differ = putBack(stood)
    }
    expect(store().doc).toBe(before)
    expect([store().past.length, store().future.length, store().dirty]).toEqual(steps)
    expect(differ).toEqual([])
  })
})

describe('a diagram that the drawing holds', () => {
  beforeEach(() => store().setDocument(drawing()))

  it('is renamed in one step', () => {
    store().renameSubDiagram('g1', '  Checkout  ')
    expect(store().doc.diagrams?.g1.name).toBe('Checkout')
    expect(store().past).toHaveLength(1)
  })
})
