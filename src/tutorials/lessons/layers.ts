import { tiny } from '../../samples/testing'
import { cutLayerOf } from '../../scene/stage/sheets/layerCut'
import { selectionIs, shapeNamed } from '../facts'
import type { Facts, Tutorial } from '../types'
import { heightOf, layerOf } from './shared/facts'
import { asPractice } from './shared/practice'
import { rowOf } from './shared/row'
import { addLayerAbove, sendToLayerAbove } from './shared/tasks'

/**
 * "Layers and 3D": the layers of a drawing, in Basic. On three shapes on one layer, Client, Route and Database,
 * the person selects a shape, adds a layer above, puts the shape on it, looks at the two layers in 3D, goes to
 * the layer below, shows only that layer and those beneath it, shows all again, and lays the drawing flat.
 *
 * Each task was carried out by real keys in the app before it was written down. What the app does that the
 * order of the tasks stands on: "Add layer above" keeps the selection and makes the new layer the active one,
 * so the shape is moved up before the layer below is gone to; and the cut stands at the ACTIVE layer, so it is
 * asked for on the lower one, where it takes something away: the layer above with Database on it (and the
 * selection with it: a shape that is not on the stage is not selected).
 *
 * The cut has a second door, the pointer held down on a layer's row or name tab. It is a hold and a letting go
 * at the layer under the pointer, not at the active one, so the sentence names the key and the row of the Layers
 * menu, which both act on the active layer; done by the hold, the task is done all the same (`cutLayerOf` is the
 * app's own rule for where the cut is).
 */

/** The cut is on the stage: pinned by the key, or held by the pointer. */
const cut = (facts: Facts): boolean => cutLayerOf(facts.ui, facts.doc) !== null

export const tutorial: Tutorial = {
  ...rowOf('layers'),
  drawing: () => asPractice(tiny()),
  opens: { mode: '2d' },
  tasks: [
    {
      id: 'select',
      say: 'Click Database, or press {select.next} until it is marked.',
      point: { shape: 'Database' },
      keys: [{ select: 'Database' }],
      done: (now) => selectionIs(now, ['Database']),
    },
    {
      id: 'add',
      ...addLayerAbove,
      then: 'A new layer, above the one you were on; it is the active one.',
    },
    {
      id: 'lift',
      ...sendToLayerAbove,
      then: 'Database stands on the new layer now.',
      done: (now, began) => layerOf(now, shapeNamed(now, 'Database')) > layerOf(began, shapeNamed(began, 'Database')),
    },
    {
      id: 'threeD',
      say: 'Press {view.3d}, or 3D at the top.',
      then: 'The layers are sheets, one above the other.',
      point: { place: 'top.mode' },
      keys: [{ run: 'view.3d' }],
      done: (now) => now.ui.viewMode === '3d',
    },
    {
      id: 'down',
      say: 'Press {layer.down}, or click the lower layer in the list on the right.',
      then: 'The active layer is the one you draw on.',
      point: { place: 'side.layerBelow' },
      keys: [{ run: 'layer.down' }],
      // The active layer is one that was there as the task began, beneath the one that was active then.
      done: (now, began) => {
        const is = heightOf(began, now.ui.activeLayerId)
        return is >= 0 && is < heightOf(began, began.ui.activeLayerId)
      },
    },
    {
      id: 'peek',
      say: 'Press {layer.cut}, or choose “{title:layer.cut}” in the Layers menu. Do it again to show all.',
      point: { menu: 'layers', row: 'layer.cut' },
      keys: [{ run: 'layer.cut' }, { run: 'layer.cut' }],
      done: [(now) => cut(now), (now) => !cut(now)],
    },
    {
      id: 'flat',
      say: 'Press {view.2d}, or 2D at the top, to lay the drawing flat again.',
      point: { place: 'top.mode' },
      keys: [{ run: 'view.2d' }],
      done: (now) => now.ui.viewMode === '2d',
    },
  ],
}
