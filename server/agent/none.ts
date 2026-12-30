import type { AgentContext, AgentService } from './index'
import { presentRefused, switchRefused, windowRefused, workRefused } from './presentHold'

/**
 * The agent service of a server that was started with no agents (`agents: false`): a program's own server for
 * one job, such as the one the command line starts for an export. It reads no config file, looks for no
 * installed agent and starts no program. Every request under `/api/agent` gets the same answer, 501: the page
 * and the command line read it as a server that has no agent chat.
 */
export function noAgents(fail: AgentContext['fail']): AgentService {
  return {
    handle: async () => fail(501, 'This server was started with no agents: it has no agent chat.'),
    atWork: () => [],
    // No chat runs here: whoever names one is answered as for a chat that nobody knows.
    presentRefused: () => presentRefused(null),
    windowRefused: () => windowRefused(null),
    workRefused: () => workRefused(null),
    switchRefused: () => switchRefused(null),
    keepUnwritten: () => undefined,
    close: async () => undefined,
  }
}
