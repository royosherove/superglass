import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { footprintBounds } from '../model/geometry'
import type { ArchDocument, NodeItem } from '../model/types'
import { applyOps } from './ops'

/**
 * Where a zone grows inside zones, what stands beside it gives way once: a shape that moved out of the way
 * inside one zone is not carried again by a zone that stands beside that zone and gives way after it.
 */

function add(doc: ArchDocument, id: string, kind: 'zone' | 'box', x: number, z: number, width: number, depth: number): void {
  doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, kind, x, z, label: id, size: { width, depth } })
}

/** Whether the frame of a shape lies in the frame of a zone that is not turned. */
function frameLiesIn(shape: NodeItem, zone: NodeItem): boolean {
  const [inner, outer] = [footprintBounds(shape), footprintBounds(zone)]
  return inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ
}

/**
 * A region with a cell and, touching its south edge, a zone beside it. In the cell a small zone at the top; the
 * box `waits` stands south of the small zone, near the south edge of the cell, where `withWaits`.
 */
function plan(withWaits: boolean): ArchDocument {
  const doc = createDocument('Gave once')
  doc.settings.gridSize = 20
  add(doc, 'region', 'zone', 0, 0, 1000, 1400)
  add(doc, 'cell', 'zone', 0, -200, 400, 400)
  add(doc, 'small', 'zone', 0, -320, 200, 100)
  add(doc, 'beside', 'zone', 0, 100, 400, 200)
  add(doc, 'inBeside', 'box', 120, 150, 60, 40)
  if (withWaits) add(doc, 'waits', 'box', 0, -40, 60, 40)
  return doc
}

/** A tall box put in the small zone, which grows south by more than the box `waits` stands from the edge of the cell. */
const tall = { op: 'addShape', kind: 'box', label: 'Tall', in: 'small', size: { width: 100, depth: 200 }, position: { x: 0, z: -250 } }

describe('a shape that gave way inside a zone that grows', () => {
  it('goes as far as the edge that pushed it and stays in its zone: the zone beside, which gives way next, does not carry it', () => {
    const start = plan(true)
    const { doc } = applyOps(start, [tall])
    const grew = footprintBounds(doc.nodes.small).maxZ - footprintBounds(start.nodes.small).maxZ
    expect(grew).toBeGreaterThan(100)
    expect(doc.nodes.waits.position).toEqual({ x: 0, z: -40 + grew })
    expect(frameLiesIn(doc.nodes.waits, doc.nodes.cell)).toBe(true)
    // The zone beside gave way with what stood in it, and lies clear of the cell.
    expect(doc.nodes.inBeside.position.z - start.nodes.inBeside.position.z).toBe(doc.nodes.beside.position.z - start.nodes.beside.position.z)
    expect(footprintBounds(doc.nodes.beside).minZ).toBeGreaterThanOrEqual(footprintBounds(doc.nodes.cell).maxZ)
  })

  it('lies in the zone that an earlier operation of the batch put it in', () => {
    const { doc, results } = applyOps(plan(false), [{ op: 'addShape', kind: 'box', label: 'Put', in: 'cell', size: { width: 60, depth: 40 }, position: { x: 0, z: -40 } }, tall])
    expect(frameLiesIn(doc.nodes[results[0].id!], doc.nodes.cell)).toBe(true)
  })
})
