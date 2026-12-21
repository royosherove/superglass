import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { HIDE_LAYER_HERE, layerHideCommands } from '../../commands/defs/layerHide'
import { liveChord, registerCommands, unregisterCommands } from '../../commands/registry'
import { hiddenByPerson, useUI } from '../../store/uiStore'
import type { MenuActionItem, MenuItem } from '../kit'
import { FOCUS_ON_TICKED } from './focusWords'
import { layerMenuItems } from './layerMenu'
import { tagMenuItems } from './tagMenu'
import { setTick, tickedIds } from './ticks'

/** Stack bottom → top: base, mid, top. One shape on base. No commands are registered here. */
function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  const node = createNode({ id: 'a', layerId: 'base' })
  doc.nodes[node.id] = node
  return doc
}

function actions(items: MenuItem[]): MenuActionItem[] {
  return items.filter((item): item is MenuActionItem => item.type === undefined || item.type === 'item')
}

function item(layerId: string, itemId: string): MenuActionItem | undefined {
  return actions(layerMenuItems(layerId)).find((entry) => entry.id === itemId)
}

const ui = () => useUI.getState()

let stopSync = () => {}

beforeEach(() => {
  useDoc.getState().setDocument(sample())
  useUI.setState({
    activeLayerId: 'base',
    selection: { nodeIds: [], edgeIds: [] },
    soloRestore: null,
    focusLayerIds: [],
  })
  stopSync = startStoreSync()
})

afterEach(() => stopSync())

