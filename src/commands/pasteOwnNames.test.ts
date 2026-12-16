// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { countPlaced, readFactory } from '../factory/engine'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import { ANSWERED_BY_EVERY_OBJECT } from '../testing/answeredByEveryObject'
import { copySelection, pasteText } from './clipboard'
import { doc, resetApp, select, toasts } from './defs/testkit'

vi.mock('./images', () => ({ addImageFromFile: vi.fn(async () => 'image-node') }))
vi.mock('../art/importSvg', () => ({ artworkShapeFromFile: vi.fn(async () => ({ id: 'artwork-node' })) }))
vi.mock('../persistence', () => ({ openFromText: vi.fn(), openFromFile: vi.fn(async () => {}) }))

/**
 * A pasted text names its layers and its shapes by any word. A name that every object answers to is a name like any other:
 * the paste lays for it what it lays for a name that nothing else answers to.
 */

/** A name that nothing answers to: what a paste lays for it, it lays for every name. */
const PLAIN = 'n_plain'

/** The text that the app copies, as far as these rows turn it. */
interface Copied {
  nodes: Array<{ id: ID; layerId: ID }>
  edges: Array<{ source: { nodeId: ID } }>
  layerOffsets: Record<ID, number>
  layerLooks: Record<ID, unknown>
}

/** Two joined shapes, the second one layer up, on the layer "High". */
function source(): ArchDocument {
  const document = createDocument('Source')
  document.layers = [createLayer('Low', 0, 'low'), createLayer('High', 1, 'high')]
  document.groundLayerId = 'low'
  document.nodes = { a: createNode({ id: 'a', layerId: 'low' }), b: createNode({ id: 'b', layerId: 'high', x: 300 }) }
  document.edges = { e: createEdge({ id: 'e', source: 'a', target: 'b' }) }
  return document
}

/** The drawing pasted into: one shape on the lowest of `layers` layers. */
function target(layers: 1 | 2): ArchDocument {
  const document = createDocument('Target')
  if (layers === 2) document.layers = [...document.layers, createLayer('Upper', 1)]
  document.nodes = { k: createNode({ id: 'k', layerId: document.groundLayerId, z: 400 }) }
  return document
}

function copied(): Copied {
  resetApp(source())
  select(['a', 'b'], ['e'])
  return JSON.parse(copySelection()!) as Copied
}

/** `table` with what it holds under `from` held under `to`, as an entry of its own whatever the word. */
const renamed = <T>(table: Record<ID, T>, from: ID, to: ID): Record<ID, T> => Object.fromEntries(Object.entries(table).map(([key, value]) => [key === from ? to : key, value]))

/** The copied text with the upper layer named `name` by its shape alone: the tables of the text hold nothing under that name. */
function layerNamedByItsShape(name: ID): string {
  const text = copied()
  for (const node of text.nodes) if (node.layerId === 'high') node.layerId = name
  return JSON.stringify(text)
}

/** The copied text with the upper layer named `name` throughout: by its shape, by its place among the layers and by its look. */
function layerNamedThroughout(name: ID): string {
  const text = copied()
  for (const node of text.nodes) if (node.layerId === 'high') node.layerId = name
  return JSON.stringify({ ...text, layerOffsets: renamed(text.layerOffsets, 'high', name), layerLooks: renamed(text.layerLooks, 'high', name) })
}

/** The copied text with the first shape named `name`, and its connector leaving the shape of that name. */
function shapeNamed(name: ID): string {
  const text = copied()
  for (const node of text.nodes) if (node.id === 'a') node.id = name
  for (const edge of text.edges) if (edge.source.nodeId === 'a') edge.source.nodeId = name
  return JSON.stringify(text)
}

/** What a paste of `text` leaves: the layers by their names, the layer of each shape, what was said, and the drawing read as a factory. */
function pasted(text: string, layers: 1 | 2) {
  resetApp(target(layers))
  const answered = pasteText(text)
  const drawing = doc()
  const graph = readFactory(drawing)
  const nameOf = new Map(drawing.layers.map((layer) => [layer.id, layer.name]))
  return {
    answered,
    layers: drawing.layers.map((layer) => layer.name),
    standsOn: Object.values(drawing.nodes).map((node) => nameOf.get(node.layerId)),
    said: toasts(),
    stations: graph.stations.size,
    links: graph.links.size,
    counted: countPlaced(drawing).placed,
  }
}

describe.each([1, 2] as const)('a pasted shape whose layer is named by a word that every object answers to (the drawing has %i layers)', (layers) => {
  it.each(ANSWERED_BY_EVERY_OBJECT)('stands on the layer in hand where the text says no more of that layer: name %i', (_place, name) => {
    const plain = pasted(layerNamedByItsShape(PLAIN), layers)
    expect(plain).toMatchObject({ answered: true, standsOn: [nameOf(layers, 0), nameOf(layers, 0), nameOf(layers, 0)], stations: 3, links: 1, counted: 4 })
    expect(pasted(layerNamedByItsShape(name), layers)).toEqual(plain)
  })

  it.each(ANSWERED_BY_EVERY_OBJECT)('stands one layer up, on a layer of the name that the text gives where one is added: name %i', (_place, name) => {
    const plain = pasted(layerNamedThroughout(PLAIN), layers)
    expect(plain).toMatchObject({ answered: true, layers: [nameOf(layers, 0), layers === 1 ? 'High' : 'Upper'], stations: 3, links: 1, counted: 4 })
    expect(new Set(plain.standsOn)).toEqual(new Set(plain.layers))
    expect(pasted(layerNamedThroughout(name), layers)).toEqual(plain)
  })
})

describe.each([1, 2] as const)('a pasted shape whose id is a word that every object answers to (the drawing has %i layers)', (layers) => {
  it.each(ANSWERED_BY_EVERY_OBJECT)('is laid under a new id with its connector, as a shape of any id is: name %i', (_place, name) => {
    const plain = pasted(shapeNamed(PLAIN), layers)
    expect(plain).toMatchObject({ answered: true, stations: 3, links: 1, counted: 4 })
    expect(pasted(shapeNamed(name), layers)).toEqual(plain)
    expect(Object.hasOwn(doc().nodes, name)).toBe(false)
  })
})

/** The name of a layer of the drawing pasted into, counted from the lowest. */
function nameOf(layers: 1 | 2, index: number): string {
  return target(layers).layers[index].name
}
