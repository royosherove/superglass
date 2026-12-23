import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { moveLayer } from '../model/layerMove'
import { sheetBoxKept } from '../model/layerSheet'
import { applyLayerSplit, planLayerSplit } from '../model/layerSplit'
import type { LayerSplit } from '../model/layerSplit'
import { sheetBoxRect } from '../model/sheetPlace'
import { FIXTURE_INSIDE, FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved } from '../model/phasesFixture'
import { storeyRuns } from '../model/storey'
import type { ID } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from './docStore'
import { useUI } from './uiStore'

const s = () => useDoc.getState()
const said = () => useUI.getState().toasts.map(({ message, tone }) => ({ message, tone }))
const storeys = () => storeyRuns(s().doc.layers).map((run) => run.map((layer) => layer.name))
const on = (layer: ID) => Object.values(s().doc.nodes).filter((node) => node.layerId === layer).map((node) => node.label).sort()

/** Two layers, "Quay" under "Depot", with four shapes on the upper one. */
function harbour() {
  const quay = s().doc.layers[0].id
  s().updateLayer(quay, { name: 'Quay' })
  const depot = s().addLayer({ relativeTo: quay, where: 'above', name: 'Depot' })
  const [crane, scale, gate, ramp] = ['Crane', 'Scale', 'Gate', 'Ramp'].map((label, at) => s().addNode({ layerId: depot, label, x: at * 200, z: 0 }))
  return { quay, depot, crane, scale, gate, ramp }
}

beforeEach(() => {
  s().newDocument('Test')
  useUI.setState({ toasts: [] })
})

describe('a layer split in the store', () => {
  it('sends the shapes that it is handed to a new layer beside the layer, and answers the id of that layer', () => {
    const { depot, crane, gate } = harbour()
    const half = s().splitLayer(depot, [crane, gate])!
    expect(s().doc.layers.map((layer) => layer.id)).toEqual([s().doc.layers[0].id, depot, half])
    expect(storeys()).toEqual([['Quay'], ['Depot', 'Depot 2']])
    expect([on(depot), on(half)]).toEqual([['Ramp', 'Scale'], ['Crane', 'Gate']])
  })

  it('is one step of history: one Undo gives the drawing back as it was, and one Redo the split', () => {
    const { depot, crane, gate } = harbour()
    const [before, steps] = [s().doc, s().past.length]
    s().splitLayer(depot, [crane, gate])
    const after = s().doc
    expect(s().past.length).toBe(steps + 1)
    s().undo()
    expect(s().doc).toEqual(before)
    s().redo()
    expect(s().doc).toEqual(after)
  })

  it('answers null and changes nothing where the layer cannot be split', () => {
    const { depot, crane, scale, gate, ramp } = harbour()
    const before = s().doc
    expect(s().splitLayer(depot, [crane, scale, gate, ramp])).toBeNull()
    expect(s().splitLayer('nowhere', [])).toBeNull()
    expect(s().doc).toBe(before)
    expect(said()).toEqual([])
  })

  it('adds no layer to a drawing that holds as many as it may: null, the drawing as it was, and with one layer fewer it splits', () => {
    const { depot, crane } = harbour()
    while (s().doc.layers.length < LIMITS.layers - 1) s().addLayer({ where: 'above' })
    const half = s().splitLayer(depot, [crane])!
    expect([s().doc.layers.length, on(half)]).toEqual([LIMITS.layers, ['Crane']])
    const full = s().doc
    expect(s().splitLayer(half, [])).toBeNull()
    expect(s().doc).toBe(full)
    expect(said()).toEqual([])
  })

  it('and merged back with nothing moved is the drawing that it was, with or without a box that the layer kept', () => {
    for (const box of [undefined, { sheetX: 300, sheetZ: -40, sheetWidth: 1600, sheetDepth: 900 }]) {
      s().newDocument('Test')
      const { depot, crane, gate } = harbour()
      if (box) s().updateLayer(depot, box)
      const before = serializeDocument(s().doc)
      for (const selected of [[crane, gate], []]) {
        const half = s().splitLayer(depot, selected)!
        expect(serializeDocument(s().doc)).not.toBe(before)
        expect(s().mergeLayers([half, depot], depot)).toBe(depot)
        expect(serializeDocument(s().doc)).toBe(before)
      }
    }
  })

  it.each([
    ['no shape', 'none'],
    ['a shape inside its sheet', 'scale'],
    ['a shape at the rim of its sheet', 'crane'],
  ] as const)('split again with %s while the half of an earlier split stands beside, and the new half merged back, is the drawing of before the second split; one Undo gives the new half back', (_, goes) => {
    const shapes = harbour()
    const { depot } = shapes
    s().splitLayer(depot, [shapes.ramp])
    const before = serializeDocument(s().doc)
    const half = s().splitLayer(depot, goes === 'none' ? [] : [shapes[goes]])!
    const halved = s().doc
    expect(s().mergeLayers([half, depot], depot)).toBe(depot)
    expect(serializeDocument(s().doc)).toBe(before)
    s().undo()
    expect(s().doc).toEqual(halved)
  })

  it('split three times and its three halves merged back in one merge is the drawing of before the first split; one Undo gives the halves back', () => {
    const { depot, crane, gate, ramp } = harbour()
    const before = serializeDocument(s().doc)
    const halves = [ramp, crane, gate].map((shape) => s().splitLayer(depot, [shape])!)
    const halved = s().doc
    expect(s().mergeLayers([depot, ...halves], depot)).toBe(depot)
    expect(serializeDocument(s().doc)).toBe(before)
    s().undo()
    expect(s().doc).toEqual(halved)
  })

  it('and merged back after the layer was moved off the lines of the grid keeps the box of the sheet where it was moved to', () => {
    const { depot, crane } = harbour()
    const half = s().splitLayer(depot, [crane])!
    s().apply((d) => void moveLayer(d, depot, { x: 7, z: 0 }, true))
    const moved = sheetBoxKept(s().doc.layers.find((layer) => layer.id === depot)!)
    s().mergeLayers([half, depot], depot)
    expect([moved === null, sheetBoxKept(s().doc.layers.find((layer) => layer.id === depot)!)]).toEqual([false, moved])
  })
})

