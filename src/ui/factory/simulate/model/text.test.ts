import { describe, expect, it } from 'vitest'
import { readFactory, readRun, simulate } from '../../../../factory/engine'
import { factoryDoc, HOUR } from '../../../../factory/engine/testkit'
import { findingsOf } from '../../../../factory/findings'
import { constraintOf } from '../../../../factory/waits'
import type { Constraint } from '../../../../factory/waits'
import { formatCount, formatSpan, runHeadline } from '../../../../factory/words'
import { BUILT_IN_SCENARIOS, factoryOf, loadWords } from '../../../../model/factory'
import type { ScenarioChange, ScenarioCheck, ScenarioStep } from '../../../../model/types'
import { loadSample } from '../../../../samples'
import { expectations } from './expect'
import { batchWithInbox, lineWithReviewer, runOf } from './fixtures'
import { numbersNobodySet } from './numbers'
import { scorecard } from './score'
import type { Scorecard } from './score'
import { headline, resultsText, waitedMostText } from './text'
import { verdict, verdictText } from './verdict'
import type { WhatIf } from './whatIf'
import { describeChange } from './words'

/**
 * The caption of a capture (10.9, 13) and the results as text (10.9), from runs the engine made. Every number in
 * a line is read off the run, the card or the findings, but in the last describe, which writes the captions and
 * whole texts down to the figure (14.2, the second pass).
 */

const whatIf = (name: string, changes: ScenarioChange[]): WhatIf => ({ id: 'w1', name, changes })
type Ran = ReturnType<typeof runOf>

const line = lineWithReviewer()
const batch = batchWithInbox()
const week = runOf(line)

function cardOf(ran: Ran, staged: WhatIf | null = null, compared: Ran | null = null): Scorecard {
  return scorecard({
    run: ran.run,
    graph: ran.graph,
    scenario: ran.scenario,
    whatIf: staged,
    compared: compared ? { ...compared.run, name: 'No what-if' } : null,
    problems: [],
    reader: ran.reader,
  })
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1)

