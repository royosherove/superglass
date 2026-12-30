import { isStickyNote } from './noteDoc'
import { isState } from './shapeState'
import { wasSort } from './shapeWas'
import type { ID, KindChoice, LaterShape, NodeItem, NodeRef, NodeStyle, ShapeKind, WasSort, Size3, StepLook, Vec2 } from './types'

/** The three colours of a shape that may differ. */
export const DIFFER_COLOURS = ['fill', 'stroke', 'textColor'] as const satisfies ReadonlyArray<keyof NodeStyle>
export type DifferColour = (typeof DIFFER_COLOURS)[number]

/**
 * WHAT OF A SHAPE MAY DIFFER, by the shape's own keys: its place, its name, its state, its size (each measure
 * alone or together) and its three colours (each alone or together). What is not said is what the shape has.
 */
export interface ShapeDiffers {
  position?: Vec2
  label?: string
  state?: string
  size?: Partial<Size3>
  style?: Partial<Pick<NodeStyle, DifferColour>>
}

/** Each thing that may differ, by one word: the place, the name, the state, the size and each colour. */
export const DIFFER_THINGS = ['position', 'label', 'state', 'size', ...DIFFER_COLOURS] as const
export type DifferThing = (typeof DIFFER_THINGS)[number]

/** What an entry of a shape's `later` may say beside its phase and its change of shape. */
export const LATER_LETS_IN: readonly DifferThing[] = ['position', 'label', 'size']

/** What an entry may say of a sticky note and of a zone: all of it but a name. */
const LATER_LETS_IN_BUT_A_NAME: readonly DifferThing[] = LATER_LETS_IN.filter((thing) => thing !== 'label')

/** True for a shape that is drawn as a zone, by its outline or as a ready-made shape. It is one in every phase and changes into nothing. */
export const isZone = (shape: Pick<NodeItem, 'kind'>): boolean => shape.kind === 'zone'

/**
 * What an entry of `later` may say of this shape, asked of the shape as the file has it. A sticky note has one
 * text in every phase: how that text is read and the pictures that it shows are worked out from it once. A zone
 * has one name in every phase: it stands and grows by phase, and is one zone throughout.
 */
export function laterLetsIn(shape: Pick<NodeItem, 'kind' | 'concept'>): readonly DifferThing[] {
  return isStickyNote(shape) || isZone(shape) ? LATER_LETS_IN_BUT_A_NAME : LATER_LETS_IN
}

/** What a look of a story step says of its shape: the name, the state and the fill colour. */
export const LOOK_LETS_IN: readonly DifferThing[] = ['label', 'state', 'fill']

/** A name that a look cannot say: one with no letter in it. Whoever reads, takes or writes a look asks here. */
export const emptyName = (name: string): boolean => name.trim() === ''

/** The key of a shape under which each thing is written. */
const KEY_OF: Record<DifferThing, keyof ShapeDiffers> = { position: 'position', label: 'label', state: 'state', size: 'size', fill: 'style', stroke: 'style', textColor: 'style' }

/** Every key that an entry of a shape's `later` may have. */
export const LATER_KEYS: readonly string[] = ['from', 'concept', 'was', 'kind', ...new Set(LATER_LETS_IN.map((thing) => KEY_OF[thing]))]

/** Reads one value: the value, or undefined for what is no such value. */
type Read<Value> = (value: unknown) => Value | undefined

/** How the value of each thing is read. Whoever holds the bounds of a shape's own fields hands them here. */
export interface DifferFields {
  /** An x or a z of a place. */
  place: Read<number>
  label: Read<string>
  size: Record<keyof Size3, Read<number>>
  colour: Read<string>
}

const finite: Read<number> = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined)
const words: Read<string> = (value) => (typeof value === 'string' ? value : undefined)

/** What memory may hold: any number that a file can hold, and any text. */
const HELD: DifferFields = { place: finite, label: words, size: { width: finite, depth: finite, height: finite }, colour: words }

/** A property of its own, of whatever is held: never one of the prototype chain. */
function own(held: unknown, key: string): unknown {
  return typeof held === 'object' && held !== null && Object.hasOwn(held, key) ? (held as Record<string, unknown>)[key] : undefined
}

/** What memory may hold of a look: as `HELD`, but an empty name is no name. */
const LOOK_HELD: DifferFields = { ...HELD, label: (value) => (typeof value === 'string' && !emptyName(value) ? value : undefined) }

const saysNothing = (said: object): boolean => Object.keys(said).length === 0

