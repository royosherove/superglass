import { LAPS } from '../../../factory/advice'
import { hasShare, lapsWords, newShareFrom, NOT_WHAT_WHILE_LAYS, tooSmallSays, whileLaidSays, whileLays, whileLeft, whileLeftSays } from '../../../factory/build'
import type { LoopStep, WhileLaid, WhileLeft } from '../../../factory/build'
import { formatCount, formatShare, outcomeName } from '../../../factory/words'
import { isLoop } from '../../../model/loopLogic'
import type { LoopLogic } from '../../../model/loopLogic'
import type { ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { inOneStep } from '../../../store/oneStep'
import { useUI } from '../../../store/uiStore'
import { shortName } from '../../phases/words'
import { readConnectors } from './panel/connectorRows'

/**
 * What the choice "Loop" lays on loops (connectors from a shape back to itself): the word the loop says
 * (src/model/loopLogic.ts) and, in the AI factory, what makes a loop that says "While … is true" go round in a
 * run. The row of a loop's bar, the row "Loop" of the side panel and the commands of the list all lay the choice
 * here.
 *
 * What makes a loop go round, what leaving "While" takes off again, and what of a person's own work both leave
 * as it is, is the drawing's to say: `whileLays` and `whileLeft` of src/factory/build/loopRound.ts, which an
 * operation of the API lays too. Here the changes go through the store, in the choice's one undo step, and one
 * message says what was laid, what was taken off and what stays.
 *
 * In Basic the choice lays the word alone: nothing there runs a factory.
 */

/** What the choice did with one loop, with the name of the loop's shape as a message says it. */
interface Did<What> {
  did: What
  shape: string
}

/** Lays changes of the drawing through the store, one after the other. */
function lay(steps: readonly LoopStep[]): void {
  const { updateEdge, updateNode } = useDoc.getState()
  for (const step of steps) {
    if ('edge' in step) updateEdge(step.edge, step.patch)
    else updateNode(step.node, step.patch)
  }
}

/** The name of a loop's shape as a message says it: cut as the app cuts a name where room is short. */
function shapeOf(loop: ID): string {
  const drawn = readConnectors(useDoc.getState().doc, [loop])
  return shortName(drawn?.graph.stations.get(drawn.links[0].from)?.label || 'its shape')
}

/** "1 loop", "3 loops", "1,000 shapes": a count with what it counts. */
const some = (count: number, one: string): string => (count === 1 ? `1 ${one}` : `${formatCount(count)} ${one}s`)

/** "1 loop keeps", "3 loops keep": a count of loops with its verb. */
const loops = (count: number, one: string, several: string): string => `${some(count, 'connector')} ${count === 1 ? one : several}`

/** True where these loops all stand on one shape: a sentence then says "their shape". */
const onOneShape = (these: ReadonlyArray<{ shape: ID }>): boolean => new Set(these.map(({ shape }) => shape)).size === 1

/** What several loops that go round stored and the choice did not keep, as a sentence: nothing where none stored any. */
function takenOff(round: ReadonlyArray<{ whenOff: string; shareOff: boolean }>): string[] {
  const whens = round.filter((did) => did.whenOff !== '').length
  const shares = round.filter((did) => did.shareOff).length
  const off = [whens === 0 ? '' : `"When" of ${some(whens, 'connector')}`, shares === 0 ? '' : `share of ${some(shares, 'connector')}`].filter((part) => part !== '')
  return off.length === 0 ? [] : [`The ${off.join(' and the ')} ${off.length === 1 ? 'is' : 'are'} taken off.`]
}

/** How many of these loops never go round, as the sentence that follows the one that counts them: nothing where each goes round. */
function neverGoRound(these: ReadonlyArray<{ share: number; shape: ID }>): string[] {
  const never = these.filter(({ share }) => !hasShare(share))
  if (never.length === 0) return []
  if (these.length === 1) return ['It never goes round: its shape never ends as it asks.']
  if (never.length === 1) return ['1 of these connectors never goes round: its shape never ends as it asks.']
  return [`${formatCount(never.length)} of these connectors never go round: ${onOneShape(never) ? 'their shape never ends' : 'their shapes never end'} as they ask.`]
}

/** The message after "While … is true": of one loop its own sentence, of several what was laid on how many. */
function laidWords(all: ReadonlyArray<Did<WhileLaid>>): string {
  if (all.length === 1) return whileLaidSays(all[0].did, all[0].shape)
  const round = all.flatMap((one) => (one.did.does === 'round' ? [{ ...one, did: one.did }] : []))
  const alone = round.length === 1 ? round[0] : undefined
  const gained = round.flatMap(({ did }) => (did.added === null ? [] : [did]))
  const kept = all.flatMap(({ did }) => (did.does === 'kept' ? [did] : []))
  // A shape is given its laps once: a second loop on it finds them laid. The one loop that goes round says them of its own shape.
  const gave = kept.filter((did) => did.lapsLaid)
  const bounded = gave.filter((did) => did.shape !== alone?.did.shape).length
  const already = all.flatMap(({ did }) => (did.does === 'already' ? [did] : []))
  const nothing = all.flatMap(({ did }) => (did.does === 'nothing' ? [did] : []))
  const said: string[] = []
  if (alone) said.push(whileLaidSays(bounded < gave.length ? { ...alone.did, lapsLaid: true } : alone.did, alone.shape))
  if (round.length > 1) {
    // "Go round in a run" is said only where each of them does: a loop whose shape never ends as it asks is a hand-off that no work comes round.
    const what = round.every(({ did }) => did.made) ? 'are hand-offs now' : round.every(({ did }) => hasShare(did.share)) ? 'go round in a run' : 'are hand-offs'
    said.push(`${some(round.length, 'connector')} ${what}: work comes round again when their shape ends in a way that says no. A shape that had no limit gives up after ${lapsWords(LAPS)}.`)
    said.push(...neverGoRound(round.map(({ did }) => did)))
    // The shapes whose other ways to end had a share to give, then those whose other ways had none: each kind has its own clause.
    for (const noneHadShare of [false, true]) {
      const shapes = gained.filter((did) => did.noneHadShare === noneHadShare)
      // The clause is of each shape's own other ways, not of what they have together: the most that one of these shapes has to
      // take from, and the fewest that one of them has to give to, as `newShareFrom` asks.
      const each = shapes.map((did) => did.others)
      const others = each.length === 0 ? 0 : noneHadShare ? Math.min(...each) : Math.max(...each)
      const whose = shapes.length === 1 ? 'its' : 'their'
      const tooSmall = tooSmallSays(shapes.flatMap((did) => did.lifted))
      if (shapes.length > 0) said.push(`${some(shapes.length, 'shape')} now ${shapes.length === 1 ? 'ends' : 'end'} as ${outcomeName(shapes[0].on)} in ${formatShare(shapes[0].added ?? 0)} of ${whose} visits, ${newShareFrom(whose, others, noneHadShare)}${tooSmall}.`)
    }
    said.push(...takenOff(round.map(({ did }) => did)))
  }
  const laps = bounded === 0 ? '' : `, and ${some(bounded, 'shape')} that had no limit ${bounded === 1 ? 'gives' : 'give'} up after ${lapsWords(LAPS)}`
  if (kept.length > 0) said.push(`${loops(kept.length, 'keeps', 'keep')} what was made of ${kept.length === 1 ? 'it' : 'them'} by hand: only the word and the icon are laid there${laps}.`)
  if (already.length > 0) said.push(`${loops(already.length, 'is a hand-off', 'are hand-offs')} already: only the word and the icon are laid there.`, ...neverGoRound(already))
  if (nothing.length > 0) said.push(`No run goes round ${some(nothing.length, 'connector')}: ${nothing.length === 1 ? 'its shape takes' : onOneShape(nothing) ? 'their shape takes' : 'their shapes take'} no part in a run, or cannot say no.`)
  return said.join(' ')
}

/** What the shapes of these loops keep, as a sentence: their laps as far as they have any, and their ways to end where `ways` says so. Nothing where there is nothing to say. */
function shapesKeep(left: ReadonlyArray<{ shape: ID; laps: number }>, ways: boolean): string[] {
  const [who, whose] = left.length === 1 ? ['Its shape keeps', 'its'] : onOneShape(left) ? ['Their shape keeps', 'its'] : ['Their shapes keep', 'their']
  const have = left.filter(({ laps }) => laps > 0).length
  const each = have === left.length
  const kept = [have === 0 ? '' : each ? `${whose} laps` : 'the laps they have', !ways ? '' : each ? 'ways to end' : `${whose} ways to end`].filter((part) => part !== '')
  return kept.length === 0 ? [] : [`${who} ${kept.join(' and ')}.`]
}

/** The message after a choice that leaves "While": of one loop its own sentence, of several what was taken off how many and what stays. */
function leftWords(all: ReadonlyArray<Did<WhileLeft>>): string {
  if (all.length === 1) return whileLeftSays(all[0].did, all[0].shape)
  const off = all.flatMap(({ did }) => (did.does === 'off' ? [did] : []))
  const stays = all.flatMap(({ did }) => (did.does === 'stays' ? [did] : []))
  const said: string[] = []
  if (off.length > 0) said.push(`${loops(off.length, 'is', 'are')} no hand-off any more: what "While" laid there is taken off.`, ...shapesKeep(off, true))
  if (stays.length > 0) said.push(`${loops(stays.length, 'keeps', 'keep')} ${stays.length === 1 ? 'its hand-off, which is' : 'their hand-offs, which are'} ${NOT_WHAT_WHILE_LAYS}.`, ...shapesKeep(stays, false))
  return said.join(' ')
}

/**
 * Lays what the choice "Loop" says on these connectors, in one undo step: `logic` is the kind, or nothing for
 * "Nothing said". In the AI factory "While … is true" also makes each loop go round in a run, and any other
 * choice takes that off a loop that said "While"; what a person set by hand stays, and one message says what
 * was laid, what was taken off and what stays.
 */
export function sayLoop(edgeIds: readonly ID[], logic: LoopLogic | undefined): void {
  if (edgeIds.length === 0) return
  const { doc, updateEdges } = useDoc.getState()
  if (useUI.getState().appMode !== 'factory') {
    updateEdges(edgeIds, { logic })
    return
  }
  const onLoops = edgeIds.filter((id) => doc.edges[id] !== undefined && isLoop(doc.edges[id]))
  const saidWhile = new Set(onLoops.filter((id) => doc.edges[id].logic === 'while'))
  const laid: Array<Did<WhileLaid>> = []
  const left: Array<Did<WhileLeft>> = []
  inOneStep(() => {
    updateEdges(edgeIds, { logic })
    for (const id of onLoops) {
      const drawing = useDoc.getState().doc
      if (logic === 'while') {
        const plan = whileLays(drawing, id)
        // Chosen again where nothing more is to lay: nothing is said a second time.
        if (!plan || (plan.steps.length === 0 && saidWhile.has(id))) continue
        laid.push({ did: plan.laid, shape: shapeOf(id) })
        lay(plan.steps)
      } else if (saidWhile.has(id)) {
        const back = whileLeft(drawing, id)
        if (!back) continue
        left.push({ did: back.left, shape: shapeOf(id) })
        lay(back.steps)
      }
    }
  })
  const message = logic === 'while' ? laidWords(laid) : leftWords(left)
  if (message !== '') useUI.getState().toast(message)
}
