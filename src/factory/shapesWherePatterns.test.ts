import { describe, expect, it } from 'vitest'
import { applyOps, createFromOps } from '../api/ops'
import { LABEL_PATTERN_LIMITS, PatternWork } from '../model/labelPattern'
import type { ArchDocument } from '../model/types'
import { whatItSees } from './advice/described'
import type { DescribedRule } from './advice/described'
import { readFactory } from './engine'
import { shapesWhere } from './shapesWhere'

/*
 * What a filter's patterns cost over a whole document (shapesWhere.ts): one count for every diagram. What a
 * pattern costs over one label is the model's to hold (src/model/labelPattern.test.ts).
 */

/** A pattern of many states and a label that keeps most of them in hand: one walk takes most of an asking's budget. */
const COSTLY = '(a|b|c|d|e|f|g|h){1,60}$'
const LONG = `${'abcdefgh'.repeat(1_249)}!`

/** A drawing with one costly label in its main diagram, and with `inside` a second one in a diagram inside a shape. */
function drawing(inside: boolean): ArchDocument {
  const made = createFromOps('Costly labels', [
    { op: 'addShape', id: 'outer', label: LONG, concept: 'service' },
    { op: 'addShape', id: 'inner', label: 'Inner', concept: 'service' },
    { op: 'createSubDiagram', shape: 'inner', name: 'Inside' },
  ])
  return inside ? applyOps(made.doc, [{ op: 'addShape', id: 'deep', label: LONG, concept: 'service', diagram: made.results[2].id }]).doc : made.doc
}

const named = (doc: ArchDocument): number => shapesWhere(doc, readFactory(doc), { labelMatches: COSTLY }).length

describe('the patterns of a filter over a whole document', () => {
  it('are answered where the document is inside their budget', () => {
    expect(named(drawing(false))).toBe(0)
  })

  it('have one budget for every diagram: past it the filter is refused in a sentence, never answered by half', () => {
    expect(() => named(drawing(true))).toThrow(`"labelMatches" ${JSON.stringify(COSTLY)} is too costly for this drawing: write a simpler one.`)
  })

  it('have one budget for all that a rule asks: what its shapes alone may take, its shapes and where they reach may not', () => {
    const doc = drawing(false)
    const graph = readFactory(doc)
    const alone = new PatternWork()
    expect(shapesWhere(doc, graph, { labelMatches: COSTLY }, alone)).toEqual([])
    expect(alone.steps).toBeLessThan(LABEL_PATTERN_LIMITS.steps)
    expect(2 * alone.steps).toBeGreaterThan(LABEL_PATTERN_LIMITS.steps)
    const rule: DescribedRule = { code: 'costly', title: 'Costly', level: 'hint', shapes: { labelMatches: COSTLY }, reaches: { labelMatches: COSTLY }, say: '{name} reaches {to}.' }
    expect(() => whatItSees(rule, doc, graph)).toThrow(`"labelMatches" ${JSON.stringify(COSTLY)} is too costly for this drawing: write a simpler one.`)
  })
})
