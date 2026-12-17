import { SampleFrame, SampleShape } from './SampleFrame'
import { SAMPLE_INK, sheetOutline } from './sampleSketch'
import type { SheetFit } from './sheetFitChoices'

/** The ends of the drawing, which a sheet that fits the whole drawing spans. */
const DRAWING = [44, 196] as const
/** The two sheets, the upper first: the far edge of each and where its two shapes stand. */
const SHEETS = [
  { top: 8, shapes: [58, 84] },
  { top: 42, shapes: [146, 172] },
] as const

/**
 * Two layers, the shapes of the upper one at the left and those of the lower one at the right: each sheet goes
 * round its own shapes, or both are as wide as the drawing.
 */
export function SheetFitSample({ fit }: { fit: SheetFit }) {
  return (
    <SampleFrame says={fit}>
      {SHEETS.map(({ top, shapes }) => {
        const [left, right] = fit === 'whole' ? DRAWING : [shapes[0] - 14, shapes[1] + 24]
        return (
          <g key={top}>
            <path d={sheetOutline(left, right, top)} fill={SAMPLE_INK} fillOpacity={0.14} stroke={SAMPLE_INK} strokeOpacity={0.5} />
            {shapes.map((x) => (
              <SampleShape key={x} x={x} y={top + 5} />
            ))}
          </g>
        )
      })}
    </SampleFrame>
  )
}
