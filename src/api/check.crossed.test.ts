import { describe, expect, it } from 'vitest'
import { fontSaid, inFont } from '../look/testing/fontsMadeUp'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { NewNodeInput } from '../model/defaults'
import type { ArchDocument, EdgeRouting } from '../model/types'
import { lineWidth } from '../scene/names/nameRules'
import { nameBox, nameOnStage } from '../scene/nodes/labelLayout'
import { checkDocument } from './check'
import { measureDrawing } from './connectorTidy'
import { applyOps, createFromOps } from './ops'

/** Two shapes, a flow from one to the other, and one shape that stands between them. */
function flowAcross(between: Pick<NewNodeInput, 'concept'>, routing: EdgeRouting): ArchDocument {
  const doc = createDocument('A flow')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId })
  doc.nodes.b = createNode({ id: 'b', x: 480, z: 0, layerId })
  // The rule reads what the shape says it is, whatever pack brings that kind.
  doc.nodes.between = { ...createNode({ id: 'between', x: 240, z: 0, kind: 'box', size: { width: 40, depth: 260 }, layerId }), ...between }
  doc.edges.flow = createEdge({ id: 'flow', source: 'a', target: 'b', routing })
  return doc
}

function through(doc: ArchDocument): string[][] {
  return checkDocument(doc).filter((one) => one.kind === 'through').map((one) => one.shapes)
}

describe('what the check says of a flow across a Trust boundary line', () => {
  it.each(['straight', 'orthogonal', 'curved'] as const)('a %s flow that crosses the line runs through nothing', (routing) => {
    expect(through(flowAcross({ concept: 'threat-trust-line' }, routing))).toEqual([])
  })

  it('a straight flow across any other shape runs through it', () => {
    expect(through(flowAcross({}, 'straight'))).toEqual([['between']])
  })
})

describe('what the check says of a connector near a long name under a shape', () => {
  const NAME = 'Repair bookings of the whole winter season'
  /** A straight connector down from the shop to the yard, and a shape beside it with its name written underneath. */
  const beside = (label: string, x: number, z = 0): ArchDocument =>
    createFromOps('Bicycle shop', [
      { op: 'addShape', id: 'shop', kind: 'box', label: 'Shop', position: { x: 0, z: -300 } },
      { op: 'addShape', id: 'yard', kind: 'box', label: 'Yard', position: { x: 0, z: 300 } },
      { op: 'addShape', id: 'bookings', concept: 'business-apps-crm', label, position: { x, z } },
      { op: 'connect', id: 'rides', from: 'shop', to: 'yard', routing: 'straight' },
    ]).doc
  const nameOf = (doc: ArchDocument) => nameBox(nameOnStage(doc.nodes.bookings)!)

  it('nothing where it passes the lines of the name with clear space between', () => {
    const doc = beside(NAME, 130)
    // On one line the name would reach over the connector.
    expect(lineWidth(NAME, doc.nodes.bookings.style.fontSize, 'regular') / 2).toBeGreaterThan(130)
    expect(nameOf(doc).minX).toBeGreaterThan(20)
    expect(through(doc)).toEqual([])
    expect(measureDrawing(doc).through).toBe(0)
  })

  it('that it runs through the shape where it goes through the lines of the name', () => {
    const doc = beside(NAME, 40)
    expect(nameOf(doc).minX).toBeLessThan(-10)
    expect(through(doc)).toEqual([['bookings']])
    expect(measureDrawing(doc).through).toBe(1)
  })

  it('that it runs through the shape where it crosses the last line of the name alone', () => {
    const doc = beside(NAME, 0, 0)
    const { maxZ } = nameOf(doc)
    const across = applyOps(doc, [
      { op: 'removeConnector', connector: 'rides' },
      { op: 'updateShape', shape: 'shop', position: { x: -400, z: maxZ - 8 } },
      { op: 'updateShape', shape: 'yard', position: { x: 400, z: maxZ - 8 } },
      { op: 'connect', id: 'rolls', from: 'shop', to: 'yard', routing: 'straight' },
    ]).doc
    expect(through(across)).toEqual([['bookings']])
  })

  it('and a tidy measures the name in the font of the brand, as the check does', () => {
    const doc = inFont(beside('Bookings', 100), fontSaid(3000))
    expect([through(doc).length, measureDrawing(doc).through]).toEqual([1, 1])
  })
})
