// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { registerAllCommands } from '../defs/index'
import { resetApp } from '../defs/testkit'
import { allCommands } from '../registry'
import { aboutRow, paletteRows } from './model'
import type { PaletteItem } from './model'

/**
 * The line under the list, asked of every command the app registers. The rule's own tests (model.test.ts) use
 * made-up commands with fixed second lines; a real command may work its second line out anew, and then says
 * what it waits for in it.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())
vi.mock('../../ui/agent/actions', () => ({
  toggleAgentChat: vi.fn(),
  stopAgent: vi.fn(),
  newAgentChat: vi.fn(),
  agentIsWorking: vi.fn(() => false),
}))

beforeAll(() => {
  registerAllCommands()
})
beforeEach(() => {
  resetApp()
})

/** The sentences of a line, each without the mark it ends in. */
const sentences = (line: string): string[] => line.split(/(?<=[.!?…])\s+/).map((sentence) => sentence.replace(/[.!?…]$/, ''))

describe.each(['factory', 'basic'] as const)('the line under the list, for every command registered, in the interface "%s"', (appMode) => {
  it('says no sentence twice, with nothing selected', () => {
    useUI.setState({ appMode })
    const lines = paletteRows(allCommands(), '')
      .filter((row): row is PaletteItem => row.type === 'command')
      .map((row) => ({ title: row.command.title, said: sentences(aboutRow(row) ?? '') }))
    const twice = lines.filter(({ said }) => new Set(said).size !== said.length)
    expect(twice.map(({ title, said }) => `${title}: ${said.join('. ')}`)).toEqual([])
  })
})
