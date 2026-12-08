import { neighboursOf } from '../../model/neighbours'
import type { ID } from '../../model/types'
import { sayPeeked, sayViewOut, viewIsOut } from '../../peek/peeked'
import { asleep, step, wakesAt } from '../../peek/rule'
import type { Ask, Peek, PeekEvent, Place, Point } from '../../peek/rule'
import { bridge } from '../../scene/bridge'
import { pointOut } from '../../scene/hereMarker/pointOut'
import { freeBeside } from '../../scene/stage/freeNow'
import { prefersReducedMotion } from '../../scene/stage/sheets/pulse'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useTutorial } from '../../tutorials/store'
import { useStory } from '../factory/story/store'
import { frameWithSurroundings } from '../find/surroundings'
import { boxesOverlap } from '../kit/placement'
import { shapeOnScreen, stageOnScreen } from '../whatIs/onStage'
import { within } from '../whatIs/place'
import { PRESSED } from '../whatIs/stageButtons'
import { cameraRests } from './hop'

/**
 * THE SMALL MAP SHOWS WHERE A NEIGHBOUR IS BEFORE ANY PRESS (src/peek/rule.ts says the rule and why).
 * This is the hand of that rule on the page: it hears the pointer in a card that holds a
 * map, lets the rule's time pass, says what is marked (src/peek/peeked.ts, which the stage draws from) and asks
 * the camera for what the rule asks: to keep the view a person has and show the neighbour with its
 * surroundings beside the card, to come home, to forget. One for the whole page.
 */

/** What a person reads at the foot of the map where the view will not go and the neighbour marked is not in sight. */
export const OUT_OF_VIEW = 'Out of view. Click to go there.'

/** A tile of a neighbour: the map's own mark of it. */
const TILE = 'button[data-shape]'

/** What a press on goes somewhere: a tile, and the way back along the hops. */
const GOES = `${TILE}, button.neighbours__back`

/** The tile of a shape outside the open diagram (./OutsideTile.tsx): no shape of this stage, so nothing is marked there and the view does not go. */
const OUTSIDE = 'button[data-outside]'

/** What a person reads at the foot of the map while the pointer or the keyboard is on such a tile; before a room, where its press goes nowhere, the first sentence alone. */
export const OUTSIDE_THIS = 'Outside this diagram.'
export const OUTSIDE_GO = `${OUTSIDE_THIS} Click to go there.`

/** The keys that end no peek: the walk along the tiles, and a modifier alone. */
const NO_END = new Set(['Tab', 'Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'])

/** After this many frames with the camera at rest and the view still refused, the camera is somebody's who keeps it. */
const REFUSED_FRAMES = 6

/** The map a peek is heard from: its box, the card it is a part of, and the shape that card speaks of. */
interface Ground {
  map: HTMLElement
  card: HTMLElement
  shape: ID
}

let peek: Peek = asleep()
let ground: Ground | null = null
/** The neighbour the view is still to go to, once the camera lets it. */
let going: { shape: ID; atOnce: boolean } | null = null
let refused = 0
let frame = 0
let timer = 0
/** Counts what was asked of the camera: a landing at home that is not the last thing asked is old news. */
let asked = 0
/** What was asked last when the camera last kept a view. */
let keptAt = 0
let said: string | null = null
const readers = new Set<() => void>()

const now = (): number => performance.now()

/** What the foot says of the tile of a shape outside the open diagram, for as long as the pointer or the keyboard is on one; null while neither is. */
function outsideSaid(): string | null {
  const tile = ground?.map.querySelector(`${OUTSIDE}:hover, ${OUTSIDE}:focus`)
  if (!tile) return null
  return tile.getAttribute('aria-disabled') === 'true' ? OUTSIDE_THIS : OUTSIDE_GO
}

/** The one line at the map's foot: the tile of a shape outside that a hand is on, else what the map says of a neighbour it cannot show; null while it has nothing to say. */
export const saidNow = (): string | null => outsideSaid() ?? said

/** Calls `reader` whenever that line changes. Answers the function that stops it. */
export function onSaid(reader: () => void): () => void {
  readers.add(reader)
  return () => void readers.delete(reader)
}

function says(words: string | null): void {
  if (words === said) return
  said = words
  readers.forEach((reader) => reader())
}

/** The connectors that join the card's shape and that neighbour. */
const joining = (card: ID, shape: ID): ID[] =>
  neighboursOf(useDoc.getState().doc, card)
    .filter((neighbour) => neighbour.other.id === shape)
    .map((neighbour) => neighbour.connector.id)

