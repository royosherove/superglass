import type { Shown } from '../../startEnd/flag/choice'
import { SampleFrame, SampleShape } from './SampleFrame'
import { SAMPLE_INK, sheetOutline } from './sampleSketch'
import { SKETCH_CANVAS } from './zoneWallSketch'

/** The far edges of the two sheets, the upper first. */
const SHEETS = [8, 42] as const
/** The ends of the near edge of a sheet. */
const [LEFT, RIGHT] = [78, 204]

/**
 * Two layers whose sheets are hidden, each a dashed outline with its shapes: with the names shown each keeps
 * its name tab at its left, and without them nothing says which layer is which.
 */
export function LayerNamesSample({ shown }: { shown: Shown }) {
  return (
    <SampleFrame says={shown}>
      {SHEETS.map((top) => (
        <g key={top}>
          <path d={sheetOutline(LEFT, RIGHT, top)} fill="none" stroke={SAMPLE_INK} strokeOpacity={0.35} strokeDasharray="3 4" />
          {[112, 142, 172].map((x) => (
            <SampleShape key={x} x={x} y={top + 5} />
          ))}
          {shown === 'always' && (
            <>
              <rect x={LEFT - 46} y={top + 9} width={40} height={12} rx={3} fill={SAMPLE_INK} fillOpacity={0.85} />
              <path d={`M${LEFT - 40} ${top + 15}h28`} stroke={SKETCH_CANVAS} strokeWidth={2} />
            </>
          )}
        </g>
      ))}
    </SampleFrame>
  )
}
