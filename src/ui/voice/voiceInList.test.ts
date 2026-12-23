// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../../commands/defs/everyCommand'
import { FIND_A_COMMAND } from '../../commands/defs/help'
import { resetApp } from '../../commands/defs/testkit'
import { commandHint } from '../../commands/meta'
import { listed } from '../../commands/palette/testkit'
import { allCommands, getCommand, runCommand } from '../../commands/registry'
import { loadSample } from '../../samples'
import { useUI } from '../../store/uiStore'
import type { AppMode } from '../../store/uiStore'
import { AGENT_VOICE_PART_ID } from '../settings/agentVoiceWords'
import { askedPart, askedTab, forgetAskedPart } from '../settings/openAt'
import { CHOOSE_VOICE } from './commands'
import { CHOOSE_VOICE_TITLE } from './words'

/*
 * The word "voice" typed into the list of commands, on the real registry: it finds the command that opens
 * Settings at the part where the voice that reads the answers is chosen.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

beforeEach(() => {
  resetApp(loadSample('ticket-to-pull-request')!)
  forgetAskedPart()
})

const found = (typed: string): string[] => listed(allCommands().filter((command) => command.id !== FIND_A_COMMAND), typed).map((row) => row.command.id)

describe.each<AppMode>(['factory', 'basic'])('typed into the list of commands of %s', (appMode) => {
  beforeEach(() => useUI.getState().setAppMode(appMode))

  it.each(['voice', 'voices', 'choose voice'])('"%s" finds the command that opens the choice of a voice', (typed) => {
    expect(found(typed)).toContain(CHOOSE_VOICE)
  })

  it('its title typed whole leads with it', () => {
    expect(found(CHOOSE_VOICE_TITLE)[0]).toBe(CHOOSE_VOICE)
  })
})

describe('the command', () => {
  it('is the Agent’s, titled as a row that opens a dialog, and says on its second line where it goes', () => {
    expect([getCommand(CHOOSE_VOICE)?.group, getCommand(CHOOSE_VOICE)?.title]).toEqual(['Agent', 'Choose a voice…'])
    expect(commandHint(CHOOSE_VOICE)).toBe('The voice that reads to you: Settings opens at that part')
  })

  it('opens Settings at the part "Read the agent’s answers aloud" of the tab "Agent"', () => {
    runCommand(CHOOSE_VOICE)
    expect([useUI.getState().dialog, askedPart(), askedTab()]).toEqual(['settings', AGENT_VOICE_PART_ID, 'agent'])
  })
})
