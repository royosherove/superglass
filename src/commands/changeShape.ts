import { accountIdSaid } from '../model/accountId'
import { isAlready } from '../model/become'
import { conceptById, KINDS } from '../model/defaults'
import { anotherSortFrom, drawnBefore, phasesOf, shapeAsOf } from '../model/phases'
import type { ArchDocument, ID, KindChoice, NodeItem, Phase } from '../model/types'
import { phaseGaveNoMore, wentBetween } from '../model/wentWithKind'
import { useDoc } from '../store/docStore'
import { shapeOnStage } from '../store/shapeOnStage'
import { changedToast } from '../ui/turnInto/words'
import type { ChangeCounts, PhaseWentSaid, WentSaid } from '../ui/turnInto/words'
import { shapeName } from '../ui/wrap/words'
import { currentDoc, editableSelection, phaseForNew, toast } from './context'
import { shortcutLabel } from './registry'

const sortOf = ({ concept, kind }: NodeItem): string => `${concept ?? ''} ${kind}`
/** What a shape is called by its sort alone: the ready-made shape, else the outline. */
const sortName = ({ concept, kind }: NodeItem): string => conceptById(concept)?.name ?? KINDS[kind].name

/**
 * HOW A CHANGE OF SHAPE COUNTS, asked of the model for the drawing before the act and after it: `ids` are the
 * shapes that it changed and `inHand` the later phase in hand, if one is.
 *
 * It counts from that phase on where the phase draws one of them, a shape of an earlier phase, as another sort
 * than it did, and no earlier phase that draws one of them draws it as another sort than it did. Asked first:
 * where every phase then draws each of them as the file has it, the change was taken away and they are the
 * same in every phase again. Everywhere else the change is of every phase that draws the shape: with no later
 * phase in hand, for a shape that no earlier phase draws, and for what no shape can be from a later phase on.
 * There, for one shape alone, the later phase that still draws it as another sort is named with what it is there.
 */
export function changeCounts(was: ArchDocument, now: ArchDocument, ids: readonly ID[], inHand: ID | undefined): ChangeCounts {
  const phases = phasesOf(now)
  const earlier = inHand === undefined ? [] : drawnBefore(now, inHand)
  const another = (id: ID, phase: ID): boolean => sortOf(shapeAsOf(was, was.nodes[id], phase)) !== sortOf(shapeAsOf(now, now.nodes[id], phase))
  if (inHand !== undefined && earlier.length > 0) {
    const drawnEarlier = (id: ID): boolean => earlier.some((there) => there.shapes.includes(id))
    const anotherEarlier = ids.some((id) => earlier.some((there, rank) => there.shapes.includes(id) && another(id, phases[rank].id)))
    if (!anotherEarlier && ids.some((id) => drawnEarlier(id) && another(id, inHand))) {
      const sameInEvery = ids.every((id) => phases.every((phase) => shapeAsOf(now, now.nodes[id], phase.id) === now.nodes[id]))
      return sameInEvery ? { how: 'sameAgain' } : { how: 'fromPhaseOn', phase: phases[earlier.length].name }
    }
  }
  const shape = ids.length === 1 ? now.nodes[ids[0]] : undefined
  const stillFrom = (of: NodeItem): Phase | undefined => {
    if (inHand === undefined || !another(of.id, inHand)) return anotherSortFrom(now, of, phases.at(-1)?.id ?? null)
    // The phase in hand draws the change, from the shape itself or from what it says of that phase: only a phase after it can still draw another sort.
    const shown = sortOf(shapeAsOf(now, of, inHand))
    return phases.slice(phases.findIndex(({ id }) => id === inHand) + 1).find(({ id }) => sortOf(shapeAsOf(now, of, id)) !== shown)
  }
  const from = shape && stillFrom(shape)
  return from ? { how: 'everyPhase', still: { phase: from.name, sort: sortName(shapeAsOf(now, shape, from.id)) } } : { how: 'everyPhase' }
}