describe('the focus items of a layer menu', () => {
  it('offers to focus on the layer while nothing is in focus', () => {
    expect(item('mid', 'focus')?.label).toBe('Dim the other layers')
    expect(item('mid', 'focus-toggle')).toBeUndefined()
    item('mid', 'focus')?.onSelect?.()
    expect(ui().focusLayerIds).toEqual(['mid'])
    expect(ui().activeLayerId).toBe('mid')
  })

  it('offers the way out on the only layer in focus', () => {
    ui().setFocusLayers(['mid'])
    expect(item('mid', 'focus')?.label).toBe('Turn dimming off')
    expect(item('mid', 'focus-toggle')).toBeUndefined()
    item('mid', 'focus')?.onSelect?.()
    expect(ui().focusLayerIds).toEqual([])
  })

  it('offers to narrow the focus to one of several layers, or to take it out', () => {
    ui().setFocusLayers(['base', 'mid'])
    expect(item('mid', 'focus')?.label).toBe('Dim all but this layer')
    expect(item('mid', 'focus-toggle')?.label).toBe('Dim this layer too')
    item('mid', 'focus-toggle')?.onSelect?.()
    expect(ui().focusLayerIds).toEqual(['base'])
    ui().setFocusLayers(['base', 'mid'])
    item('mid', 'focus')?.onSelect?.()
    expect(ui().focusLayerIds).toEqual(['mid'])
    expect(ui().activeLayerId).toBe('mid')
  })

  it('offers to add a layer that is out of focus', () => {
    ui().setFocusLayers(['base'])
    expect(item('top', 'focus')?.label).toBe('Dim all but this layer')
    expect(item('top', 'focus-toggle')?.label).toBe('Add to the layers that stay bright')
    item('top', 'focus-toggle')?.onSelect?.()
    expect(ui().focusLayerIds).toEqual(['base', 'top'])
    // the work stays on the layer it was on
    expect(ui().activeLayerId).toBe('base')
  })

  it('keeps the focus items between the solo item and the delete item', () => {
    ui().setFocusLayers(['base', 'mid'])
    const ids = actions(layerMenuItems('mid')).map((entry) => entry.id)
    expect(ids).toEqual(['rename', 'duplicate', 'merge-down', 'split', 'select-all', 'solo', 'cut', 'hide-here', 'sheet-solid', 'sheet-outline', 'shape-of-sheet', 'focus', 'focus-toggle', 'delete'])
  })

  it('hides a layer in this window alone with “Hide here”; while it is hidden here the same row reads “Bring back” and brings that layer back alone', () => {
    const row = (id: string) => item(id, 'hide-here')!
    expect([row('mid').label, row('mid').description]).toEqual(['Hide here', 'In this window only. Nothing is saved'])
    const before = useDoc.getState().doc
    row('mid').onSelect?.()
    row('top').onSelect?.()
    expect([ui().asideLayerIds, hiddenByPerson(ui())]).toEqual([['mid', 'top'], ['mid', 'top']])
    expect([row('mid').label, row('mid').description, row('mid').shortcut]).toEqual(['Bring back', undefined, undefined])
    row('mid').onSelect?.()
    expect(ui().asideLayerIds).toEqual(['top'])
    expect(useDoc.getState().doc).toBe(before)
    expect(actions(layerMenuItems('top')).filter((entry) => entry.id === 'hide-here')).toHaveLength(1)
  })

  it('greys “Hide here” with what to do first where the list on the stage could not show the way back, as with the interface hidden, where the menu of a name tag still opens; “Bring back” stays live', () => {
    const row = (id: string) => item(id, 'hide-here')!
    expect(row('mid').disabled).toBeFalsy()
    useUI.setState({ showUI: false })
    expect([row('mid').label, row('mid').disabled]).toEqual(['Hide here', true])
    expect(row('mid').description).toMatch(/^Show the interface first( \(.+\))?$/)
    useUI.setState({ showUI: true })
    expect([row('mid').disabled, row('mid').description]).toEqual([false, 'In this window only. Nothing is saved'])
    row('mid').onSelect?.()
    useUI.setState({ showUI: false })
    expect([row('mid').label, row('mid').disabled, row('mid').description]).toEqual(['Bring back', false, undefined])
    row('mid').onSelect?.()
    expect(ui().asideLayerIds).toEqual([])
    useUI.setState({ showUI: true })
  })

  it('shows the key of “Hide layer here” only on the row of the layer in hand, as the row of the cut does', () => {
    registerCommands(layerHideCommands())
    const keys = (id: string) => item(id, 'hide-here')!.shortcut
    expect([keys(ui().activeLayerId), keys('top')]).toEqual([liveChord(HIDE_LAYER_HERE), undefined])
    expect(keys(ui().activeLayerId)).toBeTruthy()
    unregisterCommands([HIDE_LAYER_HERE])
  })

  it('offers the sheet solid or see-through, whichever applies, and both for a sheet in between; the outline wherever the sheet has a surface', () => {
    const sheetItems = () => actions(layerMenuItems('mid')).filter((entry) => entry.id?.startsWith('sheet-'))
    expect(sheetItems().map((entry) => entry.label)).toEqual(['Make the sheet solid', 'Show only the outline of the sheet'])
    sheetItems()[0].onSelect?.()
    expect(useDoc.getState().doc.layers.find((l) => l.id === 'mid')?.solid).toBe(1)
    expect(sheetItems().map((entry) => entry.label)).toEqual(['Make the sheet see-through', 'Show only the outline of the sheet'])
    useDoc.getState().updateLayer('mid', { solid: 0.5 })
    expect(sheetItems().map((entry) => entry.label)).toEqual(['Make the sheet solid', 'Make the sheet see-through', 'Show only the outline of the sheet'])
    sheetItems()[1].onSelect?.()
    // A see-through sheet keeps no number: the layer is as a file from before has it.
    expect('solid' in (useDoc.getState().doc.layers.find((l) => l.id === 'mid') ?? {})).toBe(false)
    // Each was one undo step.
    useDoc.getState().undo()
    expect(useDoc.getState().doc.layers.find((l) => l.id === 'mid')?.solid).toBe(0.5)
  })

  it('a row that is ticked alone keeps the items for its own sheet', () => {
    setTick('mid', true)
    expect(item('mid', 'sheet-solid')?.label).toBe('Make the sheet solid')
    item('mid', 'sheet-solid')?.onSelect?.()
    expect(useDoc.getState().doc.layers.map((l) => l.solid ?? 0)).toEqual([0, 1, 0])
  })

  it('has nothing to offer for a layer that is gone', () => {
    expect(layerMenuItems('nope')).toEqual([])
  })
})

describe('the two sheet items while mid and top are ticked, top’s sheet solid and mid’s see-through', () => {
  const solid = () => useDoc.getState().doc.layers.map((l) => l.solid ?? 0)
  const sheetLabels = (layerId: string) =>
    actions(layerMenuItems(layerId))
      .filter((entry) => entry.id.startsWith('sheet-'))
      .map((entry) => entry.label)

  beforeEach(() => {
    useDoc.getState().updateLayer('top', { solid: 1 })
    setTick('mid', true)
    setTick('top', true)
  })

  it('on a ticked row say how many sheets they set; both are offered, for the ticked sheets differ', () => {
    expect(sheetLabels('top')).toEqual(['Make the 2 ticked sheets solid', 'Make the 2 ticked sheets see-through', 'Show only the outlines of the 2 ticked sheets'])
  })

  it('on a ticked row “solid” makes every ticked sheet solid, and no other', () => {
    item('mid', 'sheet-solid')?.onSelect?.()
    expect(solid()).toEqual([0, 1, 1])
  })

  it('on a ticked row “see-through” makes every ticked sheet see-through, and no other', () => {
    useDoc.getState().updateLayer('base', { solid: 0.5 })
    item('top', 'sheet-see-through')?.onSelect?.()
    expect(solid()).toEqual([0.5, 0, 0])
  })

  it('once the ticked sheets are all solid, only “see-through” is left to offer', () => {
    item('mid', 'sheet-solid')?.onSelect?.()
    expect(sheetLabels('mid')).toEqual(['Make the 2 ticked sheets see-through', 'Show only the outlines of the 2 ticked sheets'])
  })

  it('an item is one undo step, which puts every ticked sheet back where it stood', () => {
    const before = useDoc.getState().past.length
    item('top', 'sheet-see-through')?.onSelect?.()
    expect(useDoc.getState().past.length).toBe(before + 1)
    useDoc.getState().undo()
    expect(solid()).toEqual([0, 0, 1])
  })

  it('the row that is not ticked still says “the sheet”', () => {
    expect(sheetLabels('base')).toEqual(['Make the sheet solid', 'Show only the outline of the sheet'])
  })

  it('the row that is not ticked sets its own sheet alone', () => {
    item('base', 'sheet-solid')?.onSelect?.()
    expect(solid()).toEqual([1, 0, 1])
  })
})

