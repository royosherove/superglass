import { CONNECTOR_DRAWN, drawnOf, NO_MARK_COLOUR, SHAPE_DRAWN, withoutDrawn } from '../model/drawn'
import type { DrawnNames } from '../model/drawn'
import type { ArchDocument, EdgeItem, ID, NodeItem } from '../model/types'
import { connectorTurned, mayBeOfTheLook, shapeTurned, tablesMayRead } from './palette'
import type { LookOf } from './palette'

/**
 * The hand wins over what a look kept. A look keeps beside a value what it was drawn as (./palette.ts), for "As
 * drawn" to give back. A value that anything else has changed since is no longer the look's: "As drawn" leaves it
 * as it was written, and one Undo brings back what stood.
 *
 * Every step of the store and every batch of operations passes here with the drawing at its start and at its
 * end, so no command, no panel and no operation knows what a look keeps. A step of the store that lays a look
 * says what the look found and what it left: everything else between the start and the end is a hand's. A batch
 * passes here before each look that it lays, and its hand begins again on what that look left (`standing`). So it
 * does, for one shape, on a shape that the batch laid into the look itself (a new shape, a shape that became
 * another sort): what the batch writes on that shape after it is a hand's (`BatchHand`).
 */

type Styled = { style: object }
type Content = Pick<ArchDocument, 'nodes' | 'edges'>
type Drawing = Content & Pick<ArchDocument, 'settings' | 'diagrams' | 'trail'>
type Values = Readonly<Record<string, unknown>>

/** What a step that lays a look says of it: the drawing as the look found it, and as the look left it. */
export interface LookLaid {
  before: Drawing
  after: Drawing
}

/**
 * A drawing as it stands, for a batch that goes on writing in it: every shape and connector as a copy. A batch
 * takes it where it lays a look, after `handWins` on what it wrote up to there, and what it writes from there on
 * is a hand's since that look. So a batch holds one such drawing, however many looks it lays.
 */
export function standing<D extends Drawing>(drawing: D): D {
  const copies = <T extends Styled>(items: Record<ID, T>): Record<ID, T> => Object.fromEntries(Object.entries(items).map(([id, one]) => [id, { ...one, style: { ...one.style } }]))
  const content = <C extends Content>(of: C): C => ({ ...of, nodes: copies(of.nodes), edges: copies(of.edges) })
  return { ...content(drawing), diagrams: drawing.diagrams && Object.fromEntries(Object.entries(drawing.diagrams).map(([id, sub]) => [id, content(sub)])) }
}

/**
 * The hand of a batch: the drawing where it began, and each shape that the batch laid into the look since, as it
 * was laid. A batch holds one copy of each such shape and nothing else of the drawing.
 */
export interface BatchHand {
  from: ArchDocument
  laid: Map<Content, Map<ID, NodeItem>>
}

export function batchHand(from: ArchDocument): BatchHand {
  return { from, laid: new Map() }
}

/** `node` of `content` stands as the batch laid it into the look of the drawing: the hand goes on from there. Nothing is held in no look. */
export function laidIntoLook(hand: BatchHand, content: Content, node: NodeItem, look: LookOf): void {
  if (look.palette === undefined) return
  const shapes = hand.laid.get(content) ?? new Map<ID, NodeItem>()
  hand.laid.set(content, shapes.set(node.id, { ...node, style: { ...node.style } }))
}

/** The hand begins again on the drawing as it stands: after a look that the batch laid. */
export function beginsAgain(hand: BatchHand, drawing: ArchDocument): void {
  hand.from = standing(drawing)
  hand.laid.clear()
}

