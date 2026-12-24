import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import * as model from '../../model/lineUp'
import type { NewNodeInput } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { edgesWithin, movableIds, moveSet, onZoneTitle, zonePassengers } from './zones'

function docWith(nodes: Array<Omit<NewNodeInput, 'layerId'> & { layerId?: string; locked?: boolean }>): ArchDocument {
  const doc = createDocument('Test')
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  for (const input of nodes) {
    const node = createNode({ ...input, layerId: input.layerId ?? 'base' })
    if (input.locked) node.locked = true
    doc.nodes[node.id] = node
  }
  return doc
}

describe('zonePassengers', () => {
  it('carries the shapes whose centre is inside the zone, on its own layer', () => {
    const doc = docWith([
      { id: 'zone', kind: 'zone', x: 0, z: 0, size: { width: 400, depth: 300 } },
      { id: 'inside', x: 100, z: 50 },
      { id: 'straddling', x: 190, z: 0 }, // centre inside, right half sticks out
      { id: 'outside', x: 260, z: 0 }, // overlaps the zone, centre outside
      { id: 'above', x: 0, z: 0, layerId: 'upper' },
    ])
    expect(zonePassengers(doc, ['zone']).sort()).toEqual(['inside', 'straddling'])
  })

  it('leaves locked shapes and shapes that are not zones alone', () => {
    const doc = docWith([
      { id: 'zone', kind: 'zone', x: 0, z: 0, size: { width: 400, depth: 300 } },
      { id: 'pinned', x: 50, z: 0, locked: true },
      { id: 'box', x: -50, z: 0, size: { width: 300, depth: 200 } },
      { id: 'small', x: -50, z: 0, size: { width: 40, depth: 40 } },
    ])
    expect(zonePassengers(doc, ['zone'])).toEqual(expect.arrayContaining(['box', 'small']))
    expect(zonePassengers(doc, ['zone'])).not.toContain('pinned')
    // A plain box carries nothing, however much lies on top of it.
    expect(zonePassengers(doc, ['box'])).toEqual([])
  })

  it('follows the rotation of the zone', () => {
    const doc = docWith([
      { id: 'zone', kind: 'zone', x: 0, z: 0, size: { width: 400, depth: 100 }, rotation: 90 },
      { id: 'alongZ', x: 0, z: 150, size: { width: 40, depth: 40 } }, // inside once the zone is turned
      { id: 'alongX', x: 150, z: 0, size: { width: 40, depth: 40 } }, // inside only if it were not
    ])
    expect(zonePassengers(doc, ['zone'])).toEqual(['alongZ'])
  })

  it('brings the contents of a zone inside a zone, even where they stick out of the outer one', () => {
    const doc = docWith([
      { id: 'outer', kind: 'zone', x: 0, z: 0, size: { width: 600, depth: 400 } },
      { id: 'inner', kind: 'zone', x: 250, z: 0, size: { width: 200, depth: 150 } }, // centre inside outer
      { id: 'tucked', x: 330, z: 0, size: { width: 30, depth: 30 } }, // inside inner, outside outer
    ])
    expect(zonePassengers(doc, ['outer']).sort()).toEqual(['inner', 'tucked'])
  })

  it('does not let a small zone drag off a bigger shape it merely sits on', () => {
    const doc = docWith([
      { id: 'small', kind: 'zone', x: 0, z: 0, size: { width: 200, depth: 150 } },
      { id: 'big', kind: 'zone', x: 10, z: 10, size: { width: 800, depth: 600 } },
      { id: 'backdrop', kind: 'image', x: 0, z: 0, size: { width: 900, depth: 700 } },
    ])
    expect(zonePassengers(doc, ['small'])).toEqual([])
    // The other way round the big one does carry the small one.
    expect(zonePassengers(doc, ['big'])).toEqual(['small'])
  })

  it('does not repeat shapes that are already moving', () => {
    const doc = docWith([
      { id: 'zone', kind: 'zone', x: 0, z: 0, size: { width: 400, depth: 300 } },
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 100, z: 0 },
    ])
    expect(zonePassengers(doc, ['zone', 'a'])).toEqual(['b'])
  })

  it('is the walk of the model, and the list of what may move is the model\'s', () => {
    expect(zonePassengers).toBe(model.zonePassengers)
    expect(movableIds).toBe(model.movableIds)
  })
})

describe('a drag of a zone with what stands on it', () => {
  const doc = docWith([
    { id: 'outer', kind: 'zone', x: 0, z: 0, size: { width: 600, depth: 400 } },
    { id: 'pinned', x: -100, z: 0, size: { width: 40, depth: 40 }, locked: true },
    { id: 'upstairs', x: 0, z: 0, size: { width: 40, depth: 40 }, layerId: 'upper' },
    { id: 'inner', kind: 'zone', x: 250, z: 0, size: { width: 200, depth: 150 } },
    { id: 'shelf', x: 320, z: 0, size: { width: 40, depth: 40 } }, // on the inner zone, outside the outer one
    { id: 'onEdge', x: -300, z: 0, size: { width: 40, depth: 40 } },
    { id: 'pastEdge', x: -301, z: 0, size: { width: 40, depth: 40 } },
  ])

  it('takes the zone in it with its shape and the shape on the edge; not the locked one, the one upstairs or the one past the edge', () => {
    expect(moveSet(doc, ['outer'], true)).toEqual(['outer', 'inner', 'onEdge', 'shelf'])
  })

  it('leaves a locked shape that was asked for and still takes what stands on the zone', () => {
    expect(moveSet(doc, ['pinned', 'outer', 'upstairs'], true)).toEqual(['outer', 'upstairs', 'inner', 'onEdge', 'shelf'])
  })
})

