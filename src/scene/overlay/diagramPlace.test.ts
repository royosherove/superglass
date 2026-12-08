import { beforeEach, describe, expect, it } from 'vitest'
import { useDoc } from '../../store/docStore'
import { diagramPlace, quoteName } from './diagramPlace'

const store = () => useDoc.getState()
const place = () => diagramPlace(store().doc)

let layer = ''

beforeEach(() => {
  store().newDocument('Shop')
  layer = store().doc.layers[0].id
})

describe('where the open diagram is', () => {
  it('is nowhere in particular at the root', () => {
    store().addNode({ layerId: layer, label: 'Orders' })
    expect(place()).toBeNull()
  })

  it('is the inside of the shape that was exploded, reached from the diagram that shape is in', () => {
    const orders = store().addNode({ layerId: layer, label: 'Orders' })
    store().createSubDiagram(orders)
    store().enterDiagram(orders)
    expect(place()).toEqual({ shape: 'Orders', parent: 'Shop' })
  })

  it('names the diagram in between, not the root, two levels in', () => {
    const orders = store().addNode({ layerId: layer, label: 'Orders' })
    store().createSubDiagram(orders, 'Order pipeline')
    store().enterDiagram(orders)
    const queue = store().addNode({ layerId: store().doc.layers[0].id, label: 'Queue' })
    store().createSubDiagram(queue)
    store().enterDiagram(queue)
    expect(place()).toEqual({ shape: 'Queue', parent: 'Order pipeline' })
    store().exitDiagram()
    expect(place()).toEqual({ shape: 'Orders', parent: 'Shop' })
    store().exitDiagram()
    expect(place()).toBeNull()
  })

  it('goes by the shape that was exploded when several share the diagram', () => {
    const orders = store().addNode({ layerId: layer, label: 'Orders' })
    const billing = store().addNode({ layerId: layer, label: 'Billing', x: 300 })
    const diagram = store().createSubDiagram(orders)!
    store().linkSubDiagram([billing], diagram)
    store().enterDiagram(billing)
    expect(place()?.shape).toBe('Billing')
  })

  it('puts a label of several lines on one, and admits it when the shape has no text', () => {
    const wordy = store().addNode({ layerId: layer, label: '  Orders\n  service ' })
    store().createSubDiagram(wordy)
    store().enterDiagram(wordy)
    expect(place()?.shape).toBe('Orders service')
    store().exitDiagram()

    const blank = store().addNode({ layerId: layer, label: '', x: 300 })
    store().createSubDiagram(blank)
    store().enterDiagram(blank)
    expect(place()).toEqual({ shape: '', parent: 'Shop' })
  })

  it('keeps up when the diagram outside is renamed while the inside is open', () => {
    const orders = store().addNode({ layerId: layer, label: 'Orders' })
    store().createSubDiagram(orders)
    store().enterDiagram(orders)
    store().renameDocument('Shop, second draft')
    expect(place()?.parent).toBe('Shop, second draft')
  })
})

describe('a name inside a sentence', () => {
  it('is quoted, on one line', () => {
    expect(quoteName('Orders')).toBe('“Orders”')
    expect(quoteName(' Orders \n service ')).toBe('“Orders service”')
  })

  it('is cut short with an ellipsis when it is longer than the sentence can carry', () => {
    expect(quoteName('abcdefghij', 10)).toBe('“abcdefghij”')
    expect(quoteName('abcdefghijk', 10)).toBe('“abcdefghi…”')
    // No space is left dangling before the ellipsis.
    expect(quoteName('abcdefgh ijk', 10)).toBe('“abcdefgh…”')
  })

  it('never cuts a character in half', () => {
    expect(quoteName('🚀🚀🚀🚀', 3)).toBe('“🚀🚀…”')
  })
})
