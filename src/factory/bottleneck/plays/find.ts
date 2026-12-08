import type { ScenarioChange, StationId } from '../../../model/types'
import type { Station } from '../../engine'
import { expand, offerOf } from '../../simulate'
import { formatCount } from '../../words'
import { proofAsks } from '../proof'
import type { Play, PlayContext } from '../types'
import { holdsExactly, no, noneWords, onItsOwn, playOfRow, soAlready, whatIfOfRow } from './most'
import type { Answer } from './most'
import { bottleneckOf, inForceAt, nameOf, nobodySet, PACE_FIELDS, refOf } from './reads'
import { callWaitsWords } from '../../words/callWaits'

/*
 * The things to try under "1 Find it" (ai-factory-toc.md, T5.1 to T5.3): plays 1 and 2 of T5.3's table, in its
 * order. "What holds the factory back?": the only test of a bottleneck is a trial, and a factory that finishes
 * what arrives shows none until it is given more.
 *
 * A play is one function: it answers an offer, or the reason it does not fit, in a sentence. What every play
 * reads the same way is `./reads.ts`'s; the trials are `../proof.ts`' (`proofAsks`), which this file only puts
 * into words, so that the sentence never names a trial that is not made.
 */

/* ----------------------------------------------------------------------------- 1 prove */

/** How many trials "Prove it" makes on the stage, one after the other (T5.5): the first of those `proofAsks` lists. */
const TRIALS = 3

/** What a trial of the bottleneck's own lever tries, by the play it is (T5.5); every other trial is more at once. */
const LEVERS: Readonly<Record<string, string>> = { allHours: 'works all hours', letGo: callWaitsWords(true), sooner: 'the timer at an hour' }

/** What one trial tries, in words: its lever, or how many more at once on top of the number in force. */
function trialWords(ctx: PlayContext, ask: { changes: readonly ScenarioChange[]; play: string | null }): string {
  if (ask.play !== null && Object.hasOwn(LEVERS, ask.play)) return LEVERS[ask.play]
  for (const change of ask.changes) {
    const to = (change.set as { workers?: unknown }).workers
    if ('concept' in change.target || typeof to !== 'number') continue
    const now = inForceAt(ctx, change.target, 'workers')?.value
    const more = typeof now === 'number' ? Math.round(to - now) : 1
    if (more > 1) return `${formatCount(more)} more at once`
  }
  return 'one more at once'
}

/** "works all hours at Reviewers, one more at once there, and one more at once at Coding agents": a trial at the shape of the one before it is "there". */
function trialsWords(ctx: PlayContext, asks: ReadonlyArray<{ at: StationId; changes: readonly ScenarioChange[]; play: string | null }>): string {
  const parts = asks.map((ask, index) => `${trialWords(ctx, ask)} ${index > 0 && asks[index - 1].at === ask.at ? 'there' : `at ${nameOf(ctx.graph, ask.at)}`}`)
  if (parts.length <= 2) return parts.join(' and ')
  return `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`
}

/**
 * 1 Prove it. C is named and a trial of it is still to be made: the first three trials of `proofAsks` (the
 * bottleneck's own lever, one more at once there, one more at once at the second line), of which one at least
 * has no row in what was tried on this ground (the lever's row is its what-if's: by its `play`, or by holding
 * exactly its changes). It carries no change of its own: its button makes those trials,
 * one after the other (the view's `bottleneck.prove`; `prove` on a run request). `usual`: nobody set the
 * bottleneck's at once, takes and hours (what `Constraint.usual` says of it, read here from the document, as
 * every play reads it: nothing stored on the shape, nothing changed by the scenario or the what-if).
 */
