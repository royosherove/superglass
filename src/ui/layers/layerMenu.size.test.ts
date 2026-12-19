import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { keepSheetBox, sheetBoxKept } from '../../model/layerSheet'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import type { MenuActionItem } from '../kit'
import { AUTOMATIC_SIZE, layerMenuItems } from './layerMenu'
import { setTick } from './ticks'

/** Stack bottom to top: base, mid, top. Base and top keep a size of their sheets. */
function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  doc.nodes.a = createNode({ id: 'a', layerId: 'base' })
  keepSheetBox(doc.layers[0], { x: 0, z: 0, width: 1200, depth: 800 })
  keepSheetBox(doc.layers[2], { x: 40, z: 0, width: 600, depth: 400 })
  return doc
}

const store = () => useDoc.getState()
const kept = (id: string) => sheetBoxKept(store().doc.layers.find((layer) => layer.id === id)!)
const row = (layerId: string) => layerMenuItems(layerId).find((entry): entry is MenuActionItem => (entry.type === undefined || entry.type === 'item') && entry.id === 'automatic-size')

let stopSync = () => {}

beforeEach(() => {
  store().setDocument(sample())
  useUI.setState({ activeLayerId: 'base', selection: { nodeIds: [], edgeIds: [] }, soloRestore: null, focusLayerIds: [] })
  for (const id of ['base', 'mid', 'top']) setTick(id, false)
  stopSync = startStoreSync()
})

afterEach(() => stopSync())

describe('the item “Automatic size” of a layer menu', () => {
  it('is there only where the layer keeps a size of its sheet', () => {
    expect(row('base')?.label).toBe(AUTOMATIC_SIZE)
    expect(row('mid')).toBeUndefined()
  })

  it('takes the kept size from the sheet in one step of Undo, and is gone from the menu after it', () => {
    const was = kept('base')
    const steps = store().past.length
    row('base')!.onSelect?.()
    expect(kept('base')).toBeNull()
    expect(kept('top')).not.toBeNull()
    expect(row('base')).toBeUndefined()
    expect(store().past.length).toBe(steps + 1)
    store().undo()
    expect(kept('base')).toEqual(was)
  })

  it('on a ticked row among others says how many sheets, and takes the size from each that keeps one', () => {
    for (const id of ['base', 'mid', 'top']) setTick(id, true)
    const item = row('mid')!
    expect(item.label).toBe('Automatic size for the 3 ticked sheets')
    item.onSelect?.()
    expect([kept('base'), kept('mid'), kept('top')]).toEqual([null, null, null])
  })

  it('is greyed out on a locked layer with the reason under it, and sizes nothing there', () => {
    store().updateLayer('base', { locked: true })
    const was = kept('base')
    const item = row('base')!
    expect(item.disabled).toBe(true)
    expect(item.description).toBe('“Base” is locked: unlock it to size its sheet')
    item.onSelect?.()
    expect(kept('base')).toEqual(was)
  })

  it('on ticked rows sizes the unlocked layers alone and says how many locked ones kept their size', () => {
    useUI.setState({ toasts: [] })
    store().updateLayer('top', { locked: true })
    const was = kept('top')
    for (const id of ['base', 'mid', 'top']) setTick(id, true)
    const item = row('mid')!
    expect(item.disabled).toBeFalsy()
    expect(item.description).toBeUndefined()
    item.onSelect?.()
    expect([kept('base'), kept('top')]).toEqual([null, was])
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['1 locked layer kept the size of its sheet'])
  })

  it('is greyed out on ticked rows where every layer that keeps a size is locked', () => {
    for (const id of ['base', 'top']) store().updateLayer(id, { locked: true })
    for (const id of ['base', 'mid', 'top']) setTick(id, true)
    const item = row('mid')!
    expect(item.disabled).toBe(true)
    expect(item.description).toBe('These 2 layers are locked: unlock them to size their sheets')
  })
})
