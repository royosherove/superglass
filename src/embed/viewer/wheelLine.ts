import { keyWord, PLATFORM } from '../../commands/registry'
import type { Platform } from '../../commands/registry'

/**
 * The one line that a diagram in a page says at the first plain wheel over it: the wheel scrolled the page,
 * and the line says how the diagram is zoomed. It names the key of the keyboard at hand.
 */

/** How long the line stands, in milliseconds. */
export const LINE_STANDS = 5000

export const wheelLine = (platform: Platform = PLATFORM): string => `To zoom the diagram, hold ${keyWord('Mod', platform)} and scroll, or pinch.`

/** A plate of its own colours, so that the line reads over any drawing; no press meets it. It stands where the bar of the reader stands (./readerBar.tsx). */
export const LINE_PLATE = {
  maxWidth: '100%',
  boxSizing: 'border-box',
  margin: '0',
  padding: '6px 12px',
  borderRadius: '6px',
  font: '14px/1.4 system-ui, sans-serif',
  textAlign: 'center',
  colorScheme: 'light dark',
  color: 'Canvas',
  background: 'CanvasText',
  opacity: '0.92',
  pointerEvents: 'none',
} as const
