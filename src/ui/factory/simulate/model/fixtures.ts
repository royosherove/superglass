import { readFactory, readRun, simulate } from '../../../../factory/engine'
import type { FactoryGraph, RunReader } from '../../../../factory/engine'
import { batchWithInbox as batchCase, lineWithReviewer as lineCase } from '../../../../factory/engine/testcases'
import { DAY, factoryDoc, scenario as scenarioOf } from '../../../../factory/engine/testkit'
import type { ArchDocument, FactoryRun, Scenario, ScenarioChange, ScenarioClock } from '../../../../model/types'

/**
 * The two small factories the tests of the Simulate view stand on, and a way to run them
 * (docs/design/ai-factory-spec.md, 14.2 and 15.3). The factories are the engine's own fixtures
 * (src/factory/engine/testcases.ts), where every run property is spelled out on the shape, so the numbers of a
 * test do not move when the tables of defaults do. Every record a test reads is worked out by the engine from
 * one of them: none is written by hand.
 */

/**
 * "A line with a reviewer": a source, an agent that calls a model, a reviewer in office hours, an end. A ticket
 * arrives every twenty minutes, day and night (72 a day); one reviewer reads for twenty minutes, eight hours a
 * day (24 a day at most): the reviewer falls behind, a second reviewer still does (48 a day at most), and
 * nothing before the reviewer is short of anything.
 */
export function lineWithReviewer(): ArchDocument {
  const spec = lineCase()
  return factoryDoc(spec.shapes, spec.connectors, spec.inner)
}

/**
 * "A batch with a call into an inbox": an agent step that asks an inbox a reviewer serves. A mail arrives every
 * ten minutes; a filter drops two in five; the step works on four at once and, for each, asks the inbox and
 * keeps its place until the reviewer has answered. One in ten answers is "rejected", which the step has no way
 * on for.
 */
export function batchWithInbox(): ArchDocument {
  const spec = batchCase()
  return factoryDoc(spec.shapes, spec.connectors, spec.inner)
}

/**
 * Runs a document: a working week of stream from a Monday at 09:00 with luck 1 unless `scenario` says otherwise
 * (a part of a clock is enough: `{ clock: { lasts: 8 * 3600 } }`), with `changes` (a what-if's) on top of the
 * scenario's own, as the runtime runs a what-if.
 */
export function runOf(
  doc: ArchDocument,
  scenario: Partial<Omit<Scenario, 'clock'>> & { clock?: Partial<ScenarioClock> } = {},
  changes: ScenarioChange[] = [],
): { run: FactoryRun; graph: FactoryGraph; reader: RunReader; scenario: Scenario } {
  const graph = readFactory(doc)
  const { clock, ...rest } = scenario
  const ran = scenarioOf({ name: 'A working week', load: 'stream', ...rest, clock: { lasts: 5 * DAY, ...clock } })
  const run = simulate(graph, ran, changes.length > 0 ? { extra: { changes } } : {})
  return { run, graph, reader: readRun(run, graph), scenario: ran }
}
