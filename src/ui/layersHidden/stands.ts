import { useMemo } from 'react'
import type { Layer } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'

/**
 * The list "Layers hidden here" (docs/ARCHITECTURE.md §4.17): whether it stands, and with which layers. This
 * is the one place that answers it. The list draws these layers; the corner of the status bar and the chip of
 * the simple UI ask `useListStands` and leave the layers hidden here to the list for as long as it stands.
 */

/**
 * The layers of the list, the top layer first: those of the drawing on the stage that are hidden here. None
 * where the list does not stand: nothing is hidden here, or the interface is off, someone presents, or a
 * picture or a film of the stage is being made. A layer that the drawing does not hold has no row.
 */
export function layersListed(layers: readonly Layer[], ui: Pick<UIState, 'asideLayerIds' | 'showUI' | 'presenting' | 'exporting'>): Layer[] {
  if (!ui.showUI || ui.presenting || ui.exporting) return []
  return layers.filter((layer) => ui.asideLayerIds.includes(layer.id)).reverse()
}

/** `layersListed` for a component: asked again when the layers, the set or one of the three states changes. */
export function useLayersListed(): readonly Layer[] {
  const layers = useDoc((s) => s.doc.layers)
  const asideLayerIds = useUI((s) => s.asideLayerIds)
  const showUI = useUI((s) => s.showUI)
  const presenting = useUI((s) => s.presenting)
  const exporting = useUI((s) => s.exporting)
  return useMemo(() => layersListed(layers, { asideLayerIds, showUI, presenting, exporting }), [layers, asideLayerIds, showUI, presenting, exporting])
}

/** Whether the list stands: it has a row. */
export function useListStands(): boolean {
  return useLayersListed().length > 0
}
