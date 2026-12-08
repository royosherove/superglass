import { toast } from '../../../commands/context'
import { findingsAtRest } from '../../../factory/advice'
import type { FactoryGraph } from '../../../factory/engine/types'
import type { ArchDocument } from '../../../model/types'
import { notMeantToRun } from '../../../model/notMeantToRun'
import { useDoc } from '../../../store/docStore'
import { NOW_A_FACTORY, NOW_A_PICTURE, restWords } from './words'

/** The views that work a load out: Story plays one piece of work and Build draws, so neither rests. */
const VIEWS_THAT_RUN: readonly string[] = ['simulate', 'bottleneck', 'observe']

/** True while the open document is marked as not meant to run as a factory; whoever draws with it is drawn again when the mark turns. */
export function useNotMeantToRun(): boolean {
  return useDoc((s) => notMeantToRun(s.doc))
}

/** True while `view` rests: it works a load out and the open document is marked as not meant to run. Its panel and its card on the stage give way to the one card that says why. */
export function useViewRests(view: string): boolean {
  return useNotMeantToRun() && VIEWS_THAT_RUN.includes(view)
}

/** What Build's dock opens with in place of how the drawing runs, while the mark stands; null for a drawing that runs. */
export function restLine(doc: ArchDocument, graph: FactoryGraph): string | null {
  return notMeantToRun(doc) ? restWords(findingsAtRest(doc, graph)) : null
}

/** Marks the drawing as not meant to run as a factory, or takes the mark off: one Undo step, said in a toast. */
export function setRunsAsFactory(runs: boolean): void {
  if (notMeantToRun(useDoc.getState().doc) === !runs) return
  useDoc.getState().updateFactory({ picture: !runs })
  toast(runs ? NOW_A_FACTORY : NOW_A_PICTURE)
}
