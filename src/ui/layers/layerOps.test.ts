import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCommand } from '../../commands/registry'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { homeLoopsOf } from '../../model/homeLoop'
import { homeLoopsNotCopiedSentence } from '../../model/homeLoopTravel'
import { withManyHomeLoops } from '../../model/testing/homeLoops'
import { MARKS_ALONE, PAYMENTS_WITH_MARKS } from '../../model/testing/namesTyped'
import type { ArchDocument } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { whileTheStoreRefuses } from '../../store/testing/refuses'
import { useUI } from '../../store/uiStore'
import {
  activateEndLayer,
  activateLayer,
  addLayer,
  beginSpread,
  commitRename,
  deleteLayer,
  duplicateLayer,
  endRename,
  endSpread,
  focusOnLayer,
  moveLayerTo,
  moveSelectionTo,
  nudgeActiveLayer,
  pickLayer,
  recolorLayer,
  renameLayer,
  selectLayerContents,
  setDive,
  setLayerFocus,
  setReveal,
  setSpread,
  stepActiveLayer,
  toggleLayerFocus,
  toggleLayerLocked,
  toggleLayerVisible,
  toggleSheets,
  toggleSolo,
} from './layerOps'

/**
 * No commands are registered in this file, so every action runs through its store fallback.
 * (`layerOps.commands.test.ts` covers the same actions with commands in the registry.)
 */

/** Stack bottom → top: base, mid, top. Two shapes and a connector on base, one shape on mid. */
function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  for (const node of [
    createNode({ id: 'a', layerId: 'base' }),
    createNode({ id: 'b', layerId: 'base' }),
    createNode({ id: 'c', layerId: 'mid' }),
  ]) {
    doc.nodes[node.id] = node
  }
  for (const edge of [createEdge({ id: 'ab', source: 'a', target: 'b' }), createEdge({ id: 'bc', source: 'b', target: 'c' })]) {
    doc.edges[edge.id] = edge
  }
  return doc
}

const doc = () => useDoc.getState().doc
const ui = () => useUI.getState()
const order = () => doc().layers.map((l) => l.id)
const visible = () => Object.fromEntries(doc().layers.map((l) => [l.id, l.visible]))
const undoSteps = () => useDoc.getState().past.length

let stopSync = () => {}

beforeEach(() => {
  vi.useFakeTimers()
  useDoc.getState().setDocument(sample())
  useUI.setState({
    activeLayerId: 'base',
    selection: { nodeIds: [], edgeIds: [] },
    soloRestore: null,
    renamingLayerId: null,
    focusLayerIds: [],
    ghostLayerIds: [],
    dive: true,
    reveal: false,
    toasts: [],
  })
  stopSync = startStoreSync()
})

afterEach(() => {
  stopSync()
  vi.useRealTimers()
})

const focus = () => ui().focusLayerIds

it('runs without any layer command registered', () => {
  for (const id of [
    'layer.addAbove',
    'layer.solo',
    'layer.delete',
    'layer.rename',
    'layer.focus',
    'layer.focusToggle',
    'select.layer',
    'view.sheets',
    'view.dive',
    'view.reveal',
  ]) {
    expect(getCommand(id), id).toBeUndefined()
  }
})

describe('adding layers', () => {
  it('leaves the active layer the one in hand where the drawing takes no layer more', () => {
    const active = ui().activeLayerId

    whileTheStoreRefuses(() => addLayer('above'))

    expect(order()).toHaveLength(3)
    expect(ui().activeLayerId).toBe(active)
  })

  it('adds above the active layer and makes the new layer active', () => {
    addLayer('above')
    expect(order()).toHaveLength(4)
    expect(order().indexOf(ui().activeLayerId)).toBe(1)
    expect(order()[0]).toBe('base')
  })

  it('adds below the active layer and makes the new layer active', () => {
    useUI.getState().setActiveLayer('mid')
    addLayer('below')
    expect(order().indexOf(ui().activeLayerId)).toBe(1)
    expect(order()[2]).toBe('mid')
  })

  it('is one undo step', () => {
    addLayer('above')
    expect(undoSteps()).toBe(1)
    useDoc.getState().undo()
    expect(order()).toEqual(['base', 'mid', 'top'])
  })
})

