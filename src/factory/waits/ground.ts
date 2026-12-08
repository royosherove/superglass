import type { Scenario, StationId, WhatIf } from '../../model/types'
import type { FactoryGraph } from '../engine'

/*
 * The ground of a round (ai-factory-toc.md, T9.4, T3.5 and T5.6): what a run of a
 * scenario stands on beside its what-if, which is the scenario's own changes. "Keep this change and look for the next bottleneck" makes a
 * what-if's changes the scenario's own, and everything tried after that is tried on another ground. One writer:
 * the runtime's trail (`TriedRun.ground`), the view's notes of what was kept (`Kept.ground`), the reader of the
 * trail (`triedRows`) and the server's trail all call it, so that two of them never disagree on which rows are of
 * one round. Beside it, what a row of a trail says of its what-if: the one shape it changes (`changedShape`,
 * `TriedRun.at`), with one reading for the runtime's rows and the server's.
 * Pure: this file imports nothing but types.
 */

/** A value with the keys of every object in it in one order, so that two that say the same read the same. */
function inOneOrder(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(inOneOrder)
  if (typeof value !== 'object' || value === null) return value
  const said = value as Record<string, unknown>
  const ordered: Record<string, unknown> = {}
  for (const key of Object.keys(said).sort()) if (said[key] !== undefined) ordered[key] = inOneOrder(said[key])
  return ordered
}

/** What was answered for a list of changes: a scenario keeps the same list for as long as it says the same. */
const grounds = new WeakMap<object, string>()

/**
 * The fingerprint of the ground a run of a scenario stands on: `''` for a scenario with no changes of its own
 * (and so for a run as drawn), else the JSON of its own changes, in the scenario's order. A change is taken as a
 * run takes it: without its words (`say`: why a change is made changes no run, 4.8), and with the keys of every
 * object in one order, so that two scenarios that change the same things in the same order stand on one ground
 * however their files wrote them. The order of the changes is kept: a later change wins over an earlier one.
 *
 * It is text to compare, never to print: a round is said in words by whoever lists it.
 */
export function groundOf(scenario: Pick<Scenario, 'changes'>): string {
  const changes = scenario.changes
  if (!Array.isArray(changes) || changes.length === 0) return ''
  let ground = grounds.get(changes)
  if (ground === undefined) {
    ground = JSON.stringify(inOneOrder(changes.map(({ say: _say, ...change }) => change)))
    grounds.set(changes, ground)
  }
  return ground
}

/**
 * The shape a what-if changes, where it changes exactly one (`TriedRun.at`):
 * every change of it names one shape, the same one, and the drawing knows that shape as one station. None
 * (`undefined`) for no what-if and for a what-if with no change; where any change is of a connector or of every
 * shape of a concept; for changes of two shapes; for a shape that is not in the drawing; and for a shape of a
 * diagram that several shapes share, which is several stations. `graph`: the drawing the what-if was run on.
 *
 * One reading for the rows of the runtime's trail and for the server's, so that a row says the same shape
 * wherever it was made: the stage's card ("Tried: one more at once here gets 107 done, was 108.") and the
 * playbook (`shownBy`) look a row up by it.
 */
export function changedShape(whatIf: Pick<WhatIf, 'changes'> | null | undefined, graph: Pick<FactoryGraph, 'stations'>): StationId | undefined {
  const changes = whatIf?.changes
  if (!Array.isArray(changes)) return undefined
  let at: StationId | undefined
  for (const change of changes) {
    const target = change?.target
    if (!target || !('node' in target)) return undefined
    const diagram = target.diagram ?? null
    let found: StationId | undefined
    for (const station of graph.stations.values()) {
      if (station.nodeId !== target.node || (station.diagram ?? null) !== diagram) continue
      // The same shape of the same diagram twice: a diagram that several shapes share.
      if (found !== undefined) return undefined
      found = station.id
    }
    if (found === undefined || (at !== undefined && at !== found)) return undefined
    at = found
  }
  return at
}
