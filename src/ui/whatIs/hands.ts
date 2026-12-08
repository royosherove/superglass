import { onCommandRan } from '../../commands/registry'
import type { ID } from '../../model/types'
import { refreshHoverSoon } from '../../scene/handles/hover'
import { useUI } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'
import { cardStaysMs } from '../settings/cardStayChoices'
import type { WhatIsItem } from './when'

/**
 * What a person's hands did last, as far as the card asks (./when.ts): three facts the store does not keep.
 * `letGoAt`: the shape under the pointer that the hand is not pointing at (or the connector, where the pointer
 * is on no shape: a connector is let go and kept away as a shape is). Either the hand did something else
 * there (a press, a release, a turn of the wheel, a key: `letGoOfPointed`), and no card comes until the hand has
 * taken the pointer off that shape; or the shape came under a pointer at rest (`lookAgainUnderPointer`), and
 * none comes until the hand moves. `walkedTo`: the one shape a walk by keys has just arrived at, until the next
 * key or a move of the pointer. `keptAt`: the shape or the connector whose card the pointer has gone onto, or
 * has left together with its item for less than the time the person chose (`cardStands`, `leftBoth`): a card
 * that has something to press is one a person can go into, and it never goes by itself while the pointer is on
 * it or on its item, nor while the hand is on its way to it (`onItsWay`). Beside the
 * three, the hand's last move (`handCameFrom`): a card that chooses its place by what lies ahead of the hand
 * asks it once, as it comes. The page is listened to only while somebody asks.
 */
export interface Hands {
  letGoAt: ID | null
  walkedTo: ID | null
  keptAt: WhatIsItem | null
}

const AT_REST: Hands = Object.freeze({ letGoAt: null, walkedTo: null, keptAt: null })

/** The commands that walk the shapes by keys: Tab, Shift+Tab, and Alt with an arrow (src/commands/defs/select.ts). */
const WALKS = /^select\.(next|previous|left|right|up|down)$/

/** What the scene says the pointer is on: a shape, else a connector. */
const pointedNow = (ui = useUI.getState()): ID | null => ui.hoveredNodeId ?? ui.hoveredEdgeId

/** True where the scene says the pointer is on `item`: on a connector only where it is on no shape. */
function pointsAt(ui: Pick<UIState, 'hoveredNodeId' | 'hoveredEdgeId'>, item: WhatIsItem): boolean {
  return 'node' in item ? ui.hoveredNodeId === item.node : ui.hoveredNodeId === null && ui.hoveredEdgeId === item.connector
}

let hands: Hands = AT_REST
/** The hand has moved the pointer, with no button down, since the scene's word about the pointer was last put in doubt. */
let movedFreely = false
/** The shape that is let go only came under a pointer at rest: the hand did nothing there, and its next move points at it. */
let cameUnder = false
/** The pointer's card that can be pressed, while it is on the page: the item it is for, and its element. */
let standing: { item: WhatIsItem; card: Element } | null = null
/** The pointer is inside that card. */
let inCard = false
/** The clock that runs while the pointer is on neither that card nor its item. */
let awayClock: number | undefined
/** While the pointer is on neither: how far from the card it was when it last came nearer to it or went further; null while it is on either. */
let farFromCard: number | null = null
/** How much nearer to the card a move must bring the pointer to be a hand on its way there: a hand at rest trembles by a pixel or two. */
const NEARER_PX = 2
/** The hand's last move that brought the pointer nearer to the card that is kept: when, by the page's clock, and how far from the card it then was. Null where no hand is on its way to one. */
let cameNearer: { at: number; far: number } | null = null
/** Where the hand last moved the pointer to, in pixels of the window; null until it has moved. */
let pointerAt: { x: number; y: number } | null = null
/** What the card watches moved on the screen under a pointer at rest, and the hand has not moved since. */
let carried = false
/** How far the pointer goes before the place it left counts as where the hand came from, in pixels of the window. */
const SOME_WAY = 24
/** A place the pointer left a moment ago, `SOME_WAY` or more behind where it is now; null until it has gone that far. */
let cameFrom: { x: number; y: number } | null = null
let stopWatching: (() => void) | null = null
const listeners = new Set<() => void>()

