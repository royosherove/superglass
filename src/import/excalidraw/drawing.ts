import { KINDS } from '../../model/defaults'
import type { ShapeKind } from '../../model/types'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { Placed, PlacedShape } from '../placed/document'
import type { Refused } from '../result'
import { connectorOf } from './arrows'
import { isObject, isRound, numberOf, wordsOf } from './element'
import type { Element } from './element'

/** What an element becomes: a shape of a kind; a zone whatever it holds (`zone: true`) or never one (`zone: false`); and the kind that it is counted under where it arrives as a plain box. */
interface Becomes {
  kind: ShapeKind
  zone?: boolean
  counted?: string
}

const SHAPES: ReadonlyMap<string, Becomes> = new Map<string, Becomes>([
  ['rectangle', { kind: 'box' }],
  ['ellipse', { kind: 'ellipse' }],
  ['diamond', { kind: 'diamond' }],
  ['stickynote', { kind: 'note' }],
  ['frame', { kind: 'box', zone: true }],
  ['magicframe', { kind: 'box', zone: true }],
  ['image', { kind: 'box', zone: false, counted: 'pictures' }],
  ['embeddable', { kind: 'box', zone: false, counted: 'otherShapes' }],
  ['iframe', { kind: 'box', zone: false, counted: 'otherShapes' }],
])
const LOOSE_TEXT: Becomes = { kind: 'text', zone: false }
const ROUND_RECTANGLE: Becomes = { kind: 'roundedBox' }
const BY_HAND: ReadonlySet<string> = new Set(['line', 'freedraw'])

/** The least roughness of a rough line: an element that says less is ruled. */
const ROUGH_FROM = 0.5

/** Whether an element is drawn rough: it says a finite roughness of the least or more, or no number at all, which the app that wrote the file draws rough. */
const isRough = ({ roughness }: Element): boolean => typeof roughness !== 'number' || (Number.isFinite(roughness) && roughness >= ROUGH_FROM)

/** The words of a text: as they were typed, before the app that wrote the file wrapped them. */
const typed = (text: Element): string => (typeof text.originalText === 'string' ? text.originalText : wordsOf(text.text))

/**
 * The elements that are on the drawing, by their ids, in the order of the file. A deleted element and a
 * selection are not on it. An element with no id, and the second of one id, is not read, counted. Whether an
 * element carries a link is counted here: the link itself is never kept.
 */
function onTheDrawing(elements: readonly unknown[], tally: Tally): Map<string, Element> {
  const found = new Map<string, Element>()
  for (const element of elements) {
    if (isObject(element) && (element.isDeleted === true || element.type === 'selection')) continue
    if (!isObject(element) || typeof element.id !== 'string' || found.has(element.id)) {
      leaveOut(tally, 'notRead')
      continue
    }
    found.set(element.id, element)
    if (typeof element.link === 'string' && element.link !== '') leaveOut(tally, 'links')
  }
  return found
}

/**
 * The labels that the texts of a drawing give: the words of the first text of each shape or arrow, by the id of
 * what holds it, and the ids of the texts that are such labels. A second text of one holder is not read, counted.
 * A frame is labelled by its name, so a text holds on to none.
 */
function labelsOf(found: ReadonlyMap<string, Element>, tally: Tally): { labels: Map<string, string>; given: Set<string> } {
  const labels = new Map<string, string>()
  const given = new Set<string>()
  for (const [id, text] of found) {
    const holder = text.type === 'text' && typeof text.containerId === 'string' ? found.get(text.containerId) : undefined
    const type = wordsOf(holder?.type)
    if (type !== 'arrow' && (!SHAPES.has(type) || SHAPES.get(type)?.zone)) continue
    given.add(id)
    if (labels.has(text.containerId as string)) leaveOut(tally, 'notRead')
    else labels.set(text.containerId as string, typed(text))
  }
  return { labels, given }
}

