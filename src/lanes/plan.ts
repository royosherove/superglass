import { rankItems, tooClose } from '../api/layout'
import { zoneOfNode } from '../model/factory'
import { footprintBounds, footprintUnion } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import type { DiagramContent, ID, NodeItem, Vec2 } from '../model/types'

/**
 * Lanes: the shapes of the open diagram set out in strips across the flow, one strip a key (a team is the one
 * key today; the planner knows nothing of teams). The flow runs left to right and the strips follow each other
 * down the page, in the order of the list handed in. Along the flow a shape stands by its rank over ALL the
 * shapes of the diagram (the ranking of `src/api/layout.ts`: a shape stands after what feeds it), so a
 * connector between two strips points forwards unless it is a way back. A lane is ONE row: the shapes of one
 * rank stand under each other in their lane, whatever their layer. A shape keeps its layer, and the flat view,
 * which lays the layers on each other, shows no two shapes on each other: a room reads the drawing twice the size.
 *
 * A zone that stands in no other zone moves as ONE thing with all that is in it, as it stands (nothing inside
 * it is arranged anew), into one strip: no shape ever changes the zone it stands in, which a run reads.
 * `planLanes` changes nothing; `applyLanes` (./apply.ts) carries a plan out.
 */

/** One lane: its key, the title a person reads on it and its colour. */
export interface Lane {
  key: string
  title: string
  color: string
}

/** The key of a shape or a zone, or null where it has none. */
export type LaneOf = (node: NodeItem) => string | null

/** What stands in a lane as one thing: a free shape, or a zone that stands in no other with everything in it. */
export interface Unit {
  /** The free shape, or the zone. */
  head: NodeItem
  /** The head and all that stands in it. */
  members: NodeItem[]
  rect: Rect2
}

/**
 * The room kept, in the drawing's units: between two ranks, two shapes of a rank, two lanes.
 * Between two lanes stands a title, 28 px high on the screen at the least: at 12 per cent that is 240 units.
 */
const LANE_GAPS = { rank: 120, shape: 60, lane: 240 } as const

export interface LaneOptions {
  /** The shapes a person (or an agent) can move. */
  movable: ReadonlySet<ID>
  /** The connectors within reach: only these give up their bend points. */
  reach: ReadonlySet<ID>
  /** Every shape moves by a whole number of grid steps. */
  grid: number
}

/** A lane as the plan lays it: how many shapes stand in it, and where its strip begins and ends across the flow. */
export interface PlannedLane extends Lane {
  shapes: number
  from: number
  to: number
}

export interface LanesPlan {
  ok: true
  /** Where every shape and zone that moves will stand. */
  places: Record<ID, Vec2>
  /** The connectors within reach that have a moved shape at an end and bend points to give up. */
  gaveUp: ID[]
  lanes: PlannedLane[]
  /** How many shapes stand in the lanes, zones aside. */
  shapes: number
  /** Shapes and zones that are due a lane and stay: they cannot move, or stand in a zone with one that cannot. */
  stayed: ID[]
  /** The zones that hold shapes of more than one key, each with those keys. */
  mixed: Array<{ zone: ID; keys: string[] }>
}

/** Why nothing is planned: no shape has a key; nothing that has one may move; all that may move is of one key. */
export type LanesRefusal = { ok: false; why: 'no-key' | 'nothing-moves' } | { ok: false; why: 'one-lane'; lane: Lane }

/** The units of a diagram, in the order their heads are met. */
export function unitsOf(content: DiagramContent): Unit[] {
  const members = new Map<ID, NodeItem[]>()
  for (const node of Object.values(content.nodes)) {
    let head = node
    for (let zone = zoneOfNode(content, head); zone; zone = zoneOfNode(content, head)) head = zone
    members.set(head.id, [...(members.get(head.id) ?? []), node])
  }
  return [...members].map(([id, list]) => ({ head: content.nodes[id], members: list, rect: footprintUnion(list) as Rect2 }))
}

/** How many shapes of each key a unit holds, zones aside. */
export function keysIn(unit: Unit, laneOf: LaneOf): Map<string, number> {
  const count = new Map<string, number>()
  for (const node of unit.members) {
    const key = node.kind === 'zone' ? null : laneOf(node)
    if (key !== null) count.set(key, (count.get(key) ?? 0) + 1)
  }
  return count
}

/**
 * THE ONE RULE of which strip a zone or a free shape stands in: its own key; a zone that has none stands in
 * the strip of most of its shapes (of two with as many, the earlier lane). Null: it is due no lane.
 */
export function stripOf(unit: Unit, laneOf: LaneOf, lanes: readonly Lane[]): string | null {
  const own = laneOf(unit.head)
  if (own !== null) return own
  const held = keysIn(unit, laneOf)
  let most: string | null = null
  for (const lane of lanes) {
    if ((held.get(lane.key) ?? 0) > (most === null ? 0 : (held.get(most) as number))) most = lane.key
  }
  return most
}

/** The connectors between two different units, each pair once, in the order the connectors were drawn. */
function linksAmong(content: DiagramContent, units: readonly Unit[]): Array<[number, number]> {
  const unitAt = new Map<ID, number>()
  units.forEach((unit, i) => unit.members.forEach((node) => unitAt.set(node.id, i)))
  const links: Array<[number, number]> = []
  const seen = new Set<string>()
  for (const edge of Object.values(content.edges)) {
    const a = unitAt.get(edge.source.nodeId)
    const b = unitAt.get(edge.target.nodeId)
    if (a === undefined || b === undefined || a === b || seen.has(`${a}>${b}`)) continue
    seen.add(`${a}>${b}`)
    links.push([a, b])
  }
  return links
}

