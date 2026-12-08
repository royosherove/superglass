import { describe, expect, it } from 'vitest'
import { factoryOf, hasLoad } from '../../model/factory'
import type { Scenario, WhatIf } from '../../model/types'
import { loadSample } from '../../samples'
import { readFactory, readRun, simulate, summarize } from '../engine'
import { findingsOf } from '../findings'
import { verdict } from '../simulate'
import type { TriedRun } from '../waits'
import { changedShape, constraintOf, groundOf } from '../waits'
import { NOTHING_HELD } from '../words'
import { playsFor } from './plays'
import { proofAsks } from './proof'
import { saySure } from './sentences'
import { bottleneckDocument, bottleneckText } from './text'
import { triedRows } from './tried'

/**
 * How sure the bottleneck is, on the reference's scenarios that have changes of their own ("Agent platform 2027":
 * a hundred computers and a thousand agents set by the scenario, a kill switch that closes the swarm for a while,
 * a budget that runs out). What a scenario or a what-if changes is somebody setting a number (T4.1), and the
 * trials of "Prove it" are of that ground (T5.5): every run here is the product's engine's, on the example as it
 * ships, the trials as `proofAsks` lists them and the rows as `triedRows` reads them from a trail.
 */
const doc = loadSample('agent-platform-2027')
if (!doc) throw new Error('The reference "Agent platform 2027" is not there.')
const graph = readFactory(doc)
const loads = factoryOf(doc).scenarios.filter(hasLoad)
const named = (name: string): Scenario => {
  const scenario = loads.find((one) => one.name === name)
  if (!scenario) throw new Error(`The reference has no load "${name}".`)
  return scenario
}

/** A whole record of a load, with that what-if or with none, and its row of the trail. */
function ran(scenario: Scenario, whatIf: WhatIf | null) {
  const withIt: Scenario = whatIf && !(scenario.whatIfs ?? []).some((one) => one.id === whatIf.id) ? { ...scenario, whatIfs: [...(scenario.whatIfs ?? []), whatIf] } : scenario
  const run = simulate(graph, withIt, whatIf ? { whatIf: whatIf.id } : {})
  const reader = readRun(run, graph)
  const said = verdict(run, graph, reader)
  const c = constraintOf(run, graph, reader, said)
  const at = changedShape(whatIf, graph)
  const name = whatIf?.name ?? 'No what-if'
  const row: TriedRun = { whatIf: whatIf?.id ?? null, name, ground: groundOf(scenario), summary: summarize(run, name, '2026-11-23T20:00:00.000Z'), constraint: c, ...(at === undefined ? {} : { at }) }
  return { run, reader, said, c, row }
}

/** "Prove it" as the app tries it: the first three trials, the lever's what-if kept in the scenario; then how sure. */
function proved(scenario: Scenario): { sure: string; asks: string[] } {
  const base = ran(scenario, null)
  const asks = proofAsks(base.c, graph, scenario, null, base.run.stations).slice(0, 3)
  const trail: TriedRun[] = [base.row]
  let kept = scenario
  asks.forEach((ask, index) => {
    const trial: WhatIf = { id: `trial-${index}`, name: ask.name, changes: ask.changes, ...(ask.play === null ? {} : { play: ask.play }) }
    trail.push({ ...ran(scenario, trial).row, at: ask.at })
    if (ask.play !== null) kept = { ...kept, whatIfs: [...(kept.whatIfs ?? []), trial] }
  })
  return { sure: saySure(base.c, triedRows(kept, trail), graph, scenario), asks: asks.map((ask) => ask.name) }
}

const USUAL = /Read from usual numbers: nobody set [^.]*\./

