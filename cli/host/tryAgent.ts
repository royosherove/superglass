import type { ArchClient } from '../client'
import { firstAgent, readTrial } from './checks'
import type { AgentList, Trial } from './checks'
import { doctorWords } from './words'

/**
 * The one thing `superglass doctor` does that spends anything, and only where `--try-agent` asked for it: the
 * server asks the agent the chat starts with its own one question (docs/agent.md, "Setting the agent up").
 * `say` is told first what is about to happen. Nothing is asked where the server offers no agent.
 */
export async function tryAgent(client: ArchClient, agents: AgentList | null, say: (sentence: string) => void): Promise<Trial> {
  const agent = firstAgent(agents)
  if (!agent) return { state: 'no-agent' }
  say(doctorWords.asksOnce(agent.name))
  const answer = await client.request('POST', `/api/agent/harnesses/${encodeURIComponent(agent.id)}/trial`)
  return readTrial(answer.status, answer.body, agent)
}