describe('headline: the caption of a capture carries the strip\'s headline', () => {
  it('the scenario, then the sentence the strip shows for the run, and it ends "Simulated."', () => {
    const card = cardOf(week)
    expect(headline(card)).toBe(`A working week: ${runHeadline(week.run, week.graph)}. Simulated.`)
    expect(headline(card)).toMatch(/^A working week: [\d,]+ of [\d,]+ done, .+ typical, \$[\d.,]+ each\. Simulated\.$/)
  })

  it('with a what-if: its name after "with"', () => {
    const second = whatIf('A second reviewer', [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    const now = runOf(line, {}, second.changes)
    expect(headline(cardOf(now, second, week))).toBe(`A working week, with a second reviewer: ${runHeadline(now.run, now.graph)}. Simulated.`)
    // Swapped: no what-if on the stage, the second reviewer's run beside it. The caption says nothing of the other run.
    expect(headline(cardOf(week, null, now))).toBe(headline(cardOf(week)))
    // A name that begins with the name of a shape is not put in lower case.
    const named = whatIf('Reviewer: 2 at once', second.changes)
    expect(headline(cardOf(now, named, week))).toMatch(/^A working week, with "Reviewer: 2 at once": /)
    expect(headline(cardOf(now, whatIf('No human review', second.changes), week))).toMatch(/^A working week, with no human review: /)
  })

  it('a what-if whose name is a sentence of its own stands in quotes after "with"', () => {
    const second = whatIf('A second reviewer', [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    const now = runOf(line, {}, second.changes)
    const withName = (name: string): string => headline(cardOf(now, whatIf(name, second.changes), week)).split(': ')[0]
    for (const name of ['The reviewer is away', 'The source stops', 'The agent takes a week', 'The reviewer turns everything down', 'No source sends work']) {
      expect(withName(name)).toBe(`A working week, with "${name}"`)
    }
    // Names that are a thing, however they end: said after "with" as they are.
    expect(withName('Twice the work')).toBe('A working week, with twice the work')
    expect(withName('Twice the calls')).toBe('A working week, with twice the calls')
    expect(withName('Half the people')).toBe('A working week, with half the people')
    expect(withName('A slower model')).toBe('A working week, with a slower model')
    expect(withName('  One more reviewer ')).toBe('A working week, with one more reviewer')
    expect(withName('10 times the work')).toBe('A working week, with "10 times the work"')
  })

  it('what is listed, one piece of work and a run in which nothing finished: each as the strip says it, with a small first letter', () => {
    const all = runOf(line, { name: 'Twelve at once', load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 12 }], clock: { lasts: 0 } })
    expect(headline(cardOf(all))).toBe(`Twelve at once: ${runHeadline(all.run, all.graph)}. Simulated.`)
    expect(headline(cardOf(all))).toMatch(/^Twelve at once: 12 of 12 done in .+\. Simulated\.$/)

    const one = runOf(line, { name: 'One piece of work', load: 'one', clock: { lasts: 0 } })
    expect(runHeadline(one.run, one.graph)).toMatch(/^Done in /)
    expect(headline(cardOf(one))).toBe(`One piece of work: ${lowerFirst(runHeadline(one.run, one.graph))}. Simulated.`)
    expect(headline(cardOf(one))).toMatch(/^One piece of work: done in .+\. Simulated\.$/)

    const slow = runOf(line, { clock: { lasts: 8 * HOUR }, changes: [{ target: { node: 'agent' }, set: { takes: 10 * HOUR, varies: 0 } }] })
    expect(headline(cardOf(slow))).toBe(`A working week: ${lowerFirst(runHeadline(slow.run, slow.graph))}. Simulated.`)
    expect(headline(cardOf(slow))).toMatch(/^A working week: 0 of [\d,]+ done/)
  })

  it('says "Simulated." only when a result stands behind it', () => {
    const empty = runOf(factoryDoc([], []))
    expect(headline(cardOf(empty))).toBe('Nothing to simulate yet. Draw a factory, or open an example.')
    const zones = runOf(factoryDoc([{ id: 'z', kind: 'zone', label: 'Zone' }], []))
    expect(headline(cardOf(zones))).toBe('Nothing here takes part in a run.')
    const waiting = scorecard({ run: null, graph: week.graph, scenario: week.scenario, whatIf: null, compared: null, problems: [] })
    expect(headline(waiting)).toBe('A working week: working it out…')
    const steps: ScenarioStep[] = [{ id: 't1', hops: [], say: 'Tickets come in here.', at: { node: 'tickets' } }]
    const tour = runOf(line, { name: 'The line, part by part', load: 'one', steps, clock: { lasts: 0 } })
    expect(headline(cardOf(tour))).toBe('This scenario is a tour of the drawing: nothing travels.')
    for (const ran of [week, runOf(batch)]) expect(headline(cardOf(ran)).endsWith(' Simulated.')).toBe(true)
  })
})

describe('resultsText: the results as text, line by line as 10.9 lists them', () => {
  const letsGo = whatIf('Lets go while it asks Inbox', [{ target: { edge: 'ask' }, set: { parks: true } }])
  const expects: ScenarioCheck[] = [
    { measure: 'leadTimeSlow', is: 'under', value: HOUR },
    { measure: 'costPerDone', is: 'under', value: 100 },
  ]
  const drawn = runOf(batch, { expects })
  const now = runOf(batch, { expects }, letsGo.changes)
  const card = cardOf(now, letsGo, drawn)
  const text = resultsText(now.run, now.graph, now.reader, { was: drawn.run, whatIf: letsGo, doc: batch })
  const blocks = text.split('\n\n')
  const findings = findingsOf(now.run, now.graph, now.reader)

  it('has its blocks in the order of 10.9', () => {
    const heads = ['Scenario: ', verdictText(verdict(now.run, now.graph, now.reader, drawn.run)), 'Done: ', 'Worth a look:', 'Expected:', 'Waited most:', 'Simulated in Superglass, run 1.']
    const places = heads.map((head) => text.indexOf(head))
    expect(places.every((at) => at >= 0)).toBe(true)
    expect(places).toEqual([...places].sort((a, b) => a - b))
    expect(text).not.toMatch(/undefined|NaN|null|Infinity|\[object/)
  })

  it('first the scenario and its load, the what-if with each change in words, and what the run is compared with', () => {
    expect(blocks[0].split('\n')).toEqual([
      `Scenario: A working week, ${loadWords(batch, now.scenario)}`,
      'What if: Lets go while it asks Inbox',
      `- ${describeChange(letsGo.changes[0], now.graph)}`,
      'Compared with no what-if.',
    ])
    expect(loadWords(batch, now.scenario)).toBe('a stream for 5 days')
  })

  it('then the verdict and what changed, as the card has them', () => {
    expect(card.changed).not.toBeNull()
    expect(blocks[1]).toBe(`${verdictText(verdict(now.run, now.graph, now.reader, drawn.run))} ${card.changed}`)
  })

  it('then every row of the card with "was", and what was dropped', () => {
    const lines = blocks[2].split('\n')
    expect(lines.slice(0, card.rows.length).map((one) => one.split(':')[0])).toEqual(card.rows.map((one) => one.label))
    card.rows.forEach((one, i) => {
      expect(lines[i]).toBe(`${one.label}: ${one.value}, ${one.detail} (was ${one.was})`)
    })
    expect(lines[2]).toMatch(/^Waits most: Inbox, for Reviewer, [\d,]+ in line, .+ \(was Explain the exceptions, [\d,]+ in line\)$/)
    expect(lines.at(-1)).toBe(`${formatCount(now.run.totals.dropped)} dropped at Filter`)
    expect(lines).toHaveLength(card.rows.length + 1)
  })

  it('then the notes, and every finding in the findings\' own words: what failed is said once', () => {
    expect(blocks[3]).toBe(card.notes.join(' '))
    expect(findings.length).toBeGreaterThan(2)
    expect(blocks[4].split('\n')).toEqual(['Worth a look:', ...findings.map((one) => `- ${one.say}`)])
    // Work was rejected with no way on: the finding says so, and no line of the card's own says it again.
    expect(findings.map((one) => one.code)).toContain('endedBadly')
    expect(text).not.toContain('Failed: ')
  })

  it('then the expectations with their answers, met or not', () => {
    const expected = expectations(now.run, now.graph)
    expect(expected.map((one) => one.met)).toEqual([false, true])
    expect(blocks[5].split('\n')).toEqual(['Expected:', `- ${expected[0].say}: ${expected[0].answer} (not met)`, `- ${expected[1].say}: ${expected[1].answer} (met)`])
    expect(blocks[5]).toMatch(/\n- Lead time of the slow ones under 1 h: .+ \(not met\)\n- Cost for each one done under \$100: \$[\d.]+ \(met\)$/)
  })

  it('then the shapes that waited most, five at most, the one with most waiting first', () => {
    const waited = Object.entries(now.run.stations).filter(([, one]) => one.waited > 0).sort((a, b) => b[1].waited - a[1].waited)
    expect(waited.length).toBeGreaterThan(0)
    const lines = blocks[6].split('\n')
    expect(lines[0]).toBe('Waited most:')
    expect(lines).toHaveLength(1 + Math.min(5, waited.length))
    const [, first] = waited[0]
    expect(waited[0][0]).toBe('inbox')
    expect(lines[1]).toBe(`- Inbox: ${formatSpan(first.waited)} waited in all, the longest line ${formatCount(first.longestLine)}, the longest wait ${formatSpan(first.longestWait)}`)
    // The block has one writer, which a text that wants it alone can call.
    expect(waitedMostText(now.run, now.graph)).toBe(blocks[6])
  })

  it('and last that it is simulated, with which luck; nothing after it when somebody set a number on every shape', () => {
    expect(blocks.at(-1)).toBe('Simulated in Superglass, run 1.')
    expect(numbersNobodySet(batch, now.graph).unset).toBe(0)
    expect(blocks).toHaveLength(8)
  })

  it('lists five shapes at most where more than five had work waiting', () => {
    // Seven steps in a line, each a little slower than the one before it: a line forms at every one of them.
    const steps = ['A', 'B', 'C', 'D', 'E', 'F', 'G']
    const slower = factoryDoc(
      [
        { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task', every: 60, varies: 0 },
        ...steps.map((name, i) => ({ id: name.toLowerCase(), label: `Step ${name}`, by: 'code' as const, workers: 1, takes: 70 + 10 * i, varies: 0 })),
        { id: 'end', label: 'End', by: 'system' },
      ],
      ['src', ...steps.map((name) => name.toLowerCase()), 'end'].slice(1).map((to, i, all) => ({ id: `to-${to}`, from: i === 0 ? 'src' : all[i - 1], to })),
    )
    const ran = runOf(slower, { clock: { lasts: 8 * HOUR } })
    const waited = Object.values(ran.run.stations).filter((one) => one.waited > 0).sort((a, b) => b.waited - a.waited)
    expect(waited.length).toBeGreaterThan(5)
    const said = resultsText(ran.run, ran.graph, ran.reader).split('\n\n').find((one) => one.startsWith('Waited most:'))?.split('\n') ?? []
    expect(said).toHaveLength(6)
    expect(said.slice(1).map((one) => one.slice(one.lastIndexOf(': ') + 2).split(' waited in all')[0])).toEqual(waited.slice(0, 5).map((one) => formatSpan(one.waited)))
    // The one with most waiting leads, by name.
    const [most] = Object.entries(ran.run.stations).sort((x, y) => y[1].waited - x[1].waited)
    expect(said[1].startsWith(`- ${ran.graph.stations.get(most[0])?.label}: `)).toBe(true)
  })

  it('on the examples as they ship: never more than five shapes, the one that waited most first', () => {
    let runs = 0
    for (const id of ['review-bottleneck', 'ticket-to-pull-request', 'ai-software-factory', 'agent-platform-2027', 'emails-filtered']) {
      const sample = loadSample(id)
      if (!sample) throw new Error(`the sample ${id} is gone`)
      const graph = readFactory(sample)
      for (const scenario of [...BUILT_IN_SCENARIOS, ...factoryOf(sample).scenarios]) {
        const run = simulate(graph, scenario)
        const waited = Object.values(run.stations).filter((one) => one.waited > 0).sort((a, b) => b.waited - a.waited)
        const block = resultsText(run, graph, readRun(run, graph)).split('\n\n').find((one) => one.startsWith('Waited most:') || one === 'No work waited at any shape.')
        runs++
        // Wherever the text has the block, it is what its one writer gives: the list, or the line for none.
        if (block !== undefined) expect(waitedMostText(run, graph), `${id}, ${scenario.name}`).toBe(block)
        if (run.totals.started === 0) continue
        if (waited.length === 0) {
          expect(block, `${id}, ${scenario.name}`).toBe('No work waited at any shape.')
          continue
        }
        const said = block?.split('\n') ?? []
        expect(said, `${id}, ${scenario.name}`).toHaveLength(1 + Math.min(5, waited.length))
        expect(said[1].split(': ')[1].split(' waited in all')[0], `${id}, ${scenario.name}`).toBe(formatSpan(waited[0].waited))
      }
    }
    expect(runs).toBeGreaterThan(10)
  })

  it('without a document: no load after the scenario, and nothing about usual numbers', () => {
    const bare = resultsText(week.run, week.graph, week.reader)
    expect(bare.split('\n').slice(0, 2)).toEqual(['Scenario: A working week', 'No what-if'])
    expect(bare).not.toContain('Compared with')
    expect(bare).not.toContain('(was ')
    expect(bare.split('\n\n').at(-1)).toBe('Simulated in Superglass, run 1.')
    // No expectations in this scenario: no block for them.
    expect(bare).not.toContain('Expected:')
  })

  it('with a document: the load in words, and how many shapes run on usual numbers when any does', () => {
    expect(resultsText(week.run, week.graph, week.reader, { doc: line }).split('\n')[0]).toBe('Scenario: A working week, a stream for 5 days')
    // Somebody set a number on every shape of the fixture: nothing is said.
    expect(resultsText(week.run, week.graph, week.reader, { doc: line }).split('\n\n').at(-1)).toBe('Simulated in Superglass, run 1.')

    // The same line with one shape left to its usual numbers, then with all of them.
    const one = lineWithReviewer()
    delete one.nodes.merged.factory
    const partly = runOf(one)
    expect(resultsText(partly.run, partly.graph, partly.reader, { doc: one }).split('\n\n').at(-1)).toBe('Simulated in Superglass, run 1. 1 of 5 shapes runs on usual numbers.')
    const none = lineWithReviewer()
    for (const node of Object.values(none.nodes)) delete node.factory
    const usual = runOf(none, { clock: { seed: 3 } })
    const last = resultsText(usual.run, usual.graph, usual.reader, { doc: none }).split('\n\n').at(-1)
    expect(last).toBe('Simulated in Superglass, run 3. All 5 shapes run on usual numbers.')
  })

  it('says what "was" is: another what-if, the factory as drawn, or another run', () => {
    const second = whatIf('A second reviewer', [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    const now2 = runOf(line, {}, second.changes)
    const lineOf = (text2: string): string | undefined => text2.split('\n').find((one) => one.startsWith('Compared with'))
    expect(lineOf(resultsText(now2.run, now2.graph, now2.reader, { was: week.run, whatIf: second }))).toBe('Compared with no what-if.')
    expect(lineOf(resultsText(week.run, week.graph, week.reader, { was: now2.run }))).toBe('Compared with another run of this scenario.')
    const asDrawn = simulate(week.graph, week.scenario, { asDrawn: true })
    expect(lineOf(resultsText(week.run, week.graph, week.reader, { was: asDrawn }))).toBe('Compared with the factory as drawn.')
    // A run the engine was asked for with a what-if of the scenario carries its name.
    const named = simulate(week.graph, { ...week.scenario, whatIfs: [second] }, { whatIf: second.id })
    expect(named.whatIf).toEqual({ id: second.id, name: 'A second reviewer' })
    expect(lineOf(resultsText(week.run, week.graph, week.reader, { was: named }))).toBe('Compared with the what-if "A second reviewer".')
    // A what-if with nothing in it yet says so.
    expect(resultsText(week.run, week.graph, week.reader, { whatIf: whatIf('An empty what-if', []) }).split('\n').slice(1, 3)).toEqual(['What if: An empty what-if', '- Nothing in it yet.'])
  })

  it('with no what-if named by the caller, says the one the record was made with', () => {
    const second = whatIf('A second reviewer', [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    const tried = simulate(week.graph, { ...week.scenario, whatIfs: [second] }, { whatIf: second.id })
    expect(tried.whatIf).toEqual({ id: second.id, name: 'A second reviewer' })
    const reader = readRun(tried, week.graph)
    const head = (said: string): string[] => said.split('\n\n')[0].split('\n')
    // Left out: the record's own what-if with each change in words, and the whole text as when the caller names it.
    expect(head(resultsText(tried, week.graph, reader, { was: week.run }))).toEqual(['Scenario: A working week', 'What if: A second reviewer', `- ${describeChange(second.changes[0], week.graph)}`, 'Compared with no what-if.'])
    expect(resultsText(tried, week.graph, reader, { was: week.run, doc: line })).toBe(resultsText(tried, week.graph, reader, { was: week.run, whatIf: second, doc: line }))
    expect(resultsText(tried, week.graph, reader)).toBe(resultsText(tried, week.graph, reader, { whatIf: second }))
    // Null is the caller's word that no what-if is on the stage.
    expect(head(resultsText(tried, week.graph, reader, { whatIf: null }))).toEqual(['Scenario: A working week', 'No what-if'])
    // A record whose scenario no longer holds the what-if it names: its name, which is all the record says of it.
    const orphan = { ...tried, scenario: { ...tried.scenario, whatIfs: [] } }
    expect(head(resultsText(orphan, week.graph, readRun(orphan, week.graph), { was: week.run }))).toEqual(['Scenario: A working week', 'What if: A second reviewer', 'Compared with no what-if.'])
    // A run made with none says so.
    expect(head(resultsText(week.run, week.graph, week.reader))).toEqual(['Scenario: A working week', 'No what-if'])
  })

  it('a run of the lead alone, of a scenario that sends more, says so instead of a load it did not carry', () => {
    // The record of a lead holds the scenario narrowed to its one piece of work (4.3): what the scenario
    // sends is read from the document, where the scenario is kept under its id.
    const doc = lineWithReviewer()
    doc.factory = { ...factoryOf(doc), scenarios: [week.scenario] }
    const lead = simulate(week.graph, week.scenario, { part: 'lead' })
    expect(lead.part).toBe('lead')
    const said = resultsText(lead, week.graph, readRun(lead, week.graph), { doc }).split('\n\n')
    expect(said[0]).toBe('Scenario: A working week, its lead alone\nNo what-if')
    // Not "This scenario sends one piece of work": the strip's sentence for the lead, with its full stop.
    expect(said[1]).toBe(`${runHeadline(lead, week.graph)}.`)
    expect(said[1]).toMatch(/^Done in .+, \$[\d.]+\.$/)
    expect(said.join(' ')).not.toContain('This scenario sends one piece of work')
    expect(said[2].split('\n')[0]).toBe('Done: 1 of 1')

    // A scenario that sends its lead and nothing else: its load in words, and the card's own sentence.
    const one = runOf(line, { name: 'One ticket', load: 'one', clock: { lasts: 0 } })
    const alone = lineWithReviewer()
    alone.factory = { ...factoryOf(alone), scenarios: [one.scenario] }
    for (const run of [one.run, simulate(one.graph, one.scenario, { part: 'lead' })]) {
      const text = resultsText(run, one.graph, readRun(run, one.graph), { doc: alone }).split('\n\n')
      expect(text[0]).toBe('Scenario: One ticket, one piece of work\nNo what-if')
      expect(text[1]).toBe('This scenario sends one piece of work. There is nothing to queue.')
    }
    // A lead whose scenario the document does not hold says what ran.
    expect(resultsText(lead, week.graph, readRun(lead, week.graph), { doc: line }).split('\n')[0]).toBe('Scenario: A working week, one piece of work')
  })

  it('a card with no result says what the card says, and claims no simulation', () => {
    const steps: ScenarioStep[] = [{ id: 't1', hops: [], say: 'Tickets come in here.', at: { node: 'tickets' } }]
    const tour = runOf(line, { name: 'The line, part by part', load: 'one', steps, clock: { lasts: 0 } })
    const said = resultsText(tour.run, tour.graph, tour.reader, { doc: line })
    expect(said.split('\n\n').slice(0, 2)).toEqual(['Scenario: The line, part by part, a tour\nNo what-if', 'This scenario is a tour of the drawing: nothing travels.'])
    expect(said).not.toContain('Simulated')
    expect(said).not.toContain('Waited most')
  })

  it('on the reference, the scenario that lists its work: its load, six rows when flawed work escaped, its expectations', () => {
    const sample = loadSample('agent-platform-2027')
    if (!sample) throw new Error('the sample agent-platform-2027 is gone')
    const graph = readFactory(sample)
    const listed = factoryOf(sample).scenarios.find((one) => one.load !== 'stream' && one.starts.reduce((sum, start) => sum + (start.count ?? 1), 0) > 1)
    if (!listed) throw new Error('the reference has no scenario that lists its work')
    const run = simulate(graph, listed)
    const reader = readRun(run, graph)
    const said = resultsText(run, graph, reader, { doc: sample })
    const own = scorecard({ run, graph, scenario: listed, whatIf: null, compared: null, problems: graph.problems, reader })
    expect(said.split('\n')[0]).toBe(`Scenario: ${listed.name}, ${loadWords(sample, listed)}`)
    expect(said.split('\n')[0]).toMatch(/, [\d,]+ at once$/)
    const rows = said.split('\n\n')[2].split('\n')
    expect(rows.slice(0, own.rows.length).map((one) => one.split(':')[0])).toEqual(own.rows.map((one) => one.label))
    if (run.totals.escaped > 0) expect(rows).toContain(`Escaped: ${formatCount(run.totals.escaped)}`)
    const expected = expectations(run, graph)
    expect(expected).toHaveLength(listed.expects.length)
    for (const one of expected) expect(said).toContain(`- ${one.say}: ${one.answer}${one.met === null ? '' : one.met ? ' (met)' : ' (not met)'}`)
    expect(said.split('\n\n').at(-1)).toMatch(/^Simulated in Superglass, run \d+\.( .+ on usual numbers\.)?$/)
    expect(said).not.toMatch(/undefined|NaN|null|Infinity|\[object/)
  })
})

describe('resultsText: a row that has no number, and a card that has no result', () => {
  const rowsOf = (text: string): string => `\n${text.split('\n\n')[2]}\n`

  it('every "none" with its reason, and beside another run the reason and "was" in one pair of brackets', () => {
    const slow = runOf(line, { clock: { lasts: 8 * HOUR }, changes: [{ target: { node: 'agent' }, set: { takes: 10 * HOUR, varies: 0 } }] })
    const none = rowsOf(resultsText(slow.run, slow.graph, slow.reader))
    expect(none).toContain('\nLead time: none (nothing finished)\n')
    expect(none).toContain('\nPeople: none (nobody is asked)\n')
    expect(none).toMatch(/\nCost: none \(nothing finished, \$[\d.]+ spent\)\n/)
    const keeps = runOf(line, { changes: [{ target: { node: 'reviewer' }, set: { workers: 0, hours: 'always' } }, { target: { node: 'agent' }, set: { workers: 0 } }] })
    expect(rowsOf(resultsText(keeps.run, keeps.graph, keeps.reader))).toContain('\nWaits most: nothing waits (no wait reached a minute)\n')
    const beside = resultsText(keeps.run, keeps.graph, keeps.reader, { was: week.run })
    expect(rowsOf(beside)).toContain(`\nWaits most: nothing waits (no wait reached a minute; was Reviewer, ${formatCount(week.run.stations.reviewer.longestLine)} in line)\n`)
    expect(beside).not.toMatch(/\) \(/)
    expect(rowsOf(resultsText(slow.run, slow.graph, slow.reader, { was: week.run }))).toMatch(/\nLead time: none \(nothing finished; was [\d.]+ (days|h)\)\n/)
  })

  it('a drawing nothing takes part in says what the card says and claims no simulation', () => {
    const empty = runOf(factoryDoc([], []))
    const text = resultsText(empty.run, empty.graph, empty.reader, { doc: factoryDoc([], []) })
    expect(text.split('\n\n')).toEqual(['Scenario: A working week, a stream for 5 days\nNo what-if', 'Nothing to simulate yet. Draw a factory, or open an example.'])
    expect(text).not.toContain('Simulated')
  })

  it('the line that says a thing will not run comes before the verdict', () => {
    // A call into a shape that takes no part cannot be made: the engine says so as an error.
    const broken = factoryDoc(
      [
        { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 1200 },
        { id: 'agent', label: 'Coding agent', by: 'agent', workers: 4, takes: 300 },
        { id: 'note', label: 'Note', role: 'none' },
        { id: 'merged', label: 'Merged', by: 'system' },
      ],
      [
        { id: 'toAgent', from: 'tickets', to: 'agent' },
        { id: 'toMerged', from: 'agent', to: 'merged' },
        { id: 'bad', from: 'agent', to: 'note', role: 'call' },
      ],
    )
    const ran = runOf(broken, { clock: { lasts: 8 * HOUR } })
    const errors = ran.graph.problems.filter((one) => one.level === 'error').length
    expect(errors).toBe(1)
    const said = resultsText(ran.run, ran.graph, ran.reader).split('\n\n')[1].split('\n')
    expect(said).toEqual(['1 thing will not run. See it in Build.', verdictText(verdict(ran.run, ran.graph, ran.reader))])
  })
})

describe('resultsText with the bottleneck handed in: the findings about it follow the others (ai-factory-toc.md, T6.2)', () => {
  /** The block "Worth a look" of a text, line by line, without its heading. */
  const worthALook = (text: string): string[] => (text.split('\n\n').find((one) => one.startsWith('Worth a look:')) ?? '').split('\n').slice(1)
  const lines = (list: ReadonlyArray<{ say: string }>): string[] => list.map((one) => `- ${one.say}`)
  /** A bottleneck as T9.1 types it, written here: the tests on the fixtures do not move with the rule that names one. */
  const atReviewer = (moment: number): Constraint => ({ none: null, at: 'reviewer', seenAt: null, kind: 'hours', rule: false, limits: 'done', share: 0.5, closedShare: 0.6, also: null, second: null, room: [], moment, usual: false })

  it('on the line with a reviewer: what the one call of the findings makes with it, in its order, and nothing else of the text is another', () => {
    const constraint = atReviewer(week.run.ended)
    const others = findingsOf(week.run, week.graph, week.reader)
    const all = findingsOf(week.run, week.graph, week.reader, { constraint })
    expect(all.slice(0, others.length)).toEqual(others)
    expect(all.slice(others.length).map((one) => one.code)).toEqual(['hourWorth', 'openMoney'])

    const plain = resultsText(week.run, week.graph, week.reader, { doc: line })
    const withIt = resultsText(week.run, week.graph, week.reader, { doc: line, constraint })
    expect(worthALook(plain)).toEqual(lines(others))
    expect(worthALook(withIt)).toEqual(lines(all))
    // The two lines are all that the bottleneck adds: without them the text is the text as it always was.
    const added = new Set(lines(all.slice(others.length)))
    expect(withIt.split('\n').filter((one) => !added.has(one)).join('\n')).toBe(plain)
    expect(withIt.split('\n')).toHaveLength(plain.split('\n').length + 2)
  })

  it('with none, said as null or not said at all, the text is as it always was', () => {
    for (const ran of [week, runOf(batch), runOf(line, { load: 'one' })]) {
      const plain = resultsText(ran.run, ran.graph, ran.reader)
      expect(resultsText(ran.run, ran.graph, ran.reader, { constraint: null })).toBe(plain)
      expect(worthALook(plain)).toEqual(lines(findingsOf(ran.run, ran.graph, ran.reader)))
    }
  })

  it('beside another run and with a what-if: the findings are those of the run the text is of', () => {
    const second = whatIf('A second reviewer', [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    const now = runOf(line, {}, second.changes)
    const constraint = atReviewer(now.run.ended)
    const all = findingsOf(now.run, now.graph, now.reader, { constraint })
    expect(all.length).toBeGreaterThan(findingsOf(now.run, now.graph, now.reader).length)
    const text = resultsText(now.run, now.graph, now.reader, { was: week.run, whatIf: second, doc: line, constraint })
    expect(worthALook(text)).toEqual(lines(all))
    // Not those of the run it is compared with, whose sentences name other numbers.
    expect(lines(findingsOf(week.run, week.graph, week.reader, { constraint: atReviewer(week.run.ended) })).slice(-2)).not.toEqual(worthALook(text).slice(-2))
  })

  it('on the example as it ships, "One pull request in a busy week": the four about the bottleneck stand after the seven with it, and none without', () => {
    const review = loadSample('review-bottleneck')
    if (!review) throw new Error('the sample review-bottleneck is gone')
    const graph = readFactory(review)
    const busyWeek = factoryOf(review).scenarios.find((one) => one.name === 'One pull request in a busy week')
    if (!busyWeek) throw new Error('the scenario "One pull request in a busy week" is gone')
    const run = simulate(graph, busyWeek, { part: 'load' })
    const reader = readRun(run, graph)
    // The reading the runtime holds of a load (`useRun.constraint`): the one rule, with Simulate's verdict of the run.
    const constraint = constraintOf(run, graph, reader, verdict(run, graph, reader))
    const seven = findingsOf(run, graph, reader)
    const eleven = findingsOf(run, graph, reader, { constraint })
    expect(seven.map((one) => one.code)).toEqual(['notMet', 'notMet', 'waitsMost', 'waitsMost', 'stillOpen', 'wentRound', 'escaped'])
    expect(eleven.map((one) => one.code)).toEqual([...seven.map((one) => one.code), 'secondLine', 'hasRoom', 'hourWorth', 'openMoney'])

    const plain = resultsText(run, graph, reader, { doc: review })
    const withIt = resultsText(run, graph, reader, { doc: review, constraint })
    expect(worthALook(plain)).toEqual(lines(seven))
    expect(worthALook(withIt)).toEqual(lines(eleven))
    for (const finding of eleven.slice(seven.length)) expect(plain, finding.code).not.toContain(finding.say)
    // Each of the four names the shape T6.2's table names for this run; the words are their one writer's.
    expect(worthALook(withIt).slice(seven.length).map((one) => ['Coding agents', 'Merge queue', 'Reviewers'].filter((name) => one.includes(name)))).toEqual([['Coding agents'], ['Merge queue', 'Reviewers'], ['Reviewers'], []])
  })
})

describe('the caption and the results as text to the figure, pinned (14.2, the second pass)', () => {
  /**
   * Every other test here takes its numbers from the run it is about. These write the sentences down whole, so
   * that a change in the engine, in the findings or in the words that moves what a person copies or reads under
   * a capture shows here. The fixtures spell every run property out on the shape, and their runs are a working
   * week with run 1 unless the name says otherwise: a figure there moves only when a rule of the engine does.
   * The reference's "Month-end close" with "A second reviewer" is 10.9's own example, pinned as it ships: it
   * moves when that drawing does too. When one moves on purpose, read the difference and pin again
   * (`npx vitest run src/ui/factory/simulate/model/text.test.ts -u`).
   */
  const second = whatIf('A second reviewer', [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
  const letsGo = whatIf('Lets go while it asks Inbox', [{ target: { edge: 'ask' }, set: { parks: true } }])

  it('the caption of a capture: a stream, a what-if after "with", what is listed, one piece of work, nothing finished', () => {
    const now = runOf(line, {}, second.changes)
    const mails = runOf(batch)
    expect({
      'the line, a week': headline(cardOf(week)),
      'the line, a second reviewer': headline(cardOf(now, second, week)),
      'the line, twelve listed': headline(cardOf(runOf(line, { name: 'Twelve at once', load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 12 }], clock: { lasts: 0 } }))),
      'the line, one piece of work': headline(cardOf(runOf(line, { name: 'One piece of work', load: 'one', clock: { lasts: 0 } }))),
      'the line, an agent that takes ten hours, a day of eight': headline(cardOf(runOf(line, { name: 'A working day', clock: { lasts: 8 * HOUR }, changes: [{ target: { node: 'agent' }, set: { takes: 10 * HOUR, varies: 0 } }] }))),
      'the batch, a week': headline(cardOf(mails)),
      'the batch, the call lets go': headline(cardOf(runOf(batch, {}, letsGo.changes), letsGo, mails)),
    }).toMatchInlineSnapshot(`
      {
        "the batch, a week": "A working week: 329 of 726 done, 6.6 h typical, $0.34 each. Simulated.",
        "the batch, the call lets go": "A working week, with "Lets go while it asks Inbox": 329 of 726 done, 6.6 h typical, $0.34 each. Simulated.",
        "the line, a second reviewer": "A working week, with a second reviewer: 202 of 389 done, 22 h typical, $1.90 each. Simulated.",
        "the line, a week": "A working week: 113 of 389 done, 1.5 days typical, $3.40 each. Simulated.",
        "the line, an agent that takes ten hours, a day of eight": "A working day: 0 of 32 done, $0.36 spent. Simulated.",
        "the line, one piece of work": "One piece of work: done in 30 min, $0.99. Simulated.",
        "the line, twelve listed": "Twelve at once: 12 of 12 done in 3.9 h, $0.99 each. Simulated.",
      }
    `)
  })

  it('the results as text of the line with a reviewer, a week: with nothing to compare with', () => {
    expect(resultsText(week.run, week.graph, week.reader, { doc: line })).toMatchInlineSnapshot(`
      "Scenario: A working week, a stream for 5 days
      No what-if

      Falls behind at Reviewer: 78 a day arrive there, 23 a day leave.

      Done: 113 of 389, 23 a day
      Lead time: 1.5 days typical, 2.8 days slow
      Waits most: Reviewer, 275 in line, 3.5 days
      People: 1.7 days, 1 time for each one done
      Cost: $3.40 each, $384.15, 27.9M tokens

      276 still open at the end, the oldest for 3.5 days. Lead time counts only the 113 that finished.

      Worth a look:
      - Work stood in line at Reviewer for 3.5 days at the longest, with up to 275 waiting. 100% of all the waiting in this run was here.
      - 276 pieces of work were still in the factory when the run stopped, 275 of them at Reviewer.

      Waited most:
      - Reviewer: 623 days waited in all, the longest line 275, the longest wait 3.5 days

      Simulated in Superglass, run 1."
    `)
  })

  it('the results as text of the line with a second reviewer, beside the week: "was" on every row', () => {
    const now = runOf(line, {}, second.changes)
    expect(resultsText(now.run, now.graph, now.reader, { was: week.run, whatIf: second, doc: line })).toMatchInlineSnapshot(`
      "Scenario: A working week, a stream for 5 days
      What if: A second reviewer
      - Reviewer: 2 at once (drawn: 1)
      Compared with no what-if.

      Still falls behind at Reviewer: 78 a day arrive there, 40 a day leave. People's time 3.2 days, was 1.7 days.

      Done: 202 of 389, 40 a day (was 113)
      Lead time: 22 h typical, 1.9 days slow (was 1.5 days)
      Waits most: Reviewer, 186 in line, 2.3 days (was 275)
      People: 3.2 days, 1 time for each one done (was 1.7 days)
      Cost: $1.90 each, $384.15, 27.9M tokens (was $3.40)

      187 still open at the end, the oldest for 2.3 days. Lead time counts only the 202 that finished.

      Worth a look:
      - Work stood in line at Reviewer for 2.3 days at the longest, with up to 186 waiting. 100% of all the waiting in this run was here.
      - 187 pieces of work were still in the factory when the run stopped, 186 of them at Reviewer.

      Waited most:
      - Reviewer: 397 days waited in all, the longest line 186, the longest wait 2.3 days

      Simulated in Superglass, run 1."
    `)
  })

  it('the results as text of one piece of work: the card\'s sentence, the rows, and how the lead ended among the notes', () => {
    const one = runOf(line, { name: 'One piece of work', load: 'one', clock: { lasts: 0 } })
    expect(resultsText(one.run, one.graph, one.reader, { doc: line })).toMatchInlineSnapshot(`
      "Scenario: One piece of work, one piece of work
      No what-if

      This scenario sends one piece of work. There is nothing to queue.

      Done: 1 of 1
      Lead time: 30 min typical, 30 min slow
      Waits most: nothing waits (no wait reached a minute)
      People: 20 min, 1 time for each one done
      Cost: $0.99 each, $0.99, 72,000 tokens

      Done in 30 min.

      No work waited at any shape.

      Simulated in Superglass, run 1."
    `)
  })

  it('the results as text of the batch with an inbox whose call lets go, with two expectations: every block of 10.9', () => {
    const expects: ScenarioCheck[] = [
      { measure: 'leadTimeSlow', is: 'under', value: HOUR },
      { measure: 'costPerDone', is: 'under', value: 100 },
    ]
    const drawn = runOf(batch, { expects })
    const now = runOf(batch, { expects }, letsGo.changes)
    expect(resultsText(now.run, now.graph, now.reader, { was: drawn.run, whatIf: letsGo, doc: batch })).toMatchInlineSnapshot(`
      "Scenario: A working week, a stream for 5 days
      What if: Lets go while it asks Inbox
      - Explain the exceptions frees its place while it asks Inbox
      Compared with no what-if.

      Keeps up, with little to spare: Reviewer is busy 85% of the time. Now Inbox waits most.

      Done: 329 of 726, 66 a day (was 329)
      Lead time: 6.6 h typical, 16 h slow (was 6.6 h)
      Waits most: Inbox, for Reviewer, 64 in line, 18 h (was Explain the exceptions, 60 in line)
      People: 1.4 days, 1.1 times for each one done (was 1.4 days)
      Cost: $0.34 each, $111.60, 7.4M tokens (was $0.34)
      290 dropped at Filter

      64 still open at the end, the oldest for 17 h.

      Worth a look:
      - 43 events were rejected at Explain the exceptions. Nothing leaves Explain the exceptions for rejected, so the work stops there.
      - Expected: Lead time of the slow ones under 1 h. Lead time of the slow ones was 16 h, over 1 h.
      - Work waited in Inbox for Reviewer for 18 h at the longest, with up to 64 waiting. 100% of all the waiting in this run was here.
      - 64 pieces of work were still in the factory when the run stopped, all of them at Explain the exceptions.

      Expected:
      - Lead time of the slow ones under 1 h: 16 h (not met)
      - Cost for each one done under $100: $0.34 (met)

      Waited most:
      - Inbox: 138 days waited in all, the longest line 64, the longest wait 18 h

      Simulated in Superglass, run 1."
    `)
  })

  it('the reference, "Month-end close" with "A second reviewer": the text of 10.9, and the last line with the shapes on usual numbers', () => {
    const sample = loadSample('agent-platform-2027')
    if (!sample) throw new Error('the sample agent-platform-2027 is gone')
    const graph = readFactory(sample)
    const listed = factoryOf(sample).scenarios.find((one) => one.name === 'Month-end close')
    const own = (listed?.whatIfs ?? []).find((one) => one.name === 'A second reviewer')
    if (!listed || !own) throw new Error('the reference has no "Month-end close" with the what-if "A second reviewer"')
    const drawn = simulate(graph, listed)
    const run = simulate(graph, listed, { whatIf: own.id })
    expect(resultsText(run, graph, readRun(run, graph), { was: drawn, whatIf: own, doc: sample })).toMatchInlineSnapshot(`
      "Scenario: Month-end close, 40 at once
      What if: A second reviewer
      - Reviewer: 2 at once (drawn: 1)
      Compared with no what-if.

      All 40 done in 3 days. Lead time 1.3 days, was 2.2 days.

      Done: 40 of 40 (was 40)
      Lead time: 1.3 days typical, 2.3 days slow (was 2.2 days)
      Waits most: Inbox, for Reviewer, 17 in line, 16 h (was 24)
      People: 1 day, 1.2 times for each one done (was 1 day)
      Cost: $0.88 each, $35.29, 2.7M tokens (was $0.88)
      Escaped: 1 (was 1)

      Few pieces of work: different chances change this a good deal.

      Worth a look:
      - Work waited in Inbox for Reviewer for 16 h at the longest, with up to 17 waiting. 100% of all the waiting in this run was here.
      - 7 pieces of work went round again, from Reviewer approves back to Explain exceptions. The most laps were 3.
      - 1 flawed piece of work ended as done. Reviewer caught 4 others.

      Expected:
      - Lead time of the slow ones under 5 days: 2.3 days (met)
      - Cost for each one done under $2: $0.88 (met)
      - Escaped under 6: 1 (met)

      Waited most:
      - Inbox: 12 days waited in all, the longest line 17, the longest wait 16 h
      - Cloud computers: 15 min waited in all, the longest line 2, the longest wait 10 s
      - Wait for documents: 4.4 min waited in all, the longest line 1, the longest wait 1.8 min
      - Explain exceptions: 2.4 min waited in all, the longest line 1, the longest wait 2 min

      Simulated in Superglass, run 1. 30 of 39 shapes run on usual numbers."
    `)
  })
})
