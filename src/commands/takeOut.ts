import { phasesOf, sortedForDelete } from '../model/phases'
import type { SortedForDelete } from '../model/phases'
import type { ArchDocument, Phase } from '../model/types'
import { useDoc } from '../store/docStore'
import { withShapesOnStage } from '../store/shapeOnStage'
import type { StayedBefore } from '../ui/phases/words'
import { phaseForNew, transact } from './context'

/** What taking things out of the drawing does, worked out before it is done. */
export interface TakenOut {
  /** The later phase in hand; absent where no phase is in hand or it is the first. */
  phase: Phase | undefined
  /** What is removed from the drawing. */
  go: SortedForDelete['go']
  /** What stays in the phases before, as its sentence counts it (ui/phases/words.ts), by the name that the stage draws. */
  stayed: StayedBefore
  /** Does it, as one undo step. */
  remove: () => void
}

/**
 * What Delete and Cut do to the chosen shapes and connectors. With a later phase in hand each phase is the whole
 * drawing at its time: what was there in a phase before stays there, gone from the phase in hand on, and only
 * what came in with that phase is removed, the two as one undo step. With no phase in hand, or the first, all of
 * it is removed.
 */
export function takeOut(doc: ArchDocument, chosen: SortedForDelete['go']): TakenOut {
  const store = useDoc.getState()
  // The phase in hand where it is a later one, as the makers ask it: what is drawn then comes in with it, and what is taken out then stays in the phases before.
  const inHand = phaseForNew()
  const phase = phasesOf(doc).find((one) => one.id === inHand)
  if (!phase) return { phase, go: chosen, stayed: { shapes: 0, connectors: 0 }, remove: () => store.removeItems(chosen.nodes, chosen.edges) }
  const { stay, go } = sortedForDelete(doc, chosen, phase.id)
  const remove = (): void =>
    transact(() => {
      store.setPhaseOf(stay, { until: phase.id })
      store.removeItems(go.nodes, go.edges)
    })
  return { phase, go, stayed: { name: withShapesOnStage(doc).nodes[stay.nodes[0]]?.label, shapes: stay.nodes.length, connectors: stay.edges.length }, remove }
}
