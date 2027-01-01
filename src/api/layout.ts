import { footprintBounds, leastAndMost, pointInFootprint } from '../model/geometry'
import { groupsOf } from '../model/group'
import { floorsOf } from '../model/layersApart'
import { ownCopy } from '../model/ownCopy'
import type { Rect2 } from '../model/geometry'
import { readSankeys } from '../model/sankey'
import type { DiagramContent, EdgeItem, ID, NodeItem, Sankey, Vec2 } from '../model/types'
import { EXTENT, WORLD } from '../model/validate'
import { fewestCrossings, FOUND_ORDER, swapped } from './layoutOrders'
import type { Finished, Lines, Ordering, OrdersAsked, Tried } from './layoutOrders'
import { DEFAULT_LAYOUT_STRATEGY } from './layoutStrategies'
import { legendsStanding } from './legendStanding'
import type { LayoutDirection, LayoutStrategy } from './layoutStrategies'

/**
 * Tidy layout: arranges the shapes of a layer on the grid, as a layered flow or, by the strategy "grid", in
 * equal cells (./layoutStrategies.ts names the strategies).
 *
 * The recipe of a flow is the classic one, kept small:
 *  1. connectors that close a loop are turned around (for ranking only), so the graph has a direction;
 *  2. every shape gets a rank: the longest path that leads to it (a shape always sits after what feeds it);
 *  3. within a rank, shapes are ordered by the barycentre of their neighbours, sweeping back and forth, which
 *     untangles most crossings; where connectors still cross as they are drawn, other orders are tried
 *     (./layoutOrders.ts);
 *  4. ranks become columns (or rows) on the grid, and shapes slide along their column towards their neighbours
 *     as far as the spacing allows.
 *
 * A long chain (more than seven steps with little branching) is folded into rows that run back and forth, each
 * row starting under the end of the one before, so the connector that joins two rows is a short one. A chain of
 * up to twelve steps that a shape of another layer is connected to stays one row, so that such shapes can
 * stand level with its steps.
 *
 * Parts of a layer that are not connected to each other are laid out separately and packed without overlaps.
 * A zone with nothing in it goes to the far end of its layer, past everything else: left among the flows it
 * would sit where connectors run.
 *
 * Several layers are arranged together the way the built-in "Layered system" example is drawn: every layer
 * gets a band of its own across the flow, the top layer first, so nothing sits on top of anything else when
 * the 2D view overlays the layers, and in 3D the layers step down towards the viewer. Along the flow, a shape
 * lines up with its partners on the other layers: a store sits straight south of the service that uses it,
 * and the connectors between layers run side by side. On every layer but the one arranged first, shapes with
 * partners that are also connected to each other each go to their own partner, where that leaves no more to
 * fix by hand than keeping their flow. Several parts of a layer that want the same place (four triggers that
 * all feed one orchestrator on the layer below) are set out side by side along the band, around the place
 * they want, never stacked across it: stacked, each one's connector would run through the others. A neighbour
 * with a place to itself keeps it, and they move aside together: all told, the parts of a layer move as little
 * from the places they want as their order and spacing allow. Another order of such parts, with fewer crossings,
 * may move them aside by one place more.
 *
 * A drawing that lays its layers apart in the flat view (`stacked`) needs no bands: its layers stand over one
 * another, and each shape right over its partner on the layer below, or under the one on the layer above, where
 * the layer below holds none. So the stack in 3D is a true one, and the flat view is clear because it draws the
 * layers apart. Parts that want one place stand side by side around it, and every other part keeps its own.
 * Seen from the side a shape hides what stands behind and beneath it, so a stack is given wider gaps where the
 * usual ones leave it crowded in 3D (`crowded` of the options).
 * Layers of one floor lie in one picture in both views: each keeps clear of the others.
 *
 * A zone and the shapes inside it are arranged as one thing: the shapes among themselves first, the zone
 * fitted around them, and that whole takes its place in the layer like any other shape. "Inside" is geometry
 * (a shape whose centre is within the zone's outline), the same rule the app uses when a zone is dragged.
 *
 * A group of shapes is one thing too: it takes one place and each of its shapes stays where it stood to the
 * others. A group with a locked shape stays where it is, whole. The rows of a legend are such a group in their zone.
 *
 * A grid reads no connector: the shapes of a layer, and those inside a zone, stand in equal cells in the order
 * of the drawing. Bands, zones as one thing and the layers that stay are those of a flow.
 *
 * A Sankey places its own bars: a layout moves none, whichever strategy is asked. The other shapes are arranged
 * clear of each Sankey as of one block, its frame, and a group that holds a bar stays where it is, whole.
 *
 * Deterministic: the same diagram always gives the same result, and laying out twice changes nothing more.
 * Locked shapes are left where they are.
 */

export type { LayoutDirection }

export interface LayoutOptions {
  /** The layers to arrange, in any order. */
  layerIds: readonly ID[]
  /** Grid size: every shape centre ends up on a multiple of it. */
  grid: number
  /** Which way the flow runs: left to right (default) or top to bottom. */
  direction?: LayoutDirection
  /** How the shapes are set out: along their connectors (default), or in equal cells. */
  strategy?: LayoutStrategy
  /** Space between consecutive ranks. Default 120. */
  rankGap?: number
  /** Space between neighbours in a rank, and between separate parts. Default 60. */
  nodeGap?: number
  /** Tries other orders where connectors cross. Without it the order found by the neighbours stands. */
  orders?: OrdersAsked
  /** Tells how crowded a drawing of several layers is in 3D: the gaps then grow until nothing is, or as far as it helps. Not asked where one layer is arranged. */
  crowded?: (arranged: DiagramContent) => number
  /** The drawing lays its layers apart in the flat view: they get no bands, and each shape stands over its partner. */
  stacked?: boolean
  /** How far the name written under a shape reaches past it (`nameReach`, ./pictureNames.ts): handed in, since the readers of files load this without the scene. Without it a name has the gap alone. */
  nameReach?: (node: NodeItem) => number
  /** True of a shape that stands in a zone and is no shape of it: it is set out beside the zone, not in it. Without it a zone keeps whatever stands in it. */
  stranger?: (shape: ID, zone: ID) => boolean
}

/** The bars that a layout left where their Sankeys lay them: how many bars, of how many Sankeys. */
export interface BarsLeft {
  bars: number
  sankeys: number
}

export interface LayoutOutcome {
  /** Shapes whose position (or, for zones, size) changed. */
  moved: ID[]
  /** Locked shapes that were left alone. */
  locked: ID[]
  /** The bars of Sankeys that were left alone, where there are any. */
  bars?: BarsLeft
  /** The gaps that were taken for the 3D view, where the usual ones left it crowded. */
  gaps?: Gaps
}

/** The space between two ranks, and between two neighbours. */
export interface Gaps {
  rank: number
  node: number
}

export const USUAL_GAPS: Gaps = { rank: 120, node: 60 }

/**
 * The wider gaps that a crowded 3D view is tried with, the closest first. Across the flow a layer above hides more of
 * the one beneath it than along the flow, so that gap grows faster.
 */
const WIDER_GAPS: readonly Gaps[] = [[160, 100], [200, 160], [280, 240], [360, 320]].map(([rank, node]) => ({ rank, node }))

/** What a layout says of the bars that it left: one sentence, whatever was asked. */
export function barsLeftSaid({ bars, sankeys }: BarsLeft): string {
  return `left the bars of Sankeys where their Sankeys lay them (bars: ${bars}, Sankeys: ${sankeys}).`
}

/** The Sankeys of a diagram as a layout asks of them: one reading answers every question. */
export interface SankeysStanding {
  /** Whether this shape is a bar of a Sankey. */
  isBar: (id: ID) => boolean
  /** The bars among these shapes, counted with their Sankeys; undefined where none of them is a bar. */
  barsAmong: (shapes: readonly ID[]) => BarsLeft | undefined
  /** For each Sankey with a bar among these shapes: the box round its frame and those bars. */
  blocksOf: (shapes: readonly NodeItem[]) => Rect2[]
}

/** Reads the Sankeys of a diagram once, for a layout: which shapes are bars, and where each Sankey stands. */
export function sankeysStanding(content: Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>): SankeysStanding {
  const read = readSankeys(content)
  const sankeyOf = new Map<ID, Sankey>()
  for (const id of Object.keys(content.nodes)) {
    const sankey = read.sankeyOfBar(id)
    if (sankey) sankeyOf.set(id, sankey)
  }
  const frameOf = ({ at, along, across }: Sankey): Rect2 => ({ minX: at.x, maxX: at.x + along, minZ: at.z, maxZ: at.z + across })
  return {
    isBar: (id) => sankeyOf.has(id),
    barsAmong(shapes) {
      const theirs = shapes.flatMap((id) => sankeyOf.get(id) ?? [])
      return theirs.length === 0 ? undefined : { bars: theirs.length, sankeys: new Set(theirs).size }
    },
    blocksOf(shapes) {
      const blocks = new Map<Sankey, Rect2[]>()
      for (const shape of shapes) {
        const sankey = sankeyOf.get(shape.id)
        if (sankey) blocks.set(sankey, [...(blocks.get(sankey) ?? [frameOf(sankey)]), footprintBounds(shape)])
      }
      return [...blocks.values()].map(union)
    },
  }
}