describe('"Read from usual numbers" where the scenario or the what-if sets the shape (T4.1)', () => {
  it('says it in the text exactly where the card says it, on every load of the reference with each what-if', () => {
    const said: string[] = []
    for (const scenario of loads) {
      for (const whatIf of [null, ...(scenario.whatIfs ?? [])]) {
        const { run, reader, said: v, c } = ran(scenario, whatIf)
        if (c.at === null) continue
        const text = USUAL.exec(bottleneckText(run, graph, reader, v, { doc, scenario, for: 'person' }))?.[0] ?? null
        const card = USUAL.exec(saySure(c, [], graph))?.[0] ?? null
        expect([scenario.name, whatIf?.name ?? 'No what-if', text]).toEqual([scenario.name, whatIf?.name ?? 'No what-if', card])
        if (whatIf === null) said.push(`${scenario.name}: ${text ?? 'not said'}`)
      }
    }
    // The scenario sets Cloud computers to a hundred machines, and closes Swarm for twenty minutes: somebody set them.
    expect(said).toContain('A thousand agents on a hundred computers: not said')
    expect(said).toContain('A kill switch stops the swarm: not said')
    // Reviewer has its outcomes drawn and its at once, takes and hours as its concept has them.
    expect(said).toContain("Every email, then in batches: Read from usual numbers: nobody set Reviewer's at once, takes or hours.")
    expect(said).toContain("Month-end close: Read from usual numbers: nobody set Wait for documents' at once, takes or hours.")
  })

  it('does not say it of a shape the what-if on the stage sets', () => {
    const scenario = named('A thousand agents on a hundred computers')
    const sixteen = (scenario.whatIfs ?? []).find((one) => one.name === 'Sixteen agents')
    if (!sixteen) throw new Error('The scenario has no what-if "Sixteen agents".')
    const { run, reader, said, c } = ran(scenario, sixteen)
    expect(graph.stations.get(c.at ?? '')?.label).toBe('Swarm')
    expect(bottleneckText(run, graph, reader, said, { doc, scenario, for: 'person' })).not.toMatch(USUAL)
  })
})

