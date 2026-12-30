import type { ThreeEvent } from '@react-three/fiber'
import { IS_MAC } from '../../commands/registry'
import type { ArchDocument, ID, InsidePlace, NodeItem } from '../../model/types'
import { apartOnStage } from '../../store/apartOnStage'
import { useDoc } from '../../store/docStore'
import { isNodeShown } from '../../store/selectors'
import { readEnd } from '../../ui/inside/ends'
import type { EndName } from '../../ui/inside/ends'
import { setEndInside } from '../../ui/inside/setEndInside'
import { bridge, pointerRay, screenToPlane } from '../bridge'
import type { Ray3 } from '../handles/axisMath'
import { pickDropHit } from '../handles/dropTarget'
import type { Landing, LandingOptions } from '../handles/dropTarget'
import { endCarry, landCarried } from '../interaction/carry'
import { claimPointer } from '../interaction/controller'
import { pixelsAt } from './rimHit'
import { useRim } from './rimState'

/**
 * The drag of a rim arrow onto a shape of the open diagram: it says where the connector goes in (or comes out).
 * ONE drag, whichever part of the arrow is taken: its line, the words of its name or the ring beside them. From
 * press to release:
 *
 * - the press is the rim's own (`claimPointer`): it is no press on the shape or the connector behind it and
 *   none on empty space, and the camera makes no pan of it;
 * - over a shape that takes it, the shape lights; a zone takes no drop, and in AI factory neither does a
 *   shape that takes no part in a run (the lists grey the same shapes);
 * - let go over such a shape: the connector in the diagram above says it, in one undo step (`setEndInside`).
 *   Let go over nothing, or Esc: nothing changed. Nothing is written while it is carried, so a slip never
 *   takes a way off; another drawing that opens on the stage ends it the same way, pressed or carried;
 * - a press that never travels is a click: `onTap` (on the arrow and on the plate's words it goes to the
 *   shape outside, on the ring's square it opens the list);
 * - a press that travels takes the arrow's end, as a connector's end is taken: the arrow goes with the pointer
 *   (`rimState.ts`), its end lands as a connector's end does (`landCarried`: along a shape's outline, on a
 *   side's dot, on the shape's middle for a place the app chooses; Mod lets go of the dots), and where it is
 *   let go it stays (`EdgeEnd.insideAt`).
 *
 * The landing is found by the ray, as a connector's end is (`findLanding`, `pickDropHit` of the handles), so
 * it is the same in the flat view and in 3D. The drag runs on window listeners: it keeps going when the
 * pointer leaves the plate or the canvas.
 */

/** A press that travels less than this, in pixels, is a click. */
export const RIM_DRAG_THRESHOLD = 4

export interface RimDragOptions {
  /** The rim arrow's key, its connector in the diagram above and the end of it that is at the outer shape. */
  key: string
  edgeId: ID
  end: EndName
  /** The height of the sheet the arrow stands at: the line that follows the pointer lies on it. */
  y: number
  /** The interface is AI factory: a shape that takes no part in a run takes no drop. */
  factory: boolean
  /** The press was let go where it went down, by the pointer's own measure: a click, handed its coming up. */
  onTap: (up: PointerEvent) => void
}

/** Where what is carried would land. */
export interface RimLanding {
  /** The shape the way would be said at; null over nothing that takes it. */
  overId: ID | null
  /** The shape under the pointer that takes no drop because it takes no part in a run. */
  refusedId: ID | null
  /** The place on that shape's outline where the arrow's end would stand. Left out over the shape's middle: the app chooses. */
  at?: InsidePlace
}

/** How the arrow's end in hand finds where it lands: the finder of a connector's end, and whether a side's middle holds it (Mod lets go). */
export interface EndFinder {
  snap: boolean
  find: (doc: ArchDocument, ray: Ray3, options: LandingOptions) => Landing | null
}

/**
 * The shapes of the open diagram a way of this connector may be said at: the rows of the lists that are not
 * greyed, as far as they are on the stage. Empty where the end no longer applies.
 */
