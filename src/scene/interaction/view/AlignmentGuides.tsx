import { useMemo } from 'react'
import { backgroundOf } from '../../../model/backgroundOf'
import { selectionColor } from '../../../model/colors'
import { useDoc } from '../../../store/docStore'
import type { GuideLine } from '../snapping'
import { useVisuals } from '../visuals'
import { FatLine } from './FatLine'
import { RENDER_ORDER } from './screen'

/** How far a guide runs past the shapes it lines up, so it reads as a line and not as part of an outline. */
const OVERSHOOT = 12

function Guide({ guide, y, color }: { guide: GuideLine; y: number; color: string }) {
  const { axis, at, from, to } = guide
  const points = useMemo(
    () =>
      axis === 'x'
        ? [at, y, from - OVERSHOOT, at, y, to + OVERSHOOT]
        : [from - OVERSHOOT, y, at, to + OVERSHOOT, y, at],
    [axis, at, from, to, y],
  )
  return <FatLine points={points} color={color} width={1} renderOrder={RENDER_ORDER.guide} />
}

/** The smart guides shown while a dragged shape lines up with others on its layer. */
export function AlignmentGuides() {
  const guides = useVisuals((s) => s.guides)
  const y = useVisuals((s) => s.guidesY)
  const background = useDoc((s) => backgroundOf(s.doc))
  if (guides.length === 0) return null
  const color = selectionColor(background)
  return (
    <>
      {guides.map((guide, i) => (
        <Guide key={`${guide.axis}${i}`} guide={guide} y={y} color={color} />
      ))}
    </>
  )
}
