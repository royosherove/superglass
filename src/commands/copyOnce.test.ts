// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument, ID } from '../model/types'
import { ANSWERED_BY_EVERY_OBJECT } from '../testing/answeredByEveryObject'
import { copySelection } from './clipboard'
import { resetApp, select } from './defs/testkit'

vi.mock('./images', () => ({ addImageFromFile: vi.fn(async () => 'image-node') }))
vi.mock('../art/importSvg', () => ({ artworkShapeFromFile: vi.fn(async () => ({ id: 'artwork-node' })) }))
vi.mock('../persistence', () => ({ openFromText: vi.fn(), openFromFile: vi.fn(async () => {}) }))

/**
 * A copy takes each diagram inside its shapes once, whatever the diagram is named and whichever shape opens it:
 * a diagram that holds a shape which opens that same diagram is no reason to take it again.
 */

/** One shape that opens the diagram named `name`; the one shape of that diagram opens the same diagram. */
function opensItself(name: ID): ArchDocument {
  const document = createDocument('Opens itself')
  const inside = newSubDiagram('Inside', name)
  inside.nodes = { x: { ...createNode({ id: 'x', layerId: inside.layers[0].id }), explodesTo: name } }
  document.diagrams = Object.fromEntries([[name, inside]])
  document.nodes = { a: { ...createNode({ id: 'a', layerId: document.groundLayerId }), explodesTo: name } }
  return document
}

/** One shape on the one layer of a drawing; the id of that layer is `name`. */
function onLayer(name: ID): ArchDocument {
  const document = createDocument('On a layer')
  document.layers = [{ ...document.layers[0], id: name, name: 'Ground floor', color: '#123456' }]
  document.groundLayerId = name
  document.nodes = { a: createNode({ id: 'a', layerId: name }) }
  return document
}

/** Counts the copies made of the diagram named `name` from here on, and refuses the second: a copy that asked on would never end. */
function copiesOf(name: ID): () => number {
  const clone = globalThis.structuredClone
  let copies = 0
  vi.spyOn(globalThis, 'structuredClone').mockImplementation(((value: unknown, options?: StructuredSerializeOptions) => {
    if ((value as { id?: unknown } | null)?.id === name && ++copies > 1) throw new Error('the diagram is taken a second time')
    return clone(value, options)
  }) as typeof structuredClone)
  return () => copies
}

afterEach(() => vi.restoreAllMocks())

describe('a copy of a shape whose diagram holds a shape that opens the same diagram', () => {
  it.each(ANSWERED_BY_EVERY_OBJECT)('takes the diagram once and ends: name %i', (_place, name) => {
    resetApp(opensItself(name))
    select(['a'])
    const copies = copiesOf(name)
    const copied = JSON.parse(copySelection()!) as { nodes: unknown[] }
    expect(copied.nodes).toHaveLength(1)
    expect(copies()).toBe(1)
  })
})

describe('a copy of a drawing in memory, whatever word its layer or its diagram stands under', () => {
  it.each(ANSWERED_BY_EVERY_OBJECT)('carries the place and the look of the layer of a copied shape: name %i', (_place, name) => {
    resetApp(onLayer(name))
    select(['a'])
    const copied = JSON.parse(copySelection()!) as { layerOffsets: object; layerLooks: object }
    expect(Object.entries(copied.layerOffsets)).toEqual([[name, 0]])
    expect(Object.entries(copied.layerLooks)).toEqual([[name, { name: 'Ground floor', color: '#123456' }]])
  })

  it.each(ANSWERED_BY_EVERY_OBJECT)('carries the diagram that a copied shape opens, once: name %i', (_place, name) => {
    resetApp(opensItself(name))
    select(['a'])
    const copies = copiesOf(name)
    const copied = JSON.parse(copySelection()!) as { diagrams?: Record<ID, { name: string }> }
    expect(Object.entries(copied.diagrams ?? {}).map(([id, diagram]) => [id, diagram.name])).toEqual([[name, 'Inside']])
    expect(copies()).toBe(1)
  })
})
