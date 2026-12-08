import { randomUUID } from 'node:crypto'
import { checkDiagram } from '../../src/api/check'
import type { ArchClient } from '../client'
import { ask } from './agent'
import type { TurnRequest } from './agent'
import type { Ask } from './asks'
import { EXAMPLES } from './examples'
import { added, othersChanged } from './nothingElse'

/** One ask, asked once: what the bench's own clock and the document say of the turn. */
export interface Run {
  /** From sending the message to the turn's end, by the bench's clock. */
  seconds: number
  /** To the first line of a thing done; null when the turn did nothing. */
  firstAct: number | null
  /** The turn's own time, ended less started: it leaves out the server's look at the program. */
  turnSeconds: number | null
  /** The turn's lines of things done. */
  calls: number
  /** Its answer, word for word, and how many words that is. */
  answer: string
  words: number
  /** Whether the drawing holds what was asked; null where the ask has no proof. */
  done: boolean | null
  /** How many things that are not the ask's own differ from the copy. */
  differ: number
  /** The findings of the app's own check after the turn, less those of the copy. */
  clean: number
  /** The model and the effort the turn's record names; null: as the program is set up. */
  model: string | null
  effort: string | null
  /** The care the turn's record names; null on a server that knows no such choice. */
  care: string | null
  /** Why the turn failed; absent when it ended well. */
  refusal?: string
}

/** What the bench put on the server, to take away again. */
export interface Made {
  diagrams: string[]
  chats: string[]
}

/** Who answers and, only where the person gave them, the model, the effort and the care. */
export type How = Omit<TurnRequest, 'diagram' | 'message'>

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)

const between = (start: unknown, end: unknown): number | null => {
  const seconds = (Date.parse(String(end)) - Date.parse(String(start))) / 1000
  return Number.isFinite(seconds) ? seconds : null
}

/** Asks one thing on a fresh copy of its example, and reads from the document what came of it: the agent is never asked to check. Whoever aborts `stop` has the turn stopped. */
export async function measure(client: ArchClient, asked: Ask, how: How, made: Made, stop: AbortSignal): Promise<Run> {
  const copy = await client.create({ name: `Bench: ${asked.name}`, ...(asked.example === null ? {} : { document: EXAMPLES[asked.example]() }) })
  made.diagrams.push(copy.id)
  const before = (await client.get(copy.id)).document
  const chatId = `bench-${randomUUID()}`
  made.chats.push(chatId)
  const answered = await ask(client, chatId, { diagram: copy.id, message: asked.message, ...how }, stop)
  const after = (await client.get(copy.id)).document
  const turn = answered.turn ?? {}
  const answer = text(turn.text) ?? ''
  const own = asked.own === 'everything' ? null : (asked.own?.(before, after) ?? added(before, after))
  return {
    seconds: answered.seconds,
    firstAct: answered.firstAct,
    turnSeconds: between(turn.startedAt, turn.endedAt),
    calls: Array.isArray(turn.activity) ? turn.activity.length : 0,
    answer,
    words: answer.split(/\s+/).filter((word) => word !== '').length,
    done: asked.proof ? asked.proof(before, after) : null,
    differ: own === null ? 0 : othersChanged(before, after, own),
    clean: checkDiagram(after).length - checkDiagram(before).length,
    model: text(turn.modelName),
    effort: text(turn.effortName),
    care: text(turn.care),
    ...(answered.refusal === undefined ? {} : { refusal: answered.refusal }),
  }
}