export function takers(doc: ArchDocument, edgeId: ID, end: EndName, factory: boolean, shown: (id: ID) => boolean = () => true): Set<ID> {
  const reading = readEnd(doc, edgeId, end, { where: 'above', factory })
  return new Set((reading?.rows ?? []).filter((row) => !row.greyed && shown(row.id)).map((row) => row.id))
}

/**
 * Where an arrow carried to where the ray points would land. The shape the pointer is ON decides: one that
 * takes no drop is not looked through to a shape behind it. A zone is a backdrop: the shapes on it are found.
 * Its end lands as a connector's end does (`end`) and is told its place on the outline. Pure where the finder
 * handed in is.
 */
export function rimLanding(doc: ArchDocument, ray: Ray3, accepted: ReadonlySet<ID>, scaleAt: (point: { x: number; y: number; z: number }) => number, end: EndFinder): RimLanding {
  const on = pickDropHit(doc, ray, (node: NodeItem) => node.kind !== 'zone')
  if (on && !accepted.has(on.node.id)) {
    // A text, a note and a picture are scenery: nothing is said of them. A shape left out of runs says why.
    const scenery = on.node.kind === 'text' || on.node.kind === 'note' || on.node.kind === 'image'
    return { overId: null, refusedId: scenery ? null : on.node.id }
  }
  const options: LandingOptions = { accept: (node: NodeItem) => accepted.has(node.id), otherId: '', snap: end.snap, scaleAt }
  const landing = end.find(doc, ray, options)
  const stands = landing?.attachment
  return { overId: landing?.node.id ?? null, refusedId: null, ...(stands && stands.side !== 'auto' ? { at: { side: stands.side, offset: stands.offset } } : {}) }
}

interface Session {
  options: RimDragOptions
  pointerId: number
  downX: number
  downY: number
  /** A finger's press is a click on the plate and nothing more (the lists serve a finger). */
  tapOnly: boolean
  started: boolean
  cameraHeld: boolean
  landing: RimLanding
}

let session: Session | null = null
/** Stops hearing the store: laid and taken off with the window listeners of the session. */
let offStore: (() => void) | null = null

const MODIFIER_KEYS = new Set(['Shift', 'Alt', 'Meta', 'Control', 'AltGraph', 'CapsLock'])

/** Mod is held, as the handles read it: an end in hand is then placed freely, off the dots. */
function modHeld(e: PointerEvent): boolean {
  return IS_MAC ? e.metaKey : e.ctrlKey
}

function listen(on: boolean): void {
  const captured: Array<[string, EventListener]> = [
    ['pointermove', onPointerMove as EventListener],
    ['pointerup', onPointerUp as EventListener],
    ['pointercancel', onPointerCancel as EventListener],
    ['keydown', onKeyDown as EventListener],
  ]
  for (const [type, handler] of captured) {
    if (on) window.addEventListener(type, handler, true)
    else window.removeEventListener(type, handler, true)
  }
  if (on) window.addEventListener('blur', onBlur)
  else window.removeEventListener('blur', onBlur)
  offStore?.()
  // Another drawing on the stage: nothing was written, nothing is, and the press is no click. The same drawing put anew ends nothing.
  offStore = on ? useDoc.subscribe((state, prev) => (session && state.doc.id !== prev.doc.id ? finish(session) : undefined)) : null
}

function setCursor(cursor: string): void {
  const canvas = bridge.root?.gl.domElement
  if (canvas) canvas.style.cursor = cursor
}

function finish(s: Session): void {
  if (session !== s) return
  session = null
  listen(false)
  if (s.cameraHeld) bridge.camera?.setInputEnabled(true)
  if (s.started) setCursor('')
  // The dots that were up for the end in hand go down with it.
  endCarry()
  if (useRim.getState().drag?.key === s.options.key) useRim.setState({ drag: null })
}