function say(next: Partial<Hands>): void {
  const now = { ...hands, ...next }
  if (now.letGoAt === hands.letGoAt && now.walkedTo === hands.walkedTo && now.keptAt === hands.keptAt) return
  hands = now
  for (const listener of listeners) listener()
}

/** The card that stands is kept, and no clock runs: its item counts as pointed at, wherever the scene says the pointer is. */
function keepCard(): void {
  window.clearTimeout(awayClock)
  farFromCard = null
  cameNearer = null
  if (standing) say({ keptAt: standing.item })
}

/** How far a place is from the card's box, in pixels of the window: no way where it is inside. */
function farFrom(card: Element, at: { x: number; y: number }): number {
  const box = card.getBoundingClientRect()
  return Math.hypot(Math.max(box.left - at.x, 0, at.x - box.right), Math.max(box.top - at.y, 0, at.y - box.bottom))
}

/**
 * The pointer is on neither the card nor its item (a card must not go by itself until the pointer has been
 * away from the shape and from the card for a time that a person can set). The card is
 * kept, and goes once the pointer has been away from both for as long as the person chose in Settings, counted
 * anew while the hand is on its way to the card (`onItsWay`); by no clock where they chose that it stays until
 * they move on. Coming back onto either forgets the clock (`keepCard`).
 */
function leftBoth(): void {
  keepCard()
  if (standing) farFromCard = pointerAt ? farFrom(standing.card, pointerAt) : Infinity
  const stays = cardStaysMs()
  if (stays !== null) awayClock = window.setTimeout(() => say(notKept()), stays)
}

/**
 * A hand on its way TO the card is not away from it (in 3D the card stands a hundred
 * pixels from its shape, and a person who shows a room where the pointer is going takes more than a second to
 * get there). Every move that brings the pointer nearer to the card than it was begins the time anew; a pointer
 * that rests, trembles or goes further from the card lets it run. A hand that has gone further from the card
 * than its last move nearer left it, by more than a tremble, has turned away: it is no longer on its way there.
 */
function onItsWay(at: { x: number; y: number }): void {
  if (farFromCard === null || !standing) return
  const far = farFrom(standing.card, at)
  if (far < farFromCard - NEARER_PX) {
    leftBoth()
    cameNearer = { at: performance.now(), far }
    return
  }
  farFromCard = Math.max(farFromCard, far)
  if (cameNearer && far > cameNearer.far + NEARER_PX) cameNearer = null
}

/**
 * A hand on its way to the kept card does not rest on what it crosses, nor on what lies under a pause on that
 * way (the card does not go unless the pointer has moved away from the shape and from the card for longer
 * than the time a person chose): a connector between the shape and its card lies under a slow
 * hand, and under a person's pause of half a second, for longer than a rest, and its card must not take the place
 * of the one the hand is going to. So for a hand on its way, another item's rest is over when the kept card would
 * go by its own clock (`leftBoth`): the time the person chose, counted from the hand's last move nearer to the
 * card. Answers how much of that is still ahead: no end where they chose that the card stays until they move on
 * (no pause gives it away); none where no hand is on its way (it turned away, went another way, or no card is
 * kept): the pointer then rests on what it lies on from its arrival there, as anywhere.
 */
export function restStillAhead(): number {
  if (cameNearer === null) return 0
  const stays = cardStaysMs()
  return stays === null ? Infinity : Math.max(0, cameNearer.at + stays - performance.now())
}

/** The facts that say no card is kept, for `say`. */
function notKept(): Pick<Hands, 'keptAt'> {
  window.clearTimeout(awayClock)
  farFromCard = null
  cameNearer = null
  return { keptAt: null }
}

/**
 * A press, a release or a turn of the wheel inside the card that can be pressed: the card answers it itself
 * (./WhatIsCard.tsx), so the hand did nothing else. A press presses what it is on. A turn of the wheel is handed
 * to the stage (./stageButtons.ts), and it is that turn, heard here as one elsewhere, that lets the card go: let
 * go at once, the card would have left the page before it heard the turn.
 */
