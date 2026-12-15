import { become, isAlready } from './become'
import { phaseOfNew, phasesOf, shapeAsOf } from './phases'
import { shapeThemeOf } from './themes'
import type { ArchDocument, ID, KindChoice, NodeItem } from './types'

/** The phase before the one in hand, where a later phase is in hand: undefined with none and with the first. */
function phaseBefore(file: ArchDocument, inHand: ID | null): ID | undefined {
  const later = phaseOfNew(file, undefined, inHand)
  const phases = phasesOf(file)
  return later === undefined ? undefined : phases[phases.findIndex((phase) => phase.id === later) - 1]?.id
}

const sameSort = (a: NodeItem, b: NodeItem): boolean => a.kind === b.kind && a.concept === b.concept

/**
 * The recipe of "Change shape": these shapes become that sort by the rule every door has (`become`). `file` is
 * the document it is made for and `inHand` the phase a person has in hand; the recipe may then run on the
 * drawing as that phase draws it (an edit that counts from the phase on, ./phaseEdit.ts).
 *
 * A shape that the phase in hand itself makes another shape does not start from that shape: the new sort takes
 * the place of that word, so it is laid on the shape as the phase before draws it, where this phase draws it.
 * A plain outline keeps the colours and the name of the shape it was, and what a shape says of a later phase
 * holds neither: worked out from the shape of this phase they would be written for every phase.
 */
export function shapesBecome(file: ArchDocument, inHand: ID | null, ids: readonly ID[], choice: KindChoice): (draft: ArchDocument) => void {
  const before = phaseBefore(file, inHand)
  return (draft) => {
    const theme = shapeThemeOf(draft)
    for (const id of ids) {
      const [drawn, own] = [draft.nodes[id], file.nodes[id]]
      if (!drawn) continue
      const stood = before === undefined || own === undefined ? drawn : shapeAsOf(file, own, before)
      // What is drawn as that already stays the very shape that it is.
      if (stood === drawn || sameSort(stood, drawn) || isAlready(drawn, choice)) {
        become(theme, drawn, choice)
        continue
      }
      const made = structuredClone({ ...stood, position: { ...drawn.position } })
      if (become(theme, made, choice)) draft.nodes[id] = made
    }
  }
}
