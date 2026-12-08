import { bridge } from '../bridge'

/**
 * Lighting a handle that appears under a pointer that is not moving.
 *
 * The scene works out what the pointer is on only when the pointer moves. So a handle that comes into being
 * right under it (the end of a connector that was just clicked, the corner of a shape that was just selected
 * from the keyboard) would stay unlit, under the wrong cursor, until the pointer moved a pixel. And one that
 * moves away from under it (undo, redo, a nudge from the keyboard) would stay lit. Whenever handles appear,
 * whenever a press on one ends, and whenever the document changes while handles are on screen (Handles.tsx),
 * the scene is asked to look again where the pointer rests.
 *
 * It is the scene's own look (react-three-fiber replays the last pointer event as a move), so what it finds is
 * hovered exactly as if the pointer had moved there: it is un-hovered again the ordinary way when the pointer
 * leaves, and whatever lies behind a handle stops being hovered.
 */

/** True when two positions on screen are the same pixel, give or take rounding. */
export function samePixel(ax: number, ay: number, bx: number, by: number): boolean {
  return Math.abs(ax - bx) <= 1 && Math.abs(ay - by) <= 1
}

/**
 * Whether the pointer is at rest where the scene last heard of it: over the stage, no button down, and on the
 * very pixel of that last event. Anything else is not ours to re-judge: a button that is down belongs to the
 * press or the drag in progress, and a pointer that has gone on to a panel is not on the scene at all.
 */
export function pointerRests(
  last: { clientX: number; clientY: number; buttons: number } | null | undefined,
  pointer: { clientX: number; clientY: number; overStage: boolean },
): boolean {
  return !!last && pointer.overStage && last.buttons === 0 && samePixel(last.clientX, last.clientY, pointer.clientX, pointer.clientY)
}

let pending = false

/**
 * Asks the scene to look again at what is under the pointer, once, on the next frame: by then the handles that
 * are appearing have appeared and the release that ended a press has reached the scene.
 */
export function refreshHoverSoon(): void {
  if (pending || typeof requestAnimationFrame !== 'function') return
  pending = true
  requestAnimationFrame(() => {
    pending = false
    const root = bridge.root
    if (!root || !pointerRests(root.internal.lastEvent.current, bridge.pointer)) return
    root.events.update?.()
  })
}
