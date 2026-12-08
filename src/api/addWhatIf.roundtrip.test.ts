import { describe, expect, it } from 'vitest'
import { bottleneckText, playsFor } from '../factory/bottleneck'
import type { Tried } from '../factory/bottleneck'
import { readFactory, readRun, simulate } from '../factory/engine'
import { findingsOf } from '../factory/findings'
import { verdict } from '../factory/simulate'
import { constraintOf } from '../factory/waits'
import { factoryOf, hasLoad } from '../model/factory'
import type { ScenarioChange } from '../model/types'
import { loadSample } from '../samples'
import { applyOps } from './ops'

/*
 * The heart of check 13 of the chapter "What work waits for, and the view Bottleneck" (ai-factory-toc.md, T12;
 * T8.1): the line a run's text gives for a thing to try is what `setScenario` takes as "addWhatIf", as it is.
 * On the loads of the examples as they ship, every such line of the text for the agent goes through the
 * operation and makes exactly that thing to try's changes, with its `play`; one that is added is marked as made
 * by an agent, and the scenario's own what-ifs are left as they were. The text is its seat's (src/factory/
 * bottleneck); what is held here is that the two fit, on records the product's engine makes.
 */

const EXAMPLES = ['review-bottleneck', 'agent-platform-2027', 'ticket-to-pull-request', 'emails-filtered', 'alarm-at-night', 'ai-software-factory']

/** A value with the keys of every object in it in one order. */
const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : value !== null && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value as Record<string, unknown>)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([key, one]) => [key, sorted(one)]),
        )
      : value
/** What a list of changes changes, and to what: without the words beside them. */
const plain = (changes: readonly ScenarioChange[]): string => JSON.stringify(sorted(changes.map((change) => ({ target: change.target, set: change.set }))))

describe('the line a run’s text gives for a thing to try', () => {
  it('goes into setScenario as "addWhatIf" as it is, on every load of the examples, and makes exactly that thing to try’s changes', () => {
    let lines = 0
    for (const id of EXAMPLES) {
      const doc = loadSample(id)
      expect(doc, id).toBeTruthy()
      if (!doc) continue
      const graph = readFactory(doc)
      for (const scenario of factoryOf(doc).scenarios) {
        if (!hasLoad(scenario)) continue
        const run = simulate(graph, scenario)
        const reader = readRun(run, graph)
        const said = verdict(run, graph, reader)
        const constraint = constraintOf(run, graph, reader, said)
        const text = bottleneckText(run, graph, reader, said, { doc, scenario, for: 'agent', plays: true })
        const tried: Tried[] = [{ whatIf: null, name: 'No what-if', play: null, by: null, totals: run.totals, constraint, before: null, trial: false }]
        const rows = playsFor({ run, graph, reader, doc, scenario, whatIf: null, verdict: said, constraint, findings: findingsOf(run, graph, reader, { constraint }), tried, kept: [], adopted: null })
        const own = scenario.whatIfs ?? []
        for (const line of text.split('\n')) {
          const from = line.indexOf(' · {')
          if (from < 0) continue
          lines += 1
          const where = `${id} / ${scenario.name}: ${line.slice(from + 3)}`
          const copied = JSON.parse(line.slice(from + 3)) as { play: string }
          const row = rows.find((one) => one.play.id === copied.play)
          expect(row?.offer?.changes, where).toBeDefined()
          const answer = applyOps(doc, [{ op: 'setScenario', scenario: scenario.id, addWhatIf: copied }])
          expect(answer.warnings, where).toEqual([])
          const after = factoryOf(answer.doc).scenarios.find((one) => one.id === scenario.id)?.whatIfs ?? []
          const added = after.filter((one) => !own.some((had) => had.id === one.id))
          // One that is added, or the scenario's own of that name, changed by its name.
          const made = added[0] ?? after.find((one) => one.name === row?.play.name)
          expect(made, where).toBeDefined()
          if (!made) continue
          expect(plain(made.changes), where).toBe(plain(row?.offer?.changes ?? []))
          expect(made.play, where).toBe(copied.play)
          if (added.length > 0) {
            // It is the agent's, it goes by the thing to try's name unless the line names it, and the person's own are as they were.
            expect(added, where).toHaveLength(1)
            expect(made.by, where).toBe('agent')
            expect(after.slice(0, own.length), where).toEqual(own)
          } else expect(after, where).toHaveLength(own.length)
        }
      }
    }
    // The examples offer something to try: a text with no line to copy would hold nothing here.
    expect(lines).toBeGreaterThan(20)
  }, 240_000)
})
