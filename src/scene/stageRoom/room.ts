import { placeKey, placeRoom, PRESS_REACH, waitsForRest } from '../../stageRoom'
import type { Declared, Placed, ReadId, RoomAnswer, RoomBox, RoomInput, RoomPlaces, RoomPoint, RoomSize } from '../../stageRoom'
import { drawnFixed, standDrawn } from '../../stageRoom/drawn'
import type { DrawnSays } from '../../stageRoom/drawn'
import { invalidate } from '../bridge'
import { textBoxesOf } from '../factory/stageText'
import type { TextOwner } from '../factory/stageText'
import { pageNow, pointerNow, watchFixed } from './fixedOnPage'
import { FOLD_HOLDS_MS, placeFolding } from './fold'
import { sameData } from './sameData'

/**
 * THE STORE OF THE STAGE'S ROOM: what floats on the stage says here what it is, and ONE pass a frame gives
 * every such thing its place. The pass runs after the camera's step of the
 * frame and before every plate and mark (`ROOM_FRAME_PRIORITY`), so a place written to the page lands in the
 * same paint as the drawing under it. It builds the one function's input from what it was told, never from the
 * page: sizes, fixed boxes and the window are read OUTSIDE it (`fixedOnPage.ts`), and no thing's place is read
 * anywhere but as that thing's own last answer (`before`).
 */

/** After the camera (-0.5: `RIG_FRAME_PRIORITY` of stage/CameraRig.tsx) and before every plate and mark (0). */
export const ROOM_FRAME_PRIORITY = -0.25

/**
 * The scene's books the pass is told from (`setTextBoxes` of factory/stageText.ts): what stands on the selection
 * and is its own. Each is written AFTER the pass of its frame, so the pass reads them as the frame before left
 * them, and one more frame is asked for where one changed.
 * WHAT IS NAMED HERE NEVER READS THE ROOM (`noRing.test.ts`): else that frame would ask for the next, for ever.
 * THE NAME IN HAND IS HEARD WHERE IT IS DRAWN ('handAsDrawn'), never from the book 'hand': that one is the
 * names' first layout, and the second takes a name off a line as drawn (a name over its shape, said at its foot).
 */
export const ROOM_HEARS = ['here', 'handAsDrawn', 'breaks', 'starts'] as const satisfies readonly TextOwner[]
export type RoomHears = (typeof ROOM_HEARS)[number]

/** How many frames in a row the room asks for because a book changed and nothing else did. A third would be a ring: it is never asked. */
export const SETTLE_FRAMES = 2

/**
 * A press holds this long at the least (the time of a double press and a margin, so the second press finds what
 * the first found), and until the pointer has left the box the function keeps round it (`PRESS_REACH`): a hand
 * that has not moved is still on what it pressed.
 */
export const PRESS_HOLDS_MS = 700

/** What the pass is told of the stage: read from the page outside the pass, and from the app's state. */
export type RoomPage = Pick<RoomInput, 'stage' | 'free' | 'open' | 'fixed'>

/** The page as it was read last, with where the page's overlay stands from the stage's corner: a thing of the page is written in the overlay's pixels. */
export interface RoomRead extends RoomPage {
  overlay: RoomPoint
}

/** What the drawing says for this frame's camera: the selection as it stands, and what else is in sight. */
export type RoomScene = Pick<RoomInput, 'selection' | 'drawing'>

/** A declared thing is told its place the moment the pass has it, or by the next pass where a selection was made in that one and a thing stands otherwise for it; null where the function gave it none. */
export type Hears = (place: Placed | null, overlay: RoomPoint) => void

/** The last pass the page was told of, for whoever holds the room against the page (the table of tries, through `window.__app.stageRoom`). */
export interface RoomLast extends RoomAnswer {
  input: RoomInput
  fixed: RoomInput['fixed']
}

export interface RoomSources {
  /** The one function (`placeRoom` of src/stageRoom). */
  place: (input: RoomInput) => RoomAnswer
  /** The page as it was read last; null while there is no stage. Never a reading made in this call. */
  page: () => RoomRead | null
  /** One of the scene's books, as the last drawing left it: the same list until its boxes change. */
  book: (owner: RoomHears) => readonly RoomBox[]
  /** Where the pointer is over the stage, in the stage's pixels; null where it is elsewhere. */
  pointer: () => RoomPoint | null
  askFrame: () => void
  /** Starts the reading of the page, with a first reading now; answers how to stop it. Kept only while something is declared, by the page or by the drawing, or a reader of the page holds it (`Room.readsPage`). */
  watch: () => () => void
}

