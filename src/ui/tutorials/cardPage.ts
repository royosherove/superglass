import { bridge } from '../../scene/bridge'
import { stageBetweenSizes as cameraBetweenSizes } from '../../scene/stage/Rig'
import { useTutorial } from '../../tutorials/store'
import type { Place } from '../../tutorials/types'
import type { Box } from '../factory/welcomeOnce'
import { meet, SHAPE_CLEAR } from './placeByRing'
import type { BesideWhat, Ringed } from './placeByRing'
import { elementOf, shapesInWindow, VIEW_CARD } from './places'
import type { PageBox } from './places'

/**
 * What the placing of a tutorials' card asks of the page (./usePlace.ts): what floats on the stage, what lies
 * over it, the ring, the drawing and the card's own height, each in the stage's own pixels; and whether the
 * camera draws for the stage as the page has it. It reads the page and leaves it as it was.
 */

/** What else floats on the stage. The legend and the welcome card give way to the tutorial's card, not it to them. */
const OTHERS = '[role="toolbar"], [data-stage-bar]:not([data-tutorial-row])'
/** The ring of the task in hand, and the same while it is shown round one thing: a ring round a whole part of the window narrows nothing. */
export const ANY_RING = '[data-tutorial-ring]'
const RING = `${ANY_RING}[data-shown]:not([data-large])`
/** What lies over the stage while it is there: a menu or a dialog that is open, and the side panel where it floats (a narrow window). */
const OVER = '[role="menu"], [role="dialog"], .app__side'
/** The task's film, while the card shows one (./Clip.tsx). */
const FILM = '[data-tutorial-clip]'
/** The command that plays the story. */
const PLAYS_THE_STORY = 'run.toggle'

/** A box of the window in the stage's own pixels. */
function onStageOf(stage: DOMRect, box: Box): Box {
  return { left: box.left - stage.left, top: box.top - stage.top, right: box.right - stage.left, bottom: box.bottom - stage.top }
}

/** An element's box in the stage's own pixels. */
function boxOn(stage: DOMRect, el: Element): Box {
  return onStageOf(stage, el.getBoundingClientRect())
}

/** The bars and cards that float on the stage beside a card: not the card, nothing inside it, and nothing that gives way to it. */
export function othersOn(overlay: HTMLElement, card: HTMLElement, givesWay: string): HTMLElement[] {
  return [...overlay.querySelectorAll<HTMLElement>(OTHERS)].filter((el) => el !== card && !card.contains(el) && !el.matches(givesWay) && el.closest(givesWay) === null)
}

/** Where those bars and cards are, and which of them are the open view's card. */
export function floatsOn(overlay: HTMLElement, card: HTMLElement, givesWay: string, stage: DOMRect): { floats: Box[]; viewCards: Box[] } {
  const others = othersOn(overlay, card, givesWay)
  const floats = others.map((other) => boxOn(stage, other))
  return { floats, viewCards: floats.filter((_, at) => others[at].matches(VIEW_CARD)) }
}

/** What the task in hand points at; undefined with no task in hand. */
function pointInHand(): Place | undefined {
  const { tutorial, task } = useTutorial.getState()
  return tutorial?.tasks[task]?.point
}

/** The task in hand, by the engine's own words for it: the tutorial's and the task's. Null with no task in hand: none has begun, the tutorial has ended or was left. */
export function taskNow(): string | null {
  const { tutorial, task, phase } = useTutorial.getState()
  const inHand = phase === 'task' ? tutorial?.tasks[task] : undefined
  return tutorial && inHand ? `${tutorial.id} ${inHand.id}` : null
}

/**
 * The middle of a shape, a third of it each way: where its name stands, and where the work of a story passes through
 * it. Less what the card keeps from a shape it stands beside: a third of a shape, to the pixel, may lie under the card.
 */
function middleOf({ left, top, right, bottom }: PageBox): PageBox {
  const inset = { across: (right - left) / 3 + SHAPE_CLEAR, down: (bottom - top) / 3 + SHAPE_CLEAR }
  return { left: left + inset.across, top: top + inset.down, right: right - inset.across, bottom: bottom - inset.down }
}

/**
 * What of the drawing the task in hand is about, which the card never hides where it has another place: the shapes
 * in hand; and at a task that plays the story the middle of every shape as well: the work passes through all of
 * them, and the drawing is what the person then watches. A third of a shape, from its edge, may still lie under the card there.
 */
function shapesOfTheTask({ all, inHand }: { all: PageBox[]; inHand: PageBox[] }): PageBox[] {
  const point = pointInHand()
  const plays = point !== undefined && 'command' in point && point.command === PLAYS_THE_STORY
  return plays ? [...inHand, ...all.map(middleOf)] : inHand
}

/** Where the drawing's shapes and those in hand are, as one word: it changes when the view or the selection does. */
export function drawingNow(): string {
  const { all, inHand } = shapesInWindow()
  return [...all, ...inHand].map((box) => [box.left, box.top, box.right, box.bottom].map(Math.round).join(' ')).join(',')
}

