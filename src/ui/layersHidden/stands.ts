import { useMemo } from 'react'
import { roomThatShows } from '../../model/layerRoom'
import type { StageGaps } from '../../model/stageGaps'
import type { Layer } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'
import { raisedOf } from '../chrome/statusText'
import type { Raised } from '../chrome/statusText'

/**
 * The list "Layers hidden here" (docs/ARCHITECTURE.md §4.17): whether it stands, and with which layers. This
 * is the one place that answers it. The list draws these layers; the corner of the status bar and the chip of
 * the simple UI ask `useListStands` and leave the layers hidden here to the list for as long as it stands.
 *
 * And the block that stands in the list's place while layers are raised and none is hidden here: whether it
 * stands, and for which raised layers (`raisedToPutBack`); and whether the list ends with the row that puts
 * every layer back (`listEndsWithPutBack`).
 */

type Shown = Pick<UIState, 'showUI' | 'presenting' | 'exporting'>

/**
 * Nothing of this corner is drawn with the interface off, while someone presents, or while a picture or a film
 * of the stage is made. The command that hides the layer in hand in this window asks it too
 * (src/commands/defs/layerHide.ts): it hides a layer only where the list can stand and show the way back.
 */
export function cornerDrawn(ui: Shown): boolean {
  return ui.showUI && !ui.presenting && !ui.exporting
}

/**
 * The layers of the list, the top layer first: those of the drawing on the stage that are hidden here. None
 * where the list does not stand: nothing is hidden here, or the interface is off, someone presents, or a
 * picture or a film of the stage is being made. A layer that the drawing does not hold has no row.
 */
export function layersListed(layers: readonly Layer[], ui: Shown & Pick<UIState, 'asideLayerIds'>): Layer[] {
  if (!cornerDrawn(ui)) return []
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

/**
 * The raised layers that the block names and its button puts back, bottom to top: those with room of their own under them
 * (`room`: the room under layers on the stage that shows, by the layer's id). None where the block does not stand: no
 * layer is raised, a layer is hidden here (the list has that place), the view is flat (a raise does not show
 * there), or nothing of the corner is drawn.
 */
export function raisedToPutBack(layers: readonly Layer[], room: StageGaps, ui: Shown & Pick<UIState, 'asideLayerIds' | 'viewMode'>): Raised[] {
  if (!cornerDrawn(ui) || ui.viewMode !== '3d' || layersListed(layers, ui).length > 0) return []
  return raisedOf(layers, room)
}

/** `raisedToPutBack` for a component: asked again when the layers, their room that shows, the set, the view or one of the three states changes. */
export function useRaisedToPutBack(): readonly Raised[] {
  const layers = useDoc((s) => s.doc.layers)
  const room = useDoc((s) => roomThatShows(s.doc))
  const asideLayerIds = useUI((s) => s.asideLayerIds)
  const viewMode = useUI((s) => s.viewMode)
  const showUI = useUI((s) => s.showUI)
  const presenting = useUI((s) => s.presenting)
  const exporting = useUI((s) => s.exporting)
  return useMemo(() => raisedToPutBack(layers, room, { asideLayerIds, viewMode, showUI, presenting, exporting }), [layers, room, asideLayerIds, viewMode, showUI, presenting, exporting])
}

/**
 * Whether the list ends with the row that puts every layer back: the list stands, and a layer of the drawing
 * on the stage is raised. In the flat view too, where a raise does not show: the status bar says it there.
 */
export function listEndsWithPutBack(layers: readonly Layer[], room: StageGaps, ui: Shown & Pick<UIState, 'asideLayerIds'>): boolean {
  return layersListed(layers, ui).length > 0 && raisedOf(layers, room).length > 0
}

/** `listEndsWithPutBack` for a component: asked again when the layers, their room that shows, the set or one of the three states changes. */
export function useListEndsWithPutBack(): boolean {
  const layers = useDoc((s) => s.doc.layers)
  const room = useDoc((s) => roomThatShows(s.doc))
  const asideLayerIds = useUI((s) => s.asideLayerIds)
  const showUI = useUI((s) => s.showUI)
  const presenting = useUI((s) => s.presenting)
  const exporting = useUI((s) => s.exporting)
  return listEndsWithPutBack(layers, room, { asideLayerIds, showUI, presenting, exporting })
}
