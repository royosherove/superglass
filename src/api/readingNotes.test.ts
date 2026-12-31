import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { checkReport } from './check'

/** The order in which a check says what is hard to read (./readingNotes.ts). What each note says is held beside what finds it. */

/** A made-up bakery over its cellar, seen from the south-east in parallel, with one thing to note of every kind. */
function bakery(): ArchDocument {
  const doc = createDocument('Bakery')
  const [floor] = doc.layers
  const cellar = 'cellar'
  doc.layers = [{ ...floor, id: cellar, name: 'Cellar' }, floor]
  const put = (id: ID, label: string, x: number, z: number, size: Partial<NodeItem['size']> = {}, fontSize?: number): void => {
    const node = createNode({ id, kind: 'box', label, layerId: floor.id, x, z, style: fontSize === undefined ? {} : { fontSize } })
    doc.nodes[id] = { ...node, size: { ...node.size, ...size } }
  }
  const person = (id: ID, label: string, layerId: ID, x: number, z: number): void => {
    doc.nodes[id] = createNode({ id, kind: 'person', label, layerId, x, z, style: { fontSize: 64 } })
  }
  const join = (id: ID, source: ID, target: ID, label = ''): void => {
    doc.edges[id] = createEdge({ id, source, target, label, routing: 'straight' })
  }

  // A tall silo before a basket.
  put('basket', 'Basket', 0, 0)
  put('silo', 'Silo', 112, 160, { height: 500 })

  // A chimney before the name of a counter, with crumbs all round it: no plate finds room there to show the name.
  put('counter', 'Counter', 0, -1100, { width: 400, depth: 240 }, 44)
  put('chimney', 'Chimney', 170, -930, { height: 500 }, 44)
  for (let across = -30; across <= 30; across++) for (let deep = -22; deep <= 22; deep++) put(`crumb ${across} ${deep}`, '', across * 14, deep * 14 - 1100, { width: 4, depth: 4, height: 1 })

  // A line of the floor above that is seen over a name in the cellar.
  person('baker', 'Baker of the morning', cellar, 1500, -1100)
  put('stove', 'Stove', 1200, -750)
  put('table', 'Table', 2000, -750)
  join('warm', 'stove', 'table')

  // Two names on two layers that are seen at one place.
  person('guest', 'Guest of the evening', floor.id, -1000, 0)
  person('clerk', 'Clerk of the evening', cellar, -1200, -200)

  // An oven before the words between a till and a bench.
  put('till', 'Till', 900, 0)
  put('bench', 'Bench', 1400, 0)
  put('oven', 'Oven', 1234, 120, { height: 300 })
  join('order', 'till', 'bench', 'sends the order')

  // Words with no room beside the head of their line.
  put('sink', 'Sink', 2000, 0)
  put('rack', 'Rack', 2210, 0)
  join('tins', 'rack', 'sink', 'washes the tins')

  // Two deliveries side by side.
  const low = { width: 120, depth: 16, height: 20 }
  put('shop', 'Shop', 0, 900, low, 11)
  put('van', 'Van', 700, 900, low, 11)
  put('shelf', 'Shelf', 0, 917, low, 11)
  put('cart', 'Cart', 700, 917, low, 11)
  join('bread', 'shop', 'van', 'bread for the morning')
  join('cakes', 'shelf', 'cart', 'cakes for the evening')

  // Words that end just before a bin.
  put('mill', 'Mill', 1200, 1000)
  put('yard', 'Yard', 1900, 1000)
  put('bin', 'Bin', 1550, 1048, { height: 4 })
  join('flour', 'mill', 'yard', 'flour of the week')

  doc.views = [{ id: 'v', name: 'Opening', start: true, pose: { position: [6000, 6000, 6000], target: [0, 0, 0], projection: 'orthographic', zoom: 1 } }]
  return doc
}

describe('the notes of a check on what is hard to read', () => {
  it('tell first what is hidden, crossed or runs together in 3D, then the words of connectors there, then the labels that stand too close', () => {
    const notes = checkReport(bakery()).notes ?? []
    expect(notes.map(({ kind, shapes, connectors = [] }) => [kind, ...shapes, ...connectors])).toEqual([
      ['shape-behind', 'basket', 'silo'],
      ['hidden-in-3d', 'counter', 'chimney'],
      ['name-crossed', 'baker', 'warm'],
      ['names-meet', 'guest', 'clerk'],
      ['words-behind', 'oven', 'order'],
      ['words-on-head', 'tins'],
      ['labels-crowded', 'bread', 'cakes'],
      ['label-near', 'bin', 'flour'],
    ])
  })
})