interface Settings {
  grid: number
  stacked: boolean
  right: boolean
  strategy: LayoutStrategy
  rankGap: number
  nodeGap: number
  nameReach: (node: NodeItem) => number
  stranger: (shape: ID, zone: ID) => boolean
  ordering: Ordering
  /** Hears the lines of each part and each row, once they have their order. */
  ordered: (ranks: ID[][]) => void
  /** The shapes that a connector joins to a shape of another layer. */
  acrossLayers: ReadonlySet<ID>
  /** The group of shapes that each shape of one moves with. */
  mates: ReadonlyMap<ID, readonly ID[]>
  /** The bars of Sankeys, and the shapes of a group that holds a locked shape or a bar: such a group stays where it is, whole. */
  stay: ReadonlySet<ID>
}

/** Room kept around the shapes of a zone when it is refitted, and above them for its title. */
export const ZONE_PADDING = 40
export const ZONE_TITLE = 20
/** Unconnected shapes are set out in rows about this long. */
const LOOSE_ROW = 900
/** A chain with more steps than this is folded into rows: nobody can follow one row a dozen shapes long. */
const WRAP_AFTER = 7
/** How many steps a row of a folded chain holds, at most. */
const WRAP_ROW = 6
/** A chain that a shape of another layer is connected to stays one row when it has no more steps than this. */
const ONE_ROW_UP_TO = 12
/**
 * How many zones may stand inside one another in a drawing that is arranged: a zone inside this many others is
 * one too deep. A zone with what stands in it is made one unit by a call one deeper each time (`unitsOf`), which
 * counts how deep its zones stand before it makes a unit. Measured: the command line still arranges zones 1,999 deep, twenty times this, and
 * no drawing of a person comes near it.
 */
export const ZONES_DEEP_AT_MOST = 100

/** What an arrangement ends with where the zones of the drawing stand deeper inside one another than `ZONES_DEEP_AT_MOST`. Its message says so in plain words. */
export class ZonesTooDeep extends Error {
  constructor() {
    super(`this drawing has zones more than ${ZONES_DEEP_AT_MOST} deep inside one another, which is more than a layout arranges.`)
  }
}

/** What of an arrangement a drawing file cannot hold. */
export interface PastAFile {
  /** Shapes that stand further from the middle of the drawing than a place may be. */
  shapes: number
  /** Zones that were fitted to a side longer than a side may be. */
  zones: number
  /**
   * The shapes alone are wider than a drawing: their columns, or their rows, set side by side with no room
   * between. Moving shapes nearer the middle does not make such an arrangement fit; smaller shapes do.
   */
  large: boolean
}

/** Asked of the shapes that an arrangement moved, as they stand afterwards, whichever strategy and scope made it. */
export function pastAFile(moved: readonly NodeItem[]): PastAFile {
  const shapes = moved.filter((node) => Math.abs(node.position.x) > WORLD || Math.abs(node.position.z) > WORLD).length
  const zones = moved.filter((node) => node.kind === 'zone' && (node.size.width > EXTENT || node.size.depth > EXTENT)).length
  const alone = moved.filter((node) => node.kind !== 'zone')
  const sideBySide = (place: (node: NodeItem) => number, side: (node: NodeItem) => number): number =>
    new Set(alone.map(place)).size * alone.reduce((longest, node) => Math.max(longest, side(node)), 0)
  const columns = sideBySide((node) => node.position.x, (node) => node.size.width)
  const rows = sideBySide((node) => node.position.z, (node) => node.size.depth)
  return { shapes, zones, large: Math.max(columns, rows) > 2 * WORLD }
}

// The "+ 0" turns a negative zero into a plain one, so it never reaches a document.
function ceilTo(value: number, grid: number): number {
  return Math.ceil(value / grid - 1e-9) * grid + 0
}

function roundTo(value: number, grid: number): number {
  return Math.round(value / grid) * grid + 0
}

function mean(values: readonly number[]): number {
  let sum = 0
  for (const v of values) sum += v
  return sum / values.length
}

/** True when the rectangles are closer than `gap` to each other. */
export function tooClose(a: Rect2, b: Rect2, gap: number): boolean {
  return a.minX < b.maxX + gap && a.maxX + gap > b.minX && a.minZ < b.maxZ + gap && a.maxZ + gap > b.minZ
}

function shifted(r: Rect2, dx: number, dz: number): Rect2 {
  return { minX: r.minX + dx, maxX: r.maxX + dx, minZ: r.minZ + dz, maxZ: r.maxZ + dz }
}

function union(rects: readonly Rect2[]): Rect2 {
  return {
    minX: Math.min(...rects.map((r) => r.minX)),
    maxX: Math.max(...rects.map((r) => r.maxX)),
    minZ: Math.min(...rects.map((r) => r.minZ)),
    maxZ: Math.max(...rects.map((r) => r.maxZ)),
  }
}

/**
 * Positions for the members of one rank: as close to `desired` as possible while keeping the order and the
 * separation (`separation[k]` is the least distance between member k − 1 and member k). All on the grid.
 */
function settle(desired: readonly number[], separation: readonly number[], grid: number): number[] {
  const n = desired.length
  // Two answers that both respect the spacing: one pushes members down out of each other's way, the other up.
  // Their average respects it too (the constraint is linear) and sits evenly around what was asked for.
  const down = [...desired]
  for (let k = 1; k < n; k++) down[k] = Math.max(desired[k], down[k - 1] + separation[k])
  const up = [...desired]
  for (let k = n - 2; k >= 0; k--) up[k] = Math.min(desired[k], up[k + 1] - separation[k + 1])
  const out = down.map((d, k) => Math.floor((d + up[k]) / 2 / grid + 1e-9) * grid + 0)
  // Flooring keeps the spacing in exact arithmetic; this makes it hold whatever the rounding did.
  for (let k = 1; k < n; k++) out[k] = Math.max(out[k], out[k - 1] + separation[k])
  return out
}

/**
 * Positions for parts that stand in one row: in order and `separation` apart like `settle`'s, but so that the
 * parts move as little from the places they ask for, all told, as that allows. A part with room around its
 * place stands on it; parts that ask for places too near each other stand side by side and move aside for it
 * together. Where several answers move as little, the one that leaves more parts that have a place to
 * themselves on it wins, then the one nearest to `settle`'s even spread.
 */
function settleLeastMoved(desired: readonly number[], separation: readonly number[], grid: number): number[] {
  const spread = settle(desired, separation, grid)
  // Measured from where it would stand packed tight against the parts before it, a part only has to stand no
  // lower than the part before it: then the spacing holds.
  let packed = 0
  const tight = separation.map((gap) => (packed += gap))
  const wish = desired.map((place, k) => place - tight[k])
  const alone = wish.map((w, k) => (k === 0 || w >= wish[k - 1]) && (k === wish.length - 1 || wish[k + 1] >= w))
  // Neighbours that cannot each have their wish take one place together: a middle one of their wishes moves
  // them least, and between the two middle wishes of an even count every place moves them as little.
  const shared = (from: number, to: number): number => {
    const sorted = wish.slice(from, to).sort((a, b) => a - b)
    const [low, high] = [sorted[(sorted.length - 1) >> 1], sorted[sorted.length >> 1]]
    const near = Math.min(high, Math.max(low, mean(spread.slice(from, to).map((place, k) => place - tight[from + k]))))
    const kept = (at: number): number => wish.slice(from, to).filter((w, k) => w === at && alone[from + k]).length
    const [first, second] = near - low <= high - near ? [low, high] : [high, low]
    return kept(first) + kept(second) === 0 ? near : kept(first) >= kept(second) ? first : second
  }
  const pools: Array<{ from: number; at: number }> = []
  wish.forEach((w, k) => {
    const pool = { from: k, at: w }
    while (pools.length > 0 && pools[pools.length - 1].at > pool.at) {
      pool.from = (pools.pop() as { from: number }).from
      pool.at = shared(pool.from, k + 1)
    }
    pools.push(pool)
  })
  return pools.flatMap((pool, p) => {
    const to = p + 1 < pools.length ? pools[p + 1].from : wish.length
    return tight.slice(pool.from, to).map((before) => Math.floor(pool.at / grid + 1e-9) * grid + before + 0)
  })
}

/** One connected part of a layer, laid out around its own origin. */
interface Block {
  /** Indices into the layer's items. */
  members: number[]
  /** Centre of each member, by item index, in layer coordinates relative to the block's origin. */
  at: Map<number, Vec2>
  /** Bounds of the members' footprints, same coordinates. */
  rect: Rect2
}

export interface Graph {
  /** Neighbours that come before / after each item once loops are broken. */
  before: number[][]
  after: number[][]
  rank: number[]
}

