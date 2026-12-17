import type { ReactNode } from 'react'
import { SAMPLE, SAMPLE_INK } from './sampleSketch'
import { SKETCH_CANVAS } from './zoneWallSketch'

/** A shape of a sample: a small square, `x` and `y` its upper left corner. */
export function SampleShape({ x, y, size = 10 }: { x: number; y: number; size?: number }) {
  return <rect x={x} y={y} width={size} height={size} rx={size / 5} fill={SAMPLE_INK} fillOpacity={0.55} />
}

/**
 * A small still picture of one choice of Settings, under the line of its part: an svg drawn from the choice, on
 * the canvas colour of a new drawing, so that a person sees what the choice does while the dialog covers the
 * drawing. It is no control and never moves, and it says nothing to a screen reader: the choices on the line
 * name what it draws. `says` is the choice that it draws.
 */
export function SampleFrame({ says, children }: { says: string; children: ReactNode }) {
  return (
    <svg className="settings__sample" width={SAMPLE.width} height={SAMPLE.height} viewBox={`0 0 ${SAMPLE.width} ${SAMPLE.height}`} data-sample={says} aria-hidden="true">
      <rect width={SAMPLE.width} height={SAMPLE.height} fill={SKETCH_CANVAS} />
      {children}
    </svg>
  )
}
