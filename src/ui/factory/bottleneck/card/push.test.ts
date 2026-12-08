import { describe, expect, it } from 'vitest'
import { useRun } from '../../../../factory'
import { playsFor } from '../../../../factory/bottleneck'
import type { PlayContext } from '../../../../factory/bottleneck'
import { PUSH_NAME } from '../../../../factory/bottleneck/plays/find'
import { readFactory, readRun, simulate } from '../../../../factory/engine'
import { findingsOf } from '../../../../factory/findings'
import { pushSentence, scorecard, shapeName, verdict, verdictText } from '../../../../factory/simulate'
import { constraintOf } from '../../../../factory/waits'
import { factoryOf } from '../../../../model/factory'
import type { Scenario, WhatIf } from '../../../../model/types'
import { loadSample } from '../../../../samples'
import { whatIfOfPlay } from '../session'
import { cardOf, PUSH, pushFactor, pushWords } from './model'

/*
 * "Send more work until it no longer keeps up" on the card, on the example as it ships: "A ticket
 * becomes a merged pull request", whose week of tickets the factory finishes. Nothing is watched or made to
 * answer here: the record is the engine's, the bottleneck the rule's, the offer the playbook's, and the sentence
 * Simulate's own (`pushSentence`), which the card takes and never writes again.
 */

const doc = loadSample('ticket-to-pull-request')
if (!doc) throw new Error('The example "A ticket becomes a merged pull request" is not there.')
const graph = readFactory(doc)
const week = factoryOf(doc).scenarios.find((one) => one.name === 'A ticket becomes a merged pull request')
if (!week) throw new Error('The example has no scenario "A ticket becomes a merged pull request".')

/** A whole record of the load with that what-if, with everything the card and the playbook read of it. */
function ran(scenario: Scenario, whatIf: WhatIf | null) {
  const run = simulate(graph, scenario, whatIf ? { whatIf: whatIf.id } : {})
  const reader = readRun(run, graph)
  const said = verdict(run, graph, reader)
  return { run, reader, said, constraint: constraintOf(run, graph, reader, said) }
}

const ground = ran(week, null)
const ctx: PlayContext = {
  run: ground.run,
  graph,
  reader: ground.reader,
  doc,
  scenario: week,
  whatIf: null,
  verdict: ground.said,
  constraint: ground.constraint,
  findings: findingsOf(ground.run, graph, ground.reader, { constraint: ground.constraint }),
  tried: [],
  kept: [],
  adopted: null,
}
const row = playsFor(ctx).find((one) => one.play.id === PUSH)

