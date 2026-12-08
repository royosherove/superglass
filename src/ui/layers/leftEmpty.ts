import { layersLeftEmpty, leftEmptySentence, thingsOnLayers, type LeftEmpty } from '../../model/layersLeft'
import type { ArchDocument, ID } from '../../model/types'
import { historyStep, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/** The document and the steps under it, at one moment of the store. */
interface Moment {
  doc: ArchDocument
  past: readonly ArchDocument[]
}

/** The layers one edit took the last thing off, and the one layer their things went to (null when they are gone or went apart). */
export interface WentEmpty extends LeftEmpty {
  to: ID | null
}

/** The one layer of `after` on which the things that stood on `layers` in `before` stand now. */
function whereTheyWent(before: ArchDocument, after: ArchDocument, layers: ReadonlySet<ID>): ID | null {
  const homes = new Set<ID>()
  for (const node of Object.values(before.nodes)) {
    const now = after.nodes[node.id]
    if (layers.has(node.layerId) && now) homes.add(now.layerId)
  }
  const [home] = homes
  return homes.size === 1 && after.layers.some((layer) => layer.id === home) ? home : null
}

/**
 * What the edit that made `now` out of `was` left empty, or null when it emptied no layer.
 *
 * The store lays an edit that takes the last thing off a layer and the layer's going as two steps of history
 * in one change (store/docStore.ts, `withoutLayersLeftEmpty`), so the two steps on top are read; any other
 * edit lays one, and then only a locked layer can have been left empty. A layer a person deletes when it is
 * empty already is one step: it is no answer.
 */
export function wentEmpty(now: Moment, was: Moment): WentEmpty | null {
  const top = now.past[now.past.length - 1]
  const under = now.past[now.past.length - 2]
  const topWas = was.past[was.past.length - 1]
  if (!top || top === topWas) return null
  const twoSteps = under !== undefined && under !== topWas
  const [before, after] = twoSteps ? [under, top] : [top, now.doc]
  if ((before.openDiagramId ?? null) !== (after.openDiagramId ?? null)) return null
  const left = layersLeftEmpty(thingsOnLayers(before.nodes), after)
  const gone = left.gone.filter((layer) => !now.doc.layers.some((one) => one.id === layer.id))
  if (gone.length === 0 && left.locked.length === 0) return null
  return { gone, locked: left.locked, to: whereTheyWent(before, after, new Set(gone.map((layer) => layer.id))) }
}

/** True while a deed runs that says in its own sentence which layers it left empty: the app's sentence is not said beside it. */
let saidByItsDeed = false

/**
 * Runs a deed that says itself what it left empty (Delete in the simple UI: src/commands/defs/edit.ts), and
 * answers what that was, or null when it emptied no layer. The layer in hand follows the things as ever.
 */
export function leftEmptyBy(deed: () => void): WentEmpty | null {
  const { doc, past } = useDoc.getState()
  saidByItsDeed = true
  try {
    deed()
  } finally {
    saidByItsDeed = false
  }
  return wentEmpty(useDoc.getState(), { doc, past })
}

// The app says it once and the layer in hand follows the things. The stage and the Layers pane need nothing:
// they draw the document, which lost the layer in the same change.
useDoc.subscribe((now, was) => {
  if (historyStep()) return
  const left = wentEmpty(now, was)
  if (!left) return
  const ui = useUI.getState()
  // Where the things are gone the nearest layer takes the hand (store/sync.ts).
  if (left.to && left.gone.some((layer) => layer.id === ui.activeLayerId)) ui.setActiveLayer(left.to)
  if (!saidByItsDeed) ui.toast(leftEmptySentence(left))
})
