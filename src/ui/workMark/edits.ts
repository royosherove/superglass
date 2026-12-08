import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { clearMarks, markEach, markShapes } from '../../workMark/marked'
import type { MarkChange } from '../../workMark/marked'
import type { Travels } from '../../workMark/words'

/** The edits of a mark as the document's store takes them: each is one undo step (src/workMark/marked.ts has the rules). */

/** Changes the marks of these shapes of the open diagram (a colour marks a shape that has none); with null, takes their marks away. */
export function setMark(ids: readonly ID[], change: MarkChange | null): void {
  useDoc.getState().apply((draft) => markShapes(draft, ids, change))
}

/** Gives each of these shapes of the open diagram that has no mark one of its own look: a colour, and for tiles a form where the colours run out. */
export function markEachShape(ids: readonly ID[], travels: Travels): void {
  useDoc.getState().apply((draft) => {
    markEach(draft, ids, travels)
  })
}

/** Takes every mark of the document away. */
export function clearAllMarks(): void {
  useDoc.getState().apply(clearMarks)
}
