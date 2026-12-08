import { describe, expect, it } from 'vitest'
import { loadSample } from '../../samples'
import { factoryOf } from '../../model/factory'
import type { Scenario } from '../../model/types'
import { readFactory, readRun, simulate, summarize } from '../engine'
import { verdict } from '../simulate'
import type { TriedRun } from '../waits'
import { constraintOf } from '../waits'
import { formatMoney } from '../words'
import { proofAsks } from './proof'
import { sayAfter, saySure } from './sentences'
import { bottleneckText } from './text'
import { triedRows } from './tried'

/**
 * The worked example of "Prove it" (ai-factory-toc.md, T5.5; the figures of check 10 of T12): "Review becomes the
 * bottleneck", the busy week, run 1. A seeded engine gives the same figures every time, so the table of T5.5 is
 * pinned here from the engine as it stands, with the sentences the card and the text say of it.
 *
 * Every run is the product's own: the load as drawn; the three trials "Prove it" tries first, as `proofAsks`
 * lists them (the bottleneck's own lever, one more at once there, one more at once at the second line); and the
 * example's own "Two agents at once". The trail is written as the runtime writes it (a row a whole record), and
 * the rows are read from it by `triedRows`, with the lever's what-if kept in the scenario as a Try keeps it.
 */
const doc = loadSample('review-bottleneck')
if (!doc) throw new Error('The example "Review becomes the bottleneck" is not there.')
const graph = readFactory(doc)
const week = factoryOf(doc).scenarios.find((one) => one.name === 'One pull request in a busy week')
if (!week) throw new Error('The example has no scenario "One pull request in a busy week".')

const run = simulate(graph, week)
const reader = readRun(run, graph)
const said = verdict(run, graph, reader)
const c = constraintOf(run, graph, reader, said)

/** A whole record of the load as a row of the trail: with that what-if, or with none. */
function ran(scenario: Scenario, whatIf: { id: string; name: string } | null): TriedRun {
  const record = whatIf ? simulate(graph, scenario, { whatIf: whatIf.id }) : run
  const read = whatIf ? readRun(record, graph) : reader
  return { whatIf: whatIf?.id ?? null, name: whatIf?.name ?? 'No what-if', ground: '', summary: summarize(record, whatIf?.name ?? 'No what-if', '2026-11-23T18:00:00.000Z'), constraint: constraintOf(record, graph, read, verdict(record, graph, read)) }
}

// "Prove it": the first three trials, each as a what-if of its own; the lever's stays in the scenario.
const asks = proofAsks(c, graph, week, null).slice(0, 3)
const trials = asks.map((ask, index) => ({ id: `trial-${index}`, name: ask.name, ...(ask.play === null ? {} : { play: ask.play }), changes: ask.changes }))
const trail: TriedRun[] = [ran(week, null)]
for (const trial of trials) trail.push(ran({ ...week, whatIfs: [...(week.whatIfs ?? []), trial] }, trial))
const twoAgents = (week.whatIfs ?? []).find((one) => one.name === 'Two agents at once')
if (twoAgents) trail.push(ran(week, twoAgents))
const kept: Scenario = { ...week, whatIfs: [...(week.whatIfs ?? []), ...trials.filter((trial) => 'play' in trial)] }
const rows = triedRows(kept, trail)
const row = (name: string) => rows.find((one) => one.name === name)

