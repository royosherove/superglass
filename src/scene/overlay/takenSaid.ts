import { takenWords } from '../../drop/words'
import type { Taken } from '../../drop/words'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/** What each sentence of what was added that still stands counts: its files, and the drawing that they were added to. */
const standing = new Map<string, { taken: readonly Taken[]; drawing: ID }>()

/**
 * Says what a drop added to the open drawing, in one sentence (`takenWords`). Two drops that end together may
 * have the very same sentence ("30 files were added as shapes" of each), and the page says a sentence once while
 * it stands: one count for twice the shapes. So where the very same words stand already, of a drop into the same
 * drawing, they are taken down and ONE sentence counts the files of both. A sentence that reads otherwise stands
 * beside the earlier one, as ever. One that has gone, by itself or by the person's hand, is counted on no more,
 * and neither is one of another drawing, as of another tab of drawings.
 */
export function sayTaken(taken: readonly Taken[]): void {
  const ui = useUI.getState()
  const drawing = useDoc.getState().doc.id
  for (const sentence of standing.keys()) if (!ui.toasts.some((toast) => toast.message === sentence)) standing.delete(sentence)
  let all = taken
  let sentence = takenWords(all)
  // The sentence of both may itself be one that stands (30 and 30 beside a 60): it is counted on in turn.
  for (let same = standing.get(sentence); same?.drawing === drawing; same = standing.get(sentence)) {
    const said = sentence
    standing.delete(said)
    const up = ui.toasts.find((toast) => toast.message === said)
    if (up) ui.dismissToast(up.id)
    all = [...same.taken, ...all]
    sentence = takenWords(all)
  }
  standing.set(sentence, { taken: all, drawing })
  // By the store's own door: the very same sentence of another drawing, where it stands, stays up for as long again.
  ui.toast(sentence)
}
