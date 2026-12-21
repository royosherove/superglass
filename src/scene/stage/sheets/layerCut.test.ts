import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import { beginHold, clearCut, cutIn, cutLayerOf, cutNow, endHold, isAboveCut, pinCut, raiseCutTo, toggleCut } from './layerCut'

/** Stack bottom → top: base, mid, top, roof. A shape on each. */
function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top'), createLayer('Roof', 3, 'roof')]
  doc.groundLayerId = 'base'
  for (const layer of doc.layers) {
    const node = createNode({ id: `n_${layer.id}`, layerId: layer.id })
    doc.nodes[node.id] = node
  }
  return doc
}

const ui = () => useUI.getState()
const doc = () => useDoc.getState().doc
let stopSync = () => {}

beforeEach(() => {
  useDoc.getState().setDocument(sample())
  useUI.setState({
    activeLayerId: 'base',
    selection: { nodeIds: [], edgeIds: [] },
    focusLayerIds: [],
    ghostLayerIds: [],
    layerCutId: null,
    layerCutHeldId: null,
  })
  stopSync = startStoreSync()
})

afterEach(() => stopSync())

describe('where the cut stands', () => {
  it('says when the layer the cut is at has its own eye closed: only what is beneath it is on the stage', () => {
    pinCut('top')
    expect(cutNow()).toMatchObject({ layerId: 'top', hidden: false, beneath: 2 })
    useDoc.getState().updateLayer('top', { visible: false })
    expect(cutNow()).toMatchObject({ layerId: 'top', hidden: true, beneath: 2, above: ['roof'] })
    // a closed eye beneath is not counted, as before
    useDoc.getState().updateLayer('mid', { visible: false })
    expect(cutNow()).toMatchObject({ hidden: true, beneath: 1 })
  })

  it('is at the layer that is held, else at the pinned one, and nowhere for a layer that is not in the stack', () => {
    const layers = doc().layers
    expect(cutLayerOf({ layerCutId: null, layerCutHeldId: null }, { layers })).toBeNull()
    expect(cutLayerOf({ layerCutId: 'mid', layerCutHeldId: null }, { layers })).toBe('mid')
    expect(cutLayerOf({ layerCutId: 'mid', layerCutHeldId: 'top' }, { layers })).toBe('top')
    expect(cutLayerOf({ layerCutId: 'gone', layerCutHeldId: null }, { layers })).toBeNull()
  })

  it('says what it takes away and how many layers beneath it are shown', () => {
    const layers = doc().layers
    expect(cutIn({ layerCutId: 'top', layerCutHeldId: null }, { layers })).toEqual({ layerId: 'top', name: 'Top', held: false, pinnedBelow: null, above: ['roof'], beneath: 2, hidden: false, mates: [], top: 'top' })
    expect(cutIn({ layerCutId: null, layerCutHeldId: 'base' }, { layers })).toMatchObject({ layerId: 'base', held: true, above: ['mid', 'top', 'roof'], beneath: 0 })
    // a layer beneath whose own eye is closed stays closed, and is not counted as shown
    const closed = layers.map((l) => (l.id === 'mid' ? { ...l, visible: false } : l))
    expect(cutIn({ layerCutId: 'top', layerCutHeldId: null }, { layers: closed })?.beneath).toBe(1)
    // held over a cut pinned at another layer: letting go gives that one back
    expect(cutIn({ layerCutId: 'mid', layerCutHeldId: 'roof' }, { layers })).toMatchObject({ layerId: 'roof', held: true, pinnedBelow: 'Mid', above: [] })
    expect(cutIn({ layerCutId: 'mid', layerCutHeldId: 'mid' }, { layers })).toMatchObject({ held: true, pinnedBelow: null })
  })
})

