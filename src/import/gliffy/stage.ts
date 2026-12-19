import { labelOf } from '../../drawio/label'
import type { ShapeKind, Vec2 } from '../../model/types'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { Placed, PlacedConnector, PlacedShape } from '../placed/document'
import { isObject, listOf, numberOf, own, saysMore, textOf, under } from './fields'
import type { Stranger } from './fields'
import { isGroup, kindOf } from './kinds'
import { layersOf } from './layers'
import { GLIFFY_LIMITS } from './limits'

/** What an id names where it names no shape: a line, a group, a thing that is not read. */
const NO_SHAPE = -1

/** A class or an entity: one box, and the texts of everything under it with how far down each stands. */
interface Rows {
  shape: number
  texts: Array<{ y: number; html: unknown }>
}

/** An object that waits to be read, with what the objects round it say of it. */
interface Waiting {
  object: unknown
  /** The corner of the object that it stands in: its own place is counted from there. */
  x: number
  y: number
  parents: number
  /** The nearest shape that it stands under. What makes no shape of its own is named as that one. */
  owner: number
  /** The box of rows that it is a part of. */
  rows: Rows | null
}

/** One end of a line: the id that the file binds it to, and where it lies. */
interface End {
  id: unknown
  at: Vec2 | undefined
}

/** A line as the file writes it: which shapes its ends name is known once every object was read. */
interface Line {
  from: End
  to: End
  label: string
  style: PlacedConnector['style']
}

/** What the objects of a stage make: the drawing that is handed on, how many shapes and lines the file holds in all, and what was left out. */
export interface Drawn {
  placed: Placed
  shapes: number
  connectors: number
  tally: Tally
}

/** The corner of an object on the stage: the top left of its rectangle. */
interface Corner {
  x: number
  y: number
}

/** An object that is being read: where its corner lies, what it holds, what stands round the things inside it, and its id where it has one. */
interface Reading {
  object: Stranger
  corner: Corner
  children: readonly unknown[]
  inside: Pick<Waiting, 'x' | 'y' | 'parents'>
  id: number | null
}

/**
 * The label of a class or an entity: the words of its texts from the top to the bottom, a line each. Texts of
 * one height stay in the order of the file. No more texts are cleaned once the label is longer than a diagram
 * keeps of one.
 */
function linesOf(texts: Rows['texts'], wordsOf: (html: unknown) => string): string {
  const down = (y: number): number => (Number.isFinite(y) ? y : 0)
  let label = ''
  for (const { html } of [...texts].sort((a, b) => down(a.y) - down(b.y))) {
    if (label.length > IMPORT_LIMITS.labelCharacters) break
    const words = wordsOf(html)
    if (words) label += label ? `\n${words}` : words
  }
  return label
}

const typeOf = (object: unknown): unknown => own(own(object, 'graphic'), 'type')
const isText = (object: unknown): boolean => typeOf(object) === 'Text'
const isNoText = (object: unknown): boolean => !isText(object)
const htmlOf = (text: unknown): unknown => under(text, 'graphic', 'Text', 'html')

/** The id of an object where it is a whole number, or null: no line can name an object that has none. */
function idOf(object: unknown): number | null {
  const id = own(object, 'id')
  return typeof id === 'number' && Number.isSafeInteger(id) ? id : null
}

/** The head at an end of a line: the number 0 is none, and any other number is an arrow, since nothing says which head a number means. */
const headOf = (arrow: unknown): 'none' | 'arrow' => (typeof arrow === 'number' && arrow !== 0 ? 'arrow' : 'none')

/** Where a point of the path of a line lies: the path is counted from the corner of the line. */
function pointAt(point: unknown, corner: Corner): Vec2 | undefined {
  const [x, y] = listOf(point).map(numberOf)
  const at = { x: corner.x + x, z: corner.y + y }
  return Number.isFinite(at.x) && Number.isFinite(at.z) ? at : undefined
}

