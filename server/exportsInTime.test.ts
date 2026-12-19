import { describe, expect, it } from 'vitest'
import { workedOutInSlices, workedOutWhole } from '../src/api'
import { asWanted } from '../src/api/factory'
import { simulate } from '../src/factory/engine'
import { DAY, factoryDoc, scenario } from '../src/factory/engine/testkit'
import type { ArchDocument, Scenario } from '../src/model/types'
import { factoryText } from './render'

const NOT_COMPARED = 'Not compared: it takes more than 10 seconds to work out here.'
const NOT_TRIED = 'Not tried: it takes more than 10 seconds to work out here.'
/** How an exported text says a figure of the run that its own is set beside. */
const SET_BESIDE = /(, |\()was [\d]/

/** Half a day of a source that sends somewhat more than its line takes (a run of eight slices), with a what-if of six at once. */
function halfDay(): { doc: ArchDocument; tried: Scenario } {
  const doc = factoryDoc(
    [{ id: 'in', role: 'source', every: 5 }, { id: 'a', takes: 30, workers: 4 }, { id: 'end' }],
    [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'end' }],
  )
  const tried = scenario({ id: 'half', name: 'Half a day', load: 'stream', clock: { lasts: DAY / 2 }, whatIfs: [{ id: 'six', name: 'Six at once', changes: [{ target: { node: 'a' }, set: { workers: 6 } }] }] })
  return { doc: { ...doc, factory: { ...doc.factory!, scenarios: [tried] } }, tried }
}

/** An exported text worked out on a clock on which every stretch of work takes a second: the first run is reached, the second is not. */
async function onSlowClock(what: 'results' | 'bottleneck'): Promise<string> {
  const { doc, tried } = halfDay()
  let at = 0
  return (await workedOutInSlices(() => factoryText(doc, what, tried, { whatIf: 'Six at once' }), { clock: () => (at += 1_000) })) as string
}

const whole = (what: 'results' | 'bottleneck'): string => {
  const { doc, tried } = halfDay()
  return workedOutWhole(factoryText(doc, what, tried, { whatIf: 'Six at once' }))
}

describe('an exported text of a run whose request runs out of working time', () => {
  it('sets the results beside no run that was not reached, and says so', async () => {
    expect(whole('results')).toMatch(SET_BESIDE)
    expect(whole('results')).not.toContain('Not compared')
    const results = await onSlowClock('results')
    expect(results).toContain(`\n${NOT_COMPARED}\n`)
    expect(results).not.toMatch(SET_BESIDE)
  })

  it('sets the bottleneck beside no run that was not reached and lists no what-if that was not, and says both', async () => {
    expect(whole('bottleneck')).toMatch(SET_BESIDE)
    expect(whole('bottleneck')).not.toMatch(/Not compared|Not tried:/)
    const bottleneck = await onSlowClock('bottleneck')
    expect(bottleneck).toContain(`\n${NOT_COMPARED}\n${NOT_TRIED}\n`)
    expect(bottleneck).not.toMatch(SET_BESIDE)
  })
})

/** An exported text of the what-if whose runs with no what-if meet a small count of pieces of work: the run that its own would be set beside ends too big. */
function besideEndsTooBig(what: 'results' | 'bottleneck'): string {
  const { doc, tried } = halfDay()
  const asking = factoryText(doc, what, tried, { whatIf: 'Six at once' })
  let step = asking.next()
  while (!step.done) {
    const { graph, scenario: of, options } = step.value
    step = asking.next(asWanted(step.value, simulate(graph, of, options.whatIf === undefined ? { ...options, limits: { items: 300 } } : options)))
  }
  return step.value
}

describe('an exported text of a run that would be set beside a run that ended at a bound of its size', () => {
  const STOPPED = 'the run it would be set beside stopped at its limit of 400,000 pieces of work and calls.'

  it('sets the results beside no such run, and says what it stopped at', () => {
    const results = besideEndsTooBig('results')
    expect(results).toContain(`\nNot compared: ${STOPPED}\n`)
    expect(results).not.toMatch(SET_BESIDE)
  })

  it('sets the bottleneck beside no such run and lists it as no row, and says both', () => {
    const bottleneck = besideEndsTooBig('bottleneck')
    expect(bottleneck).toContain(`\nNot compared: ${STOPPED}\nNot tried: ${STOPPED}\n`)
    expect(bottleneck).not.toMatch(SET_BESIDE)
  })
})
