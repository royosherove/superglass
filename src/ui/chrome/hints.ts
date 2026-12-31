import { nameInMarksWhole } from '../../api/labelSaid'
import { asideSaid } from '../../api/view'
import type { HomeLoopEnd, HomeLoopEndRefused, HomeLoopRefused } from '../../geometry/homeLoopLayout'
import type { ShapeKind } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { wordsAreAll } from '../../model/wordsAreAll'
import { DEFAULT_GESTURES } from '../../pointer/gestures'
import type { Gestures } from '../../pointer/gestures'
import { DEFAULT_SCROLL } from '../../pointer/scroll'
import type { Scroll } from '../../pointer/scroll'
import { boxAtRest, PAN_BY_DRAG, panWhileOrbiting, viewAtRest, whilePanning, zoomInSentence } from '../../pointer/words'
import type { LoopPointsCount } from '../../scene/handles/loopPoints'
import type { GestureKind, PlacingSpec, Tool, ViewMode } from '../../store/uiStore'
import type { GroupHeld } from '../groups/held'
import { cornerHeldSays, GROUP_AT_LEAST, oneOfGroupSays, wholeGroupSays } from '../groups/words'
import { cutSentence } from '../layers/layerMath'
import type { CutWords } from '../layers/layerMath'
import { NAME_ROOM_ALONE, shortName } from '../phases/words'

/**
 * The sentence at the left of the status bar: what the pointer and the modifier keys do right now.
 *
 * This is where the pointer map (ARCHITECTURE.md section 4.4) is documented for the person using the app, one
 * situation at a time. Pure, so the wording for every situation can be tested.
 *
 * In Basic the sentence is `contextHint`, as it always was. In the AI factory interface others have something
 * to say there too (the open view, a dock that has the keyboard, the live feed): `statusHint` says who speaks.
 */

export interface SelectionSummary {
  /** Number of selected shapes. */
  nodes: number
  /** Number of selected connectors. */
  edges: number
  /** The kind of the selected shape, when exactly one shape (and nothing else) is selected. */
  onlyKind?: ShapeKind
  /** True when every selected shape is locked (Edit > Lock), so dragging it does nothing. */
  locked?: boolean
  /** True when the selected shapes are at rest and a drag onto the sheet of a layer beside theirs would take them all to that layer (scene/layerAcross/besideAtRest.ts). */
  besideTakes?: boolean
  /** True when exactly one shape is selected and it has a diagram inside that can be opened from here. */
  hasDiagram?: boolean
  /** True when exactly one shape is selected and a double click on it gives its file back: a file shape that holds no diagram inside. */
  givesFile?: boolean
  /** True when exactly one shape is selected and it is a sticky note: a double click on it opens it as Markdown (ui/noteDoc). */
  stickyNote?: boolean
  /** What of a group the selection holds: a whole group, one shape of a group, or neither (null or absent). */
  group?: GroupHeld
}

/** How the options of the one selected shape or connector are opened, as every sentence of the line says it. */
const OPTIONS_BY_PRESS = 'Double-click or press Enter for its options'

/** What the rename's chord does for a connector: its label opens in place. Nothing where the command has no key. */
export function labelsConnector(rename: string | undefined): string {
  return rename ? `${rename} labels it.` : ''
}

