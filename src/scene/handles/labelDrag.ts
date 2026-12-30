import type { ThreeEvent } from '@react-three/fiber'
import { getRoutes } from '../../geometry/routing'
import { connectorTextSize } from '../../model/textSize'
import type { SaysTextSize } from '../../model/textSize'
import type { ArrowHead, EdgeItem, ID, Vec3 } from '../../model/types'
import { apartOnStage } from '../../store/apartOnStage'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import {
  appLabelPlace,
  clearShares,
  draggedShare,
  heldFast,
  LABEL_MAGNET_PX,
  LABEL_SAYS,
  nothingClear,
  seenClearShares,
  shareNearest,
  widerClear,
} from '../../ui/connectors/look/labelPlace'
import type { OwnPlace, SeenPlace } from '../../ui/connectors/look/labelPlace'
import { bridge, worldToScreen } from '../bridge'
import { arrowSize, dotRadius, EDGE_LABEL, estimateLabel } from '../edges/look'
import { DOT_GRAB_PX, DOT_GRAB_PX_COARSE, DOT_OFFSET_PX } from '../interaction/dots'
import { onLabel } from '../interaction/edgeBody'
import { END_REACH_PX } from '../interaction/ends'
import { rayToPolyline } from '../interaction/pick'
import type { Ray3 } from './axisMath'
import { beginHandleDrag } from './drag'
import { END_REACH, END_SIZE, HIT_PAD, HIT_PAD_COARSE } from './metrics'
import { pixelScale, rayAt } from './pointer'

/**
 * A connector's label is dragged along its line.
 *
 * A press on the label's plate that travels slides the label along its connector: it stands at the place of the
 * drawn line nearest the pointer, never in the first or the last 8% of the line's length, so it stays clear of
 * the ends; on a line so short, or with a text so long, that the plate would still lie on a shape or on an
 * arrowhead there, it stops where the plate reaches the arrowhead, or the end of the line. And it stops where the
 * plate would be seen within reach of what takes a press at the line's end (`END_TAKEN_PX`), so that a press on
 * the text is the label's wherever the label was let go. Within 8 px of the place the app would choose it goes
 * back to that place and is the app's to place again: nothing is stored then. That place is asked of where the
 * pointer is, before anything is kept clear: the app may put a text where a dragged one may not stand (a short
 * leg at an end of the line), and such a text stays the app's until the pointer's place is clear; it is never
 * thrown the other way, and it can always be given back. The place a person gave the text is treated the same
 * way: put near an end at a nearer zoom, it may lie where a dragged text may not stand at this one, and it
 * stays there, with nothing written, until the pointer's place is clear. Where the line is so short on the
 * screen that nothing is clear, the text stays where it stands (the app's place, or the one a person gave it)
 * and a toast says why, once a drag; a place of its own is given back there only by a drag that carries the
 * pointer out of the magnet's reach of it and onto the app's place, never by a press that travels a little.
 * Escape puts it back, and the whole drag is one undo step (drag.ts). A press that does not travel changes
 * nothing: it is the click that selects, and two are the double click that opens the connector's options.
 *
 * What is stored is one number on the connector, `labelAlong`: a share of the line's length. It is measured
 * along the line as it is routed, in the flat view and in the 3D view alike, so the label keeps its place when
 * shapes move and the line takes another way.
 *
 * The plate is the label's to press on a selected connector too: the faint dot in the middle of a leg, which
 * pulls the line, and a bend point's handle are not offered where they would lie under the plate (`underLabel`,
 * asked by EdgeHandles.tsx): the text is dragged aside to get at a bend point it covers. A bend point that
 * stands beside the plate is grabbed there on its dot only (`overLabel`): its extra reach is all off the plate.
 */

/** A device whose pointer is a finger grabs handles and dots from further out (HitArea.tsx, ConnectionDots.tsx). */
const COARSE_POINTER = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true

/**
 * How far from a line's end, in pixels on the screen, something else takes a press: the handle on the end of a
 * selected connector (its radius, its own reach and the reach every handle has), the end of a connector that is
 * not selected (interaction/ends.ts), and the connection dot of the shape there, which stands off the side on
 * the line of a connector that leaves the side's middle (interaction/dots.ts). The furthest of the three, and
 * two pixels more, because the plate that is kept clear of it is an estimate: 26 px for a mouse.
 */
export const END_TAKEN_PX =
  2 +
  Math.max(
    END_SIZE / 2 + END_REACH + (COARSE_POINTER ? HIT_PAD_COARSE : HIT_PAD),
    END_REACH_PX,
    DOT_OFFSET_PX + (COARSE_POINTER ? DOT_GRAB_PX_COARSE : DOT_GRAB_PX),
  )