/**
 * The camera is somebody's who will not give it, or would not move: presenting holds it on the step, Story
 * directs it, a tutorial's task is in hand; and where less motion is asked the view would cut there and back.
 */
const heldForGood = (): boolean => useUI.getState().presenting || useStory.getState().angle !== null || useTutorial.getState().phase !== 'none' || prefersReducedMotion()

/** The part of the stage beside the card, where a neighbour is shown: never under the card. */
const roomBeside = (card: HTMLElement) => freeBeside(card.getBoundingClientRect(), true)

/**
 * True for a neighbour that a person sees: whole on the stage and not under the card, on whichever side of the
 * card it stands (the room beside the card is where the view BRINGS a neighbour, not the only place one shows);
 * and where there is no stage to measure.
 */
function inSight(shape: ID, card: HTMLElement): boolean {
  const stage = stageOnScreen()
  if (!stage) return true
  const box = shapeOnScreen(shape)
  return box !== null && within(box, stage, 0) && !boxesOverlap(box, card.getBoundingClientRect())
}

function stopsGoing(): void {
  going = null
  cancelAnimationFrame(frame)
}

/** The view stays where it is: the mark alone, and the map says so where the neighbour is not in sight. */
function staysPut(shape: ID, card: HTMLElement): void {
  stopsGoing()
  says(inSight(shape, card) ? null : OUT_OF_VIEW)
}

/** The person took the camera while the view was out: it is theirs. */
function taken(): void {
  stopsGoing()
  asked += 1
  sayViewOut(false)
  hear({ is: 'taken' })
}

/**
 * Sends the view to the neighbour once the camera lets it: no move of the camera under way (unless it goes
 * `atOnce`), and the view the person has kept. Asked again at every frame while the camera's own move still
 * runs; given up where the camera rests and still refuses.
 */
function triesToGo(): void {
  if (!going || !ground) return
  const { shape, atOnce } = going
  if (heldForGood()) return staysPut(shape, ground.card)
  const rests = cameraRests()
  if ((atOnce || rests) && bridge.camera?.keepView?.(taken)) {
    going = null
    keptAt = asked
    sayViewOut(true)
    frameWithSurroundings(shape, roomBeside(ground.card))
    return
  }
  refused = rests ? refused + 1 : 0
  if (refused > REFUSED_FRAMES) return staysPut(shape, ground.card)
  frame = requestAnimationFrame(triesToGo)
}

/** The view comes home with its move; `ask` is what was asked last when it set out. */
function comesHome(ask: number): void {
  const landed = (): void => {
    // A view that was kept again since this way home was asked is out; any other is at home now.
    if (keptAt <= ask) sayViewOut(false)
    if (ask === asked) hear({ is: 'homeLanded' })
  }
  const home = bridge.camera?.giveViewBack?.()
  if (home) void home.then(landed)
  else landed()
}

function answer(ask: Ask): void {
  stopsGoing()
  asked += 1
  if (typeof ask === 'object') {
    going = { shape: ask.go, atOnce: ask.atOnce }
    refused = 0
    return triesToGo()
  }
  if (ask === 'home') return comesHome(asked)
  if (ask === 'homeAtOnce') void bridge.camera?.giveViewBack?.({ animate: false })
  else bridge.camera?.forgetKeptView?.()
  sayViewOut(false)
}

/** Lets the rule's time pass: it is told at the moment a rest or a slip has lasted. */
function wakesLater(): void {
  window.clearTimeout(timer)
  const at = wakesAt(peek)
  if (at !== null) timer = window.setTimeout(() => hear({ is: 'time', time: now() }), Math.max(0, at - now()))
}

function hear(event: PeekEvent): void {
  const before = peek
  const next = step(peek, event)
  peek = next.peek
  if (peek.shape !== before.shape) {
    // Said at once where the view will not go: a pointer on a tile that shows nothing never looks broken.
    const unseen = peek.shape !== null && ground !== null && heldForGood() && !inSight(peek.shape, ground.card)
    says(unseen ? OUT_OF_VIEW : null)
  }
  next.asks.forEach(answer)
  sayPeeked(peek.shape !== null && ground ? { shape: peek.shape, connectors: joining(ground.shape, peek.shape) } : null)
  pointOut(peek.shape)
  wakesLater()
  hearsTheWindow()
}

