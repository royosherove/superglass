import { describe, expect, it } from 'vitest'
import type { ArchDocument, FactoryRun, RunTotals, Scenario, ScenarioChange, Seconds, StationId, WhatIf } from '../../model/types'
import type { FactoryGraph, RunReader } from '../engine'
import type { Verdict } from '../simulate'
import type { Constraint, TriedRun } from '../waits'
import * as bottleneck from './index'
import { bottleneckDocument, bottleneckText, cardSentence, gained, holdsExactly, inHand, inLineAt, PLATE_TITLES, PLAYS, playsFor, proofAsks, sayAfter, saySure, saySureNamed, shownBy, triedRows } from './index'
import type { Kept, Offer, Play, PlayContext, Tried } from './index'

/**
 * The contract of the Bottleneck view's pure half (ai-factory-toc.md, T9.2): every name, with its signature, as
 * the foundation of that chapter lays it. What each function answers once it is written is tested beside the
 * code that answers it; the tests beside the stand-ins (plays, proof, sentences, tried, text) hold the empty
 * answers.
 */

/** The signatures of T9.2: an export that takes or gives anything else does not compile. */
const SIGNATURES = {
  playsFor: playsFor satisfies (ctx: PlayContext) => Array<{ play: Play; offer: Offer | null; not: string | null; tried: Tried | null }>,
  gained: gained satisfies (now: RunTotals, was: RunTotals, limits: Constraint['limits']) => 'more' | 'same' | 'less',
  inHand: inHand satisfies (ctx: PlayContext, aside: readonly string[]) => { of: 1 | 2 | 3 | 4 | 5; play: string | null },
  // The playbook's own test of "holds exactly these changes" (T5.4), for the tab's button that names the what-if a press stages.
  holdsExactly: holdsExactly satisfies (held: readonly ScenarioChange[], changes: readonly ScenarioChange[]) => boolean,
  // `kept?`: what "Keep this change and look for the next bottleneck" kept, so that a round before is named by it.
  // `graph?`: the drawing, so that a round before is named by its changes in words.
  triedRows: triedRows satisfies (scenario: Scenario, trail: readonly TriedRun[], kept?: readonly Kept[], graph?: FactoryGraph) => Tried[],
  proofAsks: proofAsks satisfies (
    c: Constraint,
    graph: FactoryGraph,
    scenario: Scenario,
    whatIf: WhatIf | null,
  ) => Array<{ name: string; at: StationId; changes: ScenarioChange[]; play: string | null }>,
  shownBy: shownBy satisfies (c: Constraint, tried: readonly Tried[]) => { rule?: boolean; both?: StationId },
  // `scenario?`: the scenario the rows were tried on.
  saySure: saySure satisfies (c: Constraint, tried: readonly Tried[], graph: FactoryGraph, scenario?: Scenario) => string,
  // `saySure` with the bottleneck said by its name where "here" would have nothing to point at.
  saySureNamed: saySureNamed satisfies (c: Constraint, tried: readonly Tried[], graph: FactoryGraph, scenario?: Scenario) => string,
  // The card's first sentence: the push's, else `sayAfter`'s, else `sayConstraint`'s.
  cardSentence: cardSentence satisfies (given: {
    run: FactoryRun
    graph: FactoryGraph
    reader: RunReader | null
    scenario: Scenario
    whatIf: WhatIf | null
    constraint: Constraint
    was: { constraint: Constraint | null; totals: RunTotals | null } | null
    lines?: { now: number; was: number }
    tried: readonly Tried[]
  }) => string,
  // How many times the work a what-if sends, read from its own change of the load: the push's factor, for the card.
  pushFactor: bottleneck.pushFactor satisfies (graph: FactoryGraph, scenario: Scenario, whatIf: WhatIf) => number | null,
  // `lines?`: the pieces of work in line, at the end of each run, at the shape the line moved to.
  sayAfter: sayAfter satisfies (now: Constraint, was: Constraint, totals: RunTotals, wasTotals: RunTotals, graph: FactoryGraph, lines?: { now: number; was: number }) => string,
  bottleneckText: bottleneckText satisfies (
    run: FactoryRun,
    graph: FactoryGraph,
    reader: RunReader,
    verdict: Verdict,
    // `usualSaid?`: the text the block is appended to says how many shapes run on usual numbers itself.
    // `lines?`: `sayAfter`'s two counts, from whoever has both records.
    opts: { doc: ArchDocument; scenario: Scenario; for: 'agent' | 'person'; plays?: boolean; at?: Seconds | 'worst'; trials?: readonly Tried[]; usualSaid?: boolean; lines?: { now: number; was: number } },
  ) => string,
  // The one count of the pieces of work in line at a shape at a moment, for whoever hands `lines` in.
  inLineAt: inLineAt satisfies (run: FactoryRun, graph: FactoryGraph, reader: RunReader, id: StationId, time: Seconds) => number,
  bottleneckDocument: bottleneckDocument satisfies (
    run: FactoryRun,
    graph: FactoryGraph,
    reader: RunReader,
    verdict: Verdict,
    opts: { doc: ArchDocument; scenario: Scenario; trials?: readonly Tried[] },
  ) => string,
}
const TABLES: { plays: readonly Play[]; titles: Record<'bottleneck' | 'inside' | 'waiting' | 'toTry' | 'was', string> } = { plays: PLAYS, titles: PLATE_TITLES }

describe('the Bottleneck view’s pure half: the contract', () => {
  it('exports the names of T9.2 and no other', () => {
    expect(Object.keys(bottleneck).sort()).toEqual([...Object.keys(SIGNATURES), 'PLATE_TITLES', 'PLAYS', 'THE_FIVE'].sort())
    expect(Object.keys(TABLES.titles)).toEqual(['bottleneck', 'inside', 'waiting', 'toTry', 'was'])
  })
})