export interface HintContext {
  tool: Tool
  gesture: GestureKind | null
  viewMode: ViewMode
  /** A label is being typed on the stage. */
  editing: boolean
  /** True while the field that is open types the amount of a band of a Sankey: a number on one line. */
  typingAmount?: boolean
  placing: PlacingSpec | null
  /**
   * The armed shape stays armed after it is dropped (ARCHITECTURE.md section 4.18: its tile was pressed with
   * Shift held, or its spec says so), so every click drops another until the tool is put down.
   */
  staysArmed?: boolean
  /**
   * The name of the shape that Enter joins the armed one to: in AI factory, with one shape selected (the rule
   * is `shapeToJoin` of commands/place.ts). Null or absent where Enter drops the armed shape on its own.
   */
  joinsAfter?: string | null
  selection: SelectionSummary
  /** The diagram has no shapes yet. */
  empty: boolean
  /** Name of the diagram inside a shape that is open on the stage; null or absent while the root diagram is. */
  inside?: string | null
  /**
   * "Show only" is on (ARCHITECTURE.md section 4.17): how many shapes are on the stage, out of how many the
   * diagram has. Null or absent while everything is shown.
   */
  showing?: { shown: number; total: number } | null
  /** The name of the layer that is moved across its plane by a drag of its name; absent while none is. */
  layerInHand?: string
  /** How many layers are ticked (ui/layers/ticks.ts); nought or absent while none is. */
  ticked?: number
  /** The names of the layers that are hidden on this page (`useUI.asideLayerIds`); empty or absent while none is. */
  aside?: readonly string[]
  /** The person hid one of those layers themselves: the sentence then does not say who hid them. */
  asideByPerson?: boolean
  /**
   * The cut stands (scene/stage/sheets/layerCut.ts): only one layer and the layers beneath it are on the stage,
   * for as long as that layer is held or because the cut is pinned. Null or absent while there is none.
   */
  cut?: CutWords | null
  /**
   * Which handle of a connector is in hand, while one is dragged: one of its two ends, or a bend of its route.
   * Both report their drag as a move, so the gesture alone does not say. `still`: a press on its line that
   * bends nothing and says why itself; the hands then do nothing that the bar could teach. Null or absent when
   * it is not known.
   */
  handle?: ConnectorHandle | null
  /**
   * While a corner of the frame of a group is dragged: `least` where its shapes have stopped at their least size,
   * `held` otherwise (`frameCorner` of scene/handles/handleStore.ts). The handle of the heights of several shapes
   * reports a resize too, so the gesture alone does not say. Null or absent while no such corner is dragged.
   */
  frameCorner?: 'held' | 'least' | null
  /** True while the side of a sheet in hand is pulled to where a drawing could not keep the sheet (scene/layerSize/sideBeyond.ts): the side waits there. */
  sideBeyond?: boolean
  /**
   * True while a square that sets the width of a picked loop is dragged (scene/handles/loopWidth.ts). It reports
   * a resize too, and the keys of a shape's resize do nothing for a loop.
   */
  loopWidth?: boolean
  /**
   * While the dot at the middle of a picked band of a Sankey is dragged (scene/handles/bandBow.ts): `held` is the
   * words of its plate where the band has stopped at a bound, null while it follows the hand. It reports a resize
   * too. Null or absent while no such dot is dragged.
   */
  bandBow?: { held: string | null } | null
  /** True where the picked loop is one that a hand can bend, in the 2D view (scene/handles/loopPoints.ts): the line of the loop says how. */
  loopBends?: boolean
  /** True while a point that bends a side of a picked loop is dragged (scene/handles/loopPoints.ts). It reports a move, as the handles of a connector do. */
  loopPoint?: boolean
  /** The points of the picked loop as the stage draws them, and which is in hand (scene/handles/loopPoints.ts): with one in hand the line says what the keys do to the point. */
  loopPoints?: LoopPointsCount | null
  /**
   * What letting go would do while a shape is carried to another layer in the 3D view (scene/layerCarry). A carry
   * reports its drag as a move too, and what Shift means in a move is not true of it. Null or absent at rest.
   */
  layerCarry?: string | null
  /**
   * What letting go would do while a dragged shape rests over another shape (scene/dropInto): it goes into the
   * diagram inside that shape, or why it does not. Null or absent otherwise.
   */
  dropInto?: string | null
  /**
   * What a drag over the floor of a layer is doing to the layer of its shapes (scene/layerAcross): they have joined
   * the layer beside, a held key keeps them, or the layer beside is locked. Null or absent otherwise.
   */
  layerAcross?: string | null
  /**
   * While a connection is drawn: whether the shape it starts from can be connected to itself (`takesLoop` of
   * scene/interaction/create.ts: a zone cannot). Absent while none is drawn: the Connect tool's hint then speaks
   * of the loop, as it does on every shape that takes one.
   */
  firstTakesLoop?: boolean
  /**
   * While a connector pulled out of a connection dot is over a zone that would take it: the name of that zone.
   * Absent over a shape, over empty space and while none is pulled.
   */
  pulledOntoZone?: string
  /**
   * The selection is being added to from the keyboard (`select.add`): the keys that walk from shape to shape
   * add the one they arrive at instead of replacing what is selected. It is a mode, so the bar must say so.
   */
  adding?: boolean
  /**
   * Keys as the registry prints them, for the hints that name a command's own key: `open` for "Open the
   * diagram inside", `add` for "Add to the selection", `rename` for "Rename" (Shift+Enter, never typed here: a
   * Mac's keyboard has no F2 in reach), `showAll` for "Show everything", `merge` for "Merge the ticked layers". Absent
   * when the command has no key right now: the clause is then left out.
   */
  commandKeys?: { open?: string; add?: string; rename?: string; showAll?: string; delete?: string; merge?: string }
  /**
   * The loop that is picked, by the names of its two shapes (empty for a shape without a name). Null or absent
   * while none is picked.
   */
  homeLoop?: { home: string; end: string } | null
  /**
   * While a loop is drawn out of a shape (a drag from a connection dot with the Mod key held at the press): the
   * name of that shape and, where the pointer is on a shape that the loop would run to, that shape's name with
   * why a release there makes no loop (`why`; null: the release makes it); and whether the pointer is over
   * empty space, where a release adds a shape (`overEmpty`). It is no sentence: `gestureHint` words it. Null or
   * absent while none is drawn out.
   * While an end of a picked loop is carried by its handle it is here too: `carried` says which end, `home` names
   * the shape at the end that stays, and `over` the shape under the pointer with why the end would not move there.
   */
  homeLoopDraft?: { home: string; over: { end: string; why: HomeLoopRefused | HomeLoopEndRefused | null } | null; overEmpty?: boolean; room?: { moves: number; held: boolean }; carried?: HomeLoopEnd } | null
  /**
   * The person's table of gestures (src/pointer/gestures.ts): which drag pans, orbits and selects with a box.
   * Absent: the defaults.
   */
  gestures?: Gestures
  /**
   * What a scroll on the diagram does (src/pointer/scroll.ts): the sentences that say how the view zooms follow it.
   * Absent: the default.
   */
  scroll?: Scroll
  /** The two held keys that a hint names, by their words on the keyboard in front of the person. */
  keys: KeyNames
}

/** The two kinds of handle a selected connector has. */
export type ConnectorHandle = 'end' | 'bend' | 'still'

export interface KeyNames {
  /** The key that means "Mod" in the chord syntax. */
  mod: string
  alt: string
  shift: string
}

/** The person's table of gestures as the context has it. */
function gesturesOf(ctx: HintContext): Gestures {
  return ctx.gestures ?? DEFAULT_GESTURES
}

/** What a scroll on the diagram does as the context has it. */
function scrollOf(ctx: HintContext): Scroll {
  return ctx.scroll ?? DEFAULT_SCROLL
}

/**
 * What a drag of a layer's name says while it moves the layer. Its first clause says that the same drag with
 * Shift raises the layer: the simple UI keeps that clause where its line is short of room, so it is short and
 * the layer's name comes after it. With the longest name the sentence is 120 letters at the most.
 */
function layerMoveSays(name: string, shift: string): string {
  return `Hold ${shift} and drag to raise; this drag moves ${nameInMarksWhole(shortName(name.trim(), NAME_ROOM_ALONE) || 'Unnamed layer')}. Esc puts it back.`
}

