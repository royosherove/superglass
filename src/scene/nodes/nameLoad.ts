import { createContext, useContext } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { shallow } from 'zustand/shallow'
import { freehandLoad, freehandNames, freehandPlan } from '../../freehand/on'
import type { FreehandPlan } from '../../freehand/on'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { usePartOnStage, withShapesOnStage } from '../../store/shapeOnStage'

/**
 * The drawing that a leaving shape or connector stood in, for everything it is drawn from; null for what stands
 * in the drawing on the stage. What was just removed is drawn a moment longer: its name keeps the letters that
 * it had, whatever the drawing is without it.
 */
export const StoodInContext = createContext<ArchDocument | null>(null)

/** What the names of a drawing are asked by: the plan of its lines, and what its names weigh by the pen; nought without a plan. */
export interface NameLoad {
  plan: FreehandPlan | null
  names: number
}

const planOf = (doc: ArchDocument): FreehandPlan | null => freehandPlan(doc.settings, freehandLoad(doc))

/** The plan of the lines of the drawing that a name stands in, and what the names of that drawing weigh by the pen, as the stage draws them: nought without a plan. */
export function useNameLoad(): NameLoad {
  const stoodIn = useContext(StoodInContext)
  const plan = useDoc(
    useShallow((s) => planOf(stoodIn ?? s.doc)),
  )
  // What stands is drawn with the names that a phase or a step of a story gives it; what leaves, with those of the file.
  const names = usePartOnStage((drawn) => (plan ? freehandNames(stoodIn ?? drawn) : 0))
  return { plan, names }
}

/**
 * What the names of a drawing are asked by; `before` itself where that has not changed, so that who keeps it asks no
 * name again. The plan is that of the drawing as the file keeps it; `drawn` is the same drawing with its shapes as the
 * stage draws them, whose names are weighed.
 */
export function nameLoadOf(doc: ArchDocument, before: NameLoad | null = null, drawn: ArchDocument = doc): NameLoad {
  const plan = planOf(doc)
  const names = plan ? freehandNames(drawn) : 0
  return before && before.names === names && shallow(before.plan, plan) ? before : { plan, names }
}

/** The same of the drawing on the stage, its names as a phase or a step of a story has them, for whoever draws outside a component. */
export function nameLoadNow(before: NameLoad | null): NameLoad {
  const { doc } = useDoc.getState()
  return nameLoadOf(doc, before, withShapesOnStage(doc))
}
