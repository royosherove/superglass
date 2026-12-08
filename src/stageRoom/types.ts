import type { ReadId, RoomId } from './ranks.ts'

/**
 * THE REGISTRY OF THE STAGE'S ROOM: what a floating thing says of itself, what the one function is given and
 * what it answers. Every number is a pixel of the stage: from the canvas's
 * top left-hand corner, y down.
 */

export interface RoomSize {
  width: number
  height: number
}

export interface RoomPoint {
  x: number
  y: number
}

export interface RoomBox extends RoomPoint, RoomSize {}

/** What a floating thing is. A `fixed` bar of an edge is read, never moved, and so is never declared. */
export type RoomKind = 'fixed' | 'selection' | 'drawing' | 'sign' | 'message' | 'card'

/** How a thing may give way: along its edge or its anchor, to the other side, to its next size, or out of sight (and it says so). */
export type GiveWay = 'slide' | 'flip' | 'shrink' | 'hide'

export type RoomSide = 'above' | 'below' | 'left' | 'right'

/** What a thing stands at: the selection in hand, a box of the drawing, or an edge of the stage. */
export type RoomAnchor =
  | { at: 'selection' }
  | { at: 'box'; box: RoomBox }
  | { at: 'edge'; edge: RoomSide; along: 'start' | 'center' | 'end' }

/** What one floating thing says of itself. Written by the page's one hook or the scene's one function, by nothing else. */
export interface Declared {
  /** Its row of the list of who gives way: the rank is read there, never typed. */
  id: RoomId
  /** Which of its row's things it is, where a row has several at once (each link's plate): its place is kept under the id and this. */
  key?: string
  kind: Exclude<RoomKind, 'fixed'>
  /** Its sizes, the fullest first, the smallest last: measured before the pass, never in it. */
  sizes: readonly [RoomSize, ...RoomSize[]]
  /** Whether a fit keeps room for its fullest size while it shows a smaller one. Read only of a thing that is `fit: 'out'`. */
  keeps: 'largest' | 'asIs'
  /** The room a fit keeps beside it for a selection's pin, in px; 0 for none. Read only of a thing that is `fit: 'out'`. */
  pinRoom: number
  /**
   * Said by a thing that is `fit: 'out'`: the view still frames the drawing itself, and a fit keeps no room for
   * it; where every such thing says so the tools' band is not kept either: the fit is the free part. Left out:
   * its room is kept.
   */
  room?: 'none'
  anchor: RoomAnchor
  /** The sides of its anchor it may stand on, the wished one first; of a sign: the edges of the stage it may slide to, after its anchor's. */
  sides: readonly [RoomSide, ...RoomSide[]]
  /** How far from its anchor it stands. */
  gap: number
  /** The ways it may give way, in the order tried. */
  gives: readonly GiveWay[]
  pressable: boolean
  /** A fit frames the drawing clear of it (`out`), or it floats over the drawing (`over`). */
  fit: 'out' | 'over'
  /** The drawing's own words and plates keep off it, or pass under it. */
  names: 'keepOff' | 'pass'
}

/** A box read from the page where its own lines put it. */
export interface FixedBox {
  id: ReadId
  box: RoomBox
  pressable: boolean
  /** It has opacity, or an animation runs on it: a thing out of sight is kept off by nothing. */
  inSight: boolean
  fit: 'out' | 'over'
  names: 'keepOff' | 'pass'
}

/** The selection as the drawing has it. None of it is read from a placed thing. */
export interface RoomSelection {
  ids: readonly string[]
  /** The selection with its own furniture. */
  box: RoomBox
  /** The one selected shape itself; null for several, or for a connector. */
  shape: RoomBox | null
  /**
   * Each shape of a selection of several, as it is drawn: the tools of the selection lie on none of them while one
   * of their sizes has a place off them all. Left out for one shape, which is `shape`, and where no shape is selected.
   */
  several?: readonly RoomBox[]
  /** The name in hand, where it stands. */
  name: RoomBox | null
  marker: RoomBox | null
  pin: RoomBox | null
  /** Its handles, the marks of its breakpoints, its flags. */
  own: readonly RoomBox[]
  /** The shapes a selected connector runs between. */
  ends: readonly RoomBox[]
}

/** What the drawing shows beside the selection: a sent thing lies on these only where no place is free of them. */
export interface RoomDrawing {
  /** The names of the other shapes: given up first. */
  names: readonly RoomBox[]
  /** The bodies of the other shapes. */
  shapes: readonly RoomBox[]
  /** The middle of every other shape in sight: given up last. */
  middles: readonly RoomPoint[]
}

export interface RoomInput {
  stage: RoomSize
  /** What the bars along the edges leave of the stage. */
  free: RoomBox
  /** What stands open beside the stage: named by the sentence of no room. */
  open: { dock: boolean; sidePanel: boolean }
  fixed: readonly FixedBox[]
  selection: RoomSelection | null
  drawing: RoomDrawing
  /** A press on the canvas, while it holds. */
  pressed: RoomPoint | null
  /** Where the pointer was when this selection was made by something other than a press: written once for a selection. */
  rested: RoomPoint | null
  /** Every declared thing, in any order. */
  things: readonly Declared[]
  /** The last answer. A thing reads its own place of it and no other. */
  before: RoomPlaces | null
  /**
   * The room is told something new in this call (the view moves, a window is dragged, a selection is made or let
   * go, the stage changes size); left out: it rests. A sign keeps its place while the room moves and is asked
   * afresh once it rests.
   */
  moving?: boolean
}

/** What a thing did to stand where it stands: nothing (its first wish), sent elsewhere, sent and smaller, on its own shape (the one leave), hidden. */
export type Gave = '' | 'sent' | 'shrink' | 'onShape' | 'hide'

/** What a hidden thing says: what is open to close, and where the same tools still are. */
export interface RoomSaid {
  close: 'dock' | 'sidePanel' | 'window'
  also: 'sidePanel' | null
}

/**
 * What a placed thing remembers, so that it stays: for which selection and stage it chose, where its anchor's
 * near edge was when it took its side (`took`) and when it last moved (`anchor`).
 */
export interface RoomStood {
  ids: readonly string[]
  stage: RoomSize
  took: RoomPoint
  anchor: RoomPoint
  /** It chose a place clear of the other shapes' pictures, and keeps it only while it is clear of them. Not said of a place that crosses one, nor of a thing that is not asked for them. */
  clear?: true
  /**
   * Of a sign alone: the room has not rested since it took this place (`arrived`: it is still placed call by
   * call) or since it kept it while the room moved (`kept`). In the first call at rest it is asked afresh, once.
   * Left out: it stands.
   */
  unrested?: 'arrived' | 'kept'
  /**
   * Of a sign that keeps its place while the room moves: the read things that take a press and lie on it now.
   * The press there is theirs, and the page draws the sign beneath them. Left out: none does.
   */
  under?: readonly FixedBox[]
}

export interface Placed {
  box: RoomBox
  side: RoomSide | null
  /** Which of its sizes it stands in. */
  size: number
  gave: Gave
  hidden: boolean
  said: RoomSaid | null
  stood: RoomStood | null
}

/** Every place given, by the thing's id (`placeKey`: the id, with its own key where its row has several things). */
export type RoomPlaces = ReadonlyMap<string, Placed>

export interface RoomAnswer {
  places: RoomPlaces
  /** What a fit frames the drawing in. */
  fit: RoomBox
}