/** The plan of "Arrange in lanes", or why there is none. */
export function planLanes(content: DiagramContent, laneOf: LaneOf, lanes: readonly Lane[], options: LaneOptions): LanesPlan | LanesRefusal {
  const units = unitsOf(content)
  const keys = units.map((unit) => stripOf(unit, laneOf, lanes))
  const due = units.map((_, i) => i).filter((i) => keys[i] !== null)
  if (due.length === 0) return { ok: false, why: 'no-key' }
  const free = due.filter((i) => units[i].members.every((node) => options.movable.has(node.id)))
  if (free.length === 0) return { ok: false, why: 'nothing-moves' }
  const used = lanes.filter((lane) => free.some((i) => keys[i] === lane.key))
  if (used.length === 1) return { ok: false, why: 'one-lane', lane: used[0] }

  const { grid } = options
  // The "+ 0" turns a negative zero into a plain one, so it never reaches a document.
  const step = (value: number): number => Math.ceil(value / grid - 1e-9) * grid + 0
  // A unit moves by whole grid steps, so it may stand up to one step past the place asked for: the gaps hold it.
  const gap = (room: number): number => step(room) + grid
  const moving = new Set(free.flatMap((i) => units[i].members.map((node) => node.id)))
  const stays = Object.values(content.nodes)
    .filter((node) => !moving.has(node.id))
    .map(footprintBounds)

  const { rank } = rankItems(units.length, linksAmong(content, units))
  const was = free.map((i) => units[i].rect)
  const origin = { x: Math.floor(Math.min(...was.map((r) => r.minX)) / grid) * grid, z: Math.floor(Math.min(...was.map((r) => r.minZ)) / grid) * grid }
  // A column a rank, as wide as its widest unit.
  const columns = new Map<number, { at: number; width: number }>()
  let along = origin.x
  for (const column of [...new Set(free.map((i) => rank[i]))].sort((a, b) => a - b)) {
    const width = step(Math.max(...free.filter((i) => rank[i] === column).map((i) => units[i].rect.maxX - units[i].rect.minX)))
    columns.set(column, { at: along, width })
    along += width + gap(LANE_GAPS.rank)
  }

  const shift = new Map<number, Vec2>()
  /** One row set down from `start` across the flow: the units of a rank under each other. Answers where it ends. */
  const setRow = (row: readonly number[], start: number): number => {
    const across = new Map<number, number>()
    let end = start
    for (const i of [...row].sort((a, b) => units[a].rect.minZ - units[b].rect.minZ || a - b)) {
      const { rect } = units[i]
      const column = columns.get(rank[i]) as { at: number; width: number }
      const room = column.width - (rect.maxX - rect.minX)
      const dx = step(column.at + Math.floor(room / 2 / grid) * grid - rect.minX)
      const dz = step((across.get(rank[i]) ?? start) - rect.minZ)
      shift.set(i, { x: dx, z: dz })
      across.set(rank[i], rect.maxZ + dz + gap(LANE_GAPS.shape))
      end = Math.max(end, rect.maxZ + dz)
    }
    return end
  }
  const moved = (i: number): Rect2 => {
    const { rect } = units[i]
    const by = shift.get(i) as Vec2
    return { minX: rect.minX + by.x, maxX: rect.maxX + by.x, minZ: rect.minZ + by.z, maxZ: rect.maxZ + by.z }
  }

  const planned: PlannedLane[] = []
  let across = origin.z
  for (const lane of used) {
    const from = across
    const row = free.filter((i) => keys[i] === lane.key)
    const inTheWay = (): Rect2[] => stays.filter((s) => row.some((i) => tooClose(moved(i), s, grid)))
    let to = setRow(row, from)
    // The row never lies on a shape that stays: it moves past it.
    for (let past = inTheWay(); past.length > 0; past = inTheWay()) to = setRow(row, step(Math.max(...past.map((s) => s.maxZ)) + gap(LANE_GAPS.shape)))
    const shapes = row.reduce((sum, i) => sum + units[i].members.filter((node) => node.kind !== 'zone').length, 0)
    planned.push({ ...lane, shapes, from, to })
    across = to + gap(LANE_GAPS.lane)
  }

  const places: Record<ID, Vec2> = {}
  for (const i of free) {
    const by = shift.get(i) as Vec2
    if (by.x === 0 && by.z === 0) continue
    for (const node of units[i].members) places[node.id] = { x: node.position.x + by.x + 0, z: node.position.z + by.z + 0 }
  }
  const gaveUp = Object.values(content.edges)
    .filter((edge) => options.reach.has(edge.id) && (edge.waypoints?.length ?? 0) > 0 && (edge.source.nodeId in places || edge.target.nodeId in places))
    .map((edge) => edge.id)
  const mixed = free
    .filter((i) => units[i].head.kind === 'zone')
    .map((i) => ({ zone: units[i].head.id, keys: [...keysIn(units[i], laneOf).keys()] }))
    .filter((zone) => zone.keys.length > 1)
  const stayed = due.filter((i) => !free.includes(i)).flatMap((i) => units[i].members.map((node) => node.id))
  return { ok: true, places, gaveUp, lanes: planned, shapes: planned.reduce((sum, lane) => sum + lane.shapes, 0), stayed, mixed }
}
