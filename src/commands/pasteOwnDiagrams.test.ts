// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { countPlaced, readFactory } from '../factory/engine'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { newSubDiagram, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { ANSWERED_BY_EVERY_OBJECT } from '../testing/answeredByEveryObject'
import { copySelection, pasteText } from './clipboard'
import { doc, resetApp, select, toasts } from './defs/testkit'

vi.mock('./images', () => ({ addImageFromFile: vi.fn(async () => 'image-node') }))
vi.mock('../art/importSvg', () => ({ artworkShapeFromFile: vi.fn(async () => ({ id: 'artwork-node' })) }))
vi.mock('../persistence', () => ({ openFromText: vi.fn(), openFromFile: vi.fn(async () => {}) }))

/**
 * A pasted shape opens a diagram only when the drawing holds that diagram among its own entries. A name that
 * every object answers to is the name of no diagram: such a shape arrives as one whose diagram did not come along.
 */

/** A name that nothing answers to: the diagram that did not come along, as a paste meets it every day. */
const GONE = 'g_gone'

/** Two joined shapes; the first opens a diagram of two joined shapes. */
function source(): ArchDocument {
  const document = createDocument('Source')
  const layerId = document.groundLayerId
  const inside = newSubDiagram('Inside', 'g1')
  const innerLayer = inside.layers[0].id
  inside.nodes = { x: createNode({ id: 'x', layerId: innerLayer }), y: createNode({ id: 'y', layerId: innerLayer, x: 300 }) }
  inside.edges = { f: createEdge({ id: 'f', source: 'x', target: 'y' }) }
  document.diagrams = { g1: inside }
  document.nodes = { a: { ...createNode({ id: 'a', layerId }), explodesTo: 'g1' }, b: createNode({ id: 'b', layerId, x: 300 }) }
  document.edges = { e: createEdge({ id: 'e', source: 'a', target: 'b' }) }
  return document
}

/** The drawing pasted into: one shape, with a diagram of its own or with none. */
function target(withDiagram: boolean): ArchDocument {
  const document = createDocument('Target')
  document.nodes = { k: createNode({ id: 'k', layerId: document.groundLayerId, z: 400 }) }
  if (withDiagram) {
    const own = newSubDiagram('Own', 'g9')
    own.nodes = { z: createNode({ id: 'z', layerId: own.layers[0].id }) }
    document.diagrams = { g9: own }
    document.nodes.k = { ...document.nodes.k, explodesTo: 'g9' }
  }
  return document
}

/** The text the app copies for the two shapes, with the diagram inside the first named `name` and not sent along. */
function copiedNaming(name: ID): string {
  resetApp(source())
  select(['a', 'b'])
  const raw = JSON.parse(copySelection()!) as { nodes: Array<Partial<NodeItem>>; diagrams?: unknown }
  for (const node of raw.nodes) if (node.explodesTo) node.explodesTo = name
  delete raw.diagrams
  return JSON.stringify(raw)
}

/** What a paste of `text` leaves: the shapes without their ids, what was said, and what the drawing comes to as a factory. */
function pasted(text: string, withDiagram: boolean) {
  resetApp(target(withDiagram))
  pasteText(text)
  const drawing = doc()
  const shapes = Object.values(drawing.nodes)
  const graph = readFactory(drawing)
  return {
    opened: shapes.filter((node) => node.id !== 'k').map((node) => node.explodesTo),
    held: shapes.every((node) => node.explodesTo === undefined || Object.hasOwn(subDiagramsOf(drawing), node.explodesTo)),
    said: toasts(),
    stations: graph.stations.size,
    links: graph.links.size,
    counted: countPlaced(drawing).placed,
  }
}

describe.each([true, false])('a pasted shape that names a diagram which the drawing does not hold (the drawing has a diagram: %s)', (withDiagram) => {
  it.each(ANSWERED_BY_EVERY_OBJECT)('arrives as a shape whose diagram did not come along: name %i', (_index, name) => {
    const honest = pasted(copiedNaming(GONE), withDiagram)
    expect(honest.opened).toEqual([undefined, undefined])
    expect(pasted(copiedNaming(name), withDiagram)).toEqual(honest)
  })
})

describe('a pasted shape that names a diagram which the drawing holds', () => {
  it('opens that diagram, and the drawing reads as a factory with the diagram placed', () => {
    resetApp(source())
    select(['a', 'b'])
    const text = copySelection()!
    pasteText(text)
    const drawing = doc()
    expect(Object.values(drawing.nodes).filter((node) => node.explodesTo === 'g1')).toHaveLength(2)
    expect(countPlaced(drawing).placed).toBe(readFactory(drawing).stations.size + readFactory(drawing).links.size)
  })
})