/** Breaks loops, then ranks every item by the longest path that leads to it. */
export function rankItems(count: number, links: ReadonlyArray<readonly [number, number]>): Graph {
  const out: number[][] = Array.from({ length: count }, () => [])
  const incoming = new Array<number>(count).fill(0)
  for (const [a, b] of links) {
    out[a].push(b)
    incoming[b]++
  }

  // Depth-first from the sources (then from whatever is left, which sits on a loop): a link that points back at
  // something still being explored closes a loop, and is turned around.
  const before: number[][] = Array.from({ length: count }, () => [])
  const after: number[][] = Array.from({ length: count }, () => [])
  const state = new Uint8Array(count) // 0 unseen, 1 being explored, 2 done
  const roots = [...Array(count).keys()].sort((a, b) => Number(incoming[a] > 0) - Number(incoming[b] > 0) || a - b)
  for (const root of roots) {
    if (state[root] !== 0) continue
    const stack: Array<{ node: number; next: number }> = [{ node: root, next: 0 }]
    state[root] = 1
    while (stack.length > 0) {
      const frame = stack[stack.length - 1]
      if (frame.next >= out[frame.node].length) {
        state[frame.node] = 2
        stack.pop()
        continue
      }
      const to = out[frame.node][frame.next++]
      const [from, target] = state[to] === 1 ? [to, frame.node] : [frame.node, to]
      after[from].push(target)
      before[target].push(from)
      if (state[to] === 0) {
        state[to] = 1
        stack.push({ node: to, next: 0 })
      }
    }
  }

  // Longest path, in topological order.
  const rank = new Array<number>(count).fill(0)
  const waiting = before.map((b) => b.length)
  const order: number[] = []
  const ready = [...Array(count).keys()].filter((i) => waiting[i] === 0)
  for (let head = 0; head < ready.length; head++) {
    const i = ready[head]
    order.push(i)
    for (const next of after[i]) {
      rank[next] = Math.max(rank[next], rank[i] + 1)
      if (--waiting[next] === 0) ready.push(next)
    }
  }
  // A source has nothing holding it at the start: move it next to the first thing it feeds.
  for (const i of order) {
    if (before[i].length === 0 && after[i].length > 0) rank[i] = Math.min(...after[i].map((n) => rank[n])) - 1
  }
  return { before, after, rank }
}

/**
 * Lays out one connected part. `hint` orders shapes that the connectors leave undecided; `overlaid` says that
 * a shape of another layer is connected to a shape of the part. `nameOf` gives the id
 * that an ordering names an item by.
 */
function layoutBlock(
  members: number[],
  graph: Graph,
  extent: ReadonlyArray<{ along: number; across: number }>,
  hint: readonly number[],
  overlaid: boolean,
  nameOf: (item: number) => ID,
  s: Settings,
): Block {
  const byRank = new Map<number, number[]>()
  for (const i of members) byRank.set(graph.rank[i], [...(byRank.get(graph.rank[i]) ?? []), i])
  const ranks = [...byRank.keys()].sort((a, b) => a - b).map((r) => byRank.get(r) as number[])
  for (const rank of ranks) rank.sort((a, b) => hint[a] - hint[b] || a - b)

  // Order by barycentre. `slot` is where an item sits in its rank, 0..1, so ranks of different sizes compare.
  const slot = new Map<number, number>()
  const seat = (rank: number[]): void => rank.forEach((i, k) => slot.set(i, (k + 0.5) / rank.length))
  ranks.forEach(seat)
  const reorder = (rank: number[], neighbours: number[][]): void => {
    const weight = new Map<number, number>()
    for (const i of rank) {
      const near = neighbours[i]
      weight.set(i, near.length > 0 ? mean(near.map((n) => slot.get(n) as number)) : (slot.get(i) as number))
    }
    const position = new Map(rank.map((i, k) => [i, k]))
    rank.sort((a, b) => (weight.get(a) as number) - (weight.get(b) as number) || (position.get(a) as number) - (position.get(b) as number))
    seat(rank)
  }
  if (!s.ordering.asTheyStand) {
    for (let round = 0; round < 4; round++) {
      for (let r = 1; r < ranks.length; r++) reorder(ranks[r], graph.before)
      for (let r = ranks.length - 2; r >= 0; r--) reorder(ranks[r], graph.after)
    }
    for (let r = 1; r < ranks.length; r++) reorder(ranks[r], graph.before)
  }
  for (const rank of ranks) swapped(rank, nameOf, s.ordering.swaps)
  s.ordered(ranks.map((rank) => rank.map(nameOf)))

  // Along the flow: one column per rank, as wide as its widest member.
  const along = new Map<number, number>()
  let cursor = 0
  let previous = 0
  ranks.forEach((rank, r) => {
    const widest = Math.max(...rank.map((i) => extent[i].along))
    if (r > 0) cursor += ceilTo(previous / 2 + widest / 2 + s.rankGap, s.grid)
    previous = widest
    for (const i of rank) along.set(i, cursor)
  })

  // Across the flow: start evenly stacked, then let every rank slide towards its neighbours.
  const across = new Map<number, number>()
  const separations = ranks.map((rank) =>
    rank.map((i, k) => (k === 0 ? 0 : ceilTo(extent[rank[k - 1]].across / 2 + extent[i].across / 2 + s.nodeGap, s.grid))),
  )
  ranks.forEach((rank, r) => {
    let at = 0
    const stacked = rank.map((_, k) => (at += separations[r][k]))
    const middle = roundTo((stacked[0] + stacked[stacked.length - 1]) / 2, s.grid)
    rank.forEach((i, k) => across.set(i, stacked[k] - middle))
  })
  const slide = (r: number, neighbours: number[][]): void => {
    const rank = ranks[r]
    const desired = rank.map((i) => {
      const near = neighbours[i]
      return near.length > 0 ? mean(near.map((n) => across.get(n) as number)) : (across.get(i) as number)
    })
    settle(desired, separations[r], s.grid).forEach((value, k) => across.set(rank[k], value))
  }
  for (let pass = 0; pass < 3; pass++) {
    for (let r = 1; r < ranks.length; r++) slide(r, graph.before)
    for (let r = ranks.length - 2; r >= 0; r--) slide(r, graph.after)
  }

  // A long chain is folded into rows that run back and forth: each row starts under the end of the one
  // before, so the connector that joins them is short and straight. Flows that branch a lot are left as they
  // are: folded, their connectors would cross from row to row. So is a chain of up to twelve steps that a
  // shape of another layer is connected to: only in one row can such shapes stand level with its steps.
  const oneRow = overlaid && ranks.length <= ONE_ROW_UP_TO
  if (ranks.length > WRAP_AFTER && members.length <= ranks.length * 1.5 && !oneRow) {
    const rows = Math.ceil(ranks.length / WRAP_ROW)
    const perRow = Math.ceil(ranks.length / rows)
    let turn = 0
    let floor = 0
    for (let row = 0; row < rows; row++) {
      const slice = ranks.slice(row * perRow, (row + 1) * perRow)
      const forward = row % 2 === 0
      let step = 0
      let last = 0
      let top = Infinity
      let bottom = -Infinity
      slice.forEach((rank, r) => {
        const widest = Math.max(...rank.map((i) => extent[i].along))
        if (r > 0) step += ceilTo(last / 2 + widest / 2 + s.rankGap, s.grid)
        last = widest
        for (const i of rank) {
          along.set(i, forward ? turn + step : turn - step)
          top = Math.min(top, (across.get(i) as number) - extent[i].across / 2)
          bottom = Math.max(bottom, (across.get(i) as number) + extent[i].across / 2)
        }
      })
      turn = forward ? turn + step : turn - step
      const shift = row === 0 ? 0 : ceilTo(floor + s.rankGap - top, s.grid)
      if (shift !== 0) for (const rank of slice) for (const i of rank) across.set(i, (across.get(i) as number) + shift)
      floor = bottom + shift
    }
  }

  const at = new Map<number, Vec2>()
  const rects: Rect2[] = []
  for (const i of members) {
    const u = along.get(i) as number
    const v = across.get(i) as number
    const centre = s.right ? { x: u, z: v } : { x: v, z: u }
    const half = s.right
      ? { x: extent[i].along / 2, z: extent[i].across / 2 }
      : { x: extent[i].across / 2, z: extent[i].along / 2 }
    at.set(i, centre)
    rects.push({ minX: centre.x - half.x, maxX: centre.x + half.x, minZ: centre.z - half.z, maxZ: centre.z + half.z })
  }
  return { members, at, rect: union(rects) }
}

function moveBlock(block: Block, dx: number, dz: number): void {
  for (const [i, p] of block.at) block.at.set(i, { x: p.x + dx, z: p.z + dz })
  block.rect = shifted(block.rect, dx, dz)
}

/** The two directions of a layout: along the flow, and across it. */
interface Axes {
  flowOf: (p: Vec2) => number
  crossOf: (p: Vec2) => number
  flowMin: (r: Rect2) => number
  flowMax: (r: Rect2) => number
  crossMin: (r: Rect2) => number
  crossMax: (r: Rect2) => number
  move: (block: Block, along: number, across: number) => void
}

function axesFor(right: boolean): Axes {
  return right
    ? {
        flowOf: (p) => p.x,
        crossOf: (p) => p.z,
        flowMin: (r) => r.minX,
        flowMax: (r) => r.maxX,
        crossMin: (r) => r.minZ,
        crossMax: (r) => r.maxZ,
        move: (block, along, across) => moveBlock(block, along, across),
      }
    : {
        flowOf: (p) => p.z,
        crossOf: (p) => p.x,
        flowMin: (r) => r.minZ,
        flowMax: (r) => r.maxZ,
        crossMin: (r) => r.minX,
        crossMax: (r) => r.maxX,
        move: (block, along, across) => moveBlock(block, across, along),
      }
}

/** A thing a layer arranges: one shape, a group of shapes, or a zone with everything inside it, which moves as a whole. */
interface Unit {
  /** The shape, the zone, or the first shape of a group of shapes, standing in the middle of the unit. */
  node: NodeItem
  /** Where every shape that moves with the unit sits, relative to the unit's centre (zones excluded). */
  offsets: Map<ID, Vec2>
  /** Groups: the rectangle of every zone in it (its own and the ones nested in it), relative to the unit's centre. */
  frames: Map<ID, Rect2>
  width: number
  depth: number
}

