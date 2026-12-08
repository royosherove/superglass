import { afterEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { isLayerInert } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { edgeResponds, layerBlockedReason, layerResponds, nodeResponds } from './rules'
import type { InertTest } from './rules'

function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers[0].id = 'base'
  doc.layers[0].name = 'Shapes'
  doc.groundLayerId = 'base'
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  for (const node of [
    createNode({ id: 'a', layerId: 'base' }),
    createNode({ id: 'b', layerId: 'base' }),
    createNode({ id: 'up', layerId: 'upper' }),
  ]) {
    doc.nodes[node.id] = node
  }
  for (const edge of [
    createEdge({ id: 'ab', source: 'a', target: 'b' }),
    createEdge({ id: 'riser', source: 'a', target: 'up' }),
  ]) {
    doc.edges[edge.id] = edge
  }
  return doc
}

/** Every layer is in play: nothing is in focus and the camera has dived through nothing. */
const everywhere: InertTest = () => false
/** These layers are inert: out of focus, or ghosted by the dive. */
const inertLayers = (...ids: string[]): InertTest => (layerId) => ids.includes(layerId)

describe('what reacts to the pointer', () => {
  it('everything on shown, unlocked layers', () => {
    const doc = sample()
    expect(layerResponds(doc, everywhere, 'base')).toBe(true)
    expect(nodeResponds(doc, everywhere, doc.nodes.up)).toBe(true)
    expect(edgeResponds(doc, everywhere, doc.edges.riser)).toBe(true)
    expect(layerResponds(doc, everywhere, 'missing')).toBe(false)
  })

  it('nothing on a locked layer; a connector to it stays reachable from the other end', () => {
    const doc = sample()
    doc.layers[0].locked = true
    expect(nodeResponds(doc, everywhere, doc.nodes.a)).toBe(false)
    expect(edgeResponds(doc, everywhere, doc.edges.ab)).toBe(false)
    expect(edgeResponds(doc, everywhere, doc.edges.riser)).toBe(true)
  })

  it('nothing on a hidden layer, nor a connector with an end on one', () => {
    const doc = sample()
    doc.layers[1].visible = false
    expect(nodeResponds(doc, everywhere, doc.nodes.up)).toBe(false)
    expect(edgeResponds(doc, everywhere, doc.edges.riser)).toBe(false)
    expect(edgeResponds(doc, everywhere, doc.edges.ab)).toBe(true)
  })

  it('nothing on an inert layer, nor a connector with an end on one: it is drawn as faint as that end', () => {
    const doc = sample()
    const upperInert = inertLayers('upper')
    expect(layerResponds(doc, upperInert, 'upper')).toBe(false)
    expect(nodeResponds(doc, upperInert, doc.nodes.up)).toBe(false)
    expect(nodeResponds(doc, upperInert, doc.nodes.a)).toBe(true)
    expect(edgeResponds(doc, upperInert, doc.edges.ab)).toBe(true)
    expect(edgeResponds(doc, upperInert, doc.edges.riser)).toBe(false)
    expect(edgeResponds(doc, inertLayers('base'), doc.edges.riser)).toBe(false)
    expect(edgeResponds(doc, inertLayers('base'), doc.edges.ab)).toBe(false)
  })

  it('a riser between two layers that are both in play reacts, even with a third layer inert', () => {
    const doc = sample()
    doc.layers.push(createLayer('Top', 2, 'top'))
    expect(edgeResponds(doc, inertLayers('top'), doc.edges.riser)).toBe(true)
    expect(edgeResponds(doc, inertLayers('top', 'upper'), doc.edges.riser)).toBe(false)
  })

  it('a connector whose end shape is gone does not react', () => {
    const doc = sample()
    delete doc.nodes.b
    expect(edgeResponds(doc, everywhere, doc.edges.ab)).toBe(false)
  })
})

