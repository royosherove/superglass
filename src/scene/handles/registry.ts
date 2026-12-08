import type * as THREE from 'three'
import type { Vec3 } from '../../model/types'
import { bridge, worldToScreen } from '../bridge'
import { useHandleState } from './handleStore'

/**
 * A list of the handles currently on screen and where they are.
 *
 * Handles are drawn in WebGL, so nothing in the DOM says where they are. This list is what makes them
 * reachable from outside the scene: browser tests find a handle to drag by its id, and anything that floats
 * near the selection (a toolbar, say) can ask how much room the handles take up.
 *
 *   window.__arch3dHandles.list()   → [{ id: 'resize:se', x, y, reach }, …]   where to grab each visible handle,
 *                                      in client pixels
 *   window.__arch3dHandles.bounds() → { left, top, right, bottom } | null     the room they take up on screen
 *   window.__arch3dHandles.state()  → { hovered, pressed, dragging, inHand, givenBack }   which one the pointer is on /
 *                                      dragging, the bend point in hand, whether a drag would give its points back
 */

/** Where a handle is, in world space, for a camera: one point for a dot, the two ends for an arrow. */
export type HandleExtent = (camera: THREE.Camera, viewportHeight: number) => { a: Vec3; b?: Vec3 } | null

export interface HandleEntry {
  id: string
  /** Null while the handle is hidden. */
  extent: HandleExtent
  /** How far it reaches around that point / line on screen, in pixels. */
  reach: number
}

export interface HandleScreenPoint {
  id: string
  x: number
  y: number
  reach: number
}

export interface ScreenBounds {
  left: number
  top: number
  right: number
  bottom: number
}

const entries = new Map<string, HandleEntry>()

/** Adds a handle to the list; returns the function that removes it again. */
export function registerHandle(entry: HandleEntry): () => void {
  entries.set(entry.id, entry)
  return () => {
    if (entries.get(entry.id) === entry) entries.delete(entry.id)
  }
}

/** The ends of every visible handle in client pixels (a dot has one end, an arrow two). */
export function visibleHandles(): Array<{ entry: HandleEntry; ends: Array<{ x: number; y: number }> }> {
  const root = bridge.root
  if (!root) return []
  const out: Array<{ entry: HandleEntry; ends: Array<{ x: number; y: number }> }> = []
  for (const entry of entries.values()) {
    const where = entry.extent(root.camera, root.size.height)
    if (!where) continue
    const ends: Array<{ x: number; y: number }> = []
    for (const world of where.b ? [where.a, where.b] : [where.a]) {
      const screen = worldToScreen(world)
      if (screen && !screen.behind) ends.push({ x: screen.x, y: screen.y })
    }
    if (ends.length > 0) out.push({ entry, ends })
  }
  return out
}

/** Where to grab every visible handle, in client pixels: its centre, or the middle of an arrow. */
export function handleScreenPoints(): HandleScreenPoint[] {
  return visibleHandles().map(({ entry, ends }) => ({
    id: entry.id,
    x: ends.reduce((sum, p) => sum + p.x, 0) / ends.length,
    y: ends.reduce((sum, p) => sum + p.y, 0) / ends.length,
    reach: entry.reach,
  }))
}

/** The rectangle, in client pixels, that the visible handles occupy; null when there are none. */
export function handleScreenBounds(): ScreenBounds | null {
  let bounds: ScreenBounds | null = null
  for (const { entry, ends } of visibleHandles()) {
    for (const p of ends) {
      const box = { left: p.x - entry.reach, top: p.y - entry.reach, right: p.x + entry.reach, bottom: p.y + entry.reach }
      bounds = bounds
        ? {
            left: Math.min(bounds.left, box.left),
            top: Math.min(bounds.top, box.top),
            right: Math.max(bounds.right, box.right),
            bottom: Math.max(bounds.bottom, box.bottom),
          }
        : box
    }
  }
  return bounds
}

if (typeof window !== 'undefined') {
  const api = {
    list: handleScreenPoints,
    bounds: handleScreenBounds,
    state: () => {
      const { hovered, pressed, dragging, inHand, givenBack } = useHandleState.getState()
      return { hovered, pressed, dragging, inHand, givenBack: givenBack !== null }
    },
  }
  ;(window as unknown as { __arch3dHandles: typeof api }).__arch3dHandles = api
}