describe('how sure after "Prove it" on a ground with changes of its own (T5.5)', () => {
  it('says the trial of one more at once at Swarm, whose hours are open as drawn and closed by the kill switch', () => {
    const { sure, asks } = proved(named('A kill switch stops the swarm'))
    // Its kind is its hours, and "works all hours" does not apply: the first trial is the what-if of "One more at once".
    expect(asks[0]).toBe('One more at once')
    expect(sure).toMatch(/^Tried: one more at once at Swarm takes [\d.]+ (s|min|h) off the lead time: [\d.]+ (s|min|h), was [\d.]+ (s|min|h)\. Tried: nothing else in the drawing shortens it\.$/)
  })

  it('says how many more the trial added: ten machines on top of the hundred the scenario sets', () => {
    const scenario = named('A thousand agents on a hundred computers')
    const { sure } = proved(scenario)
    expect(sure).toMatch(/^Tried: 10 more at once at Cloud computers takes [\d.]+ (s|min|h) off the lead time: [\d.]+ (s|min|h), was [\d.]+ (s|min|h)\. Tried: nothing else in the drawing shortens it\.$/)
  })

  it('does not say that nothing else shortens "Month-end close" when a second reviewer does, as the browser tries it (T4.2)', () => {
    // "Prove it" in the browser: the timer's and the reviewer's trials are the example's own what-ifs, which hold
    // exactly the trials' changes, so neither row is marked as a trial; the third is taken out again.
    const scenario = named('Month-end close')
    const whatIf = (name: string): WhatIf => {
      const found = (scenario.whatIfs ?? []).find((one) => one.name === name)
      if (!found) throw new Error(`"Month-end close" has no what-if "${name}".`)
      return found
    }
    const base = ran(scenario, null)
    const explain = [...graph.stations.values()].find((one) => one.label === 'Explain exceptions')
    if (!explain) throw new Error('The reference has no shape "Explain exceptions".')
    const third: WhatIf = { id: 'trial-2', name: 'Trial: Explain exceptions 2 at once', changes: [{ target: { node: explain.nodeId }, set: { workers: 2 } }] }
    const trail: TriedRun[] = [ran(scenario, whatIf('Clients upload within the hour')).row, ran(scenario, whatIf('A second reviewer')).row, { ...ran(scenario, third).row, at: explain.id }, base.row]
    const rows = triedRows(scenario, trail)
    const second = rows.find((row) => row.name === 'A second reviewer')
    expect(second?.trial).toBe(false)
    // A second reviewer takes as much off the lead time as the timer does.
    expect(second?.totals?.leadTime?.typical ?? 0).toBeLessThan((base.run.totals.leadTime?.typical ?? 0) * 0.7)
    for (const sure of [saySure(base.c, rows, graph), saySure(base.c, rows, graph, scenario)]) {
      expect(sure).toMatch(/^Tried: .+ takes [\d.]+ (h|days?) off the lead time: [\d.]+ days?, was [\d.]+ days?\./)
      expect(sure).not.toContain('nothing else in the drawing shortens it')
    }
    // With the timer's trial and the one at Explain exceptions alone, which shortened nothing, the sentence stands.
    const without = triedRows(scenario, trail.filter((row) => row.name !== 'A second reviewer'))
    expect(saySure(base.c, without, graph, scenario)).toContain('Tried: nothing else in the drawing shortens it.')
    // And the export of that moment says it nowhere.
    expect(bottleneckText(base.run, graph, base.reader, base.said, { doc, scenario, for: 'person', plays: true, trials: rows })).not.toContain('nothing else in the drawing shortens it')
  })

  it('says "Not tried yet." of a budget until its kind’s own thing to try was tried, then what that came to', () => {
    const scenario = named('A budget runs out')
    // "Prove it" asks no trial of a budget: what can be tried of it is "A bigger budget, or a cheaper way".
    const { sure, asks } = proved(scenario)
    expect(asks).toEqual([])
    expect(sure).toBe('Not tried yet.')
    const base = ran(scenario, null)
    const before = triedRows(scenario, [base.row])
    const offered = playsFor({ run: base.run, graph, reader: base.reader, doc, scenario, whatIf: null, verdict: base.said, constraint: base.c, findings: findingsOf(base.run, graph, base.reader, { constraint: base.c }), tried: before, kept: [], adopted: null }).find(
      (row) => row.play.id === 'budget',
    )
    const changes = offered?.offer?.changes
    if (!offered || !changes) throw new Error('"A bigger budget, or a cheaper way" does not fit "A budget runs out".')
    // As a Try makes it: named after its thing to try, with its `play`.
    const whatIf: WhatIf = { id: 'w-budget', name: offered.play.name, changes, play: offered.play.id }
    const kept: Scenario = { ...scenario, whatIfs: [...(scenario.whatIfs ?? []), whatIf] }
    const tried = ran(kept, whatIf)
    expect([base.run.totals.done, tried.run.totals.done]).toEqual([6, 13])
    const rows = triedRows(kept, [base.row, tried.row])
    expect(saySure(base.c, rows, graph, kept)).toBe('Tried: "A bigger budget, or a cheaper way" gets 13 done, was 6.')
    // The text of the run with no what-if says it in the line of how sure, by the card's sentence of a rule that fails the work.
    expect(bottleneckText(base.run, graph, base.reader, base.said, { doc, scenario: kept, for: 'person', trials: rows }).split('\n').slice(0, 2)).toEqual([
      'A rule fails the work, it does not hold it: the budget of Budget.',
      'Tried: "A bigger budget, or a cheaper way" gets 13 done, was 6.',
    ])
    expect(bottleneckText(base.run, graph, base.reader, base.said, { doc, scenario, for: 'person', trials: before }).split('\n')[1]).toBe('Not tried yet.')
    // The same change in a what-if nobody marked, as Simulate's form makes it: it is that thing to try's (T5.4), so
    // the tab's row carries it, and how sure says it by its own name, on the card and in the text.
    const plain: WhatIf = { id: 'w-plain', name: 'Budget: may spend $12 in a run', changes }
    const withPlain: Scenario = { ...scenario, whatIfs: [...(scenario.whatIfs ?? []), plain] }
    const plainRows = triedRows(withPlain, [base.row, ran(withPlain, plain).row], undefined, graph)
    const onTab = playsFor({ run: base.run, graph, reader: base.reader, doc, scenario: withPlain, whatIf: null, verdict: base.said, constraint: base.c, findings: findingsOf(base.run, graph, base.reader, { constraint: base.c }), tried: plainRows, kept: [], adopted: null }).find(
      (row) => row.play.id === 'budget',
    )
    expect(onTab?.tried?.name).toBe(plain.name)
    expect(saySure(base.c, plainRows, graph, withPlain)).toBe('Tried: "Budget: may spend $12 in a run" gets 13 done, was 6.')
    expect(bottleneckText(base.run, graph, base.reader, base.said, { doc, scenario: withPlain, for: 'person', trials: plainRows }).split('\n')[1]).toBe('Tried: "Budget: may spend $12 in a run" gets 13 done, was 6.')
  })

  it('says nothing of how sure where nothing can be tried: most of the waiting is for the rest of a batch', () => {
    const scenario = named('Every email, then in batches')
    const batches = (scenario.whatIfs ?? []).find((one) => one.name === 'In batches of twenty')
    if (!batches) throw new Error('The scenario has no what-if "In batches of twenty".')
    const { run, reader, said, c } = ran(scenario, batches)
    expect([c.none, c.kind, graph.stations.get(c.at ?? '')?.label]).toEqual(['keepsUp', 'onPurpose', 'Batch'])
    // Neither a lever nor a number of its own to raise, and no thing to try is its kind's own.
    expect(proofAsks(c, graph, scenario, null)).toEqual([])
    expect(saySure(c, [], graph, scenario)).toBe('')
    // The text of that run, with no run to compare it with: the sentence, then the worst moment; never "Not tried yet.".
    const text = bottleneckText(run, graph, reader, said, { doc, scenario, for: 'person' })
    expect(text).not.toContain('Not tried yet')
    expect(text.split('\n')[1]).toMatch(/^Worst moment: /)
  })

  it('says the lever of the second of two waits on "Month-end close": works all hours at Reviewer, after the timer (T5.5)', () => {
    const { sure, asks } = proved(named('Month-end close'))
    expect(asks.slice(0, 2)).toEqual(['Ask for it sooner', 'Open when work is waiting'])
    expect(sure).toMatch(
      /^Tried: the timer at an hour at Wait for documents takes [\d.]+ h off the lead time: 1\.3 days, was 2\.2 days\. Tried: works all hours at Reviewer takes 1 day off the lead time: 1\.2 days, was 2\.2 days\. Read from usual numbers: /,
    )
  })

  it('never says "Not tried yet." after the trials, on any load of the reference', () => {
    for (const scenario of loads) {
      const { sure, asks } = proved(scenario)
      if (asks.length > 0) expect([scenario.name, sure.startsWith('Not tried yet')]).toEqual([scenario.name, false])
    }
  })
})

