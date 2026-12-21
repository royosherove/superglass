// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, edge, node, resetApp, select } from '../../commands/defs/testkit'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { paletteRows } from '../../commands/palette/model'
import { allCommands, getCommand, installHotkeys, isEnabled, runCommand } from '../../commands/registry'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { setNodeState } from '../inspector/edits'
import { SET_STATE_ID } from './setStateCommand'
import { useStateMenu } from './stateMenuStore'
import { SET_STATE_HINT } from './stateMenuWords'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

let stopHotkeys: () => void

beforeAll(() => {
  registerAllCommands()
  stopHotkeys = installHotkeys()
})
afterAll(() => stopHotkeys())
beforeEach(() => {
  resetApp()
  useUI.setState({ appMode: 'factory' })
  useStateMenu.setState({ menu: null })
})

const command = () => getCommand(SET_STATE_ID)!
const steps = () => useDoc.getState().past.length
const states = (...ids: string[]) => ids.map((id) => node(id).state)

describe('"Set state…"', () => {
  it('is a command of the group Style with no key of its own, in both interfaces', () => {
    expect(command()).toMatchObject({ title: 'Set state…', group: 'Style' })
    expect(command().keys ?? []).toEqual([])
    expect(commandHint(SET_STATE_ID)).toBe(SET_STATE_HINT)
    select(['a'])
    for (const appMode of ['factory', 'basic'] as const) {
      useUI.setState({ appMode })
      expect(isEnabled(command()), appMode).toBe(true)
    }
  })

  it('is greyed with nothing selected, and with connectors alone, and says what to do', () => {
    expect(isEnabled(command())).toBe(false)
    expect(commandUnavailable(SET_STATE_ID)).toBe('Select a shape first')
    select([], ['ab'])
    expect(isEnabled(command())).toBe(false)
    expect(runCommand(SET_STATE_ID)).toBe(false)
    expect(useStateMenu.getState().menu).toBeNull()
  })

  it('opens the menu for one shape or more, with a connector among them too', () => {
    for (const [shapes, connectors] of [[['a'], []], [['a', 'b', 'c'], []], [['a', 'b'], ['ab']]]) {
      useStateMenu.setState({ menu: null })
      select(shapes, connectors)
      expect(isEnabled(command())).toBe(true)
      expect(runCommand(SET_STATE_ID)).toBe(true)
      expect(useStateMenu.getState().menu).not.toBeNull()
    }
  })

  it('leads the list for its title typed whole while a shape is selected', () => {
    select(['a'])
    const listed = (typed: string): string[] => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
    expect(listed('set state')[0]).toBe(SET_STATE_ID)
  })
})

describe('what the menu "Set state…" writes, by the writer of the properties panel', () => {
  it('is one step of Undo for one shape and for three, and one Undo takes all back', () => {
    for (const ids of [['a'], ['a', 'b', 'c']]) {
      const before = steps()
      setNodeState(ids, 'in review')
      expect(states(...ids)).toEqual(ids.map(() => 'in review'))
      expect(steps()).toBe(before + 1)
      useDoc.getState().undo()
      expect(states(...ids)).toEqual(ids.map(() => undefined))
    }
  })

  it('is no step where every shape says the word already', () => {
    setNodeState(['a', 'b'], 'tested')
    const before = steps()
    setNodeState(['a', 'b'], 'tested')
    expect(steps()).toBe(before)
  })

  it('leaves no state on a shape after "None": the saved file is the file from before a state was set', () => {
    const file = serializeDocument(doc())
    setNodeState(['a', 'm'], 'closed')
    expect(serializeDocument(doc())).not.toBe(file)
    setNodeState(['a', 'm'], '')
    expect('state' in node('a')).toBe(false)
    expect(serializeDocument(doc())).toBe(file)
  })

  it('leaves a connector of the selection as it was', () => {
    const before = edge('ab')
    select(['a', 'b'], ['ab'])
    setNodeState(useUI.getState().selection.nodeIds, 'open')
    expect(states('a', 'b')).toEqual(['open', 'open'])
    expect(edge('ab')).toBe(before)
  })
})