describe('merging from a layer menu', () => {
  const names = () => useDoc.getState().doc.layers.map((l) => l.name)

  it('merges a row down into the one below, and says why the bottom layer cannot be', () => {
    expect(item('base', 'merge-down')).toMatchObject({
      label: 'Merge down',
      disabled: true,
      description: 'Base is the bottom layer: there is no layer below to merge it into',
    })
    expect(item('top', 'merge-down')).toMatchObject({ disabled: false, description: undefined })
    item('top', 'merge-down')?.onSelect?.()
    expect(names()).toEqual(['Base', 'Mid'])
    expect(ui().activeLayerId).toBe('mid')
  })

  it('refuses to merge a locked layer down, or into a locked one', () => {
    useDoc.getState().updateLayer('mid', { locked: true })
    expect(item('mid', 'merge-down')).toMatchObject({ disabled: true, description: 'Mid is locked: unlock it to merge it' })
    expect(item('top', 'merge-down')).toMatchObject({ disabled: true, description: 'Mid is locked: unlock it to merge into it' })
  })

  it('offers to merge the ticked layers only when two or more are ticked', () => {
    expect(item('mid', 'merge')).toBeUndefined()
    setTick('mid', true)
    expect(item('mid', 'merge')).toBeUndefined()
    setTick('top', true)
    // On a row that is not ticked: the ticked layers, into the topmost of them, as the hotkey does.
    expect(item('base', 'merge')?.label).toBe('Merge the ticked layers')
    // While layers are ticked, "Merge down" stands back and says so.
    expect(item('base', 'merge-down')?.disabled).toBe(true)
    expect(item('top', 'merge-down')?.description).toBe('Untick the layers to merge one layer down, or merge the ticked layers')
    item('base', 'merge')?.onSelect?.()
    expect(names()).toEqual(['Base', 'Top'])
    expect(tickedIds()).toEqual([])
  })

  it('merges into the ticked row whose menu it is', () => {
    setTick('base', true)
    setTick('top', true)
    expect(item('base', 'merge')?.label).toBe('Merge the ticked layers into this one')
    item('base', 'merge')?.onSelect?.()
    expect(names()).toEqual(['Base', 'Mid'])
    expect(useDoc.getState().doc.nodes.a.layerId).toBe('base')
    expect(ui().activeLayerId).toBe('base')
  })

  it('greys the merge out, with the reason, while one of the ticked layers is locked', () => {
    setTick('base', true)
    setTick('top', true)
    useDoc.getState().updateLayer('top', { locked: true })
    expect(item('mid', 'merge')).toMatchObject({ disabled: true, description: 'Top is locked: unlock it to merge it' })
  })
})

