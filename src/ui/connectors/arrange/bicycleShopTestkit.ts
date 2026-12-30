import { createFromOps } from '../../../api/ops'
import { FIRST_LAYER_NAME } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'

/**
 * A made-up bicycle shop with six things that the check finds: the layer it started with is empty, a line runs
 * through the stand and its label lies on it, two shapes overlap, a zone holds nothing and a name is too long
 * for its shape. "Fix lines and layers" cures the first three. For tests, in the browser too.
 */
export function bicycleShop(): ArchDocument {
  const { doc } = createFromOps('Bicycle shop', [
    { op: 'addLayer', id: 'floor', name: 'Shop floor' },
    ...(
      [
        ['desk', 'Front desk', 0, 0],
        ['stand', 'Repair stand', 260, 0],
        ['bench', 'Work bench', 520, 0],
        ['pumps', 'Pumps', 0, 260],
        ['tyres', 'Tyres', 60, 280],
        ['till', 'Till', 520, 260],
      ] as const
    ).map(([id, label, x, z]) => ({ op: 'addShape' as const, kind: 'box' as const, layer: 'floor', id, label, position: { x, z } })),
    { op: 'addShape', kind: 'box', layer: 'floor', id: 'parts', label: 'Spokes, chains, saddles, brake blocks, bells, lamps, locks, racks, mudguards and handlebar tape', size: { width: 60, depth: 40 }, position: { x: 260, z: 260 } },
    { op: 'addShape', kind: 'zone', layer: 'floor', id: 'yard', label: 'Yard', size: { width: 160, depth: 120 }, position: { x: 820, z: 0 } },
    { op: 'connect', id: 'card', from: 'desk', to: 'bench', label: 'job card', routing: 'straight', fromSide: 'e', toSide: 'w' },
    { op: 'connect', id: 'bill', from: 'bench', to: 'till', label: 'bill' },
  ])
  // A batch takes the layer that a drawing starts with away where nothing is on it: a shop that was drawn by hand still has it.
  return { ...doc, layers: [{ ...doc.layers[0], id: 'first', name: FIRST_LAYER_NAME }, ...doc.layers] }
}
