import { footprintBounds } from '../../model/geometry'
import type { ArchDocument, EdgeItem, NodeItem } from '../../model/types'
import { plannedRoute } from '../quality'

/** What the rows of the bike share's drawings ask of a drawing: its shapes by name, what stands whole in what, and its lines. */

export const shapes = (drawing: ArchDocument): NodeItem[] => Object.values(drawing.nodes)
export const zones = (drawing: ArchDocument): NodeItem[] => shapes(drawing).filter((node) => node.kind === 'zone')
export const named = (drawing: ArchDocument, label: string): NodeItem => shapes(drawing).find((node) => node.label === label) as NodeItem
export const layerOf = (drawing: ArchDocument, node: NodeItem): string => drawing.layers.find((layer) => layer.id === node.layerId)?.name ?? ''

/** A connector as "from > to: its word". */
export const said = (drawing: ArchDocument, edge: EdgeItem): string => `${drawing.nodes[edge.source.nodeId].label} > ${drawing.nodes[edge.target.nodeId].label}: ${edge.label}`

/** True where the shape stands whole inside the zone. */
export function holds(zone: NodeItem, shape: NodeItem): boolean {
  const [outer, inner] = [footprintBounds(zone), footprintBounds(shape)]
  return zone.id !== shape.id && inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ
}

/** The zone that a shape stands whole in, by its name; none for a shape that stands in the open. */
export const zoneOf = (drawing: ArchDocument, shape: NodeItem): string | undefined => zones(drawing).find((zone) => holds(zone, shape))?.label

/** The connectors that join shapes of two layers. */
export const betweenLayers = (drawing: ArchDocument): EdgeItem[] => Object.values(drawing.edges).filter((edge) => drawing.nodes[edge.source.nodeId].layerId !== drawing.nodes[edge.target.nodeId].layerId)

/** The shapes of another layer that a shape drops a line to, by the name of the shape that the lines leave. */
export function landsOn(drawing: ArchDocument, from: string): NodeItem[] {
  return betweenLayers(drawing).filter((edge) => drawing.nodes[edge.source.nodeId].label === from).map((edge) => drawing.nodes[edge.target.nodeId])
}

/** The pairs of lines that cross on the plan, as they are planned: a stretch that runs east and one that runs south, each through the inside of the other. */
export function crossings(drawing: ArchDocument): string[] {
  const stretches = Object.values(drawing.edges).flatMap((edge) => {
    const route = plannedRoute(drawing, edge) ?? []
    return route.slice(1).map((to, index) => ({ edge: edge.id, from: route[index], to }))
  })
  const between = (value: number, a: number, b: number): boolean => value > Math.min(a, b) && value < Math.max(a, b)
  const found: string[] = []
  for (const east of stretches.filter((one) => one.from.z === one.to.z)) {
    for (const south of stretches.filter((one) => one.from.x === one.to.x && one.edge !== east.edge)) {
      if (between(south.from.x, east.from.x, east.to.x) && between(east.from.z, south.from.z, south.to.z)) found.push(`${east.edge} and ${south.edge}`)
    }
  }
  return found
}
