import { describe, expect, it } from 'vitest'
import { simulate } from '../factory/engine'
import type { SimulateOptions } from '../factory/engine'
import { factoryDoc, scenario } from '../factory/engine/testkit'
import type { ArchDocument } from '../model/types'
import { parseDocument } from '../model/validate'
import { asWanted, runAnswering, runScenario, withKeptRun } from './factory'
import type { RunReport, RunRequest } from './factory'
import { runScenarioInSlices } from './runInSlices'

const NOW = '2026-01-01T00:00:00.000Z'
type Limits = NonNullable<SimulateOptions['limits']>

/** Two hours of a line that falls somewhat behind, with two what-ifs: about 1,400 pieces of work a run. */
function line(): ArchDocument {
  const doc = factoryDoc(
    [{ id: 'in', role: 'source', every: 5 }, { id: 'a', takes: 30, workers: 4 }, { id: 'b', takes: 20, workers: 3 }, { id: 'end' }],
    [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'b' }, { id: 'e3', from: 'b', to: 'end' }],
  )
  const tried = scenario({
    id: 'hours',
    name: 'Two hours',
    load: 'stream',
    clock: { lasts: 7200 },
    whatIfs: [
      { id: 'more', name: 'More at a', changes: [{ target: { node: 'a' }, set: { workers: 8 } }] },
      { id: 'faster', name: 'Faster b', changes: [{ target: { node: 'b' }, set: { takes: 8 } }] },
    ],
  })
  return { ...doc, factory: { ...doc.factory!, scenarios: [tried] } }
}

/** The answer of a request whose runs are worked out whole, the run of each number (from 0, in the order asked) under the bounds that `small` gives it. */
function answered(doc: ArchDocument, asked: RunRequest, small: (number: number) => Limits | undefined): { answer: RunReport; runs: number } {
  const asking = runAnswering(doc, asked, NOW)
  let runs = 0
  let step = asking.next()
  while (!step.done) {
    const limits = small(runs++)
    step = asking.next(asWanted(step.value, simulate(step.value.graph, step.value.scenario, limits ? { ...step.value.options, limits } : step.value.options)))
  }
  return { answer: step.value, runs }
}