describe('the worked example of "Prove it" (T5.5): the busy week of "Review becomes the bottleneck", run 1', () => {
  it('names the bottleneck the table names: Reviewers, its hours first, and Coding agents as the second line', () => {
    expect(said.kind).toBe('fallsBehind')
    expect(c).toMatchObject({ none: null, kind: 'hours', limits: 'done' })
    expect([c.at, c.second].map((id) => graph.stations.get(id ?? '')?.label)).toEqual(['Reviewers', 'Coding agents'])
  })

  it('tries the bottleneck’s own lever, one more at once there, and one more at once at the second line', () => {
    expect(asks.map((ask) => [ask.name, ask.play])).toEqual([
      ['Open when work is waiting', 'allHours'],
      ['Trial: Reviewers 3 at once', null],
      ['Trial: Coding agents 7 at once', null],
    ])
  })

  it('gets done, and costs, what the table of T5.5 has', () => {
    expect(rows.filter((one) => one.totals !== null).map((one) => [one.name, one.totals?.done, formatMoney(one.totals?.cost ?? 0), one.trial])).toEqual([
      ['No what-if', 108, '$639', false],
      ['Open when work is waiting', 308, '$637.20', false],
      ['Two agents at once', 97, '$222.30', false],
      ['Trial: Reviewers 3 at once', 149, '$642.60', true],
      ['Trial: Coding agents 7 at once', 107, '$747.90', true],
    ])
    expect([run.totals.started, run.totals.open]).toEqual([704, 596])
    // The example's own what-ifs that were not run have no numbers: "not run yet in this session".
    expect(row('Six reviewers')).toMatchObject({ totals: null, constraint: null })
  })

  it('gets nothing more done with one more at once where there is room: the table’s fourth row', () => {
    // "CI pipeline: 5 at once · Merge queue: 2 at once | 108 each | $639.00 | Reviewers | still Reviewers".
    for (const [label, workers] of [
      ['CI pipeline', 5],
      ['Merge queue', 2],
    ] as const) {
      const station = [...graph.stations.values()].find((one) => one.label === label)
      if (!station) throw new Error(`The example has no shape "${label}".`)
      expect(station.workers).toBe(workers - 1)
      const more = { id: `more-${station.nodeId}`, name: `Trial: ${label} ${workers} at once`, changes: [{ target: { node: station.nodeId }, set: { workers } }] }
      const record = simulate(graph, { ...week, whatIfs: [...(week.whatIfs ?? []), more] }, { whatIf: more.id })
      const read = readRun(record, graph)
      const then = verdict(record, graph, read)
      expect([label, record.totals.done, formatMoney(record.totals.cost)]).toEqual([label, 108, '$639'])
      expect([then.kind, graph.stations.get(then.at ?? '')?.label]).toEqual(['fallsBehind', 'Reviewers'])
      expect(sayAfter(constraintOf(record, graph, read, then), c, record.totals, run.totals, graph)).toBe('Nothing more gets done: 108, was 108. The bottleneck is still Reviewers.')
    }
  })

  it('then falls behind where the table’s column says, while the bottleneck stays at Reviewers', () => {
    const behind = (whatIf: { id: string; name: string } | null): Array<string | undefined> => {
      const scenario = whatIf && !(week.whatIfs ?? []).some((one) => one.id === whatIf.id) ? { ...week, whatIfs: [...(week.whatIfs ?? []), ...trials] } : week
      const record = whatIf ? simulate(graph, scenario, { whatIf: whatIf.id }) : run
      const read = whatIf ? readRun(record, graph) : reader
      const then = verdict(record, graph, read)
      return [then.kind, then.at, constraintOf(record, graph, read, then).at ?? undefined].map((id, index) => (index === 0 ? id : graph.stations.get(id ?? '')?.label))
    }
    expect(behind(null)).toEqual(['fallsBehind', 'Reviewers', 'Reviewers'])
    // Works all hours: the line is then longest at Coding agents, and what gets done is still set at Reviewers.
    expect(behind(trials[0])).toEqual(['fallsBehind', 'Coding agents', 'Reviewers'])
    expect(behind(trials[1])).toEqual(['fallsBehind', 'Reviewers', 'Reviewers'])
    expect(behind(trials[2])).toEqual(['fallsBehind', 'Reviewers', 'Reviewers'])
    if (twoAgents) expect(behind(twoAgents)).toEqual(['fallsBehind', 'Coding agents', 'Reviewers'])
  })

  it('reads a Try of "One more at once" at Reviewers as a trial of it, alone and beside the lever’s what-if (T5.5, trial 2)', () => {
    // The what-if the text's own line makes ({"preset":"One more person","at":"Reviewers","play":"oneMore"}): named after its thing to try.
    const oneMore = { id: 'one-more', name: 'One more at once', play: 'oneMore', changes: asks[1].changes }
    const alone: Scenario = { ...week, whatIfs: [...(week.whatIfs ?? []), oneMore] }
    const tried = { ...ran(alone, oneMore), at: asks[1].at }
    expect(tried.summary.totals.done).toBe(149)
    expect(saySure(c, triedRows(alone, [trail[0], tried]), graph, alone)).toBe('Tried: one more at once here gets 149 done, was 108.')
    // With "Open when work is waiting" tried too, each by its own Try and no "Prove it": the sentence of T5.5.
    const both: Scenario = { ...week, whatIfs: [...(week.whatIfs ?? []), trials[0], oneMore] }
    expect(saySure(c, triedRows(both, [trail[0], trail[1], tried]), graph, both)).toBe('Tried: works all hours gets 308 done, one more at once here 149, was 108. The hours first.')
  })

  it('says the number of a what-if that sets only more at once at Reviewers, beside the lever’s what-if and whatever span its change carries (the engine’s R16)', () => {
    const six = (week.whatIfs ?? []).find((one) => one.name === 'Six reviewers')
    if (!six) throw new Error('The example has no what-if "Six reviewers".')
    const sixRow = { ...ran(week, six), at: asks[1].at }
    expect(sixRow.summary.totals.done).toBe(318)
    expect(saySure(c, triedRows(week, [trail[0], sixRow]), graph, week)).toBe('Tried: 6 at once here gets 318 done, was 108.')
    // Beside the lever's what-if, with no trial of one more at once here: both numbers, and nothing ranked.
    expect(saySure(c, triedRows(kept, [trail[0], trail[1], sixRow]), graph, kept)).toBe('Tried: works all hours gets 308 done, 6 at once here 318, was 108.')
    // A what-if's changes hold for the whole run: the engine does not read a "from" or an "until" there, so eight
    // reviewers "on Tuesday" is the run of eight reviewers all week, and is said so.
    const whole = { id: 'w-eight', name: 'Eight reviewers', changes: [{ target: asks[1].changes[0].target, set: { workers: 8 } }] }
    const tuesday = { id: 'w-tuesday', name: 'Eight reviewers on Tuesday', changes: [{ ...whole.changes[0], from: 86_400, until: 172_800 }] }
    const both: Scenario = { ...week, whatIfs: [...(week.whatIfs ?? []), whole, tuesday] }
    const tuesdayRow = { ...ran(both, tuesday), at: asks[1].at }
    expect([ran(both, whole).summary.totals.done, tuesdayRow.summary.totals.done]).toEqual([380, 380])
    expect(saySure(c, triedRows(both, [trail[0], tuesdayRow]), graph, both)).toBe('Tried: 8 at once here gets 380 done, was 108.')
  })

  it('says how sure in the two sentences of T5.5, with these figures', () => {
    expect(saySure(c, rows, graph)).toBe('Tried: works all hours gets 308 done, one more at once here 149, was 108. The hours first. One more at once at Coding agents gets 107 and costs $108.90 more.')
    expect(saySure(c, triedRows(week, trail.slice(0, 1)), graph)).toBe('Not tried yet.')
  })

  it('says where the bottleneck is after each, as the last column of the table has it', () => {
    const after = (name: string): string => {
      const tried = row(name)
      return tried?.totals && tried.constraint ? sayAfter(tried.constraint, c, tried.totals, run.totals, graph) : ''
    }
    expect(after('Open when work is waiting')).toBe('The bottleneck is still Reviewers: too few at once now.')
    expect(after('Trial: Reviewers 3 at once')).toBe('The bottleneck is still Reviewers.')
    expect(after('Trial: Coding agents 7 at once')).toBe('Nothing more gets done: 107, was 108. The bottleneck is still Reviewers.')
    expect(after('Two agents at once')).toBe('Less gets done: 97, was 108. The line moved to Coding agents.')
  })

  it('names the bottleneck in how sure where the first line of a what-if’s text names only where the line moved (T6: read alone)', () => {
    if (!twoAgents) throw new Error('The example has no what-if "Two agents at once".')
    const record = simulate(graph, kept, { whatIf: twoAgents.id })
    const read = readRun(record, graph)
    const text = bottleneckText(record, graph, read, verdict(record, graph, read), { doc, scenario: kept, for: 'person', trials: rows }).split('\n')
    expect(text[0]).toBe('Less gets done: 97, was 108. The line moved to Coding agents.')
    // "Here" would read as Coding agents, which the next sentence then contradicts: Reviewers is said by its name.
    expect(text[1].startsWith('Tried: works all hours at Reviewers gets 308 done, one more at once there 149, was 108. The hours first. One more at once at Coding agents gets 107 and costs $108.90 more.')).toBe(true)
    // Where the first line names the bottleneck, "here" stands.
    const lever = (kept.whatIfs ?? []).find((one) => one.play === 'allHours')
    if (!lever) throw new Error('The lever’s what-if is not in the scenario.')
    const open = simulate(graph, kept, { whatIf: lever.id })
    const openRead = readRun(open, graph)
    const openText = bottleneckText(open, graph, openRead, verdict(open, graph, openRead), { doc, scenario: kept, for: 'person', trials: rows }).split('\n')
    expect(openText[0]).toBe('The bottleneck is still Reviewers: too few at once now.')
    expect(openText[1].startsWith('Tried: works all hours gets 308 done, one more at once here 149, was 108. The hours first.')).toBe(true)
  })

  it('writes the label with one colon where the card’s sentence has one after the shape’s name (T8.1)', () => {
    const nothingFirst = (week.whatIfs ?? []).find((one) => one.name === 'Nothing goes to people first')
    if (!nothingFirst) throw new Error('The example has no what-if "Nothing goes to people first".')
    const ground: Scenario = { ...week, changes: [...(week.changes ?? []), ...nothingFirst.changes], whatIfs: (week.whatIfs ?? []).filter((one) => one.id !== nothingFirst.id) }
    const record = simulate(graph, ground)
    const read = readRun(record, graph)
    const first = bottleneckText(record, graph, read, verdict(record, graph, read), { doc, scenario: ground, for: 'person' }).split('\n')[0]
    expect(first).toMatch(/^The bottleneck: Coding agents, too few at once\. It is busy \d+% of the time and its line still grows\.$/)
  })

  it('writes the same figures into the text an agent reads and into the lines of what was tried', () => {
    const text = bottleneckText(run, graph, reader, said, { doc, scenario: kept, for: 'agent', trials: rows }).split('\n')
    expect(text[0]).toMatch(/^The bottleneck: Reviewers\. Its hours first: \d+% of the waiting for it fell outside them\.$/)
    expect(text[1].startsWith('Tried: works all hours gets 308 done, one more at once here 149, was 108. The hours first. One more at once at Coding agents gets 107 and costs $108.90 more. A second line: Coding agents, ')).toBe(true)
    expect(text[2]).toMatch(/^Worst moment: \w{3} \d\d:\d\d \([\d,]+ s in\): [\d,]+ in line at Reviewers\.$/)
    expect(text.slice(3, 8)).toEqual([
      'Tried so far:',
      '- Open when work is waiting: 308 done, was 108. The bottleneck is still Reviewers: too few at once now.',
      '- Two agents at once: 97 done, was 108. The line moved to Coding agents.',
      '- Trial: Reviewers 3 at once: 149 done, was 108. The bottleneck is still Reviewers.',
      '- Trial: Coding agents 7 at once: 107 done, was 108. The bottleneck is still Reviewers.',
    ])
  })
})