describe('a layer split in the store where the shapes that go stand to one side of the shapes that stay', () => {
  it('keeps the two boxes that the model writes, one step of the grid apart, and a merge back gives the file of before', () => {
    const lock = s().addLayer({ relativeTo: s().doc.layers[0].id, where: 'above', name: 'Lock' })
    const [, , sluice, winch] = ['Gauge', 'Weir', 'Sluice', 'Winch'].map((label, at) => s().addNode({ layerId: lock, label, x: at * 220 + (at > 1 ? 80 : 0), z: 0 }))
    const before = serializeDocument(s().doc)
    const model = structuredClone(s().doc)
    const half = s().splitLayer(lock, [sluice, winch])!
    applyLayerSplit(model, planLayerSplit(model, lock, [sluice, winch]) as LayerSplit, half)
    const sheets = [lock, half].map((id) => sheetBoxRect(sheetBoxKept(s().doc.layers.find((layer) => layer.id === id)!)!))
    expect(sheets).toEqual([lock, half].map((id) => sheetBoxRect(sheetBoxKept(model.layers.find((layer) => layer.id === id)!)!)))
    expect(sheets[1].minX - sheets[0].maxX).toBe(s().doc.settings.gridSize)
    s().mergeLayers([half, lock], lock)
    expect(serializeDocument(s().doc)).toBe(before)
  })

  it.each([['the new half first', 0], ['the half first', 1]] as const)('the half split again, and the two merged back into the layer one after the other, give the file of before: %s', (_, first) => {
    const lock = s().addLayer({ relativeTo: s().doc.layers[0].id, where: 'above', name: 'Lock' })
    const [, weir, sluice] = ['Gauge', 'Weir', 'Sluice'].map((label, at) => s().addNode({ layerId: lock, label, x: at * 300, z: 0 }))
    const before = serializeDocument(s().doc)
    const half = s().splitLayer(lock, [weir, sluice])!
    // The far shape goes on where the new half is merged first, the near one where the half is.
    const again = s().splitLayer(half, [first === 0 ? sluice : weir])!
    for (const back of first === 0 ? [again, half] : [half, again]) s().mergeLayers([lock, back], lock)
    expect(serializeDocument(s().doc)).toBe(before)
  })
})

describe('a layer split where a drawing is not a plain stack in plain sight', () => {
  afterEach(() => s().setPhaseForNew(null))

  const layerOf = (id: ID) => s().doc.layers.find((layer) => layer.id === id)!
  const readBack = () => parseDocument(serializeDocument(s().doc))

  it('a hidden layer splits: the layer stays hidden and its new half is shown', () => {
    const { depot, crane } = harbour()
    s().updateLayer(depot, { visible: false })
    const half = s().splitLayer(depot, [crane])!
    expect([layerOf(depot).visible, layerOf(half).visible, on(half)]).toEqual([false, true, ['Crane']])
  })

  it('a selected zone goes alone: the shapes that stand in it stay on the layer', () => {
    const { depot } = harbour()
    const zone = s().addNode({ layerId: depot, kind: 'zone', label: 'Fence', x: 100, z: 0 })
    const half = s().splitLayer(depot, [zone])!
    expect([on(half), on(depot)]).toEqual([['Fence'], ['Crane', 'Gate', 'Ramp', 'Scale']])
  })

  it('a layer of the diagram inside a shape splits there, and the file is read back with no sentence', () => {
    s().setDocument(phasesFixture())
    const outside = s().doc.layers.map((layer) => layer.id)
    const host = Object.values(s().doc.nodes).find((node) => node.explodesTo === FIXTURE_INSIDE)!.id
    expect(s().enterDiagram(host)).toBe(true)
    const [layer, shape] = [s().doc.layers[0].id, Object.keys(s().doc.nodes)[0]]
    const half = s().splitLayer(layer, [shape])!
    s().exitDiagram()
    expect(s().doc.layers.map((one) => one.id)).toEqual(outside)
    expect(s().doc.diagrams![FIXTURE_INSIDE].layers.map((one) => one.id)).toEqual([layer, half])
    expect(s().doc.diagrams![FIXTURE_INSIDE].nodes[shape].layerId).toBe(half)
    expect(readBack().warnings).toEqual([])
  })

  it('with a later phase in hand a shape goes for every phase and keeps what the phase says of it, and merged back the file is as it was', () => {
    s().setDocument(phasesFixtureMoved())
    s().setPhaseForNew(FIXTURE_PHASES.scale)
    const before = serializeDocument(s().doc)
    const layer = s().doc.layers[0].id
    const half = s().splitLayer(layer, [FIXTURE_MOVED.shape])!
    expect(s().doc.nodes[FIXTURE_MOVED.shape]).toMatchObject({ layerId: half, later: FIXTURE_MOVED.later })
    expect(readBack().warnings).toEqual([])
    s().mergeLayers([half, layer], layer)
    expect(serializeDocument(s().doc)).toBe(before)
  })
})