function prove(ctx: PlayContext): Answer {
  const c = bottleneckOf(ctx)
  if (!c) return no(noneWords(ctx))
  // With the run's own numbers at each shape, so that the trials named here are the ones the proof makes: the busiest first.
  const asks = proofAsks(ctx.constraint, ctx.graph, ctx.scenario, ctx.whatIf, ctx.run.stations).slice(0, TRIALS)
  if (asks.length === 0) return no('No number here can be raised for a trial.')
  // A trial of the bottleneck's own lever is that play's what-if: one a Try marked with its `play`, or one that
  // holds exactly the trial's changes (T5.4; Simulate's own Try makes such a what-if with no mark, and the proof
  // uses it as it is). The others are rows of "Trials", by their names.
  const made = (ask: (typeof asks)[number]): boolean =>
    ctx.tried.some((row) => {
      if (row.before !== null || row.totals === null) return false
      if (ask.play === null) return row.trial && row.name === ask.name
      return playOfRow(ctx, row) === ask.play || holdsExactly(whatIfOfRow(ctx, row)?.changes ?? [], ask.changes)
    })
  if (asks.every(made)) return no('Already tried: the trials stand under Tried.')
  return {
    why: `The only test is a trial: ${trialsWords(ctx, asks)}.`,
    watch: 'More at the bottleneck gets more done; more anywhere else does not. Where both gain, each holds back its own way through.',
    usual: nobodySet(ctx, [c], PACE_FIELDS),
    at: refOf(c),
    makes: 'whatIf',
    button: 'Prove it',
  }
}

/* ------------------------------------------------------------------------------ 2 push */

/** The row of the ready-made changes that sends twice the work (10.6). */
const TWICE = 'factory.twice'

/**
 * 2 Send more work until it no longer keeps up. Nothing limits what gets done (`Constraint.limits` is not `'done'`), and a
 * source sends: "Twice the work", from the number in force, so that a second push doubles again. Where it changes
 * nothing the ready-made change says why in its own words (a scenario that only lists its work, no source).
 * `usual`: nobody set how often the sources send.
 */
function push(ctx: PlayContext): Answer {
  const { graph, constraint } = ctx
  if (constraint.limits === 'done') return no('This factory does not finish what arrives as it is.')
  const context = { scenario: ctx.scenario, whatIf: ctx.whatIf }
  const changes = expand(TWICE, graph, [], context)
  const first = changes[0]?.target
  if (!first || !('node' in first)) return no(offerOf(TWICE, graph, [], context)?.unfit ?? 'No source here sends work by itself.')
  const sources: Station[] = []
  for (const change of changes) {
    const target = change.target
    if (!('node' in target)) continue
    for (const station of graph.stations.values()) if (station.nodeId === target.node && station.diagram === (target.diagram ?? null)) sources.push(station)
  }
  // That it finishes what arrives is said only where the rule says so (row 6 of T4.1), never of a run it does not know.
  const finishes = constraint.none === 'keepsUp' ? 'This factory finishes what arrives. ' : ''
  return {
    why: `${finishes}Twice the work shows which shape fills first.`,
    watch: 'A what-if cannot change what a scenario lists: change how many under Load.',
    usual: nobodySet(ctx, sources, ['every']),
    at: first,
    makes: 'whatIf',
    button: 'Try: twice the work',
    changes,
  }
}

/* -------------------------------------------------------------------------- the list */

const play = (id: string, name: string, offer: (ctx: PlayContext) => Answer): Play => Object.freeze({ id, of: 1 as const, name, offer: (ctx: PlayContext) => soAlready(ctx, id, onItsOwn(ctx, offer(ctx))) })

/** What the second thing to try is called, in the tab, in the list of things to try and on the card (one act, said as “Double the work that arrives” says it). */
export const PUSH_NAME = 'Send more work until it no longer keeps up'

/** The things to try under "1 Find it": plays 1 and 2 of T5.3, in its order. `../plays.ts` gathers the five lists into `PLAYS`. */
export const FIND: readonly Play[] = Object.freeze([play('prove', 'Prove it', prove), play('push', PUSH_NAME, push)])
