import { describe, expect, it } from 'vitest'
import { createEdge } from '../../model/defaults'
import { BUILT_IN_SCENARIOS } from '../../model/factory'
import type { FactoryRun, RunTotals } from '../../model/types'
import { lineToFinish } from '../../samples/factory/lineToFinish'
import { MEASURES, readFactory, readRun, simulate } from '../engine'
import type { FactoryGraph, RunReader, SimulateOptions } from '../engine'
import { factoryDoc, scenario } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import { describeDifference, formatCount, formatDelta, formatMeasure } from './index'

/**
 * A difference in words (docs/design/ai-factory-spec.md, 5.4), on pairs of records the engine makes: a factory
 * before an edit and after it. Where a number is the engine's to decide, the sentence is held against the two
 * records' own totals.
 */

const MIN = 60
const DAY = 86_400

interface Made {
  graph: FactoryGraph
  run: FactoryRun
  reader: RunReader
}

function made(shapes: readonly ShapeSpec[], connectors: readonly ConnectorSpec[], told = scenario(), opts: SimulateOptions = {}): Made {
  const graph = readFactory(factoryDoc(shapes, connectors))
  const run = simulate(graph, told, opts)
  return { graph, run, reader: readRun(run, graph) }
}

/** "A line to finish": tickets, a coding agent, a pipeline that fails one time in five, a reviewer, the main branch. */
const lineShapes = (agentTakes = 10 * MIN): ShapeSpec[] => [
  { id: 'ticket', label: 'New ticket', role: 'source', by: 'system', makes: 'task', every: 20 * MIN, varies: 0 },
  { id: 'agent', label: 'Coding agent', by: 'agent', workers: 4, takes: agentTakes, varies: 0, cost: 0.9, laps: 3 },
  { id: 'ci', label: 'CI pipeline', by: 'code', workers: 4, takes: 5 * MIN, varies: 0, outcomes: { passed: 0.8, failed: 0.2 } },
  { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 2, takes: 10 * MIN, varies: 0 },
  { id: 'main', label: 'Main branch', by: 'system' },
]
const unfixed: ConnectorSpec[] = [
  { id: 'a', from: 'ticket', to: 'agent' },
  { id: 'b', from: 'agent', to: 'ci' },
  { id: 'c', from: 'ci', to: 'reviewer', on: 'passed' },
  { id: 'd', from: 'reviewer', to: 'main' },
]
/** The fix of the first row of "Worth a look": send failed work back to the coding agent. */
const fixed: ConnectorSpec[] = [...unfixed, { id: 'back', from: 'ci', to: 'agent', on: 'failed' }]
const aDay = scenario({ load: 'stream', clock: { lasts: DAY } })

describe('formatDelta: how far the second run is from the first on one measure', () => {
  it('says "+2.6 days", "−$31.50", "+2", and whether the second is the better', () => {
    expect(formatDelta('leadTime', 1 * DAY, 3.6 * DAY)).toEqual({ text: '+2.6 days', better: false })
    expect(formatDelta('cost', 100, 68.5)).toEqual({ text: '−$31.50', better: true })
    expect(formatDelta('done', 18, 20)).toEqual({ text: '+2', better: true })
    expect(formatDelta('failed', 7, 9)).toEqual({ text: '+2', better: false })
    expect(formatDelta('done', 18, 19)).toEqual({ text: '+1', better: true })
    expect(formatDelta('tokens', 1_500_000, 1_000_000)).toEqual({ text: '−500,000 tokens', better: true })
  })

  it('"better" goes by the table of measures: more is better for what was done, less for everything else', () => {
    for (const [id, info] of Object.entries(MEASURES)) {
      const up = formatDelta(info.id, 10, 20)
      expect(up.better, id).toBe(info.better === 'more')
      expect(formatDelta(info.id, 20, 10).better, id).toBe(info.better === 'less')
      expect(up.text.startsWith('+'), id).toBe(true)
      expect(formatDelta(info.id, 20, 10).text.startsWith('−'), id).toBe(true)
    }
  })

  it('says nothing of the same number, or of one that cannot be said', () => {
    expect(formatDelta('done', 18, 18)).toEqual({ text: '', better: null })
    expect(formatDelta('costPerDone', null, 2)).toEqual({ text: '', better: null })
    expect(formatDelta('costPerDone', 2, null)).toEqual({ text: '', better: null })
    expect(formatDelta('cost', Number.NaN, 2)).toEqual({ text: '', better: null })
  })

  it('says the difference of two real runs as the two say themselves', () => {
    const before = made(lineShapes(), unfixed, aDay)
    const after = made(lineShapes(), fixed, aDay)
    const delta = formatDelta('failed', before.run.totals.failed, after.run.totals.failed)
    expect(before.run.totals.failed).toBeGreaterThan(after.run.totals.failed)
    expect(delta).toEqual({ text: `−${formatCount(before.run.totals.failed - after.run.totals.failed)}`, better: true })
  })
})