describe('moving between layers', () => {
  it('steps the active layer up and down the stack and stops at the ends', () => {
    stepActiveLayer('up')
    expect(ui().activeLayerId).toBe('mid')
    stepActiveLayer('up')
    stepActiveLayer('up')
    expect(ui().activeLayerId).toBe('top')
    stepActiveLayer('down')
    expect(ui().activeLayerId).toBe('mid')
  })

  it('jumps to either end', () => {
    activateEndLayer('top')
    expect(ui().activeLayerId).toBe('top')
    activateEndLayer('bottom')
    expect(ui().activeLayerId).toBe('base')
  })
})

describe('renaming', () => {
  it('starts on the row asked for and makes it active', () => {
    renameLayer('mid')
    expect(ui().renamingLayerId).toBe('mid')
    expect(ui().activeLayerId).toBe('mid')
  })

  it('commits a trimmed name in one undo step', () => {
    renameLayer('mid')
    commitRename('mid', '  Services  ')
    expect(doc().layers[1].name).toBe('Services')
    expect(ui().renamingLayerId).toBeNull()
    expect(undoSteps()).toBe(1)
  })

  it('keeps the old name for an empty or unchanged one, without an undo step', () => {
    renameLayer('mid')
    commitRename('mid', '   ')
    expect(doc().layers[1].name).toBe('Mid')
    renameLayer('mid')
    commitRename('mid', 'Mid')
    expect(undoSteps()).toBe(0)
    expect(ui().renamingLayerId).toBeNull()
  })

  it('commits a pasted name without the letters that nobody sees', () => {
    renameLayer('mid')
    commitRename('mid', PAYMENTS_WITH_MARKS)
    expect(doc().layers[1].name).toBe('Payments')
  })

  it('keeps the old name for a name of nothing but such letters, without an undo step', () => {
    renameLayer('mid')
    commitRename('mid', MARKS_ALONE)
    expect(doc().layers[1].name).toBe('Mid')
    expect(undoSteps()).toBe(0)
  })

  it('cancels without touching the document', () => {
    renameLayer('mid')
    endRename('mid')
    expect(ui().renamingLayerId).toBeNull()
    expect(undoSteps()).toBe(0)
  })

  it('does not end the rename of another row', () => {
    renameLayer('mid')
    endRename('top')
    expect(ui().renamingLayerId).toBe('mid')
  })
})

describe('a click on a row and the fade (§4.9)', () => {
  it('pins the layer the user picks, also when it is the active one already', () => {
    useUI.setState({ pinnedLayerId: null })
    pickLayer('base')
    expect(ui().activeLayerId).toBe('base')
    expect(ui().pinnedLayerId).toBe('base')
    pickLayer('top')
    expect(ui().activeLayerId).toBe('top')
    expect(ui().pinnedLayerId).toBe('top')
  })
})

