import type { GestureKind, Tool } from '../../store/uiStore'

/** Everything the stage cursor depends on. */
export interface CursorState {
  exporting: boolean
  tool: Tool
  /** Space is held: dragging pans. */
  panHeld: boolean
  gesture: GestureKind | null
  /** A pointer is held down on the stage. */
  pressed: boolean
  /** The pointer is over a shape or a connector that reacts. */
  hovering: boolean
  /** The pointer is over a connection dot. */
  overDot: boolean
  /** The pointer is on the end of a connector that a press would take hold of. */
  overEnd?: boolean
  /** The pointer is on a piece of work of a run: a click there follows it. */
  onWork?: boolean
  /**
   * The pointer is on a connector's line where a pull would do something, and this is the cursor that says what:
   * the two-way arrow square to a leg that would slide (`ns-resize` over a level leg, `ew-resize` over an
   * upright one, in the flat view), `move` where a bend point would be made and in the 3D view.
   */
  pull?: string | null
}

/**
 * The CSS cursor for the stage. An empty string means "nothing to say": the stage then shows whatever an
 * ancestor or the canvas asks for, which is how the handles show their own resize and rotate cursors.
 */
export function cursorFor(s: CursorState): string {
  if (s.exporting) return ''
  if (s.gesture === 'move' || s.gesture === 'pan' || s.gesture === 'orbit') return 'grabbing'
  if (s.gesture === 'connect' || s.gesture === 'homeLoop') return 'crosshair'
  if (s.gesture === 'marquee') return 'default'
  // Resizing, rotating, lifting: whoever runs that gesture owns the cursor.
  if (s.gesture) return ''
  if (s.tool === 'hand' || s.panHeld) return s.pressed ? 'grabbing' : 'grab'
  if (s.tool === 'place' || s.tool === 'connect') return 'crosshair'
  if (s.overDot) return 'crosshair'
  // The cursor of the handle that appears on that end once it is held.
  if (s.overEnd) return 'grab'
  // A piece of work takes a click as a shape and a connector do, and says so the same way. On work the press
  // is the work's: no pull begins there.
  if (s.onWork) return 'pointer'
  // A connector's line says beforehand what a pull would do; where nothing can be pulled it is as any connector.
  if (s.hovering && s.pull) return s.pull
  if (s.hovering) return 'pointer'
  return ''
}
