import { describe, expect, it } from 'vitest'
import { factoryDoc } from '../factory/engine/testkit'
import { createLayer } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { HELD_WHILE_PRESENTING, RAISE_VERBS, resolveUiActions, TO_ONE_PAGE, UI_ACTION_TYPES, UiActionError } from './view'

/**
 * The `raiseLayer` action of the view: one layer goes up a step or comes down a step, or every layer is put
 * back. What the reader takes and what it refuses, and the actions that stood read as they did.
 */

/** A greenhouse of three layers, with a shed as the diagram inside its pump. */
function greenhouse(names: readonly [string, string, string] = ['Soil', 'Beds', 'Glass roof']): ArchDocument {
  const doc = factoryDoc(
    [{ id: 'pump', label: 'Pump' }, { id: 'tray', label: 'Seed tray' }],
    [{ id: 'pumpToTray', from: 'pump', to: 'tray' }],
    { shed: { shapes: [{ id: 'spade', label: 'Spade' }], connectors: [] } },
  )
  doc.layers[0] = { ...doc.layers[0], id: 'soil', name: names[0] }
  doc.groundLayerId = 'soil'
  for (const shape of Object.values(doc.nodes)) shape.layerId = 'soil'
  doc.nodes.pump.explodesTo = 'shed'
  doc.layers.push(createLayer(names[1], 1, 'beds'), createLayer(names[2], 2, 'roof'))
  if (doc.diagrams) doc.diagrams.shed.layers[0].name = 'Shed floor'
  return doc
}

function read(action: unknown, doc = greenhouse()): unknown {
  return resolveUiActions(doc, action)[0]
}