describe('eye and lock', () => {
  it('hides and shows a layer without changing the active one', () => {
    toggleLayerVisible('top')
    expect(visible()).toEqual({ base: true, mid: true, top: false })
    expect(ui().activeLayerId).toBe('base')
    toggleLayerVisible('top')
    expect(visible().top).toBe(true)
  })

  it('locks and unlocks a layer', () => {
    toggleLayerLocked('mid')
    expect(doc().layers[1].locked).toBe(true)
    toggleLayerLocked('mid')
    expect(doc().layers[1].locked).toBe(false)
  })

  it('lets go of what is selected on a layer hidden with its eye, and keeps the rest (layers-9)', () => {
    ui().select({ nodeIds: ['a', 'c'], edgeIds: ['ab', 'bc'] })
    toggleLayerVisible('base')
    // The shape on the hidden layer and both connectors that end there go; the shape on Mid stays.
    expect(ui().selection).toEqual({ nodeIds: ['c'], edgeIds: [] })
    toggleLayerVisible('base')
    expect(ui().selection).toEqual({ nodeIds: ['c'], edgeIds: [] })
  })

  it('lets go of what is selected on a layer locked with its lock (layers-9)', () => {
    ui().select({ nodeIds: ['a', 'b', 'c'], edgeIds: ['ab'] })
    toggleLayerLocked('base')
    expect(ui().selection).toEqual({ nodeIds: ['c'], edgeIds: [] })
    // Unlocking selects nothing again by itself.
    toggleLayerLocked('base')
    expect(ui().selection).toEqual({ nodeIds: ['c'], edgeIds: [] })
  })

  it('lets go of the selection on the layers that showing one layer alone hides (layers-9)', () => {
    ui().select({ nodeIds: ['a', 'c'], edgeIds: [] })
    toggleSolo('mid')
    expect(ui().selection).toEqual({ nodeIds: ['c'], edgeIds: [] })
  })

  it('recolours a layer, ignoring a colour it already has', () => {
    recolorLayer('mid', '#FF0000')
    expect(doc().layers[1].color).toBe('#FF0000')
    recolorLayer('mid', '#ff0000')
    expect(undoSteps()).toBe(1)
  })
})

describe('solo', () => {
  it('shows only the layer, makes it active and remembers the rest', () => {
    toggleLayerVisible('top')
    toggleSolo('mid')
    expect(visible()).toEqual({ base: false, mid: true, top: false })
    expect(ui().activeLayerId).toBe('mid')
    expect(ui().soloRestore).toEqual({ base: true, mid: true, top: false })
  })

  it('brings the others back exactly as they were', () => {
    toggleLayerVisible('top')
    toggleSolo('mid')
    toggleSolo('mid')
    expect(visible()).toEqual({ base: true, mid: true, top: false })
    expect(ui().soloRestore).toBeNull()
  })

  it('switches to another layer and still restores the original picture', () => {
    toggleSolo('mid')
    toggleSolo('top')
    expect(visible()).toEqual({ base: false, mid: false, top: true })
    toggleSolo('top')
    expect(visible()).toEqual({ base: true, mid: true, top: true })
    expect(ui().soloRestore).toBeNull()
  })

  it('leaves solo through the eye of the soloed layer instead of hiding the last visible layer', () => {
    toggleSolo('mid')
    toggleLayerVisible('mid')
    expect(visible()).toEqual({ base: true, mid: true, top: true })
    expect(ui().soloRestore).toBeNull()
  })

  it('ends solo when another layer is shown by hand', () => {
    toggleSolo('mid')
    toggleLayerVisible('top')
    expect(visible()).toEqual({ base: false, mid: true, top: true })
    expect(ui().soloRestore).toBeNull()
  })

  it('undoes in one step', () => {
    toggleSolo('mid')
    expect(undoSteps()).toBe(1)
    useDoc.getState().undo()
    expect(visible()).toEqual({ base: true, mid: true, top: true })
  })
})

