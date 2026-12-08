import { useSyncExternalStore } from 'react'
import { prefersReducedMotion } from '../../scene/stage/sheets/pulse'

const LESS_MOTION = '(prefers-reduced-motion: reduce)'

/** Tells a reader when the system begins or ends asking for less motion; a page that cannot be asked is never told. */
function hearLessMotion(reader: () => void): () => void {
  if (typeof matchMedia !== 'function') return () => {}
  const asked = matchMedia(LESS_MOTION)
  asked.addEventListener('change', reader)
  return () => asked.removeEventListener('change', reader)
}

/**
 * Whether the system asks for less motion, for a part of Settings that says so under its row of what moves:
 * whatever is chosen there, nothing moves then. Drawn again when the system's answer changes.
 */
export function useLessMotionAsked(): boolean {
  return useSyncExternalStore(hearLessMotion, prefersReducedMotion)
}