/** The room of one shape. The gap after it holds the name written under it; a name that is longer than the gap makes the room deeper by whole steps of the grid, as many on both sides: the shape stands in the middle of it, and what stands level with the middle of two such shapes is on the grid. */
function roomOf(node: NodeItem, s: Settings): Rect2 {
  const bounds = footprintBounds(node)
  const past = ceilTo(Math.max(0, s.nameReach(node) - Math.min(s.nodeGap, s.rankGap)), s.grid)
  return { ...bounds, minZ: bounds.minZ - past, maxZ: bounds.maxZ + past }
}

function single(node: NodeItem, s: Settings): Unit {
  const room = roomOf(node, s)
  return { node, offsets: new Map([[node.id, { x: 0, z: 0 }]]), frames: new Map(), width: room.maxX - room.minX, depth: room.maxZ - room.minZ }
}

/** A group of shapes as one unit, carried as it stands: each shape keeps its place among the others. */
function carried(shapes: readonly NodeItem[], s: Settings): Unit {
  const bounds = union(shapes.map(footprintBounds))
  const first = shapes[0].position
  // A whole number of grid cells from the first shape, so that shapes that stood on the grid stand on it afterwards.
  const middle = { x: first.x + roundTo((bounds.minX + bounds.maxX) / 2 - first.x, s.grid), z: first.z + roundTo((bounds.minZ + bounds.maxZ) / 2 - first.z, s.grid) }
  return {
    node: { ...shapes[0], position: middle },
    offsets: new Map(shapes.map((shape) => [shape.id, { x: shape.position.x - middle.x, z: shape.position.z - middle.z }])),
    frames: new Map(),
    width: 2 * Math.max(middle.x - bounds.minX, bounds.maxX - middle.x),
    depth: 2 * Math.max(middle.z - bounds.minZ, bounds.maxZ - middle.z),
  }
}

function rectCentre(r: Rect2): Vec2 {
  return { x: (r.minX + r.maxX) / 2 + 0, z: (r.minZ + r.maxZ) / 2 + 0 }
}

/** Which unit of a list every shape belongs to, and where in it the shape sits. */
function memberships(units: readonly Unit[]): Map<ID, { index: number; offset: Vec2 }> {
  const out = new Map<ID, { index: number; offset: Vec2 }>()
  units.forEach((unit, index) => {
    for (const [id, offset] of unit.offsets) out.set(id, { index, offset })
    for (const [id, frame] of unit.frames) out.set(id, { index, offset: rectCentre(frame) })
  })
  return out
}

/** The connectors that join different units of a list, each pair of units once, in connector order. */
function linksAmong(units: readonly Unit[], edges: readonly EdgeItem[]): Array<[number, number]> {
  const unitOf = memberships(units)
  const links: Array<[number, number]> = []
  const seen = new Set<string>()
  for (const edge of edges) {
    const a = unitOf.get(edge.source.nodeId)?.index
    const b = unitOf.get(edge.target.nodeId)?.index
    if (a === undefined || b === undefined || a === b || seen.has(`${a}>${b}`)) continue
    seen.add(`${a}>${b}`)
    links.push([a, b])
  }
  return links
}

/** The connected parts of a ranked list: the items of each, in order. */
function partsOf(graph: Graph): number[][] {
  const part = new Array<number>(graph.rank.length).fill(-1)
  const groups: number[][] = []
  for (let start = 0; start < part.length; start++) {
    if (part[start] >= 0) continue
    const group = [start]
    part[start] = groups.length
    for (let k = 0; k < group.length; k++) {
      for (const next of [...graph.before[group[k]], ...graph.after[group[k]]]) {
        if (part[next] >= 0) continue
        part[next] = groups.length
        group.push(next)
      }
    }
    groups.push(group.sort((a, b) => a - b))
  }
  return groups
}

/**
 * The links of a layer without the ones that would hold a shape off its partner on another layer: in a part
 * with two or more units that have a partner (`tied`), each of those units loses its links, so it is a part of
 * its own and can stand level with its partner. A part with one such unit, or none, stays whole.
 */
function cutToPartners(links: ReadonlyArray<readonly [number, number]>, tied: readonly boolean[]): Array<readonly [number, number]> {
  const cut = new Set<number>()
  for (const members of partsOf(rankItems(tied.length, links))) {
    if (members.filter((i) => tied[i]).length > 1) for (const i of members) cut.add(i)
  }
  return links.filter(([a, b]) => !(cut.has(a) && (tied[a] || tied[b])))
}

/** True when a connector joins a shape of the unit to a shape of another layer. */
function joinedAcrossLayers(unit: Unit, s: Settings): boolean {
  return [...memberships([unit]).keys()].some((id) => s.acrossLayers.has(id))
}

/** The connected parts of a list of units, each laid out around its own origin. */
function blocksOf(units: readonly Unit[], links: ReadonlyArray<readonly [number, number]>, s: Settings, ax: Axes): Block[] {
  const extent = units.map((unit) => (s.right ? { along: unit.width, across: unit.depth } : { along: unit.depth, across: unit.width }))
  // Where the connectors leave the order open, shapes keep the order they are in.
  const hint = units.map((unit) => ax.crossOf(unit.node.position))
  const graph = rankItems(units.length, links)
  return partsOf(graph).map((members) => layoutBlock(members, graph, extent, hint, members.some((i) => joinedAcrossLayers(units[i], s)), (i) => units[i].node.id, s))
}

/**
 * Sets parts that nothing ties to a place next to each other: flows one after another across the flow, then the
 * unconnected shapes in rows. Parts that are `aside` (zones with nothing in them) go past the far end of all
 * of that, where no connector has a reason to run.
 */
function pack(blocks: readonly Block[], s: Settings, ax: Axes, aside: (block: Block) => boolean = () => false): void {
  const gap = ceilTo(s.nodeGap, s.grid)
  const length = (r: Rect2): number => ax.flowMax(r) - ax.flowMin(r)
  const put = (block: Block, alongAt: number, acrossAt: number): void => {
    ax.move(block, ceilTo(alongAt - ax.flowMin(block.rect), s.grid), ceilTo(acrossAt - ax.crossMin(block.rect), s.grid))
  }
  const apart = blocks.filter(aside)
  if (apart.length > 0 && apart.length < blocks.length) {
    const rest = blocks.filter((b) => !apart.includes(b))
    pack(rest, s, ax)
    const taken = union(rest.map((b) => b.rect))
    let across = ax.crossMin(taken)
    for (const block of apart) {
      put(block, ax.flowMax(taken) + 2 * gap, across)
      across = ax.crossMax(block.rect) + gap
    }
    return
  }
  const flows = blocks.filter((b) => b.members.length > 1)
  const singles = blocks.filter((b) => b.members.length === 1)
  let acrossAt = 0
  for (const block of flows) {
    put(block, 0, acrossAt)
    acrossAt = ax.crossMax(block.rect) + 2 * gap
  }
  const rowLength = Math.max(LOOSE_ROW, ...flows.map((b) => length(b.rect)))
  let alongAt = 0
  let rowEnd = acrossAt
  for (const block of singles) {
    if (alongAt > 0 && alongAt + length(block.rect) > rowLength) {
      acrossAt = rowEnd + gap
      alongAt = 0
    }
    put(block, alongAt, acrossAt)
    alongAt = ax.flowMax(block.rect) + gap
    rowEnd = Math.max(rowEnd, ax.crossMax(block.rect))
  }
}

/**
 * Sets parts out in equal cells, in their order: each cell as long as the longest part and as wide as the
 * widest, as near to a square of cells as the count allows, one row along the flow after another. Every part
 * stands in the middle of its cell, a zone with nothing in it too.
 */
function cells(blocks: readonly Block[], s: Settings, ax: Axes): void {
  const gap = ceilTo(s.nodeGap, s.grid)
  let longest = 0
  let widest = 0
  for (const { rect } of blocks) {
    longest = Math.max(longest, ax.flowMax(rect) - ax.flowMin(rect))
    widest = Math.max(widest, ax.crossMax(rect) - ax.crossMin(rect))
  }
  const inRow = Math.ceil(Math.sqrt(blocks.length))
  blocks.forEach((block, at) => {
    const middle = rectCentre(block.rect)
    const along = (at % inRow) * ceilTo(longest + gap, s.grid)
    const across = Math.floor(at / inRow) * ceilTo(widest + gap, s.grid)
    ax.move(block, roundTo(along - ax.flowOf(middle), s.grid), roundTo(across - ax.crossOf(middle), s.grid))
  })
}

/** What each strategy makes of the one arranger: whether connectors order the shapes, and who sets loose parts out. */
const PRESETS: Record<LayoutStrategy, { connectors: boolean; place: typeof pack }> = {
  flow: { connectors: true, place: pack },
  grid: { connectors: false, place: cells },
}

/** The connectors that an arrangement reads: none where its strategy goes by the order of the drawing alone. */
function connectorsRead(content: DiagramContent, s: Pick<Settings, 'strategy'>): EdgeItem[] {
  return PRESETS[s.strategy].connectors ? Object.values(content.edges) : []
}

