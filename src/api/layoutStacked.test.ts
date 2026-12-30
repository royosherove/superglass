import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { checkReport } from './check'
import { applyOps } from './ops'

/** A layout of a drawing whose layers lie apart in the flat view stands each shape over its partner. The shop is made up. */

const LAY_OUT = { op: 'layout', force: true }

/** A bakery on three layers, its shapes set down anywhere: what customers see, what the staff runs, what it is kept on. */
function bakery(layersApart: boolean): ArchDocument {
  const shapes: Array<[string, string, string]> = [
    ['window', 'Shop window', 'Front'], ['till', 'Till', 'Front'], ['phone', 'Phone orders', 'Front'],
    ['orders', 'Orders', 'Staff'], ['oven', 'Oven plan', 'Staff'], ['round', 'Delivery round', 'Staff'],
    ['book', 'Order book', 'Stores'], ['flour', 'Flour stock', 'Stores'], ['map', 'Street map', 'Stores'],
  ]
  const joined = [['window', 'orders'], ['till', 'oven'], ['phone', 'round'], ['orders', 'book'], ['oven', 'flour'], ['round', 'map'], ['window', 'till'], ['orders', 'oven']]
  return applyOps(createDocument('Bakery'), [
    ...(layersApart ? [{ op: 'setSettings', layersApart: true }] : []),
    ...['Stores', 'Staff', 'Front'].map((name) => ({ op: 'addLayer', name })),
    ...shapes.map(([ref, label, layer], at) => ({ op: 'addShape', id: ref, label, layer, kind: 'box', position: { x: (at * 340) % 1200, z: (at % 3) * 260 } })),
    ...joined.map(([from, to]) => ({ op: 'connect', from, to })),
    LAY_OUT,
  ]).doc
}

const called = (doc: ArchDocument, label: string): NodeItem => Object.values(doc.nodes).find((node) => node.label === label)!
const PAIRS = [['Shop window', 'Orders'], ['Till', 'Oven plan'], ['Phone orders', 'Delivery round'], ['Orders', 'Order book'], ['Oven plan', 'Flour stock'], ['Delivery round', 'Street map']] as const

describe('a layout with the layers laid apart in the flat view', () => {
  it('stands each shape over its partner on the layer below', () => {
    const doc = bakery(true)
    for (const [over, under] of PAIRS) expect(called(doc, over).position, over).toEqual(called(doc, under).position)
    expect(checkReport(doc).findings).toEqual([])
  })

  it('keeps the shapes of one layer clear of one another where they want one place', () => {
    let doc = applyOps(createDocument('Bakery'), [
      { op: 'setSettings', layersApart: true },
      { op: 'addLayer', name: 'Stores' },
      { op: 'addLayer', name: 'Front' },
      { op: 'addShape', id: 'book', label: 'Order book', layer: 'Stores' },
      ...['Till', 'Phone', 'Window', 'Stall'].flatMap((label) => [{ op: 'addShape', id: label, label, layer: 'Front' }, { op: 'connect', from: label, to: 'book' }]),
    ]).doc
    doc = applyOps(doc, [LAY_OUT]).doc
    expect(checkReport(doc).findings.filter(({ kind }) => kind === 'overlap' || kind === 'stacked')).toEqual([])
    const front = ['Till', 'Phone', 'Window', 'Stall'].map((label) => called(doc, label).position)
    // Side by side, around the shape that all of them go to.
    const middle = front.reduce((sum, at) => sum + at.x, 0) / 4
    expect(Math.abs(middle - called(doc, 'Order book').position.x)).toBeLessThanOrEqual(60)
  })

  it('keeps the layers clear of one another on the page while the setting is off', () => {
    const doc = bakery(false)
    expect(checkReport(doc).findings.filter(({ kind }) => kind === 'stacked')).toEqual([])
    for (const [over, under] of PAIRS) expect(called(doc, over).position, over).not.toEqual(called(doc, under).position)
  })

  it('gives the same places when it is asked again', () => {
    const doc = bakery(true)
    const again = applyOps(doc, [LAY_OUT]).doc
    expect(Object.values(again.nodes).map(({ position }) => position)).toEqual(Object.values(doc.nodes).map(({ position }) => position))
  })

  it('arranges named shapes over a shape that stays on another layer, and never on one of their own', () => {
    const doc = bakery(true)
    const { doc: moved } = applyOps(doc, [{ op: 'layout', shapes: [called(doc, 'Shop window').id, called(doc, 'Till').id] }])
    expect(checkReport(moved).findings.filter(({ kind }) => kind === 'overlap' || kind === 'stacked')).toEqual([])
  })
})
