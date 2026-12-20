/**
 * Stands in the viewer for the cursor of the handles (src/scene/handles/cursor.ts), which writes a style
 * element while the page runs. The still stage has no handle, and its frame lets no such element in.
 */
export function setHoverCursor(): void {}

export function setDragCursor(): void {}

export function clearHandleCursors(): void {}

/** The cursor of a knob that the viewer never shows: the plain hand that the app falls back to. */
export const ROTATE_CURSOR = 'grab'
