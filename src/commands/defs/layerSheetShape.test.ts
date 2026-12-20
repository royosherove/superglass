import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { agentWayOf } from '../../api/agentWays'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { SHEET_SHAPES, sheetShapeOf } from '../../model/layerSheet'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { sheetShapeCommand } from '../../ui/layers/sheetShapes'
import { setTick } from '../../ui/layers/ticks'
import { getCommand, runCommand } from '../registry'
import { registerAllCommands } from './index'

/** Stack bottom to top: base, mid, top; mid is the layer in hand. */
function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  doc.nodes.a = createNode({ id: 'a', layerId: 'mid' })
  return doc
}

const store = () => useDoc.getState()
const shapes = () => store().doc.layers.map((layer) => sheetShapeOf(layer))

beforeEach(() => {
  store().setDocument(sample())
  useUI.setState({ activeLayerId: 'mid', viewMode: '3d', selection: { nodeIds: [], edgeIds: [] } })
  for (const id of ['base', 'mid', 'top']) setTick(id, false)
})

beforeAll(() => registerAllCommands())

describe('the five commands that give a sheet its outline', () => {
  it('are in the group Layers, each named after its outline, none with a key of its own', () => {
    const commands = SHEET_SHAPES.map((shape) => getCommand(sheetShapeCommand(shape)))
    expect(commands.map((command) => command?.title)).toEqual(['Sheet shape: Square', 'Sheet shape: Rounded', 'Sheet shape: Circle', 'Sheet shape: Diamond', 'Sheet shape: Hexagon'])
    expect(commands.map((command) => command?.group)).toEqual(Array(5).fill('Layers'))
    expect(commands.map((command) => command?.keys)).toEqual(Array(5).fill(undefined))
  })

  it('turn the sheet of the layer in hand, one undo step each, and the one in use is the checked one', () => {
    runCommand(sheetShapeCommand('circle'))
    expect(shapes()).toEqual(['square', 'circle', 'square'])
    expect(SHEET_SHAPES.map((shape) => getCommand(sheetShapeCommand(shape))?.checked?.())).toEqual([false, false, true, false, false])
    runCommand(sheetShapeCommand('hexagon'))
    store().undo()
    expect(shapes()).toEqual(['square', 'circle', 'square'])
    runCommand(sheetShapeCommand('square'))
    expect('sheetShape' in store().doc.layers[1]).toBe(false)
  })

  it('turn the ticked layers where some are ticked, and not the layer in hand', () => {
    setTick('base', true)
    setTick('top', true)
    runCommand(sheetShapeCommand('diamond'))
    expect(shapes()).toEqual(['diamond', 'square', 'diamond'])
  })

  it('are commands that an agent cannot do yet: each waits for the operation that sets the outline', () => {
    for (const shape of SHEET_SHAPES) expect(agentWayOf(sheetShapeCommand(shape))).toEqual({ owed: 'sheetShape' })
  })
})
