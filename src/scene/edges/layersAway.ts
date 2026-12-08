import { useEffect, useMemo, useState } from 'react'
import type { ArchDocument, ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { CUT_MS, layersAboveCut } from '../layerDive'
import { cutLayerOf } from '../stage/sheets/layerCut'

/**
 * The layers that "Show this layer and those beneath" has taken off the stage, as the connectors count them: a
 * connector from a layer that stays to one of these is drawn from the shape that is seen and goes out in the
 * air, as it does toward a layer whose eye is closed (src/model/halfShown.ts).
 *
 * A layer stays in the set for `CUT_MS` after that look lets it go. A whole connector is as faint as the weaker
 * of its two layers, and a layer that returns begins at nothing: without the wait the half of the connector
 * that was seen all along would go out with the layer that comes back.
 */

const NONE: readonly ID[] = []

/** What is in `before` and no longer in `now`. */
function letGo(before: readonly ID[], now: readonly ID[]): readonly ID[] {
  const gone = before.filter((id) => !now.includes(id))
  return gone.length > 0 ? gone : NONE
}

export function useLayersAway(doc: Pick<ArchDocument, 'layers'>): ReadonlySet<ID> {
  const cut = useUI((s) => cutLayerOf(s, doc))
  // The same list for as long as it names the same layers, whatever else of the document changes.
  const named = JSON.stringify(layersAboveCut(doc, cut))
  const above = useMemo(() => JSON.parse(named) as readonly ID[], [named])
  // What the look took the last time this was asked, and what it has let go since: both follow `above` within
  // the render that sees it change, so that no frame is drawn between the look's end and the wait's beginning.
  const [taken, setTaken] = useState(above)
  const [kept, setKept] = useState(NONE)
  const late = taken === above ? kept : letGo(taken, above)
  if (taken !== above) {
    setTaken(above)
    setKept(late)
  }
  useEffect(() => {
    if (kept === NONE) return
    const timer = setTimeout(() => setKept(NONE), CUT_MS)
    return () => clearTimeout(timer)
  }, [kept])
  return useMemo(() => new Set([...above, ...late]), [above, late])
}
