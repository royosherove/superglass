import { labelSigns } from '../import/labelSigns'
import { conceptById, KINDS } from '../model/defaults'
import { cutTo, oneLine } from '../model/line'
import type { ShapeKind, Vec2 } from '../model/types'
import { legendsOf } from './legend'
import { DRAWIO_LIMITS } from './limits'
import { dashUnseen, wordsUnseen } from './looks'
import type { Cell, Reading } from './read'
import { rideOn, seatRiders } from './riders'
import { standsOnShape } from './pipePieces'
import { isThreatModel, markIdOf, readAsThreatModel, storesThatArePipes } from './soft'
import type { Style } from './style'
import { turnUnseen } from './turn'

/** A shape that is made of a cell: its kind, the place of its middle and its sides, and which shape of the file it is. */
export interface Shape {
  cell: Cell
  row: number
  kind: ShapeKind
  /** The id of the shape of the catalogue that it is, where the file drew the icon of a service that we have a shape of, or a sign of a threat model. */
  concept?: string
  x: number
  z: number
  width: number
  depth: number
  /** The box whose group it is of: a box that marks ride, and each of its marks (`riders.ts`). */
  group?: Shape
  /** What it is counted as, where it is drawn in place of something else: a legend takes back the count of what it reads (`legend.ts`). */
  counted?: 'icons' | 'pictures' | 'otherShapes' | 'nowZones'
  /** The words that it shows, where they are not the label of its cell: the name of a legend that is read of a table. */
  words?: string
}

/** A layer of the diagram, as a layer of the file says it. */
export interface FileLayer {
  /** Empty where the file gives it no name that shows. */
  name: string
  hidden: boolean
  locked: boolean
}

/**
 * The shapes in the order of the file, the shape that each cell made, the cells that are left out with all that
 * stands under them, the layers of the diagram with the first at the bottom, one at the least, and which of them a
 * cell lies on.
 */
export interface Placed {
  shapes: Shape[]
  made: Map<Cell, Shape>
  leftOut: Set<Cell>
  /** The label that a connector with none of its own has of the first cell that stands on it as its label. */
  labels: Map<Cell, string>
  layers: FileLayer[]
  /** The place among the layers of the one that a cell lies on: the first where the file does not say. */
  layerOf: (cell: Cell | undefined) => number
  /** The corner that the points of a connector that lies on a cell are added to, as the places of its shapes are: that of the page where the file does not say, or the cell has too many parents. */
  cornerOf: (cell: Cell | undefined) => Vec2
}

/** Where a cell stands: the corner that its children add their places to, how many parents a child of it has, which layer it lies on, and whether it is left out. */
interface Stand {
  x: number
  z: number
  deep: number
  layer: number
  leftOut: boolean
}

const GROUND: Stand = { x: 0, z: 0, deep: 0, layer: 0, leftOut: false }

/**
 * A name that a diagram keeps of words of a file, for itself and for each of its layers: the words on one line, as
 * many characters as a name may have. `part`: what of the line is the name. `cut`: there were more characters.
 */
export function nameOf(words: string, part = (line: string): string => line): { name: string; cut: boolean } {
  const line = part(oneLine(labelSigns(words)))
  const name = cutTo(line, DRAWIO_LIMITS.name)
  return { name: name.trim(), cut: name.length < line.length }
}

const within = (value: number, bound: number): number => Math.max(-bound, Math.min(bound, value))

/**
 * What a shape of this style is drawn as: its kind, the shape of the catalogue where its icon names a service that
 * we have a shape of or its style is a sure sign of a threat model (`style.ours`, asked before a picture, an icon or
 * another shape is counted), and what is counted where it is a plain box in place of something else. An icon whose
 * name in its set is that of a zone of ours is the frame of a group: a zone in the colours of its file. `holds`: other shapes
 * stand on it, so it is a zone, which shows them, whatever its outline: one whose outline is a drawing of its
 * own, which a zone does not keep, is counted. A plain outline that is drawn as its dashed line alone is a frame
 * around what stands in it: a zone, whether or not anything lies on it. A text that is drawn with a fill or a
 * line around it is a small box.
 */
function drawnAs({ style }: Cell, holds: boolean): Pick<Shape, 'kind' | 'concept' | 'counted'> {
  const ours = conceptById(style.ours || undefined)
  if (ours?.kind === 'zone') return { kind: 'zone' }
  if (ours && !holds) return { kind: ours.kind, concept: ours.id }
  if (holds) return style.outline !== 'plain' && style.outline !== 'zone' ? { kind: 'zone', counted: 'nowZones' } : { kind: 'zone' }
  return byOutline(style)
}

