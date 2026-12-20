import type { Rect2 } from '../../model/geometry'
import { searchSteps } from '../path'
import { seeded } from './sankeysByHand'

/** What the rows of the lanes and of the walk over them share: boxes, fields of shapes at seeded places, and the count of search steps. */

export function box(minX: number, minZ: number, width: number, depth: number): Rect2 {
  return { minX, maxX: minX + width, minZ, maxZ: minZ + depth }
}

export function overlap(a: Rect2, b: Rect2): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ
}

/** The search steps that `work` takes. */
export function stepsOf(work: () => void): number {
  const before = searchSteps()
  work()
  return searchSteps() - before
}

/** A shape as a connector meets it: its bounds, the name under it, and the room that both take. */
export interface FieldShape {
  rect: Rect2
  name: Rect2 | null
  room: Rect2
}

export function bare(rect: Rect2): FieldShape {
  return { rect, name: null, room: rect }
}

/** A shape with its name under it: the name 4 below, 22 deep and `width` wide about the middle. */
export function named(rect: Rect2, width: number): FieldShape {
  const middle = (rect.minX + rect.maxX) / 2
  const name = box(middle - width / 2, rect.maxZ + 4, width, 22)
  const room = {
    minX: Math.min(rect.minX, name.minX),
    maxX: Math.max(rect.maxX, name.maxX),
    minZ: rect.minZ,
    maxZ: name.maxZ,
  }
  return { rect, name, room }
}

/** Rooms of many sizes at seeded places, some on top of others: the same field for the same seed. */
export function strewn(count: number, seed: number): Rect2[] {
  const random = seeded(seed)
  const side = Math.sqrt(count) * 260
  return Array.from({ length: count }, () =>
    box(random() * side, random() * side, 40 + random() * random() * 600, 30 + random() * 300),
  )
}

/** Shapes of many sizes at seeded places, none over another, many closer together than a path needs to pass. */
export function strewnApart(count: number, seed: number, name: (random: () => number) => number = () => 0): FieldShape[] {
  const random = seeded(seed)
  const side = Math.sqrt(count) * 210
  const shapes: FieldShape[] = []
  for (let tries = 0; shapes.length < count && tries < count * 200; tries++) {
    const rect = box(random() * side, random() * side, 40 + random() * 200, 30 + random() * 120)
    const width = name(random)
    const shape = width > 0 ? named(rect, width) : bare(rect)
    const gap = 3 + random() * 40
    const grown = { minX: shape.room.minX - gap, maxX: shape.room.maxX + gap, minZ: shape.room.minZ - gap, maxZ: shape.room.maxZ + gap }
    if (!shapes.some((other) => overlap(grown, other.room))) shapes.push(shape)
  }
  return shapes
}

/** Shapes of many sizes at seeded places, some on top of others. */
export function strewnOver(count: number, seed: number): FieldShape[] {
  const random = seeded(seed)
  const side = Math.sqrt(count) * 300
  return Array.from({ length: count }, () => bare(box(random() * side, random() * side, 40 + random() * random() * 400, 30 + random() * 200)))
}

/** Shapes of one size in even rows of `columns`, with room for two lines between neighbours: the first at the origin, the last at the far corner. */
export function inRows(count: number, columns: number): FieldShape[] {
  return Array.from({ length: count }, (_, i) => bare(box((i % columns) * 200, Math.floor(i / columns) * 160, 120, 60)))
}
