import { useSyncExternalStore } from 'react'
import { browserKey, saveText, savedNumber } from '../store/browserMemory'

/**
 * How wide the side panel is. It is one width for every tab (Design, Agent), so that choosing a tab never moves
 * the stage, its bars or the tabs themselves; the person makes the panel wider by dragging its edge (App.tsx),
 * and the width they left it at is remembered in this browser, as the theme is.
 *
 * This is the width asked for. A window too narrow for it shows the panel narrower and keeps the stage its room
 * (shell.css); the width comes back when the window is wide again.
 */

/** The width the panels are designed for (`--panel-w` in tokens.css). The column is never narrower. */
export const SIDE_PANEL_MIN = 296

/** Room for a conversation with an agent or a long property, and still a panel beside a stage. */
export const SIDE_PANEL_MAX = 640

/** How far one press of an arrow key moves the panel's edge. */
export const SIDE_PANEL_STEP = 16

const STORAGE = browserKey('sidePanelWidth')

/** A width the panel can have: whole pixels between the standard width and the widest. */
export function clampSidePanelWidth(width: number): number {
  if (!Number.isFinite(width)) return SIDE_PANEL_MIN
  return Math.min(SIDE_PANEL_MAX, Math.max(SIDE_PANEL_MIN, Math.round(width)))
}

let width = clampSidePanelWidth(savedNumber(STORAGE, SIDE_PANEL_MIN))
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The width asked for, in pixels. */
export function sidePanelWidth(): number {
  return width
}

/** `sidePanelWidth` for a component: it renders again when the width changes. */
export function useSidePanelWidth(): number {
  return useSyncExternalStore(subscribe, sidePanelWidth)
}

/**
 * Sets the width (clamped). `remember: false` is for the middle of a drag: the width is shown, and written to the
 * browser's storage once, when the drag ends.
 */
export function setSidePanelWidth(next: number, { remember = true }: { remember?: boolean } = {}): void {
  const clamped = clampSidePanelWidth(next)
  if (clamped !== width) {
    width = clamped
    for (const l of listeners) l()
  }
  if (remember) saveText(STORAGE, String(width))
}