describe('formatMeasure: a value of a measure as it is said, by the measure’s unit', () => {
  it('says a time, a sum of money, tokens, a share and a count', () => {
    expect(formatMeasure('leadTime', 2.1 * DAY)).toBe('2.1 days')
    expect(formatMeasure('longestWait', 90)).toBe('1.5 min')
    expect(formatMeasure('cost', 31.52)).toBe('$31.52')
    expect(formatMeasure('costPerDone', 1)).toBe('$1')
    expect(formatMeasure('tokens', 107_000)).toBe('107,000 tokens')
    expect(formatMeasure('busy', 0.826)).toBe('83%')
    expect(formatMeasure('doneShare', 1)).toBe('100%')
    expect(formatMeasure('done', 1250)).toBe('1,250')
    expect(formatMeasure('line', 339)).toBe('339')
  })

  it('has a way of saying every measure there is', () => {
    for (const id of Object.keys(MEASURES)) expect(formatMeasure(id as keyof typeof MEASURES, 12).length, id).toBeGreaterThan(0)
  })
})

describe('describeDifference: what an edit did, in one line (5.4)', () => {
  it('the pair of check 24: failed work is sent back, so "nothing ends at CI pipeline any more, was n" comes first', () => {
    const before = made(lineShapes(), unfixed, aDay)
    const after = made(lineShapes(), fixed, aDay)
    const endedAtCi = before.reader.cases().filter((one) => one.fate === 'failed' && one.at === 'ci').length
    expect(endedAtCi).toBeGreaterThan(0)
    expect(endedAtCi).toBe(before.run.totals.failed)
    expect(after.reader.cases().filter((one) => one.fate === 'failed' && one.at === 'ci')).toHaveLength(0)
    const line = describeDifference(before.run.totals, after.run.totals, { before: before.reader.cases(), after: after.reader.cases(), names: after.run.names })
    expect(line).not.toBeNull()
    // Failed went to none, which no other measure can outdo: it is the measure that changed most.
    expect(line?.startsWith(`After your change: nothing ends at CI pipeline any more, was ${endedAtCi}`), line ?? '').toBe(true)
    // Then at most two more, each beside what it was.
    const sentences = (line ?? '').replace(/^After your change: /, '').replace(/\.$/, '').split('. ')
    expect(sentences.length).toBeGreaterThanOrEqual(1)
    expect(sentences.length).toBeLessThanOrEqual(3)
    for (const sentence of sentences) expect(sentence, line ?? '').toMatch(/, was /)
    expect(line).not.toContain('failed, was')
    // What was sent back got done: more of it, said second, as the strip's headline counts it.
    expect(after.run.totals.done).toBeGreaterThan(before.run.totals.done)
    expect(sentences[1]).toBe(`${formatCount(after.run.totals.done)} done, was ${formatCount(before.run.totals.done)}`)
  })

  it('check 24 on the example as it ships: "A line to finish", a working day, failed work sent back to the agent', () => {
    const doc = lineToFinish()
    const graph = readFactory(doc)
    // The fix of the first row of "Worth a look": a hand-off for what failed, from CI pipeline back to Coding agent.
    const mended = structuredClone(doc)
    const back = createEdge({ id: 'back', source: 'n_ci', target: 'n_agent' })
    back.factory = { on: 'failed' }
    mended.edges.back = back
    const mendedGraph = readFactory(mended)
    expect(mendedGraph.links.get('back')).toMatchObject({ role: 'flow', on: 'failed' })
    // The built-in working day; should a day of the engine's luck see no build fail, a week of the same.
    const day = BUILT_IN_SCENARIOS[0]
    const endedAtCi = (run: FactoryRun, of: FactoryGraph): number => readRun(run, of).cases().filter((one) => one.fate === 'failed' && one.at === 'n_ci').length
    const told = endedAtCi(simulate(graph, day, { part: 'load' }), graph) > 0 ? day : { ...day, clock: { ...day.clock, lasts: 5 * DAY } }
    const before = simulate(graph, told, { part: 'load' })
    const after = simulate(mendedGraph, told, { part: 'load' })
    const was = endedAtCi(before, graph)
    expect(was).toBeGreaterThan(0)
    expect(endedAtCi(after, mendedGraph)).toBe(0)
    expect(after.totals.failed).toBeLessThan(before.totals.failed)
    // As the store calls it: the pieces of work of both records, and the names of both.
    const line = describeDifference(before.totals, after.totals, { before: readRun(before, graph).cases(), after: readRun(after, mendedGraph).cases(), names: { ...before.names, ...after.names } })
    expect(line?.startsWith(`After your change: nothing ends at CI pipeline any more, was ${formatCount(was)}`), line ?? '').toBe(true)
    expect((line ?? '').split(', was ').length - 1, line ?? '').toBeLessThanOrEqual(3)
    // One piece of work alone passes the pipeline first: for the lead the fix changes nothing, and nothing is said.
    const lead = simulate(graph, told, { part: 'lead' })
    const leadAfter = simulate(mendedGraph, told, { part: 'lead' })
    expect(lead.totals.failed).toBe(0)
    expect(describeDifference(lead.totals, leadAfter.totals, { before: readRun(lead, graph).cases(), after: readRun(leadAfter, mendedGraph).cases(), names: { ...lead.names, ...leadAfter.names } })).toBeNull()
  })

  it('without the pieces of work it says the same of the totals: "0 failed, was n"', () => {
    const before = made(lineShapes(), unfixed, aDay)
    const after = made(lineShapes(), fixed, aDay)
    const line = describeDifference(before.run.totals, after.run.totals)
    expect(line?.startsWith(`After your change: ${formatCount(after.run.totals.failed)} failed, was ${formatCount(before.run.totals.failed)}`), line ?? '').toBe(true)
    expect(line).not.toContain('ends at')
  })

  it('work that still fails at the shape, only less often, is said as a number', () => {
    const before = made(lineShapes(), unfixed, aDay)
    // A pipeline that fails one time in twenty: fewer end there, and some still do.
    const better = lineShapes().map((shape) => (shape.id === 'ci' ? { ...shape, outcomes: { passed: 0.95, failed: 0.05 } } : shape))
    const after = made(better, unfixed, aDay)
    expect(after.run.totals.failed).toBeGreaterThan(0)
    expect(after.run.totals.failed).toBeLessThan(before.run.totals.failed)
    const line = describeDifference(before.run.totals, after.run.totals, { before: before.reader.cases(), after: after.reader.cases(), names: after.run.names })
    expect(line).toContain(`${formatCount(after.run.totals.failed)} failed, was ${formatCount(before.run.totals.failed)}`)
    expect(line).not.toContain('ends at')
  })

  it('one piece of work whose step takes twice as long: "After your change: lead time 35 min, was 25 min"', () => {
    const before = made(lineShapes(10 * MIN), fixed, scenario(), { part: 'lead' })
    const after = made(lineShapes(20 * MIN), fixed, scenario(), { part: 'lead' })
    // The pipeline passes first for a single piece of work: 10 + 5 + 10 minutes, then 20 + 5 + 10.
    expect(describeDifference(before.run.totals, after.run.totals)).toBe('After your change: lead time 35 min, was 25 min')
    // And back: the line is of the second run against the first.
    expect(describeDifference(after.run.totals, before.run.totals)).toBe('After your change: lead time 25 min, was 35 min')
  })

  it('says the measure that changed most first, then at most two more, and one thing once', () => {
    const before = made(lineShapes(10 * MIN), fixed, scenario(), { part: 'lead' })
    // A cheaper agent that takes four times as long: the lead time changes more than the cost.
    const slow = lineShapes(40 * MIN).map((shape) => (shape.id === 'agent' ? { ...shape, cost: 0.6 } : shape))
    const after = made(slow, fixed, scenario(), { part: 'lead' })
    const line = describeDifference(before.run.totals, after.run.totals)
    expect(line).toBe('After your change: lead time 55 min, was 25 min. Cost $0.60, was $0.90.')
    // The slow lead time and the cost for each one done say the same as the two that are said: left out.
    expect(line).not.toContain('slow ones')
    expect(line).not.toContain('each one done')
  })

  it('an edit that changes no measure by more than 1% says nothing', () => {
    const before = made(lineShapes(), unfixed, aDay)
    const same = made(lineShapes(), unfixed, aDay)
    expect(describeDifference(before.run.totals, same.run.totals)).toBeNull()
    expect(describeDifference(before.run.totals, same.run.totals, { before: before.reader.cases(), after: same.reader.cases(), names: same.run.names })).toBeNull()
    // One piece of work, and a step that takes 10 min 5 s where it took 10 min: 5 seconds in 25 minutes.
    const lead = made(lineShapes(10 * MIN), fixed, scenario(), { part: 'lead' })
    const nearly = made(lineShapes(10 * MIN + 5), fixed, scenario(), { part: 'lead' })
    expect(nearly.run.totals.leadTime?.typical).toBe((lead.run.totals.leadTime?.typical ?? 0) + 5)
    expect(describeDifference(lead.run.totals, nearly.run.totals)).toBeNull()
  })

  it('a number that reads the same before and after is not said, however it is counted', () => {
    // 25 min against 25 min 20 s is more than 1% apart and both read "25 min".
    const lead = made(lineShapes(10 * MIN), fixed, scenario(), { part: 'lead' })
    const nearly = made(lineShapes(10 * MIN + 20), fixed, scenario(), { part: 'lead' })
    expect(describeDifference(lead.run.totals, nearly.run.totals)).toBeNull()
  })

  it('a measure one of the runs cannot say is left out', () => {
    const before = made(lineShapes(), unfixed, aDay)
    const none: RunTotals = { ...before.run.totals, done: 0, leadTime: null, costPerDone: null }
    const line = describeDifference(before.run.totals, none)
    expect(line).toBe(`After your change: 0 done, was ${formatCount(before.run.totals.done)}`)
  })
})
