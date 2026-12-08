import { useEffect, useMemo, useState } from 'react'
import type { ID } from '../../model/types'
import { unrevealedLayerIds } from '../../scene/layerDive'
import { useUI } from '../../store/uiStore'

/** Layers ease in and out of view over about this long after the camera has stopped. */
const SETTLE_MS = 450

/**
 * The layers that are waiting to be revealed (they appear as the 3D camera zooms in), kept current for the panel.
 *
 * The scene keeps this as live values that change from frame to frame without telling anyone. What it does
 * publish is the list of layers that are out of reach for either reason (`useUI.ghostLayerIds`), so the
 * panel reads again whenever that list changes. One case would slip through: a camera that jumps from far above
 * a layer to below it takes the layer from "not revealed yet" to "faded" without the list changing. The zoom
 * read-out does change then, so that is watched too, and once more after the layers have settled.
 */
export function useWaitingLayers(): readonly ID[] {
  const ghostIds = useUI((s) => s.ghostLayerIds)
  const zoom = useUI((s) => s.zoomPercent)
  const [settled, setSettled] = useState(0)

  useEffect(() => {
    const timer = window.setTimeout(() => setSettled((n) => n + 1), SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [ghostIds, zoom])

  // The inputs are what tell it to look again, not what it reads.
  // oxlint-disable-next-line react/exhaustive-deps
  return useMemo(() => unrevealedLayerIds(), [ghostIds, zoom, settled])
}