export interface Room {
  /**
   * A thing says what it is, or says it anew (its sizes changed). One thing for each key of a place (`placeKey`). Answers how to take it back.
   * `folded` is the size of its folded form, where it has one: it stands in it where it has no place at its own sizes (fold.ts).
   */
  declare: (thing: Declared, placed: Hears, folded?: RoomSize) => () => void
  /**
   * What the drawing draws of a read row says itself (a link's plates): in every pass, before anything is placed, the wish is asked for each drawn thing's key and home, each is
   * stood by the one rule of src/stageRoom/drawn.ts, and the function is handed them as this frame's fixed boxes of that row. One wish for a row. Answers how to take it back.
   */
  declareOnDrawing: (id: ReadId, wish: () => readonly DrawnSays[]) => () => void
  /** Where the last pass stood such a thing; null where it stood none of that key (no wish, or no reading of the page). */
  onDrawing: (id: ReadId, key: string) => Placed | null
  /** The drawing's one voice: who says the selection and what else is in sight, with this frame's camera. Answers how to take it back. */
  sceneSays: (say: () => RoomScene) => () => void
  /** Who says what is in sight while that voice is off the page (no bar over a selection): nothing in hand, every shape in sight. Answers how to take it back. */
  sightSays: (say: () => RoomScene) => () => void
  /** A press on the stage's canvas, in pixels of the stage. */
  pressedAt: (point: RoomPoint) => void
  /** A hand went down on a thing of the page that is not the drawing (a window's top, a bar): the room moves until it is let go. */
  heldOffCanvas: () => void
  /**
   * A reader of the page outside the room says that it reads what was read of it last (`RoomSources.page`): the
   * reading is kept until the reader takes that back, with nothing declared too. Nothing is placed for it and no
   * frame is asked for.
   */
  readsPage: () => () => void
  /** The pointer moved to this place of the stage (null: no stage is read): a press that is old enough ends once the hand has left it. */
  pointerMoved: (to: RoomPoint | null) => void
  /** The hand is let go at this place of the stage: where it rests after a frame dragged, the things of the selection made on the way must not arrive. */
  letGoAt: (point: RoomPoint | null) => void
  /** ONE pass: places every declared thing, where what the room is told has changed. A pass in which a selection is made tells no place, unless the page shows every thing there already: the next one does. */
  pass: () => void
  /** After a frame is drawn: one more is asked for where a book of `ROOM_HEARS` is no longer what the pass read. */
  settle: () => void
  last: () => RoomLast | null
}

const NOTHING_SELECTED: RoomScene = { selection: null, drawing: { names: [], shapes: [], middles: [] } }
const NO_IDS: readonly string[] = []
const NOTHING_DRAWN: RoomPlaces = new Map()

/** What the pass was told, but for the answer before and whether any of it is new. */
type Told = Omit<RoomInput, 'before' | 'moving'>

/** The folded size of each thing that has one, by the key of its place: a list, so that two passes' can be held against each other. */
type FoldSizes = ReadonlyArray<readonly [string, RoomSize]>

/** What of it no book of `ROOM_HEARS` says: where this changes, a frame the room asks for is no frame of a ring. */
function apartFromBooks(told: Told): unknown {
  const { selection, drawing, ...rest } = told
  return { ...rest, ids: selection?.ids ?? NO_IDS, shape: selection?.shape ?? null, shapes: drawing.shapes }
}

/** A place as the page is written from it: all of it but what the thing remembers so that it stays (`stood`), which names its own selection. */
function asWritten(place: Placed | undefined): unknown {
  if (!place) return null
  const { stood: _, ...written } = place
  return written
}

function frozen(answer: RoomAnswer): RoomAnswer {
  for (const place of answer.places.values()) Object.freeze(place)
  return Object.freeze(answer)
}

