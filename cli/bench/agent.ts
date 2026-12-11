import { performance } from 'node:perf_hooks'
import { isRecord, show } from '../../src/api/fields'
import type { ArchClient } from '../client'
import { CliError, EXIT, UsageError } from '../errors'

/** The bench's side of the server's agent chat (docs/agent.md): who can answer, and one message asked as the page asks it, with no page. */

export interface Agent {
  id: string
  name: string
  installed: boolean
  version?: string
  note?: string
}

export interface Look {
  agents: Agent[]
  /** The agent that the chat starts with: a turn that names none gets it. */
  default?: string
  /** Whether the server starts an agent in a folder that a turn names. */
  folders?: boolean
  /** The mistake in the server's file of agents, where it has one. */
  configError?: string
  /** What the look took: the server starts each program to see that it is there, and asks no model. */
  seconds: number
}

const since = (start: number): number => (performance.now() - start) / 1000

const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)

/** What is said of a server that has no agent chat. `answered`: its answer to the look, "GET /api/agent/harnesses answered 404". */
type NoChat = (url: string, answered: string) => string

const nothingToMeasure: NoChat = (url, answered) => `${url} has no agent chat to measure (${answered}).`

/** A fresh look at the agents the server offers: it starts their programs again, whatever it knew. Whoever looks for another reason than the bench's says a server with no agent chat in their own words. */
export async function lookAtAgents(client: ArchClient, noChat: NoChat = nothingToMeasure): Promise<Look> {
  const start = performance.now()
  const { status, body } = await client.request('GET', '/api/agent/harnesses?refresh=1')
  const seconds = since(start)
  if (status !== 200 || !isRecord(body) || !Array.isArray(body.harnesses)) throw new CliError(noChat(client.url, `GET /api/agent/harnesses answered ${status}`), EXIT.unavailable)
  const agents = body.harnesses.filter(isRecord).map((item) => ({ id: String(item.id), name: text(item.name) ?? String(item.id), installed: item.installed === true, version: text(item.version), note: text(item.note) }))
  return { agents, default: text(body.default), folders: body.folders === true, configError: text(body.configError), seconds }
}

export const listed = (agents: readonly Agent[]): string => agents.map((agent) => `${agent.id} (${agent.name})`).join(', ')

/** The agent `--agent` names, where it can answer. The bench asks nobody by itself: there is no usual agent. */
export function ableAgent(look: Look, id: string | undefined): Agent {
  if (look.configError !== undefined) throw new CliError(`The server's list of agents has a mistake, so nobody is asked: ${look.configError}`, EXIT.unavailable)
  if (id === undefined) throw new UsageError(`Say which agent to ask: --agent <id>. This server has: ${listed(look.agents)}.`)
  const agent = look.agents.find((candidate) => candidate.id === id)
  if (agent === undefined) throw new UsageError(`This server has no agent called ${show(id)}. It has: ${listed(look.agents)}.`)
  if (!agent.installed) throw new CliError(`${agent.name} cannot answer on the server's machine${agent.note === undefined ? '.' : `: ${agent.note}`}`, EXIT.unavailable)
  return agent
}

/** What goes with the message: who answers and, only where the person gave them, the folder the agent is started in, the model, the effort and the care. */
export interface TurnRequest {
  diagram: string
  message: string
  harness: string
  folder?: string
  model?: string
  effort?: string
  care?: string
}

export interface Answered {
  /** From sending the message to the turn's end, by this program's clock. */
  seconds: number
  /** From sending the message to the first line of a thing done; null when the turn did nothing. */
  firstAct: number | null
  /** Why the turn failed or was never started; absent when it ended well. */
  refusal?: string
  /** The server's word for why it started no turn, where it gave one ("harness-no-folder"). */
  code?: string
  /** The turn as the chat's record has it; null when none was started. */
  turn: Record<string, unknown> | null
}

/** One event of a chat's stream (`GET /api/agent/chats/<id>/events`). */
export interface ChatEvent {
  name: string
  /** What a line of a thing done (`activity`) carries; null for every other event, and where it is too long or is no JSON. */
  data: unknown
}

/** The longest block of the stream whose data is read, in UTF-16 units: the server holds a line of a thing done far under it. */
const LONGEST_READ = 4096