/**
 * THE ONE READER of what differs, from whatever is written or held: of `things`, each that is said and that
 * `as` takes, by the shape's own keys in one order, and each that is said and is no such value. A place stands
 * only whole, an x and a z; of a size and of the colours each stands alone. A state has one reader whoever
 * asks: it stands where a shape keeps it as it is written (`isState`). Total: it reads own keys alone and hands
 * back new objects.
 */
export function readDiffers(written: unknown, things: readonly DifferThing[], as: DifferFields): { differs: ShapeDiffers; fell: DifferThing[] } {
  const differs: ShapeDiffers = {}
  const fell: DifferThing[] = []
  const said = (thing: DifferThing): unknown => (things.includes(thing) ? own(written, KEY_OF[thing]) : undefined)

  const position = said('position')
  if (position !== undefined) {
    const [x, z] = [as.place(own(position, 'x')), as.place(own(position, 'z'))]
    if (x !== undefined && z !== undefined) differs.position = { x, z }
    else fell.push('position')
  }

  const label = said('label')
  if (label !== undefined) {
    const read = as.label(label)
    if (read !== undefined) differs.label = read
    else fell.push('label')
  }

  const state = said('state')
  if (state !== undefined) {
    if (isState(state)) differs.state = state
    else fell.push('state')
  }

  const size = said('size')
  if (size !== undefined) {
    const measures: Partial<Size3> = {}
    let whole = typeof size === 'object' && size !== null
    for (const key of Object.keys(as.size) as Array<keyof Size3>) {
      const value = own(size, key)
      if (value === undefined) continue
      const read = as.size[key](value)
      if (read !== undefined) measures[key] = read
      else whole = false
    }
    if (!saysNothing(measures)) differs.size = measures
    if (!whole) fell.push('size')
  }

  const colours: NonNullable<ShapeDiffers['style']> = {}
  for (const colour of DIFFER_COLOURS) {
    const value = own(said(colour), colour)
    if (value === undefined) continue
    const read = as.colour(value)
    if (read !== undefined) colours[colour] = read
    else fell.push(colour)
  }
  if (!saysNothing(colours)) differs.style = colours
  return { differs, fell }
}

/** What a door has read of an operation for each thing: a value, or null where the operation takes the thing back. */
export interface DiffersGiven {
  /** One of the two numbers of a place, or both. */
  position?: Partial<Vec2> | null
  label?: string | null
  state?: string | null
  size?: Partial<Size3> | null
  style?: { [Colour in DifferColour]?: string | null } | null
}

/**
 * THE READER FROM AN OPERATION: what differs, built from what a door has read by its own readers, and each
 * thing that the operation takes back by giving null. Of `things` alone. A place is made whole from where the
 * shape is drawn, since an operation may give one of its two numbers.
 */
export function differsGiven(given: DiffersGiven, things: readonly DifferThing[], drawn: Pick<NodeItem, 'position'>): { differs: ShapeDiffers; takenBack: DifferThing[] } {
  const { position, style } = given
  const isNull = (thing: DifferThing): boolean => (thing === 'position' || thing === 'label' || thing === 'state' || thing === 'size' ? given[thing] === null : style === null || style?.[thing] === null)
  const place = position && (position.x !== undefined || position.z !== undefined) ? { x: position.x ?? drawn.position.x, z: position.z ?? drawn.position.z } : undefined
  return { differs: readDiffers({ ...given, position: place }, things, HELD).differs, takenBack: things.filter(isNull) }
}

/** What a shape has of what may differ. */
type Differing = Pick<NodeItem, keyof ShapeDiffers>

/** `under` with `top` laid over it, key by key: of a size and of the colours what `top` does not say stays. */
function over<Under extends ShapeDiffers>(under: Under, top: ShapeDiffers): Under {
  const out = { ...under, ...top }
  if (under.size && top.size) out.size = { ...under.size, ...top.size }
  if (under.style && top.style) out.style = { ...under.style, ...top.style }
  return out
}

/** Takes out of `said` each value that is what `has` holds; answers how many went. */
function withoutSame<Part extends object>(said: Partial<Part> | undefined, has: Part): number {
  if (said === undefined) return 0
  let went = 0
  for (const key of Object.keys(said) as Array<keyof Part>) {
    if (said[key] !== has[key]) continue
    delete said[key]
    went++
  }
  return went
}

