import { SampleFrame, SampleShape } from './SampleFrame'
import { SAMPLE, SAMPLE_INK, SAMPLE_WORD } from './sampleSketch'
import { SKETCH_CANVAS } from './zoneWallSketch'

/** Where a text of a drawing stands: on a line, or under a shape as its name. */
export type TextOn = 'line' | 'shape'

const MIDDLE = SAMPLE.width / 2
/** The ends of the short line that a word stands on; its arrowhead begins where it ends. */
const LINE = { from: 16, to: SAMPLE.width - 24 } as const

/**
 * One word at a text size of the drawing, its letters as many pixels high as the stage draws them at 100 per
 * cent: on a short line with its arrowhead, or under a small shape. A word larger than the picture is cut at
 * the edge of the picture.
 */
export function TextSizeSample({ size, on }: { size: number; on: TextOn }) {
  const word = { x: MIDDLE, fontSize: size, fill: SAMPLE_INK, textAnchor: 'middle' } as const
  return (
    <SampleFrame says={String(size)}>
      {on === 'line' ? (
        <>
          <path d={`M${LINE.from} ${SAMPLE.height / 2}H${LINE.to}`} stroke={SAMPLE_INK} strokeWidth={1.5} />
          <path d={`M${LINE.to - 1} ${SAMPLE.height / 2 - 4}l9 4l-9 4Z`} fill={SAMPLE_INK} />
          <text {...word} y={SAMPLE.height / 2} dominantBaseline="central" stroke={SKETCH_CANVAS} strokeWidth={6} paintOrder="stroke">
            {SAMPLE_WORD}
          </text>
        </>
      ) : (
        <>
          <SampleShape x={MIDDLE - 14} y={6} size={28} />
          <text {...word} y={40} dominantBaseline="hanging">
            {SAMPLE_WORD}
          </text>
        </>
      )}
    </SampleFrame>
  )
}
