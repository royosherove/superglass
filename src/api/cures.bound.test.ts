import { beforeEach, describe, expect, it, vi } from 'vitest'
import { searchSteps } from '../geometry/path'
import type { ArchDocument, SubDiagram } from '../model/types'
import { checkReport } from './check'
import { CHECK_STEPS_AT_MOST, checkSteps, STEPS_OF_A_SEARCH_STEP } from './checkBound'
import { planCures } from './cures'
import { applyOps } from './ops'
import { depot } from './testing/depotDrawings'

/**
 * The bound of a plan of cures (./cures.ts): one for the whole drawing, over all its diagrams, counted in the
 * steps of the check. Every row counts; none reads a clock.
 */

vi.mock('./check', async (original) => {
  const real = await original<typeof import('./check')>()
  return { ...real, checkReport: vi.fn(real.checkReport) }
})

/** The steps that one check of a drawing takes: a bound is said as so many checks. */
function stepsOfACheck(doc: ArchDocument): number {
  const steps = checkSteps()
  checkReport(doc, {}, steps)
  return steps.taken
}

/** The drawing with so many copies of itself inside it, each a diagram of its own. */
function nested(doc: ArchDocument, copies: number): ArchDocument {
  const { layers, groundLayerId, nodes, edges, views } = doc
  const inside = Array.from({ length: copies }, (_, at): SubDiagram => ({ id: `g${at}`, name: `Hall ${at}`, layers, groundLayerId, nodes, edges, views }))
  return { ...doc, diagrams: Object.fromEntries(inside.map((sub) => [sub.id, sub])) }
}

const checks = vi.mocked(checkReport)

describe('the bound of a plan of cures', () => {
  beforeEach(() => void checks.mockClear())

  const doc = depot(4, { placed: 'tight' })
  const whole = planCures(doc)
  const one = stepsOfACheck(doc)

  it('a plan with room for it runs to its end', () => {
    expect(whole.ended).toBe(false)
    expect(whole.cures.length).toBeGreaterThan(5)
  })

  it('a smaller bound gives the first cures of the same plan, and says that it ended early', () => {
    const plans = [2, 8, 32, 128].map((many) => planCures(doc, { stepsAtMost: one * many }))
    for (const plan of plans) {
      expect(plan.operations).toEqual(whole.operations.slice(0, plan.operations.length))
      expect(plan.before).toBe(whole.before)
      if (plan.ended) expect(plan.left.some(({ why }) => why === 'bound')).toBe(true)
    }
    expect(plans[0].ended).toBe(true)
    const counts = plans.map((plan) => plan.operations.length)
    expect(counts).toEqual([...counts].sort((a, b) => a - b))
    expect(counts.at(-1)).toBeGreaterThan(counts[0])
  })

  it.each([
    ['with 19 shapes', doc, 20],
    ['with 95 shapes, where a search for a way is long', depot(4, { placed: 'tight', times: 5 }), 4],
  ])('of a drawing %s is no more checks and no more search than there is room for', (_, drawing, many) => {
    const each = stepsOfACheck(drawing)
    checks.mockClear()
    const before = searchSteps()
    expect(planCures(drawing, { stepsAtMost: each * many }).ended).toBe(true)
    expect(checks.mock.calls.length).toBeLessThanOrEqual(many + 1)
    // What one search takes past the bound is known when it ends.
    expect((searchSteps() - before) * STEPS_OF_A_SEARCH_STEP).toBeLessThanOrEqual(each * (many + 0.25))
  })

  it('is one for all the diagrams together: a hundred inside take no more than one', () => {
    const many = nested(doc, 100)
    const room = one * 130
    const plan = planCures(many, { stepsAtMost: room })
    expect(plan.ended).toBe(true)
    // Every diagram is looked at once; what is left of the bound goes to the first of them.
    expect(plan.before).toBe(whole.before * 101)
    expect(checks.mock.calls.length).toBeLessThanOrEqual(131)
    expect(plan.left.length).toBe(plan.before - plan.cures.reduce((sum, { gone }) => sum + gone.length, 0))
  })

  it('a drawing that a check has no room for gets no cure, and what was not read is not counted', () => {
    const plan = planCures(nested(doc, 3), { stepsAtMost: one * 2.5 })
    expect({ operations: plan.operations, before: plan.before, ended: plan.ended }).toEqual({ operations: [], before: whole.before * 2, ended: true })
    expect(planCures(doc, { stepsAtMost: 0 })).toEqual({ cures: [], operations: [], left: [], before: 0, ended: true })
    expect(planCures(doc, { stepsAtMost: Number.NaN }).ended).toBe(true)
  })

  it('a large drawing with many findings ends at the bound of a check with a part of them cured, and the next plan goes on', () => {
    // 95 shapes and some 140 connectors, 57 findings.
    const large = depot(4, { placed: 'laid', routing: 'straight', times: 5 })
    const searched = searchSteps()
    const plan = planCures(large)
    expect(plan.ended).toBe(true)
    expect(plan.cures.length).toBeGreaterThan(10)
    expect((searchSteps() - searched) * STEPS_OF_A_SEARCH_STEP).toBeLessThan(CHECK_STEPS_AT_MOST * 1.1)
    const next = planCures(applyOps(large, plan.operations).doc)
    expect(next.before).toBe(plan.left.length)
    expect(next.left.length).toBeLessThan(plan.left.length)
  })
})
