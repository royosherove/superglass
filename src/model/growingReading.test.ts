import { beforeEach, describe, expect, it, vi } from 'vitest'
import { oneOf, seeded } from '../definition/testing'
import { createDocument, createEdge, createNode } from './defaults'
import { connectDefaults, defaultLinkRole, edgeLookForRole, readAsItGrows, relookDefaults } from './factory'
import type { GrowingReading } from './factory'
import type { DiagramContent, EdgeItem, LinkRole } from './types'

/**
 * A diagram that grows is read once, and what each new shape and connector changes is brought up to date
 * (`readAsItGrows`). It answers what reading the whole diagram before and after each connector answers
 * (`connectDefaults`, `relookDefaults`), and a connector costs the same however many there are.
 */

/** How often a connector was asked what it means: every reading of one by its ends asks. */
const asked = vi.hoisted(() => ({ times: 0 }))
vi.mock('./lineMeaning', async (original) => {
  const real = await original<typeof import('./lineMeaning')>()
  const meaningOf: typeof real.meaningOf = (edge) => {
    asked.times += 1
    return real.meaningOf(edge)
  }
  return { ...real, meaningOf }
})
beforeEach(() => {
  asked.times = 0
})

/** A diagram that grows by one thing at a time, read both ways: each connector is held against the plain way and then laid. */
function growing(read: (content: DiagramContent) => GrowingReading = readAsItGrows) {
  const doc = createDocument('Bakery')
  let grown = read(doc)
  const now = (): DiagramContent => ({ ...doc, nodes: { ...doc.nodes }, edges: { ...doc.edges } })
  const shape = (id: string, concept?: string): void => {
    doc.nodes[id] = createNode({ id, concept, layerId: doc.layers[0].id })
    grown.shapeCame(doc.nodes[id])
  }
  const connect = (id: string, source: string, target: string, more: Partial<EdgeItem> = {}): string[] => {
    const edge: EdgeItem = { ...createEdge({ id, source, target }), ...more }
    const before = now()
    doc.edges[id] = edge
    const after = now()
    const plain = { made: connectDefaults(after, edge), looks: relookDefaults(before, after) }
    const { made, looks } = grown.connectorCame(edge)
    expect({ made, looks }, `${id}: ${source} to ${target}`).toEqual(plain)
    Object.assign(edge, made)
    for (const [other, look] of Object.entries(looks)) Object.assign(doc.edges[other], look)
    return Object.keys(looks)
  }
  const role = (id: string): LinkRole => defaultLinkRole(now(), doc.edges[id])
  /** From here on it is read anew, as a batch does after an operation that is no connector. */
  const readAgain = (): void => {
    grown = read(doc)
  }
  return { doc, shape, connect, role, readAgain }
}

