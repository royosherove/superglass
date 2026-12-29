import { currentDoc, goToLayer, keepShown, revealNodes, toast } from '../../commands/context'
import { inFactory } from '../../commands/interface'
import { shortcutLabel } from '../../commands/registry'
import { worksInside } from '../../factory/build/movedInside'
import { readFactory } from '../../factory/engine'
import { liveDiagrams } from '../../model/insideEnds'
import { applyMoveInto, idInside, readyMoveInto } from '../../model/moveInto'
import { homeLoopsLetGoSentence } from '../../model/homeLoopTravel'
import { sankeysLeftSentence } from '../../model/sankeyTravel'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { historyStep, useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { shapeName } from '../wrap/words'
import { answered } from './may'
import { movedToast } from './words'

/**
 * The one door through which shapes go into the diagram inside a shape that is there: the drag's letting go
 * and the keyboard's command both call `moveShapesInto`, and nothing else writes the move.
 */

/**
 * A move of this session: the shape that took the shapes, the shapes, the diagram both stood in (null: the
 * main one), the diagram they went into and the ids they have there (their own, but for one that diagram had).
 */
interface Moved {
  target: ID
  going: ID[]
  diagram: ID | null
  inner: ID
  inside: ID[]
}

type Shapes = Record<ID, NodeItem>

/** How many moves are remembered, for the selection after Mod+Z: the wrap remembers as many of its own. */
const REMEMBERED = 50
const moves: Moved[] = []
let following: (() => void) | null = null

/** Forgets what the session remembers (for tests). */
export function forgetMoves(): void {
  moves.length = 0
  following?.()
  following = null
}

/**
 * Mod+Z is the one way back from a move, so the selection follows it: after an undo that brought the shapes
 * back they are the selection, after the redo that took them inside again the shape that holds them is.
 * Subscribed at the first move, so after the store's own pruning of the selection (store/sync.ts). The diagram
 * that is open after the step is held against the same diagram before it, wherever the person was then: the
 * message invites Mod+Enter and then Mod+Z, and that Mod+Z is pressed inside.
 */
function follow(): void {
  if (following) return
  following = useDoc.subscribe((state, before) => {
    const step = historyStep()
    if (step === null || state.doc.id !== before.doc.id) return
    const open = state.doc.openDiagramId ?? null
    const was = liveDiagrams(before.doc).find((one) => one.id === open)?.content.nodes
    const is = state.doc.nodes
    if (was === is) return
    for (let i = moves.length - 1; i >= 0; i--) {
      const nodeIds = selectedAfter(moves[i], step, open, was, is)
      if (!nodeIds) continue
      useUI.getState().select({ nodeIds, edgeIds: [] })
      return
    }
  })
}

/**
 * What a step of the history that took a move back, or made it again, leaves selected in the diagram that is
 * open after it (`was`: its shapes before the step, undefined where it was not there); null where the step was
 * not of that move. A redo returns to where the undo was pressed, and after Mod+Enter that is inside: the
 * shape that holds the shapes is not on the stage there, so the shapes that went are selected, where they stand.
 */
function selectedAfter(move: Moved, step: 'undo' | 'redo', open: ID | null, was: Shapes | undefined, is: Shapes): ID[] | null {
  const all = (ids: readonly ID[], shapes: Shapes): boolean => ids.every((id) => !!shapes[id])
  if (open === move.inner) return step === 'redo' && all(move.inside, is) && !all(move.inside, was ?? {}) ? [...move.inside] : null
  if (open !== move.diagram || !was || !is[move.target]) return null
  if (step === 'undo') return all(move.going, is) && !all(move.going, was) ? [...move.going] : null
  return all(move.going, was) && !move.going.some((id) => !!is[id]) ? [move.target] : null
}

/** AI factory: whether a run sends work inside this shape of the open diagram (the engine's own reading; false where it cannot read the drawing). */
function workGoesInside(doc: ArchDocument, shapeId: ID): boolean {
  try {
    return worksInside(readFactory(doc), doc.openDiagramId ?? null, shapeId)
  } catch {
    return false
  }
}

/**
 * Moves shapes of the open diagram into the diagram inside one of its shapes, in one undo step, and leaves the
 * editor where the person is: that shape selected alone, its layer the active one, in view; its diagram is not
 * opened. Says what was done in one message, by the names that the stage draws. False, with the sentence that refuses in a message where there is
 * one, and nothing changed, where the shapes cannot go. Reads the document as it stands, so a gesture that
 * wrote places while it dragged throws its step away first.
 */
export function moveShapesInto(ids: readonly ID[], targetId: ID): boolean {
  const before = currentDoc()
  const ready = answered(before, ids, targetId, (hints) => readyMoveInto(before, ids, targetId, hints))
  if (!ready) return false
  if ('refusal' in ready) {
    toast(ready.refusal)
    return false
  }
  const { plan } = ready
  const drawn = withShapesOnStage(before).nodes
  const names = plan.going.map((id) => shapeName(drawn[id]))
  let sankeys = ''
  useDoc.getState().apply((d) =>
    applyMoveInto(d as ArchDocument, d as ArchDocument, d.openDiagramId ?? null, plan, ready.ids, (left) => {
      sankeys = sankeysLeftSentence(left)
    }),
  )
  const doc = currentDoc()
  const target = doc.nodes[targetId]
  if (doc === before || !target?.explodesTo) return false

  moves.push({ target: targetId, going: [...plan.going], diagram: doc.openDiagramId ?? null, inner: target.explodesTo, inside: plan.going.map((id) => idInside(ready.ids.shapes, id)) })
  if (moves.length > REMEMBERED) moves.shift()
  follow()

  goToLayer(target.layerId, 'add')
  keepShown([targetId])
  useUI.getState().select({ nodeIds: [targetId], edgeIds: [] })
  revealNodes([targetId])
  // Said only where a run changes: work goes inside now and did not before (a diagram in which nothing takes part changes nothing).
  const run = inFactory() && (plan.makes || !workGoesInside(before, targetId)) && workGoesInside(doc, targetId)
  toast(movedToast(plan, shapeName(drawn[targetId]), names, run, shortcutLabel('diagram.open'), shortcutLabel('edit.undo'), [homeLoopsLetGoSentence(ready.ids.homeLoops), sankeys].filter(Boolean).join(' ')), 'success')
  return true
}
