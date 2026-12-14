import { useEffect, useMemo, useState } from 'react'
import type { ArchDocument, ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { CUT_MS, layersAboveCut } from '../layerDive'
import { layerSlides, onLayerMotion } from '../layerMotion/motion'
import { cutLayerOf } from '../stage/sheets/layerCut'

/**
 * The layers that are off the stage with their eye open, as the connectors count them: those that "Show this
 * layer and those beneath" has taken away and those hidden here (`useUI.asideLayerIds`). A connector from a
 * layer that stays to one of these is drawn from the shape that is seen and goes out in the air, upward or
 * downward, as it does toward a layer whose eye is closed (src/model/halfShown.ts).
 *
 * A layer stays in the set for `CUT_MS` after it is let go. A whole connector is as faint as the weaker of its
 * two layers, and a layer that returns begins at nothing: without the wait the half of the connector that was
 * seen all along would go out with the layer that comes back. And a layer that glides back in from the top of
 * the stage (scene/layerMotion) stays in the set until it has landed: the connector is whole from the frame
 * that finds the layer at its place, and never reaches up to a layer that is still coming down.
 */

const NONE: readonly ID[] = []

/** What is in `before` and no longer in `now`. */
function letGo(before: readonly ID[], now: readonly ID[]): readonly ID[] {
  const gone = before.filter((id) => !now.includes(id))
  return gone.length > 0 ? gone : NONE
}

export function useLayersAway(doc: Pick<ArchDocument, 'layers'>): ReadonlySet<ID> {
  const cut = useUI((s) => cutLayerOf(s, doc))
  const hiddenHere = useUI((s) => s.asideLayerIds)
  const aboveCut = layersAboveCut(doc, cut)
  // The same list for as long as it names the same layers, whatever else of the document changes: in the order of the stack.
  const named = JSON.stringify(doc.layers.map((layer) => layer.id).filter((id) => aboveCut.includes(id) || hiddenHere.includes(id)))
  const away = useMemo(() => JSON.parse(named) as readonly ID[], [named])
  // What was away the last time this was asked, and what has been let go since: both follow `away` within the
  // render that sees it change, so that no frame is drawn between a layer's return and the wait's beginning.
  const [taken, setTaken] = useState(away)
  const [kept, setKept] = useState(NONE)
  const late = taken === away ? kept : letGo(taken, away)
  if (taken !== away) {
    setTaken(away)
    setKept(late)
  }
  useEffect(() => {
    if (kept === NONE) return
    // Let go once the layers have had the time to come back whole and none of them is still on its way: the later of the two.
    let whole = false
    const letGoOnceBack = () => {
      if (whole && !kept.some((id) => layerSlides(id))) setKept(NONE)
    }
    const timer = setTimeout(() => {
      whole = true
      letGoOnceBack()
    }, CUT_MS)
    const stop = onLayerMotion(letGoOnceBack)
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [kept])
  return useMemo(() => new Set([...away, ...late]), [away, late])
}
