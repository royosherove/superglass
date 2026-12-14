import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { checkDocument } from './check'
import { OpError } from './fields'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * copyShapes with "into": copies go to another diagram of the document and keep their storeys, as a person's
 * paste keeps them.
 */

/**
 * Lint hands work to Unit tests on the ground layer and that hands it to Deploy on "Agents" above. Host, on the
 * ground layer, has a diagram inside with one layer, and so has Deploy.
 */
function start(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  doc.settings.snapToGrid = false
  return applyOps(doc, [
    { op: 'addLayer', id: 'l2', name: 'Agents', color: 'teal' },
    { op: 'addShape', id: 'a', label: 'Lint', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'b', label: 'Unit tests', position: { x: 300, z: 0 } },
    { op: 'addShape', id: 'd', label: 'Deploy', layer: 'l2', position: { x: 600, z: 0 } },
    { op: 'addShape', id: 'h', label: 'Host', position: { x: 0, z: 400 } },
    { op: 'connect', id: 'ab', from: 'a', to: 'b' },
    { op: 'connect', id: 'bd', from: 'b', to: 'd' },
    { op: 'createSubDiagram', shape: 'h', name: 'Inside Host' },
    { op: 'createSubDiagram', shape: 'd', name: 'Inside Deploy' },
  ]).doc
}

