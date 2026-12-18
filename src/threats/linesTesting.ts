import { createEdge, createNode } from '../model/defaults'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { BOUNDARY_LINE } from './lines'
import type { BoundaryLines, LineCrossing } from './lines'
import { chanceFrom } from './largeDrawings'
import { made } from './testing'
import type { Made } from './testing'

/** How a boundary line of a row lies: the pack's own size (40 wide, 260 long down the plan) and no turn where nothing is said. */
interface Lying {
  width?: number
  depth?: number
  rotation?: number
}

/** Lays a trust boundary drawn as a line into a drawing of a row, its middle at a place of the plan, and answers its id. */
export function lineIn(d: Made, id: ID, layer: ID, x: number, z: number, { width = 40, depth = 260, rotation = 0 }: Lying = {}): ID {
  const line = createNode({ id, kind: 'box', layerId: layer, x, z, size: { width, depth }, label: id })
  // Said after the making, as the zones of a row are: a row may come before its pack.
  line.concept = BOUNDARY_LINE
  line.rotation = rotation
  d.doc.nodes[id] = line
  return id
}

/**
 * So many shapes in one row, a hundred apart, with a flow from each to the next, and so many boundary lines,
 * each between two neighbours: `l0` between `s0` and `s1`, and so on, or with `every` so many shapes from one
 * line to the next. Each line is crossed by one flow.
 */
export function rowWithLines(shapes: number, lines: number, every = 1): ArchDocument {
  const d = made()
  for (let at = 0; at < shapes; at++) d.shape(`s${at}`, 'ground', at * 100, 0)
  for (let at = 1; at < shapes; at++) d.flow(`s${at - 1}`, `s${at}`)
  for (let at = 0; at < lines; at++) lineIn(d, `l${at}`, 'ground', at * every * 100 + 50, 0)
  return d.doc
}

/**
 * The flows that cross one line, asked of that line alone, connector by connector, by sums of its own: what
 * the gathered lines must answer. Written apart from them on purpose.
 */
export function overLineAskedAlone({ nodes, edges }: Pick<ArchDocument, 'nodes' | 'edges'>, line: ID): LineCrossing[] {
  const { position, size, rotation, layerId } = nodes[line]
  const turn = (rotation * Math.PI) / 180
  const [runsX, runsZ] = size.depth >= size.width ? [-Math.sin(turn), Math.cos(turn)] : [Math.cos(turn), Math.sin(turn)]
  const sideOf = (shape: NodeItem): number => {
    const [dx, dz] = [shape.position.x - position.x, shape.position.z - position.z]
    if (shape.layerId !== layerId || !(Math.abs(dx * runsX + dz * runsZ) <= Math.max(size.width, size.depth) / 2)) return 0
    const off = dx * runsZ - dz * runsX
    return Math.abs(off) > 1e-6 ? Math.sign(off) : 0
  }
  return Object.values(edges).flatMap(({ id, source, target }): LineCrossing[] => {
    const from = sideOf(nodes[source.nodeId])
    return from !== 0 && sideOf(nodes[target.nodeId]) === -from ? [{ connector: id, from: from > 0 ? 1 : -1 }] : []
  })
}

/** The flows that the lines of a drawing, gathered once, say cross one line, in the order of the file: every end is there, and none is of an attack tree. */
export function overLineGathered({ nodes, edges }: Pick<ArchDocument, 'nodes' | 'edges'>, lines: BoundaryLines, line: ID): LineCrossing[] {
  return Object.values(edges).flatMap(({ id, source, target }): LineCrossing[] => {
    const over = lines.between(nodes[source.nodeId], nodes[target.nodeId]).find((one) => one.line === line)
    return over ? [{ connector: id, from: over.from }] : []
  })
}

/** A small drawing made from a number: lines of many lengths and turns on two layers, one far longer than the others, shapes at whole places and flows between them. The same number makes the same drawing. */
export function seededWithLines(seed: number): ArchDocument {
  let state = seed * 2654435761 + 1
  const next = (below: number): number => {
    state = (state * 1103515245 + 12345) % 2147483648
    return Math.floor((state / 2147483648) * below)
  }
  const layerOf = (): ID => (next(5) === 0 ? 'top' : 'ground')
  const d = made(['ground', 'top'])
  for (let at = 0; at < 12; at++) {
    const length = at === 0 && next(4) === 0 ? 5_000_000 : 60 + next(640)
    const lying = next(4) === 0
    lineIn(d, `l${at}`, layerOf(), next(1200) - 600, next(1200) - 600, { width: lying ? length : 40, depth: lying ? 40 : length, rotation: [0, 0, 90, 45, next(360)][next(5)] })
  }
  for (let at = 0; at < 30; at++) d.shape(`s${at}`, layerOf(), next(1600) - 800, next(1600) - 800)
  for (let at = 0; at < 60; at++) d.flow(`s${next(30)}`, `s${next(30)}`)
  return d.doc
}

