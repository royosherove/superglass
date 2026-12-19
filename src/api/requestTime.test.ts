import { describe, expect, it } from 'vitest'
import { ENGINE_LIMITS } from '../factory/engine'
import { DAY, factoryDoc, scenario } from '../factory/engine/testkit'
import type { ArchDocument } from '../model/types'
import { runScenario, withKeptRun } from './factory'
import type { RunReport } from './factory'
import { placeInLine, REQUEST_SECONDS } from './inTurn'
import { withLucks } from './lucks'
import { runScenarioInSlices } from './runInSlices'

const NOW = '2026-01-01T00:00:00.000Z'

/** Half a day of a source that sends somewhat more than its line takes: a run of eight slices. */
function halfDay(): ArchDocument {
  const doc = factoryDoc(
    [{ id: 'in', role: 'source', every: 5 }, { id: 'a', takes: 30, workers: 4 }, { id: 'end' }],
    [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'end' }],
  )
  return { ...doc, factory: { ...doc.factory!, scenarios: [scenario({ id: 'half', name: 'Half a day', load: 'stream', clock: { lasts: DAY / 2 } })] } }
}

/** The same line for `lasts` seconds, with a what-if of six at once at its one working shape. */
function lineFor(lasts: number): ArchDocument {
  const doc = halfDay()
  const whatIf = { id: 'six', name: 'Six at once', changes: [{ target: { node: 'a' }, set: { workers: 6 } }] }
  return { ...doc, factory: { ...doc.factory!, scenarios: [{ ...doc.factory!.scenarios[0], clock: { ...doc.factory!.scenarios[0].clock, lasts }, whatIfs: [whatIf] }] } }
}

/** A request worked out on a clock on which every stretch of work takes a second, with how many slices were begun. */
async function onSlowClock(asked: Parameters<typeof runScenarioInSlices>[1], doc: ArchDocument = halfDay()): Promise<{ answer: RunReport; slices: number }> {
  let at = 0
  let slices = 0
  const answer = await runScenarioInSlices(doc, asked, { clock: () => (at += 1_000), gone: () => (slices++, false) }, NOW)
  return { answer: answer as RunReport, slices }
}