function gestureHint(gesture: GestureKind, ctx: HintContext, keys: KeyNames): string {
  const { nodes, edges, onlyKind, group } = ctx.selection
  switch (gesture) {
    case 'move':
      // The handle on an end of a picked loop reports its drag as a move, as the handle on the end of a connector does.
      if (ctx.homeLoopDraft?.carried) return carriedLoopEndHint(ctx.homeLoopDraft, ctx.homeLoopDraft.carried)
      if (ctx.loopPoint) return LOOP_POINT_DRAGGED
      if (ctx.layerCarry) return ctx.layerCarry
      if (ctx.dropInto) return ctx.dropInto
      if (ctx.layerAcross) return ctx.layerAcross
      // The handles of a connector (its ends and bends) report their drags as moves too. A shape is only ever
      // moved with a shape selected, so a move with nothing but connectors selected is one of those handles.
      if (nodes === 0 && edges > 0) {
        // A bend has nothing to do with where the connector attaches: it follows the pointer, on the grid.
        if (ctx.handle === 'bend') {
          return `Drag the bend to shape the connector's route. Hold ${keys.mod} to ignore the grid. Esc cancels.`
        }
        // An end is the one with rules to learn (section 4.14).
        if (ctx.handle === 'end') {
          return `Drag along a shape's edge to choose where the end attaches, or to its middle to attach automatically. Hold ${keys.mod} to place it freely. Esc cancels.`
        }
        // Which of the two is not known: say what each does rather than guess.
        return 'Drop an end on a shape to attach it there. Drag a bend to shape the route. Esc cancels.'
      }
      // A zone carries its contents, and Alt means something else for it (move the zone alone, not duplicate).
      if (onlyKind === 'zone') {
        return `The shapes inside the zone move with it. Hold ${keys.alt} to move the zone alone, Shift to stay on one axis.`
      }
      return `Hold Shift to stay on one axis, ${keys.alt} to duplicate, ${keys.mod} to move freely.`
    case 'marquee':
      return 'Drag across the shapes you want. Hold Shift to add them to the selection.'
    case 'connect':
      // The Connect tool only joins shapes that exist, and its gesture also covers the wait for a second click
      // (the button is up by then, so "release" alone would be wrong). A new shape on empty space, chosen from
      // the list of shapes, is what a drag from a connection dot gives. A second click on the shape the first
      // was on makes a loop, which nothing else on the stage says. A zone takes none: on one the hint promises none.
      if (ctx.tool === 'connect') return `Release on, or click, the shape to connect to.${ctx.firstTakesLoop === false ? '' : ' Click the same shape again to connect it to itself.'} Esc cancels.`
      // Over a zone a release connects to the zone, where over empty space it opens the list of shapes: the two
      // look alike under the pointer, so the line names what takes the connector.
      if (ctx.pulledOntoZone !== undefined) return `Release to connect to ${zoneSays(ctx.pulledOntoZone)}. Esc cancels.`
      // A drag from a dot is also how a loop is made, with the key held at the press: said here, where the dot is
      // in hand, in both views, on a zone as on any shape.
      return `Release on a shape to connect. Release on empty space to choose a shape to connect to. ${keys.mod} + drag a dot makes a loop.`
    case 'homeLoop': {
      // What a release would do where the pointer is: over empty space, over a shape that can be the end, and
      // over one that cannot, with the reason; before the first move and back on its own shape, what the drag
      // wants. This line says nothing after the release: a loop that is made is picked, and a new shape has its name open.
      // Once shapes under the new line have stepped aside, the line says what a release moves and which key
      // moves none; with that key held, that none moves.
      const draft = ctx.homeLoopDraft
      if (draft?.overEmpty) return 'Release on a shape to make the loop, or on empty space to add a shape with the loop to it. Esc cancels.'
      if (!draft?.over) return 'Release on a shape to make the loop. Esc cancels.'
      const { end, why } = draft.over
      if (why !== null) return `${homeLoopRefusalSays(why, draft.home, end)} Esc cancels.`
      if (draft.room?.held) return `Release to make the loop to ${loopShapeSays(end)}. No shape moves. Esc cancels.`
      if (draft.room) return `Release to make the loop to ${loopShapeSays(end)} and move ${shapesSay(draft.room.moves)} aside. Hold ${keys.alt} to move none. Esc cancels.`
      return `Release to make the loop to ${loopShapeSays(end)}. Esc cancels.`
    }
    case 'resize':
      if (ctx.loopWidth) return 'Drag towards the middle for a thinner loop, away from it for a rounder one. Esc cancels.'
      if (ctx.bandBow) return ctx.bandBow.held === null ? BAND_BENDS : `${ctx.bandBow.held}. ${BAND_PUT_BACK}`
      // A corner of the frame of a group: all its shapes by one factor, off the grid, in both views.
      if (ctx.frameCorner === 'least') return GROUP_AT_LEAST
      if (ctx.frameCorner === 'held') return cornerHeldSays(group?.kind === 'whole' ? group.shapes : nodes, keys.alt)
      // In the 3D view this may be the height handle, where only the grid modifier applies.
      if (ctx.viewMode === '3d') return `Drag to resize. Hold ${keys.mod} to ignore the grid. Esc cancels.`
      // A picture and an artwork shape keep their proportions by themselves; for them Shift is what lets them go.
      return `Hold Shift to ${onlyKind === 'image' || onlyKind === 'art' ? 'change' : 'keep'} its proportions, ${keys.alt} to resize from the centre, ${keys.mod} to ignore the grid.`
    case 'rotate':
      return 'It turns in 15° steps. Hold Shift to turn it freely. Esc cancels.'
    case 'lift':
      return `Drag up or down to lift it off its layer. Hold ${keys.mod} to ignore the grid. Esc cancels.`
    case 'layerRaise':
      return 'Drag up or down to raise the layer with the layers above it. Esc puts it back.'
    case 'layerMove':
      return layerMoveSays(ctx.layerInHand ?? '', keys.shift)
    case 'layerSize':
      if (ctx.sideBeyond) return 'The side waits here: a drawing keeps no sheet that large or that far out. Esc puts it back.'
      // The simple UI cuts a line that is short of room at its end: what the drag does and the way back come first.
      return `Drag to size this sheet; Esc puts it back. It stops at the shapes of its layer. Hold ${keys.mod} to ignore the grid.`
    case 'pan':
      // The Hand tool pans wherever the press lands and draws no box: there the sentence is whole.
      if (ctx.tool === 'hand') return PAN_BY_DRAG
      // The hand that wanted a box is told where the box is, as the view moves.
      return whilePanning(gesturesOf(ctx), keys.mod)
    case 'orbit':
      // The hand that knew this drag as the pan is told where the pan is.
      return `Drag to orbit around the diagram. ${panWhileOrbiting(gesturesOf(ctx), keys.mod)}`
  }
}