/** How a text sets a figure of another run beside this one's, or says a trial with its figures. */
const SET_BESIDE = /(, |\()was |[\d] done, was|moved to/
const BESIDE_ITEMS = 'The run it would be set beside stopped at its limit of 400,000 pieces of work and calls.'
const TRIED_ALIVE = 'A run of what would be tried stopped at its limit of 125,000 pieces of work and calls under way at once.'
const THIS_ALIVE = 'This run stopped at its limit of 125,000 pieces of work and calls under way at once.'
const lower = (why: string): string => why.charAt(0).toLowerCase() + why.slice(1)

describe('a run that ended at a bound of size', () => {
  it('is not set beside the run of the request: the comparison has no rows and says what it stopped at', () => {
    const whole = runScenario(line(), { compare: 'asDrawn' }, NOW)
    expect(whole.comparison?.rows.length).toBeGreaterThan(0)
    const { answer } = answered(line(), { compare: 'asDrawn' }, (number) => (number === 1 ? { items: 300 } : undefined))
    expect([answer.stopped, answer.totals]).toEqual([whole.stopped, whole.totals])
    expect(answer.comparison).toEqual({ with: 'the factory as drawn', what: 'asDrawn', sameBasis: true, rows: [], why: BESIDE_ITEMS })
    expect(answer.text).toContain(`\nNot compared: ${lower(BESIDE_ITEMS)}\n`)
    expect(answer.text).not.toMatch(SET_BESIDE)
  })

  it('of a what-if is no row with figures and moves no bottleneck: the others are tried, and the answer says why one is not', () => {
    const whole = runScenario(line(), { plays: true, prove: true }, NOW)
    const figures = (answer: RunReport): string[] => (answer.trials ?? []).filter((row) => row.totals !== null).map((row) => row.name)
    expect(figures(whole)).toEqual(expect.arrayContaining(['More at a', 'Faster b']))
    // The run of the first what-if piles up past a small count of work under way.
    const { answer } = answered(line(), { plays: true, prove: true }, (number) => (number === 1 ? { alive: 40 } : undefined))
    expect(figures(answer)).not.toContain('More at a')
    expect(figures(answer)).toContain('Faster b')
    expect(answer.notTried).toEqual({ why: TRIED_ALIVE })
    expect(answer.text).toContain(`\nNot tried: ${lower(TRIED_ALIVE)}\n`)
    expect(answer.text).not.toMatch(/More at a: [\d,]+ done/)
    for (const row of answer.trials ?? []) if (row.totals !== null) expect(whole.trials).toContainEqual(row)
  })

  it('of a trial is no row: the trials after it are still worked out', () => {
    const whole = runScenario(line(), { prove: true }, NOW)
    const runsOfWhole = answered(line(), { prove: true }, () => undefined).runs
    // The last run that the request asks for is a trial.
    const { answer, runs } = answered(line(), { prove: true }, (number) => (number === runsOfWhole - 2 ? { items: 200 } : undefined))
    expect(runs).toBe(runsOfWhole)
    expect((answer.trials ?? []).length).toBe((whole.trials ?? []).length - 1)
    for (const row of answer.trials ?? []) expect(whole.trials).toContainEqual(row)
    expect(answer.notTried).toEqual({ why: 'A run of what would be tried stopped at its limit of 400,000 pieces of work and calls.' })
  })

  it('says its own stop where it is the first run of the request: nothing is set beside it and nothing tried on it', () => {
    const { answer } = answered(line(), { compare: 'asDrawn', plays: true, prove: true }, (number) => (number === 0 ? { alive: 40 } : undefined))
    expect([answer.stopped, answer.outgrew]).toEqual(['tooBig', 'alive'])
    expect(answer.text).toContain('Stopped at its limit of 40 pieces of work and calls under way at once')
    expect(answer.comparison).toEqual({ with: 'the factory as drawn', what: 'asDrawn', sameBasis: true, rows: [], why: THIS_ALIVE })
    expect([answer.trials, answer.plays, answer.notTried]).toEqual([[], [], { why: THIS_ALIVE }])
    expect(answer.text).toContain(`\nNot compared: ${lower(THIS_ALIVE)}\nNot tried: ${lower(THIS_ALIVE)}\n`)
    expect(answer.text).not.toMatch(SET_BESIDE)
  })

  it('says so where it is kept, in the file too, and no later run is compared with it', async () => {
    const { answer: cut } = answered(line(), { keep: 'Piled' }, () => ({ alive: 40 }))
    expect([cut.outgrew, cut.kept?.outgrew]).toEqual(['alive', 'alive'])
    expect(cut.text).toContain('Kept as "Piled": it stopped early, so no later run is compared with it.')
    expect(cut.text).not.toContain('compare a later run with it')
    // Written to a file and read again, the kept run still says what it outgrew.
    const read = parseDocument(JSON.parse(JSON.stringify(withKeptRun(line(), cut.kept!)))).doc
    expect(read.factory?.kept.map((kept) => kept.outgrew)).toEqual(['alive'])
    const later = runScenario(read, { compare: 'Piled' }, NOW)
    expect(later.stopped).toBe('timeUp')
    expect(later.comparison).toEqual({ with: 'Piled', what: 'kept', sameBasis: true, rows: [], why: 'The kept run stopped at its limit of 125,000 pieces of work and calls under way at once.' })
    expect(later.text).toContain('\nNot compared: the kept run stopped at its limit of 125,000 pieces of work and calls under way at once.\n')
    expect(later.text).not.toMatch(/worse in this run|better in this run|in this run, /)
    // A kept run that the working time of its request cut says that.
    let at = 0
    const slow = (await runScenarioInSlices(line(), { keep: 'Slow' }, { clock: () => (at += 6_000) }, NOW)) as RunReport
    expect([slow.outgrew, slow.kept?.outgrew]).toEqual(['workingTime', 'workingTime'])
    const beside = runScenario(withKeptRun(line(), slow.kept!), { compare: 'Slow' }, NOW)
    expect(beside.comparison).toEqual({ with: 'Slow', what: 'kept', sameBasis: true, rows: [], why: 'The kept run took more than 10 seconds to work out.' })
    // A whole run is kept as before, and says nothing of a stop.
    const whole = runScenario(line(), { keep: 'Whole' }, NOW)
    expect('outgrew' in whole.kept!).toBe(false)
    expect(whole.text).toContain('Kept as "Whole": compare a later run with it')
    // A word that is none of what a run outgrows is left out of a kept run that is read.
    const strange = JSON.parse(JSON.stringify(withKeptRun(line(), cut.kept!)))
    strange.factory.kept[0].outgrew = String.fromCodePoint(0x1b, 0x5b, 0x32, 0x4a)
    expect('outgrew' in parseDocument(strange).doc.factory!.kept[0]).toBe(false)
  })
})
