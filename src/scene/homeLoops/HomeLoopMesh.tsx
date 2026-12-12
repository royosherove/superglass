import { memo, useMemo } from 'react'
import { sameRing } from '../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import type { Color, ID } from '../../model/types'
import { EdgeHead } from '../edges/EdgeHead'
import { EdgeLine } from '../edges/EdgeLine'
import type { EdgeFade } from '../edges/fade'
import { DIMMED_OPACITY, MIN_LINE_PX } from '../edges/look'
import { useEdgeOutOfFocus } from '../edges/rules'
import type { EdgeLayers } from '../edges/rules'
import { tintOn } from '../edges/tint'
import { HOME_LOOP_LOOK, ringHeads, ringSegments } from './drawn'

export interface HomeLoopMeshProps {
  laid: LaidHomeLoop
  /** The loop's own colour, as its diagram says it. */
  color: Color
  /** The scene's background colour. */
  background: Color
  /** The height of the plane of its home's layer. */
  level: number
  homeLayerId: ID
  endLayerId: ID
  /** Its depth bias, so that two loops that cross at one height do not fight over the crossing. */
  depthBias: number
}

const noGlow = () => 0
const noTint = () => null

/** A loop that lies where it lay and looks as it looked is not rendered again, however often its diagram is laid out. */
function sameLoop({ laid: wasLaid, ...was }: HomeLoopMeshProps, { laid: nowLaid, ...now }: HomeLoopMeshProps): boolean {
  return sameRing(wasLaid, nowLaid) && (Object.keys(now) as (keyof typeof now)[]).every((key) => was[key] === now[key])
}

/**
 * One loop on its layer: a line round its whole ellipse and two arrowheads, drawn with the connector's own line
 * and head. It runs under its two shapes, glows in no run, wears no lens and takes no pointer.
 */
export const HomeLoopMesh = memo(function HomeLoopMesh({ laid, color, background, level, homeLayerId, endLayerId, depthBias }: HomeLoopMeshProps) {
  const y = level + HOME_LOOP_LOOK.lift
  const segments = useMemo(() => ringSegments(laid, y), [laid, y])
  const heads = useMemo(() => ringHeads(laid, y), [laid, y])
  const layers = useMemo<EdgeLayers>(() => ({ source: homeLayerId, target: endLayerId }), [homeLayerId, endLayerId])
  const outOfFocus = useEdgeOutOfFocus(layers)
  const fade = useMemo<EdgeFade>(() => ({ layers, opacity: outOfFocus ? DIMMED_OPACITY : 1 }), [layers, outOfFocus])
  const drawnIn = tintOn(color, background)
  return (
    <group name={`home-loop:${laid.id}`}>
      <EdgeLine
        segments={segments}
        color={drawnIn}
        width={HOME_LOOP_LOOK.width}
        dash={null}
        anchor={segments[0]}
        depthBias={depthBias}
        fade={fade}
        glow={noGlow}
        glowColor={null}
        halo={null}
        tint={noTint}
        haloTint={noTint}
        least={MIN_LINE_PX}
      />
      {heads.map((head, at) => (
        <EdgeHead key={at} head={head} color={drawnIn} depthBias={depthBias} fade={fade} glow={noGlow} glowColor={null} tint={noTint} />
      ))}
    </group>
  )
}, sameLoop)
