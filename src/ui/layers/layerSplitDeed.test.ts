import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { storeyRuns } from '../../model/storey'
import type { ArchDocument } from '../../model/types'
import { layerCut, layersAboveCut, setLayerCut } from '../../scene/layerDive'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { splitGoesLine, splitMessage } from './layerMath'
import { splitFrom, splitLayerNow, splitRefusalFor, splitRowSays } from './layerSplitDeed'

/** Stack bottom to top: cellar, shop, attic. Four shapes on the shop and one in the attic. No commands are registered here. */
function house(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Cellar', 0, 'cellar'), createLayer('Shop', 1, 'shop'), createLayer('Attic', 2, 'attic')]
  doc.groundLayerId = 'cellar'
  for (const [at, id] of ['till', 'shelf', 'door', 'lamp'].entries()) doc.nodes[id] = createNode({ id, layerId: 'shop', x: at * 200, z: 0 })
  doc.nodes.trunk = createNode({ id: 'trunk', layerId: 'attic', x: 0, z: 0 })
  return doc
}

const ui = () => useUI.getState()
const doc = () => useDoc.getState().doc
const said = () => ui().toasts.map((toast) => toast.message)
const storeys = () => storeyRuns(doc().layers).map((run) => run.map((layer) => layer.name))
const select = (...nodeIds: string[]) => useUI.setState({ selection: { nodeIds, edgeIds: [] } })

beforeEach(() => {
  useDoc.getState().setDocument(house())
  useUI.setState({ activeLayerId: 'cellar', selection: { nodeIds: [], edgeIds: [] }, focusLayerIds: [], toasts: [] })
})

describe('what the row "Split layer" says under its name', () => {
  it.each([
    [3, 0, '3 selected shapes go to a new layer beside this one'],
    [1, 0, '1 selected shape goes to a new layer beside this one'],
    [0, 0, 'Adds an empty layer beside this one'],
    [2, 1, '2 selected shapes go to a new layer beside this one; 1 locked shape stays'],
    [0, 2, 'Adds an empty layer beside this one; 2 locked shapes stay'],
  ])('%i that go and %i locked: %s', (goes, locked, line) => {
    expect(splitGoesLine(goes, locked)).toBe(line)
  })

  it('counts the selected shapes of that layer alone, and says the reason where the layer cannot be split', () => {
    select('till', 'door', 'trunk')
    expect(splitRowSays('shop')).toEqual({ line: '2 selected shapes go to a new layer beside this one', refused: false })
    expect(splitRowSays('cellar')).toEqual({ line: 'Adds an empty layer beside this one', refused: false })
    expect(splitRowSays('attic')).toEqual({ line: 'Every shape on “Attic” is selected: leave one out, or drag the layer by its name to move it whole', refused: true })
  })
})

describe('the toast after a split', () => {
  it('says how many shapes went, the name of the new layer, how many locked ones stayed and the way back', () => {
    expect(splitMessage(3, 'Shop 2', { name: 'Shop' }, 0, 'Ctrl+Z')).toBe('Moved 3 shapes to the new layer “Shop 2” beside “Shop”. Ctrl+Z takes it back.')
    expect(splitMessage(1, 'Shop 2', { name: 'Shop' }, 2, undefined)).toBe('Moved 1 shape to the new layer “Shop 2” beside “Shop”; 2 locked shapes stay. Undo takes it back.')
    expect(splitMessage(0, 'Layer 2', { name: ' ' }, 0, 'Ctrl+Z')).toBe('Added the empty layer “Layer 2” beside “Unnamed layer”. Ctrl+Z takes it back.')
  })
})

describe('a layer split by hand', () => {
  it('leaves the new layer in hand and the shapes that went selected, and says it once', () => {
    select('till', 'door', 'trunk')
    splitLayerNow('shop')
    const half = doc().layers[2]
    expect(storeys()).toEqual([['Cellar'], ['Shop', 'Shop 2'], ['Attic']])
    expect(ui().activeLayerId).toBe(half.id)
    expect(ui().selection.nodeIds).toEqual(['till', 'door', 'trunk'])
    expect([doc().nodes.till.layerId, doc().nodes.door.layerId, doc().nodes.trunk.layerId, doc().nodes.shelf.layerId]).toEqual([half.id, half.id, 'attic', 'shop'])
    expect(said()).toHaveLength(1)
    expect(said()[0]).toMatch(/^Moved 2 shapes to the new layer “Shop 2” beside “Shop”\. .+ takes it back\.$/)
  })

  it('with no command registered the row of a menu splits its own layer, which is the one in hand first', () => {
    splitFrom('shop')
    expect(storeys()).toEqual([['Cellar'], ['Shop', 'Shop 2'], ['Attic']])
    expect(ui().activeLayerId).toBe(doc().layers[2].id)
    expect(said()[0]).toMatch(/^Added the empty layer “Shop 2” beside “Shop”\. /)
  })

  it('splits the layer in hand where none is named', () => {
    useUI.setState({ activeLayerId: 'attic' })
    splitLayerNow()
    expect(storeys()).toEqual([['Cellar'], ['Shop'], ['Attic', 'Attic 2']])
  })

  it('is one step of Undo', () => {
    select('till')
    const before = doc()
    splitLayerNow('shop')
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  it('does nothing and says nothing where the layer cannot be split', () => {
    select('till', 'shelf', 'door', 'lamp')
    const before = doc()
    expect(splitRefusalFor('shop')).toBe('Every shape on “Shop” is selected: leave one out, or drag the layer by its name to move it whole')
    splitLayerNow('shop')
    splitFrom('shop')
    useDoc.getState().updateLayer('cellar', { locked: true })
    const locked = doc()
    expect(splitRefusalFor()).toBe('“Cellar” is locked: unlock it to split it')
    splitLayerNow()
    expect(splitRefusalFor('nowhere')).toBe('There is no layer to split')
    expect([before.layers.length, doc()]).toEqual([3, locked])
    expect(said()).toEqual([])
  })
})

describe('a layer above the cut of a dive', () => {
  afterEach(() => setLayerCut(doc(), null))

  it('splits, and its new half is above the cut with it', () => {
    setLayerCut(doc(), 'cellar')
    select('till')
    expect(splitRefusalFor('shop')).toBeNull()
    splitLayerNow('shop')
    expect(storeys()).toEqual([['Cellar'], ['Shop', 'Shop 2'], ['Attic']])
    expect(layersAboveCut(doc(), layerCut())).toEqual(['shop', ui().activeLayerId, 'attic'])
  })
})