/** Where a point of the drawing is seen, and how much of the drawing a pixel covers there; null behind the eye. */
function seenPlace(point: Vec3): SeenPlace | null {
  const at = worldToScreen(point)
  return at && !at.behind ? { x: at.x, y: at.y, unitsPerPixel: pixelScale(point) } : null
}

/** True when two points of the diagram are seen within `px` pixels of each other. */
function seenWithin(a: Vec3, b: Vec3, px: number): boolean {
  const first = worldToScreen(a)
  const second = worldToScreen(b)
  if (!first || !second || first.behind || second.behind) return false
  return Math.hypot(first.x - second.x, first.y - second.y) <= px
}

/** Puts the label at a share of its line, or gives its place back to the app (`undefined`): no key is left behind. */
function putLabel(edgeId: ID, share: number | undefined): void {
  const store = useDoc.getState()
  const edge = store.doc.edges[edgeId]
  if (!edge || edge.labelAlong === share) return
  store.apply((draft) => {
    const mine = draft.edges[edgeId]
    if (!mine) return
    if (share === undefined) delete mine.labelAlong
    else mine.labelAlong = share
  })
}

/**
 * Takes a press on the plate of a connector's label (interaction/controller.ts `edgePointerDown`). Returns true
 * when it took the press: it then owns the pointer until release. False for a connector with no text or no
 * route, and for anything but a grabbing press.
 */
export function startLabelDrag(e: ThreeEvent<PointerEvent>, edgeId: ID): boolean {
  const doc = apartOnStage(useDoc.getState().doc)
  const edge = doc.edges[edgeId]
  const route = getRoutes(doc).get(edgeId)
  if (!edge || !route || route.samples.length < 2 || edge.label.trim() === '') return false
  const before = edge.labelAlong
  // The plate as it is before the text renderer has measured it: what the label keeps clear of the line's ends.
  const block = estimateLabel(edge.label.trim(), connectorTextSize(edge, doc.settings), edge.style.font)
  const plate = { halfWidth: block.width / 2 + EDGE_LABEL.padX, halfHeight: block.height / 2 + EDGE_LABEL.padY }
  // And how much of the line the head at each end takes: the plate stays off an arrowhead, off a dot and off a
  // bar, which is as thick along the line as the line is wide.
  const lineWidth = Math.max(0.1, edge.style.width)
  const headRoom = (kind: ArrowHead): number =>
    kind === 'arrow' ? arrowSize(lineWidth).length : kind === 'dot' ? 2 * dotRadius(lineWidth) : kind === 'bar' ? lineWidth : 0
  const heads = { start: headRoom(edge.style.arrowStart), end: headRoom(edge.style.arrowEnd) }

  // It is the label that is put somewhere, wherever on its plate the pointer took hold: the pointer keeps its
  // place on the plate, so the label does not jump to the pointer when the drag starts.
  const middle = worldToScreen(route.labelAt)
  const grab = middle && !middle.behind ? { x: middle.x - e.clientX, y: middle.y - e.clientY } : { x: 0, y: 0 }

  /** Where the app would put the label: asked once, when the press first travels (nothing else changes meanwhile). */
  let home: Vec3 | null | undefined
  let put = before
  /**
   * What a text that cannot go anywhere has said in this drag: it says why once (as a pull that cannot be done
   * does, edgeDrags.ts), and only while it stands where it stood.
   */
  let said: string | null = null

  return beginHandleDrag(e, {
    handleId: 'label',
    gesture: 'move',
    cursor: 'grabbing',
    update: (input) => {
      const now = apartOnStage(useDoc.getState().doc)
      const line = getRoutes(now).get(edgeId)
      const ray = rayAt(input.clientX + grab.x, input.clientY + grab.y)
      const nearest = line && ray ? rayToPolyline(ray, line.samples) : null
      if (!line || !nearest) return
      if (home === undefined) home = appLabelPlace(now, edgeId)
      const mine = home
      // Clear of the ends in the drawing's units (the shape, the head) and on the screen (what takes a press there).
      const inUnits = clearShares(line, plate, heads)
      const clear = widerClear(inUnits, seenClearShares(line, plate, END_TAKEN_PX, seenPlace))
      // The app's place is asked of the place nearest the pointer as it is, before anything is kept clear: the
      // app's own place may lie where a dragged text may not stand, and stays the app's to give (`draggedShare`).
      const homeAt = mine ? shareNearest(line, mine) : null
      const nearHome = (share: number): boolean => !!mine && seenWithin(line.pointAt(share), mine, LABEL_MAGNET_PX)
      // And so is the place the text had of its own at the press: a person may have put it where a dragged text
      // may not stand at this zoom, and it stays there until the pointer's place is clear.
      const stood = before === undefined ? null : line.pointAt(before)
      const own: OwnPlace | null =
        before === undefined || stood === null
          ? null
          : { share: before, near: (share) => seenWithin(line.pointAt(share), stood, LABEL_MAGNET_PX) }
      put = draggedShare(shareNearest(line, nearest.point), clear, homeAt, nearHome, own)
      putLabel(edgeId, put)
      if (said === null && put === before && heldFast(clear, homeAt, nearHome)) {
        // Nearer, the line is longer on the screen and the text has room, unless it is as long as its line.
        said = nothingClear(inUnits) ? LABEL_SAYS.noRoom : LABEL_SAYS.zoomIn
        useUI.getState().toast(said)
      }
    },
    release: () => {
      // Back where it was (or the app's to place, as before) is no change: nothing to undo.
      if (put === before) return 'cancel'
      if (put === undefined) {
        // One sentence for one drag: what a held text said before it went back does not stay up beside this.
        const ui = useUI.getState()
        const held = said === null ? undefined : ui.toasts.find((toast) => toast.message === said)
        if (held) ui.dismissToast(held.id)
        ui.toast(LABEL_SAYS.back)
      }
      return 'commit'
    },
  })
}

