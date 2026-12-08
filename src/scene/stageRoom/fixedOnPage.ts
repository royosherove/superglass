import { READ_AS_FIXED } from '../../stageRoom/ranks'
import type { FixedBox, RoomBox, RoomPoint, RoomSize } from '../../stageRoom/types'
import { useUI } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'
import { factoryViewParts } from '../../ui/factory/slots'
import { partShown } from '../../ui/modes/parts'
import { sidePanelOnScreen } from '../../ui/sidePanel/away'
import { bridge, invalidate } from '../bridge'
import { textBoxesOf } from '../factory/stageText'
import { freeOf } from '../stage/freeNow'
import type { RoomRead } from './room'
import { sameData } from './sameData'
import { watchSize } from './sizes'

/**
 * THE ONE READER OF THE PAGE FOR THE STAGE'S ROOM. The bars and cards that go on standing where their own
 * sheets put them (`READ_AS_FIXED`) are read HERE, outside the pass, and kept: at once when one of them or the
 * stage changes its size (the browser tells a size after its own layout: reading then lays nothing out again),
 * in the next frame when a child of the stage's overlays comes, goes or is restyled and when a transition or
 * an animation ends, in every frame while one runs on such a thing (a bar that slides in is never a quarter
 * second late), and four times a second underneath for what moves by a transform alone. The pass reads what is
 * kept (`pageNow`) and never the page. Other boxes than before ask for a frame: the pass of that frame has them.
 */

/** What was read of the page last. */
interface Reading {
  /** The stage's corner in the window: the pointer's place is kept in the window's pixels (`bridge.pointer`). */
  corner: RoomPoint
  /** Where the page's overlay stands from the stage's corner: the phases' band and "Showing n of m shapes" move its top down (ui/phases/phases.css, scene/overlay/overlay.css). */
  overlay: RoomPoint
  /** What the bars along the edges leave of the stage (`freeOf`); null for the whole of it. */
  free: RoomBox | null
  fixed: readonly FixedBox[]
}

/** The cell of the window's grid the stage takes: the side panel and the panel under the drawing resize it at once, the canvas a moment later. */
const STAGE_CELL = '.app__stage'
/** The page's own overlay of the stage (App.tsx), not the scene's and not the layers' eyes'. */
const PAGE_OVERLAY = '.app__overlay:not([data-testid="stage-overlay"]):not([data-layer-eyes])'
const EVERY_OVERLAY = '.app__overlay'
const FIXED_SELECTORS = READ_AS_FIXED.flatMap((row) => ('selector' in row.read ? [row.read.selector] : [])).join(', ')

/** Underneath every other reading: what moves by a transform alone tells nobody. */
const READ_EVERY_MS = 250

/** A thing that says it began to move is read in every frame this long at the most: an animation that never ends is no reason to read for ever. */
const RUNS_AT_MOST_MS = 2000

const ORIGIN: RoomPoint = { x: 0, y: 0 }

let reading: Reading | null = null
/** The fixed things found by the last reading, each with how to stop hearing its size. */
let sized = new Map<Element, () => void>()
/** What began a transition or an animation, with when. */
const running = new Map<EventTarget, number>()
let soon = 0
let everyFrame = 0

/**
 * Whether a thing is in sight: drawn with some opacity, or on its way to some while a fade or an arrival runs
 * on it. The messages' own rule (`inSight` of ui/Toasts.tsx), a second time: a thing that fades in is kept off
 * from its first frame and one that fades out until its last.
 */
function inSight(element: Element): boolean {
  return Number.parseFloat(getComputedStyle(element).opacity) !== 0 || element.getAnimations().some((change) => change.playState === 'running')
}

function readingOf(stage: DOMRect, size: RoomSize): Reading {
  const fixed: FixedBox[] = []
  const found = new Map<Element, () => void>()
  for (const row of READ_AS_FIXED) {
    if (!('selector' in row.read)) continue
    for (const element of document.querySelectorAll(row.read.selector)) {
      found.set(element, sized.get(element) ?? watchSize(element, readPage))
      const box = element.getBoundingClientRect()
      if (box.width <= 0 || box.height <= 0) continue
      if (box.right <= stage.left || box.left >= stage.right || box.bottom <= stage.top || box.top >= stage.bottom) continue
      fixed.push({
        id: row.id,
        box: { x: box.left - stage.left, y: box.top - stage.top, width: box.width, height: box.height },
        pressable: row.pressable,
        inSight: inSight(element),
        fit: row.fit,
        names: row.names,
      })
    }
  }
  for (const [element, stop] of sized) if (!found.has(element)) stop()
  sized = found
  const overlay = document.querySelector(PAGE_OVERLAY)?.getBoundingClientRect()
  return {
    corner: { x: stage.left, y: stage.top },
    overlay: overlay ? { x: overlay.left - stage.left, y: overlay.top - stage.top } : ORIGIN,
    free: freeOf(size),
    fixed,
  }
}

/** Reads the page now. NEVER called from the pass: it lays the page out. */
export function readPage(): void {
  const root = bridge.root
  const stage = root?.gl.domElement.getBoundingClientRect()
  const next = root && stage && stage.width > 0 && stage.height > 0 ? readingOf(stage, root.size) : null
  if (sameData(next, reading)) return
  reading = next
  invalidate()
}

