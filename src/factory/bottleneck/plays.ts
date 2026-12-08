import type { ScenarioChange } from '../../model/types'
import { whatIfOf } from '../simulate'
import type { ConstraintKind } from '../waits'
import { ADD } from './plays/add'
import { AGAIN } from './plays/again'
import { FIND } from './plays/find'
import { holdsExactly, MOST } from './plays/most'
import { PACE } from './plays/pace'
import { groundRow, keptOn } from './plays/reads'
import { gained, proofAsks } from './proof'
import type { Offer, Play, PlayContext, Tried } from './types'

/*
 * The playbook (ai-factory-toc.md, T5.2 to T5.4, T3.3 and T9.2): the thirty things to try in the order of T5.3,
 * each asked of a run; which of them was tried; the one rule of what counts as a gain; and which of the five is
 * in hand. Pure: no React, no store. On screen an entry is "a thing to try", never "a play" (to play is the
 * playback's).
 */

/**
 * The thirty of T5.3, in its order: the five lists of ./plays, one for each of the five headings, each in the
 * file of the seat that writes it.
 */
export const PLAYS: readonly Play[] = Object.freeze([...FIND, ...MOST, ...PACE, ...ADD, ...AGAIN])

/* ---------------------------------------------------------------------- what was tried */

/** The change of a lever of "Prove it", with the thing to try whose what-if its trial is. */
type Lever = { play: string; changes: readonly ScenarioChange[] }

/**
 * What the levers of "Prove it" change on the ground the what-if on the stage is compared with: asked of the
 * bottleneck of the run with no what-if (the trail's row), so of the drawing and the scenario alone and never of
 * the run on the stage. Only for a what-if on the stage that no thing to try marked; none where the trail has no
 * such row.
 */
function leversOnGround(ctx: PlayContext): Lever[] {
  if (ctx.whatIf === null || ctx.whatIf.play !== undefined) return []
  const ground = groundRow(ctx.tried)?.constraint
  if (!ground) return []
  return proofAsks(ground, ctx.graph, ctx.scenario, null).flatMap((ask) => (ask.play === null ? [] : [{ play: ask.play, changes: ask.changes }]))
}

/**
 * T5.4: a thing to try was tried when a what-if with its `play`, or with exactly its changes, has a row in the
 * trail: a row of this ground (no `before`) that has the numbers of a run. The row a what-if of its own `play`
 * has comes before one that only holds the same changes.
 *
 * "Exactly its changes" is asked of what the thing would change on the ground the what-if was made on ("holds
 * exactly" has one writer in this folder: `holdsExactly` of `plays/most.ts`). For the what-if that is on the stage
 * that is not what it offers now (its change is in force already, or it offers the next number on top): there the
 * thing is asked what it would change with nothing on the stage, so that a what-if nobody marked does not leave
 * its place in the playbook for as long as it is looked at. And where the thing no longer fits the run on the
 * stage at all (with "works all hours" on the stage nothing waits outside the hours any more), the what-if is
 * the thing's when it holds exactly what that thing's lever changes on the ground (`levers`).
 */
function triedOf(ctx: PlayContext, play: Play, offer: Offer | null, levers: readonly Lever[]): Tried | null {
  let same: Tried | null = null
  // What it would change with "No what-if" on the stage: asked once, and only for a what-if on the stage that no thing to try marked.
  let alone: readonly ScenarioChange[] | null | undefined
  const withNothingStaged = (): readonly ScenarioChange[] | null => {
    if (alone === undefined) {
      const answer = play.offer({ ...ctx, whatIf: null })
      alone = 'not' in answer ? null : (answer.changes ?? null)
    }
    return alone
  }
  for (const row of ctx.tried) {
    if (row.before !== null || row.totals === null) continue
    if (row.play === play.id) return row
    if (row.whatIf === null) continue
    const whatIf = whatIfOf(ctx.scenario, row.whatIf)
    if (!whatIf) continue
    if (whatIf.play === play.id) return row
    if (same !== null) continue
    if (offer?.changes && holdsExactly(whatIf.changes, offer.changes)) same = row
    else if (ctx.whatIf !== null && whatIf.id === ctx.whatIf.id && whatIf.play === undefined) {
      const changes = withNothingStaged()
      if (changes && holdsExactly(whatIf.changes, changes)) same = row
      else if (levers.some((lever) => lever.play === play.id && holdsExactly(whatIf.changes, lever.changes))) same = row
    }
  }
  return same
}

