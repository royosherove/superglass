import { describe, expect, it } from 'vitest'
import { simulate } from '../factory/engine'
import type { SimulateOptions } from '../factory/engine'
import { factoryDoc, scenario } from '../factory/engine/testkit'
import type { ArchDocument, FactoryRun } from '../model/types'
import { roomFor } from '../testing/time'
import { asWanted, runAnswering, runScenario, withKeptRun } from './factory'
import type { RunReport, RunRequest } from './factory'
import { runScenarioInSlices } from './runInSlices'

const NOW = '2026-01-01T00:00:00.000Z'
const NOT_COMPARED = 'Not compared: it takes more than 10 seconds to work out here.'
const NOT_TRIED = 'Not tried: it takes more than 10 seconds to work out here.'
const WHY = 'It takes more than 10 seconds to work out here.'
/**
 * The figures a text sets beside another run's, each with the words that set it there: of a trial or a what-if
 * that was tried ("2,174 done, was", "was 1,949"), of a comparison ("Done 5,758, was", "(was 5,758 of") and of a
 * bottleneck that moved ("moved to b, was a").
 */
const setBeside = (text: string): string[] => [...text.matchAll(/[\d][\d,.]* done, was|Done [\d][\d,.]*, was|was [\d][\d,.]*|moved to [^,.]+, was [^,.]+/g)].map((found) => found[0])
/** How a text says the run it is compared with. */
const COMPARED = /\bDone [\d][\d,.]*, was |\(was /

/** Numbers from 0 up to 1 that follow from `seed` alone. */
function numbersOf(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296
  }
}

/** A line of two working shapes that falls somewhat behind for some hours, with a change, two what-ifs and a kept run "Before": every number follows from `seed`. */
function lineOf(seed: number): ArchDocument {
  const next = numbersOf(seed)
  const between = (low: number, high: number): number => low + Math.floor(next() * (high - low + 1))
  const doc = factoryDoc(
    [{ id: 'in', role: 'source', every: between(4, 8) }, { id: 'a', takes: between(20, 50), workers: between(3, 5) }, { id: 'b', takes: between(10, 30), workers: between(2, 4) }, { id: 'end' }],
    [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'b' }, { id: 'e3', from: 'b', to: 'end' }],
  )
  const tried = scenario({
    id: 'hours',
    name: 'Some hours',
    load: 'stream',
    clock: { lasts: between(4, 6) * 1800 },
    changes: [{ target: { node: 'b' }, set: { takes: between(31, 40) } }],
    whatIfs: [
      { id: 'more', name: 'More at a', changes: [{ target: { node: 'a' }, set: { workers: between(6, 9) } }] },
      { id: 'faster', name: 'Faster b', changes: [{ target: { node: 'b' }, set: { takes: between(5, 9) } }] },
    ],
  })
  const drawn = { ...doc, factory: { ...doc.factory!, scenarios: [tried] } }
  return withKeptRun(drawn, (runScenario(drawn, { keep: 'Before' }, NOW) as RunReport).kept!)
}

const ASKED: readonly RunRequest[] = [
  { compare: 'asDrawn' },
  { compare: 'Before' },
  { prove: true },
  { plays: true, prove: true },
  { plays: true, prove: true, compare: 'asDrawn' },
  { whatIf: 'More at a' },
  { whatIf: 'More at a', compare: 'asDrawn' },
  { whatIf: 'Faster b', plays: true, compare: 'More at a' },
]

/** The answer on a clock that stands still until it has been read `until` times and then runs twenty seconds a reading, with how often it was read. */
async function onClock(doc: ArchDocument, asked: RunRequest, until: number): Promise<{ answer: RunReport; read: number }> {
  let read = 0
  const answer = await runScenarioInSlices(doc, asked, { clock: () => (read++ < until ? 0 : (read - until) * 20_000) }, NOW)
  return { answer: answer as RunReport, read }
}

/** The answer of a request whose runs are worked out whole, but for the run of number `at` (from 0, in the order asked), which has the bounds `limits`; with the runs that ended too big. */
function underBounds(doc: ArchDocument, asked: RunRequest, at: number, limits: NonNullable<SimulateOptions['limits']>): { answer: RunReport; cut: FactoryRun[] } {
  const asking = runAnswering(doc, asked, NOW)
  const cut: FactoryRun[] = []
  let number = 0
  let step = asking.next()
  while (!step.done) {
    const run = simulate(step.value.graph, step.value.scenario, number++ === at ? { ...step.value.options, limits } : step.value.options)
    if (run.stopped === 'tooBig') cut.push(run)
    step = asking.next(asWanted(step.value, run))
  }
  return { answer: step.value, cut }
}

