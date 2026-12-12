import { resolveEdgeFactory, resolveNodeFactory } from '../../model/factory'
import type { DiagramContent, EdgeItem, EdgePatch, ID, LinkRole, NodeFactory } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { LAPS } from '../advice/fixes'
import { firstNo, saysNo } from '../engine/problems'
import { formatCount, formatShare, outcomeName } from '../words'
import { handOffsBeside, onChange, relookOthers, roleChange, roleChanges, withPatch } from './connect'
import { addOutcome, gridUnit, hasShare, isOwn, tooSmallToShow, usualOfEdge } from './usual'
import { KIND_IN_A_SENTENCE } from './words'

/**
 * What makes a loop that says "While … is true" go round in a run, and what leaving "While" takes off again
 * (a loop is a connector from a shape back to itself: src/model/loopLogic.ts).
 *
 * A run reads no word of a loop. It goes round a loop that is a hand-off, for the visits that end as the outcome
 * the hand-off asks for, as often as the shape's number of laps lets it. So "While … is true" lays those three
 * with what the Design tab lays when a person sets them by hand: "This is: Hand-off" (`roleChanges`), "When"
 * (`onChange`, with a new way to end for a shape that cannot say no yet: `addOutcome`) and the shape's row
 * "Gives up after", with the number of laps that a fix gives a shape that had no limit. Leaving "While" takes
 * the hand-off off again as "Use the usual" does; what the shape was given stays, it is the shape's.
 *
 * THE CHOICE NEVER TAKES OFF OR REPLACES WHAT A PERSON SET BY HAND. A loop that a person made a call or a use,
 * or a hand-off that holds what the choice never lays (a "When" that says yes, a share, a kind of work), keeps
 * all of it: "While" lays its word there, and the laps where the shape had none. And leaving "While" takes off
 * only a hand-off that is to the letter what "While" lays. Every answer here says what was laid, what was taken
 * off and what stays, for the sentence that tells the person.
 *
 * It stands here, beside the functions it calls, so that whoever lays the choice lays the same: the app's own
 * choice "Loop" (src/ui/factory/build/loopRuns.ts) and an operation of the API that says a loop's `logic`. Both
 * ask for the changes before any is laid, and lay them one after the other in the order they are answered.
 */

/** One change of the drawing: a patch of a connector or of a shape, as the app's store takes one. */
export type LoopStep = { edge: ID; patch: EdgePatch } | { node: ID; patch: { factory: Partial<NodeFactory> } }

/** What "While … is true" did with one loop, for the sentence that says it. `shape` is the loop's shape. */
export type WhileLaid =
  | {
      /** The loop goes round in a run: it is a hand-off for the outcome `on`. */
      does: 'round'
      shape: ID
      on: string
      /** True where the loop was no hand-off before. */
      made: boolean
      /** The share of the shape's visits that end so, where the outcome is new to the shape; else null. */
      added: number | null
      /** Where the outcome is new: how many other ways to end the shape had (1 for a shape with none of its own, which ends as done), and whether none of them had a share to give, so that they were given the rest. */
      others: number
      noneHadShare: boolean
      /** Where the outcome is new, what each of the shape's other ways to end that was too small to show holds now: one unit of the grid, more than it had. Empty where there was none. */
      lifted: readonly number[]
      /** The share of the shape's visits that end as `on` with the choice laid: where it is nothing, no work comes round. */
      share: number
      /** After how many laps the shape gives up, and whether the choice set that number. */
      laps: number
      lapsLaid: boolean
      /** How many other hand-offs leave the shape for the same outcome: the loop is taken beside them. */
      beside: number
      /** What the loop stored and the choice does not keep: the "When" it replaces ('' for none), and whether its share went with it. */
      whenOff: string
      shareOff: boolean
    }
  | {
      /** The loop goes round already as the choice would have it: the word alone is laid. */
      does: 'already'
      shape: ID
      on: string
      share: number
      laps: number
    }
  | {
      /** The loop keeps what a person made of it by hand; the word is laid, and the laps where the shape had none. */
      does: 'kept'
      shape: ID
      role: LinkRole
      /** What a hand-off that is kept asks for; '' for nothing. */
      on: string
      laps: number
      lapsLaid: boolean
    }
  | {
      /** Nothing is laid for a run: the shape takes no part in one (`apart`), or cannot say no and ends in as many ways as a shape may (`full`). */
      does: 'nothing'
      shape: ID
      why: 'apart' | 'full'
    }