/** A zone and what is inside it as one unit: the inside arranged, the zone fitted around it with room for its title. */
function group(zone: NodeItem, kids: readonly Unit[], edges: readonly EdgeItem[], s: Settings, ax: Axes): Unit {
  const blocks = blocksOf(kids, linksAmong(kids, edges), s, ax)
  PRESETS[s.strategy].place(blocks, s, ax)
  const inner = union(blocks.map((b) => b.rect))
  const rect = {
    minX: Math.floor((inner.minX - ZONE_PADDING) / s.grid) * s.grid,
    maxX: Math.ceil((inner.maxX + ZONE_PADDING) / s.grid) * s.grid,
    minZ: Math.floor((inner.minZ - ZONE_PADDING - ZONE_TITLE) / s.grid) * s.grid,
    maxZ: Math.ceil((inner.maxZ + ZONE_PADDING) / s.grid) * s.grid,
  }
  // An even number of grid cells each way, so the centre is on the grid and so is everything inside.
  if (((rect.maxX - rect.minX) / s.grid) % 2 !== 0) rect.maxX += s.grid
  if (((rect.maxZ - rect.minZ) / s.grid) % 2 !== 0) rect.maxZ += s.grid
  const centre = rectCentre(rect)
  const offsets = new Map<ID, Vec2>()
  const frames = new Map<ID, Rect2>()
  for (const block of blocks) {
    for (const [i, at] of block.at) {
      for (const [id, offset] of kids[i].offsets) offsets.set(id, { x: at.x + offset.x - centre.x, z: at.z + offset.z - centre.z })
      for (const [id, frame] of kids[i].frames) frames.set(id, shifted(frame, at.x - centre.x, at.z - centre.z))
    }
  }
  frames.set(zone.id, shifted(rect, -centre.x, -centre.z))
  return { node: zone, offsets, frames, width: rect.maxX - rect.minX, depth: rect.maxZ - rect.minZ }
}

/**
 * The units of a layer: every shape on its own, except that a zone with shapes inside it is one unit with
 * them, and so is a group of shapes that stand in one zone, or all in none. The smallest zone around a shape
 * holds it, unless the shape is a `stranger` there, and a zone can only sit inside a larger one. The zones are walked first, alone: zones deeper inside
 * one another than `ZONES_DEEP_AT_MOST` end it with `ZonesTooDeep` before a shape is held against a zone.
 */
function unitsOf(free: readonly NodeItem[], edges: readonly EdgeItem[], s: Settings, ax: Axes): Unit[] {
  const area = (node: NodeItem): number => node.size.width * node.size.depth
  const order = new Map(free.map((node, i) => [node.id, i]))
  const before = (a: NodeItem, b: NodeItem): number => area(a) - area(b) || (order.get(a.id) as number) - (order.get(b.id) as number)
  // Smallest first: the smallest zone around a shape is the first of this row that holds its middle, and a zone
  // looks among the zones after it alone.
  const zones = free.filter((node) => node.kind === 'zone').sort(before)
  const firstAround = (node: NodeItem, from: number): NodeItem | undefined => {
    for (let at = from; at < zones.length; at++) if (pointInFootprint(zones[at], node.position) && !s.stranger(node.id, zones[at].id)) return zones[at]
    return undefined
  }
  // The zones alone, the largest first, so that the zone around each has its count already.
  const holderOf = new Map<ID, NodeItem | undefined>()
  const zonesAround = new Map<ID, number>()
  for (let at = zones.length - 1; at >= 0; at--) {
    const holder = firstAround(zones[at], at + 1)
    const around = holder ? (zonesAround.get(holder.id) as number) + 1 : 0
    if (around >= ZONES_DEEP_AT_MOST) throw new ZonesTooDeep()
    holderOf.set(zones[at].id, holder)
    zonesAround.set(zones[at].id, around)
  }
  const kidsOf = new Map<ID, NodeItem[]>()
  const top: NodeItem[] = []
  for (const node of free) {
    const holder = node.kind === 'zone' ? holderOf.get(node.id) : firstAround(node, 0)
    holderOf.set(node.id, holder)
    if (holder) kidsOf.set(holder.id, [...(kidsOf.get(holder.id) ?? []), node])
    else top.push(node)
  }
  // The groups that one unit can carry, each read once: every shape of it is here, none is a zone, one zone holds them all or none does.
  const byId = new Map(free.map((node) => [node.id, node]))
  const whole = new Map<readonly ID[], NodeItem[] | null>()
  const groupOf = (node: NodeItem): NodeItem[] | null => {
    const ids = s.mates.get(node.id)
    if (!ids) return null
    if (!whole.has(ids)) {
      const shapes = ids.map((id) => byId.get(id))
      const fits = shapes.every((shape) => shape !== undefined && shape.kind !== 'zone' && holderOf.get(shape.id) === holderOf.get(node.id))
      whole.set(ids, fits ? (shapes as NodeItem[]) : null)
    }
    return whole.get(ids) as NodeItem[] | null
  }
  const build = (node: NodeItem): Unit => {
    const kids = kidsOf.get(node.id)
    return kids ? group(node, among(kids), edges, s, ax) : single(node, s)
  }
  // A group stands where its first shape stands in the order of the drawing.
  const among = (siblings: readonly NodeItem[]): Unit[] => {
    const units: Unit[] = []
    const done = new Set<readonly NodeItem[]>()
    for (const node of siblings) {
      const shapes = groupOf(node)
      if (!shapes) units.push(build(node))
      else if (!done.has(shapes)) units.push(carried(shapes, s))
      if (shapes) done.add(shapes)
    }
    return units
  }
  return among(top)
}

/**
 * One layer, arranged. Along the flow its parts are where they will be (lined up with their partners); across
 * the flow they sit around the layer's own origin until the layers are given their bands.
 */
interface Plan {
  units: Unit[]
  blocks: Block[]
  locked: ID[]
  /** Bounds of the shapes before they move; null when there is nothing to arrange. */
  before: Rect2 | null
  /** Parts were lined up with shapes on a layer that is not being arranged, so they must stay where that put them. */
  pinned: boolean
  /** Connectors of the layer were left out of its flow, so that shapes could go each to their own partner. */
  cut: boolean
}

/** A part that has partners on other layers, and how far it has to move to stand level with them: along the flow, and across it. */
interface Held {
  block: Block
  shift: number
  aside: number
}

/** A place on the page as a layout counts it: along the flow, and across it. */
interface Place {
  along: number
  across: number
}

const meanPlace = (places: readonly Place[]): Place => ({ along: mean(places.map((one) => one.along)), across: mean(places.map((one) => one.across)) })

/** Where a shape on another layer is (or will be), or null when that layer has not been arranged yet. */
type Partner = (other: NodeItem) => { at: Vec2; fixed: boolean } | null

/**
 * Arranges one layer around its own origin.
 * @param edge where, along the flow, parts with no partners elsewhere start (the edge of the layers done so far)
 * @param toPartners each shape of the layer goes to its own partner, whatever joins it to the others
 */
