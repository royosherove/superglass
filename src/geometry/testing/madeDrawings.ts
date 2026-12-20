import type { ArchDocument } from '../../model/types'
import { makeDoc } from './drawing'
import type { EdgeSpec, NodeSpec } from './drawing'
import { seeded } from './sankeysByHand'

/**
 * Drawings made by a rule, for the rows that count the work of the router: each is the same drawing at every
 * run and on every machine, and small enough that a row routes it in a moment.
 */

/** A made drawing: the name a row says it by, and its maker. */
export interface MadeDrawing {
  name: string
  make: () => ArchDocument
}

/** How far the shapes of a made drawing stand apart, column to column and row to row. */
interface Pitch {
  x: number
  z: number
}

const idOf = (index: number): string => `s${index}`

/** `count` shapes in rows of `columns`, each as `shape` makes it from its number and its place; their ids count on from `first`. */
function inRows(count: number, columns: number, pitch: Pitch, shape: (index: number, x: number, z: number) => Omit<NodeSpec, 'id'>, first = 0): NodeSpec[] {
  return Array.from({ length: count }, (_, index) => ({
    id: idOf(first + index),
    ...shape(index, (index % columns) * pitch.x, Math.floor(index / columns) * pitch.z),
  }))
}

/**
 * `count` connectors between `shapes` shapes that stand in rows of `columns`: two of three go to a shape a few
 * columns and a row or two away, the third anywhere among them. The ids of the shapes count on from `first`, and
 * a connector is called by `called` and its number.
 */
function nearAndFar(count: number, shapes: number, columns: number, random: () => number, first = 0, called = 'c'): EdgeSpec[] {
  const rows = Math.ceil(shapes / columns)
  const within = (value: number, most: number): number => Math.min(most - 1, Math.max(0, value))
  return Array.from({ length: count }, (_, index) => {
    const from = Math.floor(random() * shapes)
    const column = within((from % columns) + Math.round(random() * 6) - 3, columns)
    const row = within(Math.floor(from / columns) + Math.round(random() * 4) - 2, rows)
    const near = Math.min(shapes - 1, row * columns + column)
    const far = Math.floor(random() * shapes)
    const to = index % 3 === 2 ? far : near
    return { id: `${called}${index}`, source: idOf(first + from), target: idOf(first + (to === from ? (from + 1) % shapes : to)) }
  })
}

const BOX = { width: 160, depth: 100 }
/** A box so wide and deep that the lane beside it and the lane under it are too narrow for a connector at its usual distance. */
const FAT_BOX = { width: 190, depth: 150 }
const OPEN: Pitch = { x: 200, z: 140 }

/** Boxes in open rows; with `fatEvery`, each shape of that number is a fat one. */
function rowsOfBoxes(seed: number, fatEvery = 0): ArchDocument {
  const [shapes, columns, connectors] = [120, 15, 150]
  const isFat = (index: number): boolean => fatEvery > 0 && index % fatEvery === fatEvery - 1
  const nodes = inRows(shapes, columns, OPEN, (index, x, z) => ({ kind: 'roundedBox', label: `Box ${index}`, x, z, size: isFat(index) ? FAT_BOX : BOX }))
  return makeDoc(nodes, nearAndFar(connectors, shapes, columns, seeded(seed)))
}

const SIDES = ['n', 'e', 's', 'w'] as const

/** Shapes of mixed sizes strewn close on a coarse grid, some on top of each other, every third turned, a side said at some ends. */
function strewnClose(seed: number): ArchDocument {
  const [shapes, connectors] = [48, 60]
  const random = seeded(seed)
  const nodes: NodeSpec[] = Array.from({ length: shapes }, (_, index) => ({
    id: idOf(index),
    kind: 'roundedBox',
    label: `Box ${index}`,
    x: Math.round(random() * 20) * 60,
    z: Math.round(random() * 12) * 50,
    size: { width: 80 + Math.round(random() * 6) * 20, depth: 60 + Math.round(random() * 4) * 20 },
    rotation: index % 3 === 0 ? Math.round(random() * 23) * 15 : 0,
  }))
  const edges: EdgeSpec[] = Array.from({ length: connectors }, (_, index) => {
    const from = Math.floor(random() * shapes)
    const to = Math.floor(random() * shapes)
    return {
      id: `c${index}`,
      source: idOf(from),
      target: idOf(to === from ? (from + 1) % shapes : to),
      ...(index % 5 === 0 ? { sourceSide: SIDES[index % 4] } : {}),
      ...(index % 7 === 0 ? { targetSide: SIDES[(index + 2) % 4] } : {}),
    }
  })
  return makeDoc(nodes, edges)
}