describe('moveSet', () => {
  const doc = docWith([
    { id: 'zone', kind: 'zone', x: 0, z: 0, size: { width: 400, depth: 300 } },
    { id: 'inside', x: 100, z: 50 },
    { id: 'free', x: 900, z: 0 },
    { id: 'pinned', x: 900, z: 300, locked: true },
  ])

  it('is the editable part of the selection plus what its zones carry', () => {
    expect(moveSet(doc, ['zone', 'free', 'pinned'], true)).toEqual(['zone', 'free', 'inside'])
  })

  it('leaves the contents behind when zones do not carry', () => {
    expect(moveSet(doc, ['zone', 'free'], false)).toEqual(['zone', 'free'])
  })

  it('skips ids that no longer exist and shapes on locked or hidden layers', () => {
    const locked = docWith([{ id: 'a' }, { id: 'b', layerId: 'upper' }])
    locked.layers[1].locked = true
    expect(movableIds(locked, ['a', 'b', 'gone'])).toEqual(['a'])
    locked.layers[1].locked = false
    locked.layers[1].visible = false
    expect(movableIds(locked, ['a', 'b'])).toEqual(['a'])
  })
})

describe('edgesWithin', () => {
  it('keeps only the connectors that run between two shapes of the set', () => {
    const doc = docWith([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
    for (const e of [
      createEdge({ id: 'ab', source: 'a', target: 'b' }),
      createEdge({ id: 'bc', source: 'b', target: 'c' }),
      createEdge({ id: 'ca', source: 'c', target: 'a' }),
    ]) {
      doc.edges[e.id] = e
    }
    expect(edgesWithin(doc, ['a', 'b']).map((e) => e.id)).toEqual(['ab'])
    expect(edgesWithin(doc, ['a', 'b', 'c'])).toHaveLength(3)
    expect(edgesWithin(doc, ['a'])).toEqual([])
  })
})

describe('onZoneTitle', () => {
  // 400 × 300 around the origin: the north-west corner is at (-200, -150), the title starts 12 in from it.
  const zone = createNode({ id: 'z', layerId: 'base', kind: 'zone', x: 0, z: 0, label: 'Payments', size: { width: 400, depth: 300 } })

  it('is true on the title in the north-west corner, and a little around it', () => {
    expect(onZoneTitle(zone, { x: -180, z: -130 })).toBe(true)
    expect(onZoneTitle(zone, { x: -199, z: -149 })).toBe(true)
    expect(onZoneTitle(zone, { x: -130, z: -125 })).toBe(true)
  })

  it('is true on the title of a zone with round corners, which begins past the arc of its corner', () => {
    const round = { ...zone, style: { ...zone.style, radius: 150 } }
    // The title of that zone begins 104 east of its west edge: its row of letters reaches to about 190 east of it.
    expect(onZoneTitle(round, { x: -200 + 185, z: -130 })).toBe(true)
    expect(onZoneTitle(zone, { x: -200 + 185, z: -130 })).toBe(false)
    expect(onZoneTitle(round, { x: -200 + 110, z: -130 })).toBe(true)
  })

  it('is false in the body of the zone, where a double-click means "add a box here"', () => {
    expect(onZoneTitle(zone, { x: 0, z: 0 })).toBe(false)
    expect(onZoneTitle(zone, { x: -180, z: -90 })).toBe(false)
    // Level with the title but past the end of the text.
    expect(onZoneTitle(zone, { x: 60, z: -130 })).toBe(false)
  })

  it('grows with the text', () => {
    const long = { ...zone, label: 'Payments and settlement platform' }
    expect(onZoneTitle(long, { x: 60, z: -130 })).toBe(true)
    const tall = { ...zone, label: 'Payments\nEU region\nPCI scope' }
    expect(onZoneTitle(zone, { x: -180, z: -95 })).toBe(false)
    expect(onZoneTitle(tall, { x: -180, z: -95 })).toBe(true)
  })

  it('wraps a long title inside the zone instead of reaching past it', () => {
    const long = { ...zone, label: 'x'.repeat(200) }
    expect(onZoneTitle(long, { x: 190, z: -130 })).toBe(true)
    expect(onZoneTitle(long, { x: 205, z: -130 })).toBe(false)
    // 200 characters take several rows of the zone's width.
    expect(onZoneTitle(long, { x: 0, z: -70 })).toBe(true)
    expect(onZoneTitle(zone, { x: 0, z: -70 })).toBe(false)
  })

  it('leaves an unnamed zone a corner to name it by', () => {
    const unnamed = { ...zone, label: '' }
    expect(onZoneTitle(unnamed, { x: -170, z: -135 })).toBe(true)
    expect(onZoneTitle(unnamed, { x: -100, z: -135 })).toBe(false)
  })

  it('turns with the zone', () => {
    // A quarter turn clockwise: the title corner (local north-west) is now in the north-east.
    const turned = { ...zone, rotation: 90 }
    expect(onZoneTitle(turned, { x: 130, z: -180 })).toBe(true)
    expect(onZoneTitle(turned, { x: -180, z: -130 })).toBe(false)
  })
})
