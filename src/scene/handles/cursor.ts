/**
 * Mouse cursor for handles.
 *
 * Other parts of the app also set the stage cursor (tools, panning, hovering shapes). Rather than fight over one
 * inline style, handles add a stylesheet rule that outranks it while the pointer is on a handle, and remove the
 * rule afterwards, which leaves whatever cursor the rest of the app wanted untouched.
 * While a handle is being dragged the rule covers the whole page, so the cursor does not flicker when the
 * pointer wanders over a panel.
 */

const STYLE_ID = 'arch3d-handle-cursor'

let hoverCursor: string | null = null
let dragCursor: string | null = null

function sync(): void {
  if (typeof document === 'undefined') return
  const existing = document.getElementById(STYLE_ID)
  const css = dragCursor
    ? `*, *::before, *::after { cursor: ${dragCursor} !important; }`
    : hoverCursor
      ? `canvas { cursor: ${hoverCursor} !important; }`
      : null
  if (!css) {
    existing?.remove()
    return
  }
  const style = existing ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: STYLE_ID }))
  if (style.textContent !== css) style.textContent = css
}

/** Cursor to show while the pointer rests on a handle (null: none of ours). */
export function setHoverCursor(cursor: string | null): void {
  if (hoverCursor === cursor) return
  hoverCursor = cursor
  sync()
}

/** Cursor to show everywhere while a handle is being dragged (null: no drag). */
export function setDragCursor(cursor: string | null): void {
  if (dragCursor === cursor) return
  dragCursor = cursor
  sync()
}

export function clearHandleCursors(): void {
  hoverCursor = null
  dragCursor = null
  sync()
}

const ROTATE_ICON =
  "<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' " +
  "stroke-linecap='round' stroke-linejoin='round'>" +
  "<g stroke='#ffffff' stroke-width='4.5'><path d='M18.4 12a6.4 6.4 0 1 1-1.9-4.5'/><path d='M18.6 4.6v3.6H15'/></g>" +
  "<g stroke='#10141c' stroke-width='2'><path d='M18.4 12a6.4 6.4 0 1 1-1.9-4.5'/><path d='M18.6 4.6v3.6H15'/></g>" +
  '</svg>'

/** A turning-arrow cursor for the rotate knob (CSS has none built in); falls back to the grab hand. */
export const ROTATE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(ROTATE_ICON)}") 12 12, grab`