/** The rows of what was tried that hold figures: a what-if that was not worked out is a row with none. */
const trialsOf = (answer: RunReport): NonNullable<RunReport['trials']> => (answer.trials ?? []).filter((row) => row.totals !== null)

/** The rows with figures that the things to try of an answer hold. */
const triedOf = (answer: RunReport): unknown[] => (answer.plays ?? []).filter((play) => play.tried !== null && play.tried.totals !== null).map((play) => play.tried)

describe('a request whose working time runs out at any moment', () => {
  it('says no figure of a run that was cut short beside another run or as a trial: 300 seeded requests', async () => {
    const next = numbersOf(2052)
    const drawings = Array.from({ length: 6 }, (_, index) => lineOf(700 + index))
    const known = new Map<string, { whole: RunReport; read: number }>()
    const met = { whole: 0, first: 0, notCompared: 0, notTried: 0, someTried: 0 }
    for (let request = 0; request < 300; request++) {
      const drawing = Math.floor(next() * drawings.length)
      const asking = Math.floor(next() * ASKED.length)
      const key = `${drawing}/${asking}`
      if (!known.has(key)) {
        const whole = runScenario(drawings[drawing], ASKED[asking], NOW) as RunReport
        // How often the clock is read where the time never runs out, and that the answer is then the whole one.
        const timed = await onClock(drawings[drawing], ASKED[asking], Infinity)
        expect(JSON.stringify(timed.answer)).toBe(JSON.stringify(whole))
        known.set(key, { whole, read: timed.read })
      }
      const { whole, read } = known.get(key)!
      const { answer } = await onClock(drawings[drawing], ASKED[asking], 1 + Math.floor(next() * (read + 2)))
      const said = `request ${request} (${key})`
      if (answer.outgrew === 'workingTime') {
        // The first run was not reached: it says so itself, nothing is set beside it and nothing tried on it.
        met.first += 1
        expect(answer.stopped, said).toBe('tooBig')
        if (answer.comparison) expect([answer.comparison.rows, answer.comparison.why], said).toEqual([[], WHY])
        expect([trialsOf(answer), triedOf(answer)], said).toEqual([[], []])
        expect(setBeside(answer.text), said).toEqual([])
        continue
      }
      expect([answer.stopped, answer.totals, answer.headline], said).toEqual([whole.stopped, whole.totals, whole.headline])
      // A comparison is the whole answer's, or it has no row and says why.
      if (answer.comparison?.why === undefined) expect(answer.comparison, said).toEqual(whole.comparison)
      else {
        met.notCompared += 1
        expect([answer.comparison.rows, answer.comparison.why, answer.text.includes(`\n${NOT_COMPARED}\n`)], said).toEqual([[], WHY, true])
      }
      // Every trial and every what-if tried is a row of the whole answer; where one is missing the answer says so.
      for (const row of trialsOf(answer)) expect(whole.trials, said).toContainEqual(row)
      for (const row of triedOf(answer)) expect([...trialsOf(whole), ...triedOf(whole)], said).toContainEqual(row)
      const fewer = trialsOf(answer).length < trialsOf(whole).length || triedOf(answer).length < triedOf(whole).length
      if (fewer) expect([answer.notTried, answer.text.includes(`\n${NOT_TRIED}\n`)], said).toEqual([{ why: WHY }, true])
      if (answer.notTried) {
        met.notTried += 1
        if (trialsOf(answer).length + triedOf(answer).length > 0) met.someTried += 1
      }
      // And the text sets no figure beside another run's, of a trial or of a comparison, that the whole answer does not set there.
      for (const figure of setBeside(answer.text)) expect(whole.text, said).toContain(figure)
      if (answer.comparison?.why !== undefined) expect(answer.text, said).not.toMatch(COMPARED)
      if (answer.comparison?.why === undefined && !answer.notTried) {
        met.whole += 1
        expect(JSON.stringify(answer), said).toBe(JSON.stringify(whole))
      }
    }
    // The sweep met every way a request ends.
    for (const [way, times] of Object.entries(met)) expect(times, way).toBeGreaterThan(0)
    expect(Object.values(met).reduce((sum, times) => sum + times, 0) - met.someTried).toBeGreaterThanOrEqual(300)
  }, 240_000)
})