/**
 * Every thing to try, in the playbook's order, with its offer for this run, or the reason it does not fit, and
 * what was tried of it. The rows of "do not fit here" come free: each has its reason.
 */
export function playsFor(ctx: PlayContext): Array<{ play: Play; offer: Offer | null; not: string | null; tried: Tried | null }> {
  const levers = leversOnGround(ctx)
  return PLAYS.map((play) => {
    const answer = play.offer(ctx)
    const offer = 'not' in answer ? null : answer
    return { play, offer, not: 'not' in answer ? answer.not : null, tried: triedOf(ctx, play, offer, levers) }
  })
}

/* ------------------------------------------------------------------------------ a gain */

// T5.4: the one rule of what counts as a gain. Its body stands in `proof.ts`, which imports none of the five
// lists, so that a thing to try may ask it without this file being read before its list is made.
export { gained }

/* ------------------------------------------------------------------- the one in hand */

/**
 * The thing to try that is a kind's own where the kind has no lever for "Prove it" to try (T5.3):
 * a budget that runs out has "A bigger budget, or a cheaper way". The kinds with a lever (its
 * hours, a place that is kept, a timer, too few at once) are tried by "Prove it"; a cap on laps, a limit on a
 * line, no way on, a batch and a run that never ends have no thing of their own.
 */
export const KINDS_OWN: Partial<Record<ConstraintKind, readonly string[]>> = { budget: ['budget'] }

/**
 * T3.3, part 6: which of the five is in hand, and the thing to try under it. 1 while no record of the load is
 * read: the lead alone, nothing arrives, a verdict the rule does not know. Where the run keeps up, "Send more work
 * until it no longer keeps up" comes first, for as long as it fits and was neither tried nor put aside (T4.2); but on a ground
 * that stands on a kept "Open when work is waiting", "Cover the closed hours" comes before it while that one fits
 * and was neither tried nor put aside (T5.6). 5 once something that was tried gained
 * (`gained`, asked with the tried run's own bottleneck, so that a worse verdict is never one). Where a bottleneck
 * is named and "Prove it" has nothing to try, the first thing to try of the bottleneck's kind that fits and was
 * neither tried nor put aside. Else the lowest of 2 to 4 with a thing to try
 * that fits and was neither tried nor put aside, so 4, which costs money, comes after 2 and 3. With nothing left
 * under 2 to 4: 5. `aside`: the ids put aside with "Not now".
 */
export function inHand(ctx: PlayContext, aside: readonly string[]): { of: 1 | 2 | 3 | 4 | 5; play: string | null } {
  const c = ctx.constraint
  if (ctx.run.part !== 'load' || (c.none !== null && c.none !== 'keepsUp')) return { of: 1, play: null }
  const rows = playsFor(ctx)
  const isOpen = (row: (typeof rows)[number]): boolean => row.offer !== null && row.tried === null && !aside.includes(row.play.id)
  const open = (of: number): string | null => rows.find((row) => row.play.of === of && isOpen(row))?.play.id ?? null
  if (c.limits !== 'done') {
    const push = rows.find((row) => row.play.id === 'push')
    if (push && isOpen(push)) {
      // On a ground that stands on a kept "works all hours", which is no plan for a person, "Cover the closed hours"
      // comes before the push (T5.6 wins over T4.2 there).
      const cover = keptOn(ctx, 'allHours') ? rows.find((row) => row.play.id === 'coverHours') : undefined
      if (cover && isOpen(cover)) return { of: cover.play.of, play: 'coverHours' }
      return { of: 1, play: 'push' }
    }
  }
  // What it is compared with: the run with no what-if on this ground.
  const ground = groundRow(ctx.tried)
  const was = ground?.totals ?? (ctx.whatIf === null ? ctx.run.totals : null)
  const limits = ground?.constraint?.limits ?? c.limits
  if (was !== null && rows.some((row) => row.tried?.totals && row.tried.whatIf !== null && gained(row.tried.totals, was, limits, row.tried.constraint) === 'more')) return { of: 5, play: open(5) }
  // "Prove it" has nothing to try here: the first thing to try of the bottleneck's kind.
  const own = c.none === null && c.kind !== null ? KINDS_OWN[c.kind] : undefined
  if (own && proofAsks(c, ctx.graph, ctx.scenario, ctx.whatIf).length === 0) {
    const first = rows.find((row) => own.includes(row.play.id) && isOpen(row))
    if (first) return { of: first.play.of, play: first.play.id }
  }
  for (const of of [2, 3, 4] as const) {
    const play = open(of)
    if (play !== null) return { of, play }
  }
  return { of: 5, play: open(5) }
}