/** What leaving "While" did with one loop that is a hand-off. */
export type WhileLeft =
  | {
      /** The hand-off was what "While" lays, and is taken off: the loop is again what the drawing says (`is`). */
      does: 'off'
      shape: ID
      on: string
      is: LinkRole
      /** What stays on the shape: its laps (0 for none), and the share of its visits that end as `on`. */
      laps: number
      share: number
      /** One unit of the grid that the shape's shares are said on: a share under it is said as less than it. */
      unit: number
    }
  | {
      /** The hand-off is not to the letter what "While" lays (it holds more, or asks for another outcome than the choice would): it stays whole. */
      does: 'stays'
      shape: ID
      on: string
      /** The share of the shape's visits that end as `on`: where it is nothing, no work comes round. */
      share: number
      /** The laps that the shape keeps (0 for none): "While" may have given them. */
      laps: number
    }

/** What a shape that cannot say no is given as a new way to end, so that the loop has an outcome to ask for. */
const NEW_OUTCOME = 'failed'

/** The share of a shape's visits that end as `name`: nothing for a name the shape does not end with. */
const shareOf = (outcomes: Readonly<Record<string, number>>, name: string): number => (Object.hasOwn(outcomes, name) ? outcomes[name] : 0)

/** The outcomes a shape does end with: those that have a share, as the reckoning of a new way to end counts them (`hasShare`). */
function given(outcomes: Readonly<Record<string, number>>): Record<string, number> {
  return Object.fromEntries(Object.entries(outcomes).filter(([, share]) => hasShare(share)))
}

/** A diagram's lists with one step laid, on objects of their own: the model remembers what it has read of a diagram by its lists. */
function withStep(content: DiagramContent, step: LoopStep): DiagramContent {
  if ('edge' in step) return { ...content, nodes: { ...content.nodes }, edges: { ...content.edges, [step.edge]: withPatch(content.edges[step.edge], step.patch) } }
  const node = content.nodes[step.node]
  return { ...content, edges: { ...content.edges }, nodes: { ...content.nodes, [step.node]: { ...node, factory: { ...node.factory, ...step.patch.factory } } } }
}

/** The loop of that id and its shape, where the diagram has both. */
function loopAt(content: DiagramContent, loopId: ID): { loop: EdgeItem; shape: DiagramContent['nodes'][ID] } | undefined {
  const loop = Object.hasOwn(content.edges, loopId) ? content.edges[loopId] : undefined
  const shape = loop && Object.hasOwn(content.nodes, loop.source.nodeId) ? content.nodes[loop.source.nodeId] : undefined
  return loop && shape ? { loop, shape } : undefined
}

/** The outcome "While … is true" asks for at a shape: the first that says no among those it does end with, else the first that says no. */
function whileAsks(outcomes: Readonly<Record<string, number>>): string | undefined {
  return firstNo(given(outcomes)) ?? firstNo(outcomes)
}

/**
 * True for a loop that a person made what it is, by hand, in a way the choice never lays: a call or a use, or a
 * hand-off with a "When" that says yes, a share or a kind of work. "While … is true" leaves all of it.
 */
function madeByHand(content: DiagramContent, loop: EdgeItem): boolean {
  const stored = loop.factory?.role
  if (stored === 'call' || stored === 'uses') return true
  if (stored !== 'flow') return false
  const on = resolveEdgeFactory(content, loop).on
  return (on !== '' && !saysNo(on)) || ['share', 'only', 'carries'].some((key) => isOwn(loop, key))
}

/**
 * The changes that make one loop go round in a run, in the order they are laid, and what they do. A "When" that
 * already says no is kept (a person picked it), and so is a number of laps the shape has; a loop that a person
 * made a call, a use or a hand-off of their own keeps that whole (`madeByHand`). No steps where the loop already
 * goes round as "While" would have it: the word alone is laid. Null for a connector or a shape that is not there.
 */
