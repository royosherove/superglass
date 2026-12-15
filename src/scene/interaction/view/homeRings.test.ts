import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../../model/defaults'
import { putHomeLoop } from '../../../model/homeLoop'
import type { ArchDocument, ID } from '../../../model/types'
import { tintOn } from '../../edges/tint'
import { homeRings } from './homeRings'

/** Client with a loop to Route (cyan) and one to Store (orange), and Route with a loop to Store (green); boxes far enough apart for each loop to have its room. */
function drawing(background = '#ffffff'): ArchDocument {
  const doc = createDocument('Rings')
  doc.settings.background = background
  const layerId = doc.layers[0].id
  const place = (id: ID, x: number, z: number, kind: 'box' | 'zone' = 'box') => {
    doc.nodes[id] = createNode({ id, layerId, kind, x, z, label: id })
  }
  place('client', 0, 0)
  place('route', 400, 0)
  place('store', 0, 400)
  putHomeLoop(doc, { id: 'toRoute', home: 'client', end: 'route', color: '#41e0ff' })
  putHomeLoop(doc, { id: 'toStore', home: 'client', end: 'store', color: '#ff8a3d' })
  putHomeLoop(doc, { id: 'onward', home: 'route', end: 'store', color: '#3ddc84' })
  return doc
}

describe('the homes that wear a dashed ring', () => {
  let doc: ArchDocument
  const all = (): ReadonlySet<ID> => new Set(Object.keys(doc.nodes))
  const rings = (asked: Partial<Parameters<typeof homeRings>[0]>) => homeRings({ doc, shown: all(), picked: null, lit: null, presenting: false, dragged: false, ...asked })

  beforeEach(() => {
    doc = drawing()
  })

  it('with nothing picked and nothing under the pointer no shape wears one', () => {
    expect(rings({})).toEqual([])
  })

  it('the home of the loop under the pointer wears it, in the colour that the loop is drawn in on this background', () => {
    expect(rings({ lit: 'toRoute' })).toEqual([{ homeLoopId: 'toRoute', homeId: 'client', color: tintOn('#41e0ff', '#ffffff') }])
    doc = drawing('#0b1020')
    expect(rings({ lit: 'onward' })).toEqual([{ homeLoopId: 'onward', homeId: 'route', color: '#3ddc84' }])
  })

  it('the home of the picked loop wears it too: two rings at the most, the picked one first, and one where the two are the same loop', () => {
    expect(rings({ picked: 'onward', lit: 'toStore' }).map(({ homeId }) => homeId)).toEqual(['route', 'client'])
    expect(rings({ picked: 'toStore', lit: 'toStore' })).toHaveLength(1)
    expect(rings({ picked: 'toStore' })).toEqual([{ homeLoopId: 'toStore', homeId: 'client', color: tintOn('#ff8a3d', '#ffffff') }])
  })

  it('none in front of a room, and none while a drag draws a loop out or carries an end of one', () => {
    expect(rings({ picked: 'toRoute', lit: 'onward', presenting: true })).toEqual([])
    expect(rings({ picked: 'toRoute', lit: 'onward', dragged: true })).toEqual([])
  })

  it('none for a loop that is gone, and none where its home or its end is not shown', () => {
    expect(rings({ lit: 'gone', picked: 'gone' })).toEqual([])
    expect(homeRings({ doc, shown: new Set(['route', 'store']), picked: 'toRoute', lit: 'onward', presenting: false, dragged: false }).map(({ homeLoopId }) => homeLoopId)).toEqual(['onward'])
    expect(homeRings({ doc, shown: new Set(['client', 'store']), picked: 'toRoute', lit: null, presenting: false, dragged: false })).toEqual([])
  })

  it('a home that is a zone wears it as any shape does', () => {
    doc.nodes.edge = createNode({ id: 'edge', layerId: doc.layers[0].id, kind: 'zone', x: -600, z: 0, label: 'Edge' })
    putHomeLoop(doc, { id: 'fromZone', home: 'edge', end: 'store', color: '#41e0ff' })
    expect(rings({ lit: 'fromZone' }).map(({ homeId }) => homeId)).toEqual(['edge'])
  })
})
