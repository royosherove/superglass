// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNode } from '../model/defaults'
import { readSankeys } from '../model/sankey'
import { budget } from '../model/testing/sankeys'
import { useDoc } from '../store/docStore'
import { addConnectedShape, addPickedShape, connectInOrder, connectSelection } from './connectedShape'
import { registerAllCommands } from './defs'
import { doc, node, resetApp, select, toasts, ui } from './defs/testkit'
import { bandDrawnSays, bandsDrawnSay, barAddedSays } from './sankeyConnect'

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp(budget())
})

const steps = (): number => useDoc.getState().past.length
const bands = () => readSankeys(doc()).bandsOf('sk1')
/** The connector that ends at a shape. */
const into = (id: string) => Object.values(doc().edges).find((edge) => edge.target.nodeId === id)!

describe('a connected shape added from a bar of a Sankey', () => {
  it('is a bar with a band of what the bar had left over, taken in hand with its name open, in one undo step', () => {
    const before = doc()
    select(['Rent'])
    const id = addConnectedShape('right')!
    expect(readSankeys(doc()).sankeyOfBar(id)?.id).toBe('sk1')
    expect(bands()).toHaveLength(9)
    expect(bands().at(-1)).toMatchObject({ value: 30, source: { nodeId: 'Rent', side: 'e' }, target: { nodeId: id, side: 'w' }, routing: 'curved' })
    // The layout stands it as a bar: as thick as the bars of its Sankey, a column on from the bar it was added from.
    expect(node(id).size.width).toBe(node('Rent').size.width)
    expect(node(id).position.x).toBeGreaterThan(node('Rent').position.x)
    expect(node(id).style.fill).not.toBe(node('Rent').style.fill)
    expect(ui().selection.nodeIds).toEqual([id])
    expect(ui().editing).toEqual({ type: 'node', id })
    expect(toasts()).toEqual([barAddedSays('30', true)])
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('is a bar in whichever direction on the bar’s layer it was asked', () => {
    for (const where of ['left', 'up', 'down'] as const) {
      select(['Rent'])
      const id = addConnectedShape(where)!
      expect(into(id)).toMatchObject({ sankey: 'sk1', source: { nodeId: 'Rent' } })
    }
    expect(bands()).toHaveLength(11)
  })

  it('is a plain shape with a plain connector on the layer above', () => {
    select(['Rent'])
    const id = addConnectedShape('above')!
    expect(readSankeys(doc()).sankeyOfBar(id)).toBeUndefined()
    expect(into(id)).not.toHaveProperty('sankey')
    expect(bands()).toHaveLength(8)
    expect(toasts()).toEqual([])
  })

  it('is what was picked, joined by a plain connector, where a shape was picked from the list', () => {
    select(['Rent'])
    const id = addPickedShape({ kind: 'cylinder' }, node('Rent').layerId)!
    expect(node(id).kind).toBe('cylinder')
    expect(into(id)).not.toHaveProperty('sankey')
    expect(bands()).toHaveLength(8)
  })
})

describe('the commands that connect shapes, over bars of one Sankey', () => {
  it('lay a band between two selected bars, in one undo step, and say its amount', () => {
    const before = doc()
    select(['Rent', 'Food'])
    expect(connectSelection()).toBe(1)
    expect(bands().at(-1)).toMatchObject({ value: 30, source: { nodeId: 'Rent', side: 'e' }, target: { nodeId: 'Food', side: 'w' } })
    expect(toasts()).toEqual([bandDrawnSays('30', true)])
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('lay each band of a chain with what its source has left over once the band before it has come in', () => {
    select(['Rent', 'Food', 'Fun'])
    expect(connectSelection()).toBe(2)
    // Food took in 10 and takes 30 more from Rent: 40 go on to Fun.
    expect(bands().slice(-2).map((band) => [band.source.nodeId, band.target.nodeId, band.value])).toEqual([
      ['Rent', 'Food', 30],
      ['Food', 'Fun', 40],
    ])
    expect(toasts()).toEqual([bandsDrawnSay(2)])
    expect(toasts()[0]).toBe('2 new bands: each carries what the bar it leaves had left over, or 1 where that was nothing.')
    expect(steps()).toBe(1)
  })

  it('leave a pair alone that has a band in that direction', () => {
    expect(connectInOrder(['Budget', 'Rent'])).toBe(0)
    expect(bands()).toHaveLength(8)
    expect(toasts()).toEqual([])
  })

  it('lay a plain connector to a shape that is no bar, and a band between the bars of the same order', () => {
    useDoc.getState().apply((draft) => {
      draft.nodes.Plain = createNode({ id: 'Plain', layerId: draft.layers[0].id, x: 900, z: 0, label: 'Plain' })
    })
    expect(connectInOrder(['Plain', 'Rent', 'Food'])).toBe(2)
    expect(into('Rent')).not.toBe(undefined)
    expect(Object.values(doc().edges).find((edge) => edge.source.nodeId === 'Plain')).not.toHaveProperty('sankey')
    expect(bands()).toHaveLength(9)
    expect(toasts()).toEqual([bandDrawnSays('30', true)])
  })

  it('keeps the sentence of many bands within the room of one line', () => {
    expect(bandsDrawnSay(2000).length).toBeLessThanOrEqual(120)
  })
})
