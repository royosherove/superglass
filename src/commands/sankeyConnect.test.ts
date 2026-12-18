// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createNode } from '../model/defaults'
import { readSankeys, SANKEY_LIMITS } from '../model/sankey'
import { SANKEY_HUES } from '../model/sankeyStyle'
import { budget, withSankeyOf } from '../model/testing/sankeys'
import type { Link } from '../model/testing/sankeys'
import type { ArchDocument, ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { doc, edge, node, resetApp, toasts, ui } from './defs/testkit'
import { addedAsBar, bandDrawnSays, barAddedSays, connectedAsBand, leftOver } from './sankeyConnect'

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

/**
 * The budget: Budget takes in 100 and sends on 100, Rent takes in 30 and sends on nothing, nothing feeds Salary.
 * Beside it stand a shape that is no bar and a second Sankey of two bars.
 */
function drawing(): ArchDocument {
  const made = withSankeyOf(budget(), [['Pump', 'Tank', 5]], 'sk2')
  made.nodes.Plain = createNode({ id: 'Plain', layerId: made.layers[0].id, x: 900, z: 0, label: 'Plain' })
  return made
}

const store = () => useDoc.getState()
const steps = (): number => store().past.length
/** The plain step that a hand's connector is made by. */
const joined = (source: ID, target: ID) => (): ID | null => store().addEdge({ source, target })
const drawn = (source: ID, target: ID): ID | null => connectedAsBand(source, target, joined(source, target))
/** The plain step that adds a shape on a layer with a connector from a shape. */
const added = (source: ID, layerId = node(source).layerId) => (): ID | null => {
  const shape = createNode({ layerId, x: 300, z: 300, style: { fill: node(source).style.fill } })
  store().apply((draft) => {
    draft.nodes[shape.id] = shape
  })
  store().addEdge({ source, target: shape.id })
  return shape.id
}

beforeEach(() => {
  resetApp(drawing())
})

describe('what a bar has left over', () => {
  it('is what it takes in less what it sends on', () => {
    expect(leftOver(doc(), 'sk1', 'Rent')).toEqual({ value: 30, left: true })
  })

  it('is 1 where all of it goes on, where nothing feeds it and where the shape is no bar', () => {
    for (const bar of ['Budget', 'Salary', 'Plain']) expect(leftOver(doc(), 'sk1', bar)).toEqual({ value: 1, left: false })
  })

  it('takes the dust of added fractions for nothing', () => {
    const fractions = withSankeyOf(budget(), [['A', 'B', 0.3], ['B', 'C', 0.1], ['B', 'D', 0.2]] satisfies Link[], 'sk3')
    expect(0.3 - (0.1 + 0.2)).not.toBe(0)
    expect(leftOver(fractions, 'sk3', 'B')).toEqual({ value: 1, left: false })
  })
})

describe('a connector drawn between two bars of one Sankey', () => {
  it('is a band of what its source had left over, settled with the Sankey, in one step that Undo gives back whole', () => {
    const before = doc()
    const id = drawn('Rent', 'Food')!
    expect(edge(id)).toMatchObject({ value: 30, sankey: 'sk1', routing: 'curved', source: { nodeId: 'Rent', side: 'e' }, target: { nodeId: 'Food', side: 'w' } })
    expect(readSankeys(doc()).isBand(edge(id))).toBe(true)
    // Rent feeds a bar now and stands a column before the last: the layout moved it in the same step.
    expect(node('Rent').position.x).toBeLessThan(before.nodes.Rent.position.x)
    expect(steps()).toBe(1)
    store().undo()
    expect(doc()).toBe(before)
  })


  it('opens the amount of the new band in place, to be typed over', () => {
    const id = drawn('Rent', 'Food')!
    expect(ui().editing).toEqual({ type: 'amount', id })
  })
  it('says its amount and where the amount comes from', () => {
    drawn('Rent', 'Food')
    expect(toasts()).toEqual([bandDrawnSays('30', true)])
    expect(toasts()[0]).toBe('This new band carries 30: what the bar it leaves had left over.')
  })

  it('carries 1 where its source had nothing left over, and says so', () => {
    const id = drawn('Salary', 'Rent')!
    expect(edge(id)).toMatchObject({ value: 1, sankey: 'sk1' })
    expect(toasts()).toEqual(['This new band carries 1: the bar it leaves had nothing left over.'])
  })

  it('says the amount in what the Sankey counts', () => {
    store().apply((draft) => {
      draft.sankeys!.sk1.unit = '$'
    })
    drawn('Rent', 'Food')
    expect(toasts()).toEqual(['This new band carries $30: what the bar it leaves had left over.'])
  })

  it('is a second band where the two bars have one, whose amount stays', () => {
    const id = drawn('Budget', 'Rent')!
    expect(edge(id)).toMatchObject({ value: 1, sankey: 'sk1' })
    expect(edge('e-Budget-Rent').value).toBe(30)
    expect(readSankeys(doc()).bandsOf('sk1')).toHaveLength(9)
  })

  it('keeps every sentence within the room of one line whatever the amount', () => {
    for (const says of [bandDrawnSays, barAddedSays]) for (const left of [true, false]) expect(says('123456.78 gigawatthours', left).length).toBeLessThanOrEqual(120)
  })
})

describe('a connector that stays a plain connector', () => {
  const plain = (source: ID, target: ID): void => {
    const before = readSankeys(doc()).bandsOf('sk1').length
    const id = drawn(source, target)!
    expect(edge(id)).toBeDefined()
    expect(edge(id)).not.toHaveProperty('sankey')
    expect(edge(id)).not.toHaveProperty('value')
    expect(readSankeys(doc()).bandsOf('sk1')).toHaveLength(before)
    expect(toasts()).toEqual([])
    expect(steps()).toBe(1)
  }

  it('from a bar to a shape that is no bar', () => plain('Rent', 'Plain'))
  it('from a shape that is no bar to a bar', () => plain('Plain', 'Rent'))
  it('between bars of two Sankeys', () => plain('Rent', 'Tank'))
  it('from a bar to itself', () => plain('Rent', 'Rent'))

  it('into a Sankey that holds as many bands as it can', () => {
    const links: Link[] = Array.from({ length: SANKEY_LIMITS.bands }, (_, at) => ['Well', `Tap${at}`, 1])
    resetApp(withSankeyOf(budget(), links, 'sk4'))
    const id = drawn('Tap0', 'Tap1')!
    expect(edge(id)).not.toHaveProperty('sankey')
    expect(toasts()).toEqual([])
    expect(ui().editing).toBeNull()
  })
})

describe('a connector that is not made', () => {
  it('makes no step and says nothing', () => {
    expect(connectedAsBand('Rent', 'Food', () => null)).toBeNull()
    expect(steps()).toBe(0)
    expect(toasts()).toEqual([])
  })
})

describe('a shape added from a bar', () => {
  it('is a bar in the next free hue with a band of what its source had left over, in one step', () => {
    const before = doc()
    const worn = new Set(readSankeys(before).barsOf('sk1').map((bar) => bar.style.fill))
    const id = addedAsBar('Rent', added('Rent'))!
    const read = readSankeys(doc())
    expect(read.sankeyOfBar(id)?.id).toBe('sk1')
    expect(read.bandsOf('sk1').at(-1)).toMatchObject({ value: 30, source: { nodeId: 'Rent' }, target: { nodeId: id } })
    expect(SANKEY_HUES).toContain(node(id).style.fill)
    expect(worn.has(node(id).style.fill)).toBe(false)
    expect(toasts()).toEqual(['This new bar gets 30: what the bar before it had left over.'])
    expect(steps()).toBe(1)
    store().undo()
    expect(doc()).toBe(before)
  })

  it('gets 1 where its source had nothing left over', () => {
    const id = addedAsBar('Budget', added('Budget'))!
    expect(readSankeys(doc()).bandsOf('sk1').at(-1)).toMatchObject({ value: 1, target: { nodeId: id } })
    expect(toasts()).toEqual(['This new bar gets 1: the bar before it had nothing left over.'])
  })

  it('stays the shape it was made as on another layer and from a shape that is no bar', () => {
    store().addLayer()
    const other = doc().layers.find((layer) => layer.id !== node('Rent').layerId)!.id
    const fill = node('Rent').style.fill
    for (const id of [addedAsBar('Rent', added('Rent', other))!, addedAsBar('Plain', added('Plain'))!]) {
      expect(readSankeys(doc()).sankeyOfBar(id)).toBeUndefined()
      expect(Object.values(doc().edges).find((joins) => joins.target.nodeId === id)).not.toHaveProperty('sankey')
    }
    expect(Object.values(doc().nodes).filter((shape) => shape.style.fill === fill).length).toBeGreaterThan(1)
    expect(toasts()).toEqual([])
  })

  it('adds nothing where the step adds nothing', () => {
    expect(addedAsBar('Rent', () => null)).toBeNull()
    expect(steps()).toBe(0)
  })
})