export function whileLays(content: DiagramContent, loopId: ID): { steps: LoopStep[]; laid: WhileLaid } | null {
  const at = loopAt(content, loopId)
  if (!at) return null
  const { loop, shape } = at
  const { role, outcomes, laps } = resolveNodeFactory(content, shape)
  if (role === 'none') return { steps: [], laid: { does: 'nothing', shape: shape.id, why: 'apart' } }
  const now = resolveEdgeFactory(content, loop)
  const steps: LoopStep[] = []
  let drawing = content
  const lay = (step: LoopStep): void => {
    steps.push(step)
    drawing = withStep(drawing, step)
  }
  const lapsLaid = !(laps > 0)
  const bound = { laps: lapsLaid ? LAPS : laps, lapsLaid }
  if (madeByHand(content, loop)) {
    if (lapsLaid) lay({ node: shape.id, patch: { factory: { laps: LAPS } } })
    return { steps, laid: { does: 'kept', shape: shape.id, role: now.role, on: now.role === 'flow' ? now.on : '', ...bound } }
  }
  const asked = now.role === 'flow' ? now.on : ''
  const kept = saysNo(asked) && Object.hasOwn(outcomes, asked)
  const on = kept ? asked : whileAsks(outcomes)
  if (on === undefined && Object.keys(outcomes).length >= FACTORY_LIMITS.outcomes) return { steps: [], laid: { does: 'nothing', shape: shape.id, why: 'full' } }

  if (loop.factory?.role !== 'flow') for (const [edge, patch] of Object.entries(roleChanges(content, [loopId], 'flow'))) lay({ edge, patch })
  let others = 0
  let noneHadShare = false
  let lifted: number[] = []
  if (on === undefined) {
    // A shape with no outcomes of its own always ends as done: `addOutcome` takes the new share from that.
    const had = resolveNodeFactory(drawing, drawing.nodes[shape.id]).outcomes
    const next = Object.hasOwn(had, NEW_OUTCOME) ? had : addOutcome(had, NEW_OUTCOME)
    if (next !== had) lay({ node: shape.id, patch: { factory: { outcomes: next } } })
    others = Math.max(1, Object.keys(had).length)
    noneHadShare = Object.keys(had).length > 0 && Object.keys(given(had)).length === 0
    lifted = next === had ? [] : tooSmallToShow(had).map((name) => next[name])
  }
  const when = on ?? NEW_OUTCOME
  const stored = loop.factory?.on
  const whenOff = !kept && typeof stored === 'string' && stored !== '' && stored !== when ? stored : ''
  // A share is "how often this one is taken beside the others for the same outcome": one that rests on a loop that was no hand-off does not go along.
  const shareOff = !kept && isOwn(drawing.edges[loopId], 'share') && resolveEdgeFactory(drawing, drawing.edges[loopId]).on !== when
  if (!kept) {
    if (shareOff) lay({ edge: loopId, patch: { factory: { share: undefined } } })
    lay({ edge: loopId, patch: onChange(drawing.edges[loopId], when) })
  }
  if (lapsLaid) lay({ node: shape.id, patch: { factory: { laps: LAPS } } })
  if (steps.length === 0) return { steps, laid: { does: 'already', shape: shape.id, on: when, share: shareOf(outcomes, when), laps } }

  const added = on === undefined ? resolveNodeFactory(drawing, drawing.nodes[shape.id]).outcomes[NEW_OUTCOME] : null
  return { steps, laid: { does: 'round', shape: shape.id, on: when, made: now.role !== 'flow', added, others, noneHadShare, lifted, share: added ?? shareOf(outcomes, when), ...bound, beside: handOffsBeside(drawing, drawing.edges[loopId]).length, whenOff, shareOff } }
}

/** True for a hand-off that is to the letter what "While … is true" lays on a loop: the role, and the outcome the choice asks for at its shape. */
function isWhilesOwn(content: DiagramContent, loop: EdgeItem, shape: DiagramContent['nodes'][ID]): boolean {
  const stored = Object.keys(loop.factory ?? {}).sort()
  return stored.join() === 'on,role' && loop.factory?.on === whileAsks(resolveNodeFactory(content, shape).outcomes)
}

/**
 * The changes that take off what "While … is true" laid on a loop, and what they do: a hand-off that is to the
 * letter what the choice lays goes, with what it asked for; the loop is again what the drawing says, its look
 * follows, and so does the look of every other connector that reads otherwise for it. A hand-off that holds
 * anything else, or asks for another outcome than the choice would at its shape now, stays whole: the drawing
 * cannot say whose hand made it. The shape keeps its ways to end and its laps. Null for a loop that stores no
 * hand-off: there is nothing of the choice on it.
 */
