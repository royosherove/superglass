// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { quoted } from '../api/labelSaid'
import { DID, HELD_PRESENTING } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { runCommand } from '../commands/registry'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { clearCut, pinCut } from '../scene/stage/sheets/layerCut'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { CUT_SAID } from './cutAsked'
import { applyAndTell } from './uiActions'

/*
 * The cut of a `focusLayers` action obeyed on a page, over the real registry of commands and the real stores:
 * where the cut stands, what the answer says shows, and what stays as it was. Counts, and no clock.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

/** A windmill of four layers, bottom to top, a shape on each and a connector from the lowest to the highest. */
function windmill(): ArchDocument {
  const doc = createDocument('Windmill')
  doc.layers = ['Mound', 'Stones', 'Gears', 'Sails'].map((name, at) => createLayer(name, at, name.toLowerCase()))
  doc.groundLayerId = 'mound'
  for (const { id } of doc.layers) doc.nodes[`on-${id}`] = createNode({ id: `on-${id}`, layerId: id, x: 0, z: 0, label: `On ${id}` })
  doc.edges.shaft = createEdge({ id: 'shaft', source: 'on-mound', target: 'on-sails' })
  return doc
}

const ui = () => useUI.getState()
const store = () => useDoc.getState()
const ask = async (action: object): Promise<string> => (await applyAndTell([{ type: 'focusLayers', ...action }]))[0].did
/** What no cut changes: the drawing, its revision and the steps of Undo. */
const kept = (): unknown => [store().doc, store().revision, store().past.length]
const withLayers = (change: (doc: ArchDocument) => void): void => {
  const doc = windmill()
  change(doc)
  store().setDocument(doc)
}

const startUi = useUI.getState()

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  store().setDocument(windmill())
  clearCut()
  useUI.setState({ viewMode: '3d', activeLayerId: 'mound', asideLayerIds: [], focusLayerIds: [], selection: { nodeIds: [], edgeIds: [] }, toasts: [], presenting: false, dialog: null, editing: null })
})
afterEach(() => useUI.setState(startUi, true))

describe('the stack cut at a layer by an action', () => {
  it('pins the cut where the command of the person pins it, says what shows, and writes nothing', async () => {
    const before = kept()
    expect(await ask({ cut: 'stones' })).toBe(`${DID.done}; Showing ${quoted('Stones')} and the layer beneath it`)
    expect(ui().layerCutId).toBe('stones')
    expect(kept()).toEqual(before)
    clearCut()
    useUI.setState({ activeLayerId: 'stones' })
    runCommand('layer.cut')
    expect(ui().layerCutId).toBe('stones')
  })

  it('the same cut asked twice stays, and there is nothing to do', async () => {
    await ask({ cut: 'gears' })
    expect(await ask({ cut: 'gears' })).toBe(`${DID.nothing}; Showing ${quoted('Gears')} and the 2 layers beneath it`)
    expect(ui().layerCutId).toBe('gears')
  })

  it('moves a cut that the person pinned, and null takes away a cut whoever laid it', async () => {
    pinCut('mound')
    expect(await ask({ cut: 'gears' })).toMatch(/^done; /)
    expect(ui().layerCutId).toBe('gears')
    expect(await ask({ cut: null })).toBe(`${DID.done}; ${CUT_SAID.gone('Gears', 1)}`)
    pinCut('mound')
    expect(await ask({ cut: null })).toBe(`${DID.done}; ${CUT_SAID.gone('Mound', 3)}`)
    expect(ui().layerCutId).toBeNull()
    expect(await ask({ cut: null })).toBe(`${DID.nothing}; ${CUT_SAID.none}`)
    expect(CUT_SAID.gone('Mound', 3)).toBe(`the cut at ${quoted('Mound')} is gone: 3 layers above it are back`)
  })

  it('leaves the focus and the layers hidden here as they are, and a focus with nothing named still ends', async () => {
    useUI.setState({ focusLayerIds: ['mound'], asideLayerIds: ['sails'] })
    await ask({ cut: 'stones' })
    await ask({ cut: null })
    expect([ui().focusLayerIds, ui().asideLayerIds]).toEqual([['mound'], ['sails']])
    await ask({ layers: [] })
    expect(ui().focusLayerIds).toEqual([])
  })

  it('lets go of what was selected above it, and keeps what is selected beneath', async () => {
    useUI.setState({ selection: { nodeIds: ['on-mound', 'on-sails'], edgeIds: ['shaft'] } })
    await ask({ cut: 'stones' })
    expect(ui().selection).toEqual({ nodeIds: ['on-mound'], edgeIds: [] })
  })

  it('a layer in hand above it gives way to the nearest that shows, and the cut stays where it was laid', async () => {
    useUI.setState({ activeLayerId: 'sails' })
    await ask({ cut: 'stones' })
    expect(ui().activeLayerId).toBe('stones')
    expect(ui().layerCutId).toBe('stones')
  })

  it('a layer in hand that still shows stays in hand', async () => {
    await ask({ cut: 'gears' })
    expect(ui().activeLayerId).toBe('mound')
  })

  it('showing everything again leaves the cut standing', async () => {
    await ask({ cut: 'stones' })
    await applyAndTell([{ type: 'showAll' }])
    expect(ui().layerCutId).toBe('stones')
  })

  it('is gone at another diagram', async () => {
    await ask({ cut: 'stones' })
    store().setDocument(windmill())
    store().setDocument({ ...createDocument('Elsewhere') })
    expect(ui().layerCutId).toBeNull()
  })

  it('is held back while the person presents, and obeyed where the action says so', async () => {
    useUI.setState({ presenting: true })
    expect(await ask({ cut: 'stones' })).toBe(HELD_PRESENTING)
    expect(ui().layerCutId).toBeNull()
    expect(await ask({ cut: 'stones', evenPresenting: true })).toMatch(/^done; /)
  })

  it.each([['a layer of no drawing', 'attic'], ['a number', 1], ['a list', ['stones']], ['__proto__', '__proto__']])('%s is not understood and changes nothing', async (_name, cut) => {
    pinCut('gears')
    expect(await ask({ cut })).toBe('not understood')
    expect(ui().layerCutId).toBe('gears')
  })
})

