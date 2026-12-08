import type { Layer } from '../../model/types'
import { nameOf } from '../../scene/stage/sheets/layerCut'
import { messageLife } from '../../store/uiStore'

/** What the sign reads of a layer. */
type Said = Pick<Layer, 'name' | 'visible' | 'locked'>

/**
 * What the stage says of the layer in hand: its name, and after it what will happen there, in plain words. A
 * hidden or a locked layer takes no new shapes (`layerForNewShapes` of src/commands/context.ts refuses them, the
 * hidden layer first, and says how to carry on once a shape is dropped): the sign says it before the drop.
 */
export function layerSignWords(layer: Said): { name: string; after: string } {
  const name = nameOf(layer.name)
  if (!layer.visible) return { name, after: ': hidden, show it to add shapes' }
  if (layer.locked) return { name, after: ': locked, unlock it to add shapes' }
  return { name, after: ': new shapes go here' }
}

/** How long those words stay once they are said, in milliseconds: as long as a message of their length stays. */
export function layerSignStays(layer: Said): number {
  const { name, after } = layerSignWords(layer)
  return messageLife(name + after)
}