describe('a request of which one run meets a bound of its size', () => {
  it('says no figure of a run that ended too big beside another run or as a trial, and is whole to the byte where no bound is met: 300 seeded requests', () => {
    const next = numbersOf(2067)
    const between = (low: number, high: number): number => low + Math.floor(next() * (high - low + 1))
    const drawings = Array.from({ length: 6 }, (_, index) => lineOf(700 + index))
    const known = new Map<string, { whole: RunReport; runs: number }>()
    const met = { whole: 0, first: 0, notCompared: 0, notTried: 0, someTried: 0 }
    const outgrown = new Set<string>()
    for (let request = 0; request < 300; request++) {
      const drawing = Math.floor(next() * drawings.length)
      const asking = Math.floor(next() * ASKED.length)
      const key = `${drawing}/${asking}`
      if (!known.has(key)) {
        // One walk of the request, every run worked out whole: its end is the whole answer, its steps are the runs.
        const asked = runAnswering(drawings[drawing], ASKED[asking], NOW)
        let runs = 0
        let step = asked.next()
        while (!step.done) {
          runs += 1
          step = asked.next(asWanted(step.value, simulate(step.value.graph, step.value.scenario, step.value.options)))
        }
        known.set(key, { whole: step.value, runs })
      }
      const { whole, runs } = known.get(key)!
      // One bound of the engine, small or out of reach, at one run of the request.
      const limits = [{ items: between(50, 3000) }, { spans: between(200, 20_000) }, { events: between(500, 60_000) }, { alive: between(5, 400) }][between(0, 3)]
      const { answer, cut } = underBounds(drawings[drawing], ASKED[asking], between(0, runs - 1), limits)
      const said = `request ${request} (${key}, ${JSON.stringify(limits)})`
      for (const run of cut) outgrown.add(run.outgrew ?? '')
      if (cut.length === 0) {
        met.whole += 1
        expect(JSON.stringify(answer), said).toBe(JSON.stringify(whole))
        continue
      }
      if (answer.stopped === 'tooBig') {
        // The first run met the bound: it says so itself, nothing is set beside it and nothing tried on it.
        met.first += 1
        expect(Object.keys(limits), said).toContain(answer.outgrew)
        if (answer.comparison) expect([answer.comparison.rows, answer.comparison.why?.startsWith('This run stopped at its limit of ')], said).toEqual([[], true])
        expect([trialsOf(answer), triedOf(answer)], said).toEqual([[], []])
        expect(setBeside(answer.text), said).toEqual([])
        continue
      }
      expect([answer.stopped, answer.totals, answer.headline], said).toEqual([whole.stopped, whole.totals, whole.headline])
      // A comparison is the whole answer's, or it has no row and says which run stopped at what.
      if (answer.comparison?.why === undefined) expect(answer.comparison, said).toEqual(whole.comparison)
      else {
        met.notCompared += 1
        expect(answer.comparison.rows, said).toEqual([])
        expect(answer.comparison.why, said).toMatch(/^The run it would be set beside stopped at its limit of [\d,]+ [a-z ]+\.$/)
        expect(answer.text, said).toContain(`\nNot compared: the run it would be set beside stopped at its limit of `)
        expect(answer.text, said).not.toMatch(COMPARED)
      }
      // Every trial and every what-if tried is a row of the whole answer; where one is missing the answer says so.
      for (const row of trialsOf(answer)) expect(whole.trials, said).toContainEqual(row)
      for (const row of triedOf(answer)) expect([...trialsOf(whole), ...triedOf(whole)], said).toContainEqual(row)
      const fewer = trialsOf(answer).length < trialsOf(whole).length || triedOf(answer).length < triedOf(whole).length
      if (fewer) expect(answer.notTried, said).toBeDefined()
      if (answer.notTried) {
        met.notTried += 1
        expect(answer.notTried.why, said).toMatch(/^(A run of what would be tried|The run it would be set beside) stopped at its limit of [\d,]+ [a-z ]+\.$/)
        expect(answer.text, said).toContain(`\nNot tried: ${answer.notTried.why.charAt(0).toLowerCase()}${answer.notTried.why.slice(1)}\n`)
        if (trialsOf(answer).length + triedOf(answer).length > 0) met.someTried += 1
      }
      // And the text sets no figure beside another run's, and moves no bottleneck, that the whole answer does not.
      for (const figure of setBeside(answer.text)) expect(whole.text, said).toContain(figure)
    }
    // The sweep met every way a request ends, and more than one bound.
    for (const [way, times] of Object.entries(met)) expect(times, way).toBeGreaterThan(0)
    expect(outgrown.size).toBeGreaterThanOrEqual(3)
    // Measured: 40.8 s alone on 27 December 2026; 125 s beside other runs at a load of 116 on 26 December 2026.
  }, roomFor(125))
})