/** The longest diagram name the hint spells out in full: the way back must still fit on the line after it. */
const NAME_LIMIT = 40

/** The longest name of a shape the hint spells out in full while a shape is armed: the rest must fit after it. */
const JOINED_NAME_LIMIT = 24

/** The longest name of a shape the hint spells out in full where it names the two shapes of a loop. */
const LOOP_NAME_LIMIT = 24

/** The same where the line of a picked loop also says how to bend it: the whole line stays within 120 letters. */
const BENT_LOOP_NAME_LIMIT = 22

/** Said while the dot at the middle of a picked band of a Sankey is dragged: what the drag does and the way back; held at a bound, the words of its plate and the way back. */
const BAND_PUT_BACK = 'Esc puts it back.'
const BAND_BENDS = `Drag to bend the band. ${BAND_PUT_BACK}`

/** Said of a picked loop that a hand can bend, between its two shapes and the key that removes it. */
const LOOP_BENDS_BY_ITS_LINE = 'Drag its line to bend it.'

/** A name on one line, cut to `limit` characters with "…" as its last when it is longer. */
function shortened(name: string, limit: number): string {
  const flat = name.replace(/\s+/g, ' ').trim()
  return flat.length > limit ? `${flat.slice(0, limit - 1).trimEnd()}…` : flat
}

/** A shape of a loop as a sentence names it: its name in marks, cut where it is long; "a shape" where it has none. */
export function loopShapeSays(name: string, limit = LOOP_NAME_LIMIT): string {
  const short = shortened(name, limit)
  return short === '' ? 'a shape' : `"${short}"`
}

/** A zone as a sentence names it: as a shape of a loop is named, and "this zone" where it has no name. */
function zoneSays(name: string): string {
  return name.trim() === '' ? 'this zone' : loopShapeSays(name)
}

/**
 * Why no loop is made by hand from one shape to another, by the names of the two: the status line says it while
 * a loop is dragged over the shape, and the command that adds a loop says it where it adds none. Why an end of a
 * loop does not move to a shape is said here too, by the names of the two as they would be (`loopEndRefusalSays`).
 */
export function homeLoopRefusalSays(why: HomeLoopRefused | HomeLoopEndRefused, home: string, end: string): string {
  switch (why) {
    case 'otherEnd':
      return `The other end of the loop is on ${loopShapeSays(end)}.`
    case 'taken':
      return `There is already a loop from ${loopShapeSays(home)} to ${loopShapeSays(end)}.`
    case 'full': {
      const { loops: inADiagram, loopsInAll: inADocument } = LIMITS
      const count = (limit: number): string => limit.toLocaleString('en-US')
      return `No more loops fit: a diagram keeps ${count(inADiagram)} and a document ${count(inADocument)}.`
    }
    case 'inside':
      return `No loop between ${loopShapeSays(home)} and ${loopShapeSays(end)}: one is inside the other.`
    case 'onEachOther':
      return 'No room for a loop here: the two shapes lie on each other.'
    case 'noRoom':
      return `No room for a loop to ${loopShapeSays(end)}: it would overlap another loop.`
  }
}

/** Said while a point that bends a side of a picked loop is dragged. */
const LOOP_POINT_DRAGGED = 'Drag the point to bend this side. Back on the line, it is removed. Esc cancels.'

/**
 * Said while a point of the picked loop is in hand: what the keys do to the point. `remove` is the key that takes
 * it off, written out; empty where it has none. Tab is named where the loop wears `another` point to go to. No
 * shape is named, so the line is short whatever the names are.
 */
const loopPointInHandSays = (remove: string | undefined, another: boolean): string =>
  `The point is in hand. Arrow keys move it${remove ? `, ${remove} removes it` : ''}${another ? ', Tab goes to the next point' : ''}, Esc lets it go.`

/** So many shapes, as a sentence counts them. */
export const shapesSay = (count: number): string => (count === 1 ? '1 shape' : `${count} shapes`)

/**
 * The picked loop, said by its two shapes, with the key that removes it where Delete has one: `Loop from "Home"
 * to "East". Press ⌫ to remove it.` A shape without a name is "a shape". Where a hand can bend the loop, one
 * sentence between the two says how, and the names are cut a little shorter. With a point of the loop in hand the
 * line says what the keys do to that point. Null while no loop is picked. For the line a picked loop is a
 * selection: what speaks only with nothing selected is silent under it.
 */
function pickedLoopHint(ctx: HintContext): string | null {
  if (!ctx.homeLoop) return null
  if (ctx.loopPoints?.inHand) return loopPointInHandSays(ctx.commandKeys?.delete, ctx.loopPoints.of > 1)
  const limit = ctx.loopBends ? BENT_LOOP_NAME_LIMIT : LOOP_NAME_LIMIT
  const what = `Loop from ${loopShapeSays(ctx.homeLoop.home, limit)} to ${loopShapeSays(ctx.homeLoop.end, limit)}.${ctx.loopBends ? ` ${LOOP_BENDS_BY_ITS_LINE}` : ''}`
  return ctx.commandKeys?.delete ? `${what} Press ${ctx.commandKeys.delete} to remove it.` : what
}

/**
 * Why an end of a loop that is carried by its handle does not move to the shape under the pointer: the sentence of
 * a new loop between the two shapes as they would be. `stays` names the shape at the end that is not carried.
 */