/** What a shape is drawn as by its outline alone: one that is no shape of the catalogue and on which nothing stands. */
function byOutline(style: Style): Pick<Shape, 'kind' | 'counted'> {
  switch (style.outline) {
    case 'plain':
      if (style.bare) return { kind: 'text' }
      if (style.dashed && style.noFill) return { kind: 'zone' }
      return { kind: style.rounded ? 'roundedBox' : 'box' }
    case 'text':
      return { kind: style.fill || style.line ? 'box' : 'text' }
    case 'picture':
      return { kind: 'box', counted: 'pictures' }
    case 'icon':
      return { kind: 'box', counted: 'icons' }
    case 'group':
    case 'other':
      return { kind: 'box', counted: 'otherShapes' }
    default:
      return { kind: style.outline }
  }
}

/** The cells that a shape which shows stands on. */
function holders(reading: Reading): Set<Cell> {
  const holding = new Set<Cell>()
  for (const cell of reading.cells) {
    const parent = cell.vertex && !cell.hidden && cell.parent ? reading.byId.get(cell.parent) : undefined
    if (parent?.vertex) holding.add(parent)
  }
  return holding
}

/** One shape lies wholly on another, which is the larger. */
const liesOn = (one: Shape, other: Shape): boolean =>
  Math.abs(one.x - other.x) <= (other.width - one.width) / 2 && Math.abs(one.z - other.z) <= (other.depth - one.depth) / 2 && one.width * one.depth < other.width * other.depth

/**
 * A plain box that another shape of its layer lies wholly on is drawn as a zone: a box stands up and would hide
 * what was drawn on it. One on which nothing lies but shapes that ride stays a box, and they ride it. Each plain
 * box is held against every shape: a file has a thousand shapes at the most.
 */
function boxesUnderShapes({ shapes, layerOf }: Placed, rides: (one: Shape) => boolean): void {
  for (const under of shapes) {
    if (under.kind !== 'box' && under.kind !== 'roundedBox') continue
    if (under.cell.style.outline !== 'plain') continue
    const on = shapes.filter((one) => one !== under && layerOf(one.cell) === layerOf(under.cell) && liesOn(one, under))
    if (on.some((one) => !rides(one))) under.kind = 'zone'
    else for (const rider of on) rideOn(rider, under)
  }
}

/**
 * The shapes and the layers of the cells that were read. A shape stands where its numbers say, the corners of its
 * parents added, on the layer at the top of its parents. A cell with more parents than are added, with a parent
 * that is itself, one of a ring or not there, stands on the first layer at its own numbers. Every cell is placed
 * once, a parent before its children, in steps that grow with the count of cells alone.
 */
