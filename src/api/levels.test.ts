import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { checkReport } from './check'
import { levelsOf, openersOf } from './levels'
import { createFromOps } from './ops'

/** A bakery whose oven opens into a diagram, in which the baking opens into another; a second shape opens the first of the two as well. */
const bakery = (): ArchDocument =>
  createFromOps('Bakery', [
    { op: 'addShape', kind: 'roundedBox', label: 'Oven\n  room' },
    { op: 'addShape', kind: 'roundedBox', label: 'Spare oven' },
    { op: 'connect', from: 'Oven\n  room', to: 'Spare oven' },
    { op: 'createSubDiagram', shape: 'Oven\n  room', name: 'Inside the oven' },
    { op: 'linkSubDiagram', shapes: ['Spare oven'], to: 'Inside the oven' },
    { op: 'addShape', diagram: 'g1', kind: 'roundedBox', label: 'Bake' },
    { op: 'createSubDiagram', diagram: 'g1', shape: 'Bake', name: 'Steps' },
  ]).doc

const LEVELS = [
  { diagram: null, shapes: 2, connectors: 1 },
  { diagram: 'g1', name: 'Inside the oven', inside: 'Oven room', shapes: 1, connectors: 0 },
  { diagram: 'g2', name: 'Steps', inside: 'Bake', shapes: 0, connectors: 0 },
]

describe('the levels of a drawing', () => {
  it('are the main diagram and every diagram inside, each with the first shape that opens it', () => {
    expect(levelsOf(bakery())).toEqual(LEVELS)
  })

  it('are the same whichever diagram is open', () => {
    const doc = bakery()
    const { layers, groundLayerId, nodes, edges, views } = doc
    const sub = doc.diagrams!.g1
    const live = createNode({ kind: 'roundedBox', label: 'Cool', layerId: sub.groundLayerId, x: 400, z: 0 })
    // The form the editor holds while the diagram inside the oven is open, with a shape added there since.
    const open: ArchDocument = {
      ...doc,
      layers: sub.layers,
      groundLayerId: sub.groundLayerId,
      nodes: { ...sub.nodes, [live.id]: live },
      edges: sub.edges,
      views: sub.views,
      openDiagramId: 'g1',
      trail: [{ diagramId: null, viaNodeId: 'n1', layers, groundLayerId, nodes, edges, views }],
    }
    expect(levelsOf(open)).toEqual(LEVELS.map((level) => (level.diagram === 'g1' ? { ...level, shapes: 2 } : level)))
  })

  it('hold a diagram that no shape opens any more, with no shape named', () => {
    const doc = bakery()
    delete doc.diagrams!.g1.nodes[Object.keys(doc.diagrams!.g1.nodes)[0]].explodesTo
    expect(levelsOf(doc)[2]).toEqual({ diagram: 'g2', name: 'Steps', shapes: 0, connectors: 0 })
    expect(openersOf(doc).has('g2')).toBe(false)
  })

  it('leave out the label of a shape that has none', () => {
    const doc = createDocument('Plain')
    const shape = createNode({ kind: 'roundedBox', label: ' ', layerId: doc.groundLayerId, x: 0, z: 0 })
    doc.nodes[shape.id] = { ...shape, explodesTo: 'g1' }
    doc.diagrams = { g1: { id: 'g1', name: 'Inside', layers: doc.layers, groundLayerId: doc.groundLayerId, nodes: {}, edges: {}, views: [] } }
    expect(levelsOf(doc)[1]).toEqual({ diagram: 'g1', name: 'Inside', shapes: 0, connectors: 0 })
  })

  it('are the rows of the check, in their order', () => {
    expect(checkReport(bakery()).checked.map(({ findings: _, in3d: __, ...level }) => level)).toEqual(LEVELS)
  })
})

describe('the shapes that open a diagram', () => {
  it('are all of them, with the diagram each stands in', () => {
    const openers = openersOf(bakery())
    expect(openers.get('g1')?.map((one) => [one.diagramId, one.node.label])).toEqual([[null, 'Oven\n  room'], [null, 'Spare oven']])
    expect(openers.get('g2')?.map((one) => [one.diagramId, one.node.label])).toEqual([['g1', 'Bake']])
  })
})
