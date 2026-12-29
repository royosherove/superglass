import { create } from 'zustand'
import { inFactory } from '../../commands/interface'
import { IS_MAC } from '../../commands/registry'
import { nodeTopY } from '../../model/geometry'
import type { ArchDocument, ID, Vec3 } from '../../model/types'
import { keyNames } from '../../ui/chrome/keyNames'
import { shapeName } from '../../ui/wrap/words'
import { barOffers, barRefuses, barTooSmall, offerSays } from './says'
import type { Answer } from './target'

/**
 * What a dragged shape that rests over another is shown: a plain store that ./DropIntoPlate.tsx draws and the
 * status bar reads. The offer itself lives in its gesture (./heldOver.ts); this only shows it, and is written
 * when an offer comes or goes and at no pointer move between.
 */

export interface DropOffer {
  /** The shape held over. */
  targetId: ID
  /** The shapes in hand. */
  ids: ID[]
  /** The words over the target: what letting go will do, or why not; empty where only the bar speaks. */
  says: string
  /** Under them, smaller, a line each. */
  more: string[]
  /** Letting go lays the shapes here as any drag does: nothing goes inside, and no frame is drawn. */
  refused: boolean
  /** The target has no diagram inside: one will be made (the mark wears a plus). */
  makes: boolean
  /** The status bar's one sentence. */
  bar: string
  /** The target's middle at its top: where the words are measured from. */
  wordsAt: Vec3
}

/** A drop that has just gone inside: the frame closes onto the shape that took it (./DropIntoPlate.tsx takes it down). */
export interface Landed {
  targetId: ID
  makes: boolean
}

interface DropIntoState {
  offer: DropOffer | null
  landed: Landed | null
}

export const useDropInto = create<DropIntoState>(() => ({ offer: null, landed: null }))

/** What the status bar says while a shape is held over another; null otherwise. */
export function dropBarSentence({ offer }: DropIntoState): string | null {
  return offer ? offer.bar : null
}

/** What is shown for an answer of the shape held over: its words, the bar's sentence and where they stand. `doc`: the document with each shape as the stage draws it. */
export function offerFor(doc: ArchDocument, answer: Answer, ids: readonly ID[]): DropOffer | null {
  const target = doc.nodes[answer.targetId]
  if (!target) return null
  const name = shapeName(target)
  const going = ids.map((id) => doc.nodes[id]).filter((node) => !!node).map(shapeName)
  const base = { targetId: target.id, ids: [...ids], more: [], makes: false, wordsAt: { x: target.position.x, y: nodeTopY(doc, target), z: target.position.z } }
  if ('tooSmall' in answer) return { ...base, says: '', refused: true, bar: barTooSmall(going, name) }
  if ('refusal' in answer) return { ...base, says: answer.refusal, refused: true, bar: barRefuses(answer.refusal, going) }
  return { ...base, ...offerSays(answer.plan, name, going, inFactory()), refused: false, makes: answer.plan.makes, bar: barOffers(going, name, keyNames(IS_MAC).mod) }
}
