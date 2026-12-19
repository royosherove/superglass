import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { keepSheetShape, sheetShapeOf } from '../../model/layerSheet'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import type { MenuActionItem, MenuItem } from '../kit'
import { layerMenuItems } from './layerMenu'
import { SHEET_SHAPE } from './sheetShapes'
import { setTick } from './ticks'

/** Stack bottom to top: base, mid, top. The sheet of top is a diamond. */
function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  doc.nodes.a = createNode({ id: 'a', layerId: 'base' })
  keepSheetShape(doc.layers[2], 'diamond')
  return doc
}

const store = () => useDoc.getState()
const layer = (id: string) => store().doc.layers.find((entry) => entry.id === id)!
const isAction = (entry: MenuItem): entry is MenuActionItem => entry.type === undefined || entry.type === 'item'
const row = (layerId: string) => layerMenuItems(layerId).filter(isAction).find((entry) => entry.id === 'shape-of-sheet')!
const choices = (layerId: string) => (row(layerId).submenu ?? []).filter(isAction)
const choose = (layerId: string, name: string) => choices(layerId).find((entry) => entry.label === name)?.onSelect?.()

let stopSync = () => {}

beforeEach(() => {
  store().setDocument(sample())
  useUI.setState({ activeLayerId: 'base', selection: { nodeIds: [], edgeIds: [] }, soloRestore: null, focusLayerIds: [] })
  for (const id of ['base', 'mid', 'top']) setTick(id, false)
  stopSync = startStoreSync()
})

afterEach(() => stopSync())

describe('the row “Sheet shape” of a layer menu', () => {
  it('is one row that opens the five outlines, the square first, and does nothing by itself', () => {
    expect(row('mid').label).toBe(SHEET_SHAPE)
    expect(row('mid').onSelect).toBeUndefined()
    expect(row('mid').shortcut).toBeUndefined()
    expect(choices('mid').map((entry) => entry.label)).toEqual(['Square', 'Rounded', 'Circle', 'Diamond', 'Hexagon'])
  })

  it('stands after the looks of the sheet', () => {
    const ids = layerMenuItems('mid').filter(isAction).map((entry) => entry.id)
    expect(ids.slice(ids.indexOf('sheet-solid'), ids.indexOf('sheet-solid') + 3)).toEqual(['sheet-solid', 'sheet-outline', 'shape-of-sheet'])
  })

  it('ticks the outline that the sheet has: the square for a layer that keeps no word', () => {
    expect(choices('mid').map((entry) => entry.checked)).toEqual([true, false, false, false, false])
    expect(choices('top').map((entry) => entry.checked)).toEqual([false, false, false, true, false])
  })

  it('gives the sheet of its layer the outline chosen, and Undo takes that back in one step', () => {
    choose('mid', 'Circle')
    expect(layer('mid').sheetShape).toBe('circle')
    expect([layer('base').sheetShape, layer('top').sheetShape]).toEqual([undefined, 'diamond'])
    store().undo()
    expect('sheetShape' in layer('mid')).toBe(false)
  })

  it('the square takes the word away', () => {
    choose('top', 'Square')
    expect('sheetShape' in layer('top')).toBe(false)
  })

  it('on a row ticked among others it turns every ticked sheet, says how many, and ticks an outline only where they all have it', () => {
    setTick('mid', true)
    setTick('top', true)
    expect(row('mid').label).toBe(`${SHEET_SHAPE} for the 2 ticked sheets`)
    expect(choices('mid').some((entry) => entry.checked)).toBe(false)
    choose('mid', 'Hexagon')
    expect(['base', 'mid', 'top'].map((id) => sheetShapeOf(layer(id)))).toEqual(['square', 'hexagon', 'hexagon'])
    expect(choices('top').map((entry) => entry.checked)).toEqual([false, false, false, false, true])
    store().undo()
    expect(['mid', 'top'].map((id) => sheetShapeOf(layer(id)))).toEqual(['square', 'diamond'])
    // A row that is not ticked acts on its own layer alone.
    expect(row('base').label).toBe(SHEET_SHAPE)
  })

  it('a word that this build does not draw reads as the square and stays where the square is chosen', () => {
    store().apply((d) => keepSheetShape(d.layers[1], 'star'))
    expect(choices('mid').map((entry) => entry.checked)).toEqual([true, false, false, false, false])
    choose('mid', 'Square')
    expect(layer('mid').sheetShape).toBe('star')
    choose('mid', 'Rounded')
    expect(layer('mid').sheetShape).toBe('rounded')
  })
})