describe('a connector that is added to a diagram that grows', () => {
  it('turns the calls that lead to it into hand-offs, back along their line', () => {
    const { shape, connect, role } = growing()
    shape('baker', 'agent')
    for (const store of ['recipes', 'orders', 'stock']) shape(store, 'folder')
    shape('oven')
    expect(connect('c1', 'baker', 'recipes')).toEqual([])
    expect(connect('c2', 'recipes', 'orders')).toEqual([])
    expect(connect('c3', 'orders', 'stock')).toEqual([])
    expect(role('c1')).toBe('call')
    expect(connect('c4', 'stock', 'oven').sort()).toEqual(['c1', 'c2', 'c3'])
    expect(role('c1')).toBe('flow')
  })

  it('leaves a call alone whose answer it is', () => {
    const { shape, connect, role } = growing()
    shape('baker', 'agent')
    shape('recipes', 'folder')
    shape('oven')
    connect('there', 'baker', 'recipes')
    expect(connect('back', 'recipes', 'baker')).toEqual([])
    expect(role('there')).toBe('call')
    expect(connect('on', 'recipes', 'oven')).toEqual(['there'])
  })

  it('closes a round of stores, whose connectors are hand-offs from then on', () => {
    const { shape, connect, role } = growing()
    for (const store of ['north', 'east', 'south']) shape(store, 'folder')
    connect('ne', 'north', 'east')
    connect('es', 'east', 'south')
    expect(role('es')).toBe('call')
    expect(connect('sn', 'south', 'north').sort()).toEqual(['es', 'ne'])
    expect(role('sn')).toBe('flow')
  })

  it('takes a webhook source out of the run with its first automation, and every connector there', () => {
    const { shape, connect, role } = growing()
    shape('bell', 'open-factory-webhook')
    shape('list', 'folder')
    shape('oven')
    shape('rota', 'open-factory-automation')
    connect('told', 'oven', 'bell')
    connect('kept', 'list', 'bell')
    connect('noted', 'bell', 'oven')
    expect(connect('wakes', 'bell', 'rota').length).toBeGreaterThan(0)
    expect(role('noted')).toBe('link')
    connect('again', 'bell', 'rota')
    connect('after', 'rota', 'oven')
  })

  it('reads a shape that comes after the connectors that name it', () => {
    const { doc, shape, connect, readAgain } = growing()
    shape('baker', 'agent')
    doc.edges.early = createEdge({ id: 'early', source: 'baker', target: 'recipes', style: edgeLookForRole('call') })
    readAgain()
    shape('recipes', 'folder')
    shape('oven')
    expect(connect('on', 'recipes', 'oven')).toEqual(['early'])
  })

  it('answers what the plain way answers in 400 diagrams of every sort of shape', () => {
    const sorts = ['agent', 'person', 'folder', 'folder', 'queue', 'model', 'computer', 'tool-call', 'inbox', 'open-factory-webhook', 'open-factory-automation', 'open-factory-stage', 'open-factory-worker', 'cloud-account', undefined]
    const roles: LinkRole[] = ['flow', 'call', 'uses', 'link']
    let turned = 0
    for (let seed = 0; seed < 400; seed += 1) {
      const random = seeded(seed)
      const { doc, shape, connect, readAgain } = growing()
      // One diagram in two is of stores alone, where the most hangs on what is further on.
      const among = seed % 2 === 0 ? sorts : ['folder', 'folder', 'folder', 'agent', 'model']
      for (let step = 0; step < 36; step += 1) {
        const shapes = Object.keys(doc.nodes)
        if (shapes.length < 3 || random() < 0.2) shape(`s${step}`, oneOf(random, among))
        else {
          const more: Partial<EdgeItem> = {}
          if (random() < 0.1) more.factory = { role: oneOf(random, roles) }
          if (random() < 0.08) more.flow = { ...createEdge({ source: 'a', target: 'b' }).flow, enabled: false } as EdgeItem['flow']
          if (random() < 0.05) more.means = 'trusts'
          turned += connect(`c${step}`, oneOf(random, shapes), oneOf(random, shapes), more).length
        }
        if (random() < 0.03) readAgain()
      }
    }
    expect(turned).toBeGreaterThan(500)
  })
})

describe('the first connector from one shape to another', () => {
  it('is the first of the diagram, with those that came since', () => {
    const { doc, shape, connect } = growing()
    for (const id of ['oven', 'shelf', 'till']) shape(id)
    connect('a', 'oven', 'shelf')
    connect('b', 'shelf', 'oven')
    const grown = readAsItGrows(doc)
    const second = createEdge({ id: 'c', source: 'oven', target: 'shelf' })
    grown.connectorCame(second)
    grown.connectorCame(createEdge({ id: 'd', source: 'till', target: 'till' }))
    expect(grown.between('oven', 'shelf')?.id).toBe('a')
    expect(grown.between('shelf', 'oven')?.id).toBe('b')
    expect(grown.between('till', 'till')?.id).toBe('d')
    expect(grown.between('till', 'oven')).toBeUndefined()
  })
})

describe('the work of a connector', () => {
  /** How often the connectors are asked while so many are added between stores, 10 a store, and an agent that reads them. */
  const workOf = (connectors: number): number => {
    const doc = createDocument('Bakery')
    const grown = readAsItGrows(doc)
    const random = seeded(7)
    const stores = Array.from({ length: connectors / 10 }, (_, place) => `s${place}`)
    for (const id of stores) grown.shapeCame((doc.nodes[id] = createNode({ id, concept: 'folder', layerId: doc.layers[0].id })))
    asked.times = 0
    for (let place = 0; place < connectors; place += 1) {
      const edge = createEdge({ id: `c${place}`, source: oneOf(random, stores), target: oneOf(random, stores) })
      doc.edges[edge.id] = edge
      grown.connectorCame(edge)
    }
    return asked.times
  }

  it('does not grow with the connectors that stand', () => {
    expect(workOf(4000) / workOf(1000)).toBeLessThan(6)
  })
})