/**
 * True where a place of a connector's line is seen under the plate of the connector's label by a camera turned
 * as `camera` is. The plate lies flat and north-up in the flat view and faces the camera in the 3D view, so it
 * is upright on the screen either way: the place is measured from the label's middle along the camera's own
 * right and up, and asked of the plate's own hit test (interaction/edgeBody.ts `onLabel`), which is the one a
 * press is asked of.
 *
 * The faint dot in the middle of a leg is not offered there (EdgeHandles.tsx). The place the app chooses for a
 * label is the middle of its longest leg, so that dot stood on the text of every selected connector and took
 * the press meant for the label: the line was pulled and the label stayed. The line is still pulled anywhere
 * beside the label, and a label put elsewhere leaves the dot of its leg free.
 */
export function underLabel(
  edge: Pick<EdgeItem, 'label'> & SaysTextSize,
  labelAt: Vec3,
  at: Vec3,
  camera: { quaternion: { x: number; y: number; z: number; w: number } },
  // For very short connectors: with `spare` the place
  // is asked of the plate AS IT IS DRAWN and that many world units round it, not of the plate a quarter larger
  // that a press is asked of (`onLabel`). A bend point right beside a text asks so.
  spare?: number,
): boolean {
  const { x, y, z, w } = camera.quaternion
  const dx = at.x - labelAt.x
  const dy = at.y - labelAt.y
  const dz = at.z - labelAt.z
  // Along the camera's right and along its up: the first two columns of the turn its quaternion stands for.
  const across = dx * (1 - 2 * (y * y + z * z)) + dy * 2 * (x * y + z * w) + dz * 2 * (x * z - y * w)
  const up = dx * 2 * (x * y - z * w) + dy * (1 - 2 * (x * x + z * z)) + dz * 2 * (y * z + x * w)
  // For very short connectors: the plate as it is drawn, when asked so.
  if (spare !== undefined) return onLabel(edge, { across, up }, spare)
  return onLabel(edge, { across, up })
}

/**
 * True where a pointer ray passes over the plate of a connector's label, for a camera turned as `camera` is (the
 * scene's own when none is given). The ray is taken at the label's own depth along the camera's line of sight,
 * and asked as `underLabel` asks.
 *
 * A bend point's handle that stands beside the plate is asked this (EdgeHandles.tsx, the grip's `overBody`):
 * over the plate it is grabbed only on what is drawn of it, so its extra reach, which is as wide as a small
 * plate is high, takes no press that is on the text.
 */
export function overLabel(
  edge: Pick<EdgeItem, 'label'> & SaysTextSize,
  labelAt: Vec3,
  ray: Ray3,
  camera: { quaternion: { x: number; y: number; z: number; w: number } } | null | undefined = bridge.root?.camera,
): boolean {
  if (!camera) return false
  const { x, y, z, w } = camera.quaternion
  // The way the camera looks: the third column of the turn its quaternion stands for, the other way round.
  const sight = { x: -2 * (x * z + y * w), y: -2 * (y * z - x * w), z: -(1 - 2 * (x * x + y * y)) }
  const toward = ray.direction.x * sight.x + ray.direction.y * sight.y + ray.direction.z * sight.z
  if (!(Math.abs(toward) > 1e-9)) return false
  const depth =
    ((labelAt.x - ray.origin.x) * sight.x + (labelAt.y - ray.origin.y) * sight.y + (labelAt.z - ray.origin.z) * sight.z) / toward
  const at = {
    x: ray.origin.x + ray.direction.x * depth,
    y: ray.origin.y + ray.direction.y * depth,
    z: ray.origin.z + ray.direction.z * depth,
  }
  return underLabel(edge, labelAt, at, camera)
}