/** `said` without what the shape has already, and how many of its values went: those that the shape has and those that are no such value. */
export function differing(shape: Differing, said: ShapeDiffers): { differs: ShapeDiffers; went: number } {
  const { differs, fell } = readDiffers(said, DIFFER_THINGS, HELD)
  let went = fell.length
  const { position, label, state, size, style } = differs
  if (position && position.x === shape.position.x && position.z === shape.position.z) {
    delete differs.position
    went++
  }
  if (label !== undefined && label === shape.label) {
    delete differs.label
    went++
  }
  if (state !== undefined && state === shape.state) {
    delete differs.state
    went++
  }
  went += withoutSame(size, shape.size) + withoutSame(style, shape.style)
  if (size && saysNothing(size)) delete differs.size
  if (style && saysNothing(style)) delete differs.style
  return { differs, went }
}

/**
 * THE ONE FUNCTION THAT LAYS what differs on a shape: the shape itself, the same object, where nothing is said
 * or every value said is what the shape has already; else a copy with each said value laid, key by key. Pure
 * and total: the shape handed is never written, and what is no such value is passed over.
 */
export function withDiffers<Shape extends Differing>(shape: Shape, said: ShapeDiffers): Shape {
  const { differs } = differing(shape, said)
  return saysNothing(differs) ? shape : over(shape, differs)
}

/** The choice that makes a shape the sort that this one is: its ready-made shape, with what that was before a turn of notation, or its outline. */
export function madeAs({ concept, was, kind }: Pick<NodeItem, 'concept' | 'was' | 'kind'>): KindChoice {
  if (concept === undefined) return { kind }
  return was === undefined ? { concept } : { concept, was: wasSort(was) }
}

/** What an entry says that the shape was before a turn of notation. Undefined where it says nothing of it. */
function wasOf(entry: LaterShape): WasSort | undefined {
  const was = own(entry, 'was')
  if (typeof was === 'string') return was
  const kind = own(was, 'kind')
  return typeof kind === 'string' ? { kind: kind as ShapeKind } : undefined
}

/** The change of shape that an entry says: a ready-made shape or an outline. Undefined where it says none, or both. */
export function choiceOf(entry: LaterShape): KindChoice | undefined {
  const [concept, kind] = [own(entry, 'concept'), own(entry, 'kind')]
  if (concept !== undefined) {
    if (typeof concept !== 'string' || kind !== undefined) return undefined
    const was = wasOf(entry)
    return was === undefined ? { concept } : { concept, was }
  }
  return typeof kind === 'string' ? { kind: kind as ShapeKind } : undefined
}

/** The entry of a phase that says this change of shape and this of what differs, by its keys in one order. Undefined where that says nothing. */
export function laterEntry(from: ID, choice: KindChoice | undefined, differs: ShapeDiffers): LaterShape | undefined {
  return choice === undefined && saysNothing(differs) ? undefined : { from, ...choice, ...differs }
}

/** Two entries as one of the phase of `wins`, key by key: what both say is as `wins` says it. */
export function asOne(wins: LaterShape, loses: LaterShape): LaterShape {
  const differs = over(readDiffers(loses, DIFFER_THINGS, HELD).differs, readDiffers(wins, DIFFER_THINGS, HELD).differs)
  return laterEntry(wins.from, choiceOf(wins) ?? choiceOf(loses), differs) ?? wins
}

/** The values of `said` under the keys that `stands` holds too. Undefined where there is none. */
function saidByBoth<Part extends object>(said: Part | undefined, stands: Part | undefined): Partial<Part> | undefined {
  if (!said || !stands) return undefined
  const both = Object.fromEntries(Object.entries(said).filter(([key]) => Object.hasOwn(stands, key))) as Partial<Part>
  return saysNothing(both) ? undefined : both
}

/**
 * What of `second` is lost where two entries become one in which `first` stands (`asOne`): its change of shape
 * where `first` says one too, and each value of what differs that `first` says too. Undefined where nothing is.
 */
export function lostToFirst(first: LaterShape, second: LaterShape): LaterShape | undefined {
  const [stands, said] = [readDiffers(first, DIFFER_THINGS, HELD).differs, readDiffers(second, DIFFER_THINGS, HELD).differs]
  const lost: ShapeDiffers = {}
  if (stands.position && said.position) lost.position = said.position
  if (stands.label !== undefined && said.label !== undefined) lost.label = said.label
  if (stands.state !== undefined && said.state !== undefined) lost.state = said.state
  const [size, style] = [saidByBoth(said.size, stands.size), saidByBoth(said.style, stands.style)]
  if (size) lost.size = size
  if (style) lost.style = style
  return laterEntry(second.from, choiceOf(first) && choiceOf(second), lost)
}

