import { notMeantToRun } from '../../model/notMeantToRun'
import { useDoc } from '../../store/docStore'

/**
 * True while the phases' window draws a phase's one fact, in its head and beside the news: not for a drawing marked
 * as a picture. Such a drawing has no numbers, and the top bar and the roadmap's head say so: a sentence in the
 * fact's place would only take the room of what the phase brings. The plate before a room still says why.
 */
export function useFactDrawn(): boolean {
  return useDoc((s) => !notMeantToRun(s.doc))
}
