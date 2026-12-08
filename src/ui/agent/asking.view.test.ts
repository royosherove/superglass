// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { PUT_IN_THE_CHAT } from '../../factory/bottleneck/plays/most'
import type { AgentHarness } from '../../remote/agent'
import { agentCanBeAsked as theViewReads, askWords } from '../factory/bottleneck/session'
import { agent } from './agent'
import { agentCanBeAsked } from './asking'
import type { AgentService } from './store'

/**
 * The Bottleneck view's button for the agent ("Put this question in the chat", or "Copy the question" with nobody signed in:
 * ai-factory-toc.md, T5.2 and check 13 of its T12) and the chat's own reader of "can a question be put to the
 * agent now" (./asking) say one thing in every state of the chat. The view built its reading on the chat's store
 * before the chat had a reader of its own; until the view calls the chat's, this test holds the two together,
 * and it holds as well once it does.
 */

const CLAUDE: AgentHarness = { id: 'claude', name: 'Claude Code', installed: true, version: '2.1.330' }
const KIRO_SIGNED_OUT: AgentHarness = { id: 'kiro', name: 'Kiro CLI', installed: true, signedOut: true, note: 'Not signed in yet: run "kiro-cli login".' }
const KIRO_MISSING: AgentHarness = { id: 'kiro', name: 'Kiro CLI', installed: false, note: 'Install it, then check again.' }

const SERVICES: AgentService[] = ['unknown', 'checking', 'ready', 'absent', 'unavailable', 'failed']
/** The lists a server can give, with the person's choice and the server's default: [harnesses, choice, default]. */
const LISTS: Array<[AgentHarness[], string | null, string | null]> = [
  [[], null, null],
  [[CLAUDE], null, 'claude'],
  [[KIRO_SIGNED_OUT], null, 'kiro'],
  [[KIRO_MISSING], null, 'kiro'],
  [[CLAUDE, KIRO_SIGNED_OUT], null, 'claude'],
  [[CLAUDE, KIRO_SIGNED_OUT], 'kiro', 'claude'],
  [[CLAUDE, KIRO_SIGNED_OUT], null, 'kiro'],
  [[CLAUDE, KIRO_SIGNED_OUT], 'claude', 'kiro'],
  [[CLAUDE, KIRO_MISSING], 'kiro', 'claude'],
  [[CLAUDE, KIRO_SIGNED_OUT], 'gone', 'claude'],
]

const start = agent.store.getState()

afterEach(() => {
  agent.store.setState(start, true)
})

describe('the Bottleneck view\'s button and the chat\'s reader', () => {
  it('say one thing in every state of the chat: the question for the chat where a question can be put, "Copy the question" where nobody can be asked', () => {
    let asked = 0
    let copied = 0
    for (const service of SERVICES) {
      for (const [harnesses, harnessChoice, defaultHarness] of LISTS) {
        agent.store.setState({ service, harnesses, harnessChoice, defaultHarness })
        const can = agentCanBeAsked()
        const where = `${service}, ${harnesses.map((one) => one.id).join('+') || 'no agent'}, choice ${harnessChoice}, default ${defaultHarness}`
        expect(theViewReads(), where).toBe(can)
        expect(askWords(), where).toBe(can ? PUT_IN_THE_CHAT : 'Copy the question')
        if (can) asked++
        else copied++
      }
    }
    // Both answers are met on the way: the table is no table of one answer.
    expect(asked).toBeGreaterThan(20)
    expect(copied).toBeGreaterThan(20)
  })
})
