import { SampleFrame, SampleShape } from './SampleFrame'
import { SAMPLE, SAMPLE_INK, SAMPLE_WORD } from './sampleSketch'
import { SKETCH_CANVAS } from './zoneWallSketch'

/** Where a text of a drawing stands: on a line, under a shape as its name, or beside the sheet of a layer as the layer's name. */
export type TextOn = 'line' | 'shape' | 'layer'

const MIDDLE = SAMPLE.width / 2
/** The ends of the short line that a word stands on; its arrowhead begins where it ends. */
const LINE = { from: 16, to: SAMPLE.width - 24 } as const

/** The sheet of a layer as the picture draws it: its four corners, the name standing under its near edge. */
const SHEET = `M${MIDDLE} 5L${MIDDLE + 40} 17L${MIDDLE} 29L${MIDDLE - 40} 17Z`

/**
 * One word at a text size of the drawing, its letters as many pixels high as the stage draws them at 100 per
 * cent: on a short line with its arrowhead, under a small shape, or under the sheet of a layer. A word larger than the picture is cut at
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
          {on === 'shape' ? <SampleShape x={MIDDLE - 14} y={6} size={28} /> : <path d={SHEET} fill="none" stroke={SAMPLE_INK} strokeWidth={1.5} />}
          <text {...word} y={40} dominantBaseline="hanging">
            {SAMPLE_WORD}
          </text>
        </>
      )}
    </SampleFrame>
  )
}