function planLayer(content: DiagramContent, layerId: ID, partner: Partner, edge: number | null, toPartners: boolean, s: Settings): Plan {
  const ax = axesFor(s.right)
  const onLayer = Object.values(content.nodes).filter((n) => n.layerId === layerId)
  const locked = onLayer.filter((n) => n.locked).map((n) => n.id)
  const free = onLayer.filter((n) => !n.locked && !s.stay.has(n.id))
  if (free.length === 0) return { units: [], blocks: [], locked, before: null, pinned: false, cut: false }

  const freeIds = new Set(free.map((n) => n.id))
  const edges = connectorsRead(content, s)
  // Connectors inside the layer shape the flow; connectors to other layers say where along it a shape belongs.
  const within = edges.filter((e) => freeIds.has(e.source.nodeId) && freeIds.has(e.target.nodeId))
  const units = unitsOf(free, within, s, ax)

  const unitOf = memberships(units)
  const partners: Array<Array<Place & { away: number }>> = units.map(() => [])
  const heightOf = new Map(content.layers.map((layer, at) => [layer.id, at]))
  const own = heightOf.get(layerId) as number
  let pinned = false
  for (const edgeItem of edges) {
    const a = unitOf.get(edgeItem.source.nodeId)
    const b = unitOf.get(edgeItem.target.nodeId)
    const here = a ?? b
    if (here === undefined || (a !== undefined && b !== undefined)) continue
    const other = content.nodes[a === undefined ? edgeItem.source.nodeId : edgeItem.target.nodeId]
    const found = other && other.layerId !== layerId ? partner(other) : null
    if (!found) continue
    // Where the unit's centre has to be for this member to sit level with its partner.
    const up = (heightOf.get(other.layerId) as number) - own
    partners[here.index].push({
      along: ax.flowOf(found.at) - ax.flowOf(here.offset),
      across: ax.crossOf(found.at) - ax.crossOf(here.offset),
      // The nearest layer first, and of two as near the one below.
      away: up < 0 ? -2 * up : 2 * up + 1,
    })
    if (found.fixed) pinned = true
  }
  // In a stack a shape stands over its partners on one layer; in bands it lines up with those on every layer.
  const wanted = partners.map((list): Place | null => {
    if (list.length === 0) return null
    const nearest = leastAndMost(list.map((one) => one.away)).least
    return meanPlace(s.stacked ? list.filter((one) => one.away === nearest) : list)
  })
  const links = linksAmong(units, within)
  const kept = toPartners ? cutToPartners(links, wanted.map((place) => place !== null)) : links
  const blocks = blocksOf(units, kept, s, ax)

  const gap = ceilTo(s.nodeGap, s.grid)
  const length = (r: Rect2): number => ax.flowMax(r) - ax.flowMin(r)
  const held: Held[] = []
  const loose: Block[] = []
  for (const block of blocks) {
    const tied = block.members.filter((i) => wanted[i] !== null)
    if (tied.length === 0) loose.push(block)
    else {
      const { along, across } = meanPlace(
        tied.map((i) => {
          const [want, at] = [wanted[i] as Place, block.at.get(i) as Vec2]
          return { along: want.along - ax.flowOf(at), across: want.across - ax.crossOf(at) }
        }),
      )
      held.push({ block, shift: along, aside: across })
    }
  }

  // Parts with partners on other layers line up with them along the flow, on the layer's centre line. Parts
  // that want the same place stand side by side around it, in the order they want (document order between
  // equals): stacked across the band instead, each one's connector would run through the others. They move
  // aside together for a neighbour that has a place to itself.
  const middle = (h: { block: Block; shift: number }): number => h.shift + (ax.flowMin(h.block.rect) + ax.flowMax(h.block.rect)) / 2
  held.sort((a, b) => middle(a) - middle(b) || a.block.members[0] - b.block.members[0])
  // A part is named by its first shape, and an ordering "as they stand" reads where that shape stands.
  const firstOf = (block: Block): NodeItem => units[block.members[0]].node
  const stood = (block: Block): Vec2 => firstOf(block).position
  if (s.ordering.asTheyStand) {
    held.sort((a, b) => ax.flowOf(stood(a.block)) - ax.flowOf(stood(b.block)))
    loose.sort((a, b) => ax.crossOf(stood(a)) - ax.crossOf(stood(b)) || ax.flowOf(stood(a)) - ax.flowOf(stood(b)))
  }
  swapped(loose, (block) => firstOf(block).id, s.ordering.swaps)
  s.ordered([loose.map((block) => firstOf(block).id)])
  // A part is moved by whole cells, and its start may stand off the grid (a picture 96 wide starts 48 from its
  // centre). So the starts are settled as if each part began on the grid line before its own start, and get what
  // they were off by back afterwards: a part whose partner is a whole number of cells away lands exactly level
  // with it, where settling the start itself would round it a cell to the side.
  const setInRow = (parts: readonly Held[]) => {
    const base = parts.map((h) => ax.flowMin(h.block.rect))
    const off = base.map((b) => b - Math.floor(b / s.grid + 1e-9) * s.grid)
    const wants = parts.map((h, k) => h.shift + base[k] - off[k])
    // One grid cell to spare: two neighbours may be off the grid by different amounts.
    const separation = parts.map((_, k) => (k === 0 ? 0 : ceilTo(length(parts[k - 1].block.rect) + gap, s.grid) + s.grid))
    const settled = settleLeastMoved(wants, separation, s.grid)
    return {
      parts,
      starts: settled.map((start, k) => start + off[k]),
      aside: settled.reduce((sum, start, k) => sum + Math.abs(start - wants[k]), 0),
      // Where a part and the one before it want places too near each other.
      crowded: wants.map((want, k) => k > 0 && want - wants[k - 1] < separation[k]),
    }
  }
  const rowOf = (parts: readonly Held[]) => {
    const asWanted = setInRow(parts)
    const changed = [...parts]
    swapped(changed, (h) => firstOf(h.block).id, s.ordering.swaps)
    const other = setInRow(changed)
    // Another order of the row is taken only where its parts move aside by one place more at the most, all told: a
    // place of the shortest part that changed about, so that no single shape goes to the other end of a long flow.
    const place = ceilTo(leastAndMost(changed.filter((h, k) => h !== parts[k]).map((h) => length(h.block.rect))).least + gap, s.grid) + s.grid
    const row = other.aside <= asWanted.aside + place ? other : asWanted
    // Only parts that want places too near each other change about: one with a place to itself keeps it.
    const crowds: ID[][] = []
    row.parts.forEach((h, k) => {
      if (!row.crowded[k]) crowds.push([])
      crowds[crowds.length - 1].push(firstOf(h.block).id)
    })
    return { crowds, along: new Map(row.parts.map((h, k) => [h, roundTo(row.starts[k] - ax.flowMin(h.block.rect), s.grid)])) }
  }
  const rows = s.stacked ? crowdsOf(held, (crowd) => rowOf(crowd).along, gap, s, ax) : [held]
  for (const parts of rows) {
    const row = rowOf(parts)
    for (const crowd of row.crowds) s.ordered([crowd])
    for (const [h, along] of row.along) ax.move(h.block, along, roundTo(s.stacked ? h.aside : -(ax.crossMin(h.block.rect) + ax.crossMax(h.block.rect)) / 2, s.grid))
  }

  // The rest goes after them as a group, starting level with them.
  if (loose.length > 0) {
    // A zone with nothing in it is no part of any flow: it goes past the end of everything else.
    const emptyZone = (block: Block): boolean => block.members.length === 1 && units[block.members[0]].node.kind === 'zone' && units[block.members[0]].frames.size === 0
    PRESETS[s.strategy].place(loose, s, ax, emptyZone)
    const all = union(loose.map((b) => b.rect))
    const taken = held.length > 0 ? union(held.map((h) => h.block.rect)) : null
    const along = ceilTo((taken ? ax.flowMin(taken) : (edge ?? 0)) - ax.flowMin(all), s.grid)
    const across = taken ? ceilTo(ax.crossMax(taken) + 2 * gap - ax.crossMin(all), s.grid) : 0
    for (const block of loose) ax.move(block, along, across)
  }

  // Measured as the units are: else each layout of the same drawing would move the whole of it a little.
  const alone = units.filter((unit) => unit.offsets.size === 1 && unit.frames.size === 0)
  return { units, blocks, locked, before: union([...free.map(footprintBounds), ...alone.map(({ node }) => roomOf(node, s))]), pinned, cut: kept.length < links.length }
}

/** How often the crowds of one layer are looked through before all its parts are settled as one. */
const CROWD_ROUNDS = 12

/**
 * The parts of a stacked layer that are settled together, each crowd in the order of `held`: at first every part
 * alone over its partner, then those that would stand too near each other side by side along the flow, until no
 * two crowds touch. A part never leaves its place across the flow, so one that stands clear keeps its partner.
 */
function crowdsOf(held: readonly Held[], alongOf: (crowd: readonly Held[]) => ReadonlyMap<Held, number>, gap: number, s: Settings, ax: Axes): Held[][] {
  let crowds = held.map((h) => [h])
  for (let round = 0; crowds.length > 1; round++) {
    if (round === CROWD_ROUNDS) return [[...held]]
    const placed = crowds.flatMap((crowd, at) =>
      [...alongOf(crowd)].map(([{ block: { rect }, aside }, along]) => {
        const across = roundTo(aside, s.grid)
        return { at, rect: s.right ? shifted(rect, along, across) : shifted(rect, across, along) }
      }),
    )
    placed.sort((a, b) => ax.flowMin(a.rect) - ax.flowMin(b.rect))
    // The crowd that each crowd goes to, by its place in the list; a crowd is its own until it touches another.
    const goes = crowds.map((_, at) => at)
    const rootOf = (at: number): number => {
      while (goes[at] !== at) at = goes[at]
      return at
    }
    placed.forEach((one, nth) => {
      for (let k = nth + 1; k < placed.length && ax.flowMin(placed[k].rect) < ax.flowMax(one.rect) + gap; k++) {
        const [a, b] = [rootOf(one.at), rootOf(placed[k].at)]
        if (a !== b && tooClose(one.rect, placed[k].rect, gap)) goes[Math.max(a, b)] = Math.min(a, b)
      }
    })
    const crowdOf = new Map(crowds.flatMap((crowd, at) => crowd.map((h) => [h, rootOf(at)] as const)))
    const joined = new Map<number, Held[]>()
    for (const h of held) {
      const root = crowdOf.get(h) as number
      const crowd = joined.get(root)
      if (crowd) crowd.push(h)
      else joined.set(root, [h])
    }
    if (joined.size === crowds.length) return crowds
    crowds = [...joined.values()]
  }
  return crowds
}

/** The rectangle of every unit of a plan, where the plan has put it. */
function placedRects(plan: Plan): Rect2[] {
  const out: Rect2[] = []
  for (const block of plan.blocks) {
    for (const [i, at] of block.at) {
      const { width, depth } = plan.units[i]
      out.push({ minX: at.x - width / 2, maxX: at.x + width / 2, minZ: at.z - depth / 2, maxZ: at.z + depth / 2 })
    }
  }
  return out
}

/** Moves the parts of a stacked layer across the flow, past what the other layers of its floor hold, where it would stand too near to that. */
function keepOffItsFloor(plan: Plan, others: readonly Rect2[], between: number, s: Settings, ax: Axes): void {
  const own = placedRects(plan)
  if (!own.some((rect) => others.some((other) => tooClose(rect, other, s.nodeGap)))) return
  const past = ceilTo(ax.crossMax(union(others)) + between - ax.crossMin(union(own)), s.grid)
  for (const block of plan.blocks) ax.move(block, 0, past)
}

/**
 * The group of each shape that is in one, and the rows of a legend as one group: its words stay beside their samples. The bars of Sankeys and the shapes of a group with a locked shape or a bar are `stay` instead.
 */
function groupsByShape(content: DiagramContent, sankeys: SankeysStanding): Pick<Settings, 'mates' | 'stay'> {
  const mates = new Map<ID, readonly ID[]>()
  const stay = new Set<ID>(Object.keys(content.nodes).filter(sankeys.isBar))
  const groups = groupsOf(content)
  const grouped = new Set(groups.flat())
  // Rows that a person grouped with other shapes go with that group.
  const legends = legendsStanding(content).rows.filter((rows) => !rows.some((id) => grouped.has(id)))
  for (const ids of [...groups, ...legends]) {
    const held = ids.some((id) => content.nodes[id].locked || sankeys.isBar(id))
    for (const id of ids) {
      if (held) stay.add(id)
      else mates.set(id, ids)
    }
  }
  return { mates, stay }
}