/** What a block carries, read only where whoever listens shows it: the answer as it is written and the rest are not read. */
function dataOf(name: string, block: string): unknown {
  if (name !== 'activity' || block.length > LONGEST_READ) return null
  // Split at the line break alone: JSON leaves a separator of lines (U+2028) as it is, and it ends no line of the stream.
  const written = block.split('\n').find((line) => line.startsWith('data: '))
  if (written === undefined) return null
  try {
    return JSON.parse(written.slice('data: '.length))
  } catch {
    return null
  }
}

/** A chat's events as they arrive, until whoever listens stops or the stream is over. */
export async function* chatEvents(url: string, signal: AbortSignal): AsyncGenerator<ChatEvent> {
  const answer = await fetch(url, { headers: { Accept: 'text/event-stream' }, signal })
  if (!answer.ok || answer.body === null) throw new CliError(`${url} answered ${answer.status}: the chat cannot be listened to.`, EXIT.unavailable)
  const decoder = new TextDecoder()
  let held = ''
  try {
    for await (const chunk of answer.body) {
      const blocks = (held + decoder.decode(chunk, { stream: true })).split('\n\n')
      held = blocks.pop() ?? ''
      for (const block of blocks) {
        const name = /^event: (.+)$/m.exec(block)?.[1]
        if (name !== undefined) yield { name, data: dataOf(name, block) }
      }
    }
  } catch {
    // A server that is gone breaks the stream where one that closes ends it. The events are over either way, and
    // whoever listened asks the server what became of the turn: the client then says in words that nobody answers.
  }
}

/** The names of a chat's events as they arrive. */
export async function* eventNames(url: string, signal: AbortSignal): AsyncGenerator<string> {
  for await (const { name } of chatEvents(url, signal)) yield name
}

/** Stops the turn a chat is at, as the chat's Stop button does. Nothing running, or nobody answering: stopped either way. */
async function stopTurn(client: ArchClient, chatId: string): Promise<void> {
  await client.request('DELETE', `/api/agent/chats/${chatId}/turn`).catch(() => undefined)
}

/** Sends one message to a chat and waits for the turn's end, listening to the chat as a page does. Whoever aborts `stop` has the turn stopped; `heard` is handed each event of the turn as it arrives. */
export async function ask(client: ArchClient, chatId: string, request: TurnRequest, stop: AbortSignal, heard?: (event: ChatEvent) => void): Promise<Answered> {
  const chat = `/api/agent/chats/${chatId}`
  const listening = new AbortController()
  const stopping = (): void => void stopTurn(client, chatId)
  try {
    const events = chatEvents(`${client.url}${chat}/events`, listening.signal)
    // The stream's first event says where the chat stands: from then on nothing of the turn can be missed.
    await events.next()
    const sent = performance.now()
    const started = await client.request('POST', `${chat}/turns`, request)
    if (started.status !== 202) {
      const said = isRecord(started.body) ? started.body : {}
      const code = text(said.code)
      return { seconds: since(sent), firstAct: null, refusal: text(said.error) ?? `The server answered ${started.status}.`, ...(code === undefined ? {} : { code }), turn: null }
    }
    // A stop that came while the message was on its way found no turn to stop: it is stopped now.
    if (stop.aborted) stopping()
    else stop.addEventListener('abort', stopping, { once: true })
    let firstAct: number | null = null
    for await (const event of events) {
      heard?.(event)
      if (event.name === 'activity') firstAct ??= since(sent)
      if (event.name === 'done') break
    }
    const seconds = since(sent)
    const record = await client.request('GET', chat)
    const turns = isRecord(record.body) && Array.isArray(record.body.turns) ? record.body.turns.filter(isRecord) : []
    const turn = turns.at(-1) ?? null
    const refusal = turn === null || turn.done !== true ? 'The server stopped answering before the turn ended.' : turn.ok === true ? undefined : (text(turn.error) ?? (turn.stopped === true ? 'The turn was stopped.' : 'The turn failed.'))
    return { seconds, firstAct, ...(refusal === undefined ? {} : { refusal }), turn }
  } finally {
    stop.removeEventListener('abort', stopping)
    listening.abort()
  }
}

/** Forgets a chat the bench opened. One that is already gone is forgotten too. */
export async function forgetChat(client: ArchClient, chatId: string): Promise<void> {
  await client.request('DELETE', `/api/agent/chats/${chatId}`)
}