export function loopEndRefusalSays(why: HomeLoopRefused | HomeLoopEndRefused, carried: HomeLoopEnd, stays: string, under: string): string {
  return carried === 'home' ? homeLoopRefusalSays(why, under, stays) : homeLoopRefusalSays(why, stays, under)
}

/** Said after the reason where an end of a loop was let go on a shape that cannot take it. */
export const LOOP_END_WENT_BACK = 'This end went back to where it was.'

/** Said once after an end of a loop moved: the shapes that the loop passed and passes no longer, by their names. */
export function loopPassesNoLongerSays(names: readonly string[]): string {
  return names.length === 1 ? `The loop no longer passes ${loopShapeSays(names[0])}.` : `The loop no longer passes ${names.length} shapes that it passed.`
}

/** What a release would do where the pointer is, while an end of a picked loop is carried by its handle. */
function carriedLoopEndHint(draft: NonNullable<HintContext['homeLoopDraft']>, carried: HomeLoopEnd): string {
  const does = carried === 'home' ? 'start' : 'end'
  if (!draft.over) return `Release on another shape to ${does} the loop there. Esc cancels.`
  const { end: under, why } = draft.over
  if (why === null) return `Release to ${does} the loop at ${loopShapeSays(under)}. Esc cancels.`
  return `${loopEndRefusalSays(why, carried, draft.home, under)} Esc cancels.`
}

/**
 * "Inside Checkout." for a diagram called Checkout. A new diagram is named after its shape ("Inside Checkout"),
 * and such a name already says it: it is not prefixed again. A name that ends its own sentence keeps its mark.
 */
function whereSentence(name: string): string {
  const short = shortened(name, NAME_LIMIT)
  const where = /^inside\b/i.test(short) ? short : `Inside ${short || 'this shape'}`
  return /[.!?…]$/.test(where) ? where : `${where}.`
}

/**
 * Nothing is selected and no tool is armed while the diagram inside a shape is open: say where that is and how
 * to get out again. This is the one moment Esc goes back; with anything selected it clears the selection first.
 */
function insideHint(name: string, empty: boolean): string {
  const where = whereSentence(name)
  if (empty) return `${where} Double-click anywhere to add a box, or press Esc to go back.`
  return `${where} Press Esc to go back.`
}

/**
 * "Show only" is on and nothing is selected: say what is on the stage and how to get the rest back. This comes
 * before "where you are" inside a shape's diagram, because here Esc brings the hidden shapes back first.
 */
function showingHint(showing: { shown: number; total: number }, showAll: string | undefined): string {
  const what = `Showing only ${showing.shown} of ${showing.total} ${showing.total === 1 ? 'shape' : 'shapes'}`
  return `${what}. Press ${showAll ? `Esc or ${showAll}` : 'Esc'} to show everything.`
}

/**
 * With nothing selected, the things that change what Esc does: "show only" held by a person, then a cut that is
 * pinned (Esc takes them away in that order), then the diagram inside a shape that is open. Null with a
 * selection, and when none is the case.
 */
function placeHint(ctx: HintContext): string | null {
  if (ctx.selection.nodes > 0 || ctx.selection.edges > 0) return null
  if (ctx.showing) return showingHint(ctx.showing, ctx.commandKeys?.showAll)
  if (ctx.aside && ctx.aside.length > 0) return asideSaid(ctx.aside, ctx.asideByPerson)
  if (ctx.cut) return cutSentence(ctx.cut)
  if (ctx.inside !== null && ctx.inside !== undefined) return insideHint(ctx.inside, ctx.empty)
  return null
}

/**
 * One locked shape, in two sentences: what it is, then how it is changed again. Locked means it is not moved,
 * resized, turned or deleted; its text can still be edited (section 4.2).
 */
export const LOCKED_SHAPE: readonly string[] = ['This shape is locked: it stays where it is.', 'Unlock it from the Edit menu to move or resize it.']

/**
 * One shape with a diagram inside, in two sentences: the way in, then its hands. The way in is the thing worth
 * saying: the chip on the shape says it too, but only while the pointer is on it. `open` is the key of the
 * command that opens the diagram, where it has one.
 */
export function holdsDiagram(open: string | undefined): readonly string[] {
  return [open ? `Press ${open} to open the diagram inside it.` : 'Open the diagram inside it from the View menu.', 'Drag to move it, press Enter for its options.']
}

/**
 * How the pointer takes what is selected to another layer in the 3D view: said at rest to one plain shape, to a
 * zone and to several shapes, which the same drag carries (scene/layerCarry). `what` is how the sentence before
 * it named them; where the sentence stands alone, a zone is named with its shapes.
 */
function toAnotherLayerSays(what: 'it' | 'them' | 'it and its shapes', shift: string): string {
  return `Hold ${shift} and drag up or down to move ${what} to another layer.`
}

/**
 * That a drag onto the sheet of the layer beside takes what is selected to that layer: the first sentence of the
 * line at rest in the 3D view, where the drag would (`SelectionSummary.besideTakes`). A plain drag: it names no
 * key. It is short and stands first because the foot line of the simple interface, where it is short of room,
 * keeps the first sentence of its words.
 */
function ontoTheSheetBesideSays(what: 'shape' | 'zone' | 'shapes'): string {
  if (what === 'zone') return 'Drag it onto the sheet beside and its shapes go with it.'
  return what === 'shape' ? 'Drag it onto the sheet beside to move it to that layer.' : 'Drag them to the sheet beside to move them to that layer.'
}

/** What a plain drag does with a zone and with several shapes: the first sentence of their lines where no drag takes them to a layer beside. */
const MOVES_ON_ITS_LAYER = { zone: 'Drag to move the zone and the shapes inside it.', shapes: 'Drag to move them together.' } as const

