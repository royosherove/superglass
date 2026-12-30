import { describe, expect, it } from 'vitest'
import { apartEdit } from './apartEdit'
import { layersDown, openLaidApart } from './layersApart'
import { reversedEdge } from './reverse'
import { bakeryStack } from './testing/bakeryStack'
import type { ArchDocument } from './types'

/*
 * The bends of a connector between two layers for the page that lays them apart. In the bakery the kitchen goes 440
 * down the page, so Shop1 stands at 0 and Kitchen1 at 440 on it, one over the other in the 3D view.
 */
const ACROSS = 'Shop1-Kitchen1'

function bent(): ArchDocument {
  const doc = bakeryStack()
  doc.edges[ACROSS] = { ...doc.edges[ACROSS], waypoints: [{ x: 5, z: 6 }], waypointsApart: [{ end: 'source', x: -120, z: 0 }, { end: 'target', x: -120, z: 0 }] }
  return doc
}

const onPage = (doc: ArchDocument) => openLaidApart(doc).edges[ACROSS].waypoints

/** The file after `edit` of the page. */
function edited(file: ArchDocument, edit: (drawn: ArchDocument) => void): ArchDocument {
  const down = layersDown(file)
  const drawn = openLaidApart(file, down)
  const next = structuredClone(drawn)
  edit(next)
  for (const table of ['nodes', 'edges'] as const) for (const [id, item] of Object.entries(drawn[table])) if (JSON.stringify(item) === JSON.stringify(next[table][id])) (next[table] as Record<string, unknown>)[id] = item
  return apartEdit({ file, drawn }, down, next)
}

describe('the bends of a connector between two layers that lie apart on the page', () => {
  it('are drawn on that page alone, each beside its own shape', () => {
    const doc = bent()
    expect(onPage(doc)).toEqual([{ x: -120, z: 0 }, { x: -120, z: 440 }])
    expect(openLaidApart({ ...doc, settings: { ...doc.settings, layersApart: undefined } }).edges[ACROSS].waypoints).toEqual([{ x: 5, z: 6 }])
  })

  it('go along when the layers above make room', () => {
    const doc = bent()
    doc.nodes.Shop3.position.z += 100
    expect(onPage(doc)).toEqual([{ x: -120, z: 0 }, { x: -120, z: 540 }])
  })

  it('stay where they are when one of the two shapes is moved, and go along with both', () => {
    const file = bent()
    const alone = edited(file, (page) => void (page.nodes.Kitchen1.position.x += 30))
    expect(onPage(alone)).toEqual([{ x: -120, z: 0 }, { x: -120, z: 440 }])
    expect(alone.edges[ACROSS].waypoints).toEqual([{ x: 5, z: 6 }])
    const both = edited(file, (page) => {
      for (const id of ['Shop1', 'Kitchen1']) page.nodes[id].position.x += 30
    })
    expect(onPage(both)).toEqual([{ x: -90, z: 0 }, { x: -90, z: 440 }])
    expect(both.edges[ACROSS].waypoints, 'the bends of the 3D view too').toEqual([{ x: 35, z: 6 }])
  })

  it('keep their places when the connector is turned round', () => {
    const doc = bent()
    doc.edges[ACROSS] = { ...doc.edges[ACROSS], ...reversedEdge(doc.edges[ACROSS]) }
    expect(onPage(doc)).toEqual([{ x: -120, z: 440 }, { x: -120, z: 0 }])
  })

  it('leave the page and nothing else when they are taken off it', () => {
    const file = bent()
    const free = edited(file, (page) => void delete page.edges[ACROSS].waypoints)
    expect(free.edges[ACROSS]).toEqual({ ...bakeryStack().edges[ACROSS], waypoints: [{ x: 5, z: 6 }] })
  })
})