describe('row menu', () => {
  it('leaves the layer it was asked to duplicate the one in hand where the drawing takes no layer more', () => {
    whileTheStoreRefuses(() => duplicateLayer('base'))

    expect(order()).toHaveLength(3)
    expect(ui().activeLayerId).toBe('base')
  })

  it('duplicates a layer with its shapes and makes the copy active', () => {
    duplicateLayer('base')
    expect(order()).toHaveLength(4)
    const copy = doc().layers[1]
    expect(copy.name).toBe('Base copy')
    expect(ui().activeLayerId).toBe(copy.id)
    expect(Object.values(doc().nodes).filter((n) => n.layerId === copy.id)).toHaveLength(2)
  })

  it('duplicates a layer with the loops between its shapes, and says once how many found no room', () => {
    useDoc.getState().setDocument(withManyHomeLoops(sample(), LIMITS.loops - 3))
    const store = useDoc.getState()
    const [d, e] = ['d', 'e'].map((label) => store.addNode({ layerId: 'mid', x: 0, z: 0, label }))
    store.addHomeLoop({ home: 'c', end: d })
    store.addHomeLoop({ home: d, end: e })
    useUI.setState({ toasts: [] })

    duplicateLayer('mid')

    const copy = doc().layers[2].id
    expect(homeLoopsOf(doc()).filter((loop) => doc().nodes[loop.home].layerId === copy)).toHaveLength(1)
    expect(ui().toasts.map((toast) => toast.message)).toEqual([homeLoopsNotCopiedSentence(1)])
  })

  it('deletes a layer with its shapes, says so, and carries on with the neighbour below', () => {
    deleteLayer('mid')
    expect(order()).toEqual(['base', 'top'])
    expect(doc().nodes.c).toBeUndefined()
    expect(doc().edges.bc).toBeUndefined()
    expect(ui().activeLayerId).toBe('base')
    expect(ui().toasts).toHaveLength(1)
    expect(ui().toasts[0].message).toMatch(/^Deleted layer “Mid” with 1 shape\. /)
  })

  it('carries on with the neighbour above when the bottom layer goes', () => {
    deleteLayer('base')
    expect(ui().activeLayerId).toBe('mid')
    expect(ui().toasts[0].message).toMatch(/with 2 shapes/)
  })

  it('brings a deleted layer back with one undo', () => {
    deleteLayer('mid')
    expect(undoSteps()).toBe(1)
    useDoc.getState().undo()
    expect(order()).toEqual(['base', 'mid', 'top'])
    expect(doc().nodes.c.layerId).toBe('mid')
  })

  it('never deletes the last layer, and says why', () => {
    deleteLayer('top')
    deleteLayer('mid')
    deleteLayer('base')
    expect(order()).toEqual(['base'])
    expect(ui().toasts.map((t) => t.message)).toEqual([
      expect.stringMatching(/^Deleted layer “Top”/),
      expect.stringMatching(/^Deleted layer “Mid”/),
      'This is the only layer, so it stays. A diagram always has at least one.',
    ])
    expect(undoSteps()).toBe(2)
  })

  it('selects every shape on the layer and the connectors between them', () => {
    selectLayerContents('base')
    expect(ui().selection).toEqual({ nodeIds: ['a', 'b'], edgeIds: ['ab'] })
    expect(ui().activeLayerId).toBe('base')
  })

  it('moves the selection to a layer in one undo step and says so', () => {
    // A shape stays on mid: a layer that loses its last shape goes by itself, as a step of its own (./leftEmpty.ts).
    useDoc.getState().apply((d) => void (d.nodes.d = createNode({ id: 'd', layerId: 'mid' })), { history: false })
    useUI.getState().select({ nodeIds: ['a', 'c'] })
    moveSelectionTo('top')
    expect(doc().nodes.a.layerId).toBe('top')
    expect(doc().nodes.c.layerId).toBe('top')
    expect(doc().nodes.b.layerId).toBe('base')
    expect(undoSteps()).toBe(1)
    expect(ui().activeLayerId).toBe('top')
    expect(ui().toasts[0].message).toBe('Moved 2 shapes to “Top”.')
    // the shapes stay selected
    expect(ui().selection.nodeIds).toEqual(['a', 'c'])
  })

  it('does nothing when the selection is already on that layer', () => {
    useUI.getState().select({ nodeIds: ['a', 'b'] })
    moveSelectionTo('base')
    expect(undoSteps()).toBe(0)
    expect(ui().toasts).toHaveLength(0)
  })
})

describe('reordering', () => {
  it('moves a layer to a stack index in one undo step', () => {
    moveLayerTo('base', 2)
    expect(order()).toEqual(['mid', 'top', 'base'])
    expect(undoSteps()).toBe(1)
    useDoc.getState().undo()
    expect(order()).toEqual(['base', 'mid', 'top'])
  })

  it('nudges the active layer up and down, stopping at the ends', () => {
    nudgeActiveLayer('up')
    expect(order()).toEqual(['mid', 'base', 'top'])
    nudgeActiveLayer('up')
    nudgeActiveLayer('up')
    expect(order()).toEqual(['mid', 'top', 'base'])
    nudgeActiveLayer('down')
    expect(order()).toEqual(['mid', 'base', 'top'])
  })
})

