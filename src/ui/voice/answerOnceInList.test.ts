// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentWayOf } from '../../api/agentWays'
import { registerEveryCommand } from '../../commands/defs/everyCommand'
import { FIND_A_COMMAND } from '../../commands/defs/help'
import { resetApp } from '../../commands/defs/testkit'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { listed } from '../../commands/palette/testkit'
import { allCommands, getCommand, isEnabled } from '../../commands/registry'
import { loadSample } from '../../samples'
import { useUI } from '../../store/uiStore'
import { SECRET_NOT_READ } from '../../voice/aloud/withoutSecrets'
import { staticCommandIds } from '../chrome/menuSpec'
import { ALOUD, ANSWER_ONCE } from './commands'
import { ANSWER_NOT_SENT, ANSWER_ONCE_HINT, ANSWER_ONCE_TITLE, NO_SERVICE, NOT_READ } from './words'

/*
 * The row that has the last answer read once by a speech service, on the real registry: what leads to it, what
 * it says, and that the list of commands is its only place.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

beforeEach(() => resetApp(loadSample('ticket-to-pull-request')!))

const found = (typed: string): string[] => listed(allCommands().filter((command) => command.id !== FIND_A_COMMAND), typed).map((row) => row.command.id)

describe('the row that has the last answer read once by the speech service', () => {
  it.each(['eleven', 'elevenlabs', 'last answer'])('leads the list for "%s"', (typed) => {
    expect(found(typed)[0]).toBe(ANSWER_ONCE)
  })

  it.each(['aloud', 'read aloud', 'out loud'])('leaves "%s" to the switch that reads every answer by the voice of the computer', (typed) => {
    expect(found(typed)[0]).toBe(ALOUD)
  })

  it('says on its second line what a press sends, and is greyed with its reason where the chat has no answer', () => {
    const command = getCommand(ANSWER_ONCE)!
    expect([command.group, command.title, commandHint(ANSWER_ONCE)]).toEqual(['Agent', ANSWER_ONCE_TITLE, 'Sends the first lines of the answer to ElevenLabs'])
    expect([isEnabled(command), commandUnavailable(ANSWER_ONCE)]).toEqual([false, ANSWER_NOT_SENT.none])
  })

  it('is greyed with its reason while a talk is presented', () => {
    useUI.setState({ presenting: true })
    expect([isEnabled(getCommand(ANSWER_ONCE)!), commandUnavailable(ANSWER_ONCE)]).toEqual([false, ANSWER_NOT_SENT.presenting])
  })

  it('says its second line and each reason within the room of their row: each at most 53 letters beside the title of 36', () => {
    // The reckoning of the rows of the list (../../commands/defs/rowsAndPlacing.test.ts): 492 px for a title at 6.1 px a letter and a line at 5.05 px a letter.
    const room = Math.floor((492 - ANSWER_ONCE_TITLE.length * 6.1) / 5.05)
    expect([ANSWER_ONCE_TITLE.length, room]).toEqual([36, 53])
    for (const line of [ANSWER_ONCE_HINT, ...Object.values(ANSWER_NOT_SENT)]) expect(line.length, line).toBeLessThanOrEqual(room)
  })

  it('has messages of one sentence each: 84 letters where no service is ready, beside 43, 35 and 55', () => {
    expect([NO_SERVICE.length, NOT_READ.refused.length, NOT_READ.failed.length, SECRET_NOT_READ.length]).toEqual([84, 43, 35, 55])
    expect(NO_SERVICE.match(/[.!?]/g)).toEqual(['.'])
  })

  it('is a row of the list of commands alone and stays with the person, because it sends a request: no menu holds it and no agent runs it', () => {
    expect(staticCommandIds()).not.toContain(ANSWER_ONCE)
    expect(agentWayOf(ANSWER_ONCE)).toEqual({ person: 'sends' })
  })
})