/** The own keys of what an entry writes under `key` that are none of `known`. None where it writes no object there. */
function unknownInside(written: unknown, key: keyof ShapeDiffers, known: readonly string[]): string[] {
  const inside = own(written, key)
  return typeof inside === 'object' && inside !== null && !Array.isArray(inside) ? Object.keys(inside).filter((name) => !known.includes(name)) : []
}

/** The keys that nobody knows inside the place that an entry writes: each own key of it but its two numbers. None where it writes no place as an object. */
export function unknownInPlace(written: unknown): string[] {
  return unknownInside(written, 'position', ['x', 'z'])
}

/** The keys that nobody knows inside the size that an entry writes: each own key of it but its three measures. None where it writes no size as an object. */
export function unknownInSize(written: unknown): string[] {
  return unknownInside(written, 'size', Object.keys(HELD.size))
}

/** True for an entry that says where the shape stands, whatever memory holds as the entry. */
export function saysPlace(entry: unknown): boolean {
  return readDiffers(entry, ['position'], HELD).differs.position !== undefined
}

/** A place moved by a distance, each of its two numbers `within` of nought at the most: the room that a drawing has. */
export function placeMoved(at: Vec2, by: Vec2, within: number): Vec2 {
  const inRoom = (n: number): number => Math.max(-within, Math.min(within, n))
  return { x: inRoom(at.x + by.x), z: inRoom(at.z + by.z) }
}

/** These entries with every place that one says moved by a distance and kept `within` of nought (`placeMoved`). An entry that says no place is the same object. */
export function placesMoved(later: readonly LaterShape[], by: Vec2, within: number): LaterShape[] {
  return later.map((entry) => {
    const { position } = readDiffers(entry, ['position'], HELD).differs
    return position ? { ...entry, position: placeMoved(position, by, within) } : entry
  })
}

/** The entry that says the phase of what is held, its change of shape and these things of it. Undefined where it names no phase or would say nothing beside it. */
function entryOf(held: unknown, things: readonly DifferThing[]): LaterShape | undefined {
  const from = own(held, 'from')
  if (typeof from !== 'string') return undefined
  return laterEntry(from, choiceOf(held as LaterShape), readDiffers(held, things, HELD).differs)
}

/**
 * An entry as a file holds it: its phase, its change of shape and what `later` lets in, each only as a value
 * that a file can hold, by its keys in one order and by nothing else that is held there. Undefined where it
 * names no phase or would say nothing beside it.
 */
export function laterWritten(held: unknown): LaterShape | undefined {
  return entryOf(held, LATER_LETS_IN)
}

/** `laterWritten` with what an entry may say of this shape of the file (`laterLetsIn`): of a sticky note and of a zone no name. */
export function laterWrittenOf(shape: Pick<NodeItem, 'kind' | 'concept'>, held: unknown): LaterShape | undefined {
  return entryOf(held, laterLetsIn(shape))
}

/** What an entry lays on this shape of the file beside its change of shape: all that it says, and on a sticky note and on a zone all but a name (`laterLetsIn`). */
export function laysOn(shape: Pick<NodeItem, 'kind' | 'concept'>, entry: LaterShape): ShapeDiffers {
  if (laterLetsIn(shape).includes('label') || own(entry, 'label') === undefined) return entry
  const { label: _name, ...rest } = entry
  return rest
}

/**
 * A look of a story step as a file holds it: the shape that it names, then what a look lets in or `asDrawn`,
 * each only as a value that a file can hold, by its keys in one order and by nothing else that is held there,
 * and last `forThisStep` where an own key says true beside a name, a state or a colour. Undefined where it
 * names no shape, says nothing, or says `asDrawn` beside a name, a state or a colour.
 */
export function lookWritten(held: unknown): StepLook | undefined {
  const [node, diagram] = [own(held, 'node'), own(held, 'diagram')]
  if (typeof node !== 'string' || (diagram !== undefined && typeof diagram !== 'string')) return undefined
  const ref: NodeRef = diagram === undefined ? { node } : { node, diagram }
  const { differs } = readDiffers(held, LOOK_LETS_IN, LOOK_HELD)
  if (own(held, 'asDrawn') === true) return saysNothing(differs) ? { ...ref, asDrawn: true } : undefined
  if (saysNothing(differs)) return undefined
  return own(held, 'forThisStep') === true ? { ...ref, ...differs, forThisStep: true } : { ...ref, ...differs }
}
