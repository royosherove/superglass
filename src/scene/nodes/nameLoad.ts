import { createContext, useContext } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { freehandLoad, freehandNames, freehandPlan } from '../../freehand/on'
import type { FreehandPlan } from '../../freehand/on'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'

/**
 * The drawing that a leaving shape or connector stood in, for everything it is drawn from; null for what stands
 * in the drawing on the stage. What was just removed is drawn a moment longer: its name keeps the letters that
 * it had, whatever the drawing is without it.
 */
export const StoodInContext = createContext<ArchDocument | null>(null)

/** The plan of the lines of the drawing that a name stands in, and what the names of that drawing weigh by the pen: nought without a plan. */
export function useNameLoad(): { plan: FreehandPlan | null; names: number } {
  const stoodIn = useContext(StoodInContext)
  const plan = useDoc(
    useShallow((s) => {
      const doc = stoodIn ?? s.doc
      return freehandPlan(doc.settings, freehandLoad(doc))
    }),
  )
  const names = useDoc((s) => (plan ? freehandNames(stoodIn ?? s.doc) : 0))
  return { plan, names }
}