function insideCard(event: Event): boolean {
  const answeredByTheCard = event.type.startsWith('pointer') || event.type === 'wheel'
  return answeredByTheCard && standing !== null && event.target instanceof Node && standing.card.contains(event.target)
}

/**
 * Lets go of the shape the pointer is on and of a card the pointer has gone onto: the card goes, and no card
 * comes there until the hand has taken the pointer off that shape. Heard of the page at a press, a release, a
 * turn of the wheel and a key (`heard`); said by the card itself when a press on it was the stage's (a right
 * click, a left press on its plate), which no listener of the page can tell from a press that presses the card.
 */
export function letGoOfPointed(): void {
  movedFreely = false
  cameUnder = false
  say({ letGoAt: pointedNow() ?? hands.letGoAt, walkedTo: null, ...notKept() })
}

function heard(event: Event): void {
  if (!insideCard(event)) letGoOfPointed()
}

/**
 * The scene says what the pointer is on only when the hand moves it, and no event of the page says that
 * something else has moved the drawing under a pointer at rest: the app's own camera (a story that closes in on
 * each step, a presentation that keeps the step in view), a zoom, a change of the drawing. Whoever knows that
 * what the scene said may be old tells it here (./WhatIsCard.tsx, which sees the frames), and the scene is asked
 * to look again where the pointer rests: its own look for a pointer at rest (`refreshHoverSoon`), so a shape, a
 * zone and whatever stands in front are found exactly as at a move of the hand. The hand did not move: a shape
 * that was carried away is no longer pointed at, so its card goes or never comes, and whatever the look finds
 * under the pointer in its place is let go by the hover's listener (`watch`) until the hand moves. A card the
 * pointer has gone onto goes as well: the shape it speaks of no longer stands where the card was put.
 */
export function lookAgainUnderPointer(): void {
  movedFreely = false
  say(notKept())
  refreshHoverSoon()
}

/**
 * What the card watches moved on the screen while the pointer rested (./WhatIsCard.tsx, which sees the frames):
 * the scene looks again, and an item it then finds gone from under the pointer was carried away by the camera,
 * not left by the hand: its card is not kept for the person's time over a place where the item no longer is.
 * Told apart from every other doubt of the scene's word, which a hand that jumps from the item onto the card
 * may follow before its move is heard here.
 */
export function movedUnderPointer(): void {
  carried = true
  lookAgainUnderPointer()
}

/**
 * The pointer has rested on another item that has a card (./WhatIsCard.tsx counts the rest, by `restStillAhead`): the card that is
 * kept gives way to that item's at once, so that a long keeping never makes the page feel stuck. Not while the
 * pointer is inside the kept card: what lies under a card is not pointed at.
 */
export function restedElsewhere(): void {
  if (!inCard) say(notKept())
}

/**
 * Says that the pointer's card stands on the page and can be pressed. From then the pointer may go onto it: the
 * card is kept while the pointer is inside it or on its item, and once the pointer has left both for as long as
 * the person chose (`leftBoth`). `item` is told by identity: the same object for as long as the card stands.
 * Answers the function that says the card has gone.
 */
export function cardStands(item: WhatIsItem, card: HTMLElement): () => void {
  const entered = (): void => {
    inCard = true
    keepCard()
  }
  const left = (): void => {
    inCard = false
    // Off the card and onto its item, the pointer is still on one of the two: no clock runs.
    if (!pointsAt(useUI.getState(), item)) leftBoth()
  }
  standing = { item, card }
  card.addEventListener('pointerenter', entered)
  card.addEventListener('pointerleave', left)
  return () => {
    card.removeEventListener('pointerenter', entered)
    card.removeEventListener('pointerleave', left)
    if (standing?.card !== card) return
    standing = null
    inCard = false
    say(notKept())
  }
}

