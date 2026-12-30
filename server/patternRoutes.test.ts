import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { OBEYED } from '../src/api/fields'
import { LINE_FULL, LINE_HOLDS, placeInLine } from '../src/api/inTurn'
import type { Place } from '../src/api/inTurn'
import { NONE_MADE } from '../src/api/refusedEnds'
import { takenSaid } from '../src/api/takenId'
import { shapeThemes } from '../src/art/registry'
import { usualAnswers } from '../src/patterns/answers'
import { listed, partsOf } from '../src/patterns/list'
import { PATTERNS } from '../src/patterns/registry'
import { sentBoundsSays, SENT_MOST } from '../src/patterns/sentAnswers'
import type { Made, Pattern, Question } from '../src/patterns/types'
import { madeLines, madeSays, patternLines, refusals } from '../src/patterns/words'
import { startServer } from './app'
import type { RunningServer } from './app'
import { MOST_BODY_BYTES, SAYS } from './patternRoutes'

/**
 * `GET /api/patterns` and `POST /api/patterns/<id>/make`: the patterns as every door lists them, and a factory
 * that runs, made from one and kept as `POST /api/diagrams` keeps a document. The rows read the patterns that
 * ship from the registry and name none.
 */

let root: string
let dir: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pattern-routes-'))
  dir = path.join(root, 'workspace')
  const appDir = path.join(root, 'app')
  await mkdir(dir)
  await mkdir(appDir)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir, port: 0, appDir, watch: false })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

/** An answer of the server: its status, its headers, its bytes as text and what they say as JSON. */
interface Answer {
  status: number
  headers: Headers
  raw: string
  body: any
}

async function answerOf(response: Response): Promise<Answer> {
  const raw = await response.text()
  return { status: response.status, headers: response.headers, raw, body: JSON.parse(raw) }
}

const ask = async (method: string, route: string, text?: string): Promise<Answer> =>
  answerOf(await fetch(running.url + route, { method, ...(text === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: text }) }))

const makeAt = (id: string): string => `/api/patterns/${encodeURIComponent(id)}/make`
/** A making of a pattern with this body, sent as JSON. */
const make = (pattern: Pattern, body?: unknown): Promise<Answer> => ask('POST', makeAt(pattern.id), body === undefined ? undefined : JSON.stringify(body))
/** A making whose body is this text, as a stranger writes one. */
const makeText = (pattern: Pattern, text: string): Promise<Answer> => ask('POST', makeAt(pattern.id), text)

/** One request written by hand: with the headers given, and with a body sent in pieces under no declared length. */
function byHand(method: string, route: string, headers: Record<string, string>, pieces: readonly string[] = []): Promise<{ status: number; body: any }> {
  const { port } = new URL(running.url)
  return new Promise((resolve, reject) => {
    const sent = request({ host: '127.0.0.1', port, method, path: route, headers }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => chunks.push(chunk))
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }))
    })
    sent.on('error', reject)
    for (const piece of pieces) sent.write(piece)
    sent.end()
  })
}

const drawings = async (): Promise<number> => ((await ask('GET', '/api/diagrams')).body.diagrams as unknown[]).length

