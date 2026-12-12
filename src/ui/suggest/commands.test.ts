// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { commandMeta } from '../../commands/meta'
import { getCommand, runCommand } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { SUGGEST_OPEN } from './commands'
import { useOffers } from './store'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

beforeAll(() => {
  useUI.setState({ appMode: 'factory' })
  registerAllCommands()
})
beforeEach(() => {
  const drawing = createDocument()
  const layerId = drawing.layers[0].id
  drawing.nodes.agent = createNode({ id: 'agent', concept: 'agent', label: 'Ali', layerId, x: 0, z: 0 })
  drawing.nodes.queue = createNode({ id: 'queue', concept: 'queue', layerId, x: 400, z: 0 })
  resetApp(drawing)
  useUI.setState({ appMode: 'factory' })
  useOffers.setState({ put: new Set(), menu: null })
})

/** Why the command is greyed now, as its row of the list of commands says it. */
function why(): string | undefined {
  const unavailable = commandMeta(SUGGEST_OPEN)?.unavailable
  return typeof unavailable === 'function' ? unavailable() : unavailable
}

describe('"Add what goes with this shape…"', () => {
  it.each(['factory', 'basic'] as const)('is a command of both interfaces with the key Alt+R, which is never heard while a field is typed in (%s)', (appMode) => {
    useUI.setState({ appMode })
    expect(getCommand(SUGGEST_OPEN)).toMatchObject({ title: 'Add what goes with this shape…', group: 'Insert', keys: ['Alt+R'] })
    expect(getCommand(SUGGEST_OPEN)?.allowInInputs).toBeUndefined()
  })

  it('opens the same menu in Basic as in AI factory, and is greyed there for the same reasons', () => {
    useUI.setState({ appMode: 'basic' })
    expect(runCommand(SUGGEST_OPEN)).toBe(false)
    expect(why()).toBe('Select one shape first')

    select(['agent'])
    expect(runCommand(SUGGEST_OPEN)).toBe(true)
    expect(useOffers.getState().menu).toMatchObject({ nodeId: 'agent', byKey: true, listOf: null })
  })

  it('opens the menu of every row at the one shape in hand, lit as a menu opened by a key', () => {
    select(['agent'])
    expect(runCommand(SUGGEST_OPEN)).toBe(true)
    expect(useOffers.getState().menu).toMatchObject({ nodeId: 'agent', byKey: true, listOf: null })
  })

  it.each(['factory', 'basic'] as const)('opens for an LLM gateway in hand (%s)', (appMode) => {
    const drawing = createDocument()
    drawing.nodes.gateway = createNode({ id: 'gateway', concept: 'llm-gateway', layerId: drawing.layers[0].id, x: 0, z: 0 })
    resetApp(drawing)
    useUI.setState({ appMode })
    select(['gateway'])

    expect(why()).toBeUndefined()
    expect(runCommand(SUGGEST_OPEN)).toBe(true)
    expect(useOffers.getState().menu).toMatchObject({ nodeId: 'gateway', listOf: null })
  })

  it('is greyed with its reason: no one shape in hand, a shape nothing goes with; a shape on a locked layer is let go of', () => {
    expect(runCommand(SUGGEST_OPEN)).toBe(false)
    expect(why()).toBe('Select one shape first')

    select(['queue'])
    expect(runCommand(SUGGEST_OPEN)).toBe(false)
    expect(why()).toBe('Nothing usually goes with “Queue”')

    select(['agent'])
    expect(why()).toBeUndefined()
    useDoc.getState().updateLayer(useDoc.getState().doc.layers[0].id, { locked: true, name: 'Agents' })
    expect(runCommand(SUGGEST_OPEN)).toBe(false)
    expect(why()).toBe('Select one shape first')
    expect(useOffers.getState().menu).toBeNull()
  })
})
