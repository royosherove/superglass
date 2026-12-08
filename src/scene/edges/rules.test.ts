import { afterEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { GHOST_OPACITY, presenceOpacity, resetDive, stepDive } from '../layerDive'
import { edgeLayers, edgePresence, edgeReachable } from './rules'

/** Two layers; `a` and `b` on the lower one, `up` on the upper one; a connector within the layer and one across. */
function fixture(): ArchDocument {
  const doc = createDocument('rules')
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  const lower = doc.layers[0].id
  for (const node of [
    createNode({ id: 'a', layerId: lower }),
    createNode({ id: 'b', layerId: lower, x: 300 }),
    createNode({ id: 'up', layerId: 'upper' }),
  ]) {
    doc.nodes[node.id] = node
  }
  for (const edge of [
    createEdge({ id: 'within', source: 'a', target: 'b' }),
    createEdge({ id: 'across', source: 'a', target: 'up' }),
    createEdge({ id: 'broken', source: 'a', target: 'gone' }),
  ]) {
    doc.edges[edge.id] = edge
  }
  return doc
}

describe('edgeLayers', () => {
  it('names the layers of the two ends, source first', () => {
    const doc = fixture()
    const lower = doc.layers[0].id
    expect(edgeLayers(doc, doc.edges.within)).toEqual({ source: lower, target: lower })
    expect(edgeLayers(doc, doc.edges.across)).toEqual({ source: lower, target: 'upper' })
  })

  it('has nothing to say about a connector whose shape is gone', () => {
    const doc = fixture()
    expect(edgeLayers(doc, doc.edges.broken)).toBeNull()
  })
})

describe('edgeReachable', () => {
  it('lets connectors on ordinary layers be pointed at', () => {
    const doc = fixture()
    expect(edgeReachable(doc, doc.edges.within)).toBe(true)
    expect(edgeReachable(doc, doc.edges.across)).toBe(true)
  })

  it('takes a connector out of reach when both its layers are locked', () => {
    const doc = fixture()
    doc.layers[0].locked = true
    expect(edgeReachable(doc, doc.edges.within)).toBe(false)
    // One end is still on a layer that reacts: a riser stays reachable from there.
    expect(edgeReachable(doc, doc.edges.across)).toBe(true)
    doc.layers[1].locked = true
    expect(edgeReachable(doc, doc.edges.across)).toBe(false)
  })

  it('never reacts when a layer at either end is hidden, or an end is missing', () => {
    const doc = fixture()
    doc.layers[1].visible = false
    expect(edgeReachable(doc, doc.edges.across)).toBe(false)
    expect(edgeReachable(doc, doc.edges.within)).toBe(true)
    expect(edgeReachable(doc, doc.edges.broken)).toBe(false)
  })
})

describe('edgePresence', () => {
  afterEach(() => resetDive())

  /** Settles the dive with the camera looking straight down from `height`. */
  function dive(doc: ArchDocument, height: number): void {
    for (let i = 0; i < 400; i++) stepDive(doc, { y: height, forwardY: -1 }, true, 0.05)
  }

  it('is 1 for a connector whose layers are both solid', () => {
    const doc = fixture()
    dive(doc, 5000)
    expect(edgePresence(edgeLayers(doc, doc.edges.across)!)).toBe(1)
  })

  it('takes the fainter of the two ends: a connector between a ghost layer and a solid one is a ghost', () => {
    const doc = fixture()
    const lower = doc.layers[0].id
    // The camera is just above the upper layer: that one is a ghost, the lowest never is.
    dive(doc, doc.settings.layerSpacing + 1)
    expect(presenceOpacity('upper')).toBeCloseTo(GHOST_OPACITY, 6)
    expect(presenceOpacity(lower)).toBe(1)
    expect(edgePresence({ source: lower, target: 'upper' })).toBeCloseTo(GHOST_OPACITY, 6)
    expect(edgePresence({ source: 'upper', target: lower })).toBeCloseTo(GHOST_OPACITY, 6)
    expect(edgePresence({ source: lower, target: lower })).toBe(1)
  })

  it('is nothing at all while the layer at either end waits to be revealed', () => {
    const doc = fixture()
    const lower = doc.layers[0].id
    // Reveal on, looking down from far above: only the top layer is there.
    for (let i = 0; i < 400; i++) stepDive(doc, { y: 100_000, forwardY: -1 }, { dive: true, reveal: true }, 0.05)
    expect(presenceOpacity('upper')).toBe(1)
    expect(presenceOpacity(lower)).toBe(0)
    expect(edgePresence({ source: 'upper', target: 'upper' })).toBe(1)
    expect(edgePresence({ source: lower, target: lower })).toBe(0)
    // A riser down into a layer that is not there would give it away.
    expect(edgePresence({ source: lower, target: 'upper' })).toBe(0)
    expect(edgePresence({ source: 'upper', target: lower })).toBe(0)
  })

  it('follows the fade on its way, never above either end', () => {
    const doc = fixture()
    const lower = doc.layers[0].id
    stepDive(doc, { y: doc.settings.layerSpacing + 1, forwardY: -1 }, true, 0.05)
    const partly = edgePresence({ source: lower, target: 'upper' })
    expect(partly).toBeLessThan(1)
    expect(partly).toBeGreaterThan(GHOST_OPACITY)
    expect(partly).toBe(presenceOpacity('upper'))
  })
})