/** Where the hand of a batch began, for `handWins`: with each shape that the batch laid into the look since, in its diagram of `now`. */
export function began(hand: BatchHand, now: ArchDocument): ArchDocument {
  const { from, laid } = hand
  if (laid.size === 0) return from
  const withLaid = <C extends Content>(was: C | undefined, content: Content): C | undefined => {
    const shapes = laid.get(content)
    return shapes ? ({ ...was, nodes: { ...was?.nodes, ...Object.fromEntries(shapes) }, edges: was?.edges ?? {} } as C) : was
  }
  const next: ArchDocument = { ...from, ...withLaid(from, now) }
  if (now.diagrams) next.diagrams = Object.fromEntries(Object.entries(now.diagrams).flatMap(([id, sub]) => [withLaid(from.diagrams?.[id], sub)].flatMap((one) => (one ? [[id, one]] : []))))
  if (now.trail && from.trail) next.trail = from.trail.map((frame, index) => (now.trail?.[index] ? (withLaid(frame, now.trail[index]) ?? frame) : frame))
  return next
}

/** A shape or a connector: the names that it is kept under, those that one of them can hold, how a look turns one alone, and whether two are of one sort. */
interface Sort<T> {
  drawn: DrawnNames
  held: (one: T) => DrawnNames
  turned: (one: T, from: LookOf, to: LookOf) => T
  same: (a: T, b: T) => boolean
}

const SHAPES: Sort<NodeItem> = { drawn: SHAPE_DRAWN, held: drawnOf, turned: shapeTurned, same: (a, b) => a.kind === b.kind && a.concept === b.concept }
const CONNECTORS: Sort<EdgeItem> = { drawn: CONNECTOR_DRAWN, held: () => CONNECTOR_DRAWN, turned: connectorTurned, same: () => true }

/** One turn of a look, for the items of one diagram. */
interface Turn<T> {
  before: Record<ID, T> | undefined
  after: Record<ID, T> | undefined
  from: LookOf
  to: LookOf
}

const styled = (item: Styled | undefined): item is Styled => typeof item?.style === 'object' && item.style !== null
const valueOf = (item: Styled, key: string): unknown => (item.style as Values)[key]

/**
 * `now` as a hand left it, keeping beside each value only what is true of it. `was` is the item before the hand,
 * undefined for one that the hand brought; `look` is what the drawing is in.
 * - In no look nothing is kept (a shape pasted from a drawing in a look).
 * - Nothing is kept under a name that its kind of shape cannot hold (a shape that became one that a shape theme draws).
 * - A value that the hand wrote is the hand's: what was kept beside it goes. Where the tables of a look would read
 *   the new value back as another, it is kept beside itself.
 * - A value that the hand left alone keeps what stood beside it while it may still be the look's. Where nothing
 *   stood beside it and the tables now read it another way (its fill is another), it is kept as it was read before.
 * - A shape that became another sort of shape is as its door laid it into the look (`shapeIntoLook` of
 *   ./palette.ts): like a shape that the hand brought, it keeps what stands beside a value that may be the look's.
 */
function byHand<T extends Styled>(was: T | undefined, now: T, look: LookOf, sort: Sort<T>): T {
  if (now === was || !styled(now)) return now
  const laid = (style: object): T => (style === now.style ? now : { ...now, style })
  if (look.palette === undefined) return laid(withoutDrawn(now.style, sort.drawn))
  const held = sort.held(now)
  const before = styled(was) && sort.same(was, now) ? was : undefined
  const names = Object.entries(sort.drawn)
  if (before && sort.held(before) === held && names.every(([field, name]) => valueOf(before, field) === valueOf(now, field) && valueOf(before, name) === valueOf(now, name))) return now
  const none: LookOf = { background: look.background }
  let readBefore: T | undefined
  let readNow: T | undefined
  const style: Record<string, unknown> = { ...now.style }
  for (const [field, name] of names) {
    const value = valueOf(now, field)
    let keep: unknown
    if (!(field in held)) keep = undefined
    else if (before && valueOf(before, field) !== value) keep = tablesMayRead(field, value) ? value : undefined
    else if (name in now.style) keep = mayBeOfTheLook(field, value, valueOf(now, name)) ? valueOf(now, name) : undefined
    else if (before) {
      readBefore ??= sort.turned(before, look, none)
      readNow ??= sort.turned(now, look, none)
      keep = valueOf(readBefore, field) === valueOf(readNow, field) ? undefined : (valueOf(readBefore, field) ?? NO_MARK_COLOUR)
    }
    if (keep === undefined) delete style[name]
    else style[name] = keep
  }
  return names.every(([, name]) => style[name] === valueOf(now, name)) ? now : { ...now, style }
}