/** Who asks for a change of shape: the list of "Change shape…", or a command "Change shape to" run by itself. */
export type ShapeDoor = 'list' | 'command'

/**
 * These shapes of that drawing as the stage draws them now (`shapeOnStage`): the shape of the file itself where
 * no phase holds the stage. What a change of shape opens on, marks and asks "that already?" of is the shape
 * that is seen: every door of it reads its shapes here.
 */
export function shapesDrawn(doc: ArchDocument, shapes: readonly NodeItem[]): NodeItem[] {
  return shapes.map((shape) => shapeOnStage(doc, shape))
}

/**
 * THE ONE PLACE that changes the selected shapes into another shape, for every door: the selected shapes that
 * may be changed and are not drawn as that already become it by the store's one action (`becomeShape`: with a
 * later phase in hand they are that from that phase on). One undo step; the selection and the view stay as they
 * are. `to` is what the choice is called. What changed is said once, here (`changedToast`): by the list always,
 * and by a command only where the change counts from the phase shown on or was taken away, or where a shape
 * lost what only its old kind has or what that phase gave it, as a command run by itself says nothing else of a change of every phase.
 * Where nothing changed, nothing is said.
 */
export function changeShapes(choice: KindChoice, to: string, door: ShapeDoor): void {
  const was = currentDoc()
  const shapes = shapesDrawn(was, editableSelection()).filter((shape) => !isAlready(shape, choice))
  if (shapes.length === 0) return
  useDoc.getState().becomeShape(
    shapes.map((shape) => shape.id),
    choice,
  )
  const now = currentDoc()
  // By their names as they were: a name that was the old sort's own has become the new sort's.
  const changed = shapes.filter((shape) => now.nodes[shape.id] !== was.nodes[shape.id])
  if (changed.length === 0) return
  const counts = changeCounts(
    was,
    now,
    changed.map((shape) => shape.id),
    phaseForNew(),
  )
  const went = wentSaidOf(was, now, changed)
  const phaseWent = phaseWentSaidOf(was, now, changed, phaseForNew())
  if (door === 'list' || counts.how !== 'everyPhase' || went !== undefined || phaseWent !== undefined) toast(changedToast(changed.map(shapeName), to, shortcutLabel('edit.undo'), counts, went, phaseWent), 'success')
}

/** What the later phase in hand gave the changed shapes and gives them no more (`phaseGaveNoMore`), as the message counts it. Undefined where nothing went, and with no later phase in hand. */
function phaseWentSaidOf(was: ArchDocument, now: ArchDocument, changed: readonly NodeItem[], inHand: ID | undefined): PhaseWentSaid | undefined {
  if (inHand === undefined) return undefined
  const drawnBy = (doc: ArchDocument, id: ID) => ({ own: doc.nodes[id], drawn: shapeAsOf(doc, doc.nodes[id], inHand) })
  const went = changed.flatMap(({ id }) => phaseGaveNoMore(inHand, drawnBy(was, id), drawnBy(now, id)) ?? [])
  if (went.length === 0) return undefined
  return { now: shapeName(drawnBy(now, changed[0].id).drawn), names: went.filter(({ name }) => name !== undefined).length, sizes: went.filter(({ size }) => size).length }
}

/** What the changed shapes lost with their old kind (`wentBetween`), as the message counts it: each account id as it was shown, the notes that were documents and the pictures of those notes. Undefined where none lost anything. */
function wentSaidOf(was: ArchDocument, now: ArchDocument, changed: readonly NodeItem[]): WentSaid | undefined {
  const went = wentBetween(
    was,
    now,
    changed.map((shape) => shape.id),
  )
  if (went.length === 0) return undefined
  return {
    accountIds: went.flatMap(({ accountId }) => (accountId === undefined ? [] : [accountIdSaid(accountId) ?? ''])),
    documents: went.filter(({ labelAs }) => labelAs !== undefined).length,
    pictures: went.reduce((sum, { pictures = 0 }) => sum + pictures, 0),
  }
}