/** One reading in the next animation frame, however many asked. */
function readSoon(): void {
  if (soon !== 0) return
  soon = requestAnimationFrame(() => {
    soon = 0
    readPage()
  })
}

/** A reading in every frame while something that began to move still moves. */
function readWhileRunning(): void {
  if (everyFrame !== 0) return
  everyFrame = requestAnimationFrame(function tick(now) {
    for (const [target, began] of running) if (now - began > RUNS_AT_MOST_MS || !(target as Element).isConnected) running.delete(target)
    readPage()
    everyFrame = running.size > 0 ? requestAnimationFrame(tick) : 0
  })
}

/** A fixed thing, or what holds one: the dock that slides in moves the bars of the foot. A button of a bar that changes colour is neither. */
function movesAFixedThing(target: EventTarget | null): target is Element {
  return target instanceof Element && (target.matches(FIXED_SELECTORS) || target.querySelector(FIXED_SELECTORS) !== null)
}

function began(event: Event): void {
  if (!movesAFixedThing(event.target)) return
  running.set(event.target, performance.now())
  readWhileRunning()
}

function ended(event: Event): void {
  if (event.target && running.delete(event.target)) readSoon()
}

/** A change inside a thing the room places is the room's own writing: it tells the reader nothing. */
function ofThePage(records: readonly MutationRecord[]): boolean {
  return records.some((record) => !(record.target instanceof Element && record.target.closest('[data-room]')))
}

const BEGIN = ['transitionrun', 'animationstart'] as const
const END = ['transitionend', 'transitioncancel', 'animationend', 'animationcancel'] as const

/** Starts the reading, with a first reading now. Answers how to stop it. */
export function watchFixed(): () => void {
  const canvas = bridge.root?.gl.domElement
  const stopSizes = [canvas, canvas?.closest(STAGE_CELL)].flatMap((element) => (element ? [watchSize(element, readPage)] : []))
  const changes = new MutationObserver((records) => {
    if (ofThePage(records)) readSoon()
  })
  for (const overlay of document.querySelectorAll(EVERY_OVERLAY)) changes.observe(overlay, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] })
  for (const name of BEGIN) document.addEventListener(name, began, true)
  for (const name of END) document.addEventListener(name, ended, true)
  window.addEventListener('resize', readSoon)
  const underneath = setInterval(readPage, READ_EVERY_MS)
  readPage()
  return () => {
    for (const stopSize of stopSizes) stopSize()
    changes.disconnect()
    for (const name of BEGIN) document.removeEventListener(name, began, true)
    for (const name of END) document.removeEventListener(name, ended, true)
    window.removeEventListener('resize', readSoon)
    clearInterval(underneath)
    cancelAnimationFrame(soon)
    cancelAnimationFrame(everyFrame)
    soon = 0
    everyFrame = 0
    running.clear()
    for (const stop of sized.values()) stop()
    sized = new Map()
    reading = null
  }
}

/** A point of the window in the stage's pixels, by the stage's corner as it was read last; null before a first reading. Nothing of the page is read here. */
function onStage(inWindow: { clientX: number; clientY: number }): RoomPoint | null {
  return reading ? { x: inWindow.clientX - reading.corner.x, y: inWindow.clientY - reading.corner.y } : null
}

/** Where the pointer is over the stage, in the stage's pixels; null where it is elsewhere. */
export function pointerNow(): RoomPoint | null {
  return bridge.pointer.overStage ? onStage(bridge.pointer) : null
}

/**
 * Where a move took the pointer, by the move's own word. For whoever hears the move before the stage's handler
 * has written it to `bridge.pointer` (a capturing listener of the window): there `pointerNow` still answers the
 * place of the move before.
 */
export function pointerAt(move: Pick<PointerEvent, 'clientX' | 'clientY'>): RoomPoint | null {
  return onStage(move)
}

/** The boxes the scene itself says of a thing that is drawn in the canvas and has no selector: its book, as the last drawing left it. */
function fromBooks(): FixedBox[] {
  return READ_AS_FIXED.flatMap((row) =>
    'book' in row.read ? textBoxesOf(row.read.book).map((box) => ({ id: row.id, box, pressable: row.pressable, inSight: true, fit: row.fit, names: row.names })) : [],
  )
}

/**
 * Whether the panel under the drawing is on the screen, as App.tsx and ui/factory/Dock.tsx show it: in AI
 * factory, where the interface in force keeps it, while the open view has one and it is open. The sentence of
 * no room names it only then.
 */
export function dockOnScreen(ui: UIState): boolean {
  return ui.appMode === 'factory' && partShown('dock', ui) && ui.dock[ui.factoryView].open && factoryViewParts(ui.factoryView).Dock !== undefined
}

/** The stage and what stands fixed on it, for the pass: the last reading of the page with the app's own state. Nothing of the page is read here. */
export function pageNow(): RoomRead | null {
  const size = bridge.root?.size
  if (!reading || !size) return null
  const ui = useUI.getState()
  return {
    stage: { width: size.width, height: size.height },
    free: reading.free ?? { x: 0, y: 0, width: size.width, height: size.height },
    open: { dock: dockOnScreen(ui), sidePanel: sidePanelOnScreen() },
    fixed: [...reading.fixed, ...fromBooks()],
    overlay: reading.overlay,
  }
}