/** The shapes that a connector joins to a shape of another layer, whichever way the connector points. */
function shapesJoinedAcrossLayers(content: DiagramContent, edges: readonly EdgeItem[]): Set<ID> {
  const out = new Set<ID>()
  for (const edge of edges) {
    const a = content.nodes[edge.source.nodeId]
    const b = content.nodes[edge.target.nodeId]
    if (a && b && a.layerId !== b.layerId) out.add(a.id).add(b.id)
  }
  return out
}

/**
 * Arranges the given layers of a diagram, in place.
 *
 * With several layers, the one with the most connectors of its own is arranged first; then, one at a time, the
 * layer with the most connectors to the layers already done, lining its shapes up (along the flow) with their
 * partners there. The layers then take their bands across the flow, the top layer first, and the whole
 * arrangement is centred where the shapes were. Layers that are not being arranged stay as they are: the
 * arranged ones line up with their partners there along the flow, and move across it until they are clear of
 * every shape that stays, so nothing lands on top of anything in the 2D view.
 *
 * Hand-placed bend points on connectors of moved shapes are dropped: they describe the old arrangement.
 *
 * @param toPartners on every layer but the first, shapes go each to their own partner (`cut` says whether
 *   that left any connector out of a layer's flow)
 * @param ordering how the shapes of every line come into their order (`lines` says the lines, as ordered)
 */
function arrange(content: DiagramContent, options: LayoutOptions, toPartners: boolean, sankeys: SankeysStanding, ordering: Ordering = FOUND_ORDER): { outcome: LayoutOutcome; cut: boolean; lines: Lines } {
  const lines: Lines = []
  const grid = Math.max(1, options.grid)
  const strategy = options.strategy ?? DEFAULT_LAYOUT_STRATEGY
  const read = connectorsRead(content, { strategy })
  const settings: Settings = {
    grid,
    stacked: options.stacked === true,
    right: options.direction !== 'down',
    strategy,
    rankGap: Math.max(0, options.rankGap ?? USUAL_GAPS.rank),
    nodeGap: Math.max(grid, options.nodeGap ?? USUAL_GAPS.node),
    nameReach: options.nameReach ?? (() => 0),
    stranger: options.stranger ?? (() => false),
    ordering,
    ordered: (ranks) => void lines.push(ranks),
    acrossLayers: shapesJoinedAcrossLayers(content, read),
    ...groupsByShape(content, sankeys),
  }
  const ax = axesFor(settings.right)
  const stack = content.layers.map((l) => l.id)
  const targets = stack.filter((id) => options.layerIds.includes(id))
  if (targets.length === 0) return { outcome: { moved: [], locked: [] }, cut: false, lines }
  const isTarget = new Set(targets)
  const bars = sankeys.barsAmong(Object.values(content.nodes).flatMap((n) => (isTarget.has(n.layerId) ? [n.id] : [])))

  // How many connectors each layer has of its own, and how many join each pair of layers.
  const own = new Map<ID, number>(targets.map((id) => [id, 0]))
  const joins = new Map<string, number>()
  for (const edge of read) {
    const a = content.nodes[edge.source.nodeId]
    const b = content.nodes[edge.target.nodeId]
    if (!a || !b || !own.has(a.layerId) || !own.has(b.layerId)) continue
    if (a.layerId === b.layerId) own.set(a.layerId, (own.get(a.layerId) as number) + 1)
    else for (const key of [`${a.layerId}|${b.layerId}`, `${b.layerId}|${a.layerId}`]) joins.set(key, (joins.get(key) ?? 0) + 1)
  }
  const position = (id: ID): number => stack.indexOf(id)
  const lead = [...targets].sort((a, b) => (own.get(b) as number) - (own.get(a) as number) || position(b) - position(a))[0]
  const order = [lead]
  const waiting = new Set(targets.filter((id) => id !== lead))
  while (waiting.size > 0) {
    const tied = (id: ID): number => order.reduce((sum, done) => sum + (joins.get(`${id}|${done}`) ?? 0), 0)
    const next = [...waiting].sort(
      (a, b) => tied(b) - tied(a) || Math.abs(position(a) - position(lead)) - Math.abs(position(b) - position(lead)) || position(b) - position(a),
    )[0]
    order.push(next)
    waiting.delete(next)
  }

  // Which layers lie in one picture in the flat view: of a stack those of one floor, else all of them.
  const floors = settings.stacked ? floorsOf(content) : [stack]
  const floorOf = (layerId: ID | null): ID[] | undefined => floors.find((floor) => layerId !== null && floor.includes(layerId))
  const between = ceilTo(Math.max(settings.rankGap, 2 * settings.nodeGap), grid)

  // Where the shapes of the layers done so far will be, for the layers that follow.
  const planned = new Map<ID, Vec2>()
  const plans = new Map<ID, Plan>()
  for (const layerId of order) {
    const done = [...plans.values()].flatMap((p) => p.blocks.map((b) => b.rect))
    const plan = planLayer(
      content,
      layerId,
      (other) => {
        if (!isTarget.has(other.layerId)) return { at: other.position, fixed: true }
        const at = planned.get(other.id)
        return at ? { at, fixed: false } : null
      },
      done.length > 0 ? Math.min(...done.map(ax.flowMin)) : null,
      toPartners && layerId !== lead,
      settings,
    )
    if (settings.stacked) keepOffItsFloor(plan, [...plans].flatMap(([id, other]) => (floorOf(id) === floorOf(layerId) ? placedRects(other) : [])), between, settings, ax)
    for (const block of plan.blocks) {
      for (const [i, at] of block.at) {
        for (const [id, where] of memberships([plan.units[i]])) planned.set(id, { x: at.x + where.offset.x, z: at.z + where.offset.z })
      }
    }
    plans.set(layerId, plan)
  }

  const active = [...plans.entries()].filter(([, plan]) => plan.blocks.length > 0)
  const boundsOf = (plan: Plan): Rect2 => union(plan.blocks.map((b) => b.rect))
  const shift = (plan: Plan, along: number, across: number): void => {
    for (const block of plan.blocks) ax.move(block, along, across)
  }
  if (active.length > 1 && !settings.stacked) {
    // Bands: the top layer first, every layer below it further across the flow.
    let cursor = 0
    for (const [, plan] of [...active].sort(([a], [b]) => position(b) - position(a))) {
      const across = ceilTo(cursor - ax.crossMin(boundsOf(plan)), grid)
      shift(plan, 0, across)
      cursor = ax.crossMax(boundsOf(plan)) + between
    }
  }
  if (active.length > 0) {
    // The arrangement stays centred where the shapes were, except along the flow (and in a stack across it too)
    // when it is lined up with shapes that are not moving.
    const before = union(active.map(([, plan]) => plan.before as Rect2))
    const after = union(active.map(([, plan]) => boundsOf(plan)))
    const pinned = active.some(([, plan]) => plan.pinned)
    const along = pinned ? 0 : roundTo((ax.flowMin(before) + ax.flowMax(before)) / 2 - (ax.flowMin(after) + ax.flowMax(after)) / 2, grid)
    const across = pinned && settings.stacked ? 0 : roundTo((ax.crossMin(before) + ax.crossMax(before)) / 2 - (ax.crossMin(after) + ax.crossMax(after)) / 2, grid)
    for (const [, plan] of active) shift(plan, along, across)

    // Shapes on the layers that stay put are in the picture too: move clear of them, across the flow, on the
    // side the stack says (a layer above the ones in the way goes before them, one below goes after). So is each
    // Sankey of the layers arranged, as one block: it is of those layers, so the stack says no side for it.
    // In a stack only what stands on a floor with an arranged layer is in the picture of that layer.
    const placed = active.flatMap(([, plan]) => placedRects(plan))
    const staying = [...new Set(active.map(([id]) => floorOf(id)))].flatMap((floor = []) => {
      const there = Object.values(content.nodes).filter((n) => floor.includes(n.layerId))
      const onFloor = active.flatMap(([id, plan]) => (floor.includes(id) ? placedRects(plan) : []))
      const bars = sankeys.blocksOf(there.filter((n) => isTarget.has(n.layerId)))
      return [
        ...there.filter((n) => !isTarget.has(n.layerId)).map((n) => ({ rect: footprintBounds(n), layer: n.layerId as ID | null, onFloor })),
        ...bars.map((rect) => ({ rect, layer: null, onFloor })),
      ]
    })
    const inTheWay = staying.filter((one) => one.onFloor.some((r) => tooClose(r, one.rect, settings.nodeGap)))
    if (inTheWay.length > 0) {
      const all = union(placed)
      // Everything level with the arrangement along the flow has to be cleared, not only what it touches now.
      const level = staying.filter(({ rect: r }) => ax.flowMin(r) < ax.flowMax(all) + settings.nodeGap && ax.flowMax(r) + settings.nodeGap > ax.flowMin(all))
      const rects = level.map((one) => one.rect)
      const up = Math.floor((Math.min(...rects.map(ax.crossMin)) - between - ax.crossMax(all)) / grid) * grid
      const down = ceilTo(Math.max(...rects.map(ax.crossMax)) + between - ax.crossMin(all), grid)
      const above = active.every(([id]) => level.every((one) => one.layer !== null && position(id) > position(one.layer)))
      const below = active.every(([id]) => level.every((one) => one.layer !== null && position(id) < position(one.layer)))
      const move = above ? up : below ? down : -up <= down ? up : down
      for (const [, plan] of active) shift(plan, 0, move)
    }
  }

  const moved = new Set<ID>()
  const locked: ID[] = []
  for (const plan of plans.values()) {
    locked.push(...plan.locked)
    for (const block of plan.blocks) {
      for (const [i, at] of block.at) {
        const unit = plan.units[i]
        for (const [id, offset] of unit.offsets) {
          const node = content.nodes[id]
          const next = { x: at.x + offset.x + 0, z: at.z + offset.z + 0 }
          if (node.position.x === next.x && node.position.z === next.z) continue
          node.position = next
          moved.add(id)
        }
        // A zone is fitted around what was inside it.
        for (const [id, frame] of unit.frames) {
          const zone = content.nodes[id]
          const centre = rectCentre(shifted(frame, at.x, at.z))
          const width = frame.maxX - frame.minX
          const depth = frame.maxZ - frame.minZ
          if (zone.position.x === centre.x && zone.position.z === centre.z && zone.size.width === width && zone.size.depth === depth && zone.rotation === 0) continue
          zone.position = centre
          zone.size = { ...zone.size, width, depth }
          zone.rotation = 0
          moved.add(id)
        }
      }
    }
  }
  dropBends(content, moved)
  // In document order, whatever order the layers were arranged in.
  return { outcome: { moved: Object.keys(content.nodes).filter((id) => moved.has(id)), locked, ...(bars && { bars }) }, cut: [...plans.values()].some((plan) => plan.cut), lines }
}

