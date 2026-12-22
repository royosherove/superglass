import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OpError } from './fields'
import { applyOps, MAX_ANSWERS } from './ops'
import type { OpResult } from './ops'
import { coloursOfEveryConnector, longId, longIdConnectors } from './testing/longAnswers'

/*
 * The answers of one batch, as JSON with the warnings, are held under a bound: the batch is refused at the
 * operation whose answer passes it, and nothing of the batch is applied. Under the bound a batch is answered whole.
 * The work of each row is one batch of about 600 rules over 2,000 connectors, and is held by counting.
 */

const CONNECTORS = 2_000
const drawing = longIdConnectors(CONNECTORS)
const everyId = Array.from({ length: CONNECTORS }, (_, at) => longId(at))
/** How long the answer of one colouring of every connector is as JSON, how many of them one batch answers, and what they leave of the bound. */
const each = JSON.stringify(applyOps(drawing, coloursOfEveryConnector(1)).results[0]).length
const fit = Math.floor(MAX_ANSWERS / each)
const room = MAX_ANSWERS - fit * each

const SENTENCE = 'the answers of this batch would be longer than one batch may answer (100,000,000 characters). Send the operations before this one as one batch, and the rest after it.'

/** A shape added beside the two: each is answered in as many characters as the first (an id of five and a place of six figures), and warns of nothing. */
const quiet = (at: number): Record<string, unknown> => ({ op: 'addShape', id: `q${1000 + at}`, label: `Quiet ${1000 + at}`, position: { x: -4_000, z: 100_000 + at * 400 } })
/** The same shape under a label that the drawing has: answered alike, with a warning. */
const twin = (at: number): Record<string, unknown> => ({ ...quiet(at), label: 'Sender' })
/** How many such shapes the answers of a batch have room for after the colourings that fit. */
const shapes = Math.floor(room / JSON.stringify(applyOps(drawing, [quiet(0)]).results[0]).length)
const added = (shape: (at: number) => Record<string, unknown>): Array<Record<string, unknown>> => Array.from({ length: shapes }, (_, at) => shape(at))

/** What a batch is refused with. */
function refusal(batch: readonly unknown[]): OpError | undefined {
  try {
    applyOps(drawing, batch)
  } catch (error) {
    if (error instanceof OpError) return error
    throw error
  }
  return undefined
}

/** How often the answer of a colouring of every connector was made into JSON while the batch ran. */
function answersCounted(run: () => void): number {
  const made = vi.spyOn(JSON, 'stringify')
  run()
  return made.mock.calls.filter(([value]) => (value as OpResult | undefined)?.op === 'updateWhere').length
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('a batch whose answers together would be longer than one batch may answer', () => {
  it('holds 100 million characters of answers: 602 colourings of 2,000 connectors with the longest ids, and 42,114 characters more', () => {
    expect(MAX_ANSWERS).toBe(100_000_000)
    expect([each, fit, room]).toEqual([166_043, 602, 42_114])
    expect(shapes).toBeGreaterThan(100)
  })

  it('is refused at the operation that passes the bound, in one sentence: no operation after it is worked out, each answer is counted once, and the drawing handed in is as it was', () => {
    const before = structuredClone(drawing)
    let error: OpError | undefined
    const counted = answersCounted(() => {
      error = refusal([...coloursOfEveryConnector(fit + 1), { op: 'noSuchOperation' }, ...coloursOfEveryConnector(300)])
    })
    expect(error?.index).toBe(fit)
    expect(error?.message).toBe(`ops[602] (updateWhere): ${SENTENCE}`)
    expect(counted).toBe(fit + 1)
    expect(drawing).toEqual(before)
  })

  it('is applied and answered whole where the answers end under the bound: the colourings that fit, then the shapes that the room is for', () => {
    let applied: ReturnType<typeof applyOps> | undefined
    const counted = answersCounted(() => {
      applied = applyOps(drawing, [...coloursOfEveryConnector(fit), ...added(quiet)])
    })
    expect(counted).toBe(fit)
    expect(applied?.results).toHaveLength(fit + shapes)
    for (const result of applied?.results.slice(0, fit) ?? []) expect(result).toEqual({ op: 'updateWhere', ids: everyId, matched: CONNECTORS })
    expect(applied?.warnings).toEqual([])
    const colour = applied?.doc.edges[longId(0)].style.color
    expect(colour).not.toBe(drawing.edges[longId(0)].style.color)
    expect(Object.values(applied?.doc.edges ?? {}).every((edge) => edge.style.color === colour)).toBe(true)
    expect(Object.keys(applied?.doc.nodes ?? {})).toHaveLength(2 + shapes)
  })

  it('counts the warnings with the answers: the same batch is refused where each of its shapes warns', () => {
    const error = refusal([...coloursOfEveryConnector(fit), ...added(twin)])
    expect(error?.op).toBe('addShape')
    expect(error?.index).toBeGreaterThan(fit)
    expect(error?.index).toBeLessThan(fit + shapes)
    expect(error?.message).toBe(`ops[${error?.index}] (addShape): ${SENTENCE}`)
  })

  it('is said in docs/api.md with the number of the bound and what the refusal says to send', () => {
    const page = readFileSync(new URL('../../docs/api.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
    expect(page).toContain(`would be longer than ${MAX_ANSWERS.toLocaleString('en-US')} characters is refused whole`)
    expect(page).toContain('says to send the operations before it as one batch, and the rest after it')
  })
})
