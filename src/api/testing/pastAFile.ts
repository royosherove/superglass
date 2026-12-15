import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { EXTENT, WORLD } from '../../model/validate'

/**
 * Drawings whose arrangement sets a shape further from the middle than a place may be, or fits a zone to a side
 * longer than a side may be, and drawings of zones that stand deep inside one another: for the rows of the
 * operation layout and of the app's own arrangement.
 */

/** So many shapes of the usual size on one layer (s0, s1, …), each lying on the one before. */
export function piled(count: number): ArchDocument {
  const doc = createDocument('Piled')
  for (let at = 0; at < count; at++) doc.nodes[`s${at}`] = createNode({ id: `s${at}`, layerId: doc.layers[0].id, x: at * 20, z: at * 20, label: `S${at}` })
  return doc
}

/** Ten shapes lying on one another and, on the layer named, the two shapes of one group that stand most of the drawing apart. */
export function groupApart(layerOfGroup?: string): ArchDocument {
  const doc = piled(10)
  const layerId = layerOfGroup ?? doc.layers[0].id
  doc.nodes.g1 = { ...createNode({ id: 'g1', layerId, x: -900_000, z: 0, label: 'G1' }), groupId: 'pair' }
  doc.nodes.g2 = { ...createNode({ id: 'g2', layerId, x: 900_000, z: 0, label: 'G2' }), groupId: 'pair' }
  return doc
}

/**
 * Two dozen narrow shapes as long as a shape may be, on one spot: a flow sets them one in a row. `along` is the
 * side that is long: 'depth' for a flow to the right, 'width' for a flow down.
 */
export function deepOnOneSpot(along: 'depth' | 'width' = 'depth'): ArchDocument {
  const doc = piled(24)
  const size = along === 'depth' ? { width: 600, depth: EXTENT } : { width: EXTENT, depth: 600 }
  for (const node of Object.values(doc.nodes)) Object.assign(node, { position: { x: 0, z: 0 }, size: { ...node.size, ...size } })
  return doc
}

/** A few hundred shapes of the usual size and one as wide as a shape may be: a grid makes every cell that wide. */
export function manySmallOneWide(): ArchDocument {
  const doc = piled(450)
  doc.nodes.wide = createNode({ id: 'wide', layerId: doc.layers[0].id, x: 0, z: 0, label: 'Wide', size: { width: EXTENT, depth: 100 } })
  return doc
}

/** A zone that holds two shapes which fill more than half of the longest side each. */
export function zoneOfTwoLarge(): ArchDocument {
  const doc = piled(2)
  for (const node of Object.values(doc.nodes)) node.size = { ...node.size, width: 60_000, depth: 60_000 }
  doc.nodes.zone = createNode({ id: 'zone', layerId: doc.layers[0].id, kind: 'zone', x: 0, z: 0, label: 'Zone', size: { width: 90_000, depth: 90_000 } })
  return doc
}

/** Four shapes of the usual size on one spot, as far to the right as a place may be. */
export function atTheEdge(): ArchDocument {
  const doc = piled(4)
  for (const node of Object.values(doc.nodes)) node.position = { x: WORLD, z: 0 }
  return doc
}

/** So many zones, each inside the one before, and in the innermost so many shapes lying on one another. */
export function nested(deep: number, shapes = 3): ArchDocument {
  const doc = piled(shapes)
  for (let at = 0; at < deep; at++) {
    const side = EXTENT - at * 30
    doc.nodes[`z${at}`] = createNode({ id: `z${at}`, layerId: doc.layers[0].id, kind: 'zone', x: 0, z: 0, label: `Z${at}`, size: { width: side, depth: side } })
  }
  return doc
}

/** The furthest that a shape stands from the middle of the drawing, along x or z. */
export const furthest = (doc: ArchDocument): number => Math.max(...Object.values(doc.nodes).flatMap((node) => [Math.abs(node.position.x), Math.abs(node.position.z)]))

/** The shapes that lie across the edge of a zone of their layer: partly in it and partly out. None of these drawings turns a shape. */
export function acrossAnEdge(doc: ArchDocument): string[] {
  const span = (at: number, side: number): [number, number] => [at - side / 2, at + side / 2]
  const across = ([from, to]: [number, number], [zoneFrom, zoneTo]: [number, number]): boolean => to > zoneFrom && from < zoneTo && (from < zoneFrom || to > zoneTo)
  const zones = Object.values(doc.nodes).filter((node) => node.kind === 'zone')
  return Object.values(doc.nodes)
    .filter((node) => node.kind !== 'zone')
    .filter((node) =>
      zones.some((zone) => {
        const x = [span(node.position.x, node.size.width), span(zone.position.x, zone.size.width)] as const
        const z = [span(node.position.z, node.size.depth), span(zone.position.z, zone.size.depth)] as const
        const touches = x[0][1] > x[1][0] && x[0][0] < x[1][1] && z[0][1] > z[1][0] && z[0][0] < z[1][1]
        return zone.layerId === node.layerId && touches && (across(...x) || across(...z))
      }),
    )
    .map((node) => node.id)
}
