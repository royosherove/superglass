import { partOfAddress } from '../../src/api/addressPart'
import { SETUP_CAUSES, TRIAL_KINDS } from '../../src/api/agentSetup'
import type { TrialKind } from '../../src/api/agentSetup'
import { UNSEEN } from '../../src/api/factoryText'
import { isRecord } from '../../src/api/fields'
import { AnswerTooLong } from '../client'
import type { ArchClient } from '../client'
import type { AgentList } from './checks'
import { causeQuoted } from './words'

/**
 * The trial of an agent that `superglass doctor --try-agent` asks a running server for: which agent, the one
 * request, and the reading of its answer. A person may have pointed the command at any server, so every part
 * of an answer is read anew here, and nothing of it is taken for a word of the command.
 */

/** How long the command waits for the answer of a trial. The server gives the agent a minute, then ends it and clears its folder. */
export const TRIAL_WAIT_SECONDS = 90

/** The most bytes of an answer to a trial that are read: an answer of a server is a few hundred. */
export const MOST_ANSWER = 65_536

/** The most letters of the first line of the agent program that are said. */
const MOST_LINE = 200
/** The most letters of an agent's name, and of the server's sentence of what to do, in the line of the trial. */
const MOST_NAME = 80
const MOST_NOTE = 400

/** The agent that is tried: its id as the list says it, and its name and note held to one line. */
export interface TriedAgent {
  id: string
  name: string
  note?: string
}

/** Why no kind is known: no trial was begun, or its answer was not read. */
export type NotAsked = 'no-server' | 'not-said' | 'cannot' | 'no-agent' | 'no-part' | 'running' | 'resting' | 'closing' | 'unknown-agent' | 'status' | 'unread' | 'silent' | 'gone'

/** What an answer says: one of the six kinds, or why none is known. */
export type TrialRead =
  | { kind: TrialKind; cause?: string; line?: string }
  | { kind: 'not-asked'; why: NotAsked; status?: number; seconds?: number }

/** What a trial came to, with the agent where one was chosen. */
export type Tried = TrialRead & { agent?: TriedAgent }

/** The first letters of a text, counted by letters: a letter outside the first plane is one. */
const cut = (text: string, most: number): string => Array.from(text).slice(0, most).join('')

/** A text of the list on one line: without a line break, a tab or any other mark that nobody sees, and cut. */
const onOneLine = (text: string, most: number): string => cut(text.replace(UNSEEN, ''), most)

/** The seconds after which to ask again, where the answer names a whole number of them that is worth saying. */
const secondsLeft = (seconds: unknown): number | undefined => (typeof seconds === 'number' && Number.isInteger(seconds) && seconds >= 1 && seconds <= 3600 ? seconds : undefined)

const notAsked = (why: NotAsked, more: { status?: number; seconds?: number } = {}): TrialRead => ({ kind: 'not-asked', why, ...more })

/** A refusal by its code or its status. The server's sentence is never read. */
function readRefusal(status: number, body: unknown): TrialRead {
  const code = isRecord(body) ? body.code : undefined
  if (status === 404 || status === 405) return notAsked('cannot')
  if (status === 409 && code === 'trial-running') return notAsked('running')
  if (status === 429) return notAsked('resting', { seconds: secondsLeft(isRecord(body) ? body.seconds : undefined) })
  if (status === 503) return notAsked('closing')
  if (status === 400 && code === 'unknown-harness') return notAsked('unknown-agent')
  return notAsked('status', { status })
}

/**
 * The answer to a trial of the agent with the id `asked`. A kind that is no word of the six, or an answer about
 * another agent, is not read. A cause stands beside `refused` and `fault` alone: a word of the server's list as
 * it is, any other as it is quoted. A line stands beside `fault` alone and is a text, cut by letters.
 */
export function readTrial(asked: string, status: number, body: unknown): TrialRead {
  if (status !== 200) return readRefusal(status, body)
  if (!isRecord(body) || body.harness !== asked) return notAsked('unread')
  const kind = TRIAL_KINDS.find((word) => word === body.kind)
  if (kind === undefined) return notAsked('unread')
  if (kind !== 'refused' && kind !== 'fault') return { kind }
  const { cause, line } = body
  return {
    kind,
    ...(cause === undefined ? {} : { cause: SETUP_CAUSES.find((word) => word === cause) ?? causeQuoted(cause) }),
    ...(kind === 'fault' && typeof line === 'string' ? { line: cut(line, MOST_LINE) } : {}),
  }
}

/** The agent that the chat of a server starts with, by the id that its list names, or why none can be asked. */
export function agentToTry(running: boolean, agents: AgentList | null): TriedAgent | NotAsked {
  if (!running) return 'no-server'
  if (!agents) return 'not-said'
  if (!agents.trial) return 'cannot'
  const first = agents.agents.find((agent) => agent.id === agents.first)
  if (!first) return 'no-agent'
  return { id: first.id, name: onOneLine(first.name, MOST_NAME), ...(first.note === undefined ? {} : { note: onOneLine(first.note, MOST_NOTE) }) }
}

/**
 * Asks the server behind `client` once for a trial of the agent its chat starts with, and reads the answer.
 * `before` is told the agent the moment before the request goes out; where none goes out it is not called.
 * Past `within` thousandths of a second the connection is closed, so the server ends the trial.
 */
export async function tryAgent(client: ArchClient, running: boolean, agents: AgentList | null, before: (agent: TriedAgent) => void, within = TRIAL_WAIT_SECONDS * 1000): Promise<Tried> {
  const agent = agentToTry(running, agents)
  if (typeof agent === 'string') return notAsked(agent)
  const part = partOfAddress(agent.id)
  if (part === undefined) return { agent, ...notAsked('no-part') }
  before(agent)
  const signal = AbortSignal.timeout(within)
  try {
    const { status, body } = await client.trial(part, { signal, most: MOST_ANSWER })
    return { agent, ...readTrial(agent.id, status, body) }
  } catch (error) {
    return { agent, ...notAsked(signal.aborted ? 'silent' : error instanceof AnswerTooLong ? 'unread' : 'gone') }
  }
}
