import { useMemo } from 'react'
import { useAwsLive } from '../../../aws/live/store'
import type { ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { markedShapes } from './markRules'

/** The shapes at which a mark of a play stands now (./markRules.ts): the same set until a mark comes or goes. */
export function useMarkedShapes(): ReadonlySet<ID> {
  const plates = useAwsLive((s) => s.plates)
  const rings = useAwsLive((s) => s.rings)
  const undrawn = useAwsLive((s) => s.undrawn)
  const doc = useDoc((s) => s.doc)
  return useMemo(() => markedShapes(doc, { plates, rings, undrawn }), [doc, plates, rings, undrawn])
}
