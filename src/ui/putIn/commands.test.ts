// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, press, resetApp, select } from '../../commands/defs/testkit'
import { commandMeta } from '../../commands/meta'
import { getCommand, installHotkeys, isEnabled, runCommand } from '../../commands/registry'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { PUT_IN } from './commands'
import { usePutIn } from './store'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

let stopHotkeys: () => void

beforeAll(() => {
  useUI.setState({ appMode: 'factory' })
  registerAllCommands()
  stopHotkeys = installHotkeys()
})
afterAll(() => stopHotkeys())
beforeEach(() => {
  const drawing = createDocument()
  drawing.layers.push(createLayer('Above', 1))
  const [ground, above] = drawing.layers
  drawing.nodes.agent = createNode({ id: 'agent', concept: 'agent', layerId: ground.id, x: 0, z: 0 })
  drawing.nodes.tool = createNode({ id: 'tool', concept: 'mcp-server', layerId: ground.id, x: 400, z: 0 })
  drawing.nodes.high = createNode({ id: 'high', concept: 'agent', layerId: above.id, x: 0, z: 0 })
  resetApp(drawing)
  useUI.setState({ appMode: 'factory' })
  usePutIn.setState({ menu: null })
})

/** Why the command is greyed now, as its row of the list of commands says it. */
function why(): string | undefined {
  const unavailable = commandMeta(PUT_IN)?.unavailable
  return typeof unavailable === 'function' ? unavailable() : unavailable
}

const command = () => getCommand(PUT_IN)!

describe('"Put in…"', () => {
  it('is a command of AI factory in Insert with the key Alt+I, which is never heard while a field is typed in', () => {
    expect(command()).toMatchObject({ title: 'Put in…', group: 'Insert', keys: ['Alt+I'] })
    expect(command().allowInInputs).toBeUndefined()
    expect(commandMeta(PUT_IN)?.hint).toBe('A sandbox, a runtime or another zone is drawn round it: it stays on this drawing')
  })

  it('is found by the words a person would type, and by none that the Wrap, a diagram inside or "Connect" lead with', () => {
    const keywords = (command().keywords ?? '').split(' ')
    expect(keywords).toEqual(expect.arrayContaining(['surround', 'enclose', 'sandbox', 'runtime', 'zone', 'boundary', 'wall']))
    expect(keywords.filter((word) => word === 'inside' || word === 'wrap' || word.startsWith('connect'))).toEqual([])
  })

  it('leaves with AI factory and comes back with it: Basic has no such command', () => {
    useUI.setState({ appMode: 'basic' })
    expect(getCommand(PUT_IN)).toBeUndefined()
    useUI.setState({ appMode: 'factory' })
    expect(getCommand(PUT_IN)).toBeDefined()
  })

  it('opens its menu for one shape and for several, by the command and by its key', () => {
    select(['agent'])
    expect(runCommand(PUT_IN)).toBe(true)
    expect(usePutIn.getState().menu).not.toBeNull()

    usePutIn.setState({ menu: null })
    select(['agent', 'tool'])
    press('Alt+I')
    expect(usePutIn.getState().menu).not.toBeNull()
  })

  it('is not heard while a name is typed: there Alt+I types', () => {
    select(['agent'])
    const field = document.createElement('input')
    document.body.append(field)
    field.focus()
    press('Alt+I', field)
    field.remove()
    expect(usePutIn.getState().menu).toBeNull()
  })

  it('is greyed with an instruction: nothing selected, shapes of two layers, a layer that is locked', () => {
    expect(isEnabled(command())).toBe(false)
    expect(why()).toBe('Select a shape first')
    expect(runCommand(PUT_IN)).toBe(false)
    expect(usePutIn.getState().menu).toBeNull()

    select(['agent', 'high'])
    expect(why()).toBe('These shapes stand on 2 layers: select shapes of one layer')

    // A shape whose layer is locked or hidden is let go of by the app: the instruction is then to select a shape (the rule's own sentence for such a layer is held in src/model/putIn.test.ts).
    select(['agent'])
    useDoc.getState().updateLayer(doc().layers[0].id, { locked: true })
    expect(why()).toBe('Select a shape first')
  })

  it('takes a locked shape and a selection that holds a connector too: connectors do not count', () => {
    useDoc.getState().apply((draft) => {
      draft.nodes.agent.locked = true
    })
    select(['agent'])
    expect(why()).toBeUndefined()
    useUI.setState({ selection: { nodeIds: ['agent', 'tool'], edgeIds: ['no-such-connector'] } })
    expect(why()).toBeUndefined()
  })
})