/** Every file of the workspace with what it holds, so that a file added or changed shows. */
async function filesNow(): Promise<Record<string, string>> {
  const names = (await readdir(dir, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile())
  const held = await Promise.all(names.map(async (entry) => [path.join(entry.parentPath, entry.name), createHash('sha256').update(await readFile(path.join(entry.parentPath, entry.name))).digest('hex')] as const))
  return Object.fromEntries(held)
}

/** Asks, and holds that nothing was made of it: no drawing more, no file added or changed. */
async function refused(asked: () => Promise<Answer>): Promise<Answer> {
  const before = { drawings: await drawings(), files: await filesNow() }
  const answer = await asked()
  expect({ drawings: await drawings(), files: await filesNow() }).toEqual(before)
  return answer
}

/** A refusal of a making as its answer has it: the sentence, and that no diagram was made. */
const noneMade = (sentence: string): string => `${sentence} ${NONE_MADE}`

/** A letter that a terminal or a page obeys, or one that turns the writing: none may stand raw in an answer. The line break that ends an answer is its own. */
const RAW_MARK = new RegExp(`[\\u0000-\\u001f]|${OBEYED.source}`, 'u')
const holdsRawMark = (answer: Answer): boolean => RAW_MARK.test(answer.raw.replace(/\n$/, ''))

const ESCAPE = String.fromCodePoint(0x1b)
const TURNS_WRITING = String.fromCodePoint(0x202e)
const letters = (count: number): string => 'k'.repeat(count)
const said = ({ says, answers, toFix, verdict, standsOn, text }: Record<string, unknown>): Record<string, unknown> => ({ says, answers, toFix, verdict, standsOn, text })
const firstQuestion = (pattern: Pattern): Question => pattern.questions[0]

const EACH_PATTERN = PATTERNS.map((pattern) => [pattern.id, pattern] as const)

describe('GET /api/patterns', () => {
  it('answers the rows that every door lists, and makes nothing', async () => {
    const answer = await refused(() => ask('GET', '/api/patterns'))
    expect(answer.status).toBe(200)
    expect(answer.body.rows).toEqual(JSON.parse(JSON.stringify(listed())))
  })

  it('says every pattern in lines, and ends with the route that makes one', async () => {
    const lines = ((await ask('GET', '/api/patterns')).body.text as string).split('\n')
    for (const pattern of PATTERNS) expect(lines).toEqual(expect.arrayContaining(patternLines(pattern, partsOf(pattern))))
    expect(lines.at(-1)).toBe(SAYS.closing)
    expect(SAYS.closing).toContain('POST /api/patterns/<id>/make')
  })

  it.each(['POST', 'PUT', 'DELETE'])('answers %s with 405 and what it takes', async (method) => {
    const answer = await refused(() => ask(method, '/api/patterns', '{}'))
    expect([answer.status, answer.headers.get('allow')]).toEqual([405, 'GET'])
  })
})

describe.each(EACH_PATTERN)('POST /api/patterns/%s/make', (_id, pattern) => {
  it.each([
    ['no body', undefined],
    ['an empty object', {}],
  ])('with %s makes the pattern with its usual answers under its own name, and keeps it', async (_what, body) => {
    const before = await drawings()
    const answer = await make(pattern, body)
    expect(answer.status).toBe(201)
    expect(await drawings()).toBe(before + 1)
    expect(answer.headers.get('location')).toBe(`/api/diagrams/${answer.body.id}`)
    expect(answer.headers.get('etag')).toBe('"1"')
    expect(answer.body).toMatchObject({ name: pattern.name, revision: 1, answers: usualAnswers(pattern), says: madeSays(pattern, usualAnswers(pattern)) })
    expect(answer.body.toFix).toBeInstanceOf(Array)
    expect([typeof answer.body.verdict, typeof answer.body.standsOn]).toEqual(['string', 'string'])
    expect(answer.body.text).toBe(madeLines(answer.body as Made).join('\n'))
  })

  it('answers every key that POST /api/diagrams answers for the kept drawing, and six of its own', async () => {
    const made = (await make(pattern)).body
    const { document } = (await ask('GET', `/api/diagrams/${made.id}`)).body
    const kept = (await ask('POST', '/api/diagrams', JSON.stringify({ document }))).body
    expect(Object.keys(made).sort()).toEqual([...Object.keys(kept), 'says', 'answers', 'toFix', 'verdict', 'standsOn', 'text'].sort())
    expect(made.summary).toEqual(kept.summary)
    expect(made.url).toBe(`${running.url}/?doc=${made.id}`)
  })

  it('keeps a drawing that holds the shapes and the connectors that the answer counts', async () => {
    const made = (await make(pattern)).body
    const { document } = (await ask('GET', `/api/diagrams/${made.id}`)).body
    expect({ shapes: Object.keys(document.nodes).length, connectors: Object.keys(document.edges).length }).toEqual({ shapes: made.summary.shapes, connectors: made.summary.connectors })
    expect(made.summary.shapes).toBeGreaterThan(0)
  })

  it('says back the answers as used: a number, a number as its digits and one choice, the usual ones filled in', async () => {
    const numbers = pattern.questions.filter((question) => question.kind === 'number')
    const one = pattern.questions.find((question) => question.kind === 'one')
    const sent: Record<string, unknown> = {}
    const used: Record<string, unknown> = { ...usualAnswers(pattern) }
    if (numbers[0]) used[numbers[0].id] = sent[numbers[0].id] = numbers[0].least
    if (numbers[1]) {
      sent[numbers[1].id] = String(numbers[1].most)
      used[numbers[1].id] = numbers[1].most
    }
    if (one) used[one.id] = sent[one.id] = one.choices.at(-1)!.id
    const answer = await make(pattern, { answers: sent })
    expect([answer.status, answer.body.answers]).toEqual([201, used])
  })

  it('lays the drawing in a shape theme of the list', async () => {
    const theme = shapeThemes().at(-1)!.id
    const made = await make(pattern, { theme })
    const { document } = (await ask('GET', `/api/diagrams/${made.body.id}`)).body
    expect([made.status, document.settings.shapeTheme]).toEqual([201, theme])
  })

  it('makes the drawing under the name and the id that were sent', async () => {
    const id = `named-${pattern.id}`.slice(0, 60)
    const answer = await make(pattern, { name: 'Our line of tickets', id })
    expect([answer.status, answer.body.id, answer.body.name]).toEqual([201, id, 'Our line of tickets'])
    expect(answer.body.says).toBe(madeSays(pattern, usualAnswers(pattern), 'Our line of tickets'))
  })

  describe('says one name, the one that the drawing is kept under', () => {
    it.each([
      ['three blanks', '   '],
      ['a name with an escape mark', `red${ESCAPE}[31m line`],
    ])('for %s', async (_what, name) => {
      const answer = await make(pattern, { name })
      const kept = (await ask('GET', `/api/diagrams/${answer.body.id}`)).body.name as string
      expect(answer.status).toBe(201)
      expect(kept).not.toBe(name)
      expect(answer.body.name).toBe(kept)
      expect(answer.body.says).toBe(madeSays(pattern, usualAnswers(pattern), kept))
      expect((answer.body.text as string).split('\n')[0]).toBe(answer.body.says)
      expect(holdsRawMark(answer)).toBe(false)
    })
  })

  describe('refuses in one sentence and makes nothing', () => {
    const notOffered = firstQuestion(pattern)

    it('a question that the pattern does not ask', async () => {
      const answer = await refused(() => make(pattern, { answers: { 'no-such-question': 1 } }))
      expect([answer.status, answer.body.error]).toEqual([400, noneMade(refusals.notAQuestion(pattern, 'no-such-question'))])
    })

    it('an answer that is not offered', async () => {
      const answer = await refused(() => make(pattern, { answers: { [notOffered.id]: 'no-such-answer' } }))
      expect([answer.status, answer.body.error]).toEqual([400, noneMade(refusals.notOffered(notOffered))])
    })

    it('a shape theme that is none', async () => {
      const answer = await refused(() => make(pattern, { theme: 'no-such-theme' }))
      expect([answer.status, answer.body.error]).toEqual([400, noneMade(refusals.noTheme('no-such-theme', shapeThemes().map((theme) => theme.id)))])
    })

    it.each([
      ['a list', '[]'],
      ['a text', '"make it"'],
      ['a number', '7'],
      ['null', 'null'],
      ['true', 'true'],
    ])('a body that is %s', async (_what, text) => {
      const answer = await refused(() => makeText(pattern, text))
      expect([answer.status, answer.body.error]).toEqual([400, noneMade(SAYS.notObject)])
    })

    it.each([
      ['name', 7, '7'],
      ['theme', ['classic'], 'a list'],
      ['name', null, 'null'],
      ['theme', { id: 'classic' }, 'an object'],
    ])('"%s" that is no text', async (key, value, shown) => {
      const answer = await refused(() => make(pattern, { [key]: value }))
      expect([answer.status, answer.body.error]).toEqual([400, noneMade(`"${key}" must be a text; got ${shown}.`)])
    })

    it.each(['document', 'ops', 'pattern', 'reference', 'dryRun', 'answer'])('the key "%s", which a making does not take', async (key) => {
      const answer = await refused(() => make(pattern, { [key]: true }))
      expect([answer.status, answer.body.error]).toEqual([400, noneMade(SAYS.notTaken(key))])
      expect(answer.body.error).toContain(`"${key}"`)
    })

    it('a dry run asked in the address', async () => {
      const answer = await refused(() => ask('POST', `${makeAt(pattern.id)}?dryRun=1`, '{}'))
      expect([answer.status, answer.body.error]).toEqual([400, noneMade(SAYS.inAddress('dryRun'))])
    })

    it.each([
      ['a text that is no id', 'No Good'],
      ['a number', 7],
      ['a path', '../up'],
    ])('an id of the drawing that is %s, as POST /api/diagrams refuses it', async (_what, id) => {
      const answer = await refused(() => make(pattern, { id }))
      const there = await refused(() => ask('POST', '/api/diagrams', JSON.stringify({ id })))
      expect([answer.status, answer.body.error]).toEqual([400, there.body.error])
    })

    it('an id of the drawing that is taken, in the first sentence of POST /api/diagrams and with the one way on that this route has', async () => {
      const taken = (await make(pattern)).body.id as string
      const answer = await refused(() => make(pattern, { id: taken }))
      const there = await refused(() => ask('POST', '/api/diagrams', JSON.stringify({ id: taken })))
      expect([answer.status, answer.body.error]).toEqual([409, takenSaid(taken)])
      expect(there.body.error).toContain(takenSaid(taken, '').split(' already.')[0])
    })

    it.each(['GET', 'PUT', 'DELETE'])('the method %s, with what the route takes', async (method) => {
      const answer = await refused(() => ask(method, makeAt(pattern.id)))
      expect([answer.status, answer.headers.get('allow')]).toEqual([405, 'POST'])
    })

    it('a body that is no JSON, in the sentence that POST /api/diagrams says for the same bytes', async () => {
      const answer = await refused(() => makeText(pattern, '{"answers":'))
      const there = await refused(() => ask('POST', '/api/diagrams', '{"answers":'))
      expect([answer.status, answer.body.error]).toEqual([400, there.body.error])
    })

    it('a body past the bound, by the length that it declares', async () => {
      const answer = await refused(() => makeText(pattern, JSON.stringify({ name: letters(MOST_BODY_BYTES) })))
      expect([answer.status, answer.body.error]).toEqual([413, noneMade(SAYS.tooLarge)])
    })

    it('a body past the bound that declares no length, by its bytes', async () => {
      const before = await drawings()
      const answer = await byHand('POST', makeAt(pattern.id), { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' }, ['{"name":"', letters(MOST_BODY_BYTES / 2), letters(MOST_BODY_BYTES / 2), '"}'])
      expect([answer.status, answer.body.error, await drawings()]).toEqual([413, noneMade(SAYS.tooLarge), before])
    })

    it('says the bound of a body in the unit that it has', () => {
      expect(MOST_BODY_BYTES).toBe(64 * 1024)
      expect(SAYS.tooLarge).toContain('64 KB')
    })
  })

  describe('reads the words of a stranger as answers and keys, by what was sent alone', () => {
    const question = firstQuestion(pattern)
    const deep = MOST_BODY_BYTES / 2 - 64
    const nested = (open: string, close: string): string => open.repeat(deep) + close.repeat(deep)

    it.each([
      ['a key of every object as a key of the body', '{"__proto__":{"name":"x"}}', 400, SAYS.notTaken('__proto__')],
      ['constructor as a key of the body', '{"constructor":{"prototype":{}}}', 400, SAYS.notTaken('constructor')],
      ['toString as a key of the body', '{"toString":"x"}', 400, SAYS.notTaken('toString')],
      ['a key of every object as an answer that is an object', '{"answers":{"__proto__":{"x":1}}}', 400, sentBoundsSays],
      ['a key of every object as the id of a question', '{"answers":{"__proto__":5}}', 400, refusals.notAQuestion(pattern, '__proto__')],
      ['constructor as the id of a question', '{"answers":{"constructor":"x"}}', 400, refusals.notAQuestion(pattern, 'constructor')],
      ['toString as the id of a question', '{"answers":{"toString":["x"]}}', 400, refusals.notAQuestion(pattern, 'toString')],
      ['an id of a question with a line break', JSON.stringify({ answers: { 'a\nb': 1 } }), 400, refusals.notAQuestion(pattern, 'a\nb')],
      ['an id of a question that turns the writing', JSON.stringify({ answers: { [`a${TURNS_WRITING}b${ESCAPE}`]: 1 } }), 400, refusals.notAQuestion(pattern, `a${TURNS_WRITING}b${ESCAPE}`)],
      ['an id of a question past its letters', JSON.stringify({ answers: { [letters(SENT_MOST.letters + 1)]: 1 } }), 400, sentBoundsSays],
      ['one answer more than the most', JSON.stringify({ answers: Object.fromEntries(Array.from({ length: SENT_MOST.answers + 1 }, (_, at) => [`q${at}`, 1])) }), 400, sentBoundsSays],
      ['a list of one text more than the most', JSON.stringify({ answers: { [question.id]: Array.from({ length: SENT_MOST.chosen + 1 }, () => 'x') } }), 400, sentBoundsSays],
      ['an answer that is an object', JSON.stringify({ answers: { [question.id]: { most: 1 } } }), 400, sentBoundsSays],
      ['an answer that is null', JSON.stringify({ answers: { [question.id]: null } }), 400, sentBoundsSays],
      ['an answer that is true', JSON.stringify({ answers: { [question.id]: true } }), 400, sentBoundsSays],
      ['answers that are a list', '{"answers":[]}', 400, sentBoundsSays],
      ['a number past every number', `{"answers":{${JSON.stringify(question.id)}:1e308}}`, 400, refusals.notOffered(question)],
      ['a number that no number holds', `{"answers":{${JSON.stringify(question.id)}:1e999}}`, 400, refusals.notOffered(question)],
      ['lists nested as deep as the bound lets through, as answers', `{"answers":${nested('[', ']')}}`, 400, sentBoundsSays],
      ['lists nested as deep as the bound lets through, as one answer', `{"answers":{${JSON.stringify(question.id)}:${nested('[', ']')}}}`, 400, sentBoundsSays],
    ])('%s', async (_what, text, status, sentence) => {
      const answer = await refused(() => makeText(pattern, text))
      expect([answer.status, answer.body.error]).toEqual([status, noneMade(sentence)])
      expect(holdsRawMark(answer)).toBe(false)
    })

    it('objects nested as deep as the bound lets through, by the key that they begin with', async () => {
      const levels = Math.floor(MOST_BODY_BYTES / 8)
      const answer = await refused(() => makeText(pattern, `${'{"a":'.repeat(levels)}1${'}'.repeat(levels)}`))
      expect([answer.status, answer.body.error]).toEqual([400, noneMade(SAYS.notTaken('a'))])
    })

    it('answers the usual making after them as before them: nothing of an object is changed', async () => {
      const before = (await make(pattern)).body
      await makeText(pattern, '{"__proto__":{"name":"x"},"answers":{"__proto__":{"x":1}}}')
      await makeText(pattern, '{"answers":{"__proto__":5,"constructor":"x","toString":["x"]}}')
      const after = (await make(pattern)).body
      expect(said(after)).toEqual(said(before))
      expect(after.summary).toEqual(before.summary)
      expect(after.id).not.toBe(before.id)
      expect(({} as Record<string, unknown>).x).toBeUndefined()
    })
  })

  describe('stands behind the guards of POST /api/diagrams', () => {
    it('refuses a Host that is not this computer', async () => {
      const before = await drawings()
      const here = await byHand('POST', '/api/diagrams', { Host: 'elsewhere.example' })
      const answer = await byHand('POST', makeAt(pattern.id), { Host: 'elsewhere.example' })
      expect([answer.status, answer.body.error, await drawings()]).toEqual([403, here.body.error, before])
    })

    it('refuses the Origin of another site', async () => {
      const before = await drawings()
      const here = await byHand('POST', '/api/diagrams', { Origin: 'https://elsewhere.example' })
      const answer = await byHand('POST', makeAt(pattern.id), { Origin: 'https://elsewhere.example' })
      expect([answer.status, answer.body.error, await drawings()]).toEqual([403, here.body.error, before])
    })
  })
})

describe('an id in the address that no pattern has', () => {
  it.each([
    ['a plain one', 'no-such-pattern'],
    ['a key of every object', '__proto__'],
    ['constructor', 'constructor'],
    ['toString', 'toString'],
    ['a text with a line break', 'a\nb'],
    ['a text that turns the writing', `a${TURNS_WRITING}b${ESCAPE}[2J`],
    ['one letter more than an id has', letters(SENT_MOST.letters + 1)],
    ['a kilobyte of letters', letters(1024)],
  ])('is answered 404 with the patterns that there are, and nothing is made: %s', async (_what, id) => {
    const answer = await refused(() => ask('POST', makeAt(id), '{}'))
    expect([answer.status, answer.body.error]).toEqual([404, noneMade(refusals.noPattern(id, PATTERNS))])
    expect(holdsRawMark(answer)).toBe(false)
  })

  it.each([
    ['GET', '/api/patterns/some-pattern'],
    ['POST', '/api/patterns/some-pattern'],
    ['GET', '/api/patterns/some-pattern/show'],
    ['POST', '/api/patterns/some-pattern/make/again'],
  ])('answers 404 with where the patterns are listed: %s %s', async (method, route) => {
    const answer = await refused(() => ask(method, route, method === 'POST' ? '{}' : undefined))
    expect([answer.status, answer.body.error]).toEqual([404, `There is no ${method} ${route}. ${SAYS.seeTheList}`])
  })
})

describe('a making takes a place in the line of runs', () => {
  const pattern = PATTERNS[0]
  const takeEvery = (): Place[] => Array.from({ length: LINE_HOLDS }, () => placeInLine())
  const giveBack = (places: readonly Place[]): void => places.forEach((place) => place.leave())
  /** Whether the line is empty: every place of it can be taken, and is given back. */
  const lineIsEmpty = (): boolean => {
    const places: Place[] = []
    try {
      places.push(...takeEvery())
      return true
    } catch {
      return false
    } finally {
      giveBack(places)
    }
  }

  it('is answered 503 with when to ask again while every place is held, and is made once one is given back', async () => {
    const held = takeEvery()
    try {
      const full = await refused(() => make(pattern))
      expect([full.status, full.headers.get('retry-after'), full.body.error]).toEqual([503, '5', LINE_FULL])
      const notTaken = await refused(() => make(pattern, { dryRun: true }))
      expect([notTaken.status, notTaken.body.error]).toEqual([400, noneMade(SAYS.notTaken('dryRun'))])
      held.pop()!.leave()
      expect((await make(pattern)).status).toBe(201)
    } finally {
      giveBack(held)
    }
    expect(lineIsEmpty()).toBe(true)
  })

  it.each([
    ['made', () => make(pattern), 201],
    ['refused by the maker', () => make(pattern, { answers: { 'no-such-question': 1 } }), 400],
    ['refused for a taken id', async () => make(pattern, { id: (await make(pattern)).body.id }), 409],
  ])('gives its place back however it ends: %s', async (_what, asked, status) => {
    expect((await asked()).status).toBe(status)
    expect(lineIsEmpty()).toBe(true)
  })

  it('makes one drawing of twenty makings sent at once under one id, and answers a small request beside them', async () => {
    const before = await drawings()
    const makings = Array.from({ length: 20 }, () => make(pattern, { id: 'twenty-at-once' }))
    const health = ask('GET', '/api/health')
    const statuses = (await Promise.all(makings)).map((answer) => answer.status)
    expect((await health).status).toBe(200)
    expect(statuses.filter((status) => status === 201)).toHaveLength(1)
    expect(statuses.filter((status) => status !== 201 && status !== 409 && status !== 503)).toEqual([])
    expect(await drawings()).toBe(before + 1)
    expect(lineIsEmpty()).toBe(true)
  })
})

describe('docs/api.md', () => {
  const HEADING = '### GET /api/patterns, POST /api/patterns/:id/make'
  const page = (): Promise<string> => readFile(new URL('../docs/api.md', import.meta.url), 'utf8')
  /** The part of the page from a heading to the next heading of its kind or of a higher one. */
  const partFrom = (text: string, heading: string): string => text.slice(text.indexOf(heading) + heading.length).split(/^#{2,3} /m)[0]

  it('has both routes in the table of endpoints', async () => {
    const table = partFrom(await page(), '## Endpoints')
    expect(table).toContain('| `GET` | `/api/patterns` |')
    expect(table).toContain('| `POST` | `/api/patterns/:id/make` |')
  })

  it('shows an answer of a making with the keys that a making answers', async () => {
    const part = partFrom(await page(), HEADING)
    const shown = JSON.parse(/```json\n([\s\S]*?)```/.exec(part)?.[1] ?? 'null') as Record<string, unknown>
    const made = (await make(PATTERNS[0], { name: 'Shown on the page' })).body
    expect(Object.keys(shown).sort()).toEqual(Object.keys(made).sort())
    expect(Object.keys(shown.summary as object).sort()).toEqual(Object.keys(made.summary).sort())
  })

  it('names no key that an answer or the body of a making does not have', async () => {
    const named = [...partFrom(await page(), HEADING).matchAll(/`([A-Za-z]+)`/g)].map((match) => match[1])
    const list = (await ask('GET', '/api/patterns')).body
    const made = (await make(PATTERNS[0])).body
    const keys = new Set([...Object.keys(list), ...Object.keys(list.rows[0]), ...Object.keys(list.rows[0].questions[0]), ...Object.keys(made), 'answers', 'name', 'id', 'theme'])
    expect(named.length).toBeGreaterThan(10)
    expect(named.filter((key) => !keys.has(key))).toEqual([])
  })
})