function watch(): () => void {
  /** The last place noted on the hand's way: one every `SOME_WAY`. */
  let passed: { x: number; y: number } | null = null
  const moved = (event: PointerEvent): void => {
    // A page that changes under a pointer at rest sends a move to the place the pointer is at already: the hand
    // did not move. A move to any other place is the hand's, were it one pixel away.
    if (pointerAt && pointerAt.x === event.clientX && pointerAt.y === event.clientY) return
    const pointer = { x: event.clientX, y: event.clientY }
    pointerAt = pointer
    carried = false
    onItsWay(pointer)
    // The place noted before this one is where the hand came from: the last small moves of a hand that slows down say no side.
    if (!passed) passed = pointer
    else if (Math.hypot(pointer.x - passed.x, pointer.y - passed.y) >= SOME_WAY) {
      cameFrom = passed
      passed = pointer
    }
    // A move with a button down is a drag: what it ends on was not pointed at.
    const free = event.buttons === 0
    if (free) movedFreely = true
    // The hand points again: at a shape that only came under the pointer, and once the shape it let go of is
    // no longer under the pointer (the camera carried it away).
    const pointsAgain = free && (cameUnder || pointedNow() !== hands.letGoAt)
    say(pointsAgain ? { letGoAt: null, walkedTo: null } : { walkedTo: null })
  }
  // Heard after the key that ran the command, which let go of everything: the walk is what is left.
  const walked = (command: string): void => {
    if (!WALKS.test(command)) return
    const { nodeIds, edgeIds } = useUI.getState().selection
    say({ walkedTo: nodeIds.length === 1 && edgeIds.length === 0 ? nodeIds[0] : null })
  }
  const stopHover = useUI.subscribe((ui, was) => {
    const on = pointedNow(ui)
    if (on === pointedNow(was)) return
    if (standing && !inCard) {
      // The pointer left the item of a card that can be pressed: it is on neither. Where the camera carried the item from under a pointer
      // at rest (`movedUnderPointer`), the card is not kept over a place where its item no longer is. Back on the item of a card that is
      // kept, the pointer is on one of the two again.
      const leftItem = pointsAt(was, standing.item)
      if (leftItem && carried) say(notKept())
      else if (leftItem) leftBoth()
      else if (hands.keptAt === standing.item && pointsAt(ui, standing.item)) keepCard()
    }
    if (on === hands.letGoAt) return
    // The hand took the pointer elsewhere: the next shape it rests on is pointed at. Else the shape came under
    // a pointer at rest (the scene looked again there, a zoom or a drop brought it): it is let go as well.
    if (movedFreely) say({ letGoAt: null })
    else if (on !== null) {
      cameUnder = true
      say({ letGoAt: on })
    }
  })
  const stopWalks = onCommandRan(walked)
  window.addEventListener('keydown', heard, true)
  window.addEventListener('pointerdown', heard, true)
  window.addEventListener('pointerup', heard, true)
  window.addEventListener('wheel', heard, { capture: true, passive: true })
  window.addEventListener('pointermove', moved, { capture: true, passive: true })
  return () => {
    stopHover()
    stopWalks()
    window.removeEventListener('keydown', heard, true)
    window.removeEventListener('pointerdown', heard, true)
    window.removeEventListener('pointerup', heard, true)
    window.removeEventListener('wheel', heard, { capture: true })
    window.removeEventListener('pointermove', moved, { capture: true })
    window.clearTimeout(awayClock)
    hands = AT_REST
    movedFreely = false
    cameUnder = false
    cameFrom = null
    pointerAt = null
    farFromCard = null
    cameNearer = null
    carried = false
  }
}

/** Tells `listener` whenever one of the facts changes. Answers the function that stops telling. */
export function onHands(listener: () => void): () => void {
  listeners.add(listener)
  stopWatching ??= watch()
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    stopWatching?.()
    stopWatching = null
  }
}

/** The facts as they stand. */
export function handsNow(): Hands {
  return hands
}

/** Where the pointer was a moment before it came to where it is, in pixels of the window: the side the hand came from. Null where it has gone no way yet. */
export function handCameFrom(): { x: number; y: number } | null {
  return cameFrom
}