/**
 * So many level lines of so many squares of 64, one on another along z = 0, and short lines far off, as many
 * as make the drawing up to `shapes`: they keep the mean length low and so the squares of the grid narrow. 140
 * shapes stand at each end of the long lines, `beside` them by so much (on them where nothing is said: no
 * flow crosses), and so many flows run from one end to the other.
 */
export function linesAlong(lines: number, squares: number, flows: number, { beside = 0, shapes = 20_000 } = {}): ArchDocument {
  const d = made()
  const [length, ends] = [squares * 64, 140]
  for (let at = 0; at < lines; at++) lineIn(d, `long${at}`, 'ground', length / 2, 0, { width: length, depth: 1 })
  for (let at = 0; at < shapes - lines - 2 * ends; at++) lineIn(d, `short${at}`, 'ground', (at % 200) * 300, 200_000 + Math.floor(at / 200) * 300, { width: 1, depth: 2 })
  for (let at = 0; at < ends; at++) {
    d.shape(`west${at}`, 'ground', 1 + at * 0.01, beside)
    d.shape(`east${at}`, 'ground', length - 1 - at * 0.01, beside)
  }
  for (let at = 0; at < flows; at++) {
    const [west, east] = [`west${at % ends}`, `east${Math.floor(at / ends) % ends}`]
    if (Math.floor(at / (ends * ends)) % 2 === 1) d.flow(east, west)
    else d.flow(west, east)
  }
  return d.doc
}

/**
 * So many lines of 100 down the plan, one apart, a shape west of them all and a shape east of them, and so
 * many flows from the one to the other. The two shapes stand `down` the plan by so much: up to 50 a flow
 * crosses every line, and further down it passes their ends and crosses none.
 */
export function linesSideBySide(lines: number, flows: number, down: number): ArchDocument {
  const d = made()
  for (let at = 0; at < lines; at++) lineIn(d, `l${at}`, 'ground', at, 0, { width: 1, depth: 100 })
  d.shape('west', 'ground', -10, down)
  d.shape('east', 'ground', lines + 10, down)
  // Ids of their own: the pair of shapes has more than one flow.
  for (let at = 0; at < flows; at++) d.doc.edges[`f${at}`] = createEdge({ id: `f${at}`, source: 'west', target: 'east' })
  return d.doc
}

/** Fifty lines of 100,000 down the plan, ten apart, 9,000 shapes on each side of them all and 40,000 flows from one side to the other: each crosses all fifty. */
export function fiftyLinesCrossed(): ArchDocument {
  const d = made()
  for (let at = 0; at < 50; at++) lineIn(d, `l${at}`, 'ground', at * 10 + 5, 0, { width: 40, depth: 100_000 })
  for (let at = 0; at < 9_000; at++) {
    d.shape(`a${at}`, 'ground', -100, at * 10 - 45_000)
    d.shape(`b${at}`, 'ground', 600, at * 10 - 45_000)
  }
  // Ids of their own: a pair of shapes has more than one flow.
  for (let at = 0; at < 40_000; at++) d.doc.edges[`f${at}`] = createEdge({ id: `f${at}`, source: `a${at % 9_000}`, target: `b${(at * 7) % 9_000}` })
  return d.doc
}

/** 19,989 lines of the pack's own size over a field of 200,000 a side, three in ten turned by chance, and one more, `between`, between the first two of ten shapes that stand far apart, with 40,000 flows among the ten. */
export function linesOverAField(): ArchDocument {
  const d = made()
  const chance = chanceFrom(9)
  const place = (): number => Math.floor(chance() * 4_000) * 50
  lineIn(d, 'between', 'ground', 20_000, 17)
  for (let at = 0; at < 19_989; at++) lineIn(d, `l${at}`, 'ground', place(), place(), { rotation: chance() < 0.3 ? chance() * 360 : 0 })
  const shapes = Array.from({ length: 10 }, (_, at) => d.shape(`s${at}`, 'ground', (at % 5) * 40_000 + 13, Math.floor(at / 5) * 150_000 + 17))
  // Ids of their own: a pair of shapes has more than one flow.
  for (let at = 0; at < 40_000; at++) d.doc.edges[`f${at}`] = createEdge({ id: `f${at}`, source: shapes[at % 10], target: shapes[((at % 10) + 1 + Math.floor(at / 10)) % 10] })
  return d.doc
}