/** A room around one placing function and one reader of the page. The app has one (`room`, below). */
export function roomOf(sources: RoomSources): Room {
  /** What is declared, by the key of its place. */
  const declared = new Map<string, { thing: Declared; placed: Hears; folded: RoomSize | undefined }>()
  /** What the drawing declared, by its row: who says its things for this frame's camera. */
  const wishes = new Map<ReadId, () => readonly DrawnSays[]>()
  /** Where the last pass stood what the drawing declared, by the key of its place. */
  let drawn: RoomPlaces = NOTHING_DRAWN
  /** The last pass where the drawing alone has something declared: its plates on the page as read, nothing placed. */
  let drawnAlone: RoomLast | null = null
  let stopWatching: (() => void) | null = null
  /** How many readers of the page hold its reading (`readsPage`). */
  let readers = 0
  /** The selection's voice; null while it is off the page: `sight` speaks then. */
  let says: (() => RoomScene) | null = null
  let sight: () => RoomScene = () => NOTHING_SELECTED
  let pressed: RoomPoint | null = null
  /** The press is younger than `PRESS_HOLDS_MS`. */
  let pressIsYoung = false
  let pressAges: ReturnType<typeof setTimeout> | undefined
  let rested: RoomPoint | null = null
  /** The selection in hand was made while the hand that pressed is still down (a frame dragged): where it is let go is where it rests. */
  let madeInPress = false
  let handIsDown = false
  /** A hand is down off the canvas (a window is held, dragged or still): the room does not rest, and no sign is asked afresh, until it is let go. */
  let heldOff = false
  /** The selection `rested` was written for. */
  let madeFor: readonly string[] = NO_IDS
  let seen: { told: Told; overlay: RoomPoint; answer: RoomAnswer; input: RoomInput; folds: FoldSizes } | null = null
  /** Every place of the last pass: the function's with what stands on the drawing. One map, made in the pass. */
  let placed: RoomPlaces = NOTHING_DRAWN
  /** The books of `ROOM_HEARS` as the last pass found them. */
  let heard: ReadonlyArray<readonly RoomBox[]> | null = null
  let askedInARow = 0
  /** A thing was kept folded while the room was told anew, though it had a place whole: its form is chosen anew in a room at rest. */
  let foldHeld = false
  /** When the room was last told anew: it moves until it has been told nothing new for the hold, and a sign is asked afresh only in a room at rest. */
  let toldAt = 0
  let formWaits: ReturnType<typeof setTimeout> | undefined
  /**
   * The last pass told no place, because a selection was made in it: its marker then stands for the shape's name as that was drawn before the press, and takes its place for
   * good one drawing later, when the name in hand has stood. The next pass tells, so what stands at a new selection is drawn in one place. Until it
   * has told, the page shows what the pass before told: that pass is kept here, and `last` answers it.
   */
  let untold: { last: RoomLast | null } | null = null
  /** What the page shows: the places every declared thing was told last, and the overlay they were written in. Null until a pass has told. */
  let shown: { places: RoomPlaces; overlay: RoomPoint } | null = null

  /** A frame, where there is something to place. */
  const askFrame = (): void => {
    if (declared.size > 0) sources.askFrame()
  }

  const foldsHeldNoMore = (): void => {
    clearTimeout(formWaits)
    foldHeld = false
  }

  /** The folded size of each declared thing that has one, by the key of its place. */
  const foldsNow = (): FoldSizes => [...declared].flatMap(([key, { folded }]) => (folded ? [[key, folded] as const] : []))

  /** The function's answer, the things that have a folded form folded where they have no place whole (fold.ts). */
  const answerFor = (input: RoomInput, folds: FoldSizes, moving: boolean): RoomAnswer => {
    const { answer, held } = placeFolding(sources.place, input, new Map(folds), moving)
    foldsHeldNoMore()
    // A sign that kept its place while the room was told anew is asked afresh in a room at rest, as a fold's form is.
    foldHeld = held || waitsForRest(answer.places)
    // The form waits for a room at rest: a frame is asked for once nothing new has been told for the hold.
    if (foldHeld) formWaits = setTimeout(askFrame, FOLD_HOLDS_MS)
    return answer
  }

  /** The hand is still on what it pressed: inside the box the function keeps round the press. */
  const handOnPress = (hand: RoomPoint | null): boolean =>
    !!pressed && !!hand && Math.abs(hand.x - pressed.x) <= PRESS_REACH && Math.abs(hand.y - pressed.y) <= PRESS_REACH

  /** A thing has no place on the page: the press, or want of room, hid it. */
  const somethingIsHidden = (): boolean => !!seen && [...seen.answer.places.values()].some((place) => place.hidden)

  /**
   * The press ends once it is old enough AND the hand has left it. What stands does not move for that (the function's rule of
   * staying): the next selection may. What the press hid is asked afresh, so where the hand is at this moment is said:
   * it never comes back under the pointer. Where every thing stands nothing is said: a place under a resting hand is
   * NEVER, and the bar would leave the hand that came for one of its buttons.
   */
  const pressMayEnd = (hand: RoomPoint | null): void => {
    if (!pressed || pressIsYoung || handOnPress(hand)) return
    pressed = null
    if (hand && somethingIsHidden()) rested = hand
    askFrame()
  }

  /** The reading of the page ends once neither the page nor the drawing has anything declared and no reader of the page holds it. */
  const watchNoMore = (): void => {
    if (declared.size > 0 || wishes.size > 0 || readers > 0) return
    stopWatching?.()
    stopWatching = null
  }

  /**
   * THE FIRST STEP of a pass: every wish is asked once and its things are stood (src/stageRoom/drawn.ts). Answers the fixed boxes
   * the function is handed: the page's, with those things where they stand now in place of what the page read of their rows.
   */
  const standDrawing = (read: RoomRead): RoomInput['fixed'] => {
    if (wishes.size === 0) {
      drawn = NOTHING_DRAWN
      return read.fixed
    }
    const ofThePage = read.fixed.filter((one) => !wishes.has(one.id))
    const stood = new Map<string, Placed>()
    const fixed = [...ofThePage]
    for (const [id, wish] of wishes) {
      const places = standDrawn(id, wish(), { free: read.free, fixed: ofThePage })
      for (const [key, place] of places) stood.set(placeKey({ id, key }), Object.freeze(place))
      fixed.push(...drawnFixed(id, places.values()))
    }
    drawn = stood
    return fixed
  }

  /** The function's places with what stands on the drawing. */
  const withDrawn = (places: RoomPlaces): RoomPlaces => (drawn.size === 0 ? places : new Map([...places, ...drawn]))

  /** The newest pass, whether the page was told of it or not. */
  const newest = (): RoomLast | null => (seen ? { input: seen.input, places: placed, fit: seen.answer.fit, fixed: seen.input.fixed } : drawnAlone)

  /** Every declared thing hears its place: from here on the page shows the newest pass. */
  const tell = (places: RoomPlaces, overlay: RoomPoint): void => {
    untold = null
    shown = { places, overlay }
    for (const [key, entry] of declared) entry.placed(places.get(key) ?? null, overlay)
  }

  /** The page shows every declared thing just where these places have it: told now, nothing moves. */
  const standAsShown = (places: RoomPlaces, overlay: RoomPoint): boolean => {
    const page = shown
    return !!page && sameData(overlay, page.overlay) && [...declared.keys()].every((key) => sameData(asWritten(places.get(key)), asWritten(page.places.get(key))))
  }

  const pass = (): void => {
    if (declared.size === 0 && wishes.size === 0) return
    const read = sources.page()
    if (!read) {
      drawn = NOTHING_DRAWN
      drawnAlone = null
      return
    }
    const fixed = standDrawing(read)
    if (declared.size === 0) {
      const { overlay: _, ...page } = read
      drawnAlone = { input: { ...page, fixed, ...NOTHING_SELECTED, pressed: null, rested: null, things: [], before: null }, places: drawn, fit: read.free, fixed }
      return
    }
    heard = ROOM_HEARS.map(sources.book)
    const scene = (says ?? sight)()
    const ids = scene.selection?.ids ?? NO_IDS
    const selectionChanged = !sameData(ids, madeFor)
    const made = selectionChanged && ids.length > 0
    if (selectionChanged) {
      madeFor = ids
      madeInPress = handIsDown
      // Written ONCE as a selection is made where no press says where the hand is: by something other than a press, or by a
      // press the hand has left since (a frame dragged and let go, however quickly). Its things never arrive under a resting pointer.
      const hand = sources.pointer()
      rested = scene.selection && !handOnPress(hand) ? hand : null
    }
    const { overlay, ...page } = read
    const told: Told = { ...page, fixed, ...scene, pressed, rested, things: [...declared.values()].map((entry) => entry.thing) }
    // A press is told by the object it is: a second press on the same point is another press (the sentence of no room is said at each).
    const folds = foldsNow()
    const toldAnew = !seen || pressed !== seen.told.pressed || !sameData(told, seen.told) || !sameData(folds, seen.folds)
    if (toldAnew) toldAt = performance.now()
    // The room has rested since a thing was kept folded: its form is chosen anew.
    const choosesForm = foldHeld && !toldAnew
    if (seen && !toldAnew && !choosesForm && sameData(overlay, seen.overlay)) {
      placed = withDrawn(seen.answer.places)
      if (untold) tell(seen.answer.places, overlay)
      return
    }
    if (!seen || !sameData(apartFromBooks(told), apartFromBooks(seen.told))) askedInARow = 0
    const kept = seen && !toldAnew && !choosesForm ? seen : null
    const input: RoomInput = kept ? kept.input : { ...told, moving: toldAnew || heldOff || performance.now() - toldAt < FOLD_HOLDS_MS, before: seen?.answer.places ?? null }
    const answer = kept ? kept.answer : frozen(answerFor(input, folds, toldAnew))
    // A pass in which a selection is made tells no place (`untold`), but where the page shows every thing at this very place already: told in this drawing
    // nothing moves, and a thing that stays is not out of sight for one.
    const waits = made && !standAsShown(answer.places, overlay)
    // What the page goes on showing while this pass tells nothing: taken before the pass is written over it.
    if (waits) untold ??= { last: newest() }
    seen = { told, overlay, answer, input, folds }
    placed = withDrawn(answer.places)
    if (waits) askFrame()
    else tell(answer.places, overlay)
  }

  return {
    declare(thing, hears, folded) {
      const key = placeKey(thing)
      const known = declared.get(key)
      const entry = { thing, placed: hears, folded }
      declared.set(key, entry)
      stopWatching ??= sources.watch()
      if (!known || !sameData(known.thing, thing) || !sameData(known.folded, folded)) sources.askFrame()
      return () => {
        if (declared.get(key) !== entry) return
        declared.delete(key)
        if (declared.size === 0) {
          watchNoMore()
          seen = null
          untold = null
          shown = null
          heard = null
          foldsHeldNoMore()
          // Whatever comes back is placed anew, so where the hand rests is said anew too: the bar is off the page while a frame is
          // dragged, and a second frame over the same shapes, let go elsewhere, must not be held to where the first was let go.
          madeFor = NO_IDS
        }
        sources.askFrame()
      }
    },
    declareOnDrawing(id, wish) {
      wishes.set(id, wish)
      stopWatching ??= sources.watch()
      sources.askFrame()
      return () => {
        if (wishes.get(id) !== wish) return
        wishes.delete(id)
        // What it said stands no longer: the next pass hands the function the page's own boxes of that row.
        drawn = NOTHING_DRAWN
        drawnAlone = null
        watchNoMore()
        sources.askFrame()
      }
    },
    onDrawing: (id, key) => drawn.get(placeKey({ id, key })) ?? null,
    readsPage() {
      readers += 1
      stopWatching ??= sources.watch()
      let reads = true
      return () => {
        if (!reads) return
        reads = false
        readers -= 1
        watchNoMore()
      }
    },
    sceneSays(say) {
      says = say
      sources.askFrame()
      return () => {
        if (says === say) says = null
      }
    },
    sightSays(say) {
      sight = say
      sources.askFrame()
      return () => {
        if (sight === say) sight = () => NOTHING_SELECTED
      }
    },
    pressedAt(point) {
      pressed = point
      handIsDown = true
      heldOff = false
      madeInPress = false
      pressIsYoung = true
      clearTimeout(pressAges)
      pressAges = setTimeout(() => {
        pressIsYoung = false
        pressMayEnd(sources.pointer())
      }, PRESS_HOLDS_MS)
      askFrame()
    },
    heldOffCanvas() {
      heldOff = true
    },
    pointerMoved: pressMayEnd,
    letGoAt(point) {
      const restsElsewhere = handIsDown && madeInPress && madeFor.length > 0 && !!point && !handOnPress(point)
      handIsDown = false
      heldOff = false
      if (!restsElsewhere) return
      rested = point
      askFrame()
    },
    pass,
    settle() {
      if (!heard || declared.size === 0) return
      const found = heard
      if (ROOM_HEARS.every((owner, at) => sources.book(owner) === found[at])) {
        askedInARow = 0
        return
      }
      if (askedInARow >= SETTLE_FRAMES) return
      askedInARow += 1
      // A frame asked for from inside the after-frame pass is lost where the drawing was the last one asked for (scene/hereMarker/HereMarker.tsx).
      queueMicrotask(sources.askFrame)
    },
    last: () => (untold ? untold.last : newest()),
  }
}

/** The app's one room. */
export const room = roomOf({ place: placeRoom, page: pageNow, book: textBoxesOf, pointer: pointerNow, askFrame: invalidate, watch: watchFixed })

/** What the drawing draws of a read row says itself to the app's room (`Room.declareOnDrawing`). */
export const declareOnDrawing = room.declareOnDrawing
/** A reader of the page holds its reading in the app's room (`Room.readsPage`). */
export const readsPage = room.readsPage
/** Where the app's room stood such a thing in its last pass (`Room.onDrawing`). */
export const placedOnDrawing = room.onDrawing
