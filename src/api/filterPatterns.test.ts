import { describe, expect, it, vi } from 'vitest'
import { LABEL_PATTERN_LIMITS, LabelPattern, PatternWork } from '../model/labelPattern'
import { OpError } from './fields'
import { applyOps, createFromOps } from './ops'
import type { ArchDocument } from '../model/types'

/**
 * What a filter's patterns cost through the operations: a caller's `labelMatches` and `label` are matched by
 * counted work, and one `updateWhere` has one budget whatever it asks.
 */

/** The steps of every walk of a label that `run` makes. */
function stepsOf(run: () => void): number {
  const walk = LabelPattern.prototype.foundIn
  let steps = 0
  const counted = vi.spyOn(LabelPattern.prototype, 'foundIn').mockImplementation(function (this: LabelPattern, text, allowed) {
    const found = walk.call(this, text, allowed)
    steps += this.took
    return found
  })
  try {
    run()
  } finally {
    counted.mockRestore()
  }
  return steps
}

/** How many patterns `run` makes states for: each pattern that a test of its askings is made of, once. */
function makingsOf(run: () => void): number {
  const tests = vi.spyOn(PatternWork.prototype, 'test')
  try {
    run()
    return new Set(tests.mock.calls.map(([pattern]) => pattern)).size
  } finally {
    tests.mockRestore()
  }
}

/** A pattern of many states, and a label that keeps most of them in hand: one walk takes most of an asking's budget. */
const COSTLY = '(a|b|c|d|e|f|g|h){1,60}$'
const LONG = `${'abcdefgh'.repeat(1_249)}!`
const TOO_COSTLY = `${JSON.stringify(COSTLY)} is too costly for this drawing: write a simpler one.`

function refusal(doc: ArchDocument, ops: unknown[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  throw new Error('the operations were applied, but should have been refused')
}

/** A drawing with one costly label in its main diagram and one in the diagram inside "Inner". */
function twoDiagrams(): ArchDocument {
  const made = createFromOps('Two diagrams', [
    { op: 'addShape', id: 'outer', label: LONG },
    { op: 'addShape', id: 'inner', label: 'Inner' },
    { op: 'createSubDiagram', shape: 'inner', name: 'Inside' },
  ])
  return applyOps(made.doc, [{ op: 'addShape', id: 'deep', label: LONG, diagram: made.results[2].id }]).doc
}

describe('the patterns of a filter, through the operations', () => {
  const locked = (letters: number, shapes: object) => (): void => {
    const { results } = createFromOps('One label', [
      { op: 'addShape', label: `${'a'.repeat(letters)}!` },
      { op: 'updateWhere', shapes, set: { locked: true } },
    ])
    expect(results[1].matched).toBe(0)
  }

  it.each<[string, object, number]>([
    ['a repeat inside a repeat in "labelMatches"', { labelMatches: '(a+)+$' }, 5],
    ['two ways to take one letter', { labelMatches: '(a|aa)+$' }, 8],
    ['six wildcards in "label"', { label: `${'*a'.repeat(6)}*b` }, 3 * 14],
    ['two hundred wildcards in "label"', { label: `${'*a'.repeat(199)}*b` }, 3 * 400],
  ])('answer by steps that grow with the label and never double with a letter: %s', (_what, shapes, states) => {
    const aLetter = 4 * states + 1
    const short = stepsOf(locked(28, shapes))
    expect(short).toBeGreaterThan(0)
    expect(stepsOf(locked(29, shapes)) - short).toBeLessThanOrEqual(aLetter)
    expect(stepsOf(locked(9_999, shapes))).toBeLessThanOrEqual(10_001 * aLetter)
  })

  it('refuse an operation whole where its patterns pass the budget, and leave the drawing as it was', () => {
    const doc = createFromOps('Costly', [
      { op: 'addShape', label: LONG },
      { op: 'addShape', label: `${LONG}!` },
    ]).doc
    const before = structuredClone(doc)
    const said = refusal(doc, [
      { op: 'updateWhere', shapes: {}, set: { locked: true } },
      { op: 'updateWhere', shapes: { labelMatches: COSTLY }, set: { style: { fill: 'teal' } } },
    ])
    expect(said).toBe(`ops[1] (updateWhere): "shapes.labelMatches" ${TOO_COSTLY}`)
    expect(doc).toEqual(before)
  })

  it('make the states of a pattern once an operation, however many diagrams and levels of the rule ask it', () => {
    const inner = 300
    const { doc } = createFromOps(
      'Many diagrams',
      Array.from({ length: inner }, (_, n) => [
        { op: 'addShape', id: `s${n}`, label: `Service ${n}` },
        { op: 'createSubDiagram', shape: `s${n}`, name: `Inside ${n}` },
      ]).flat(),
    )
    // Three patterns are written: "\d$" stands at two levels of the rule and is one.
    const shapes = { label: 'service*', labelMatches: '\\d$', not: { label: '*queue', labelMatches: '\\d$' } }
    let matched: number | undefined
    const makings = makingsOf(() => {
      matched = applyOps(doc, [{ op: 'updateWhere', everywhere: true, shapes, set: { locked: true } }]).results[0].matched
    })
    expect(matched).toBe(inner)
    expect(makings).toBe(3)
  })

  it('have one budget for every diagram that one operation asks', () => {
    const doc = twoDiagrams()
    const rule = { op: 'updateWhere', shapes: { labelMatches: COSTLY }, set: { locked: true } }
    expect(stepsOf(() => applyOps(doc, [rule]))).toBeLessThan(LABEL_PATTERN_LIMITS.steps)
    expect(refusal(doc, [{ ...rule, everywhere: true }])).toBe(`ops[0] (updateWhere): "shapes.labelMatches" ${TOO_COSTLY}`)
  })

  it('count the filter inside "not" and the filters of a connector\'s ends with the rest', () => {
    const doc = applyOps(twoDiagrams(), [
      { op: 'addShape', id: 'second', label: `${LONG}!` },
      { op: 'connect', from: 'outer', to: 'second' },
      { op: 'connect', from: 'second', to: 'outer' },
    ]).doc
    expect(refusal(doc, [{ op: 'updateWhere', shapes: { not: { labelMatches: COSTLY } }, set: { locked: true } }])).toBe(`ops[0] (updateWhere): "shapes.not.labelMatches" ${TOO_COSTLY}`)
    expect(refusal(doc, [{ op: 'updateWhere', connectors: { from: { labelMatches: COSTLY } }, set: { style: { dash: 'dashed' } } }])).toBe(
      `ops[0] (updateWhere): "connectors.from.labelMatches" ${TOO_COSTLY}`,
    )
  })
})
