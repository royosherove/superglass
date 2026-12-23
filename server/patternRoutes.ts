import type { IncomingMessage, ServerResponse } from 'node:http'
import { summarize } from '../src/api'
import { isPlainId, isRecord, LONGEST_ID, show, showId } from '../src/api/fields'
import { inLine, placeInLine, turn } from '../src/api/inTurn'
import type { AnswersSent } from '../src/patterns/sentAnswers'
import type { Made, Refused } from '../src/patterns/types'
import { noRouteSaid } from './addressWritten'
import type { Workspace } from './workspace'

/**
 * `/api/patterns`: the patterns, each a factory that runs, made from the answers to a few questions.
 * - `GET /api/patterns`: every pattern with its questions, what may be answered to each and its usual answer,
 *   as rows and as text. Nothing is made by asking.
 * - `POST /api/patterns/<id>/make`: makes the factory of one pattern and keeps it as `POST /api/diagrams` keeps
 *   a document. The body is an object of four keys, all optional: `answers` (by the id of a question), `name`,
 *   `id` (of the new diagram) and `theme` (a shape theme). No body makes the pattern with its usual answers
 *   under its own name. The answer says the new diagram as `POST /api/diagrams` does, and what was made, the
 *   answers as used, what is left to fix, whether the factory keeps up with its load and the figures behind
 *   that.
 *
 * The drawing is built by the one maker of src/patterns (make.ts) and every sentence of a pattern is that
 * folder's (words.ts). The folder is loaded when a request first asks for it.
 *
 * WHAT IS READ OF A REQUEST IS BOUNDED BEFORE ANYTHING IS BUILT: the body by its bytes, its keys by their
 * names, `answers` by its own keys (src/patterns/sentAnswers.ts). A making works the load of the made factory
 * out in one piece, so it takes a place in the line of runs: one is made at a time, and a request that finds
 * the line full is told to ask again.
 */

/**
 * The most bytes of the body of a making. The largest `answers` that keeps its bounds weighs about 36 KB where
 * every letter takes three bytes; a name, an id and a theme fit beside it.
 */
export const MOST_BODY_BYTES = 64 * 1024

/** The keys that the body of a making takes. */
const KEYS = ['answers', 'name', 'id', 'theme'] as const
const KEYS_SAID = '"answers", "name", "id" and "theme"'

/** What the routes say of their own. A text of the request is named as `show` names one. */
export const SAYS = {
  /** The last line of the list: how one is made. */
  closing: 'To make one: POST /api/patterns/<id>/make, with the id that the first line of a pattern begins with. A question gets its usual answer unless the body names it: { "answers": { "<question>": <answer> } }.',
  /** Where to look, for an address under /api/patterns that is no route. */
  seeTheList: 'GET /api/patterns lists the patterns with every question.',
  tooLarge: `A making takes a body of ${MOST_BODY_BYTES / 1024} KB at the most.`,
  /** As the route of the diagrams says a body that is no JSON. */
  notJson: (error: unknown): string => `The request body is not valid JSON (${error instanceof Error ? error.message : 'it could not be read'}).`,
  notObject: 'Send an object: { "answers", "name", "id", "theme" }, all optional.',
  notTaken: (key: string): string => `A making does not take ${show(key)}: it takes ${KEYS_SAID} alone, and keeps what it makes.`,
  inAddress: (key: string): string => `A making reads nothing after "?" in its address: leave ${show(key)} out. What it makes is kept.`,
  notText: (key: string, sent: unknown): string => `"${key}" must be a text; got ${show(sent)}.`,
  /** As the workspace says an id that a diagram cannot have. */
  notAnId: (sent: unknown): string => `"id" must be 1 to ${LONGEST_ID} lower-case letters, digits, "-" or "_", starting with a letter or digit; got ${showId(sent)}.`,
}

export interface PatternRequest {
  req: IncomingMessage
  res: ServerResponse
  /** The parts of the address after `patterns`. */
  parts: string[]
  query: URLSearchParams
  /** Who asks, for the change events. */
  by: string
  workspace: Workspace
  /** The address of this server, known once it listens. */
  address: () => string
  /** How many tabs of the app are told of a diagram that this asker makes. */
  tabsTold: (by: string) => number
  allow: (...methods: string[]) => void
  send: (res: ServerResponse, status: number, body: unknown, headers?: Record<string, string>) => void
  fail: (status: number, message: string, details?: Record<string, unknown>) => never
}

/** What the body of a making asks, once it is read. */
interface Asked {
  answers?: AnswersSent
  name?: string
  id?: string
  theme?: string
}

/** The folder of the patterns, loaded when a request first asks for it: a server that is never asked loads none. */
async function patterns() {
  const [registry, list, words, sent] = await Promise.all([import('../src/patterns/registry'), import('../src/patterns/list'), import('../src/patterns/words'), import('../src/patterns/sentAnswers')])
  return { ...registry, ...list, ...words, ...sent }
}