/** The two sentences and the reason, to the letter. */
const NOT_COMPARED = 'Not compared: it takes more than 10 seconds to work out here.'
const NOT_TRIED = 'Not tried: it takes more than 10 seconds to work out here.'
const WHY = 'It takes more than 10 seconds to work out here.'
/** How a text says a figure of the run that this one is set beside: "Done 5,758, was 5,758.", "(was 5,758 of 8,641)". */
const SET_BESIDE = /(, |\()was /

const done = (answer: RunReport): { here: number; there: number } => {
  const row = answer.comparison?.rows.find((one) => one.measure === 'done')
  return { here: row?.here as number, there: row?.there as number }
}

describe('the working time of a whole request', () => {
  it('is one amount for the run and the run it is set beside: a second run that it does not reach is not compared, and the answer says so', async () => {
    const whole = runScenario(halfDay(), { compare: 'asDrawn' }, NOW) as RunReport
    expect(done(whole).there).toBe(done(whole).here)
    expect(whole.text).toMatch(SET_BESIDE)
    const { answer, slices } = await onSlowClock({ compare: 'asDrawn' })
    expect([answer.stopped, answer.totals]).toEqual([whole.stopped, whole.totals])
    expect(answer.comparison).toEqual({ with: 'the factory as drawn', what: 'asDrawn', sameBasis: true, rows: [], why: WHY })
    expect(answer.text).toContain(`\n${NOT_COMPARED}\n`)
    expect(answer.text).not.toMatch(SET_BESIDE)
    // Each of the two runs is asked once more than it has slices, where it ends at the head of one.
    expect(slices).toBeLessThanOrEqual(REQUEST_SECONDS + 2)
  })

  it('is the same amount for the trials of "prove": a trial that it does not reach is no row, and the answer says so', async () => {
    const whole = runScenario(halfDay(), { prove: true }, NOW) as RunReport
    expect(whole.trials?.length).toBeGreaterThan(0)
    expect(whole.notTried).toBeUndefined()
    const { answer, slices } = await onSlowClock({ prove: true })
    expect(answer.trials?.length).toBeLessThan(whole.trials?.length ?? 0)
    for (const row of answer.trials ?? []) expect(whole.trials).toContainEqual(row)
    expect(answer.notTried).toEqual({ why: WHY })
    expect(answer.text).toContain(`\n${NOT_TRIED}\n`)
    expect(slices).toBeLessThanOrEqual(REQUEST_SECONDS + 2)
  })

  it('compares a what-if with no what-if only where both runs were reached', async () => {
    const whole = runScenario(lineFor(DAY / 2), { whatIf: 'Six at once' }, NOW) as RunReport
    expect(whole.comparison?.rows.length).toBeGreaterThan(0)
    const { answer } = await onSlowClock({ whatIf: 'Six at once' }, lineFor(DAY / 2))
    expect([answer.stopped, answer.totals]).toEqual([whole.stopped, whole.totals])
    expect(answer.comparison).toEqual({ with: 'no what-if', what: 'noWhatIf', sameBasis: true, rows: [], why: WHY })
    expect(answer.text).toContain(`\n${NOT_COMPARED}\n`)
    expect(answer.text).not.toMatch(SET_BESIDE)
  })

  it('says of a first run that it did not reach what the run outgrew, sets nothing beside it and tries nothing on it', async () => {
    const { answer } = await onSlowClock({ compare: 'asDrawn', plays: true, prove: true }, lineFor(DAY))
    expect([answer.stopped, answer.outgrew]).toEqual(['tooBig', 'workingTime'])
    expect(answer.text).toContain('it takes more than 10 seconds to work out here')
    expect(answer.comparison).toEqual({ with: 'the factory as drawn', what: 'asDrawn', sameBasis: true, rows: [], why: WHY })
    expect([answer.trials, answer.plays, answer.notTried]).toEqual([[], [], { why: WHY }])
    expect(answer.text).toContain(`\n${NOT_COMPARED}\n${NOT_TRIED}\n`)
    expect(answer.text).not.toMatch(SET_BESIDE)
    // A kept run is no more set beside it than a run worked out now.
    const kept = runScenario(lineFor(DAY), { keep: 'Before' }, NOW) as RunReport
    const { answer: beside } = await onSlowClock({ compare: 'Before' }, withKeptRun(lineFor(DAY), kept.kept!))
    expect(beside.comparison).toEqual({ with: 'Before', what: 'kept', sameBasis: true, rows: [], why: WHY })
  })

  it('says what a run outgrew on a run that stopped as too big alone', () => {
    const whole = runScenario(halfDay(), {}, NOW) as RunReport
    expect([whole.stopped, 'outgrew' in whole]).toEqual(['timeUp', false])
    // Work that arrives far faster than its line takes it, over a whole day.
    const piles = lineFor(DAY)
    piles.nodes.in.factory = { ...piles.nodes.in.factory, every: 0.0864 }
    const stopped = runScenario(piles, {}, NOW) as RunReport
    expect([stopped.stopped, stopped.outgrew]).toEqual(['tooBig', 'alive'])
    expect(stopped.text).toContain(`${ENGINE_LIMITS.alive.toLocaleString('en-US')} pieces of work and calls under way at once`)
  })

  it('answers as runScenario does, to the byte, where the time is not spent', async () => {
    for (const asked of [{ compare: 'asDrawn' }, { prove: true }, { plays: true }]) expect(JSON.stringify(await runScenarioInSlices(halfDay(), asked, {}, NOW))).toBe(JSON.stringify(runScenario(halfDay(), asked, NOW)))
  })

  it('is the amount the count over lucks is worked against: where it runs out nothing is counted, and the answer says so', async () => {
    let at = 0
    const place = placeInLine(undefined, () => (at += 1_000))
    const report = (await runScenarioInSlices(halfDay(), {}, { place }, NOW)) as RunReport
    await withLucks(report, 5, undefined, place.worked)
    place.leave()
    const why = `It takes more than ${REQUEST_SECONDS} seconds to work out here: ask for fewer lucks, or a shorter time.`
    expect(report.lucks).toEqual({ of: 0, why })
    expect(report.text).toContain(`No runs were counted. ${why}`)
  })

  it('counts lucks as with no working time handed, to the byte, where the time is not spent', async () => {
    const place = placeInLine()
    const timed = await withLucks((await runScenarioInSlices(halfDay(), {}, { place }, NOW)) as RunReport, 3, undefined, place.worked)
    place.leave()
    expect(JSON.stringify(timed)).toBe(JSON.stringify(await withLucks(runScenario(halfDay(), {}, NOW) as RunReport, 3)))
  })
})