/** Where in the card a pointer is: on the tile of a neighbour that is on the stage, elsewhere in the map, or off it (a neighbour that is not shown has no mark and no move: its tile says where it is). */
function placeOf(map: HTMLElement, target: EventTarget | null): Place {
  if (!(target instanceof Element) || !map.contains(target)) return { on: 'card' }
  const tile = target.closest<HTMLElement>(TILE)
  // The tile of a shape outside is a place on the card that is no tile: the band drops and a view that is out comes home.
  if (!tile) return { on: target.closest(OUTSIDE) ? 'card' : 'map' }
  const shape = tile.dataset.shape
  return shape && !tile.hasAttribute('data-not-shown') ? { on: 'tile', shape } : { on: 'card' }
}

const at = (event: MouseEvent): Point => ({ x: event.clientX, y: event.clientY })

/** True while something is marked or the view is not at home. */
const lasts = (): boolean => peek.shape !== null || peek.where !== 'home'

const cutShort = (): void => {
  if (lasts()) hear({ is: 'cutShort' })
}

const keyDown = (down: KeyboardEvent): void => {
  if (!NO_END.has(down.key)) cutShort()
}

let windowHeard = false

/**
 * Hears the window while a card with a map is on the page or a view is not home yet (a card that a key took
 * away leaves its view on the way home: the key that follows must find home too). In the capturing phase:
 * before the key's command, which hears at the window as the key bubbles, and before the page's own last
 * chance to remember the view (src/persistence/autosave.ts), which hears the same events there.
 */
function hearsTheWindow(): void {
  const wanted = ground !== null || lasts()
  if (wanted === windowHeard) return
  windowHeard = wanted
  const listens = wanted ? window.addEventListener : window.removeEventListener
  listens.call(window, 'keydown', keyDown as EventListener, true)
  listens.call(window, 'visibilitychange', cutShort, true)
  listens.call(window, 'pagehide', cutShort, true)
}

/**
 * Hears the pointer and the keys for the map `map` of the card of `shape`, until the function it answers is
 * called (the card left the page, or speaks of another shape): the view is then on its way home.
 */
export function watchMap(map: HTMLElement, shape: ID): () => void {
  const card = map.parentElement ?? map
  const here: Ground = { map, card, shape }
  ground = here
  const moved = (move: MouseEvent): void => {
    if (ground !== here) {
      hear({ is: 'cardGone' })
      ground = here
    }
    hear({ is: 'moved', at: at(move), place: placeOf(map, move.target), time: now() })
  }
  const left = (): void => hear({ is: 'leftCard', time: now() })
  // At the click, before the tile hears it: at the button going down the pointer's card would leave before its click.
  const pressed = (click: MouseEvent): void => {
    if (click.target instanceof Element && click.target.closest(GOES)) hear({ is: 'pressed', at: click.detail > 0 ? at(click) : null })
  }
  // A press on the card's plate is the stage's on main: with the view out it would land on whatever the view shows there.
  const plate = (press: MouseEvent): void => {
    if (!viewIsOut() || press.button !== 0 || (press.target instanceof Element && press.target.closest(PRESSED))) return
    press.stopPropagation()
    hear({ is: 'pressedPlate' })
  }
  card.addEventListener('pointermove', moved)
  card.addEventListener('pointerleave', left)
  map.addEventListener('click', pressed, true)
  card.addEventListener('pointerdown', plate, true)
  // The foot's line is asked anew wherever a hand goes, once the page knows where that is: Tab ends no peek and is heard nowhere else.
  const hands = new AbortController()
  const handGoes = (): void => queueMicrotask(() => readers.forEach((reader) => reader()))
  for (const event of ['pointermove', 'pointerleave', 'focusin', 'focusout']) card.addEventListener(event, handGoes, { signal: hands.signal })
  hearsTheWindow()
  return () => {
    card.removeEventListener('pointermove', moved)
    card.removeEventListener('pointerleave', left)
    map.removeEventListener('click', pressed, true)
    card.removeEventListener('pointerdown', plate, true)
    hands.abort()
    if (ground !== here) return
    hear({ is: 'cardGone' })
    ground = null
    hearsTheWindow()
  }
}

/** After the map was drawn anew: a neighbour whose tile is no longer on the page (it fell behind "and N more") is peeked at no longer. */
export function tilesDrawn(map: HTMLElement | null): void {
  if (!map || ground?.map !== map || peek.shape === null) return
  const shape = peek.shape
  if (![...map.querySelectorAll<HTMLElement>(TILE)].some((tile) => tile.dataset.shape === shape)) hear({ is: 'tileGone' })
}
