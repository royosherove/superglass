// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AGENT_KINDS, connectSteps, NOT_TRIED } from '../../api/connect'
import type { AgentKind, ConnectFacts } from '../../api/connect'
import { connectFacts } from '../../api/testing/connectFacts'
import { COPY_COMMAND } from '../connect/words'
import { COPY_ENTRY, hasBoth, ownAgentRows } from './ownAgentRows'

/**
 * The two rows that the empty chat shows of connecting an agent of the person's own: what each says and offers
 * to copy for each kind of agent and each word of the server, and the one key that remembers "Put away".
 */

const KINDS = Object.keys(AGENT_KINDS) as AgentKind[]

/** What a server answers where it looked: the skill and the entry of the tools, for a kind. */
const found = (kind: AgentKind, skill: boolean, tools: boolean): ConnectFacts => {
  const facts = connectFacts()
  return { ...facts, skill: { ...facts.skill, found: { [kind]: skill } }, mcp: { found: { [kind]: tools } } }
}

describe('the two rows for the agent in use', () => {
  it.each(KINDS)('%s: each row copies, to the letter, what the dialog copies for that kind from the same facts', (kind) => {
    const facts = connectFacts()
    const steps = connectSteps(facts, kind)
    const rows = ownAgentRows(facts, kind)
    expect(rows.map((row) => row.id)).toEqual(['skill', 'tools'])
    for (const row of rows) {
      const step = steps.find((one) => one.id === row.id)
      expect(row.copy?.text, row.id).toBe(step?.line)
      expect(row.title).toBe(step?.title)
    }
  })

  it('names a button for what it copies: the command of one line, or the entry of several lines', () => {
    const named = (kind: AgentKind) => ownAgentRows(connectFacts(), kind).map((row) => row.copy?.label)
    expect(named('claude')).toEqual([COPY_COMMAND, COPY_COMMAND])
    for (const kind of ['kiro', 'codex', 'agents'] as const) expect(named(kind), kind).toEqual([COPY_COMMAND, COPY_ENTRY])
  })

  it('marks a step that nobody carried out with that agent, as the dialog does, and no other', () => {
    for (const kind of KINDS) {
      const untried = connectSteps(connectFacts(), kind).filter((step) => !step.tried).map((step) => step.id)
      expect(ownAgentRows(connectFacts(), kind).filter((row) => row.mark !== null).map((row) => [row.id, row.mark]), kind).toEqual(untried.map((id) => [id, NOT_TRIED]))
    }
    expect(ownAgentRows(connectFacts(), 'claude').map((row) => row.mark)).toEqual([null, NOT_TRIED])
  })
})

describe('the three faces of a row', () => {
  it('not known (the server did not look): what the step does, how a person checks, and the thing to copy', () => {
    expect(ownAgentRows(connectFacts(), 'claude').map((row) => [row.face, row.says])).toEqual([
      ['notKnown', 'Teaches Claude Code when and how to use Superglass. If it is already installed, the command says so and changes nothing.'],
      ['notKnown', 'Gives Claude Code the Superglass tools while this app runs. To check, ask your agent which Superglass tools it has.'],
    ])
  })

  it('not there: what the step does and the thing to copy, and no word on checking', () => {
    const rows = ownAgentRows(found('claude', false, false), 'claude')
    expect(rows.map((row) => [row.face, row.says])).toEqual([
      ['notThere', 'Teaches Claude Code when and how to use Superglass.'],
      ['notThere', 'Gives Claude Code the Superglass tools while this app runs.'],
    ])
    expect(rows.every((row) => row.copy !== null)).toBe(true)
  })

  it('there: one line that says so, nothing to copy and no mark', () => {
    expect(ownAgentRows(found('claude', true, true), 'claude').map(({ face, says, copy, mark }) => ({ face, says, copy, mark }))).toEqual([
      { face: 'there', says: 'The skill is installed for Claude Code.', copy: null, mark: null },
      { face: 'there', says: 'Claude Code has the Superglass tools.', copy: null, mark: null },
    ])
  })

  it('reads the word for the kind in use alone: what is there for one agent says nothing of another', () => {
    expect(ownAgentRows(found('claude', true, true), 'kiro').map((row) => row.face)).toEqual(['notKnown', 'notKnown'])
    expect(ownAgentRows(found('kiro', true, false), 'kiro').map((row) => row.face)).toEqual(['there', 'notThere'])
  })

  it('says "your agent" for another agent, and where an entry goes in the words of the dialog’s note', () => {
    expect(ownAgentRows(connectFacts(), 'agents').map((row) => row.says)).toEqual([
      'Teaches your agent when and how to use Superglass. If it is already installed, the command says so and changes nothing.',
      "Gives your agent the Superglass tools while this app runs. Put this entry in your agent's MCP settings. To check, ask your agent which Superglass tools it has.",
    ])
    expect(ownAgentRows(found('kiro', false, false), 'kiro')[1].says).toBe('Gives Kiro the Superglass tools while this app runs. Put this entry in ~/.kiro/settings/mcp.json.')
    expect(ownAgentRows(found('agents', true, true), 'agents').map((row) => row.says)).toEqual(['The skill is installed for your agent.', 'Your agent has the Superglass tools.'])
  })

  it('says both in one sentence for the line at the end', () => {
    expect(hasBoth('claude')).toBe('Claude Code has the skill and the Superglass tools.')
    expect(hasBoth('agents')).toBe('Your agent has the skill and the Superglass tools.')
  })
})

describe('"Put away" is remembered by one key of the browser', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.resetModules()
  })

  it('keeps nothing until it is pressed, then one key of the chat’s family, and a page loaded after it starts with the part away', async () => {
    const first = await import('./ownAgentRows')
    expect(first.useOwnAgentAway.getState().away).toBe(false)
    expect(localStorage.length).toBe(0)
    first.putOwnAgentAway()
    expect(first.useOwnAgentAway.getState().away).toBe(true)
    expect(Object.keys(localStorage)).toEqual([first.OWN_AGENT_AWAY_KEY])
    expect(first.OWN_AGENT_AWAY_KEY).toMatch(/\.agent\.ownAgentAway$/)
    vi.resetModules()
    expect((await import('./ownAgentRows')).useOwnAgentAway.getState().away).toBe(true)
  })
})
