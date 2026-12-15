import { Html } from '@react-three/drei'
import { useMemo } from 'react'
import type { CSSProperties } from 'react'
import type { Vec3 } from '../../model/types'
import { PLATE_ASIDE, PLATE_BESIDE, PLATE_LIFT, PLATE_WRAP } from './metrics'

/**
 * The small label next to a handle that says what it is doing: the angle while rotating, the size while
 * resizing, the height or lift while dragging up and down (and on hover, so the two vertical handles can be
 * told apart before anything is dragged).
 *
 * It is HTML over the canvas rather than text in the scene: it stays crisp at any zoom and takes its look from
 * the same tokens as the rest of the interface.
 */

/**
 * Where the label goes relative to its world point, always clear of the cursor:
 * - above: up and to the right (next to a handle being dragged, or the foot of the upright arrow)
 * - aboveLeft: its mirror, up and to the left (the height's plate where the stage has no room for it on the
 *   right; the sentence of the upright arrow; the rotate knob's angle where the height's handle stands beside it)
 * - beside: straight to the right (next to the rotate knob, which sits right under the floating toolbar)
 */
export type ReadoutPlace = 'above' | 'aboveLeft' | 'beside'

const SHIFT: Record<ReadoutPlace, string> = {
  above: `translate3d(${PLATE_ASIDE}px, calc(-100% - ${PLATE_LIFT}px), 0)`,
  aboveLeft: `translate3d(calc(-100% - ${PLATE_ASIDE}px), calc(-100% - ${PLATE_LIFT}px), 0)`,
  beside: `translate3d(${PLATE_BESIDE}px, -50%, 0)`,
}

const BADGE: CSSProperties = {
  padding: '3px 7px',
  borderRadius: 'var(--radius-sm)',
  background: 'var(--bg-raised)',
  color: 'var(--text)',
  boxShadow: 'var(--shadow-pop)',
  font: '600 var(--text-sm) / 1.3 var(--font-label)',
  fontVariantNumeric: 'tabular-nums',
  letterSpacing: '0.01em',
  // As wide as its words up to PLATE_WRAP, where a sentence breaks into lines: the box it is drawn in has no width.
  whiteSpace: 'normal',
  width: 'max-content',
  maxWidth: PLATE_WRAP,
  pointerEvents: 'none',
  userSelect: 'none',
}

/** Like a tooltip: over the floating bars (the overlay is at 20), under menus and dialogs (40 and up). */
const STACKING: [number, number] = [30, 30]

export interface ReadoutProps {
  /** World point the label is attached to. */
  at: Vec3
  text: string
  place?: ReadoutPlace
}

export function Readout({ at, text, place = 'above' }: ReadoutProps) {
  const style = useMemo(() => ({ ...BADGE, transform: SHIFT[place] }), [place])
  return (
    <Html position={[at.x, at.y, at.z]} zIndexRange={STACKING} style={style}>
      {text}
    </Html>
  )
}
