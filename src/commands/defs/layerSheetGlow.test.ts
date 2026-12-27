import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { agentWayOf } from '../../api/agentWays'
import { applyOps } from '../../api/ops'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { keepSheet } from '../../model/layerSheet'
import type { ArchDocument } from '../../model/types'
import { LIMITS, serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { roomFor } from '../../testing/time'
import {
  COMMAND_GLOWING_EDGE,
  COMMAND_NO_GLOWING_EDGES,
  GLOWING_EDGE,
  GLOWING_EDGE_HINT,
  GLOWING_EDGE_HINT_TICKED,
  NO_GLOWING_EDGES_HINT,
  NO_GLOWING_EDGES_REASON,
  SHOWS_OUT_OF_HAND,
} from '../../ui/layers/sheetGlowTurn'
import { setTick } from '../../ui/layers/ticks'
import { commandHint, commandUnavailable } from '../meta'
import { getCommand, runCommand } from '../registry'
import { registerAllCommands } from './index'

const GIVE = 'layer.sheetGlow'
const TAKE_ALL = 'layer.sheetsNoGlow'

/** Stack bottom to top: sill, nave, spire; nave is the layer in hand. */
function chapel(): ArchDocument {
  const doc = createDocument('Chapel')
  doc.layers = [createLayer('Sill', 0, 'sill'), createLayer('Nave', 1, 'nave'), createLayer('Spire', 2, 'spire')]
  doc.groundLayerId = 'sill'
  doc.nodes.pew = createNode({ id: 'pew', layerId: 'nave' })
  return doc
}

const store = () => useDoc.getState()
const glows = () => store().doc.layers.map((layer) => layer.sheetGlow)
const said = () => useUI.getState().toasts.map((toast) => toast.message)
const lay = (change: (doc: ArchDocument) => void) => store().apply(change)

beforeEach(() => {
  store().setDocument(chapel())
  store().apply((doc) => void (doc.settings.showLayerPlanes = true))
  useUI.setState({ activeLayerId: 'nave', viewMode: '3d', showUI: true, panels: { ...useUI.getState().panels, layers: true }, toasts: [], selection: { nodeIds: [], edgeIds: [] } })
  for (const id of ['sill', 'nave', 'spire']) setTick(id, false)
})

beforeAll(() => registerAllCommands())

describe('the command that gives a sheet a glowing edge', () => {
  it('is in the group Layers, with no key of its own', () => {
    expect(getCommand(GIVE)).toMatchObject({ title: COMMAND_GLOWING_EDGE, group: 'Layers' })
    expect(getCommand(GIVE)?.keys).toBeUndefined()
  })

  it('gives the sheet of the layer in hand the edge and is ticked; again takes it off; one undo step each', () => {
    const before = store().past.length
    runCommand(GIVE)
    expect(glows()).toEqual([undefined, GLOWING_EDGE, undefined])
    expect(getCommand(GIVE)?.checked?.()).toBe(true)
    expect(store().past.length).toBe(before + 1)
    runCommand(GIVE)
    expect(store().doc.layers.map((layer) => 'sheetGlow' in layer)).toEqual([false, false, false])
    expect(getCommand(GIVE)?.checked?.()).toBe(false)
    store().undo()
    expect(glows()).toEqual([undefined, GLOWING_EDGE, undefined])
    store().undo()
    expect(glows()).toEqual([undefined, undefined, undefined])
  })

  it('turns the ticked layers where some are ticked, and not the layer in hand', () => {
    setTick('sill', true)
    setTick('spire', true)
    runCommand(GIVE)
    expect(glows()).toEqual([GLOWING_EDGE, undefined, GLOWING_EDGE])
  })

  it('a sheet that glows already keeps its number, and the command is ticked only where every one glows', () => {
    lay((doc) => void (doc.layers[0].sheetGlow = 0.25))
    setTick('sill', true)
    setTick('spire', true)
    expect(getCommand(GIVE)?.checked?.()).toBe(false)
    runCommand(GIVE)
    expect(glows()).toEqual([0.25, undefined, GLOWING_EDGE])
    expect(getCommand(GIVE)?.checked?.()).toBe(true)
    runCommand(GIVE)
    expect(glows()).toEqual([undefined, undefined, undefined])
  })

  it('a locked layer takes it, as it takes a solid sheet', () => {
    lay((doc) => void (doc.layers[1].locked = true))
    runCommand(GIVE)
    expect(glows()).toEqual([undefined, GLOWING_EDGE, undefined])
  })

  it('writes the file that the operation of an agent writes, to the letter', () => {
    const before = structuredClone(store().doc)
    runCommand(GIVE)
    expect(serializeDocument(store().doc)).toBe(serializeDocument(applyOps(before, [{ op: 'updateLayer', layer: 'nave', sheetGlow: GLOWING_EDGE }]).doc))
  })

  it('says where the edge shows when the one sheet is that of the layer in hand, which keeps its own look', () => {
    runCommand(GIVE)
    expect(said()).toEqual([`The sheet of “Nave” has a glowing edge. ${SHOWS_OUT_OF_HAND}`])
  })

  it('says nothing where the stage shows it: on ticked layers, on a sheet in hand that is outline only, and when the edge is taken off', () => {
    lay((doc) => keepSheet(doc.layers[1], { outlineOnly: true }))
    runCommand(GIVE)
    runCommand(GIVE)
    setTick('sill', true)
    setTick('nave', true)
    runCommand(GIVE)
    expect(said()).toEqual([])
  })

  it('says it in the flat view, which draws no sheet', () => {
    useUI.setState({ viewMode: '2d' })
    runCommand(GIVE)
    runCommand(GIVE)
    expect(said()).toEqual(['The sheet of “Nave” has a glowing edge. Sheets show in the 3D view', 'The sheet of “Nave” has no glowing edge. Sheets show in the 3D view'])
  })

  it('an agent does it by the operation that changes a layer', () => {
    expect(agentWayOf(GIVE)).toEqual({ op: 'updateLayer' })
    expect(agentWayOf(TAKE_ALL)).toEqual({ op: 'updateLayer' })
  })
})

describe('the command that takes the glowing edge off every sheet', () => {
  it('is in the group Layers, with no key, and greyed with its reason while no sheet glows', () => {
    const command = getCommand(TAKE_ALL)
    expect(command).toMatchObject({ title: COMMAND_NO_GLOWING_EDGES, group: 'Layers' })
    expect(command?.keys).toBeUndefined()
    expect(command?.enabled?.()).toBe(false)
    expect(commandUnavailable(TAKE_ALL)).toBe(NO_GLOWING_EDGES_REASON)
  })

  it('takes every edge off in one undo step, whichever layer is in hand or ticked', () => {
    lay((doc) => doc.layers.forEach((layer, at) => void (layer.sheetGlow = [0.2, 0.35, 0.5][at])))
    setTick('sill', true)
    const before = store().past.length
    expect(getCommand(TAKE_ALL)?.enabled?.()).toBe(true)
    runCommand(TAKE_ALL)
    expect(store().doc.layers.map((layer) => 'sheetGlow' in layer)).toEqual([false, false, false])
    expect(store().past.length).toBe(before + 1)
    expect(getCommand(TAKE_ALL)?.enabled?.()).toBe(false)
    store().undo()
    expect(glows()).toEqual([0.2, 0.35, 0.5])
  })

  // Measured at 0.1 s.
  it('as many layers as a drawing holds that all glow: one step, none left, greyed after', () => {
    lay((doc) => {
      doc.layers = Array.from({ length: LIMITS.layers }, (_none, at) => ({ ...createLayer(`Tier ${at + 1}`, at, `tier${at}`), sheetGlow: 0.5 }))
      doc.groundLayerId = 'tier0'
      doc.nodes = {}
    })
    const before = store().past.length
    runCommand(TAKE_ALL)
    expect(store().doc.layers.filter((layer) => 'sheetGlow' in layer)).toEqual([])
    expect(store().past.length).toBe(before + 1)
    expect(getCommand(TAKE_ALL)?.enabled?.()).toBe(false)
  }, roomFor(2))
})

describe('the lines of the two rows, each against the room of its own row', () => {
  // The reckoning of a row of the list: the room that is left for a title and its line, a letter of each by its width.
  const fits = (title: string, line: string): boolean => title.length * 6.1 + line.length * 5.05 <= 496 - 4

  it.each([
    [COMMAND_GLOWING_EDGE, GLOWING_EDGE_HINT],
    [COMMAND_GLOWING_EDGE, GLOWING_EDGE_HINT_TICKED],
    [COMMAND_NO_GLOWING_EDGES, NO_GLOWING_EDGES_HINT],
    [COMMAND_NO_GLOWING_EDGES, NO_GLOWING_EDGES_REASON],
  ])('%s: %s', (title, line) => {
    expect(fits(title, line)).toBe(true)
  })

  it('the first row shows the line of the ticked layers where some are ticked', () => {
    expect(commandHint(GIVE)).toBe(GLOWING_EDGE_HINT)
    setTick('spire', true)
    expect(commandHint(GIVE)).toBe(GLOWING_EDGE_HINT_TICKED)
    expect(commandHint(TAKE_ALL)).toBe(NO_GLOWING_EDGES_HINT)
  })
})
