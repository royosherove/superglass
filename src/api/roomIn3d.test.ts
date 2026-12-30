import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps, createFromOps, type Op } from './ops'
import { crowdedIn3d } from './roomIn3d'

/** What hides something in the 3D view of a drawing of several layers, and the gaps that a layout leaves for it. The shops are made up. */

function shop(layers: string[], shapes: Array<[id: string, concept: string, label: string, layer: string]>, joined: string): Op[] {
  return [
    ...layers.map((name): Op => ({ op: 'addLayer', name, where: 'below' })),
    ...shapes.map(([id, concept, label, layer]): Op => ({ op: 'addShape', id, concept, label, layer })),
    ...joined.split(' ').map((pair): Op => ({ op: 'connect', from: pair.split('-')[0], to: pair.split('-')[1] })),
    { op: 'setSettings', labelMode: 'billboard', layersApart: true },
  ]
}

/** A flower shop on four layers, its shapes drawn as what they are: more than the usual gaps have room for in 3D. */
const FLOWER_SHOP: Op[] = shop(
  ['Street', 'Shop', 'Cellar', 'Partners'],
  [
    ['guest', 'user', 'Guest', 'Street'], ['caller', 'user', 'Caller', 'Street'], ['home', 'everyday-home', 'Front door', 'Street'],
    ['window', 'client', 'Flower window', 'Shop'], ['till', 'service', 'Till', 'Shop'], ['round', 'service', 'Round planner', 'Shop'], ['orders', 'service', 'Order desk', 'Shop'], ['book', 'database', 'Flower book', 'Shop'],
    ['bench', 'everyday-warehouse', 'Binding bench', 'Cellar'], ['cold', 'everyday-warehouse', 'Cold room', 'Cellar'], ['vases', 'database', 'Vase shelf', 'Cellar'],
    ['van', 'everyday-van', 'Flower van', 'Partners'], ['post', 'email', 'Post', 'Partners'], ['grower', 'external', 'Grower', 'Partners'], ['bank', 'external', 'Card desk', 'Partners'],
  ],
  'guest-window caller-orders window-till window-orders orders-round orders-book orders-bench bench-cold bench-vases till-bank orders-post cold-grower bench-van van-home round-van',
)

const USUAL = { rank: 120, node: 60 }
const made = (ops: Op[]) => createFromOps('Shop', ops)
const places = (doc: ArchDocument) => Object.fromEntries(Object.entries(doc.nodes).map(([id, { position }]) => [id, position]))

/** Two shapes on two layers, the lower one so far behind the upper one in the usual view, along the way that the eye looks. */
function twoLayers(behind: number, label = 'Till'): ArchDocument {
  return applyOps(createDocument('Shop'), [
    { op: 'setSettings', labelMode: 'billboard' },
    { op: 'addLayer', id: 'low', name: 'Cellar', where: 'below' },
    { op: 'addShape', id: 'over', label: 'Bench', layer: 'Layer 1', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'under', label, layer: 'Cellar', position: { x: -behind, z: -behind } },
  ]).doc
}

/** So many shapes in a row on each of two layers, close to one another. */
const twoLayersOf = (count: number) =>
  applyOps(createDocument('Shop'), [
    { op: 'addLayer', name: 'Cellar', where: 'below' },
    ...['Layer 1', 'Cellar'].flatMap((layer) => Array.from({ length: count }, (_, at): Op => ({ op: 'addShape', label: `Shelf ${at}`, layer, position: { x: at * 160, z: layer === 'Cellar' ? -160 : 0 } }))),
  ])

describe('how crowded a drawing is in 3D', () => {
  it('counts a shape that one of a higher layer stands before, and none that stands clear of it', () => {
    expect(crowdedIn3d(twoLayers(0))).toBe(0)
    const hidden = [100, 160, 200, 240, 280].map((behind) => crowdedIn3d(twoLayers(behind)))
    expect(Math.max(...hidden)).toBeGreaterThan(0)
    expect(crowdedIn3d(twoLayers(700))).toBe(0)
  })

  it('counts a drawing of 150 shapes, and says 0 of a larger one', () => {
    const { doc } = twoLayersOf(75)
    expect(crowdedIn3d(doc)).toBeGreaterThan(0)
    expect(crowdedIn3d(applyOps(doc, [{ op: 'addShape', label: 'Till', layer: 'Layer 1', position: { x: 0, z: 300 } }]).doc)).toBe(0)
  })

  it('counts nothing in a drawing of one layer that stands apart', () => {
    const { doc } = made([{ op: 'addShape', id: 'a', label: 'Till' }, { op: 'addShape', id: 'b', label: 'Bench' }, { op: 'connect', from: 'a', to: 'b' }, { op: 'layout' }])
    expect(crowdedIn3d(doc)).toBe(0)
  })
})

describe('the room that a layout leaves for the 3D view', () => {
  it('takes wider gaps where the usual ones leave a drawing of several layers crowded, says them, and nothing is crowded then', () => {
    const usual = made([...FLOWER_SHOP, { op: 'layout', spacing: USUAL }])
    expect(crowdedIn3d(usual.doc)).toBeGreaterThan(0)
    const { doc, results } = made([...FLOWER_SHOP, { op: 'layout' }])
    expect(results.at(-1)).toMatchObject({ op: 'layout', spacing: { rank: 160, node: 100 }, findings: 0 })
    expect(crowdedIn3d(doc)).toBe(0)
  })

  it('gives the same places when it is asked again', () => {
    const { doc } = made([...FLOWER_SHOP, { op: 'layout' }])
    expect(places(applyOps(doc, [{ op: 'layout', force: true }]).doc)).toEqual(places(doc))
  })

  it('keeps to gaps that were written, to the one that was left out as well', () => {
    for (const spacing of [USUAL, { rank: 120 }, { node: 60 }]) {
      const { doc, results } = made([...FLOWER_SHOP, { op: 'layout', spacing }])
      expect(results.at(-1)).not.toHaveProperty('spacing')
      expect(places(doc)).toEqual(places(made([...FLOWER_SHOP, { op: 'layout', spacing: USUAL }]).doc))
    }
  })

  it('leaves a layout of one layer, of some shapes, and of a drawing with one layer in use as it was', () => {
    const { doc } = made([...FLOWER_SHOP, { op: 'layout', spacing: USUAL }])
    for (const asked of [{ layer: 'Shop' }, { shapes: ['window', 'till', 'orders'] }]) {
      expect(applyOps(doc, [{ op: 'layout', force: true, ...asked }]).results[0], JSON.stringify(asked)).not.toHaveProperty('spacing')
    }
    const flat = FLOWER_SHOP.map((op) => (op.op === 'addShape' ? { ...op, layer: 'Shop' } : op))
    const { doc: one, results } = made([...flat, { op: 'layout' }])
    expect(results.at(-1)).not.toHaveProperty('spacing')
    expect(places(one)).toEqual(places(made([...flat, { op: 'layout', spacing: USUAL }]).doc))
  })

  it('leaves a drawing of several layers that the usual gaps leave clear as it was', () => {
    const small = shop(['Shop', 'Cellar'], [['till', 'service', 'Till', 'Shop'], ['book', 'database', 'Order book', 'Cellar'], ['bench', 'service', 'Bench', 'Shop']], 'till-book till-bench')
    const { doc, results } = made([...small, { op: 'layout' }])
    expect(results.at(-1)).not.toHaveProperty('spacing')
    expect(places(doc)).toEqual(places(made([...small, { op: 'layout', spacing: USUAL }]).doc))
  })
})