const refusal = (doc: ArchDocument, ops: unknown[]): string => {
  try {
    applyOps(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'applied'
}

describe('copyShapes into another diagram', () => {
  it('keeps the storeys: the lowest layer lands on the ground layer, and a layer that is missing above is added, named and coloured as the layer the shape came from', () => {
    const given = start()
    const { doc, results } = applyOps(given, [{ op: 'copyShapes', shapes: ['b', 'd'], into: 'Inside Host' }])
    const inside = doc.diagrams!.g1
    const added = inside.layers[1]
    expect(results[0]).toEqual({
      op: 'copyShapes',
      ids: ['n1', 'n2'],
      connectors: ['e1'],
      say: `Copied 2 shapes and 1 connector into sub-diagram "Inside Host" (g1), at the places of their originals: the new shapes are n1, n2 and the new connector is e1. Added the layer "Agents" (${added.id}) to keep the copies on the storeys of their originals. 1 copy opens the same diagram as its original.`,
    })
    expect(inside.layers.map((layer) => layer.name)).toEqual([given.diagrams!.g1.layers[0].name, 'Agents'])
    expect(added.color).toBe(given.layers[1].color)
    expect([inside.nodes.n1.layerId, inside.nodes.n2.layerId]).toEqual([inside.groundLayerId, added.id])
    expect([inside.nodes.n1.position, inside.nodes.n2.position]).toEqual([given.nodes.b.position, given.nodes.d.position])
    expect(inside.edges.e1).toMatchObject({ source: { nodeId: 'n1' }, target: { nodeId: 'n2' } })
    expect(doc.nodes).toEqual(given.nodes)
    expect(Object.keys(doc.diagrams!)).toEqual(Object.keys(given.diagrams!))
  })

  it('with a layer every copy stands on that one layer and none is added; with a position their middle lands there', () => {
    const given = start()
    const ground = given.diagrams!.g1.layers[0]
    const { doc, results } = applyOps(given, [{ op: 'copyShapes', shapes: ['a', 'b', 'd'], into: 'g1', layer: ground.id }, { op: 'copyShapes', shapes: ['a', 'b'], into: 'g1', position: { x: 1150, z: 500 } }])
    const inside = doc.diagrams!.g1
    expect(results[0].say).toContain(`Copied 3 shapes and 2 connectors onto layer "${ground.name}" (${ground.id}) of sub-diagram "Inside Host" (g1), at the places of their originals: `)
    expect(inside.layers).toHaveLength(1)
    expect(results[0].ids?.map((id) => inside.nodes[id].layerId)).toEqual([ground.id, ground.id, ground.id])
    expect(results[1].say).toContain('Copied 2 shapes and 1 connector to x 1150, z 500 in sub-diagram "Inside Host" (g1): ')
    expect(results[1].ids?.map((id) => inside.nodes[id].position)).toEqual([
      { x: 1000, z: 500 },
      { x: 1300, z: 500 },
    ])
  })

  it('copies out of a diagram inside a shape into the main one, by "root"', () => {
    const given = applyOps(start(), [{ op: 'addShape', id: 'k', label: 'Inner', diagram: 'g1', position: { x: 40, z: 80 } }]).doc
    const { doc, results } = applyOps(given, [{ op: 'copyShapes', diagram: 'Inside Host', shapes: ['Inner'], into: 'root' }])
    expect(results[0].say).toBe('Copied 1 shape into the diagram, at the place of its original: the new shape is n1.')
    expect(doc.nodes.n1).toMatchObject({ label: 'Inner', layerId: 'l1', position: { x: 40, z: 80 } })
  })

  it('gives an added layer a name that no layer of that diagram has', () => {
    const given = applyOps(start(), [{ op: 'updateLayer', diagram: 'g1', layer: start().diagrams!.g1.layers[0].id, name: 'agents' }]).doc
    const { doc } = applyOps(given, [{ op: 'copyShapes', shapes: ['b', 'd'], into: 'g1' }])
    expect(doc.diagrams!.g1.layers.map((layer) => layer.name)).toEqual(['agents', 'Agents 2'])
  })

  it('a copy and the removal of its originals in one batch move shapes into another diagram, as a cut and a paste do', () => {
    const { doc, results } = applyOps(start(), [{ op: 'copyShapes', shapes: ['a', 'b'], into: 'g1' }, { op: 'removeShape', shapes: ['a', 'b'] }])
    expect(results[0].ids).toEqual(['n1', 'n2'])
    expect(Object.keys(doc.nodes)).toEqual(['d', 'h'])
    expect(Object.values(doc.diagrams!.g1.nodes).map((node) => node.label)).toEqual(['Lint', 'Unit tests'])
  })
})

describe('what copyShapes with "into" refuses and warns of', () => {
  it('a diagram that the document has not, in the words every operation has for a diagram', () => {
    expect(refusal(start(), [{ op: 'copyShapes', shapes: ['a'], into: 'Cellar' }])).toContain('ops[0] (copyShapes): "into" "Cellar" is not a sub-diagram of this document.')
    // One that an earlier operation of the batch took away.
    expect(refusal(start(), [{ op: 'addShape', id: 'k', label: 'Inner', diagram: 'g1' }, { op: 'unwrapShape', shape: 'h' }, { op: 'copyShapes', shapes: ['a'], into: 'Inside Host' }])).toContain('ops[2] (copyShapes): "into" "Inside Host" is not a sub-diagram of this document.')
  })

  it('a layer of that diagram that would take a copy and is hidden, and a layer that is not of that diagram', () => {
    const ground = start().diagrams!.g1.layers[0]
    expect(refusal(start(), [{ op: 'updateLayer', diagram: 'g1', layer: ground.id, visible: false }, { op: 'copyShapes', shapes: ['a'], into: 'g1' }])).toBe(
      `ops[1] (copyShapes): the copies would stand on layer "${ground.name}" (${ground.id}), which is hidden: nobody would see them there. Show it first with { "op": "updateLayer", "layer": "${ground.id}", "visible": true }, or name another layer with "layer".`,
    )
    expect(refusal(start(), [{ op: 'copyShapes', shapes: ['a'], into: 'g1', layer: 'Agents' }])).toContain('"layer" "Agents" is not the id or the name of a layer in sub-diagram "Inside Host" (g1).')
  })

  it('more layers than a diagram keeps', () => {
    const layers = Array.from({ length: 199 }, (_, at) => ({ op: 'addLayer', diagram: 'g1', id: `x${at}` }))
    const full = applyOps(start(), [...layers, { op: 'updateLayer', diagram: 'g1', layer: 'x198', ground: true }]).doc
    expect(refusal(full, [{ op: 'copyShapes', shapes: ['b', 'd'], into: 'g1' }])).toBe(
      'ops[0] (copyShapes): that would make 201 layers in sub-diagram "Inside Host" (g1), and a diagram keeps 200 at the most: the copies keep the storeys of their originals. Name one layer for all of them with "layer".',
    )
    expect(refusal(full, [{ op: 'copyShapes', shapes: ['b', 'd'], into: 'g1', layer: 'x198' }])).toBe('applied')
  })

  it('a copy into the diagram that it opens is made, with a warning; no diagram is made, and the outline and the check still end', () => {
    const given = start()
    const { doc, warnings } = applyOps(given, [{ op: 'copyShapes', shapes: ['d'], into: 'Inside Deploy' }])
    expect(warnings).toEqual(['ops[0] (copyShapes): shapes inside "Inside Deploy" (g2) now point at that same diagram; a diagram cannot be opened inside itself, so the link does nothing there.'])
    expect(doc.diagrams!.g2.nodes.n1.explodesTo).toBe('g2')
    expect(Object.keys(doc.diagrams!)).toEqual(Object.keys(given.diagrams!))
    expect(describeDocument(doc)).toContain('Deploy')
    expect(Array.isArray(checkDocument(doc))).toBe(true)
  })

  it('a copy into a diagram further in than the one it opens is made too, with a warning, and the outline and the check still end', () => {
    const given = applyOps(start(), [{ op: 'addShape', id: 'k', label: 'Inner', diagram: 'g1' }, { op: 'createSubDiagram', diagram: 'g1', shape: 'k', name: 'Inside Inner' }]).doc
    const { doc, warnings } = applyOps(given, [{ op: 'copyShapes', shapes: ['h'], into: 'Inside Inner' }])
    expect(warnings).toEqual(['ops[0] (copyShapes): a copy in sub-diagram "Inside Inner" (g3) points at "Inside Host" (g1), a diagram that holds this one; a diagram cannot be opened inside itself, so the link does nothing there.'])
    expect(doc.diagrams!.g3.nodes.n1.explodesTo).toBe('g1')
    expect(Object.keys(doc.diagrams!)).toEqual(Object.keys(given.diagrams!))
    expect(describeDocument(doc)).toContain('Inner')
    expect(Array.isArray(checkDocument(doc))).toBe(true)
  })

  it('no answer names a copy in a diagram that a later operation of the same batch lets go of', () => {
    const { doc, results, warnings } = applyOps(start(), [{ op: 'copyShapes', shapes: ['a', 'b'], into: 'g1' }, { op: 'linkSubDiagram', shape: 'h', to: null }])
    expect(results[0]).toEqual({ op: 'copyShapes', ids: [], connectors: [], say: 'A later operation of this batch took the copies made here away again: none stands at its end.' })
    expect(doc.diagrams?.g1).toBeUndefined()
    expect(warnings.some((warning) => warning.startsWith('Removed the sub-diagram "Inside Host" (g1)'))).toBe(true)
  })
})