describe('footer settings', () => {
  it('makes a whole slider drag one undo step', () => {
    const before = doc().settings.layerSpacing
    beginSpread()
    setSpread(300)
    setSpread(360)
    setSpread(420)
    endSpread()
    expect(doc().settings.layerSpacing).toBe(420)
    expect(undoSteps()).toBe(1)
    useDoc.getState().undo()
    expect(doc().settings.layerSpacing).toBe(before)
  })

  it('keeps the spread inside its range and whole', () => {
    setSpread(-50)
    expect(doc().settings.layerSpacing).toBe(0)
    setSpread(9999)
    expect(doc().settings.layerSpacing).toBe(600)
    setSpread(123.4)
    expect(doc().settings.layerSpacing).toBe(123)
  })

  it('does not record a step for a drag that ends where it started', () => {
    const before = doc().settings.layerSpacing
    beginSpread()
    setSpread(before)
    endSpread()
    expect(undoSteps()).toBe(0)
  })

  it('toggles the sheets', () => {
    const sheets = doc().settings.showLayerPlanes
    toggleSheets()
    expect(doc().settings.showLayerPlanes).toBe(!sheets)
  })

  it('switches focus on for the active layer and off again', () => {
    useUI.getState().setActiveLayer('mid')
    setLayerFocus(true)
    expect(focus()).toEqual(['mid'])
    setLayerFocus(false)
    expect(focus()).toEqual([])
  })

  it('switches focus off however many layers are in it', () => {
    toggleLayerFocus('base')
    toggleLayerFocus('top')
    setLayerFocus(false)
    expect(focus()).toEqual([])
  })

  it('leaves the layers in focus alone when the switch is already where it was put', () => {
    toggleLayerFocus('base')
    toggleLayerFocus('top')
    setLayerFocus(true)
    expect(focus()).toEqual(['base', 'top'])
    setLayerFocus(false)
    setLayerFocus(false)
    expect(focus()).toEqual([])
  })

  it('switches the fading of layers the camera zooms through off and on', () => {
    setDive(false)
    expect(ui().dive).toBe(false)
    setDive(false)
    expect(ui().dive).toBe(false)
    setDive(true)
    expect(ui().dive).toBe(true)
  })

  it('switches the revealing of lower layers as the camera zooms in on and off', () => {
    setReveal(true)
    expect(ui().reveal).toBe(true)
    setReveal(true)
    expect(ui().reveal).toBe(true)
    setReveal(false)
    expect(ui().reveal).toBe(false)
  })

  it('keeps the fade and the reveal apart: each switch moves only its own setting', () => {
    setReveal(true)
    expect(ui().dive).toBe(true)
    setDive(false)
    expect(ui().reveal).toBe(true)
    setReveal(false)
    expect(ui().dive).toBe(false)
  })

  it('does not touch the document or the undo history for any of them', () => {
    const before = doc()
    setLayerFocus(true)
    setDive(false)
    setReveal(true)
    expect(doc()).toBe(before)
    expect(undoSteps()).toBe(0)
  })
})

