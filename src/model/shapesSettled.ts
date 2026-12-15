import { phasesOf, ranksOf, settleShape } from './phases'
import { shapeThemeOf } from './themes'
import type { ArchDocument, ID } from './types'

/**
 * The recipe that ends an act which may have changed what these shapes say of later phases (a move or a change
 * of shape made by hand): each is held to what a file is held to (`settleShape`), so an entry of a later phase
 * that says what the shape now is already, or where it now stands already, goes, as it would when the file is
 * read. A shape that says nothing of later phases is left.
 */
export function shapesSettled(ids: readonly ID[]): (draft: ArchDocument) => void {
  return (draft) => {
    const [theme, ranks] = [shapeThemeOf(draft), ranksOf(phasesOf(draft))]
    for (const id of ids) if (draft.nodes[id]) settleShape(theme, draft.nodes[id], ranks)
  }
}
