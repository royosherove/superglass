import type { LoopTrip } from '../../geometry/homeLoopArch'
import { SampleFrame, SampleShape } from './SampleFrame'
import { SAMPLE_INK } from './sampleSketch'

/** The middles of the two shapes of the loop, the first at the left. */
const [FIRST, SECOND] = [46, 194]
/** The floor that the shapes stand on. */
const FLOOR = 60

/**
 * A loop between two shapes as the 3D view draws it: the chosen trip is the arch over them, its arrowhead where
 * it lands, and the other trip is the dashed line on the floor, which points the other way.
 */
export function LoopArchSample({ trip }: { trip: LoopTrip }) {
  const [from, to] = trip === 'wayOut' ? [FIRST, SECOND] : [SECOND, FIRST]
  /** Along the floor from where the arch lands, back to where it left. */
  const back = Math.sign(from - to)
  const [leaves, lands] = [to + 16 * back, from - 16 * back]
  return (
    <SampleFrame says={trip}>
      <SampleShape x={FIRST - 10} y={FLOOR - 24} size={20} />
      <SampleShape x={SECOND - 10} y={FLOOR - 24} size={20} />
      <path d={`M${from} ${FLOOR - 28}C${from} 0 ${to} 0 ${to} ${FLOOR - 32}`} fill="none" stroke={SAMPLE_INK} strokeWidth={2} />
      <path d={`M${to - 4.5} ${FLOOR - 34}L${to} ${FLOOR - 26}L${to + 4.5} ${FLOOR - 34}Z`} fill={SAMPLE_INK} />
      <path d={`M${leaves} ${FLOOR}H${lands - 6 * back}`} fill="none" stroke={SAMPLE_INK} strokeWidth={1.5} strokeDasharray="5 4" />
      <path d={`M${lands - 7 * back} ${FLOOR - 4}L${lands} ${FLOOR}L${lands - 7 * back} ${FLOOR + 4}Z`} fill={SAMPLE_INK} />
    </SampleFrame>
  )
}
