import { describe, expect, it } from 'vitest'
import { DAY, factoryDoc, scenario } from '../factory/engine/testkit'
import { partWhileMarked } from '../factory/whileQuiet'
import { madeToSayNothing } from '../model/testing/madeToSayNothing'
import { madeToSayWork } from '../model/testing/madeToSayWork'
import type { ArchDocument } from '../model/types'
import { runScenario } from './factory'
import type { RunReport, RunRequest } from './factory'
import { runScenarioInSlices } from './runInSlices'

const NOT_COMPARED = 'Not compared: it takes more than 10 seconds to work out here.'
const NOT_TRIED = 'Not tried: it takes more than 10 seconds to work out here.'

const NOW = '2026-01-01T00:00:00.000Z'

/** A source that sends somewhat more than its line takes, for `lasts` seconds: half a day is a run of eight slices. */
function line(lasts: number): ArchDocument {
  const doc = factoryDoc(
    [{ id: 'in', role: 'source', every: 5 }, { id: 'a', takes: 30, workers: 4 }, { id: 'end' }],
    [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'end' }],
  )
  return { ...doc, factory: { ...doc.factory!, scenarios: [scenario({ id: 'sent', name: 'Sent all day', load: 'stream', clock: { lasts } })] } }
}

/**
 * The same shapes with nothing of a run stored on them and no scenario of their own: nothing in the drawing says
 * how work runs, and its load is the day that is built in, on the usual numbers. Such a load is never long, so
 * the working time is cut here by a slower clock.
 */
function unsaid(): ArchDocument {
  return madeToSayNothing(line(DAY))
}

/** The same drawing once it says how work runs: with one kind of work. */
const saysWork = (): ArchDocument => madeToSayWork(unsaid())

/** The sentence that heads an answer of the drawing in which nothing says how work runs, for the part that was asked. */
const heads = (part?: 'load'): string => `${partWhileMarked(unsaid(), part)?.says}\n`

/** Seconds that every stretch of work takes on the clock: all is worked out; the run alone is; not even the run (the working time is ten). */
const ALL = 1
const THE_RUN_ALONE = 5
const NOT_THE_RUN = 11

/** A request worked out in slices on a clock on which every stretch of work takes so many seconds. */
async function onSlowClock(doc: ArchDocument, asked: RunRequest, seconds: number): Promise<RunReport> {
  let at = 0
  return (await runScenarioInSlices(doc, asked, { clock: () => (at += seconds * 1_000) }, NOW)) as RunReport
}

describe('a run of a drawing in which nothing says how work runs, worked out in slices', () => {
  it('is the answer of runScenario to the byte where the working time is not spent, for the lead and for a load asked by name', async () => {
    for (const asked of [{}, { part: 'load' }, { part: 'load', compare: 'asDrawn' }, { part: 'load', prove: true }, { keep: 'Before' }] as RunRequest[]) {
      expect(JSON.stringify(await runScenarioInSlices(unsaid(), asked, {}, NOW)), JSON.stringify(asked)).toBe(JSON.stringify(runScenario(unsaid(), asked, NOW)))
    }
  })

  it('is the load of the same drawing once it says work under one sentence more, also where the time cuts it', async () => {
    for (const seconds of [ALL, THE_RUN_ALONE, NOT_THE_RUN]) {
      const asked: RunRequest = { part: 'load', compare: 'asDrawn', prove: true }
      const plain = await onSlowClock(saysWork(), asked, seconds)
      expect({ ...(await onSlowClock(unsaid(), asked, seconds)), basis: '' }, String(seconds)).toEqual({ ...plain, basis: '', text: `${heads('load')}${plain.text}` })
    }
  })

  it('says Not compared of what the working time does not reach, as of every drawing', async () => {
    const beside = await onSlowClock(unsaid(), { part: 'load', compare: 'asDrawn' }, THE_RUN_ALONE)
    expect([beside.part, beside.outgrew, beside.comparison?.rows, typeof beside.comparison?.why]).toEqual(['load', undefined, [], 'string'])
    expect(beside.text.startsWith(heads('load'))).toBe(true)
    expect(beside.text).toContain(`\n${NOT_COMPARED}\n`)
  })

  it('says what a load outgrew, Not compared and Not tried where the working time does not reach its first run', async () => {
    const cut = await onSlowClock(unsaid(), { part: 'load', compare: 'asDrawn', prove: true }, NOT_THE_RUN)
    expect([cut.stopped, cut.outgrew, cut.comparison?.rows, cut.trials]).toEqual(['tooBig', 'workingTime', [], []])
    expect(cut.notTried).toEqual({ why: cut.comparison?.why })
    expect(cut.text.startsWith(heads('load'))).toBe(true)
    expect(cut.text).toContain(`\n${NOT_COMPARED}\n${NOT_TRIED}\n`)
  })

  it('works out the first piece of work alone where no part is asked', async () => {
    const lead = await onSlowClock(unsaid(), { compare: 'asDrawn' }, ALL)
    expect([lead.part, lead.totals.started, lead.outgrew, lead.comparison?.why]).toEqual(['lead', 1, undefined, undefined])
    expect(lead.text.startsWith(heads())).toBe(true)
  })
})