/** What an arrangement leaves to fix by hand, counted by whoever calls the layout: the count needs the document. */
export type LeftToFix = (arranged: DiagramContent, moved: readonly ID[]) => number

/**
 * Arranges the given layers of a diagram, in place.
 *
 * Shapes of a following layer that are also connected to each other go each to their own partner only where
 * that leaves no more to fix by hand than keeping their flow does: in one row over their partners, a connector
 * between two of them may run through the ones between, which a person sees at once. Both arrangements are
 * tried on copies and counted by `leftToFix`; without a count the flow is kept. Where connectors of the one
 * taken cross, other orders of it are tried as `orders` of the options asks (./layoutOrders.ts). A strategy that
 * reads no connector has one arrangement: nothing is counted.
 *
 * Where `crowded` of the options is given and several layers are arranged, the gaps are the closest ones with which
 * the 3D view is not crowded, and the usual ones wherever those do. Where none clears it, the closest of those that
 * leave it least crowded are taken, if that is half of what the usual ones leave.
 *
 * Where the tries took another order than the arranger's own, both are held beside each other at the end, as they
 * are once whoever asked has finished them (`finished` of `orders`): the arranger's own is taken where it has fewer
 * crossings then. A drawing in which the tries move nothing stays as it is.
 */
export function layoutDiagram(content: DiagramContent, options: LayoutOptions, leftToFix?: LeftToFix): LayoutOutcome {
  // The Sankeys are read once: a copy on which an arrangement is tried holds the same bars under the same ids.
  const sankeys = sankeysStanding(content)
  const { orders, layerIds } = options
  const held = new Set(Object.values(content.nodes).map((node) => node.layerId))
  const crowded = layerIds.filter((id) => held.has(id)).length < 2 ? undefined : options.crowded
  if (!crowded && !orders?.finished) return arrangedBest(content, options, sankeys, leftToFix).outcome
  const with3d = (asked: LayoutOptions): RoomTried => {
    const copy = ownCopy(content)
    const arranged = arrangedBest(copy, asked, sankeys, leftToFix)
    return { content: copy, ...arranged, crowded: crowded?.(copy) ?? 0 }
  }
  let best = with3d(options)
  // Wider gaps make every shape smaller in the picture: they are for a view that is then clear, or half as crowded.
  const usual = best.crowded
  // What one arrangement may spend on other orders is spent once more at the most, over all the wider gaps.
  const fewer = orders && { ...orders, workAtMost: orders.workAtMost / WIDER_GAPS.length }
  for (const gaps of WIDER_GAPS) {
    if (best.crowded === 0) break
    const wider = with3d({ ...options, rankGap: gaps.rank, nodeGap: gaps.node, orders: fewer })
    if (wider.crowded <= usual / 2 && wider.crowded < best.crowded) best = { ...wider, outcome: { ...wider.outcome, gaps } }
  }
  const { own, outcome } = best
  // A drawing that stands as an earlier layout left it stays so. Wider gaps were taken for the 3D view: an order that is more crowded there has no use of them.
  if (own && outcome.moved.length > 0 && (!outcome.gaps || (crowded?.(own.content) ?? 0) <= best.crowded) && endsBetter(content, own, { content: best.content, moved: outcome.moved }, options)) {
    best = { ...best, content: own.content, outcome: { ...outcome, moved: [...own.moved] } }
  }
  takePlaces(content, best.content, best.outcome.moved)
  return best.outcome
}

/** Whether `one` has fewer crossings than `than`, the one that is taken otherwise, and no more to fix, once both are finished. */
function endsBetter(content: DiagramContent, one: Places, than: Places, { orders, layerIds }: LayoutOptions): boolean {
  const layers = new Set(layerIds)
  const arranged = new Set(Object.keys(content.nodes).filter((id) => layers.has(content.nodes[id].layerId)))
  const laid = ({ content: places, moved }: Places): DiagramContent => {
    const copy = ownCopy(content)
    takePlaces(copy, places, moved)
    return copy
  }
  const finished = ({ moved }: Places, drawing: DiagramContent, taken = false): Finished | null => orders?.finished?.(drawing, moved, arranged, taken) ?? null
  const taken = laid(than)
  const first = orders?.finishesTaken?.(taken, than.moved) ? finished(than, taken, true) : undefined
  if (first === null) return false
  const is = finished(one, laid(one))
  const other = first ?? (is && finished(than, taken))
  return !!is && !!other && is.crossings < other.crossings && is.toFix <= other.toFix
}

/** Where the shapes stand in an arrangement, and which of them moved for it. */
type Places = Pick<Tried, 'content' | 'moved'>

/** An arrangement as it was tried on a copy, and how crowded that is in 3D. */
interface RoomTried extends Arranged {
  content: DiagramContent
  crowded: number
}

/** Lays the places of the shapes that moved in a copy in the drawing itself. */
function takePlaces(content: DiagramContent, from: DiagramContent, ids: readonly ID[]): void {
  for (const id of ids) {
    const { position, size, rotation } = from.nodes[id]
    Object.assign(content.nodes[id], { position, size, rotation })
  }
  dropBends(content, new Set(ids))
}

interface Arranged {
  outcome: LayoutOutcome
  /** The arrangement in the arranger's own order, where the tries took another. */
  own?: Places
}

/** Lays the best arrangement with the gaps of the options in the drawing. */
function arrangedBest(content: DiagramContent, options: LayoutOptions, sankeys: SankeysStanding, leftToFix?: LeftToFix): Arranged {
  if (!PRESETS[options.strategy ?? DEFAULT_LAYOUT_STRATEGY].connectors) return { outcome: arrange(content, options, false, sankeys).outcome }
  const movedIn = (arranged: DiagramContent): ID[] => Object.keys(content.nodes).filter((id) => !standsAsItStood(content.nodes[id], arranged.nodes[id]))
  const tried = (drawing: DiagramContent, toPartners: boolean, ordering?: Ordering) => {
    const copy = ownCopy(drawing)
    const { outcome, cut, lines } = arrange(copy, options, toPartners, sankeys, ordering)
    return { content: copy, moved: movedIn(copy), movedHere: outcome.moved, cut, lines, outcome }
  }
  // In a stack every shape goes to its partner, whatever joins it to the others of its layer.
  let toPartners = options.stacked === true
  if (leftToFix && !toPartners) {
    const apart = tried(content, true)
    if (apart.cut) {
      const whole = tried(content, false)
      toPartners = leftToFix(apart.content, apart.moved) <= leftToFix(whole.content, whole.moved)
    }
  }
  if (!options.orders) return { outcome: arrange(content, options, toPartners, sankeys).outcome }
  // What stays, and why, is the same in every order: one answer says it for all of them.
  let outcome: LayoutOutcome = { moved: [], locked: [] }
  // The first one laid is in the arranger's own order: what a layout without the tries would take.
  let own: Places | undefined
  const lay = (drawing: DiagramContent, ordering: Ordering) => {
    const made = tried(drawing, toPartners, ordering)
    outcome = made.outcome
    own ??= made
    return made
  }
  const best = fewestCrossings(content, lay, options.orders)
  takePlaces(content, best.content, best.moved)
  return { outcome: { ...outcome, moved: [...best.moved] }, ...(own?.content !== best.content && { own }) }
}

/** Bend points placed by hand describe the arrangement before: connectors of shapes that moved lose them, and the place of their words, which was chosen for that line. */
function dropBends(content: DiagramContent, moved: ReadonlySet<ID>): void {
  for (const edge of Object.values(content.edges)) {
    if (!edge.waypoints || (!moved.has(edge.source.nodeId) && !moved.has(edge.target.nodeId))) continue
    if (edge.waypoints.length > 0) delete edge.labelAlong
    delete edge.waypoints
  }
}

/** Whether a shape stands where it stood, in the size it had. */
function standsAsItStood(was: NodeItem, is: NodeItem): boolean {
  return was.position.x === is.position.x && was.position.z === is.position.z && was.size.width === is.size.width && was.size.depth === is.size.depth && was.rotation === is.rotation
}
