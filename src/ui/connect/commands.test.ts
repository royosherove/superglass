// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CONNECT_TITLE, LIVE_EVENTS_TITLE } from '../../api/connect'
import { connectFacts } from '../../api/testing/connectFacts'
import { registerEveryCommand } from '../../commands/defs/everyCommand'
import { FIND_A_COMMAND } from '../../commands/defs/help'
import { resetApp } from '../../commands/defs/testkit'
import { commandHint } from '../../commands/meta'
import { listed } from '../../commands/palette/testkit'
import { allCommands, getCommand, isEnabled, runCommand } from '../../commands/registry'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { AppMode } from '../../store/uiStore'
import { registryLookup, resolveMenu } from '../chrome/menuModel'
import type { MenuRow } from '../chrome/menuModel'
import { menusFor } from '../chrome/menuSpec'
import { connect, useConnect } from './store'

/*
 * The command "Connect your own agent to this app…" on the real registry: what it is, what its rows in Help and
 * in the Agent menu say, and that the rows a person gets today for "connect" and "agent" stand before it in
 * Basic too (the table ../../commands/palette/firstRows.ts holds the other words, and AI factory's).
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

const FACTS = connectFacts()

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

beforeEach(() => {
  resetApp(loadSample('ticket-to-pull-request')!)
  useConnect.setState({ facts: null, known: true })
  vi.spyOn(connect, 'look').mockResolvedValue()
})

/** A menu of the bar as the app resolves it now. */
function menu(id: 'help' | 'agent', appMode: AppMode): MenuRow[] {
  useUI.getState().setAppMode(appMode)
  const spec = menusFor(appMode).find((item) => item.id === id)!
  return resolveMenu(spec.entries, { lookup: registryLookup, doc: useDoc.getState().doc, viewMode: useUI.getState().viewMode })
}

const rowOf = (rows: MenuRow[]) => rows.find((row) => row.type === 'command' && row.id === 'agent.connect')
const found = (typed: string): string[] => listed(allCommands().filter((command) => command.id !== FIND_A_COMMAND), typed).map((row) => row.command.id)

describe('the command', () => {
  it('is in the chat\'s group, with no chord, and never greyed', () => {
    const command = getCommand('agent.connect')!
    expect(command.title).toBe(CONNECT_TITLE)
    expect(command.group).toBe('Agent')
    expect(command.keys ?? []).toEqual([])
    expect(isEnabled(command)).toBe(true)
  })

  it('says the state first in its second line, as it stands at that moment', () => {
    expect(commandHint('agent.connect')).toBe('Agents: cannot connect. A prompt and the steps to copy for Claude Code, Kiro, Codex or any agent you run yourself')
    useConnect.setState({ facts: FACTS })
    expect(commandHint('agent.connect')).toMatch(/^Agents: can connect\. /)
  })

  it('opens the dialog on its first part', () => {
    runCommand('agent.connect')
    expect(useUI.getState().dialog).toBe('connect')
    expect(useConnect.getState().part).toBe('agent')
    useUI.getState().openDialog(null)
  })
})

describe('the command "Live events…"', () => {
  it('is in the chat\'s group, with no chord, never greyed, and says what the part is for', () => {
    const command = getCommand('agent.liveEvents')!
    expect(command.title).toBe(LIVE_EVENTS_TITLE)
    expect(command.title).toBe('Live events…')
    expect(command.group).toBe('Agent')
    expect(command.keys ?? []).toEqual([])
    expect(isEnabled(command)).toBe(true)
    expect(commandHint('agent.liveEvents')).toBe('How an agent or a script sends events to this app, and the switch that shows them')
  })

  it('opens the dialog on its part "Live events"', () => {
    runCommand('agent.liveEvents')
    expect(useUI.getState().dialog).toBe('connect')
    expect(useConnect.getState().part).toBe('live')
    useUI.getState().openDialog(null)
  })
})

describe.each(['factory', 'basic'] as const)('the menus of %s', (appMode) => {
  it('Help has the row first of its second block, with the state under its title', () => {
    const rows = menu('help', appMode)
    const first = rows.findIndex((row) => row.type === 'separator')
    expect(rows[first + 1]).toMatchObject({ type: 'command', id: 'agent.connect', title: CONNECT_TITLE, enabled: true })
    expect(rowOf(rows)).toMatchObject({ detail: commandHint('agent.connect') })
    expect(commandHint('agent.connect')).toMatch(/^Agents: cannot connect\. /)
  })

  it('the Agent menu has it after "Choose the agent, model and effort", and says "can connect" once a server answers', () => {
    useConnect.setState({ facts: FACTS })
    const rows = menu('agent', appMode)
    const ids = rows.flatMap((row) => (row.type === 'command' ? [row.id] : []))
    expect(ids.indexOf('agent.connect')).toBe(ids.indexOf('agent.chooseAgent') + 1)
    expect(rowOf(rows)).toMatchObject({ title: CONNECT_TITLE, detail: expect.stringMatching(/^Agents: can connect\. /) })
  })

  it.each(['help', 'agent'] as const)('the %s menu has "Live events…" under the row that opens the dialog', (id) => {
    const rows = menu(id, appMode)
    const at = rows.findIndex((row) => row.type === 'command' && row.id === 'agent.connect')
    expect(rows[at + 1]).toMatchObject({ type: 'command', id: 'agent.liveEvents', title: LIVE_EVENTS_TITLE, enabled: true })
  })
})

describe('the rows a person gets today in Basic', () => {
  beforeEach(() => useUI.getState().setAppMode('basic'))

  it('"connect" gives the connector tool, the live feed, "Connect this shape to…" and "Connect the selected shapes", then the command', () => {
    expect(found('connect').slice(0, 5)).toEqual(['tool.connect', 'flow.liveFeed', 'insert.connectTo', 'insert.connector', 'agent.connect'])
  })

  it('"agent" gives the chat\'s rows first, and the command is in the list', () => {
    expect(found('agent').slice(0, 3)).toEqual(['agent.chat', 'agent.newChat', 'agent.stop'])
    expect(found('agent')).toContain('agent.connect')
  })
})