describe("with the editor's own inert layers (store/selectors.ts)", () => {
  afterEach(() => useUI.setState({ focusLayerIds: [], ghostLayerIds: [] }))

  it('layers out of focus do not react, and with several in focus each of them does', () => {
    const doc = sample()
    doc.layers.push(createLayer('Top', 2, 'top'))
    useUI.getState().setFocusLayers(['base'])
    expect(nodeResponds(doc, isLayerInert, doc.nodes.a)).toBe(true)
    expect(nodeResponds(doc, isLayerInert, doc.nodes.up)).toBe(false)
    expect(edgeResponds(doc, isLayerInert, doc.edges.riser)).toBe(false)
    useUI.getState().toggleFocusLayer('upper')
    expect(nodeResponds(doc, isLayerInert, doc.nodes.up)).toBe(true)
    expect(edgeResponds(doc, isLayerInert, doc.edges.riser)).toBe(true)
    expect(layerResponds(doc, isLayerInert, 'top')).toBe(false)
    useUI.getState().setFocusLayers([])
    expect(layerResponds(doc, isLayerInert, 'top')).toBe(true)
  })

  it('a layer the camera has dived through does not react, nor a connector down from it', () => {
    const doc = sample()
    useUI.getState().setGhostLayers(['upper'])
    expect(nodeResponds(doc, isLayerInert, doc.nodes.up)).toBe(false)
    expect(edgeResponds(doc, isLayerInert, doc.edges.riser)).toBe(false)
    expect(nodeResponds(doc, isLayerInert, doc.nodes.a)).toBe(true)
    expect(edgeResponds(doc, isLayerInert, doc.edges.ab)).toBe(true)
    useUI.getState().setGhostLayers([])
    expect(nodeResponds(doc, isLayerInert, doc.nodes.up)).toBe(true)
  })

  it('a ghost stays out of reach even when it is in focus', () => {
    const doc = sample()
    useUI.getState().setFocusLayers(['upper'])
    useUI.getState().setGhostLayers(['upper'])
    expect(nodeResponds(doc, isLayerInert, doc.nodes.up)).toBe(false)
    expect(nodeResponds(doc, isLayerInert, doc.nodes.a)).toBe(false)
  })
})

describe('layerBlockedReason', () => {
  it('lets shapes onto a shown, unlocked layer', () => {
    expect(layerBlockedReason(sample(), 'base')).toBeNull()
  })

  it('says what is wrong, and what to do, by the layer name', () => {
    const doc = sample()
    doc.layers[0].locked = true
    doc.layers[1].visible = false
    expect(layerBlockedReason(doc, 'base')).toBe('Shapes is locked. Unlock it to add shapes to it.')
    expect(layerBlockedReason(doc, 'upper')).toBe('Upper is hidden. Show it to add shapes to it.')
  })

  it('names the shortcut that puts it right, when there is one', () => {
    const doc = sample()
    doc.layers[0].locked = true
    doc.layers[1].visible = false
    const keys = { show: '⇧H', unlock: '⇧K' }
    expect(layerBlockedReason(doc, 'base', keys)).toBe('Shapes is locked. Unlock it (⇧K) to add shapes to it.')
    expect(layerBlockedReason(doc, 'upper', keys)).toBe('Upper is hidden. Show it (⇧H) to add shapes to it.')
  })

  it('mentions hidden first when a layer is both, and copes with a nameless or missing layer', () => {
    const doc = sample()
    doc.layers[0].locked = true
    doc.layers[0].visible = false
    doc.layers[0].name = '  '
    expect(layerBlockedReason(doc, 'base')).toBe('This layer is hidden. Show it to add shapes to it.')
    expect(layerBlockedReason(doc, 'nope')).toBe('There is no layer to add the shape to.')
  })

  it('refuses a layer that is waiting to be revealed: a shape added to it would not be drawn', () => {
    const doc = sample()
    const waiting = (id: string) => id === 'base'
    expect(layerBlockedReason(doc, 'base', {}, waiting)).toBe(
      'Shapes has not come into view yet. Zoom in until it appears to add shapes to it.',
    )
    expect(layerBlockedReason(doc, 'base', { reveal: 'Reveal lower layers as you zoom in' }, waiting)).toBe(
      'Shapes has not come into view yet. Zoom in until it appears, or turn off "Reveal lower layers as you zoom in", to add shapes to it.',
    )
    // The layer that is in view takes shapes as ever.
    expect(layerBlockedReason(doc, 'upper', {}, waiting)).toBeNull()
  })

  it('says hidden or locked before it says anything about the reveal', () => {
    const doc = sample()
    doc.layers[0].locked = true
    expect(layerBlockedReason(doc, 'base', {}, () => true)).toBe('Shapes is locked. Unlock it to add shapes to it.')
  })
})
