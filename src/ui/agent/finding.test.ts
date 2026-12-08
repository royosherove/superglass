// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs/index'
import { paletteRows } from '../../commands/palette/model'
import { allCommands, getCommand } from '../../commands/registry'
import { useUI } from '../../store/uiStore'

/**
 * Finding the three commands that choose the agent, its model and its effort in the palette (docs/agent.md,
 * "Choosing the agent, the model and the effort"): where each stands for the words a person types, by the
 * palette's own ranking and with every command of the app registered, the shapes of the library among them.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

beforeAll(() => {
  registerAllCommands()
})

const CHAT = ['agent.chat', 'agent.newChat', 'agent.stop']
const THREE = ['agent.chooseAgent', 'agent.chooseModel', 'agent.chooseEffort']

/** The ids of the commands the palette lists for what was typed, best first. */
function found(query: string): string[] {
  return paletteRows(allCommands(), query).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
}

describe.each(['factory', 'basic'] as const)('the three commands in the palette (%s)', (appMode) => {
  beforeAll(() => useUI.setState({ appMode }))

  it('are there, in the Agent group, with no chord of their own', () => {
    for (const id of THREE) {
      expect(getCommand(id)?.group, id).toBe('Agent')
      expect(getCommand(id)?.keys ?? [], id).toEqual([])
      expect(getCommand(id)?.hidden ?? false, id).toBe(false)
    }
  })

  it('"effort", typed whole, leads with its command; "model" still leads with the shape, as it always did', () => {
    for (const word of ['effort', 'efforts']) expect(found(word)[0], word).toBe('agent.chooseEffort')
    // "model" + Enter arms the shape "AI model", as before this feature in both interfaces (nothing
    // that works is changed); the command that chooses the agent's model is among the first rows after the shapes.
    for (const word of ['model', 'Model']) {
      const first = paletteRows(allCommands(), word)[0]
      expect(first.type === 'command' && first.command.title, word).toBe('AI model')
      expect(found(word).indexOf('agent.chooseModel'), word).toBeGreaterThan(0)
      expect(found(word).indexOf('agent.chooseModel'), word).toBeLessThan(6)
    }
  })

  it('a word for changing a thing, with the thing, leads with that thing\'s command', () => {
    for (const verb of ['choose', 'switch', 'pick', 'select', 'configure']) {
      expect(found(`${verb} agent`)[0], `${verb} agent`).toBe('agent.chooseAgent')
      expect(found(`${verb} model`)[0], `${verb} model`).toBe('agent.chooseModel')
      expect(found(`${verb} effort`)[0], `${verb} effort`).toBe('agent.chooseEffort')
    }
    expect(found('change model')[0]).toBe('agent.chooseModel')
    expect(found('change effort')[0]).toBe('agent.chooseEffort')
    expect(found('agent settings').slice(0, 3)).toEqual(THREE)
    expect(found('which agent').indexOf('agent.chooseAgent')).toBeLessThan(found('which agent').indexOf('agent.chooseModel'))
  })

  it('"agent" still leads with the chat\'s three, "agents" with the chat, a new chat and how your own agent connects, and both find these', () => {
    // The chat's commands go by the name "Agent"; these do not, so that they never push one of those out. "Agents"
    // is also the word on the top bar's status, and the command behind it is that word's third row.
    expect(found('agent').filter((id) => !id.startsWith('insert.concept.')).slice(0, 3)).toEqual(CHAT)
    expect(found('agents').slice(0, 3)).toEqual(['agent.chat', 'agent.newChat', 'agent.connect'])
    for (const id of THREE) {
      expect(found('agent').indexOf(id), id).toBeGreaterThanOrEqual(3)
      expect(found('agent').indexOf(id), id).toBeLessThan(12)
      expect(found('agents'), id).toContain(id)
    }
    // "agents" is the list a person is after: the agent's command is near the top, not at the end.
    expect(found('agents').indexOf('agent.chooseAgent')).toBeLessThan(6)
  })

  it('the three are found together by the words of the menu\'s row, "Agent, model and effort"', () => {
    expect([...found('agent model effort')].sort()).toEqual([...THREE].sort())
    expect([...found('model effort').slice(0, 2)].sort()).toEqual(['agent.chooseEffort', 'agent.chooseModel'])
    // "effort" alone still leads with its own command ("model" alone leads with the shape: see above).
    expect(found('effort')[0]).toBe('agent.chooseEffort')
  })

  it('is found by what each is about', () => {
    expect(found('harness')).toContain('agent.chooseAgent')
    expect(found('claude')).toContain('agent.chooseAgent')
    expect(found('opus')[0]).toBe('agent.chooseModel')
    expect(found('reasoning')[0]).toBe('agent.chooseEffort')
    expect(found('thinking')[0]).toBe('agent.chooseEffort')
  })
})