/** `now`, which went on from `from`, as if it had gone on from `to`: every value that no hand wrote since, and what is kept. */
function goneOnFrom<T extends Styled>(now: T, from: T, to: T, drawn: DrawnNames): T {
  const style: Record<string, unknown> = { ...now.style }
  const take = (key: string): void => {
    if (key in to.style) style[key] = valueOf(to, key)
    else delete style[key]
  }
  for (const [field, name] of Object.entries(drawn)) {
    if (valueOf(now, field) === valueOf(from, field)) take(field)
    take(name)
  }
  return { ...now, style }
}

/**
 * One item at the end of a step: a hand up to each look that the step laid, the look, and a hand after it. Where
 * the hand before a look left something kept untrue, the look is laid on that one item again.
 */
function settled<T extends Styled>(was: T | undefined, now: T, id: ID, turns: readonly Turn<T>[], look: LookOf, sort: Sort<T>): T {
  let stood = was
  let moved: { from: T; to: T } | undefined
  const onMoved = (one: T): T => (moved ? goneOnFrom(one, moved.from, moved.to, sort.drawn) : one)
  for (const turn of turns) {
    const before = turn.before?.[id]
    const after = turn.after?.[id]
    if (!before || !after || after === before) continue
    const found = byHand(stood, onMoved(before), turn.from, sort)
    stood = found === before ? after : sort.turned(found, turn.from, turn.to)
    moved = stood === after ? undefined : { from: after, to: stood }
  }
  return byHand(stood, onMoved(now), look, sort)
}

/**
 * `end`, keeping beside each value only what still is true of it (`byHand` says what goes and what is kept).
 * `looks`: each look that the step laid, in their order. The same drawing where nothing changes.
 */
export function handWins(start: ArchDocument, end: ArchDocument, looks: readonly LookLaid[] = []): ArchDocument {
  if (end === start) return end
  const look = end.settings
  const each = <T extends Styled>(now: Record<ID, T>, was: Record<ID, T> | undefined, turns: readonly Turn<T>[], sort: Sort<T>): Record<ID, T> => {
    if (now === was) return now
    const laid = turns.filter((turn) => turn.after !== turn.before)
    let out: Record<ID, T> | undefined
    for (const [id, one] of Object.entries(now)) {
      const before = was?.[id]
      const next = one === before ? one : settled(before, one, id, laid, look, sort)
      if (next !== one) (out ??= { ...now })[id] = next
    }
    return out ?? now
  }
  const diagram = <T extends Content>(now: T, was: Content | undefined, of: (drawing: Drawing) => Content | undefined): T => {
    const turns = looks.map(({ before, after }) => ({ found: of(before), left: of(after), from: before.settings, to: after.settings }))
    const nodes = each(now.nodes, was?.nodes, turns.map(({ found, left, from, to }) => ({ before: found?.nodes, after: left?.nodes, from, to })), SHAPES)
    const edges = each(now.edges, was?.edges, turns.map(({ found, left, from, to }) => ({ before: found?.edges, after: left?.edges, from, to })), CONNECTORS)
    return nodes === now.nodes && edges === now.edges ? now : { ...now, nodes, edges }
  }
  let next = diagram(end, start, (drawing) => drawing)
  if (end.diagrams) {
    const diagrams = Object.fromEntries(Object.entries(end.diagrams).map(([id, sub]) => [id, diagram(sub, start.diagrams?.[id], (drawing) => drawing.diagrams?.[id])]))
    if (Object.entries(diagrams).some(([id, sub]) => sub !== end.diagrams?.[id])) next = { ...next, diagrams }
  }
  if (end.trail) {
    const trail = end.trail.map((frame, index) => diagram(frame, start.trail?.[index], (drawing) => drawing.trail?.[index]))
    if (trail.some((frame, index) => frame !== end.trail?.[index])) next = { ...next, trail }
  }
  return next
}
