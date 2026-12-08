import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode, KINDS } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { graphicsEpoch, noteGraphicsRestored, STAGE_PIXEL_BUDGET, stageName, stagePixelRatio } from './stageSurface'

describe('how densely the stage is drawn', () => {
  it('follows the screen up to 4x instead of stopping at 2x', () => {
    // a Retina laptop window at 100%, 150% and 200% browser zoom: the same physical pixels each time
    expect(stagePixelRatio(1160, 830, 2)).toBe(2)
    expect(stagePixelRatio(660, 585, 3)).toBe(3)
    expect(stagePixelRatio(372, 380, 4)).toBe(4)
    expect(stagePixelRatio(372, 380, 6)).toBe(4)
  })

  it('keeps fractional and low ratios as they are, and never draws below 1x', () => {
    expect(stagePixelRatio(1200, 800, 1)).toBe(1)
    expect(stagePixelRatio(1200, 800, 1.5)).toBe(1.5)
    expect(stagePixelRatio(1200, 800, 0.5)).toBe(1)
    expect(stagePixelRatio(1200, 800, Number.NaN)).toBe(1)
  })

  it('stays inside the pixel budget above 2x', () => {
    const ratio = stagePixelRatio(1600, 1000, 3)
    expect(ratio).toBeGreaterThan(2)
    expect(ratio).toBeLessThan(3)
    expect(1600 * 1000 * ratio * ratio).toBeLessThanOrEqual(STAGE_PIXEL_BUDGET * 1.0001)
  })

  it('never draws a large stage more coarsely than the 2x it always had', () => {
    expect(stagePixelRatio(3000, 1700, 2)).toBe(2)
    expect(stagePixelRatio(3000, 1700, 3)).toBe(2)
    expect(stagePixelRatio(3000, 1700, 1.25)).toBe(1.25)
  })

  it('has an answer before the stage has been measured', () => {
    expect(stagePixelRatio(0, 0, 2)).toBe(2)
    expect(stagePixelRatio(0, 0, 3)).toBe(3)
  })
})

describe('what assistive technology calls the stage', () => {
  function withShapes(doc: ArchDocument, n: number): ArchDocument {
    const nodes = { ...doc.nodes }
    for (let i = 0; i < n; i++) {
      const node = createNode({ kind: 'box', layerId: doc.layers[0].id, id: `n${i}` })
      nodes[node.id] = node
    }
    return { ...doc, nodes }
  }

  it('names the diagram and says when it is empty', () => {
    expect(stageName(createDocument('Checkout'))).toBe('Diagram stage: Checkout, empty')
  })

  it('counts shapes, connectors and layers in plain words', () => {
    const one = withShapes(createDocument('Checkout'), 1)
    expect(stageName(one)).toBe('Diagram stage: Checkout, 1 shape on 1 layer')

    const three = withShapes(createDocument('Checkout'), 3)
    const edge = createEdge({ source: 'n0', target: 'n1', id: 'e0' })
    expect(stageName({ ...three, edges: { e0: edge } })).toBe('Diagram stage: Checkout, 3 shapes, 1 connector on 1 layer')
  })

  it('names the inner diagram while one is open', () => {
    const root = withShapes(createDocument('Checkout'), 2)
    const inner: ArchDocument = {
      ...withShapes(createDocument('Checkout'), 1),
      diagrams: { g1: { id: 'g1', name: 'Inside payments', layers: [], groundLayerId: '', nodes: {}, edges: {}, views: [] } },
      openDiagramId: 'g1',
      trail: [
        { diagramId: null, viaNodeId: 'n0', layers: root.layers, groundLayerId: root.groundLayerId, nodes: root.nodes, edges: {}, views: [] },
      ],
    }
    expect(stageName(inner)).toBe('Diagram stage: Inside payments, 1 shape on 1 layer')
  })
})

describe('default names', () => {
  it('are capitalised, the person included', () => {
    for (const [kind, spec] of Object.entries(KINDS)) {
      if (spec.label) expect(spec.label[0], kind).toBe(spec.label[0].toUpperCase())
    }
    expect(KINDS.person.label).toBe('Person')
    expect(createNode({ concept: 'person', layerId: 'l' }).label).toBe('Person')
  })
})

describe('how often the graphics have come back', () => {
  it('counts up each time, for whatever must be painted again', () => {
    const before = graphicsEpoch()
    noteGraphicsRestored()
    noteGraphicsRestored()
    expect(graphicsEpoch()).toBe(before + 2)
  })
})