describe('the ticked layers in a layer menu', () => {
  const visible = () => Object.fromEntries(useDoc.getState().doc.layers.map((l) => [l.id, l.visible]))
  const tickedItems = (layerId: string) =>
    actions(layerMenuItems(layerId))
      .map((entry) => entry.id)
      .filter((entry) => entry.startsWith('ticked-'))

  it('offers what the bar does on a row that is ticked while others are, and nowhere else', () => {
    expect(tickedItems('mid')).toEqual([])
    setTick('mid', true)
    expect(tickedItems('mid')).toEqual([])
    setTick('top', true)
    expect(tickedItems('mid')).toEqual(['ticked-only', 'ticked-hide', 'ticked-show', 'ticked-lock', 'ticked-delete'])
    expect(tickedItems('base')).toEqual([])
    // Under a heading that says how many they are.
    expect(layerMenuItems('mid')).toContainEqual({ type: 'label', label: '2 layers ticked' })
  })

  it('focuses on the ticked layers, which hides the others, and offers the way back', () => {
    setTick('mid', true)
    setTick('top', true)
    expect(item('mid', 'ticked-only')?.label).toBe(FOCUS_ON_TICKED)
    item('mid', 'ticked-only')?.onSelect?.()
    expect(visible()).toEqual({ base: false, mid: true, top: true })
    expect(item('mid', 'ticked-only')?.label).toBe('Show the other layers again')
    item('mid', 'ticked-only')?.onSelect?.()
    expect(visible()).toEqual({ base: true, mid: true, top: true })
  })

  it('hides, shows, locks and deletes them', () => {
    setTick('mid', true)
    setTick('top', true)
    expect(item('mid', 'ticked-show')?.disabled).toBe(true)
    item('mid', 'ticked-hide')?.onSelect?.()
    expect(visible()).toEqual({ base: true, mid: false, top: false })
    expect(item('mid', 'ticked-hide')?.disabled).toBe(true)
    item('mid', 'ticked-show')?.onSelect?.()
    expect(visible()).toEqual({ base: true, mid: true, top: true })
    expect(item('mid', 'ticked-lock')?.label).toBe('Lock the ticked layers')
    item('mid', 'ticked-lock')?.onSelect?.()
    expect(useDoc.getState().doc.layers.map((l) => l.locked)).toEqual([false, true, true])
    expect(item('mid', 'ticked-lock')?.label).toBe('Unlock the ticked layers')
    expect(item('mid', 'ticked-delete')).toMatchObject({ danger: true, disabled: false })
    item('mid', 'ticked-delete')?.onSelect?.()
    expect(useDoc.getState().doc.layers.map((l) => l.id)).toEqual(['base'])
  })

  it('does not offer to delete every layer', () => {
    for (const id of ['base', 'mid', 'top']) setTick(id, true)
    expect(item('mid', 'ticked-delete')).toMatchObject({
      disabled: true,
      description: 'A diagram always has at least one layer: untick one to delete the others',
    })
  })
})

describe('the row "Split layer" of a layer menu', () => {
  /** Three more shapes on the layer of the one shape, so that some of them can be selected and some stay. */
  function fourOnBase(): void {
    useDoc.getState().apply((draft) => {
      for (const id of ['b', 'c', 'd']) draft.nodes[id] = createNode({ id, layerId: 'base' })
    })
  }
  const select = (...nodeIds: string[]) => useUI.setState({ selection: { nodeIds, edgeIds: [] } })

  it('stands once, right after the rows of the merge, in the menu of a row and in the menu of a name on the stage', () => {
    setTick('mid', true)
    setTick('top', true)
    const ofRow = actions(layerMenuItems('base')).map((entry) => entry.id)
    expect(ofRow.slice(0, 5)).toEqual(['rename', 'duplicate', 'merge-down', 'merge', 'split'])
    const ofName = actions(tagMenuItems('base', { x: 0, y: 0 })).map((entry) => entry.id)
    expect([ofRow, ofName].map((ids) => ids.filter((id) => id === 'split'))).toEqual([['split'], ['split']])
    expect(item('base', 'split')).toMatchObject({ label: 'Split layer', shortcut: undefined })
  })

  it.each([
    [['a', 'b', 'c'], '3 selected shapes go to a new layer beside this one'],
    [['a'], '1 selected shape goes to a new layer beside this one'],
    [[], 'Adds an empty layer beside this one'],
  ])('with %j selected says under its name: %s', (selected, line) => {
    fourOnBase()
    select(...selected)
    expect(item('base', 'split')).toMatchObject({ disabled: false, description: line })
  })

  it('is greyed out with the reason under its name where the layer cannot be split', () => {
    fourOnBase()
    select('a', 'b', 'c', 'd')
    expect(item('base', 'split')).toMatchObject({ disabled: true, description: 'Every shape on “Base” is selected: leave one out, or drag the layer by its name to move it whole' })
    useDoc.getState().updateLayer('mid', { locked: true })
    expect(item('mid', 'split')).toMatchObject({ disabled: true, description: '“Mid” is locked: unlock it to split it' })
  })

  it('splits the layer of its row: the new layer stands after it and is the one in hand', () => {
    fourOnBase()
    select('a', 'b')
    item('base', 'split')?.onSelect?.()
    const { layers, nodes } = useDoc.getState().doc
    expect(layers.map((layer) => layer.name)).toEqual(['Base', 'Base 2', 'Mid', 'Top'])
    expect([nodes.a.layerId, nodes.b.layerId, nodes.c.layerId]).toEqual([layers[1].id, layers[1].id, 'base'])
    expect(ui().activeLayerId).toBe(layers[1].id)
  })
})