export function shapesOf(reading: Reading): Placed {
  const { tally, first } = reading
  /** Where each cell stands; null while its parents are placed, which a ring of parents meets. */
  const stands = new Map<Cell, Stand | null>()
  const placed: Placed = {
    shapes: [],
    made: new Map(),
    leftOut: new Set(),
    labels: new Map(),
    layers: [],
    layerOf: (cell) => (cell && stands.get(cell)?.layer) || 0,
    cornerOf: (cell) => {
      const above = cell && stands.get(cell)
      return above && above.deep <= DRAWIO_LIMITS.parents ? above : GROUND
    },
  }
  const parentOf = (cell: Cell): Cell | undefined => (cell.parent ? reading.byId.get(cell.parent) : undefined)
  const holding = holders(reading)

  const onTheLayer = (): Stand => {
    tally.merged++
    return GROUND
  }

  /** What a cell adds its place to: its parent, or the first layer where its parent is not there, is itself, is one of a ring or has too many parents of its own. */
  const under = (parent: Cell | undefined): Stand => {
    if (parent === first && first) return GROUND
    const above = parent ? stands.get(parent) : undefined
    return above && above.deep <= DRAWIO_LIMITS.parents ? above : onTheLayer()
  }

  /**
   * A layer of the file: a layer of the diagram, under its name, while the diagram has room for one. What lies on
   * a later layer stands on the last layer of the diagram; a later layer that is hidden is left out with all that
   * lies on it.
   */
  const layer = (cell: Cell): Stand => {
    if (placed.layers.length < DRAWIO_LIMITS.layers) {
      const { name, cut } = nameOf(cell.value)
      if (cut) tally.notRead++
      return { ...GROUND, layer: placed.layers.push({ name, hidden: cell.hidden, locked: cell.style.locked }) - 1 }
    }
    if (cell.hidden) tally.notRead++
    else tally.merged++
    return { ...GROUND, layer: DRAWIO_LIMITS.layers - 1, leftOut: cell.hidden }
  }

  /** A shape at the place and of the sides that its numbers say; where one of them is no number, of the usual size of its kind at the top left of its parent. */
  const shape = (cell: Cell, base: Stand): Shape => {
    const drawn = drawnAs(cell, holding.has(cell))
    if (drawn.counted) tally[drawn.counted]++
    const usual = KINDS[drawn.kind].size
    let asWritten = [cell.x, cell.y, cell.width, cell.height].every(Number.isFinite)
    const numbers = asWritten ? cell : { x: 0, y: 0, width: usual.width, height: usual.depth }
    const side = (value: number, usually: number): number => {
      if (value >= DRAWIO_LIMITS.leastSide && value <= DRAWIO_LIMITS.mostSide) return value
      asWritten = false
      return value < DRAWIO_LIMITS.leastSide ? usually : DRAWIO_LIMITS.mostSide
    }
    const width = side(numbers.width, usual.width)
    const depth = side(numbers.height, usual.depth)
    const middle = (corner: number, own: number, across: number): number => {
      const at = corner + own + across / 2
      if (Math.abs(at) <= DRAWIO_LIMITS.place) return at
      asWritten = false
      return within(corner + across / 2, DRAWIO_LIMITS.place)
    }
    const x = middle(base.x, numbers.x, width)
    const z = middle(base.z, numbers.y, depth)
    if (!asWritten) tally.notRead++
    return { cell, row: 0, ...drawn, x, z, width, depth }
  }

  const stand = (cell: Cell): Stand => {
    if (cell === first) return GROUND
    const parent = parentOf(cell)
    if (parent?.edge) {
      // A label of a connector that is a cell of its own: the connector's label where it has none and no cell
      // before this one gave it one. Any other such cell, and what stands under one, is not read.
      if (cell.vertex && !cell.hidden && cell.value && !parent.value && !placed.labels.has(parent)) placed.labels.set(parent, cell.value)
      else tally.notRead++
      return { ...GROUND, leftOut: true }
    }
    const base = under(parent)
    const on = { deep: base.deep + 1, layer: base.layer }
    if (base.leftOut || cell.hidden || !cell.vertex) {
      // What is hidden, with all under it, and a cell that is neither a shape nor a connector.
      tally.notRead++
      return { ...on, x: base.x, z: base.z, leftOut: base.leftOut || cell.hidden }
    }
    if (cell.style.outline === 'group') {
      tally.merged++
      const corner = (from: number, own: number): number => within(from + (Number.isFinite(own) ? own : 0), DRAWIO_LIMITS.place)
      return { ...on, x: corner(base.x, cell.x), z: corner(base.z, cell.y), leftOut: false }
    }
    const made = shape(cell, base)
    placed.made.set(cell, made)
    return { ...on, x: made.x - made.width / 2, z: made.z - made.depth / 2, leftOut: false }
  }

  // The layers first, in the order of the file: one that is written after its shapes has its place among them.
  for (const cell of reading.cells) {
    if (first && !cell.edge && !cell.vertex && parentOf(cell) === first) stands.set(cell, layer(cell))
  }
  if (placed.layers.length === 0) placed.layers.push({ name: '', hidden: false, locked: false })
  for (const cell of reading.cells) {
    if (cell.edge) continue
    const climbed: Cell[] = []
    for (let at: Cell | undefined = cell; at && !at.edge && !stands.has(at); at = parentOf(at)) {
      stands.set(at, null)
      climbed.push(at)
    }
    for (let at = climbed.length - 1; at >= 0; at--) stands.set(climbed[at], stand(climbed[at]))
  }
  for (const cell of reading.cells) {
    const made = placed.made.get(cell)
    if (made) made.row = placed.shapes.push(made)
    else if (stands.get(cell)?.leftOut) placed.leftOut.add(cell)
  }
  // The pipes of a drawing are no stores: each is drawn as its outline, before the page is asked what it is.
  const madeOf = (id: string): Shape | undefined => {
    const cell = id ? reading.byId.get(id) : undefined
    return cell && placed.made.get(cell)
  }
  for (const pipe of storesThatArePipes(placed.shapes, reading.cells, standsOnShape(reading.byId, placed.made), madeOf)) {
    const plain = byOutline(pipe.cell.style)
    if (plain.counted) tally[plain.counted]++
    delete pipe.concept
    Object.assign(pipe, plain)
  }
  // A mark is told from its own style, so the page is known to be a threat model before a box is held against it.
  const threatModel = isThreatModel(placed.shapes)
  boxesUnderShapes(placed, (one) => threatModel && markIdOf(one) !== '')
  seatRiders(placed.shapes)
  // A chip and a text that a legend makes of the words of its table lie where the legend lies.
  if (threatModel) legendsOf(placed, reading, (part, legend) => stands.set(part, stands.get(legend) ?? null))
  readAsThreatModel(placed.shapes)
  // A shape whose style has a look that is not kept is counted once, when it is known what its words stand on.
  for (const made of placed.shapes) if (made.cell.style.looksNotCarried || dashUnseen(made) || wordsUnseen(made) || turnUnseen(made)) tally.styles++
  return placed
}