describe('the push on the example as it ships', () => {
  it('is offered where the factory finishes what arrives, as twice the work from the number in force', () => {
    expect(ground.said.kind).toBe('keepsUp')
    expect(ground.constraint.limits).not.toBe('done')
    expect(row?.offer).toMatchObject({ makes: 'whatIf', button: 'Try: twice the work' })
    expect(row?.offer?.changes).toHaveLength(1)
  })

  it('uses the example’s own "Twice the tickets", which is that thing’s (it carries its `play`, and holds exactly its change), and reads the factor from that what-if’s change of the load', () => {
    const own = whatIfOfPlay(week, PUSH, row?.offer?.changes)
    expect(own?.name).toBe('Twice the tickets')
    expect(own?.play).toBe(PUSH)
    // By its changes alone it would be found too (T5.4): the example's own stands in its place.
    expect(whatIfOfPlay({ ...week, whatIfs: (week.whatIfs ?? []).map(({ play: _play, ...rest }) => rest) }, PUSH, row?.offer?.changes)?.name).toBe('Twice the tickets')
    expect(pushFactor(graph, week, own!)).toBe(2)
    // Pushed again from there, the factor is read against what holds with "No what-if": four times.
    const source = own!.changes[0]
    const again: WhatIf = { id: 'again', name: PUSH_NAME, play: PUSH, changes: [{ target: source.target, set: { every: (source.set as { every: number }).every / 2 } }] }
    expect(pushFactor(graph, week, again)).toBe(4)
    // On top of a change of the scenario's own the factor is counted from that change.
    const kept: Scenario = { ...week, changes: [{ target: source.target, set: { every: (source.set as { every: number }).every } }] }
    expect(pushFactor(graph, kept, again)).toBe(2)
  })

  it('reads the push from the what-if on the stage where two carry it, else from the newest', () => {
    const own = (week.whatIfs ?? []).find((one) => one.name === 'Twice the tickets')!
    const source = own.changes[0]
    const every = (source.set as { every: number }).every
    // One made beside the example's own by a second push: four times the tickets.
    const beside: WhatIf = { id: 'beside', name: PUSH_NAME, play: PUSH, changes: [{ target: source.target, set: { every: every / 2 } }] }
    const both: Scenario = { ...week, whatIfs: [...(week.whatIfs ?? []), beside] }
    const other = (week.whatIfs ?? []).find((one) => one.play !== PUSH)!
    const read = (): [string | undefined, number | null] => {
      const found = whatIfOfPlay(both, PUSH, row?.offer?.changes)
      return [found?.name, found ? pushFactor(graph, both, found) : null]
    }
    try {
      // Neither is on the stage: the newest.
      expect(read()).toEqual([PUSH_NAME, 4])
      useRun.setState({ whatIf: own.id })
      expect(read()).toEqual(['Twice the tickets', 2])
      useRun.setState({ whatIf: beside.id })
      expect(read()).toEqual([PUSH_NAME, 4])
      // A what-if that is no push is on the stage: the newest again.
      useRun.setState({ whatIf: other.id })
      expect(read()).toEqual([PUSH_NAME, 4])
    } finally {
      useRun.setState({ whatIf: null })
    }
    // A what-if that sets a source's number twice is read by the number in force, the later one.
    expect(pushFactor(graph, week, { ...beside, changes: [source, ...beside.changes] })).toBe(4)
  })

  it('reads no factor from a what-if that pushes no source, pushes nothing, or names no one number', () => {
    const own = whatIfOfPlay(week, PUSH, row?.offer?.changes)!
    const source = own.changes[0]
    const every = (source.set as { every: number }).every
    const none: WhatIf = { id: 'none', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }
    expect(pushFactor(graph, week, none)).toBeNull()
    expect(pushFactor(graph, week, { ...own, changes: [{ target: source.target, set: { every: every * 2 } }] })).toBeNull()
    expect(pushFactor(graph, week, { ...own, changes: [{ target: source.target, set: { every: 0 } }] })).toBeNull()
    expect(pushFactor(graph, week, { ...own, changes: [{ target: { concept: 'trigger' }, set: { every } }] })).toBeNull()
    // A shape that sends nothing by itself has no "every" to compare with.
    expect(pushFactor(graph, week, { ...own, changes: [{ target: { node: 'reviewer' }, set: { every } }] })).toBeNull()
  })

  it('says on the card what the push came to, in Simulate’s own sentence, where `sayAfter`’s would stand; the verdict is not said twice', () => {
    const own = whatIfOfPlay(week, PUSH, row?.offer?.changes)!
    const pushed = ran(week, own)
    const score = scorecard({ run: pushed.run, graph, scenario: week, whatIf: own, compared: { totals: ground.run.totals, stations: ground.run.stations, name: 'No what-if' }, problems: [], reader: pushed.reader, doc })
    const above = verdictText(score.verdict)
    const said = pushWords({ run: pushed.run, graph, reader: pushed.reader, scenario: week, whatIf: own, verdict: above })
    const whole = pushSentence(pushed.run, graph, 2, pushed.reader)
    if (pushed.said.kind === 'keepsUp' || pushed.said.kind === 'littleToSpare') {
      // Twice the tickets are still finished: the sentence names the busiest shape and how busy it is.
      expect(said).toBe(whole)
      expect(said).toMatch(/^Twice the work is absorbed: the busiest shape is .+, busy \d+% of the time\.$/)
    } else {
      // Twice the tickets are too many: the verdict above says where it falls behind, and this adds what the push showed.
      expect(pushed.said.kind).toBe('fallsBehind')
      expect(whole.startsWith(verdictText(pushed.said))).toBe(true)
      expect(said).toBe('It is the first shape to fill up.')
      // Told which shape the verdict above is about, the card names it where "It" stood: the line reads on its own.
      expect(pushWords({ run: pushed.run, graph, reader: pushed.reader, scenario: week, whatIf: own, verdict: above, at: pushed.said.at })).toBe(`${shapeName(graph, pushed.said.at)} is the first shape to fill up.`)
    }
    expect(above.includes(said)).toBe(false)
    const input = { score, run: pushed.run, graph, reader: pushed.reader, scenario: week, constraint: pushed.constraint, was: { totals: ground.run.totals, constraint: ground.constraint }, whatIf: own, tried: [], hand: { of: 1 as const, play: null, offer: null } }
    // Handed to the card, it is the first sentence of part 5.
    expect(cardOf({ ...input, push: said }).bottleneck[0]).toBe(said)
    // Not handed in (another what-if, or no factor to read), the card says `sayAfter`'s sentence or the bottleneck's own, as for any what-if.
    const plain = cardOf({ ...input, push: null }).bottleneck
    expect(plain[0]).not.toBe(said)
    expect(cardOf({ ...input, push: '' }).bottleneck).toEqual(plain)
  })

  it('leaves the verdict out of the sentence where the pushed run falls behind, also when the card’s verdict begins "Still"', () => {
    const own = whatIfOfPlay(week, PUSH, row?.offer?.changes)!
    const source = own.changes[0]
    // Pushed until it gives: sixteen times the tickets.
    const far: WhatIf = { id: 'far', name: PUSH_NAME, play: PUSH, changes: [{ target: source.target, set: { every: (source.set as { every: number }).every / 8 } }] }
    const scenario: Scenario = { ...week, whatIfs: [...(week.whatIfs ?? []), far] }
    const pushed = ran(scenario, far)
    expect(pushed.said.kind).toBe('fallsBehind')
    const text = verdictText(pushed.said)
    const whole = pushSentence(pushed.run, graph, 16, pushed.reader)
    expect(whole).toBe(`${text} It is the first shape to fill up.`)
    expect(pushWords({ run: pushed.run, graph, reader: pushed.reader, scenario, whatIf: far, verdict: text })).toBe('It is the first shape to fill up.')
    expect(pushWords({ run: pushed.run, graph, reader: pushed.reader, scenario, whatIf: far, verdict: `Still f${text.slice(1)}` })).toBe('It is the first shape to fill up.')
    // The card hands in the shape the verdict is about: its name stands where "It" has lost its subject (another
    // sentence stands between the two on the card), in the verdict's own word for the shape.
    expect(pushed.said.at).toBeDefined()
    const named = `${shapeName(graph, pushed.said.at)} is the first shape to fill up.`
    expect(text).toContain(shapeName(graph, pushed.said.at))
    expect(pushWords({ run: pushed.run, graph, reader: pushed.reader, scenario, whatIf: far, verdict: text, at: pushed.said.at })).toBe(named)
    expect(pushWords({ run: pushed.run, graph, reader: pushed.reader, scenario, whatIf: far, verdict: `Still f${text.slice(1)}`, at: pushed.said.at })).toBe(named)
    // Said whole (other words above it), nothing is put in its place: "It" follows its own sentence there.
    expect(pushWords({ run: pushed.run, graph, reader: pushed.reader, scenario, whatIf: far, verdict: 'Working it out…', at: pushed.said.at })).toBe(whole)
    // With other words above it, the sentence stands whole.
    expect(pushWords({ run: pushed.run, graph, reader: pushed.reader, scenario, whatIf: far, verdict: 'Working it out…' })).toBe(whole)
  })
})
