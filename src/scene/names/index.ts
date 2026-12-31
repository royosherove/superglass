import type { Camera, Object3D, Ray } from 'three'
import type { ID } from '../../model/types'
import { isNodeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { invalidate } from '../bridge'
import type { Box } from '../factory/plateLayout'
import type { NamePlace, Pt } from './nameRules'

/**
 * A shape's readable name: under the least size of read words a
 * shape's name is drawn once more at that size, facing the screen, where it has room. This file is what other
 * modules of the scene import: the small name that hands itself over, and where a readable name stands under
 * its shape, for what hangs under it. The rule is `nameRules.ts`; `ShapeNames.tsx`
 * lays the names out in the drawing.
 */

/** A shape's name as the drawing has it today: what steps back while its readable name shows. */
export interface SmallName {
  /** What the name is drawn from: its text, and the tag it stands on where it has one. */
  object: Object3D
  /** The size it is drawn at, in the drawing's units: its font's size, times its scale on a face. */
  drawnAt: number
  /** It lies flat, on its sheet or on its shape; false: it stands up and faces the camera. */
  lies: boolean
  /** The strength its painter last gave it: its shape's presence and emphasis and the dimming of its layer. */
  strength: number
  /** The share of that strength at which its words are painted, where its style says one (the title of a zone). Absent: the whole. */
  words?: number
  /** Its words lie beside a bar of a Sankey: whether the pen writes them, which the words of the bar were asked for. Absent: the name itself is asked. */
  besideByPen?: boolean
}

const small = new Map<ID, SmallName>()
/** The names of the shapes that "show only" has put out of sight, as each was drawn when it went. */
const outOfSight = new Map<ID, NameDrawn>()
/** Counts every name that came or went: whoever keeps a list made from them makes it again. */
let handed = 0

/**
 * A shape's small name hands itself over, by the shape's id. Answers the function that takes it back. With the
 * switch of this browser off (`useUI.names`, the command "Readable names") nothing registers: nothing of the
 * names is mounted, and the stage is what it was.
 */
export function registerSmallName(id: ID, name: SmallName): () => void {
  if (!useUI.getState().names) return () => undefined
  small.set(id, name)
  // With nothing out of sight nothing is kept; a shape that is back is asked by the name it has now.
  if (useUI.getState().shownNodeIds === null) outOfSight.clear()
  else outOfSight.delete(id)
  handed++
  invalidate()
  return () => {
    if (small.get(id) !== name) return
    small.delete(id)
    if (!isNodeShown(id)) outOfSight.set(id, { drawnAt: name.drawnAt, lies: name.lies })
    handed++
    invalidate()
  }
}

/** What the layout asks a name by: the size it is drawn at, and whether it lies flat. */
export type NameDrawn = Pick<SmallName, 'drawnAt' | 'lies'>

/** Counts the pictures that asked for the names of everything; 0 while none is being drawn. */
let pictures = 0
let forEverything = 0

/**
 * Said by a picture that keeps the frame of the whole diagram: while it is drawn the names are laid out as for
 * everything, the shapes that "show only" has put out of sight included, so that a name stands where the picture
 * of everything has it. Only the names of the shapes on the stage are drawn. Answers the function that takes it
 * back. With nothing out of sight nothing is said.
 */
export function layNamesAsForEverything(): () => void {
  if (useUI.getState().shownNodeIds === null) return () => undefined
  const picture = ++pictures
  forEverything = picture
  return () => {
    if (forEverything === picture) forEverything = 0
  }
}

/** The picture that the names are laid out as for everything for, by its number; 0 on a stage with no such picture. */
export function namesForEverything(): number {
  return forEverything
}

/** Counts the pictures that follow on none (`namesBegin`). */
let begun = 0

/**
 * Said before a picture of a recording that follows on no picture before it: the first of a video or of Play, and
 * one that a GIF learns its colours from. Its names stand as on a view at rest, each whole at once, and keep nothing
 * of where the last drawing had them, so two videos of one recording begin alike.
 */
export function namesBegin(): void {
  begun += 1
}

/** How often that was said: a drawing that finds another count than the last one begins. */
export function namesBegun(): number {
  return begun
}

/** Whether readable names of the stage are still on their way, as their last drawing said it. */
let arriving = false

/**
 * Said by the readable names as each drawing of the stage is laid out, and taken back as they are taken down:
 * whether they are still on their way (`namesArriving` of nameRules.ts). Whoever waits for the stage to arrive
 * reads it (src/export/arrived.ts).
 */
export function sayNamesArriving(are: boolean): void {
  arriving = are
}

/** True while readable names of the stage are still on their way. Never where there are none: with the switch of the names off nothing of them is waited for. */
export function namesStillArriving(): boolean {
  return arriving
}

/** When the opening of the names ends: after a time by the clock, or as whoever waits for the stage says it. */
let opening: 'byTheClock' | 'held' | 'over' = 'byTheClock'

/**
 * Said by a page that is there for one picture while anything of its stage is still on its way: until
 * `endNamesOpening` nothing is kept from one drawing to the next, however long that takes. By the clock the
 * names of a slow page would keep places that were laid out on a stage with half of its words.
 */
export function holdNamesOpening(): void {
  opening = 'held'
}

/**
 * Said by that page once nothing but the names is on its way: the next drawing at rest is the one whose places
 * the stage keeps, however short the opening was. Whoever says it asks for that drawing.
 */
export function endNamesOpening(): void {
  opening = 'over'
}

/** Whether nothing is kept in the drawing in hand because a page holds the opening (`holdNamesOpening`). */
export function namesOpeningHeld(): boolean {
  return opening === 'held'
}

/** Whether a drawing at rest is the last of the opening. `ranOut`: the time by the clock has passed, which counts where nobody has said more. */
export function namesOpeningOver(ranOut: boolean): boolean {
  return opening === 'byTheClock' ? ranOut : opening === 'over'
}

/** Whether the layout of the names counts a shape: it is on the stage, or the names are laid out as for everything. */
export function nameCounts(id: ID): boolean {
  return forEverything > 0 || isNodeShown(id)
}

/**
 * What the layout asks the name of a shape by. For a shape out of sight in a layout as for everything: its name
 * as it was drawn when the shape went. A shape that was never on the stage has none.
 */
export function nameAsDrawn(id: ID): NameDrawn | undefined {
  return small.get(id) ?? (forEverything > 0 ? outOfSight.get(id) : undefined)
}

/** The small name of a shape, where it has handed itself over. */
export function smallName(id: ID): SmallName | undefined {
  return small.get(id)
}

/** Every small name that has handed itself over. */
export function smallNames(): ReadonlyMap<ID, SmallName> {
  return small
}

/** Changes whenever a small name comes or goes. */
export function smallNamesEpoch(): number {
  return handed
}

let asked = false
let under: ReadonlyMap<ID, Box> = new Map()

/**
 * Where the readable name of a shape stands in the drawing in hand, when it stands under its shape: for what
 * hangs under a shape and should hang under its name (the line of the lens, the south connection dot). Pixels
 * of the stage, y down. Null for a shape whose readable name does not show or stands elsewhere.
 *
 * The first asking since the page loaded is noted: from then on a shape that wears a line may have its name
 * under it with the line under the name (the stack), which is right only where the line's layout asks here.
 */
export function readableNameBox(id: ID): Box | null {
  if (!asked) {
    asked = true
    invalidate()
  }
  return nameBoxUnder(id)
}

/** The same box for a reader that only looks (where a dialog may stand beside a shape): it asks nothing, so no stack is tried for it. */
export function nameBoxUnder(id: ID): Box | null {
  return under.get(id) ?? null
}

/** A readable name as the stage has it on its plate: the place beside its shape, its box in pixels of the stage (y down), and the size of its letters in pixels. */
export interface NameDrawnAt {
  place: NamePlace
  box: Box
  size: number
}

const noPlates = (): NameDrawnAt | null => null
let onPlate: (id: ID) => NameDrawnAt | null = noPlates

/** How high the letters of a shape's name are in the last drawing, in pixels of the stage: on the plate that it is read on, else where it lies. */
export interface NameHigh {
  id: ID
  high: number
  onPlate: boolean
}

const noneHigh = (): NameHigh[] => []
let high: () => NameHigh[] = noneHigh

/** Said by `ShapeNames.tsx` while it stands: where the plate of a shape's name is in the last drawing. Answers the function that takes it back. */
export function sayNamesOnPlates(find: typeof onPlate, all: typeof high = noneHigh): () => void {
  onPlate = find
  high = all
  return () => {
    if (onPlate === find) onPlate = noPlates
    if (high === all) high = noneHigh
  }
}

/** The plate that a shape's name is read on in the last drawing. Null where the name is read where it lies, or not at all. */
export function nameOnPlate(id: ID): NameDrawnAt | null {
  return onPlate(id)
}

/** How high every name of a shape is in the last drawing. None while names are not drawn so that they can be read. */
export const namesHigh = (): NameHigh[] => high()

const noneUnder = (): ID | null => null
let underPoint: (at: Pt, answers: (id: ID, came: boolean) => boolean) => ID | null = noneUnder

/** Said by `ShapeNames.tsx` while it stands: which plate of a name is drawn over a point of the stage. Answers the function that takes it back. */
export function sayNamesUnderPoint(find: typeof underPoint): () => void {
  underPoint = find
  return () => {
    if (underPoint === find) underPoint = noneUnder
  }
}

/**
 * The shape whose name is read on a plate at a point of the stage, in pixels from its top left corner, as the
 * last drawing has the plates. A plate whose shape `answers` says no to is passed by; `came` is true for a name
 * that came or moved there because its shape is pointed at or selected. Null where no plate is.
 */
export function nameUnderPoint(at: Pt, answers: (id: ID, came: boolean) => boolean): ID | null {
  return underPoint(at, answers)
}

/** What the plates of the names say to the handles of a selected shape and to its connection dots, which stand over them. A ray with no direction is asked where its beginning is seen. */
export interface NamesUnderHandles {
  /** The shape on the plate of whose name the ray lands, or null. */
  on(ray: Ray, camera: Camera): ID | null
  /** Whether the pointer still rests where a name was pressed: the next press there is that name's too, whatever has come up under the pointer since. */
  keepsPress(ray: Ray, camera: Camera): boolean
}

const NO_NAMES: NamesUnderHandles = { on: () => null, keepsPress: () => false }
let underHandles = NO_NAMES

/** Said by `platePress.ts` while the plates hear the pointer. Answers the function that takes it back. */
export function sayNamesUnderHandles(names: NamesUnderHandles): () => void {
  underHandles = names
  return () => {
    if (underHandles === names) underHandles = NO_NAMES
  }
}

export function namesUnderHandles(): NamesUnderHandles {
  return underHandles
}

/** True once `readableNameBox` has been asked: the stack is tried. */
export function stackAsked(): boolean {
  return asked
}

/** Said by `ShapeNames.tsx` as it lays a drawing out: the names that stand under their shapes. */
export function noteNamesUnder(boxes: ReadonlyMap<ID, Box>): void {
  under = boxes
}

/** What the names say of the lines of a drawing once the names stand (`placeLines` of linesAfter.ts). */
export interface LinesSaid {
  /** The shapes whose line waits: it has no room under its shape's name nor over its shape. */
  waiting: ReadonlySet<ID>
  /** The shapes whose line hangs over them for want of room under their name, each with the line's box. */
  over: ReadonlyMap<ID, Box>
  /** With "Numbers" chosen: where the lines hang that are drawn with nothing chosen too (the person's own numbers). Null under every other choice. */
  ofNothingChosen: readonly Box[] | null
}

/** With nothing chosen, and where no name is laid out: every line hangs by the lines' own rule. */
export const NOTHING_SAID: LinesSaid = { waiting: new Set(), over: new Map(), ofNothingChosen: null }

let said = NOTHING_SAID

/** Said by `ShapeNames.tsx` once the names of a drawing stand, before that drawing's lines are laid out. */
export function noteLines(now: LinesSaid): void {
  said = now
}

/**
 * True where a choice of "Shapes show" is on and a shape's line has no room among the names as they stand: the
 * line is not drawn until it has (the names first, the lines after). Never true of the line of a shape in a
 * person's hand.
 */
export function lineWaits(id: ID): boolean {
  return said.waiting.has(id)
}

/**
 * Where a shape's line hangs over the shape: with a choice of "Shapes show" on, a line that has no room under its
 * shape's name hangs there where that place is free. Null: it hangs under its shape.
 */
export function lineOverShape(id: ID): Box | null {
  return said.over.get(id) ?? null
}

/**
 * For a sign's words, which keep off the lines as they were last drawn (`WaitSigns.tsx`). With "Numbers" chosen
 * the stage stands as with nothing chosen and the numbers have the room that is left: the words keep off these
 * lines alone, and a line of numbers waits where a sign or its words stand (`placeLines`). Null: every line as
 * drawn counts, as under a choice that reads a run, where the line is what the choice is about.
 */
export function linesOfNothingChosen(): readonly Box[] | null {
  return said.ofNothingChosen
}