/**
 * The shapes, the lines and the layers of a stage, read in ONE walk of its tree of objects with a list of what
 * waits: no object is asked twice and nothing calls itself. A place is counted from the corner of the object
 * that a thing stands in.
 *
 * - A shape, a picture and a text that stands alone are shapes. The kind of a shape is said by the last word of
 *   its `uid`; a word that names none, and a picture, is a plain box. A shape wears its first text as its label.
 * - An object with no graphic that holds others is a class or an entity: ONE box, whose label is the texts
 *   under it from the top to the bottom, a line each. Everything under it is named as that box.
 * - A group makes no shape: what it holds stands at its corner.
 * - A line is a connector. An end that the file binds to a shape, or to a part of one, is tied to it; any other
 *   end is handed on with where it lies, the first or the last point of its path.
 *
 * Counted and not made: an object that is hidden, one inside more objects than are read, the second of two with
 * one id, a graphic that is none of these. Past the most shapes or lines that are opened nothing more is made
 * and no label is cleaned, and the count goes on.
 */
export function drawnOf(stage: unknown): Drawn {
  const tally: Tally = new Map()
  const { layers, layerOf } = layersOf(own(stage, 'layers'))
  const shapes: PlacedShape[] = []
  const lines: Line[] = []
  const boxesOfRows: Rows[] = []
  /** The shape that each id names, or none. */
  const named = new Map<number, number>()
  let shapeCount = 0
  let lineCount = 0

  const waiting: Waiting[] = []
  /** Lays objects on the list so that they are read in the order of the file. */
  const wait = (objects: readonly unknown[], around: Omit<Waiting, 'object'>): void => {
    for (let at = objects.length - 1; at >= 0; at--) waiting.push({ ...around, object: objects[at] })
  }

  /** The plain words of a label of HTML, cut before it is cleaned. */
  const wordsOf = (html: unknown): string => {
    const text = textOf(html)
    const words = text ? labelOf(text.slice(0, GLIFFY_LIMITS.labelRead), true) : ''
    // Words that are longer than a diagram keeps are cut again where the diagram is made, and counted there.
    if (text.length > GLIFFY_LIMITS.labelRead && words.length <= IMPORT_LIMITS.labelCharacters) leaveOut(tally, 'notRead')
    return words
  }

  /** The label that an object wears: its first text, cleaned where the object is made. Its texts are named as the object is; a second one is not read. */
  const wornBy = ({ children }: Reading, shape: number, made: boolean): string => {
    const texts = children.filter(isText)
    for (const id of texts.map(idOf)) if (id !== null && !named.has(id)) named.set(id, shape)
    leaveOut(tally, 'notRead', texts.length - 1)
    return made && texts.length > 0 ? wordsOf(htmlOf(texts[0])) : ''
  }

  /** One more shape, at the place and of the size of the object, where one more is still made. Its index, or none. */
  const shapeOf = ({ object, corner, id }: Reading, kind: ShapeKind, zone?: false): number => {
    const made = ++shapeCount <= IMPORT_LIMITS.ofEach
    if (made) {
      const width = numberOf(own(object, 'width'))
      const depth = numberOf(own(object, 'height'))
      shapes.push({ kind, label: '', x: corner.x + width / 2, z: corner.y + depth / 2, width, depth, layer: layerOf(own(object, 'layerId')), zone })
    }
    const shape = made ? shapes.length - 1 : NO_SHAPE
    if (id !== null) named.set(id, shape)
    return shape
  }

  /** A shape that wears its first text: of the kind that its `uid` says, or a plain box that is counted as the kind given. */
  const labelled = (read: Reading, kind: ShapeKind | null, plainBox: string): void => {
    if (!kind) leaveOut(tally, plainBox)
    const shape = shapeOf(read, kind ?? 'box')
    const label = wornBy(read, shape, shape !== NO_SHAPE)
    if (shape !== NO_SHAPE) shapes[shape].label = label
    wait(read.children.filter(isNoText), { ...read.inside, owner: shape, rows: null })
  }

  /** A text that stands alone: a shape of its own words. */
  const alone = (read: Reading): void => {
    const shape = shapeOf(read, 'text')
    if (shape !== NO_SHAPE) shapes[shape].label = wordsOf(htmlOf(read.object))
    wait(read.children, { ...read.inside, owner: shape, rows: null })
  }

  /** A class or an entity: one box that is never a zone, with everything under it as its rows. */
  const boxOfRows = (read: Reading): void => {
    const rows = { shape: shapeOf(read, 'box', false), texts: [] }
    if (rows.shape !== NO_SHAPE) boxesOfRows.push(rows)
    wait(read.children, { ...read.inside, owner: rows.shape, rows })
  }

  /** A part of a class or an entity: it makes nothing, is named as the box, and gives the box its words where it is a text. */
  const row = ({ object, corner, children, inside, id }: Reading, rows: Rows): void => {
    if (id !== null) named.set(id, rows.shape)
    if (rows.shape !== NO_SHAPE && isText(object)) rows.texts.push({ y: corner.y, html: htmlOf(object) })
    wait(children, { ...inside, owner: rows.shape, rows })
  }

  /** One more line, where one more is still made: its heads, its dash, its label, and for each end the id that binds it and where it lies. */
  const line = (read: Reading): void => {
    const { object, corner, children, inside } = read
    const made = ++lineCount <= IMPORT_LIMITS.ofEach
    const label = wornBy(read, NO_SHAPE, made)
    wait(children.filter(isNoText), { ...inside, owner: NO_SHAPE, rows: null })
    if (!made) return
    const drawn = under(object, 'graphic', 'Line')
    const path = listOf(own(drawn, 'controlPath'))
    const end = (constraint: string, position: string, point: unknown): End => ({ id: under(object, 'constraints', constraint, position, 'nodeId'), at: pointAt(point, corner) })
    lines.push({
      from: end('startConstraint', 'StartPositionConstraint', path[0]),
      to: end('endConstraint', 'EndPositionConstraint', path[path.length - 1]),
      label,
      style: { arrowStart: headOf(own(drawn, 'startArrow')), arrowEnd: headOf(own(drawn, 'endArrow')), dash: (own(drawn, 'dashStyle') ?? null) === null ? 'solid' : 'dashed' },
    })
  }

  /** What an object that stands in no box of rows becomes, by its graphic; with none, by what it holds. */
  const drawn = (read: Reading, owner: number): void => {
    const { object, children, inside, id } = read
    // Once for an object, whether it carries a link, a key of its own or both.
    if (listOf(own(object, 'linkMap')).length > 0 || saysMore(object)) leaveOut(tally, 'links')
    const type = typeOf(object)
    const turn = numberOf(own(object, 'rotation'))
    if (type !== 'Line' && Number.isFinite(turn) && turn % 360 !== 0) leaveOut(tally, 'styles')
    if (id !== null) named.set(id, type === 'Line' ? NO_SHAPE : owner)
    if (type === 'Line') line(read)
    else if (type === 'Shape') labelled(read, kindOf(own(object, 'uid')), 'otherShapes')
    else if (type === 'Image' || type === 'Svg') labelled(read, null, 'pictures')
    else if (type === 'Text') alone(read)
    else if (isObject(own(object, 'graphic'))) leaveOut(tally, 'notRead')
    else if (isGroup(own(object, 'uid'))) {
      leaveOut(tally, 'merged')
      wait(children, { ...inside, owner, rows: null })
    } else if (children.length > 0) boxOfRows(read)
    else leaveOut(tally, 'notRead')
  }

  wait(listOf(own(stage, 'objects')), { x: 0, y: 0, parents: 0, owner: NO_SHAPE, rows: null })
  for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
    const { object, rows } = next
    const id = idOf(object)
    if (!isObject(object) || next.parents > GLIFFY_LIMITS.parents || own(object, 'hidden') === true || (id !== null && named.has(id))) {
      leaveOut(tally, 'notRead')
      continue
    }
    const corner = { x: next.x + numberOf(own(object, 'x')), y: next.y + numberOf(own(object, 'y')) }
    const read = { object, corner, children: listOf(own(object, 'children')), inside: { ...corner, parents: next.parents + 1 }, id }
    if (rows) row(read, rows)
    else drawn(read, next.owner)
  }

  for (const { shape, texts } of boxesOfRows) shapes[shape].label = linesOf(texts, wordsOf)
  /** The shape that an end is bound to, or null: an id that names a line, a thing that made no shape, or nothing. */
  const boundTo = ({ id }: End): number | null => {
    const shape = typeof id === 'number' ? named.get(id) : undefined
    return shape === undefined || shape === NO_SHAPE ? null : shape
  }
  const connectors = lines.map(({ from, to, label, style }) => ({ from: boundTo(from), to: boundTo(to), fromAt: from.at, toAt: to.at, label, style }))
  return { placed: { shapes, connectors, layers, centre: false }, shapes: shapeCount, connectors: lineCount, tally }
}