/** Persons in close rows, each with its name under it. */
function personsInCloseRows(seed: number): ArchDocument {
  const [shapes, columns, connectors] = [96, 12, 120]
  const nodes = inRows(shapes, columns, { x: 96, z: 104 }, (index, x, z) => ({ kind: 'person', label: `Person ${index}`, x, z }))
  return makeDoc(nodes, nearAndFar(connectors, shapes, columns, seeded(seed)))
}

/** Two layers of boxes in open rows: connectors on each layer, and half as many from a shape of the lower layer to one of the upper. */
function twoLayers(seed: number): ArchDocument {
  const [aLayer, columns, connectors] = [30, 6, 24]
  const random = seeded(seed)
  const nodes = [0, 1].flatMap((layer) =>
    inRows(aLayer, columns, OPEN, (index, x, z) => ({ kind: 'roundedBox', label: `Box ${layer}.${index}`, x: x + layer * 70, z: z + layer * 40, size: BOX, layer }), layer * aLayer),
  )
  const onLayer = (layer: number): EdgeSpec[] => nearAndFar(connectors, aLayer, columns, random, layer * aLayer, `c${layer}_`)
  const between: EdgeSpec[] = Array.from({ length: connectors / 2 }, (_, index) => ({
    id: `up${index}`,
    source: idOf(Math.floor(random() * aLayer)),
    target: idOf(aLayer + Math.floor(random() * aLayer)),
  }))
  return makeDoc(nodes, [...onLayer(0), ...onLayer(1), ...between], 2)
}

/**
 * Sixty boxes edge to edge round a yard, with one gate in the east wall: two shapes in the yard, five outside it,
 * and connectors into the yard, out of it, round it and inside it. Most leave both ends free; one is curved, one
 * says a side, and two join the same two shapes.
 */
function yardWithOneGate(): ArchDocument {
  const [across, side, gate] = [16, 60, 40]
  const last = across - 1
  const wall: NodeSpec[] = []
  for (let column = 0; column <= last; column++) {
    for (let row = 0; row <= last; row++) {
      if (column > 0 && column < last && row > 0 && row < last) continue
      // The box at the gate is shorter by the gate, which stays open at its south end.
      const open = column === last && row === across / 2 ? gate : 0
      wall.push({ id: `w${wall.length}`, kind: 'roundedBox', label: `Wall ${wall.length}`, x: column * side, z: row * side - open / 2, size: { width: side, depth: side - open } })
    }
  }
  const shape = (id: string, x: number, z: number): NodeSpec => ({ id, kind: 'roundedBox', label: id, x, z, size: { width: 100, depth: 60 } })
  const nodes = [...wall, shape('in0', 250, 300), shape('in1', 600, 560), shape('west', -300, 400), shape('west2', -300, 700), shape('north', 450, -250), shape('east', 1250, 300), shape('south', 450, 1200)]
  const edges: EdgeSpec[] = [
    { id: 'c0', source: 'west', target: 'in0' },
    { id: 'c1', source: 'west2', target: 'in1' },
    { id: 'c2', source: 'in1', target: 'west' },
    { id: 'c3', source: 'north', target: 'in1' },
    { id: 'c4', source: 'in0', target: 'east' },
    { id: 'c5', source: 'west', target: 'east' },
    { id: 'c6', source: 'west', target: 'in0' },
    { id: 'c7', source: 'west2', target: 'in0', routing: 'curved' },
    { id: 'c8', source: 'west', target: 'in1', sourceSide: 'n' },
    { id: 'c9', source: 'in0', target: 'in1' },
    { id: 'c10', source: 'north', target: 'south' },
  ]
  return makeDoc(nodes, edges)
}

/** The made drawings that the row of the router's work routes, in the order of its file. */
export const MADE_DRAWINGS: readonly MadeDrawing[] = [
  { name: 'open-rows', make: () => rowsOfBoxes(3) },
  { name: 'rows-with-fat-shapes', make: () => rowsOfBoxes(3, 7) },
  { name: 'strewn-close', make: () => strewnClose(11) },
  { name: 'persons-in-close-rows', make: () => personsInCloseRows(5) },
  { name: 'two-layers', make: () => twoLayers(7) },
  { name: 'yard-with-one-gate', make: yardWithOneGate },
]
