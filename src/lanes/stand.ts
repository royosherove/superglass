import type { DiagramContent, ID } from '../model/types'
import { keysIn, stripOf, unitsOf } from './plan'
import type { Lane, LaneOf } from './plan'

/**
 * Whether a drawing stands in lanes, read from where its shapes stand: nothing of lanes is kept anywhere. A
 * zone with all that is in it counts for the strip the zone stands in (`stripOf`); a free shape for its own
 * key; a shape with no key does not count. Linear in the shapes, for it is asked at every change of the
 * drawing while the lens shows the lanes' key: keep the answer by the document's object.
 */

/** A lane as the drawing has it: where its strip begins and ends across the flow, and who else stands in its zones. */
export interface LaneStands extends Lane {
  from: number
  to: number
  /** The shapes of other keys that stand in this lane's zones, most first. */
  others: Array<{ key: string; shapes: number }>
  /** How many of the shapes that stand in this lane are on each layer: a lane's title stands with most of them. */
  onLayer: Record<ID, number>
}

export interface Standing {
  /** The lanes that have a shape, in the order they follow each other down the page. */
  lanes: LaneStands[]
  /** True when there are two lanes or more and no two strips overlap across the flow. */
  apart: boolean
}

interface Strip {
  from: number
  to: number
  others: Map<string, number>
  onLayer: Record<ID, number>
}

export function lanesOf(content: DiagramContent, laneOf: LaneOf, lanes: readonly Lane[]): Standing {
  const strips = new Map<string, Strip>()
  for (const unit of unitsOf(content)) {
    const key = stripOf(unit, laneOf, lanes)
    if (key === null) continue
    const strip = strips.get(key) ?? { from: Infinity, to: -Infinity, others: new Map<string, number>(), onLayer: {} }
    strip.from = Math.min(strip.from, unit.rect.minZ)
    strip.to = Math.max(strip.to, unit.rect.maxZ)
    for (const [other, shapes] of keysIn(unit, laneOf)) {
      if (other !== key) strip.others.set(other, (strip.others.get(other) ?? 0) + shapes)
    }
    for (const node of unit.members) {
      if (node.kind !== 'zone' && laneOf(node) !== null) strip.onLayer[node.layerId] = (strip.onLayer[node.layerId] ?? 0) + 1
    }
    strips.set(key, strip)
  }
  const standing = lanes
    .filter((lane) => strips.has(lane.key))
    .map((lane) => {
      const { from, to, others, onLayer } = strips.get(lane.key) as Strip
      return { ...lane, from, to, others: [...others].map(([key, shapes]) => ({ key, shapes })).sort((a, b) => b.shapes - a.shapes), onLayer }
    })
    .sort((a, b) => a.from - b.from)
  const apart = standing.length > 1 && standing.every((lane, i) => i === 0 || standing[i - 1].to < lane.from)
  return { lanes: standing, apart }
}
