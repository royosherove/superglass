import { expect, it } from 'vitest'
import { applyOps } from '../../../api/ops'
import { createDocument } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'
import { planArrangement } from './arrangeShapes'

/** A made-up bakery on two layers. */
function bakery(layersApart: boolean): ArchDocument {
  const labels = ['till', 'phone', 'orders', 'rounds']
  return applyOps(createDocument('Bakery'), [
    ...(layersApart ? [{ op: 'setSettings', layersApart: true }] : []),
    { op: 'addLayer', name: 'Staff' },
    { op: 'addLayer', name: 'Front' },
    ...labels.map((id, at) => ({ op: 'addShape', id, label: id, kind: 'box', layer: at < 2 ? 'Front' : 'Staff', position: { x: at * 300, z: at * 200 } })),
    { op: 'connect', from: 'till', to: 'orders' },
    { op: 'connect', from: 'phone', to: 'rounds' },
  ]).doc
}

const all = (doc: ArchDocument) => new Set(Object.keys(doc.nodes))

it.each([['everything', null], ['chosen shapes', ['till', 'phone', 'orders', 'rounds']]] as const)('%s arranged by hand stands over its partner where the layers lie apart in the flat view', (_name, selection) => {
  for (const apart of [true, false]) {
    const doc = bakery(apart)
    const plan = planArrangement(doc, { direction: 'right', selection, movable: all(doc), reach: new Set(Object.keys(doc.edges)) })
    expect(plan.refusal).toBeUndefined()
    const at = { ...doc.nodes, ...plan.nodes }
    const over = at.till.position.x === at.orders.position.x && at.till.position.z === at.orders.position.z
    expect(over).toBe(apart)
  }
})
