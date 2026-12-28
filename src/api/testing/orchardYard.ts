import { createDocument } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { applyOps } from '../ops'

/**
 * A drawing in three phases, "Spring", "Summer" and "Autumn", with one of each shape that an edit from a phase
 * on may meet: for the rows of "fromPhase" of updateShape. Spring is the first.
 */

/** The ids of the three phases, in their order. */
export const SEASONS = { spring: 'p1', summer: 'p2', autumn: 'p3' } as const

/** The diagram inside "Press". */
export const INSIDE_PRESS = 'g1'

let made: ArchDocument | undefined

export function orchardYard(): ArchDocument {
  made ??= applyOps(createDocument('Orchard yard'), [
    { op: 'setPhase', name: 'Spring' },
    { op: 'setPhase', name: 'Summer' },
    { op: 'setPhase', name: 'Autumn' },
    { op: 'addShape', id: 'press', label: 'Press', kind: 'box', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'vat', label: 'Vat', concept: 'database', position: { x: 400, z: 0 } },
    { op: 'addShape', id: 'cart', label: 'Cart', kind: 'box', position: { x: 800, z: 0 } },
    { op: 'addShape', id: 'field', label: 'Field', kind: 'zone', position: { x: 0, z: 1200 }, size: { width: 600, depth: 400 } },
    { op: 'addShape', id: 'memo', label: 'Mind the wasps', kind: 'note', position: { x: 800, z: 400 } },
    { op: 'addShape', id: 'lamp', label: 'Lamp', kind: 'box', position: { x: 1200, z: 0 }, phase: 'Summer' },
    { op: 'addShape', id: 'tarp', label: 'Tarp', kind: 'box', position: { x: 1600, z: 0 }, until: 'Autumn' },
    { op: 'connect', id: 'pv', from: 'press', to: 'vat', waypoints: [{ x: 200, z: -100 }] },
    { op: 'connect', id: 'vc', from: 'vat', to: 'cart' },
    { op: 'setSankey', id: 'juice', links: [{ from: 'Apples', to: 'Must', value: 3 }] },
    { op: 'createSubDiagram', shape: 'press', name: 'Inside Press' },
    { op: 'addShape', id: 'screw', label: 'Screw', kind: 'box', diagram: 'Inside Press', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'plate', label: 'Plate', kind: 'box', diagram: 'Inside Press', position: { x: 400, z: 0 } },
    { op: 'addShape', id: 'tray', label: 'Tray', kind: 'zone', diagram: 'Inside Press', position: { x: 0, z: 900 }, size: { width: 500, depth: 300 } },
    { op: 'connect', id: 'sp', from: 'screw', to: 'plate', diagram: 'Inside Press', waypoints: [{ x: 200, z: 90 }] },
    { op: 'createSubDiagram', shape: 'lamp', name: 'Inside Lamp' },
    { op: 'addShape', id: 'wick', label: 'Wick', kind: 'box', diagram: 'Inside Lamp', position: { x: 0, z: 0 } },
  ]).doc
  return structuredClone(made)
}

/** The yard in which "Vat" is renamed and "Cart" stands elsewhere from Summer on, and "Cart" is another shape and has another size from Autumn on. */
export function orchardYardThatDiffers(): ArchDocument {
  const doc = orchardYard()
  doc.nodes.vat.later = [{ from: SEASONS.summer, label: 'Big vat' }]
  doc.nodes.cart.later = [
    { from: SEASONS.summer, position: { x: 800, z: 200 } },
    { from: SEASONS.autumn, kind: 'cylinder', size: { width: 222 } },
  ]
  return doc
}

/** The shapes of one diagram of the document with its main diagram open. */
export const shapesOfDiagram = (doc: ArchDocument, diagram: ID | null): ArchDocument['nodes'] => (diagram === null ? doc.nodes : (doc.diagrams?.[diagram].nodes ?? {}))
