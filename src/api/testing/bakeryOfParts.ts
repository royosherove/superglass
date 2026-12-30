import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { applyOps } from '../ops'

/** Three figures of a made-up bakery, each a plain list of parts: a box on legs, a box with a roof, a box on wheels. */
export const OVEN = [
  { is: 'box', at: [0, 20, 0], size: [60, 40, 40], colour: '#b5523b' },
  { is: 'cylinder', at: [15, 40, 0], size: [10, 30], colour: '#5a5f66' },
]
export const COUNTER = [
  { is: 'box', at: [0, 15, 0], size: [90, 30, 30], colour: '#c9a26b' },
  { is: 'box', at: [0, 30, 0], size: [96, 4, 36], colour: '#f3ead8' },
]
export const VAN = [
  { is: 'box', at: [0, 12, 0], size: [80, 34, 36], colour: '#3f7d8c' },
  { is: 'box', at: [48, 8, 0], size: [18, 22, 34], colour: '#2f5d69' },
]

/** An empty drawing with one layer. */
export function emptyBakery(): ArchDocument {
  const doc = createDocument('Bakery')
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return doc
}

/** An order, then the oven, the counter and the van as figures, joined in a line. `concepts`: what each figure is, where it is said as it is made. */
export function bakery(concepts: { oven?: string; counter?: string; van?: string } = {}): ArchDocument {
  const figure = (id: 'oven' | 'counter' | 'van', label: string, parts: unknown) => ({ op: 'addShape', id, label, parts, ...(concepts[id] && { concept: concepts[id] }) })
  return applyOps(emptyBakery(), [
    { op: 'addShape', id: 'order', label: 'Order', concept: 'step' },
    figure('oven', 'Oven', OVEN),
    figure('counter', 'Counter', COUNTER),
    figure('van', 'Van', VAN),
    { op: 'connect', id: 'bake', from: 'order', to: 'oven' },
    { op: 'connect', id: 'serve', from: 'oven', to: 'counter' },
    { op: 'connect', id: 'carry', from: 'counter', to: 'van' },
  ]).doc
}
