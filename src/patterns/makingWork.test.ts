import { describe, expect, it } from 'vitest'
import { readFactory, simulate } from '../factory/engine'
import { hasLoad, scenariosOf } from '../model/factory'
import type { Scenario } from '../model/types'
import { PATTERNS } from './registry'
import { made } from './testing'
import type { Answer, Answers, Pattern, Question } from './types'

/**
 * A making works the load of the made factory out once, in one piece. How much that is depends on the answers
 * alone, so it is held here at the answers that ask the most and the least of every pattern.
 */

/**
 * The most pieces of work that the load of a made factory may hold. A making is answered while its caller
 * waits and nothing else is worked out meanwhile: 2,500 pieces are worked out in well under a second. The
 * largest today is a working week of 400 tickets a day behind the one that leads: 2,001.
 */
const MOST_PIECES = 2_500

/** The most spans of work that the same load may hold: every piece visits each shape of the line a few times. The largest today: 43,869. */
const MOST_SPANS = 60_000

/** The answers at the edges of what a question offers: the least and the most of a number, each choice of one, none and all of several. */
function edgesOf(question: Question): Answer[] {
  if (question.kind === 'number') return [question.least, question.most]
  const ids = question.choices.map((choice) => choice.id)
  return question.kind === 'one' ? ids : [[], ids]
}

/** Every corner of a pattern: one answer of the edges for each of its questions. */
function cornersOf(pattern: Pattern): Answers[] {
  return pattern.questions.reduce<Answers[]>((corners, question) => corners.flatMap((corner) => edgesOf(question).map((answer) => ({ ...corner, [question.id]: answer }))), [{}])
}

/** The load of a made drawing as the maker works it out for its verdict. */
function loadOf(pattern: Pattern, answers: Answers): { pieces: number; spans: number; stopped: string } {
  const { doc } = made({ pattern: pattern.id, answers })
  const run = simulate(readFactory(doc), scenariosOf(doc).find(hasLoad) as Scenario, { part: 'load' })
  return { pieces: run.items.length, spans: run.spans.length, stopped: run.stopped }
}

describe.each(PATTERNS.map((pattern) => [pattern.id, pattern] as const))('the work of a making of %s', (_id, pattern) => {
  const loads = cornersOf(pattern).map((answers) => ({ answers, ...loadOf(pattern, answers) }))

  it('is worked out to its end at every corner of the answers', () => {
    expect(loads.length).toBeGreaterThan(0)
    expect(loads.filter((load) => load.stopped === 'tooBig')).toEqual([])
  })

  it(`holds ${MOST_PIECES} pieces of work and ${MOST_SPANS} spans at the most at every corner`, () => {
    expect(loads.filter((load) => load.pieces > MOST_PIECES || load.spans > MOST_SPANS)).toEqual([])
  })
})

describe('the corners of the patterns that ship', () => {
  it('are as many as the edges of their questions multiply to', () => {
    for (const pattern of PATTERNS) expect(cornersOf(pattern)).toHaveLength(pattern.questions.reduce((count, question) => count * edgesOf(question).length, 1))
  })
})
