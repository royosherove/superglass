import type { ArchDocument, ID } from '../../model/types'
import { getDoc, useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { canBeLedTo } from '../../ui/inside/ends'
import { moveShapesInto } from '../../ui/moveInto/door'
import { invalidate } from '../bridge'
import type { Gesture } from '../interaction/gesture'
import type { PointerSample, PressInfo } from '../interaction/pointer'
import { clearGuides } from '../interaction/visuals'
import { createRest, dropSlop } from './hold'
import type { After, Point } from './hold'
import { offerFor, useDropInto } from './offer'
import { answerAt, candidateAt } from './target'

/**
 * A drag of a shape that RESTS on another shape is offered the diagram inside it, as a phone offers a folder.
 * This stands behind the move gesture and hands it every call, in the same order with the same arguments; it
 * writes nothing in the document before the letting go, and under an offer the letting go throws the move's own
 * step away and moves the shapes inside through the one door (ui/moveInto/door.ts): one undo step.
 */

/** What the move gesture says of the drag it has in hand. */
export interface DragFacts {
  /** The shapes the drag moves. */
  ids: ID[]
  /** The drag drags copies (Alt): letting go inside would take the copies away again. */
  copy: boolean
  /** The drag keeps to one axis of a layer seen edge-on: the shape is not under the pointer. */
  onRail: boolean
}

const onTheClock: After = (ms, then) => {
  const timer = setTimeout(then, ms)
  return () => clearTimeout(timer)
}

const at = (p: PointerSample): Point => ({ x: p.clientX, y: p.clientY })

/**
 * The move gesture, with the rest over a shape added. `nodeId`: the shape in hand (the one pressed). `facts`:
 * the move's own answer about its drag; null before the drag begins, under a marquee and for a dead gesture.
 */
export function heldOverAShape(press: PressInfo, nodeId: ID, move: Gesture, facts: () => DragFacts | null): Gesture {
  const slop = dropSlop(press.pointerType)
  /** What this gesture shows, and where the pointer last rested on that shape: the offer lives here, the store only shows it. */
  let held: { targetId: ID; refused: boolean; makes: boolean; rested: Point } | null = null
  let last: PointerSample = press
  /** The document as this drag left it at its last move: a timer that finds another one fires into nothing. */
  let seen: ArchDocument | null = null
  let over = false

  /**
   * The drag as far as a rest counts in it, or null: not before it begins, for a copy, on a rail, with the key
   * that moves freely held (the way to lay a shape on a shape on purpose), or with a text, a note, a picture or
   * a zone in hand (those are laid ON shapes).
   */
  const counted = (p: PointerSample): DragFacts | null => {
    const drag = facts()
    if (!drag || drag.copy || drag.onRail || p.mods.mod) return null
    const inHand = getDoc().nodes[nodeId]
    return inHand && canBeLedTo(inHand) ? drag : null
  }

  const takeDown = (): void => {
    if (!held) return
    held = null
    useDropInto.setState({ offer: null })
    invalidate()
  }

  const rest = createRest(onTheClock, slop, (rested) => {
    // The timer belongs to this gesture: after its end, on another document or outside its open step it does nothing.
    const drag = over ? null : counted(last)
    if (!drag || !useDoc.getState().inGesture() || getDoc() !== seen) return
    if (held) {
      // A rest under what is shown, at another place of that shape: a tremble is counted from here now.
      if (candidateAt(rested, drag.ids, nodeId)?.id === held.targetId) held.rested = rested
      return
    }
    const answer = answerAt(rested, drag.ids, nodeId)
    const offer = answer && offerFor(withShapesOnStage(getDoc()), answer, drag.ids)
    if (!offer) return
    held = { targetId: offer.targetId, refused: offer.refused, makes: offer.makes, rested }
    useDropInto.setState({ offer })
    clearGuides()
    invalidate()
  })

  /** Whether what is shown stays: the pointer is still where it last rested on that shape, or still over it, however it moves there. */
  const stays = (p: PointerSample, drag: DragFacts): boolean => {
    if (!held) return false
    if (Math.hypot(p.clientX - held.rested.x, p.clientY - held.rested.y) <= slop) return true
    return candidateAt(at(p), drag.ids, nodeId)?.id === held.targetId
  }

  /** After a call was handed on: what is shown stays or goes, and the rest is counted from this sample. */
  const follow = (p: PointerSample): void => {
    last = p
    const drag = counted(p)
    if (!drag) {
      takeDown()
      rest.stop()
      return
    }
    seen = getDoc()
    // Under an offer the move has just drawn its guides again: none there.
    if (stays(p, drag)) clearGuides()
    else takeDown()
    rest.move(at(p))
  }

  const end = (): void => {
    over = true
    rest.stop()
  }

  return {
    get pointerId() {
      return move.pointerId
    },
    get ownsCamera() {
      return move.ownsCamera
    },
    get dragging() {
      return move.dragging
    },
    get pending() {
      return move.pending
    },

    move(p) {
      move.move(p)
      follow(p)
    },

    modifiers(p) {
      move.modifiers?.(p)
      // The keys changed where the pointer stands: the sample says the keys alone.
      follow({ clientX: last.clientX, clientY: last.clientY, mods: p.mods })
    },

    release(p) {
      end()
      const drag = counted(p)
      const taken = held && !held.refused && drag && stays(p, drag) ? { targetId: held.targetId, makes: held.makes, ids: drag.ids } : null
      takeDown()
      if (!taken) return move.release(p)
      // The move's open step is thrown away: the shapes stand where they stood, and nothing was written.
      move.cancel()
      if (moveShapesInto(taken.ids, taken.targetId)) useDropInto.setState({ landed: { targetId: taken.targetId, makes: taken.makes } })
      return 'done'
    },

    cancel() {
      end()
      takeDown()
      move.cancel()
    },

    interrupt() {
      end()
      takeDown()
      move.interrupt()
    },
  }
}