/** The line at rest in the 3D view of a selection with a layer beside: the drag onto that sheet, then the way by Shift. */
function withALayerBesideSays(what: 'shape' | 'zone' | 'shapes', shift: string): string {
  return `${ontoTheSheetBesideSays(what)} ${toAnotherLayerSays(what === 'shape' ? 'it' : 'them', shift)}`
}

/** The line at rest in the 3D view of a zone and of several shapes with no layer beside: the plain drag, then the way by Shift. */
function withNoLayerBesideSays(what: 'zone' | 'shapes', shift: string): string {
  return `${MOVES_ON_ITS_LAYER[what]} ${toAnotherLayerSays('them', shift)}`
}

/**
 * The one sentence that a line of a selection comes down to where a line has room for one (the foot line of the
 * simple interface, ui/lean/FootLine.tsx): for a selection at rest in the 3D view that a drag takes to another
 * layer, the drag onto the sheet beside where a layer stands beside, else the way by Shift. `line` is a line as
 * `selectionHint` writes it with these `keys`. Null for every other line: one plain shape with no layer beside
 * is told four things and keeps them.
 */
export function layerChangeInOneSentence(line: string, keys: KeyNames): string | null {
  for (const what of ['shape', 'zone', 'shapes'] as const) {
    if (line === withALayerBesideSays(what, keys.shift)) return ontoTheSheetBesideSays(what)
  }
  if (line === withNoLayerBesideSays('zone', keys.shift)) return toAnotherLayerSays('it and its shapes', keys.shift)
  return line === withNoLayerBesideSays('shapes', keys.shift) ? toAnotherLayerSays('them', keys.shift) : null
}

function selectionHint(ctx: HintContext, keys: KeyNames): string {
  const { nodes, edges, onlyKind, locked, group } = ctx.selection
  const in3d = ctx.viewMode === '3d'
  const beside = in3d && ctx.selection.besideTakes === true
  const pickedLoop = pickedLoopHint(ctx)
  if (pickedLoop !== null) return pickedLoop

  if (nodes === 0 && edges === 0) {
    const place = placeHint(ctx)
    if (place !== null) return place
    if (ctx.empty) return 'Double-click anywhere to add a box. Pick other shapes from the rail on the left.'
    if (in3d) return viewAtRest(gesturesOf(ctx), keys.mod, scrollOf(ctx))
    return `${boxAtRest(gesturesOf(ctx), keys.mod)} Double-click to add a box.`
  }

  if (nodes === 1 && edges === 0) {
    if (locked) return LOCKED_SHAPE.join(' ')
    if (onlyKind === 'zone') {
      if (beside) return withALayerBesideSays('zone', keys.shift)
      // In the 3D view the way to another layer is said where the flat view says the key that leaves the shapes behind: that key speaks as the drag begins, and the line has room for one of the two.
      return in3d ? withNoLayerBesideSays('zone', keys.shift) : `${MOVES_ON_ITS_LAYER.zone} Hold ${keys.alt} while dragging to move the zone alone.`
    }
    if (ctx.selection.hasDiagram) return holdsDiagram(ctx.commandKeys?.open).join(' ')
    // One shape of a group: that it is one of several, and how the whole group is selected again, is the thing to know, where the line would teach a plain shape.
    if (group?.kind === 'one') return oneOfGroupSays(group.shapes)
    // The line has room for two sentences beside the way to the layer beside: the upright arrow is on the stage and Enter answers as everywhere.
    if (beside) return withALayerBesideSays('shape', keys.shift)
    if (in3d) {
      return `Drag to move it on its layer. ${toAnotherLayerSays('it', keys.shift)} Drag the upright arrow to lift it. Press Enter for its options.`
    }
    const rename = ctx.commandKeys?.rename
    // A sticky note opens as Markdown at a double click, and the rename's chord types in it. The side dot is not said: with that chord written out the line has no room for it.
    if (ctx.selection.stickyNote) return `Drag to move it. Double-click to edit it as Markdown${rename ? `, ${rename} to type in it` : ''}, Enter for its options.`
    // A text and a note are their words: a double click types into them, where it opens every other shape's options.
    if (onlyKind !== undefined && wordsAreAll({ kind: onlyKind })) {
      return `Drag to move it. Double-click${rename ? ` or press ${rename}` : ''} to type in it, Enter for its options. Drag a side dot to connect it.`
    }
    // A file shape's double click gives its file back, as a double press on a file does anywhere: its options are on Enter.
    const press = ctx.selection.givesFile ? 'Double-click to get its file back, press Enter for its options' : OPTIONS_BY_PRESS
    return `Drag to move it. ${press}${rename ? `, ${rename} to rename it` : ''}. Drag a side dot to connect it.`
  }

  if (nodes === 0 && edges === 1) {
    // A connector follows a shape's rule: its options on a double click or Enter, its label in place on the rename's chord.
    const labels = labelsConnector(ctx.commandKeys?.rename)
    return `Drag an end along a shape's edge to choose where it attaches, or to its middle to attach automatically. ${OPTIONS_BY_PRESS}.${labels && ` ${labels}`}`
  }

  if (nodes === 0) return 'Restyle them together from the toolbar. Press Delete to remove them.'
  if (locked) return 'These shapes are locked. Unlock them from the Edit menu to change them.'
  if (group?.kind === 'whole') return wholeGroupSays(group.shapes, group.notSelected)
  if (beside) return withALayerBesideSays('shapes', keys.shift)
  return in3d ? withNoLayerBesideSays('shapes', keys.shift) : `${MOVES_ON_ITS_LAYER.shapes} Use the Arrange menu to line them up or space them evenly.`
}

/**
 * The selection is being added to from the keyboard (finding keyboard-6). Tab and the arrows do something else
 * for as long as this lasts, and only a message that is gone in a few seconds said so.
 */
function addingHint(ctx: HintContext, keys: KeyNames): string {
  const add = ctx.commandKeys?.add
  const keep = add ? `${add} keeps it` : 'Add to the selection keeps it'
  return `Adding to the selection. Tab or ${keys.alt}+arrows walk to another shape, ${keep}, Esc stops.`
}

