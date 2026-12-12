import type { AgentHarness } from '../../remote/agent'
import { canAnswer } from './store'

/**
 * The lines that are left to run in a terminal before an agent can answer, in the order in which they are run:
 * none for an agent that can answer; for one that is not on this computer the line that installs it and then the
 * line that signs in; for one that is installed with nobody signed in, the line that signs in alone. An agent
 * that is not installed and has no line that installs it has none: nothing signs in to a program that is not there.
 */
export function linesLeft(harness: Pick<AgentHarness, 'installed' | 'signedOut' | 'terminalLines'>): string[] {
  if (canAnswer(harness)) return []
  const { install, login } = harness.terminalLines ?? {}
  if (harness.installed) return login === undefined ? [] : [login]
  if (install === undefined) return []
  return login === undefined ? [install] : [install, login]
}
