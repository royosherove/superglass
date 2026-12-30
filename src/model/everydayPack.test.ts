import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { applyOps } from '../api/ops'
import { drawableConcepts } from '../art/grammar'
import { artworkFor, shapeThemes } from '../art/registry'
import { buildRelief } from '../art/relief'
import { checkScenario, readFactory, simulate } from '../factory/engine'
import { scenario } from '../factory/engine/testkit'
import { factoryFamilies } from '../ui/rail/families'
import { cloudMakers } from './cloudMakers'
import { inkFor, resolveTextColor } from './colors'
import { BACKGROUNDS, conceptById, conceptLook, createDocument, createEdge, createNode, nodeLabelPlacement, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'
import { parseDocument, serializeDocument } from './validate'

/**
 * The shapes of the pack "Everyday things" (builtin/everyday): places, vehicles, goods and money that people know from the street. Each is the
 * pack's own picture of the thing in every icon set, its name under it; its body takes the fill of the shape, and what is drawn on the body
 * keeps its colours. When a diagram runs, a place, a vehicle and what takes the money do work, and goods on their way let it pass in no time; a
 * coin, a receipt and a key take no part.
 */
const WORKS: readonly string[] = ['shop', 'market-stall', 'workshop', 'warehouse', 'van', 'truck', 'bicycle-courier', 'card-terminal', 'till', 'home', 'parcel', 'letter', 'shopping-basket']
const STANDS_STILL: readonly string[] = ['coin', 'receipt', 'door-key']
const ALL = [...WORKS, ...STANDS_STILL].map((name) => `everyday-${name}`)
/** What people type for each, beside its name: every one finds the shape first. */
const FOUND_FIRST: Readonly<Record<string, string>> = {
  shop: 'shop', shopfront: 'shop', boutique: 'shop', kiosk: 'market-stall', workshop: 'workshop',
  parcel: 'parcel', shipment: 'parcel', letter: 'letter', postal: 'letter', basket: 'shopping-basket', trolley: 'shopping-basket',
  van: 'van', delivery: 'van', transporter: 'van', truck: 'truck', lorry: 'truck', freight: 'truck', courier: 'bicycle-courier', bicycle: 'bicycle-courier', bike: 'bicycle-courier', cyclist: 'bicycle-courier',
  'card terminal': 'card-terminal', till: 'till', 'cash register': 'till', cashier: 'till', coin: 'coin', receipt: 'receipt', home: 'home', household: 'home', 'door key': 'door-key',
}
/** An everyday word that several of the shapes are found by, and that an older shape may lead for. */
const FOUND: Readonly<Record<string, readonly string[]>> = {
  delivery: ['van', 'parcel', 'bicycle-courier'],
  store: ['shop'],
  package: ['parcel'],
  box: ['parcel'],
  house: ['home'],
  payment: ['card-terminal'],
  warehouse: ['warehouse'],
  depot: ['warehouse'],
  vendor: ['market-stall'],
  cash: ['coin', 'till'],
  key: ['door-key'],
}
const DRAWING = createDocument()
const concept = (id: string): ConceptSpec => conceptById(id)!
const placed = (id: string, fill?: string) => createNode({ concept: id, layerId: DRAWING.layers[0].id, ...(fill ? { style: { fill } } : {}) })
const pack = () => SHIPPED_PACKS.find((taken) => taken.id === 'everyday')
/** A set the app does not have stands beside those it has. */
const everySet = () => [...shapeThemes().map((set) => set.id), 'x-nowhere']

describe('the shapes of the pack "Everyday things"', () => {
  it('are sixteen, all in Architecture, each under its name, which is its label', () => {
    expect(pack()?.name).toBe('Everyday things')
    expect(pack()?.shapes.map((shape) => shape.id).sort()).toEqual([...ALL].sort())
    for (const id of ALL) expect(concept(id), id).toMatchObject({ group: 'Architecture', label: concept(id).name, plain: true })
  })

  it('come in a pack that stays off the left bar and names no maker', () => {
    expect([pack()?.bar, pack()?.notice]).toEqual([false, undefined])
    expect(cloudMakers().map((maker) => maker.id)).not.toContain('everyday')
    expect(factoryFamilies().flatMap((family) => family.concepts.map((spec) => spec.id)).filter((id) => ALL.includes(id))).toEqual([])
  })

  it('are found first by an agent that asks the catalogue for the thing in an everyday word', () => {
    const first = Object.fromEntries(Object.keys(FOUND_FIRST).map((word) => [word, findConcepts(word)[0]?.id.replace('everyday-', '')]))
    expect(first).toEqual(FOUND_FIRST)
  })

  it.each(Object.entries(FOUND))('are found by "%s" too, which older shapes are found by', (word, shapes) => {
    expect(findConcepts(word).map((one) => one.id)).toEqual(expect.arrayContaining(shapes.map((shape) => `everyday-${shape}`)))
  })

  it('are saved in a drawing and opened again as the same drawing, with nothing mended', () => {
    const drawn = applyOps(createDocument('A bakery that delivers'), ALL.map((id) => ({ op: 'addShape', concept: id })))
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    expect(opened.doc.nodes).toEqual(drawn.doc.nodes)
    expect(Object.values(opened.doc.nodes).map((node) => node.concept)).toEqual(ALL)
  })
})

describe('a picture of the pack "Everyday things"', () => {
  it.each(ALL)('of %s is the look of the shape in every icon set and in a set the app does not have, in the colour that its file says', (id) => {
    const look = { kind: 'art', art: `everyday/${id}`, fill: concept(id).style?.fill }
    for (const theme of everySet()) {
      const found = conceptLook(concept(id), theme)
      expect({ kind: found.kind, art: found.art, fill: found.style.fill }, theme).toEqual(look)
    }
    expect(artworkFor(placed(id))?.bodyFill).toBe(look.fill)
    expect(drawableConcepts().map((spec) => spec.id)).not.toContain(id)
  })

  it.each(ALL)('of %s stands in 3D in the fill that a person gives it: more of it is body than any other part, and no other part wears its colour', (id) => {
    const given = '#1d7a4f'
    const shape = placed(id, given)
    const { layers } = buildRelief(artworkFor(shape)!, shape.size, shape.style.fill)
    const bodies = layers.filter((layer) => layer.role === 'body')
    expect(bodies.map((layer) => layer.color)).toEqual(bodies.map(() => given))
    const wears = artworkFor(shape)!.elements.filter((element) => element.role !== 'body').map((element) => element.fill)
    expect(wears).not.toContain(concept(id).style?.fill)
    const areas = (ofBody: boolean) => layers.filter((layer) => (layer.role === 'body') === ofBody).map((layer) => layer.regions.reduce((sum, region) => sum + areaOf(region.outer), 0))
    expect(areas(true).reduce((sum, area) => sum + area)).toBeGreaterThan(Math.max(0, ...areas(false)))
  })

  it.each(ALL)('of %s has its name under it, in the ink of the canvas', (id) => {
    expect(nodeLabelPlacement(placed(id))).toBe('below')
    for (const { color } of BACKGROUNDS) expect(resolveTextColor(placed(id), color), color).toBe(inkFor(color))
  })
})

/** The area inside a ring of points. */
function areaOf(ring: ReadonlyArray<{ x: number; z: number }>): number {
  return Math.abs(ring.reduce((sum, at, i) => sum + at.x * ring[(i + 1) % ring.length].z - ring[(i + 1) % ring.length].x * at.z, 0)) / 2
}

describe('a run through the shapes of the pack "Everyday things"', () => {
  it('gives work to each place, each vehicle, what takes the money and goods on their way, and none to a coin, a receipt and a key', () => {
    const roles = Object.fromEntries(ALL.map((id) => [id, resolveNodeFactory(DRAWING, placed(id)).role]))
    expect(roles).toEqual(Object.fromEntries([...WORKS.map((name) => [`everyday-${name}`, 'work']), ...STANDS_STILL.map((name) => [`everyday-${name}`, 'none'])]))
  })

  it('carries an order from a customer through a basket, a shop, a parcel and a van to a home, with nothing to say before it starts', () => {
    const doc = createDocument('A bakery that delivers')
    const way = ['user', 'everyday-shopping-basket', 'everyday-shop', 'everyday-parcel', 'everyday-van', 'everyday-home']
    way.forEach((id, at) => (doc.nodes[id] = createNode({ id, concept: id, layerId: doc.groundLayerId, x: at * 300, z: 0 })))
    way.slice(1).forEach((target, at) => (doc.edges[target] = createEdge({ id: `to-${target}`, source: way[at], target })))
    const graph = readFactory(doc)
    const asked = scenario({ starts: [{ at: { node: 'user' }, when: 0, count: 2, kind: 'request' }], clock: { hour: 9 } })
    expect(checkScenario(graph, asked)).toEqual([])
    expect(simulate(graph, asked).items.map((item) => item.fate)).toEqual(['done', 'done'])
  })
})