/** The numbers of the groups of a drawing, of our own make: a shape wears the outermost of its groups, and each group inside another is counted once as merged. */
function groupsOf(tally: Tally): (element: Element) => number | undefined {
  const numbers = new Map<string, number>()
  const inner = new Set<string>()
  return (element) => {
    const worn = Array.isArray(element.groupIds) ? element.groupIds.filter((id): id is string => typeof id === 'string') : []
    for (const id of worn.slice(0, -1)) {
      if (!inner.has(id)) leaveOut(tally, 'merged')
      inner.add(id)
    }
    const outermost = worn.at(-1)
    if (outermost === undefined) return undefined
    if (!numbers.has(outermost)) numbers.set(outermost, numbers.size)
    return numbers.get(outermost)
  }
}

/** A shape at the place of its element: one pixel is one unit, and the middle is half its size from its corner (half the usual size of its kind where the size is no number). */
function shapeOf(element: Element, { kind, zone }: Becomes, label: string, group: number | undefined): PlacedShape {
  const width = numberOf(element.width)
  const depth = numberOf(element.height)
  const usual = KINDS[kind].size
  return {
    kind,
    label,
    x: numberOf(element.x) + (Number.isFinite(width) ? width : usual.width) / 2,
    z: numberOf(element.y) + (Number.isFinite(depth) ? depth : usual.depth) / 2,
    width,
    depth,
    ...(element.angle === undefined ? {} : { rotation: (numberOf(element.angle) * 180) / Math.PI }),
    ...(group === undefined ? {} : { group }),
    ...(zone === undefined ? {} : { zone }),
  }
}

/**
 * The shapes and the lines of the elements of a drawing, with the count of what is left out of it. Rectangles
 * (a round one as a rounded box), ellipses, diamonds and sticky notes keep their kinds; a frame is a zone under its name; a text inside a shape
 * or an arrow is its label, any other text with words a text shape; a picture and a web embed are plain boxes,
 * counted; an arrow is a line; lines and drawings by hand are counted and not drawn.
 *
 * `rough`: more than half of what becomes a shape or an arrow is drawn rough. A frame has no say: it is ruled in
 * a rough drawing too. Nothing of the roughness of one element is kept.
 *
 * Refused whole: more shapes or more arrows than are opened. Both are counted to the end of the file, and none
 * past the bound is made.
 */
export function drawingOf(elements: readonly unknown[]): { placed: Placed; tally: Tally; rough: boolean } | { refused: Refused } {
  const tally: Tally = new Map()
  const found = onTheDrawing(elements, tally)
  const { labels, given } = labelsOf(found, tally)
  const groupOf = groupsOf(tally)
  const most = IMPORT_LIMITS.ofEach

  const shapes: PlacedShape[] = []
  const shapeAt = new Map<string, number>()
  const arrows: Element[] = []
  const counts = { shapes: 0, arrows: 0, heard: 0, rough: 0 }
  const hear = (element: Element): void => {
    counts.heard++
    if (isRough(element)) counts.rough++
  }
  for (const [id, element] of found) {
    const type = wordsOf(element.type)
    const loose = type === 'text' && !given.has(id)
    const becomes = loose ? LOOSE_TEXT : type === 'rectangle' && isRound(element) ? ROUND_RECTANGLE : SHAPES.get(type)
    if (type === 'arrow') {
      if (++counts.arrows > most) continue
      arrows.push(element)
      hear(element)
    } else if (becomes && !(loose && typed(element).trim() === '')) {
      if (++counts.shapes > most) continue
      if (becomes.counted) leaveOut(tally, becomes.counted)
      if (!becomes.zone) hear(element)
      shapeAt.set(id, shapes.length)
      shapes.push(shapeOf(element, becomes, loose ? typed(element) : becomes.zone ? wordsOf(element.name) : (labels.get(id) ?? ''), groupOf(element)))
    } else if (BY_HAND.has(type)) leaveOut(tally, 'drawings')
    else if (type !== 'text') leaveOut(tally, 'notRead')
  }
  if (counts.shapes > most || counts.arrows > most) return { refused: { kind: 'tooMany', shapes: counts.shapes, connectors: counts.arrows, most } }

  const connectors = arrows.map((arrow) => connectorOf(arrow, (id) => shapeAt.get(id), labels.get(arrow.id as string), tally))
  return { placed: { shapes, connectors, centre: true }, tally, rough: counts.rough * 2 > counts.heard }
}