/**
 * What the hands are doing, when they are doing something: a drag, typing a label, adding to the
 * selection, a tool that is armed. Null at rest (the Select tool, nothing in hand).
 */
function busyHint(ctx: HintContext, keys: KeyNames): string | null {
  // A layer is being held: the button is down, and what is on the stage is there for as long as it is.
  if (ctx.cut?.held) return cutSentence(ctx.cut)
  // A drag in progress wins: the modifiers that matter are the ones for that drag. A press that changes nothing is no drag.
  if (ctx.gesture && ctx.handle !== 'still') return gestureHint(ctx.gesture, ctx, keys)
  if (ctx.editing) return ctx.typingAmount ? 'Type the amount. Enter changes it, Escape leaves it as it was.' : 'Type the text. Enter finishes, Shift+Enter starts a new line.'
  if (ctx.adding && ctx.tool === 'select') return addingHint(ctx, keys)

  switch (ctx.tool) {
    case 'place':
      if (ctx.placing?.imageSrc) return 'Click to drop the image. Esc cancels.'
      // Armed to stay: Shift is not needed any more, and Esc is how it ends rather than a way to call it off.
      if (ctx.staysArmed) return 'Click to drop another. Esc when you are done.'
      // The next shape joins the one in hand: what Enter does here, and how to drop the shape on its own.
      if (ctx.joinsAfter) {
        return `Enter puts it after ${shortened(ctx.joinsAfter, JOINED_NAME_LIMIT)}, joined to it. Esc, then Enter, drops it on its own. A click drops it anywhere.`
      }
      // Enter drops it too, in the middle of the view: from the keyboard nothing else on screen says so.
      return 'Click, or press Enter, to drop the shape. Hold Shift to drop several. Esc cancels.'
    case 'connect':
      return `Drag from one shape to another, or click one and then the other. ${keys.mod} + drag makes a loop. Esc goes back to selecting.`
    case 'hand': {
      const zoom = zoomInSentence(scrollOf(ctx), keys.mod)
      return ctx.viewMode === '3d'
        ? `Drag to pan, ${keys.alt}-drag to orbit, ${zoom}.`
        : `Drag to pan. ${zoom.charAt(0).toUpperCase()}${zoom.slice(1)}.`
    }
    case 'select':
      return null
  }
}

/**
 * What the bar says in the 3D view while layers are ticked and the hands are free: that a right click on a tick
 * (the ticked name's own menu) merges them, and how many are ticked. Its first clause teaches the next step, the
 * merge or with one layer ticked the tick of a second: the simple UI keeps that clause where its line is short
 * of room, so it is short. Null in the flat view, where no name stands on the stage, while no layer is ticked,
 * and under a selection, which says its own: ticks may stand for long (they also dim the other layers).
 */
function tickedHint(ctx: HintContext, keys: KeyNames): string | null {
  const count = ctx.ticked ?? 0
  if (count === 0 || ctx.viewMode !== '3d') return null
  if (ctx.selection.nodes > 0 || ctx.selection.edges > 0) return null
  if (count === 1) return `${keys.mod}-click a name to tick it too; 1 layer is ticked. Right-click a tick to merge the ticked layers.`
  const byKey = ctx.commandKeys?.merge ? ` ${ctx.commandKeys.merge} merges them too.` : ''
  return `Right-click a tick to merge them; ${count} layers are ticked.${byKey} ${keys.mod}-click unticks a name.`
}

/** What the key of the list of commands does on an empty drawing: the head of the sentence of rest, and what the first hint of an empty plain diagram asks the interface in use. */
export const listKeyAdds = (list: string): string => `Press ${list} to add a shape by its name`

/**
 * Build's sentence of rest: how to start drawing, the keyboard's way first. `list` is the key of the list of
 * commands, where it has one.
 */
export function startsDrawing(list: string | undefined): string {
  return list ? `${listKeyAdds(list)}, or double-click the stage and type.` : 'Double-click to drop a shape and type, or pick a part on the left.'
}

/** What to tell the person right now, as one or two short sentences. */
export function contextHint(ctx: HintContext): string {
  return busyHint(ctx, ctx.keys) ?? tickedHint(ctx, ctx.keys) ?? selectionHint(ctx, ctx.keys)
}

