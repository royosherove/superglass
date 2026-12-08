import type { Task } from '../../types'
import { addedLayerAbove } from './facts'

/**
 * What more than one lesson asks a person to do, in the same words. A lesson gives such a task its id and says
 * what to look at once it is done.
 */

/** "Add layer above", by its key or by its button over the list of layers, which the ring stands round: done by a new layer that lies above another. */
export const addLayerAbove: Pick<Task, 'say' | 'point' | 'keys' | 'done'> = {
  say: 'Press {layer.addAbove}, or the button “{title:layer.addAbove}” on the right.',
  point: { place: 'side.addLayer' },
  keys: [{ run: 'layer.addAbove' }],
  done: addedLayerAbove,
}

/** "Move selection to the layer above", by its key or by its row in the Layers menu. A lesson says which shape it is done for. */
export const sendToLayerAbove: Pick<Task, 'say' | 'point' | 'keys'> = {
  say: 'Press {layer.sendUp}, or choose “{title:layer.sendUp}” in the Layers menu.',
  point: { menu: 'layers', row: 'layer.sendUp' },
  keys: [{ run: 'layer.sendUp' }],
}