export function whileLeft(content: DiagramContent, loopId: ID): { steps: LoopStep[]; left: WhileLeft } | null {
  const at = loopAt(content, loopId)
  if (!at || at.loop.factory?.role !== 'flow') return null
  const { loop, shape } = at
  const on = resolveEdgeFactory(content, loop).on
  const { laps, outcomes } = resolveNodeFactory(content, shape)
  const share = shareOf(outcomes, on)
  if (!isWhilesOwn(content, loop, shape)) return { steps: [], left: { does: 'stays', shape: shape.id, on, share, laps } }
  const is = usualOfEdge(content, loop).role
  const usual = roleChange(content, loop, is)
  const patches: Record<ID, EdgePatch> = { [loopId]: { ...usual, factory: { ...usual.factory, role: undefined } } }
  const steps = Object.entries({ ...patches, ...relookOthers(content, patches) }).map(([edge, patch]) => ({ edge, patch }))
  return { steps, left: { does: 'off', shape: shape.id, on, is, laps, share, unit: gridUnit(outcomes) } }
}

/** "1 lap", "3 laps", "1,000 laps". */
export const lapsWords = (laps: number): string => (laps === 1 ? '1 lap' : `${formatCount(laps)} laps`)

/**
 * Where the share of a way to end that the choice gave a shape comes from, as a clause: `addOutcome` takes from
 * each of the others in proportion to what it has, and empties none. Others of which none had a share had
 * nothing to give: they are given what the new one leaves, in equal parts where they are several, and the clause
 * says that. `others` is how many other ways a shape has (1 for a shape with none of its own: it ends as done).
 * One way gives or gets all, so "in proportion" and "in equal parts" are said of several, and "ways" of one way
 * each is of the shapes. Where the clause is of several shapes (`their`), `others` is the most that one of them
 * has where they give ("in proportion" is so of a shape with one way too), and the fewest where they are given:
 * "in equal parts" is said only where each of them has several.
 */
export function newShareFrom(whose: 'its' | 'their', others: number, noneHadShare: boolean): string {
  const ways = whose === 'its' && others === 1 ? 'way' : 'ways'
  if (noneHadShare) return `the rest given ${others > 1 ? 'in equal parts ' : ''}to ${whose} other ${ways} to end, which had no share`
  return `taken ${others > 1 ? 'in proportion ' : ''}from ${whose} other ${ways} to end`
}

/** One unit of a shape's grid as a sentence says it: "1%", or "0.1%" where the shape's shares are said in tenths of a point. */
const unitWords = (unit: number): string => `${Math.round(unit * 1000) / 10}%`

/** The unit of a grid of whole points (`gridUnit`): a grid with a smaller unit says its shares in tenths of a point. */
const WHOLE_POINT = 0.01

/**
 * A share that a shape keeps, as a sentence says it on the shape's own grid: in whole points, or in tenths of a
 * point where the shape's shares are said in tenths ("0.4%", "12.3%"), so that a share that the grid holds never
 * reads "0%".
 */
const shareOnGrid = (share: number, unit: number): string => (unit < WHOLE_POINT ? unitWords(share) : formatShare(share))

/**
 * The clause for the ways to end that were too small to show before a new way to end was laid (`tooSmallToShow`):
 * each holds one unit of the grid now, which is more than it had. `now` is what each holds: nothing is said
 * where there is none.
 */
export function tooSmallSays(now: readonly number[]): string {
  if (now.length === 0) return ''
  const units = [...new Set(now.map(unitWords))].join(' or ')
  return now.length === 1 ? `; a way to end that was too small to show now has ${units}` : `; ${formatCount(now.length)} ways to end that were too small to show now have ${units} each`
}

/** What a message says of a hand-off that leaving "While" does not take off. */
export const NOT_WHAT_WHILE_LAYS = 'not what "While" lays'

/** The clause for an outcome that no visit of the shape ends as: with no share, no work comes round. */
const neverEnds = (share: number, shape: string): string => (hasShare(share) ? '' : `, and ${shape} never ends that way now`)

