import { ZONE_PADDING, ZONE_TITLE } from '../../api/layout'
import { KINDS } from '../../model/defaults'
import type { Vec2 } from '../../model/types'
import type { Size2 } from './sizes'

/** Where every shape and zone stands before the drawing is laid out, and the size of every zone. */
export interface Seats {
  shapes: Vec2[]
  zones: Array<{ at: Vec2; size: Size2 }>
}

/** What stands somewhere: `zone` is the zone it stands in, by its place in the list of zones. */
type Standing = { zone?: number }
type Kid = { zone: boolean; index: number }

/** Sizes side by side in rows, as many in a row as the root of their count: where each stands from the middle of them all, and the room they take together. */
function inRows(sizes: readonly Size2[]): { at: Vec2[]; room: Size2 } {
  const columns = Math.max(1, Math.ceil(Math.sqrt(sizes.length)))
  const at: Vec2[] = []
  let width = 0
  let depth = 0
  for (let first = 0; first < sizes.length; first += columns) {
    const row = sizes.slice(first, first + columns)
    const deep = row.reduce((most, size) => Math.max(most, size.depth), 0)
    let across = 0
    for (const size of row) {
      at.push({ x: across + size.width / 2, z: depth + deep / 2 })
      across += size.width + ZONE_PADDING
    }
    width = Math.max(width, across - ZONE_PADDING)
    depth += deep + ZONE_PADDING
  }
  const room = { width, depth: Math.max(0, depth - ZONE_PADDING) }
  return { at: at.map((place) => ({ x: place.x - room.width / 2, z: place.z - room.depth / 2 })), room }
}

/**
 * The first places of a drawing whose file says none. Being inside a zone is geometry in the app (the middle of
 * a shape lies in the zone's outline), so before the layout every shape is seated in its zone: what stands in a
 * zone side by side in rows, the zone fitted round it with its margin and the room of its title, the deepest
 * zone first, and the top of the drawing the same way round the middle. A zone with nothing in it has the usual
 * size of a zone. `sizes`: the size of every shape, in the order of `shapes`. Every zone's `zone` is an earlier
 * one: the zones are walked from the last to the first and back, and nothing calls itself.
 */
export function seated(drawn: { shapes: readonly Standing[]; zones: readonly Standing[] }, sizes: readonly Size2[], grid: number): Seats {
  const onGrid = (value: number): number => Math.round(value / grid) * grid + 0
  const fitted = (value: number): number => Math.ceil(value / (2 * grid)) * 2 * grid
  // What stands in each zone, and at `kids[0]` what stands in none: the shapes first, each list in the order given.
  const kids: Kid[][] = Array.from({ length: drawn.zones.length + 1 }, () => [])
  drawn.shapes.forEach((shape, index) => kids[(shape.zone ?? -1) + 1].push({ zone: false, index }))
  drawn.zones.forEach((zone, index) => kids[(zone.zone ?? -1) + 1].push({ zone: true, index }))

  const zones = drawn.zones.map(() => ({ at: { x: 0, z: 0 }, size: { width: KINDS.zone.size.width, depth: KINDS.zone.size.depth } }))
  const sizeOf = (kid: Kid): Size2 => (kid.zone ? zones[kid.index].size : sizes[kid.index])
  const from: Vec2[][] = kids.map(() => [])
  for (let zone = drawn.zones.length - 1; zone >= 0; zone--) {
    if (kids[zone + 1].length === 0) continue
    const { at, room } = inRows(kids[zone + 1].map(sizeOf))
    from[zone + 1] = at.map((place) => ({ x: place.x, z: place.z + ZONE_TITLE / 2 }))
    zones[zone].size = { width: fitted(room.width + 2 * ZONE_PADDING), depth: fitted(room.depth + 2 * ZONE_PADDING + ZONE_TITLE) }
  }
  from[0] = inRows(kids[0].map(sizeOf)).at

  const shapes: Vec2[] = drawn.shapes.map(() => ({ x: 0, z: 0 }))
  const place = (holder: number, middle: Vec2): void =>
    kids[holder].forEach((kid, nth) => {
      const at = { x: onGrid(middle.x + from[holder][nth].x), z: onGrid(middle.z + from[holder][nth].z) }
      if (kid.zone) zones[kid.index].at = at
      else shapes[kid.index] = at
    })
  place(0, { x: 0, z: 0 })
  drawn.zones.forEach((_, zone) => place(zone + 1, zones[zone].at))
  return { shapes, zones }
}
