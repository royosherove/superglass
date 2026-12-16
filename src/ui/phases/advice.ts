import { readFactory } from '../../factory/engine/graph'
import { drawingOfRun } from '../../factory/runStore'
import type { registerAdvice } from '../../factory/runStore'
import { everyContent } from '../../model/factory'
import type { Phased } from '../../model/phases'
import type { ID } from '../../model/types'
import { docOnStage } from '../../store/docOnStage'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/**
 * THE CHECK READS THE DRAWING ON THE STAGE. With a phase that holds the stage (`useUI.phaseHolds`, the one reader
 * of where a phase holds), what there is to fix is asked of the drawing AS OF that phase (the model's `docAsOf`,
 * as ./story.ts and the design document read it): a thing that comes in with a later phase is not on the stage,
 * so it is not "to fix" there. With no phase holding (all phases at once, every view but Phases) the whole drawing
 * is asked, as before. The list stays ONE list, the runtime's (`useRun.advice`): the function Build hands the
 * runtime is wrapped here, so the check, its count, the list "To fix", the chip and the marks on shapes agree.
 * The runtime hands over the graph of the drawing that a run is of (`drawingOfRun`): where that is the drawing on
 * the stage the check takes the graph as it is handed, and it reads the drawing itself only where it is not.
 */

type Advise = Parameters<typeof registerAdvice>[0]

export function asOfPhaseOnStage(advise: Advise): Advise {
  return (doc, graph, scenario) => {
    const asOf = docOnStage(doc)
    return advise(asOf, asOf === drawingOfRun(doc) ? graph : readFactory(asOf), scenario)
  }
}

/* What the answer depends on beside what the runtime itself watches: which phase holds the stage, the phases
   with their changes, and which phase each shape and connector comes in with and is gone from. Remembered by
   the document's own objects, which stay the same objects while they say the same: a drag costs a look. */
const said = new WeakMap<object, string>()

function saidOnce(of: object, say: () => string): string {
  let words = said.get(of)
  if (words === undefined) {
    words = say()
    said.set(of, words)
  }
  return words
}

function marksOf(items: Record<ID, Phased>): string {
  return saidOnce(items, () =>
    Object.entries(items)
      .filter(([, item]) => item.phase !== undefined || item.until !== undefined)
      .map(([id, item]) => `${id}:${item.phase ?? ''}:${item.until ?? ''}`)
      .join(),
  )
}

function asked(): string {
  const phase = useUI.getState().phaseHolds?.phase
  if (phase === undefined) return ''
  const { doc } = useDoc.getState()
  const phases = doc.phases ? saidOnce(doc.phases, () => JSON.stringify(doc.phases)) : ''
  return [phase, phases, ...everyContent(doc).map((content) => `${marksOf(content.nodes)}|${marksOf(content.edges)}`)].join('\u0001')
}

/** Calls `ask` when the same drawing has another answer: another phase holds the stage (or none), or a mark of a phase changed under the one that holds. */
export function onPhaseOnStageChanged(ask: () => void): () => void {
  let was = asked()
  const look = (): void => {
    const now = asked()
    if (now === was) return
    was = now
    ask()
  }
  const stops = [
    useUI.subscribe((state, before) => {
      if (state.phaseHolds !== before.phaseHolds) look()
    }),
    useDoc.subscribe((state, before) => {
      if (state.doc !== before.doc) look()
    }),
  ]
  return () => stops.forEach((stop) => stop())
}
