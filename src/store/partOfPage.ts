import { partsOfPage } from '../model/layersApart'
import type { PartOfPage } from '../model/layersApart'
import type { ID, Vec2 } from '../model/types'
import { downOnStage, goesDownWith } from './apartOnStage'
import { useDoc } from './docStore'
import { useUI } from './uiStore'

/**
 * WHICH LAYER A PLACE OF THE PAGE BELONGS TO, where the flat view lays the layers apart: the one whose part it lies
 * in, and between two parts the nearer. A new thing lands there and not on the layer in hand, which may be drawn
 * far away. A layer in hand that has no shape yet has no part to point at, so it takes the thing itself. Everywhere
 * else the answer is the layer in hand, as it always was.
 */
export function layerOfPlace(at: Vec2): ID {
  return partOf(at).layer
}

/** The same layer, with the place of the file that belongs to that place of the page: for whoever plans on the file. */
export function placeInFile(at: Vec2): { layer: ID; at: Vec2 } {
  const { layer, down } = partOf(at)
  return { layer, at: { x: at.x, z: at.z - down } }
}

/** The layer, and how far down the page the part goes that the place lies in. */
function partOf(at: Vec2): { layer: ID; down: number } {
  const { doc } = useDoc.getState()
  const inHand = useUI.getState().activeLayerId
  const ways = downOnStage(doc)
  const parts = ways && ways.size > 0 ? partsOfPage(doc, ways) : []
  const away = ({ from, to }: PartOfPage): number => Math.max(from - at.z, at.z - to, 0)
  const [part] = parts.filter(({ shown }) => shown.length > 0).sort((a, b) => away(a) - away(b))
  if (!part) return { layer: inHand, down: 0 }
  const hasPart = parts.some(({ layers }) => layers.includes(inHand))
  return { layer: hasPart && !part.layers.includes(inHand) ? part.shown[0] : inHand, down: part.down }
}

/**
 * Takes the layer in hand that a new thing at that place of the page lands on, and answers it. Whoever makes the
 * thing goes on as it does for the layer in hand: it says what stands in the way there, and lands on it.
 */
export function takeLayerOfPlace(at: Vec2): ID {
  const { layer, down } = partOf(at)
  // An empty layer takes the thing at the place that belongs to the part it was let go in: over what it was put beside.
  if (down > 0) goesDownWith(useDoc.getState().doc, layer, down)
  if (useUI.getState().activeLayerId !== layer) useUI.getState().setActiveLayer(layer)
  return layer
}
