import type { Layer } from '../../model/types'
import { useVisuals } from '../../scene/interaction/visuals'
import { useDoc } from '../../store/docStore'
import { layerOfPlace } from '../../store/partOfPage'
import { useActiveLayer } from '../../store/selectors'

/**
 * The layer that a new shape lands on, for what names it: the layer in hand. While an armed shape is over a flat view
 * that lays the layers apart it is the layer of the part that the shape is over, which takes it when it is let go.
 */
export function useLandingLayer(): Layer | undefined {
  const inHand = useActiveLayer()
  const under = useVisuals((s) => (s.ghost ? layerOfPlace(s.ghost) : null))
  const over = useDoc((s) => (under === null ? undefined : s.doc.layers.find((layer) => layer.id === under)))
  return over ?? inHand
}
