// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { FACTORY_ONLY } from '../../commands/interface'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { paletteRows } from '../../commands/palette/model'
import { allCommands, getCommand, installHotkeys, isEnabled, runCommand } from '../../commands/registry'
import { SELECT_FIRST, SET_TEAM_HINT } from '../../factory/teams/words'
import { useUI } from '../../store/uiStore'
import { SET_TEAM_ID } from './ids'
import { useTeamMenu } from './store'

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
  resetApp()
  useUI.setState({ appMode: 'factory' })
  useTeamMenu.setState({ menu: null })
})

const command = () => getCommand(SET_TEAM_ID)!

describe('"Set the team…"', () => {
  it('is a command of the group Factory with no key of its own, found by the words a person would type', () => {
    expect(command()).toMatchObject({ title: 'Set the team…', group: 'Factory' })
    expect(command().keys ?? []).toEqual([])
    expect((command().keywords ?? '').split(' ')).toEqual(['team', 'owner', 'owns', 'ownership', 'assign', 'swimlane', 'lane'])
    expect(commandHint(SET_TEAM_ID)).toBe(SET_TEAM_HINT)
  })

  it('is greyed with nothing selected, and with connectors alone, and says what to do', () => {
    expect(isEnabled(command())).toBe(false)
    expect(commandUnavailable(SET_TEAM_ID)).toBe(SELECT_FIRST)
    select([], ['ab'])
    expect(isEnabled(command())).toBe(false)
    expect(runCommand(SET_TEAM_ID)).toBe(false)
    expect(useTeamMenu.getState().menu).toBeNull()
  })

  it('opens the menu for one shape or more', () => {
    select(['a'])
    expect(commandUnavailable(SET_TEAM_ID)).toBeUndefined()
    expect(runCommand(SET_TEAM_ID)).toBe(true)
    expect(useTeamMenu.getState().menu).not.toBeNull()
  })

  it('is greyed in Basic with the sentence of every command of AI factory', () => {
    select(['a'])
    useUI.setState({ appMode: 'basic' })
    expect(isEnabled(command())).toBe(false)
    expect(commandUnavailable(SET_TEAM_ID)).toBe(FACTORY_ONLY)
  })

  it('is listed for every word it is found by, and for its title typed whole', () => {
    select(['a'])
    const listed = (typed: string): string[] => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
    for (const typed of ['team', 'owner', 'owns', 'ownership', 'assign', 'swimlane', 'lane']) expect(listed(typed), typed).toContain(SET_TEAM_ID)
    expect(listed('set the team')[0]).toBe(SET_TEAM_ID)
  })
})
