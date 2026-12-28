import { quoted } from '../api/labelSaid'
import { DID } from '../api/view'
import { storeySpan } from '../model/storey'
import type { ArchDocument, ID } from '../model/types'
import { layersAboveCut } from '../scene/layerDive'
import { clearCut } from '../scene/stage/sheets/layerCut'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { cutShowing } from '../ui/layers/layerMath'
import { layCut } from './viewReach'

/*
 * The cut of a `focusLayers` action on the page: the stack is cut at one layer, so that it and the layers beneath
 * it show, or the cut is taken away, whoever laid it, each by the road of the person's own command. It is a way of
 * looking: nothing is written into the drawing, and the answer is always a sentence that says what shows then.
 */

/** What the action answers of its own; what shows under a cut with no layer beside it is in the words of the status bar. */
export const CUT_SAID = {
  none: 'no cut stands',
  gone: (name: string, back: number): string => `the cut at ${quoted(name)} is gone${back > 0 ? `: ${back} ${back === 1 ? 'layer' : 'layers'} above it ${back === 1 ? 'is' : 'are'} back` : ''}`,
} as const

/** What shows where layers stand beside the one of the cut: they are counted, and the name stands whole in its quotes. */
function besideSaid(name: string, beneath: number, hidden: boolean, mates: number): string {
  const beside = `${mates} ${mates === 1 ? 'layer' : 'layers'} beside it`
  if (hidden) return `${name} is hidden: showing ${beside}${beneath > 0 ? ` and ${beneath} beneath` : ''}`
  return beneath > 0 ? `Showing ${name}, ${beside} and ${beneath} beneath` : `Showing ${name} and ${beside}`
}

/** What a cut at a layer leaves on the stage of this page: a layer that the drawing or this page hides is not counted. */
function showingSaid(doc: ArchDocument, at: number): string {
  const { asideLayerIds } = useUI.getState()
  const shown = doc.layers.map((layer) => layer.visible && !asideLayerIds.includes(layer.id))
  const storey = storeySpan(doc.layers, at)
  const count = (from: number, to: number): number => shown.slice(from, to).filter(Boolean).length
  const name = quoted(doc.layers[at].name)
  const beneath = count(0, storey.from)
  const mates = count(storey.from, storey.to) - (shown[at] ? 1 : 0)
  return mates > 0 ? besideSaid(name, beneath, !shown[at], mates) : cutShowing(name, beneath, !shown[at])
}

/** Takes the cut away. */
function endCut(): string {
  const { doc } = useDoc.getState()
  const ui = useUI.getState()
  const layer = doc.layers.find((one) => one.id === ui.layerCutId)
  const above = new Set<ID>(layersAboveCut(doc, ui.layerCutId))
  const back = doc.layers.filter((one) => above.has(one.id) && one.visible && !ui.asideLayerIds.includes(one.id)).length
  if (!clearCut() || !layer) return `${DID.nothing}; ${CUT_SAID.none}`
  return `${DID.done}; ${CUT_SAID.gone(layer.name, back)}`
}

/**
 * Obeys the cut of a `focusLayers` action, judged again here because it came over the network: false for what is
 * neither null nor a layer of the drawing on the stage. The same cut asked twice stays, and there is nothing to do.
 */
export function applyCut(cut: unknown): string | false {
  if (cut === null) return endCut()
  const { doc } = useDoc.getState()
  const at = doc.layers.findIndex((layer) => layer.id === cut)
  if (at < 0) return false
  const { id } = doc.layers[at]
  const stands = useUI.getState().layerCutId === id
  if (!stands) layCut(id)
  return `${stands ? DID.nothing : DID.done}; ${showingSaid(doc, at)}`
}
