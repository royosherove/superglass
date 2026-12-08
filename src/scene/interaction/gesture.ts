import type { PointerSample } from './pointer'

/**
 * One pointer gesture on the stage, from press to release: moving shapes, dragging a marquee, drawing a
 * connection, dropping an armed shape. The controller owns the listeners and feeds the gesture; the gesture
 * owns what the pointer movement means.
 */
export interface Gesture {
  /** The pointer driving the gesture. Events from other pointers are ignored. */
  readonly pointerId: number
  /**
   * False for a gesture that leaves the camera alone (a finger on empty space: the camera pans with it).
   * It may turn true while the gesture runs: a finger on a shape leaves the camera listening until it starts
   * to drag, since it may yet be the first finger of a pinch. It never turns false again.
   */
  readonly ownsCamera: boolean
  /** True once the pointer has travelled past the click threshold. */
  readonly dragging: boolean
  /** True while the gesture waits, with the pointer up, for a second click (connecting by click, then click). */
  readonly pending: boolean
  move(p: PointerSample): void
  /** The pointer was released. 'pending' keeps the gesture alive with the pointer up. */
  release(p: PointerSample): 'done' | 'pending'
  /** Abort, restoring whatever the gesture changed. */
  cancel(): void
  /**
   * The pointer is lost for good (the window lost focus mid-drag, so the release will never arrive).
   * Gestures that have visibly changed something keep what the person was looking at; the rest just stop.
   */
  interrupt(): void
  /** The modifier keys changed while the pointer stood still. */
  modifiers?(p: PointerSample): void
  /** A new press arrived while the gesture was pending. */
  press?(pointerId: number, p: PointerSample): void
}