describe('what the answer says of a cut', () => {
  it('counts only the layers that show, whether the drawing or this page hides the others', async () => {
    withLayers((doc) => void (doc.layers[0] = { ...doc.layers[0], visible: false }))
    expect(await ask({ cut: 'gears' })).toBe(`${DID.done}; Showing ${quoted('Gears')} and the layer beneath it`)
    useUI.setState({ asideLayerIds: ['stones'] })
    expect(await ask({ cut: 'gears' })).toBe(`${DID.nothing}; Showing ${quoted('Gears')} alone`)
  })

  it('says of a cut at a layer that is hidden itself what shows', async () => {
    useUI.setState({ asideLayerIds: ['mound'] })
    expect(await ask({ cut: 'mound' })).toBe(`${DID.done}; Nothing is showing: ${quoted('Mound')} is hidden`)
    withLayers((doc) => void (doc.layers[2] = { ...doc.layers[2], visible: false }))
    useUI.setState({ asideLayerIds: [] })
    expect(await ask({ cut: 'gears' })).toBe(`${DID.done}; Showing the 2 layers beneath ${quoted('Gears')}, which is hidden`)
  })

  it('two layers of one storey stay together, and the answer counts the one beside', async () => {
    withLayers((doc) => void (doc.layers[2] = { ...doc.layers[2], beside: true }))
    expect(await ask({ cut: 'stones' })).toBe(`${DID.done}; Showing ${quoted('Stones')}, 1 layer beside it and 1 beneath`)
    expect(await ask({ cut: 'gears' })).toBe(`${DID.done}; Showing ${quoted('Gears')}, 1 layer beside it and 1 beneath`)
    expect(await ask({ cut: null })).toBe(`${DID.done}; ${CUT_SAID.gone('Gears', 1)}`)
  })

  it('closes a long name in its quotes, with a layer beside it and without', async () => {
    const name = 'Quernstone '.repeat(20).trim()
    withLayers((doc) => void (doc.layers[1] = { ...doc.layers[1], name }))
    expect(await ask({ cut: 'stones' })).toBe(`${DID.done}; Showing ${quoted(name)} and the layer beneath it`)
    withLayers((doc) => {
      doc.layers[1] = { ...doc.layers[1], name, visible: false }
      doc.layers[2] = { ...doc.layers[2], beside: true }
    })
    clearCut()
    expect(await ask({ cut: 'stones' })).toBe(`${DID.done}; ${quoted(name)} is hidden: showing 1 layer beside it and 1 beneath`)
  })
})