/** The clause for what a loop stored and the choice did not keep: its "When", its share. */
function takenOff(laid: { whenOff: string; shareOff: boolean }): string {
  const off = [laid.whenOff === '' ? '' : `its "When" (${outcomeName(laid.whenOff)})`, laid.shareOff ? 'its share' : ''].filter((part) => part !== '')
  return off.length === 0 ? '' : `; ${off.join(' and ')} ${off.length === 1 ? 'is' : 'are'} taken off`
}

/**
 * What "While … is true" did with one loop, so that nobody has to look for it: what was laid, and what a
 * person's own work keeps. `shape` is the shape's name as the caller says one.
 */
export function whileLaidSays(laid: WhileLaid, shape: string): string {
  if (laid.does === 'nothing') {
    const why = laid.why === 'apart' ? `${shape} takes no part in a run` : `${shape} cannot end in a way that says no, and already ends in ${FACTORY_LIMITS.outcomes} ways`
    return `The connector wears its icon. No run goes round it: ${why}.`
  }
  if (laid.does === 'already') return `The connector is a hand-off already: work comes round when ${shape} ends as ${outcomeName(laid.on)}${neverEnds(laid.share, shape)}. ${shape} keeps its limit of ${lapsWords(laid.laps)}. Only its word and its icon are laid.`
  const bound = laid.lapsLaid ? `gives up after ${lapsWords(laid.laps)}` : `keeps its limit of ${lapsWords(laid.laps)}`
  if (laid.does === 'kept') {
    const what = `${KIND_IN_A_SENTENCE[laid.role].one}${laid.on === '' ? '' : ` for work that ends as ${outcomeName(laid.on)}`}`
    const laps = laid.lapsLaid ? `, and ${shape} gives up after ${lapsWords(laid.laps)}: a run takes the connector as before, within that limit` : ': a run takes the connector as before'
    return `The connector keeps what was made of it by hand: it is still ${what}. Only its word and its icon are laid${laps}.`
  }
  const beside = laid.beside === 0 ? '' : `, beside ${laid.beside === 1 ? '1 other way' : `${formatCount(laid.beside)} other ways`} for ${outcomeName(laid.on)}`
  const round = `${laid.made ? 'The connector is a hand-off now: work comes round again' : 'Work comes round the connector again'} when ${shape} ends as ${outcomeName(laid.on)}${beside}${neverEnds(laid.share, shape)}${takenOff(laid)}.`
  if (laid.added === null) return `${round} ${shape} ${bound}.`
  const ends = `${shape} now ends as ${outcomeName(laid.on)} in ${formatShare(laid.added)} of its visits, ${newShareFrom('its', laid.others, laid.noneHadShare)}`
  // Right after the clause of a way that was too small to show, "and gives up" would read as said of that way: the limit is a sentence of its own there.
  return laid.lifted.length === 0 ? `${round} ${ends}, and ${bound}.` : `${round} ${ends}${tooSmallSays(laid.lifted)}. ${shape} ${bound}.`
}

/** What leaving "While" did with one loop that is a hand-off: what was taken off, and what stays. `shape` is the shape's name as the caller says one. */
export function whileLeftSays(left: WhileLeft, shape: string): string {
  if (left.does === 'stays') {
    const asks = hasShare(left.share) ? `work still comes round when ${shape} ends as ${outcomeName(left.on)}` : `it still asks for ${outcomeName(left.on)}, and ${shape} never ends that way now`
    const laps = left.laps > 0 ? ` ${shape} keeps its ${lapsWords(left.laps)}.` : ''
    return `The connector keeps its hand-off, which is ${NOT_WHAT_WHILE_LAYS}${left.on === '' ? '' : `: ${asks}`}. Only its word and its icon are taken off.${laps}`
  }
  // A share that is finer than the shape's grid is not "0%" of its visits: it is less than one unit of that grid.
  const visits = left.share < left.unit ? `less than ${unitWords(left.unit)}` : shareOnGrid(left.share, left.unit)
  const keeps = [left.laps > 0 ? `keeps its ${lapsWords(left.laps)}` : '', hasShare(left.share) ? `still ends as ${outcomeName(left.on)} in ${visits} of its visits` : ''].filter((part) => part !== '')
  const stays = keeps.length === 0 ? '' : ` ${shape} ${keeps.join(', and ')}.`
  return `The connector is ${KIND_IN_A_SENTENCE[left.is].one} again: its hand-off and its "When" (${outcomeName(left.on)}) are taken off.${stays}`
}