describe('pinning the cut', () => {
  it('pins at a layer, moves for good when another is pinned, and is taken away', () => {
    pinCut('mid')
    expect(ui().layerCutId).toBe('mid')
    expect(cutNow()).toMatchObject({ layerId: 'mid', held: false, above: ['top', 'roof'], beneath: 1 })
    expect(isAboveCut('top')).toBe(true)
    expect(isAboveCut('mid')).toBe(false)
    pinCut('top')
    expect(ui().layerCutId).toBe('top')
    expect(clearCut()).toBe(true)
    expect(ui().layerCutId).toBeNull()
    expect(clearCut()).toBe(false)
    // a layer that is not in the stack is no place for a cut
    pinCut('gone')
    expect(ui().layerCutId).toBeNull()
  })

  it('toggles: the same again takes it away', () => {
    toggleCut('mid')
    expect(ui().layerCutId).toBe('mid')
    toggleCut('top')
    expect(ui().layerCutId).toBe('top')
    toggleCut('top')
    expect(ui().layerCutId).toBeNull()
  })

  it('writes nothing to the document, puts nothing on the undo stack and changes no eye', () => {
    const before = JSON.stringify(doc())
    const past = useDoc.getState().past.length
    pinCut('mid')
    beginHold('base')
    endHold('base', false)
    beginHold('top')
    endHold('top', true)
    clearCut()
    expect(JSON.stringify(doc())).toBe(before)
    expect(useDoc.getState().past.length).toBe(past)
    expect(doc().layers.every((l) => l.visible)).toBe(true)
  })

  it('making another layer that is shown the active one does not move a pinned cut', () => {
    pinCut('top')
    ui().setActiveLayer('mid')
    ui().setActiveLayer('base')
    expect(ui().layerCutId).toBe('top')
  })

  it('goes up with a layer above it that becomes the place of work some other way (a layer added above, a copy)', () => {
    ui().setActiveLayer('mid')
    pinCut('mid')
    const added = useDoc.getState().addLayer({ relativeTo: 'mid', where: 'above' })
    expect(isAboveCut(added)).toBe(true)
    ui().setActiveLayer(added)
    expect(ui().layerCutId).toBe(added)
    expect(isAboveCut(added)).toBe(false)
    // and only up: a layer beneath it moves nothing
    expect(raiseCutTo('base')).toBe(false)
    expect(ui().layerCutId).toBe(added)
  })
})

describe('holding a layer', () => {
  it('puts the cut at it for as long as it is held and makes it the active one; let go, everything is back', () => {
    beginHold('mid')
    expect(ui().layerCutHeldId).toBe('mid')
    expect(ui().activeLayerId).toBe('mid')
    expect(cutNow()).toMatchObject({ layerId: 'mid', held: true, above: ['top', 'roof'] })
    endHold('mid', false)
    expect(ui().layerCutHeldId).toBeNull()
    expect(ui().layerCutId).toBeNull()
    expect(cutNow()).toBeNull()
    expect(ui().activeLayerId).toBe('mid')
  })

  it('let go on the pin, the cut stays where it is', () => {
    beginHold('mid')
    endHold('mid', true)
    expect(ui().layerCutHeldId).toBeNull()
    expect(ui().layerCutId).toBe('mid')
    expect(cutNow()).toMatchObject({ layerId: 'mid', held: false })
  })

  it('moves a pinned cut for as long as another layer is held, and gives the pinned one back', () => {
    pinCut('mid')
    beginHold('roof')
    expect(cutNow()).toMatchObject({ layerId: 'roof', held: true, pinnedBelow: 'Mid', above: [] })
    // the pinned cut was not taken up by the layer becoming the active one while it is held
    expect(ui().layerCutId).toBe('mid')
    endHold('roof', false)
    expect(cutNow()).toMatchObject({ layerId: 'mid', held: false, above: ['top', 'roof'] })
    // and pinning the held one moves it for good
    beginHold('base')
    endHold('base', true)
    expect(ui().layerCutId).toBe('base')
  })

  it('takes the focus with it, as a click on the layer does', () => {
    ui().setFocusLayers(['base'])
    beginHold('top')
    expect(ui().focusLayerIds).toEqual(['top'])
    endHold('top', false)
  })

  it('does nothing for a layer that is not there', () => {
    beginHold('gone')
    expect(ui().layerCutHeldId).toBeNull()
    expect(ui().activeLayerId).toBe('base')
  })
})

describe('the cut is kept valid', () => {
  it('is over when its layer goes, and comes back with nothing when the layer does', () => {
    pinCut('top')
    useDoc.getState().removeLayer('top')
    expect(ui().layerCutId).toBeNull()
    useDoc.getState().undo()
    expect(ui().layerCutId).toBeNull()
  })

  it('is of the diagram it was made on: another document has none', () => {
    pinCut('mid')
    const other = sample()
    useDoc.getState().setDocument(other)
    expect(ui().layerCutId).toBeNull()
    expect(cutNow()).toBeNull()
  })

  it('stays when the stack changes around it', () => {
    pinCut('mid')
    useDoc.getState().moveLayer('roof', 0)
    expect(ui().layerCutId).toBe('mid')
    expect(cutNow()?.above).toEqual(['top'])
    expect(cutNow()?.beneath).toBe(2)
  })
})