async function list({ allow, send, res }: PatternRequest): Promise<void> {
  allow('GET')
  const { PATTERNS, listed, partsOf, patternLines } = await patterns()
  send(res, 200, { rows: listed(), text: [...PATTERNS.flatMap((pattern) => patternLines(pattern, partsOf(pattern))), SAYS.closing].join('\n') })
}

/** The text of the body of a making, or null where it weighs more than one may. What is over is not kept. */
async function bodyText(req: IncomingMessage): Promise<string | null> {
  if (Number(req.headers['content-length'] ?? 0) > MOST_BODY_BYTES) return null
  const chunks: Buffer[] = []
  let size = 0
  // Left alive when the loop is left early: the sender is still writing, and must be able to read the answer.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += (chunk as Buffer).length
    if (size > MOST_BODY_BYTES) return null
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** What a body asks, read by its own keys; each thing that it may not hold is refused by its name. */
function askedBy(text: string, isAnswersSent: (given: unknown) => given is AnswersSent, sentBoundsSays: string, fail: PatternRequest['fail']): Asked {
  if (text === '') return {}
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch (error) {
    return fail(400, SAYS.notJson(error))
  }
  if (!isRecord(body)) return fail(400, SAYS.notObject)
  const other = Object.keys(body).find((key) => !(KEYS as readonly string[]).includes(key))
  if (other !== undefined) return fail(400, SAYS.notTaken(other))
  for (const key of ['name', 'theme']) if (body[key] !== undefined && typeof body[key] !== 'string') return fail(400, SAYS.notText(key, body[key]))
  if (body.id !== undefined && (typeof body.id !== 'string' || !isPlainId(body.id))) return fail(400, SAYS.notAnId(body.id))
  if (body.answers !== undefined && !isAnswersSent(body.answers)) return fail(400, sentBoundsSays)
  return body as Asked
}

async function make({ req, res, query, by, workspace, address, tabsTold, allow, send, fail }: PatternRequest, id: string): Promise<void> {
  allow('POST')
  const text = await bodyText(req)
  if (text === null) {
    req.resume()
    return fail(413, SAYS.tooLarge)
  }
  const { PATTERNS, SENT_MOST, isAnswersSent, sentBoundsSays, refusals, madeSays, madeLines } = await patterns()
  // An id past the letters that one may have is no pattern's: it is not held against any.
  const pattern = id.length <= SENT_MOST.letters ? PATTERNS.find((one) => one.id === id) : undefined
  if (!pattern) return fail(404, refusals.noPattern(id, PATTERNS))
  const [inAddress] = query.keys()
  if (inAddress !== undefined) return fail(400, SAYS.inAddress(inAddress))
  const asked = askedBy(text, isAnswersSent, sentBoundsSays, fail)

  // Everything that reading alone can refuse is refused above: from here the request holds a place until it is answered.
  const gone = (): boolean => req.socket.destroyed
  const place = placeInLine(gone)
  try {
    const made = await inLine<Made | Refused | null>(async () => {
      // Whatever else waits is answered before the load of this factory is worked out, in one piece.
      await turn()
      if (gone()) return null
      const { makeFrom } = await import('../src/patterns/make')
      return makeFrom({ pattern: pattern.id, answers: asked.answers }, { name: asked.name, theme: asked.theme })
    }, place)
    // The asker hung up before its turn came: nobody reads an answer.
    if (made === null) return
    if ('refused' in made) return fail(400, made.refused)
    // Handed over as a document arrives from any other door: what JSON carries of it.
    const created = await workspace.create({ id: asked.id, name: asked.name, document: JSON.parse(JSON.stringify(made.doc)) }, by)
    const { document, ...rest } = created
    // Said with the name that the drawing is kept under, which is not always the name that was sent.
    const told: Made = { ...made, says: madeSays(pattern, made.answers, document.name) }
    send(
      res,
      201,
      {
        ...rest,
        name: document.name,
        summary: summarize(document),
        url: `${address()}/?doc=${encodeURIComponent(created.id)}`,
        tabsTold: tabsTold(by),
        says: told.says,
        answers: told.answers,
        toFix: told.toFix,
        verdict: told.verdict,
        standsOn: told.standsOn,
        text: madeLines(told).join('\n'),
      },
      { Location: `/api/diagrams/${encodeURIComponent(created.id)}`, ETag: `"${created.revision}"` },
    )
  } finally {
    place.leave()
  }
}

export async function patternRoutes(door: PatternRequest): Promise<void> {
  const { parts } = door
  if (parts.length === 0) return list(door)
  if (parts.length === 2 && parts[1] === 'make') return make(door, parts[0])
  return door.fail(404, noRouteSaid(door.req.method ?? 'GET', `/api/patterns/${parts.join('/')}`, SAYS.seeTheList))
}
