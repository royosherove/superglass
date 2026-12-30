import { applyOps, createFromOps } from '../src/api'
import type { OpName } from '../src/api'

/** A diagram on which every example in the table applies. */
export function fixture() {
  return createFromOps('Checkout', [
    { op: 'addLayer', name: 'Agents' },
    { op: 'addLayer', name: 'Scratch' },
    { op: 'addLayer', name: 'Data', where: 'below' },
    { op: 'addShape', concept: 'client', label: 'Web shop' },
    { op: 'addShape', concept: 'gateway', label: 'API gateway' },
    { op: 'addShape', concept: 'service', label: 'Orders' },
    { op: 'addShape', concept: 'service', label: 'Payments' },
    { op: 'addShape', concept: 'service', label: 'Shipping' },
    { op: 'addShape', kind: 'cylinder', label: 'Ledger' },
    { op: 'addShape', kind: 'note', label: 'Extra', layer: 'Scratch' },
    { op: 'addShape', concept: 'database', label: 'Orders DB' },
    { op: 'addShape', concept: 'cache', label: 'Sessions' },
    { op: 'connect', from: 'API gateway', to: 'Orders' },
    { op: 'connect', from: 'Orders', to: 'Orders DB' },
    { op: 'connect', from: 'Orders', to: 'Payments' },
    { op: 'connect', from: 'Payments', to: 'Ledger' },
    { op: 'addLoop', home: 'API gateway', end: 'Payments' },
    { op: 'createSubDiagram', shape: 'Payments' },
    { op: 'addShape', label: 'Card check', diagram: 'g1' },
    { op: 'saveView', name: 'Overview' },
    { op: 'setScenario', scenario: 'Checkout', steps: [{ hop: 'API gateway -> Orders', say: 'The order arrives.' }, { hop: 'Orders -> Payments', say: 'It is paid.' }], whatIfs: [{ name: 'Two at payments', changes: [{ shape: 'Payments', set: { workers: 2 } }] }] },
    { op: 'setWorkKind', id: 'parcel' },
    { op: 'setMovie', movie: 'Launch film', story: 'Checkout', make: 'auto' },
    { op: 'setDecision', title: 'Orders are kept for seven years' },
    { op: 'setPhase', name: 'Today' },
    { op: 'setPhase', name: 'Pilot' },
    { op: 'groupShapes', shapes: ['Web shop', 'API gateway'] },
  ]).doc
}

/**
 * What is done to the drawing only for the example of one operation: a copy for the operation that brings one up to date, a Sankey for the operation that removes one (a
 * layout of the whole drawing would move its bars), and the note clear of the shape under it for the one that says
 * what it leaves.
 */
const STANDS_FIRST: Partial<Record<OpName, object[]>> = {
  updateFromOriginal: [{ op: 'insertDiagram', from: 'bakery', shape: 'Orders' }],
  removeSankey: [{ op: 'setSankey', links: [{ from: 'Income', to: 'Spent', value: 5 }] }],
  setNotation: [{ op: 'addShape', concept: 'schedule' }],
  fix: [{ op: 'updateShape', shape: 'Extra', position: { x: 4000, z: 0 } }],
}

/** The workspace that the examples are written for: it has one other diagram. */
export const WORKSPACE = { originals: { itself: 'checkout', read: new Map([['bakery', { doc: createFromOps('Bakery', [{ op: 'addShape', concept: 'service', label: 'Oven' }]).doc }]]), there: [] } }

/** The drawing that the example of an operation is applied to. */
export const drawingFor = (op: OpName) => applyOps(fixture(), STANDS_FIRST[op] ?? [], WORKSPACE).doc