function refused(action: unknown): string {
  try {
    resolveUiActions(greenhouse(), action)
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  return ''
}

describe('a raiseLayer action', () => {
  it('stands behind focusLayers in the list of actions and has three verbs', () => {
    expect(UI_ACTION_TYPES.slice(UI_ACTION_TYPES.indexOf('focusLayers'), UI_ACTION_TYPES.indexOf('focusLayers') + 3)).toEqual(['focusLayers', 'raiseLayer', 'view'])
    expect(RAISE_VERBS).toEqual(['raise', 'letDown', 'putAllBack'])
  })

  it('is held back while the person presents, and goes to every page that has the diagram open', () => {
    expect(HELD_WHILE_PRESENTING).toContain('raiseLayer')
    expect(TO_ONE_PAGE).not.toContain('raiseLayer')
  })

  it.each(['raise', 'letDown'] as const)('reads %s to one action, the layer by its name and by its id', (verb) => {
    expect(read({ type: 'raiseLayer', do: verb, layer: 'Beds' })).toEqual({ type: 'raiseLayer', do: verb, layer: 'beds' })
    expect(read({ type: 'raiseLayer', do: verb, layer: 'glass  ROOF' })).toEqual({ type: 'raiseLayer', do: verb, layer: 'roof' })
    expect(read({ type: 'raiseLayer', do: verb, layer: 'roof' })).toEqual({ type: 'raiseLayer', do: verb, layer: 'roof' })
  })

  it('reads putAllBack to one action that names no layer', () => {
    expect(read({ type: 'raiseLayer', do: 'putAllBack' })).toEqual({ type: 'raiseLayer', do: 'putAllBack' })
  })

  it('passes evenPresenting on where it is true', () => {
    expect(read({ type: 'raiseLayer', do: 'raise', layer: 'Beds', evenPresenting: true })).toEqual({ type: 'raiseLayer', do: 'raise', layer: 'beds', evenPresenting: true })
    expect(read({ type: 'raiseLayer', do: 'putAllBack', evenPresenting: false })).toEqual({ type: 'raiseLayer', do: 'putAllBack' })
  })

  it('reads a layer of the inner diagram that the list opened before it', () => {
    const [, raised] = resolveUiActions(greenhouse(), [{ type: 'openDiagram', shape: 'Pump' }, { type: 'raiseLayer', do: 'raise', layer: 'Shed floor' }])
    expect(raised).toEqual({ type: 'raiseLayer', do: 'raise', layer: 'shed-layer' })
  })
})

describe('a raiseLayer action that is refused', () => {
  const VERBS = '"do" must be one of "raise", "letDown", "putAllBack"'

  it.each([
    ['no do', { type: 'raiseLayer', layer: 'Beds' }, `${VERBS}, not nothing.`],
    ['a do in capitals', { type: 'raiseLayer', do: 'RAISE', layer: 'Beds' }, `${VERBS}, not "RAISE".`],
    ['a do that is a number', { type: 'raiseLayer', do: 1, layer: 'Beds' }, `${VERBS}, not 1.`],
    ['a do that is a list', { type: 'raiseLayer', do: ['raise'], layer: 'Beds' }, `${VERBS}, not a list.`],
  ])('%s: the three verbs are said', (_name, action, said) => {
    expect(refused(action)).toBe(`actions[0] (raiseLayer): ${said}`)
  })

  it.each(['raise', 'letDown'] as const)('%s with no layer, an empty text or a number', (verb) => {
    for (const [layer, shown] of [[undefined, 'nothing'], ['', '""'], ['   ', '"   "'], [2, '2'], [null, 'null']] as const) {
      expect(refused({ type: 'raiseLayer', do: verb, ...(layer === undefined ? {} : { layer }) })).toBe(`actions[0] (raiseLayer): "${verb}" needs "layer": the name of one layer, or its id, not ${shown}.`)
    }
  })

  it('a list of two layers: one action takes one layer', () => {
    expect(refused({ type: 'raiseLayer', do: 'raise', layer: ['Beds', 'Glass roof'] })).toBe('actions[0] (raiseLayer): "layer" is one layer by its name or its id, not a list: the 2 of it were not taken. Send one action for each layer.')
  })

  it('putAllBack with a layer beside it', () => {
    expect(refused({ type: 'raiseLayer', do: 'putAllBack', layer: 'Beds' })).toBe('actions[0] (raiseLayer): "layer" goes with "raise" and "letDown": "putAllBack" puts every layer back and names none, so "Beds" was not taken.')
  })

  it.each([
    ['a layer of another diagram', 'Shed floor', '"Shed floor"'],
    ['the name __proto__', '__proto__', '"__proto__"'],
    ['the name constructor', 'constructor', '"constructor"'],
    ['a name of 10,000 letters, cut', 'k'.repeat(10_000), `"${'k'.repeat(60)}…"`],
  ])('%s: the sentence of a layer that is not there', (_name, layer, shown) => {
    const said = refused({ type: 'raiseLayer', do: 'raise', layer })
    expect(said).toBe(`actions[0] (raiseLayer): "layer": ${shown} is not the id or the name of a layer in the diagram. Layers there, top first: "Glass roof" (roof), "Beds" (beds), "Soil" (soil).`)
    expect(said.length).toBeLessThan(260)
  })

  it('a field that the action does not have', () => {
    expect(refused({ type: 'raiseLayer', do: 'raise', layer: 'Beds', steps: 3 })).toBe('actions[0] (raiseLayer): unknown field "steps". Fields here: "do", "layer", "evenPresenting".')
    expect(refused({ type: 'raiseLayer', do: 'raise', layer: 'Beds', evenPresenting: 'yes' })).toContain('"evenPresenting" must be true')
  })

  it('takes a whole list or nothing of it', () => {
    expect(refused([{ type: 'raiseLayer', do: 'raise', layer: 'Beds' }, { type: 'raiseLayer', do: 'lower', layer: 'Beds' }])).toBe(`actions[1] (raiseLayer): ${VERBS}, not "lower".`)
  })
})

describe('the actions that stood', () => {
  /** A greenhouse whose layers bear the names of the three verbs: they are names of layers, as before. */
  const namedAsVerbs = (): ArchDocument => greenhouse(['raise', 'letDown', 'putAllBack'])

  it.each<[string, Record<string, unknown>, Record<string, unknown>, (() => ArchDocument)?]>([
    ['select', { type: 'select', shapes: ['Pump', 'tray'], connectors: ['pumpToTray'], evenPresenting: true }, { type: 'select', shapes: ['pump', 'tray'], connectors: ['pumpToTray'], evenPresenting: true }],
    ['showOnly by shapes', { type: 'showOnly', shapes: ['Seed tray'], evenPresenting: true }, { type: 'showOnly', shapes: ['tray'], evenPresenting: true }],
    ['showAll', { type: 'showAll' }, { type: 'showAll' }],
    ['focusLayers with layers, hide and show', { type: 'focusLayers', layers: ['Beds', 'beds'], hide: ['Soil'], show: ['Glass roof'], evenPresenting: true }, { type: 'focusLayers', layers: ['beds'], hide: ['soil'], show: ['roof'], evenPresenting: true }],
    ['focusLayers where the layers bear the names of the verbs', { type: 'focusLayers', layers: ['raise'], hide: ['letDown'], show: ['putAllBack'] }, { type: 'focusLayers', layers: ['soil'], hide: ['beds'], show: ['roof'] }, namedAsVerbs],
    ['focusLayers with hide alone', { type: 'focusLayers', hide: [] }, { type: 'focusLayers', hide: [] }],
    ['view with its layers', { type: 'view', mode: '3d', layers: ['Glass roof', 'Beds'], keepZoom: true, evenPresenting: true }, { type: 'view', mode: '3d', layers: ['roof', 'beds'], keepZoom: true, evenPresenting: true }],
    ['view with a zoom, a pan, a step round and the projection', { type: 'view', mode: '3d', zoom: 'in', pan: 'left', orbit: 'up', projection: 'orthographic' }, { type: 'view', mode: '3d', zoom: 'in', pan: 'left', orbit: 'up', projection: 'orthographic' }],
    ['openDiagram', { type: 'openDiagram', shape: 'Pump', evenPresenting: true }, { type: 'openDiagram', shape: 'pump', evenPresenting: true }],
    ['openDrawing', { type: 'openDrawing', drawing: 'orchard' }, { type: 'openDrawing', drawing: 'orchard' }],
    ['open', { type: 'open', what: 'settings' }, { type: 'open', what: 'settings' }],
    ['toast', { type: 'toast', message: 'Watered', tone: 'success' }, { type: 'toast', message: 'Watered', tone: 'success' }],
    ['factory', { type: 'factory', mode: 'factory', view: 'simulate', present: false }, { type: 'factory', mode: 'factory', view: 'simulate', present: false }],
    ['playback', { type: 'playback', do: 'speed', speed: 2 }, { type: 'playback', do: 'speed', speed: 2 }],
    ['breakpoint', { type: 'breakpoint', do: 'set', shape: 'Pump' }, { type: 'breakpoint', do: 'set', shape: 'pump' }],
    ['flow', { type: 'flow', do: 'play', only: ['Pump'] }, { type: 'flow', do: 'play', only: ['Pump'] }],
    ['record', { type: 'record', do: 'start' }, { type: 'record', do: 'start' }],
  ])('%s reads to the action that it read to', (_name, action, taken, doc = greenhouse) => {
    expect(read(action, doc())).toEqual(taken)
  })

  it('closeDiagram reads to itself behind an openDiagram', () => {
    expect(resolveUiActions(greenhouse(), [{ type: 'openDiagram', shape: 'pump' }, { type: 'closeDiagram', evenPresenting: true }])[1]).toEqual({ type: 'closeDiagram', evenPresenting: true })
  })

  it('still say the sentence of a layer that is not there, each for its own field', () => {
    expect(refused({ type: 'focusLayers', hide: ['Cellar'] })).toContain('"hide": "Cellar" is not the id or the name of a layer in the diagram. Layers there, top first: "Glass roof" (roof), "Beds" (beds), "Soil" (soil).')
    expect(refused({ type: 'view', layers: 'Beds' })).toContain('"layers" must be a list of layer names or ids')
  })
})
