import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { agentWayOf } from '../../api/agentWays'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { storeyRuns } from '../../model/storey'
import type { ArchDocument } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { layerMenuItems } from '../../ui/layers/layerMenu'
import { commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import { allCommands, getCommand, runCommand } from '../registry'
import { registerAllCommands } from './index'

/** Stack bottom to top: dock, hall, deck; three shapes in the hall, which is the layer in hand. */
function ferry(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Dock', 0, 'dock'), createLayer('Hall', 1, 'hall'), createLayer('Deck', 2, 'deck')]
  doc.groundLayerId = 'dock'
  for (const [at, id] of ['desk', 'bench', 'clock'].entries()) doc.nodes[id] = createNode({ id, layerId: 'hall', x: at * 200, z: 0 })
  return doc
}

const store = () => useDoc.getState()
const storeys = () => storeyRuns(store().doc.layers).map((run) => run.map((layer) => layer.name))
const select = (...nodeIds: string[]) => useUI.setState({ selection: { nodeIds, edgeIds: [] } })
const command = () => getCommand('layer.split')!
/** The commands that the list offers for what was typed, in its order. */
const found = (typed: string): string[] => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))

beforeEach(() => {
  store().setDocument(ferry())
  useUI.setState({ activeLayerId: 'hall', viewMode: '3d', selection: { nodeIds: [], edgeIds: [] }, toasts: [] })
})

beforeAll(() => registerAllCommands())

describe('the command that splits the layer in hand', () => {
  it('is "Split layer" in the group Layers, with no key', () => {
    expect(command()).toMatchObject({ title: 'Split layer', group: 'Layers' })
    expect(command().keys).toBeUndefined()
  })

  it.each(['split', 'divide', 'split layer'])('is found by the word "%s"', (typed) => {
    expect(found(typed)).toContain('layer.split')
  })

  it('sends the selected shapes of the layer in hand to a new layer beside it, in one step of Undo', () => {
    select('desk', 'clock')
    const before = store().doc
    runCommand('layer.split')
    const half = store().doc.layers[2]
    expect(storeys()).toEqual([['Dock'], ['Hall', 'Hall 2'], ['Deck']])
    expect([store().doc.nodes.desk.layerId, store().doc.nodes.bench.layerId, store().doc.nodes.clock.layerId]).toEqual([half.id, 'hall', half.id])
    expect(useUI.getState().activeLayerId).toBe(half.id)
    store().undo()
    expect(store().doc).toEqual(before)
  })

  it('is unavailable with the sentence that the row of the menu shows, and then does nothing', () => {
    select('desk', 'bench', 'clock')
    const before = store().doc
    const why = 'Every shape on “Hall” is selected: leave one out, or drag the layer by its name to move it whole'
    expect([command().enabled?.(), commandUnavailable('layer.split')]).toEqual([false, why])
    expect(layerMenuItems('hall').find((row) => 'id' in row && row.id === 'split')).toMatchObject({ disabled: true, description: why })
    runCommand('layer.split')
    expect(store().doc).toBe(before)
    select()
    store().updateLayer('hall', { locked: true })
    expect([command().enabled?.(), commandUnavailable('layer.split')]).toEqual([false, '“Hall” is locked: unlock it to split it'])
  })

  it('is unavailable in a drawing that holds as many layers as it may, and with one layer fewer it splits', () => {
    const doc = ferry()
    while (doc.layers.length < LIMITS.layers - 1) doc.layers.push(createLayer(`Cabin ${doc.layers.length}`, doc.layers.length))
    store().setDocument(doc)
    useUI.setState({ activeLayerId: 'hall' })
    expect(command().enabled?.()).toBe(true)
    runCommand('layer.split')
    expect(store().doc.layers.length).toBe(LIMITS.layers)
    useUI.setState({ activeLayerId: 'hall' })
    const why = `A diagram holds ${LIMITS.layers} layers at the most: remove or merge one to split “Hall”`
    expect([command().enabled?.(), commandUnavailable('layer.split')]).toEqual([false, why])
    expect(layerMenuItems('hall').find((row) => 'id' in row && row.id === 'split')).toMatchObject({ disabled: true, description: why })
    const full = store().doc
    runCommand('layer.split')
    expect(store().doc).toBe(full)
  })

  it('the row of a menu runs the command for its own layer', () => {
    select('bench')
    const row = layerMenuItems('dock').find((entry) => 'id' in entry && entry.id === 'split')
    if (row && 'onSelect' in row) row.onSelect?.()
    expect(storeys()).toEqual([['Dock', 'Dock 2'], ['Hall'], ['Deck']])
    expect(store().doc.nodes.bench.layerId).toBe('hall')
  })

  it('has a row in the table of what an agent can do: the operation that splits a layer', () => {
    expect(agentWayOf('layer.split')).toEqual({ op: 'splitLayer' })
  })
})
