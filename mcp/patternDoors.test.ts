import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { NONE_MADE } from '../src/api/refusedEnds'
import { PATTERNS } from '../src/patterns/registry'
import { sentBoundsSays, SENT_MOST } from '../src/patterns/sentAnswers'
import type { Answer, Made, Pattern, Question } from '../src/patterns/types'
import { answerText, madeLines, refusals } from '../src/patterns/words'
import { PATTERN } from './server'
import { byApiAt, byCli, byMcp, DIAGRAM, documentIn } from './threeDoors'

/**
 * A pattern through the three doors: the route `POST /api/patterns/<id>/make`, the tool `create_diagram` with
 * "pattern" and the command `pattern make` make the same factory of the same answers and say the same of it,
 * and the route and the tool hold "answers" to the same bounds. The rows read the patterns from the registry
 * and name none.
 */

let root: string
let folders = 0

/** A workspace folder that holds nothing yet. */
async function emptyWorkspace(): Promise<string> {
  const dir = path.join(root, `door-${++folders}`, 'ws')
  await mkdir(dir, { recursive: true })
  return dir
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pattern-doors-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

const NAME = 'Brick works to the shelf'

/** An answer at the far edge of what a question offers: the most of a number, the last choice of one, every choice of several. */
function farAnswer(question: Question): Answer {
  if (question.kind === 'number') return question.most
  const ids = question.choices.map((choice) => choice.id)
  return question.kind === 'one' ? ids.at(-1)! : ids
}

/** Three answers of a pattern, or as many as it asks questions. */
const threeAnswers = (pattern: Pattern): Record<string, Answer> => Object.fromEntries(pattern.questions.slice(0, 3).map((question) => [question.id, farAnswer(question)]))

const makeAt = (pattern: Pattern): string => `/api/patterns/${pattern.id}/make`
const counted = async (dir: string): Promise<{ shapes: number; connectors: number }> => {
  const document = await documentIn(dir)
  return { shapes: Object.keys(document.nodes).length, connectors: Object.keys(document.edges).length }
}

describe.each(PATTERNS.map((pattern) => [pattern.id, pattern] as const))('%s by the route, by the tool and by the command', (_id, pattern) => {
  it('is the same factory of the same three answers, and the same five things are said of it', async () => {
    const answers = threeAnswers(pattern)
    const [apiDir, mcpDir, cliDir] = [await emptyWorkspace(), await emptyWorkspace(), await emptyWorkspace()]
    const api = await byApiAt(apiDir, { method: 'POST', address: makeAt(pattern), body: { name: NAME, id: DIAGRAM, answers } })
    const mcp = await byMcp(mcpDir, { tool: 'create_diagram', args: { name: NAME, pattern: pattern.id, answers } })
    const cli = await byCli(cliDir, { args: ['pattern', 'make', pattern.id, '--name', NAME, '--id', DIAGRAM, ...Object.entries(answers).flatMap(([id, answer]) => ['--answer', `${id}=${answerText(answer)}`]), '--json'] })
    expect([api.ok, mcp.ok, cli.ok], [api.text, mcp.text, cli.text].join('\n')).toEqual([true, true, true])

    const { says, answers: used, toFix, verdict, standsOn } = JSON.parse(cli.text) as Made
    expect({ says: api.body.says, answers: api.body.answers, toFix: api.body.toFix, verdict: api.body.verdict, standsOn: api.body.standsOn }).toEqual({ says, answers: used, toFix, verdict, standsOn })
    const lines = madeLines({ says, answers: used, toFix, verdict, standsOn } as Made)
    expect(api.text.split('\n')).toEqual(lines)
    expect(mcp.text.split('\n').slice(-lines.length)).toEqual(lines)

    const drawn = await counted(apiDir)
    expect([await counted(mcpDir), await counted(cliDir)]).toEqual([drawn, drawn])
    expect(drawn).toEqual({ shapes: api.body.summary.shapes, connectors: api.body.summary.connectors })
  })
})

describe('the patterns as the route and as the command list them', () => {
  it('are the same rows', async () => {
    const dir = await emptyWorkspace()
    const api = await byApiAt(dir, { method: 'GET', address: '/api/patterns' })
    const cli = await byCli(dir, { args: ['pattern', 'list', '--json'] })
    expect([api.ok, cli.ok]).toEqual([true, true])
    expect(api.body.rows).toEqual(JSON.parse(cli.text).rows)
    expect(api.body.rows.length).toBeGreaterThanOrEqual(PATTERNS.length)
  })
})

describe('"answers" at the route and at the tool', () => {
  const pattern = PATTERNS[0]
  const question = pattern.questions[0]
  const ids = (count: number): Record<string, number> => Object.fromEntries(Array.from({ length: count }, (_, at) => [`made-up-${at}`, 1]))
  const texts = (count: number): string[] => Array.from({ length: count }, (_, at) => `made-up-${at}`)

  it('are held to one sentence of bounds', () => {
    expect(sentBoundsSays).toBe(PATTERN.answersBounds)
  })

  it.each([
    ['the most answers', ids(SENT_MOST.answers), refusals.notAQuestion(pattern, 'made-up-0')],
    ['one answer more', ids(SENT_MOST.answers + 1), sentBoundsSays],
    ['a text of the most letters', { [question.id]: 'x'.repeat(SENT_MOST.letters) }, refusals.notOffered(question)],
    ['a text of one letter more', { [question.id]: 'x'.repeat(SENT_MOST.letters + 1) }, sentBoundsSays],
    ['a list of the most texts', { [question.id]: texts(SENT_MOST.chosen) }, refusals.notOffered(question)],
    ['a list of one text more', { [question.id]: texts(SENT_MOST.chosen + 1) }, sentBoundsSays],
  ])('%s: both answer the same sentence, and nothing is made', async (_what, answers, sentence) => {
    const dir = await emptyWorkspace()
    const api = await byApiAt(dir, { method: 'POST', address: makeAt(pattern), body: { answers } })
    const mcp = await byMcp(dir, { tool: 'create_diagram', args: { name: NAME, pattern: pattern.id, answers } })
    expect([api.ok, api.text]).toEqual([false, `${sentence} ${NONE_MADE}`])
    expect(mcp.ok).toBe(false)
    expect(mcp.text).toContain(sentence)
    expect(await readdir(dir)).toEqual([])
  })
})