/** Where the arrow's end would land for where the pointer is (`free`: Mod is held), and what the stage shows of it. */
function update(s: Session, clientX: number, clientY: number, free: boolean): void {
  const { options } = s
  const doc = apartOnStage(useDoc.getState().doc)
  const ray = pointerRay(clientX, clientY)
  const root = bridge.root
  if (!ray || !root) return
  const accepted = takers(doc, options.edgeId, options.end, options.factory, isNodeShown)
  // The end no longer applies (the diagram was left, the connector is gone): the drag is over, nothing written.
  if (accepted.size === 0) {
    finish(s)
    return
  }
  const ray3: Ray3 = {
    origin: { x: ray.origin.x, y: ray.origin.y, z: ray.origin.z },
    direction: { x: ray.direction.x, y: ray.direction.y, z: ray.direction.z },
  }
  const scaleAt = (point: { x: number; y: number; z: number }): number => {
    const pixels = pixelsAt(root.camera, point, root.size.height)
    return pixels > 0 ? 1 / pixels : 1
  }
  const end: EndFinder = { snap: !free, find: (of, along, how) => landCarried(of, along, { x: clientX, y: clientY }, how, null, { wallPlaces: false }) }
  s.landing = rimLanding(doc, ray3, accepted, scaleAt, end)
  // The arrow is in the hand: whatever the pointer passes over, the cursor says so.
  setCursor('grabbing')
  useRim.setState({
    drag: {
      key: options.key,
      end: options.end,
      overId: s.landing.overId,
      at: s.landing.at ?? null,
      refusedId: s.landing.refusedId,
      point: screenToPlane(clientX, clientY, options.y),
    },
  })
}

function onPointerMove(e: PointerEvent): void {
  const s = session
  if (!s || e.pointerId !== s.pointerId) return
  if (!s.started) {
    if (Math.hypot(e.clientX - s.downX, e.clientY - s.downY) < RIM_DRAG_THRESHOLD) return
    // A finger that travels is panning the view: the press lets go, having changed nothing.
    if (s.tapOnly) {
      finish(s)
      return
    }
    s.started = true
    setCursor('grabbing')
  }
  update(s, e.clientX, e.clientY, modHeld(e))
}

function onPointerUp(e: PointerEvent): void {
  const s = session
  if (!s || e.pointerId !== s.pointerId) return
  if (!s.started) {
    finish(s)
    s.options.onTap(e)
    return
  }
  update(s, e.clientX, e.clientY, modHeld(e))
  if (session !== s) return
  const { overId, at } = s.landing
  finish(s)
  if (overId === null) return
  // The arrow's end stays where it was let go: its shape and its place there, one undo step (none where both hold already).
  setEndInside(s.options.edgeId, s.options.end, overId, 'above', at ?? null)
}

function onPointerCancel(e: PointerEvent): void {
  const s = session
  if (s && e.pointerId === s.pointerId) finish(s)
}

function onKeyDown(e: KeyboardEvent): void {
  const s = session
  if (!s || MODIFIER_KEYS.has(e.key)) return
  // The drag owns the keyboard until it ends: Escape calls it off (and does not leave the diagram), and no
  // shortcut changes the document under it.
  e.preventDefault()
  e.stopPropagation()
  if (e.key === 'Escape') finish(s)
}

function onBlur(): void {
  // The release may never reach us once the window has lost focus: nothing was written, nothing is.
  if (session) finish(session)
}

/**
 * Takes the press on an arrow or its plate and follows it: a drag onto a shape, or a click. False, with nothing
 * done, for anything but the main button or a first finger, and while another is in hand.
 */
export function startRimDrag(e: ThreeEvent<PointerEvent>, options: RimDragOptions): boolean {
  const native = e.nativeEvent
  if (session || native.button !== 0 || native.isPrimary === false) return false
  claimPointer(e)
  e.stopPropagation()
  const finger = native.pointerType === 'touch'
  session = {
    options,
    pointerId: native.pointerId,
    downX: native.clientX,
    downY: native.clientY,
    tapOnly: finger,
    started: false,
    cameraHeld: false,
    landing: { overId: null, refusedId: null },
  }
  // A finger leaves the camera listening: it may be the first finger of a pinch.
  if (!finger) {
    session.cameraHeld = true
    bridge.camera?.setInputEnabled(false)
  }
  listen(true)
  return true
}

/** Calls the drag in progress off, with nothing written. True when there was one. */
export function cancelRimDrag(): boolean {
  const s = session
  if (!s) return false
  finish(s)
  return true
}