describe('the lead alone in the exported file "The bottleneck" (T8.2)', () => {
  const ONE_PIECE = 'One piece of work shows what holds it, not what holds the factory back.'
  /** The block of the file of a scenario's lead: the paragraph under the verdict. */
  const block = (name: string): string[] => {
    const scenario = factoryOf(doc).scenarios.find((one) => one.name === name)
    if (!scenario) throw new Error(`The reference has no scenario "${name}".`)
    const run = simulate(graph, scenario, { part: 'lead' })
    const reader = readRun(run, graph)
    return bottleneckDocument(run, graph, reader, verdict(run, graph, reader), { doc, scenario }).split('\n\n')[2].split('\n')
  }

  it('says the strip’s own sentence of a lead that nothing held, as the view’s card does', () => {
    expect(NOTHING_HELD).toBe('Nothing held this piece of work up.')
    expect(block('What people see, what the agents did')).toEqual([ONE_PIECE, NOTHING_HELD])
  })

  it('names what held a lead that waited, and never says beside it that nothing did', () => {
    const held = block('An approval that waits over a weekend')
    expect(held[0]).toBe(ONE_PIECE)
    expect(held[1]).toMatch(/^Held at Lead agent for an answer: [\d.]+ days\.$/)
    expect(held).not.toContain(NOTHING_HELD)
  })
})