/** Whether the sheet is still easing a thing to where it was laid: a transition runs on the thing itself. */
function eased(el: Element): boolean {
  return typeof el.getAnimations === 'function' && el.getAnimations().some((one) => 'transitionProperty' in one)
}

/**
 * Whether the page is still laying out what the stage lies in. With less motion asked for the app's sheet gives
 * every transition a hundredth of a millisecond (src/styles/base.css), and a transition that short still begins
 * where the thing stood: the shell's grid gives the stage its room two frames after the interface is back, and
 * until then neither the page nor the camera knows of the size that is to come.
 */
function stillLaidOut(stage: Element): boolean {
  for (let el: Element | null = stage; el !== null; el = el.parentElement) if (eased(el)) return true
  return false
}

/**
 * Whether the stage is between two sizes: the page is still laying it out (`stillLaidOut`), or has given it
 * another size than the camera draws for yet, or the scene's own canvas has not taken the size the camera draws
 * for. The second is the camera's rig's to answer (`stageBetweenSizes` of src/scene/stage/Rig.ts, the one place
 * for it). The shapes are still drawn for the old stage then, and the stage frames the drawing anew as the size
 * comes (the interface is back after "Present", or was shown again). The third is less motion's again: the canvas
 * is eased to its new size like everything else, and until it has it a shape is read where the old canvas would
 * show it (./places.ts). With no scene to ask, the page alone answers. `stage`: the stage's overlay, which the
 * card stands in.
 */
export function stageBetweenSizes(stage: Element): boolean {
  if (stillLaidOut(stage)) return true
  const canvas = bridge.root?.gl.domElement
  return (canvas !== undefined && eased(canvas)) || cameraBetweenSizes()
}

/** Where a ring stands, as one word: the style the ring's own hand lays it by (./Ring.tsx), '' for none on the page and one that is not shown. */
export function ringStands(ring: Element | null): string {
  return ring?.hasAttribute('data-shown') === true ? (ring.getAttribute('style') ?? '') : ''
}

/**
 * The ring on the page, with the reach of its halo as its sheet says it (`--tutorial-ring-halo`); null with none
 * round one thing. A ring round a shape is round the stage itself, and says so; so does a ring round a thing that
 * gives way to the card (`givesWay`: a button of the legend), which stands where the card lets it.
 */
export function ringOn(stage: DOMRect, givesWay: string): Ringed | null {
  const ring = document.querySelector(RING)
  if (!ring) return null
  const point = pointInHand()
  const halo = Number.parseFloat(getComputedStyle(ring).getPropertyValue('--tutorial-ring-halo')) || 0
  const ringed: Ringed = { box: boxOn(stage, ring), halo }
  if (point === undefined) return ringed
  if ('shape' in point) return { ...ringed, onStage: true }
  return elementOf(point)?.closest(givesWay) ? { ...ringed, givesWay: true } : ringed
}

/** What narrows the place of a card that goes by the ring, beside the ring itself: what gives way to it on its row, what lies over the stage, the drawing, and whether the card shows a film. */
export function besideCard(overlay: HTMLElement, card: HTMLElement, givesWay: string, stage: DOMRect): Pick<BesideWhat, 'yields' | 'over' | 'shapes' | 'own' | 'filmed'> {
  const whole: Box = { left: 0, top: 0, right: stage.width, bottom: stage.height }
  const onTheStage = (boxes: readonly Box[]): Box[] => boxes.map((box) => onStageOf(stage, box)).filter((box) => meet(box, whole))
  const drawing = shapesInWindow()
  return {
    yields: [...overlay.querySelectorAll(givesWay)].map((one) => boxOn(stage, one)),
    over: onTheStage([...document.querySelectorAll(OVER)].map((one) => one.getBoundingClientRect())),
    shapes: onTheStage(drawing.all),
    own: onTheStage(shapesOfTheTask(drawing)),
    filmed: card.querySelector(FILM) !== null,
  }
}

/** How tall a card is at a width, each width asked of the page once: the card is laid out at it and put back before anything is painted. */
export function heightsOf(card: HTMLElement): (width: number) => number {
  const heights = new Map<number, number>()
  return (width) => {
    let height = heights.get(width)
    if (height === undefined) {
      const was = card.style.width
      card.style.width = `${width}px`
      height = card.getBoundingClientRect().height
      card.style.width = was
      heights.set(width, height)
    }
    return height
  }
}

/** The button of the card an element of the page is or is in, by the name it wears (`data-tutorial-button`); null for anything else. */
export function buttonOf(card: HTMLElement, top: Element | null): string | null {
  return top !== null && card.contains(top) ? (top.closest<HTMLElement>('[data-tutorial-button]')?.dataset.tutorialButton ?? null) : null
}
