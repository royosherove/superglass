import { describe, expect, it } from 'vitest'
import { simulate } from '../factory/engine'
import type { SimulateOptions } from '../factory/engine'
import { factoryDoc, scenario } from '../factory/engine/testkit'
import type { ArchDocument } from '../model/types'
import { asWanted, runAnswering, runScenario } from './factory'
import type { RunReport, RunRequest } from './factory'

const NOW = '2026-01-01T00:00:00.000Z'
// A run under a test's own bound says the engine's bound: the sentence names the limit, not the test.
const THIS_ITEMS = 'This run stopped at its limit of 400,000 pieces of work and calls.'

/** Two hours of a line with a what-if and two checks: more than 100 done, and a lead time under ten hours. Both are met by the whole run. */
function line(): ArchDocument {
  const doc = factoryDoc(
    [{ id: 'in', role: 'source', every: 5 }, { id: 'a', takes: 30, workers: 4 }, { id: 'b', takes: 20, workers: 3 }, { id: 'end' }],
    [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'b' }, { id: 'e3', from: 'b', to: 'end' }],
  )
  const checked = scenario({
    id: 'hours',
    name: 'Two hours',
    load: 'stream',
    clock: { lasts: 7200 },
    expects: [
      { measure: 'done', is: 'over', value: 100 },
      { measure: 'leadTime', is: 'under', value: 36_000 },
    ],
    whatIfs: [{ id: 'more', name: 'More at a', changes: [{ target: { node: 'a' }, set: { workers: 8 } }] }],
  })
  return { ...doc, factory: { ...doc.factory!, scenarios: [checked] } }
}

/** The answer of a request whose first run, its own, is worked out under `limits`. */
function answered(doc: ArchDocument, asked: RunRequest, limits: NonNullable<SimulateOptions['limits']>): RunReport {
  const asking = runAnswering(doc, asked, NOW)
  let first = true
  let step = asking.next()
  while (!step.done) {
    step = asking.next(asWanted(step.value, simulate(step.value.graph, step.value.scenario, first ? { ...step.value.options, limits } : step.value.options)))
    first = false
  }
  return step.value
}

describe('the checks of a scenario on a run that ended too big', () => {
  it('are judged on a whole run, each met or not met with its figure', () => {
    const whole = runScenario(line(), {}, NOW)
    expect(whole.checks.map((check) => check.passed)).toEqual([true, true])
    expect(whole.checks.every((check) => check.value !== null)).toBe(true)
    expect(whole.notChecked).toBeUndefined()
    expect(whole.text).toMatch(/\nExpected:\n- .+ \(met\)\n- .+ \(met\)\n/)
    expect(whole.text).not.toContain('Not checked')
  })

  it.each<[string, RunRequest]>([
    ['alone', {}],
    ['with a what-if', { whatIf: 'More at a' }],
    ['kept', { keep: 'Early' }],
  ])('are not judged, %s: each is neither met nor not met, with no figure, and the answer says why once', (_name, asked) => {
    const cut = answered(line(), asked, { items: 300 })
    expect(cut.stopped).toBe('tooBig')
    expect(cut.checks.map((check) => [check.value, check.passed])).toEqual([[null, null], [null, null]])
    expect(cut.checks.map((check) => check.say)).toEqual(runScenario(line(), {}, NOW).checks.map((check) => check.say))
    expect(cut.notChecked).toEqual({ why: THIS_ITEMS })
    expect(cut.text).toMatch(/\nExpected:\n- .+: not checked\n- .+: not checked\n/)
    expect(cut.text).toContain(`\nNot checked: t${THIS_ITEMS.slice(1)}\n`)
    expect(cut.text).not.toMatch(/\((not )?met\)/)
    expect((cut.kept?.checks ?? []).every((check) => check.passed === null && check.value === null)).toBe(true)
  })

  it('says nothing of checks where the scenario has none', () => {
    const doc = line()
    const plain = { ...doc, factory: { ...doc.factory!, scenarios: doc.factory!.scenarios!.map((one) => ({ ...one, expects: [] })) } }
    const cut = answered(plain, {}, { items: 300 })
    expect([cut.stopped, cut.checks, cut.notChecked]).toEqual(['tooBig', [], undefined])
    expect(cut.text).not.toContain('Not checked')
  })
})
