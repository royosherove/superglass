import type { ArchDocument, EdgeRef, FactoryRun, ID, NodeRef, RunOutgrew, RunTotals, Scenario, ScenarioChange, ScenarioCheck, StationId, WhatIf } from '../../model/types'
import type { FactoryGraph, RunReader } from '../engine'
import type { RunFinding } from '../findings'
import type { Verdict } from '../simulate'
import type { Constraint } from '../waits'

/**
 * The playbook of the Bottleneck view (ai-factory-toc.md, T5 and T9.2): the types of its pure half. An entry of
 * the playbook is called a play here and in code, and "a thing to try" on screen. The contract of that chapter:
 * a name or a type here changes only through the lead.
 */

/** An entry of the playbook: one of the five, a name of six words at most, but for a name the owner worded, and one function that offers it or says why it does not fit. */
export interface Play {
  id: string
  of: 1 | 2 | 3 | 4 | 5
  name: string
  offer(ctx: PlayContext): Offer | { not: string }
}

/** What "Keep this change and look for the next bottleneck" kept: which play, for which bottleneck, and the fingerprint of the own changes it left. */
export interface Kept {
  play: string | null
  for: StationId | null
  ground: string
}

/** What a play is asked with: the run and its drawing, the scenario, what was found and what was tried. */
export interface PlayContext {
  run: FactoryRun
  graph: FactoryGraph
  reader: RunReader
  doc: ArchDocument
  scenario: Scenario
  whatIf: WhatIf | null
  verdict: Verdict
  constraint: Constraint
  findings: readonly RunFinding[]
  tried: readonly Tried[]
  /** From the view's store: what was kept. */
  kept: readonly Kept[]
  /** From the view's store: the play last made the drawing's own in this session. */
  adopted: string | null
}

/** What a play offers: why, what to watch beside the result, and what its button makes. */
export interface Offer {
  why: string
  watch: string
  usual: boolean
  at: NodeRef | EdgeRef
  makes: 'whatIf' | 'fix' | 'expectation' | 'idea'
  button: string
  changes?: ScenarioChange[]
  fix?: { code: string; at: NodeRef | EdgeRef }
  check?: ScenarioCheck
  ask?: string
}

/**
 * A row of the dock: a what-if of the file, with the numbers of its run when the trail has one. `before`: the
 * ground of an earlier round, in words. `trial`: a trial of "Prove it" that is in no file (`whatIf` is null then).
 */
export interface Tried {
  whatIf: ID | null
  name: string
  play: string | null
  by: 'agent' | null
  totals: RunTotals | null
  /** What its run outgrew, where it ended too big: its numbers say how far the working out got and are set beside no other run's. */
  outgrew?: RunOutgrew
  constraint: Constraint | null
  before: string | null
  trial: boolean
  /** The shape a trial or a tried what-if changed, where it changed exactly one: what `shownBy` reads. Absent: it does not say. */
  at?: StationId
}