/** Who has something to say in the status bar of the AI factory interface, beside the pointer and the keys. */
export interface HintVoices {
  /**
   * A sentence that stands in the hint's place for a few seconds because something happened once (the first
   * live event of a session, docs/design/ai-factory-spec.md, 2.10). Null or absent when there is none.
   */
  notice?: string | null
  /**
   * What the element that has the keyboard, or one it is inside, says its keys do (`data-status-hint`): a
   * view's dock, a list. Null or absent when the keyboard is nowhere that says.
   */
  focus?: string | null
  /**
   * What work waits for where the person is (`waitHint.ts`; docs/design/ai-factory-toc.md, T2.5 and T2.6): the
   * sentence of the selected shape that carries a sign, or of the step that rests in Build. Null or absent when
   * nothing waits there.
   */
  wait?: string | null
  /**
   * Where the one selected connector goes in or comes out of a diagram inside a shape, when an end of it says a
   * shape there (`src/ui/inside/insideHint.ts`). It speaks after the wait and never with it.
   */
  inside?: string | null
  /**
   * Why the one selected connector shows no bend point: the phase shown draws an end of it elsewhere, and the
   * sentence says where it is bent (`useBendsAsideVoice` of `src/ui/connectors/handling/shownBends.ts`). It
   * speaks in the place of the sentence that teaches the handles of a connector, in both interfaces.
   */
  bendsAside?: string | null
  /**
   * What a picked band, a picked bar or a whole picked Sankey carries (`sankeyPickNow` of ./sankeyPicked.ts): its
   * amounts. It speaks in the place of the sentence that teaches the hands of a shape or of a connector, in both
   * interfaces, after the wait, the bends and the ends of the connector.
   */
  sankey?: string | null
  /**
   * What a plate at the rim of an open diagram would do if it were let go now, while one is dragged
   * (`useRimDragHint` of `src/ui/inside/useInsideHint.ts`). It is what the hands are
   * doing, so it speaks with them, before a notice and before "Inside {diagram}".
   */
  drag?: string | null
  /**
   * What the connection dots of the shape under the pointer say (`useDotsWords` of src/scene/interaction; the
   * shape's card says it first): that zooming in brings those the shape holds back, and
   * in Build, where it offers them all, how a connector is pulled out of one. It is of
   * the stage at rest: with nothing selected it takes the place of the sentence of rest, the open view's
   * (`viewRests`) or the bar's own, and of nothing else. Null or absent where the pointer has rested on no such
   * shape. The one voice that Basic hears too, of held-back dots alone: one file draws the dots of both
   * interfaces.
   */
  dots?: string | null
  /**
   * How the values of a stop are found (`useWatchHint` of src/ui/runWatch): said only
   * while a run stands at a breakpoint's stop, and only until a person has seen them once. Of the stage at rest
   * as `dots` is, and after it: it takes the place of a sentence of rest alone.
   */
  watch?: string | null
  /**
   * That the run on the stage is of all phases at once (`useRunOfAllVoice` of src/ui/phases:
   * nothing of phases stands over the drawing outside the view Phases). It takes the place of nothing: it
   * is said before the open view's own sentence, and before what the keys do where the keyboard is, wherever
   * one of the two speaks; alone only where neither does and nothing is selected. Null or absent where no run
   * of such a drawing is on the stage.
   */
  phases?: string | null
  /** What the open view says a person can do next (`FactoryViewParts.hint`). Null or absent when it says nothing. */
  view?: string | null
  /**
   * True where `view` is the open view's sentence of rest and nothing more (Build's `startsDrawing`): the one
   * sentence of a view that the dots' voice takes the place of.
   */
  viewRests?: boolean
}

/** A voice's sentence on one line; null when it has nothing to say. */
function said(sentence: string | null | undefined): string | null {
  if (typeof sentence !== 'string') return null
  return sentence.replace(/\s+/g, ' ').trim() || null
}

/** A sentence with what the phases' voice says before it; null where the sentence has nothing to say. */
function afterPhases(phases: string | null, sentence: string | null): string | null {
  return phases !== null && sentence !== null ? `${phases} ${sentence}` : sentence
}

/**
 * The hint of the AI factory interface (docs/design/ai-factory-spec.md, 2.2): the first of these that has
 * something to say.
 *
 * 1. What the hands are doing: a drag, typing, adding to the selection, an armed tool; then what a
 *    plate at the rim of an open diagram would do if it were let go now, while one is dragged (`drag`).
 * 2. A notice that stands for a few seconds (live events, said once in a session).
 * 3. What work waits for at what is selected: the sentence of the selected shape that carries a sign, or of the
 *    selected connector that carries a tie, so that the keyboard has what the pointer has in the card on the
 *    stage. It is said also while the keyboard is in a view's dock: Observe opens with
 *    the keyboard in its dock, and a person who went to a shape from there (Alt+G) would read what Enter does
 *    on a row in place of what the shape waits for.
 * 4. What the keys do where the keyboard is (`data-status-hint`); then, in the 3D view while layers are ticked
 *    and nothing is selected, how many and how they are merged from the stage (`tickedHint`).
 * 5. The picked loop, by its two shapes. Else, with nothing selected: "show only" held by a person, then the
 *    diagram inside a shape that is open. Both change what Esc does, which the bar must not stop saying.
 * 6. What work waits for at the step that rests in Build, with nothing selected: the wait's own sentence.
 * 7. Why the one selected connector shows no bend point (`bendsAside`); then where it goes in or comes out of a
 *    diagram inside a shape (`inside`); then what a picked band, bar or whole Sankey carries (`sankey`).
 * 8. The open view's hint, with what a run on the stage is of said before it, as before 4 (`phases`); but where that is the view's sentence of rest (`viewRests`), first what 9 says.
 * 9. With nothing selected: what the connection dots of the shape under the pointer say (`dots`: that zooming
 *    in brings those it holds back; in Build, how a connector is pulled out of one); then, while a run stands
 *    at a stop, how the values of the stop are found (`watch`).
 * 10. The sentence the bar always had for the selection.
 *
 * Without voices it is `contextHint`. Basic hears four voices, `dots`, `drag`, `bendsAside` and `sankey`: its bar is `contextHint` wherever
 * every dot of the shape under the pointer is offered and nothing of a rim is in hand, and wherever something is selected
 * but such a connector or a part of a Sankey.
 */
export function statusHint(ctx: HintContext, voices: HintVoices = {}): string {
  const keys = ctx.keys
  // The wait's voice is the selection's own wherever something is selected (`waitVoice`), and the resting step's with nothing selected.
  const selected = ctx.selection.nodes > 0 || ctx.selection.edges > 0
  const phases = said(voices.phases)
  // The dots' voice is of the stage at rest: what the bar says of a selection stands.
  const dots = selected ? null : said(voices.dots)
  const watch = selected ? null : said(voices.watch)
  return (
    busyHint(ctx, keys) ??
    said(voices.drag) ??
    said(voices.notice) ??
    (selected ? said(voices.wait) : null) ??
    afterPhases(phases, said(voices.focus)) ??
    tickedHint(ctx, keys) ??
    pickedLoopHint(ctx) ??
    placeHint(ctx) ??
    said(voices.wait) ??
    said(voices.bendsAside) ??
    said(voices.inside) ??
    said(voices.sankey) ??
    (voices.viewRests ? (dots ?? watch) : null) ??
    afterPhases(phases, said(voices.view)) ??
    (selected ? null : phases) ??
    dots ??
    watch ??
    selectionHint(ctx, keys)
  )
}