describe('layers in focus', () => {
  it('adds a layer from its menu and takes it out again (a Cmd-click ticks the row now)', () => {
    toggleLayerFocus('mid')
    expect(focus()).toEqual(['mid'])
    toggleLayerFocus('top')
    expect(focus()).toEqual(['mid', 'top'])
    toggleLayerFocus('mid')
    expect(focus()).toEqual(['top'])
    toggleLayerFocus('top')
    expect(focus()).toEqual([])
  })

  it('keeps the active layer among the layers in focus', () => {
    // base is active and not in focus: the work moves to the layer that is
    toggleLayerFocus('mid')
    expect(ui().activeLayerId).toBe('mid')
    // adding another leaves it where it is
    toggleLayerFocus('top')
    expect(ui().activeLayerId).toBe('mid')
    // taking the active layer out moves the work to one that is still in focus
    toggleLayerFocus('mid')
    expect(focus()).toEqual(['top'])
    expect(ui().activeLayerId).toBe('top')
  })

  it('leaves the active layer where it is when the last layer goes out of focus', () => {
    toggleLayerFocus('mid')
    toggleLayerFocus('mid')
    expect(focus()).toEqual([])
    expect(ui().activeLayerId).toBe('mid')
  })

  it('ignores a layer that does not exist', () => {
    toggleLayerFocus('nope')
    expect(focus()).toEqual([])
  })

  it('makes a plainly clicked layer active without turning focus on', () => {
    pickLayer('top')
    expect(ui().activeLayerId).toBe('top')
    expect(focus()).toEqual([])
  })

  it('moves the focus to a plainly clicked layer, alone', () => {
    toggleLayerFocus('base')
    toggleLayerFocus('mid')
    pickLayer('top')
    expect(focus()).toEqual(['top'])
    expect(ui().activeLayerId).toBe('top')
    // also when the clicked layer was one of several in focus
    toggleLayerFocus('mid')
    pickLayer('mid')
    expect(focus()).toEqual(['mid'])
    expect(ui().activeLayerId).toBe('mid')
  })

  it('keeps the same focus list when the only layer in focus is clicked again', () => {
    toggleLayerFocus('mid')
    const before = focus()
    pickLayer('mid')
    expect(focus()).toBe(before)
  })

  it('keeps several layers in focus when one of them becomes active through its menu', () => {
    toggleLayerFocus('base')
    toggleLayerFocus('mid')
    activateLayer('mid')
    expect(focus()).toEqual(['base', 'mid'])
    expect(ui().activeLayerId).toBe('mid')
  })

  it('takes the focus along when a layer outside it becomes active', () => {
    toggleLayerFocus('base')
    toggleLayerFocus('mid')
    renameLayer('top')
    expect(ui().activeLayerId).toBe('top')
    expect(focus()).toEqual(['top'])
  })

  it('steps to a neighbouring layer and takes the focus along', () => {
    setLayerFocus(true)
    expect(focus()).toEqual(['base'])
    stepActiveLayer('up')
    expect(ui().activeLayerId).toBe('mid')
    expect(focus()).toEqual(['mid'])
  })

  it('focuses on one layer from its menu, whatever was in focus', () => {
    focusOnLayer('top')
    expect(focus()).toEqual(['top'])
    expect(ui().activeLayerId).toBe('top')
    toggleLayerFocus('base')
    focusOnLayer('base')
    expect(focus()).toEqual(['base'])
    expect(ui().activeLayerId).toBe('base')
    focusOnLayer('nope')
    expect(focus()).toEqual(['base'])
  })

  it('puts a new layer in focus when it is added while focus is on', () => {
    setLayerFocus(true)
    addLayer('above')
    expect(focus()).toEqual([ui().activeLayerId])
    expect(order().indexOf(ui().activeLayerId)).toBe(1)
  })

  it('drops a deleted layer from the focus and carries on with one that is still in it', () => {
    toggleLayerFocus('base')
    toggleLayerFocus('top')
    deleteLayer('top')
    expect(order()).toEqual(['base', 'mid'])
    expect(focus()).toEqual(['base'])
    expect(ui().activeLayerId).toBe('base')
  })

  it('stays focused, on the neighbour, when the only layer in focus is deleted', () => {
    toggleLayerFocus('top')
    deleteLayer('top')
    expect(focus()).toEqual(['mid'])
    expect(ui().activeLayerId).toBe('mid')
  })

  it('does not turn focus on by deleting a layer', () => {
    deleteLayer('top')
    expect(focus()).toEqual([])
    expect(ui().activeLayerId).toBe('mid')
  })
})
