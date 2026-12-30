import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bakeryStack } from '../model/testing/bakeryStack'
import { withSankeyOf } from '../model/testing/sankeys'
import { serializeDocument } from '../model/validate'
import { apartOnStage } from './apartOnStage'
import { useDoc } from './docStore'
import { LAYERS_APART_SAYS } from './layersApartSays'
import { useUI } from './uiStore'

/*
 * What the store keeps while the flat view draws the layers of the bakery apart: a change that takes a place from
 * the stage is not kept and says where it can be made, and every other change is kept as always.
 */

const s = () => useDoc.getState()
const text = (): string => serializeDocument(s().doc)
const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
const quiet = (): void => useUI.getState().toasts.forEach((toast) => useUI.getState().dismissToast(toast.id))

beforeEach(() => {
  useUI.getState().setViewMode('2d')
  s().setDocument(bakeryStack())
  quiet()
})
afterEach(() => {
  s().cancel()
  quiet()
  useUI.getState().setViewMode('2d')
})

const move = (z = 60): void => s().apply((draft) => void (draft.nodes.Kitchen1.position.z = z), { byHand: true })

const PLACES: [string, () => unknown][] = [
  ['a move', () => move()],
  ['a copy', () => s().insertFragment({ nodes: [s().doc.nodes.Shop1], edges: [] }, { offset: { x: 40, z: 40 }, fallbackLayerId: 'Shop' })],
  ['a bend', () => s().updateEdge('Shop1-Kitchen1', { waypoints: [{ x: 90, z: 200 }] })],
  ['a pull on a side', () => s().apply((draft) => void Object.assign(draft.nodes.Shop1, { position: { x: 20, z: 0 }, size: { ...draft.nodes.Shop1.size, width: 200 } }))],
]

const KEPT: [string, () => unknown][] = [
  ['a new shape, which is made at a place of the page', () => s().addNode({ kind: 'box', layerId: 'Shop', x: 600, z: 0 })],
  ['a name', () => s().updateNode('Kitchen1', { label: 'Ovens' })],
  ['a colour', () => s().updateNode('Kitchen1', { style: { fill: '#ffcc66' } })],
  ['a size that leaves the shape where it is', () => s().updateNode('Kitchen1', { size: { width: 200 } })],
  ['a connector', () => s().addEdge({ source: 'Kitchen1', target: 'Kitchen2' })],
  ['another layer', () => s().moveNodesToLayer(['Kitchen1'], 'Shop')],
  ['a shape taken away', () => s().removeNodes(['Kitchen1'])],
  ['a layer duplicated', () => s().duplicateLayer('Kitchen')],
  ['shapes put into a diagram inside', () => s().wrapNodes(['Kitchen1', 'Kitchen2'], { kind: 'box', label: 'Bake' })],
]

describe('a change that takes its places from the page (`placesOfStage`)', () => {
  const pull = (z: number): void => s().apply((draft) => void (draft.nodes.Kitchen1.position.z = z), { byHand: true, placesOfStage: true })
  const kitchen = () => ({ file: s().doc.nodes.Kitchen1.position.z, seen: apartOnStage(s().doc).nodes.Kitchen1.position.z, shop: apartOnStage(s().doc).nodes.Kitchen2.position.z })

  it('is kept, and the file has the place less the way that the layer goes down', () => {
    const before = text()
    pull(500)
    expect(kitchen()).toEqual({ file: 60, seen: 500, shop: 440 })
    expect(said()).toEqual([])
    s().undo()
    expect(text()).toBe(before)
  })

  it('while a bracket is open each layer is drawn where it was at its beginning; once it is closed, where the rule lays it, and the document is another object that says the same', () => {
    s().begin()
    pull(300)
    expect(kitchen()).toEqual({ file: -140, seen: 300, shop: 440 })
    const held = s().doc
    s().commit()
    expect(kitchen()).toEqual({ file: -140, seen: 440, shop: 580 })
    expect(s().doc).not.toBe(held)
    expect(s().doc).toEqual(held)
    expect(s().past).toHaveLength(1)
  })

  it('a bracket that is called off leaves the layers where they were', () => {
    s().begin()
    pull(300)
    s().cancel()
    expect(kitchen()).toEqual({ file: 0, seen: 440, shop: 440 })
    expect(s().past).toHaveLength(0)
  })

  it('in the 3D view and without the setting it is a change as any other', () => {
    useUI.getState().setViewMode('3d')
    pull(60)
    expect(s().doc.nodes.Kitchen1.position.z).toBe(60)
    useUI.getState().setViewMode('2d')
    s().setDocument(bakeryStack(false))
    pull(60)
    expect(s().doc.nodes.Kitchen1.position.z).toBe(60)
  })
})

describe('a change while the flat view draws the layers apart', () => {
  it.each(PLACES)('%s writes nothing and says where it can be made', (_, act) => {
    const before = text()
    act()
    expect(text()).toBe(before)
    expect(s().past).toHaveLength(0)
    expect(said()).toEqual([LAYERS_APART_SAYS])
  })

  it.each(PLACES)('%s is made in the 3D view', (_, act) => {
    useUI.getState().setViewMode('3d')
    const before = text()
    act()
    expect(text()).not.toBe(before)
    expect(said()).toEqual([])
  })

  it.each(KEPT)('%s is kept, in one step of Undo', (_, act) => {
    const before = text()
    act()
    expect(text()).not.toBe(before)
    expect(said()).toEqual([])
    s().undo()
    expect(text()).toBe(before)
  })

  it('a drag of many steps says it once, and nothing of its bracket stays', () => {
    const before = text()
    s().begin()
    s().updateNode('Shop1', { label: 'Counter' })
    for (let z = 20; z <= 200; z += 20) {
      move(z)
      if (z === 100) quiet()
    }
    s().commit()
    expect(said()).toEqual([])
    expect(text()).toBe(before)
    expect(s().past).toHaveLength(0)
    // The next bracket begins anew.
    s().begin()
    s().updateNode('Shop1', { label: 'Counter' })
    s().commit()
    expect(s().past).toHaveLength(1)
  })

  it('the place that a phase leaves behind when it is taken away is kept: it is one of the file', () => {
    const doc = bakeryStack()
    doc.phases = [
      { id: 'now', name: 'Now' },
      { id: 'spring', name: 'Spring' },
      { id: 'autumn', name: 'Autumn' },
    ]
    doc.nodes.Kitchen1.later = [{ from: 'spring', position: { x: 40, z: 20 } }]
    s().setDocument(doc)
    expect(s().removePhase('spring', 'after').ok).toBe(true)
    expect(s().doc.phases).toHaveLength(2)
    expect(said()).toEqual([])
  })

  it('an amount of a Sankey is kept, with the places that its layout then gives the bars; a bar that a hand moves is not', () => {
    const doc = withSankeyOf(bakeryStack(), [
      ['Flour', 'Bread', 60],
      ['Flour', 'Cakes', 40],
    ])
    s().setDocument(doc)
    const [bread] = Object.values(s().doc.edges).filter((edge) => edge.target.nodeId === 'Bread')
    const stood = s().doc.nodes.Cakes.position
    s().updateEdge(bread.id, { value: 200 })
    expect(s().doc.edges[bread.id].value).toBe(200)
    expect(s().doc.nodes.Cakes.position).not.toEqual(stood)
    expect(said()).toEqual([])
    const before = text()
    s().apply((draft) => void (draft.nodes.Cakes.position.z += 40), { byHand: true })
    expect(text()).toBe(before)
    expect(said()).toEqual([LAYERS_APART_SAYS])
  })
})
