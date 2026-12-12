import { memo, useMemo } from 'react'
import { shownSpans } from '../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import type { Color, NodeItem } from '../../model/types'
import { EdgeHead } from '../edges/EdgeHead'
import { EdgeLine } from '../edges/EdgeLine'
import type { EdgeFade } from '../edges/fade'
import { DIMMED_OPACITY, MIN_LINE_PX } from '../edges/look'
import { useEdgeOutOfFocus } from '../edges/rules'
import type { EdgeLayers } from '../edges/rules'
import { tintOn } from '../edges/tint'
import { HOME_LOOP_LOOK, ringHeads, spanSegments } from './drawn'

export interface HomeLoopMeshProps {
  laid: LaidHomeLoop
  /** Its two shapes: the line is drawn outside their outlines and leaves a gap at the names under them. */
  home: NodeItem
  end: NodeItem
  /** The loop's own colour, as its diagram says it. */
  color: Color
  /** The scene's background colour. */
  background: Color
  /** The height of the plane of its home's layer. */
  level: number
  /** Its depth bias, so that two loops that cross at one height do not fight over the crossing. */
  depthBias: number
}

const noGlow = () => 0
const noTint = () => null

/**
 * One loop on its layer: ONE line along what of its ellipse is shown and at most two arrowheads, drawn with the
 * connector's own line and head. It glows in no run, wears no lens and takes no pointer.
 *
 * A loop that lies as it lay is handed the very entry it had (geometry/homeLoopLayout.ts), and a shape that did
 * not change is the object it was: so a loop is rendered again only when it lies otherwise or one of its two
 * shapes changed (its outline or its name may have), however often its diagram is laid out.
 */
export const HomeLoopMesh = memo(function HomeLoopMesh({ laid, home, end, color, background, level, depthBias }: HomeLoopMeshProps) {
  const y = level + HOME_LOOP_LOOK.lift
  const spans = useMemo(() => shownSpans(laid, home, end), [laid, home, end])
  const segments = useMemo(() => spanSegments(laid, [...spans.wayOut, ...spans.wayBack], y), [laid, spans, y])
  const heads = useMemo(() => ringHeads(laid, spans, y), [laid, spans, y])
  const layers = useMemo<EdgeLayers>(() => ({ source: home.layerId, target: end.layerId }), [home.layerId, end.layerId])
  const outOfFocus = useEdgeOutOfFocus(layers)
  const fade = useMemo<EdgeFade>(() => ({ layers, opacity: outOfFocus ? DIMMED_OPACITY : 1 }), [layers, outOfFocus])
  const drawnIn = tintOn(color, background)
  return (
    <group name={`home-loop:${laid.id}`}>
      {segments.length > 0 && (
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
      )}
      {heads.map((head, at) => (
        <EdgeHead key={at} head={head} color={drawnIn} depthBias={depthBias} fade={fade} glow={noGlow} glowColor={null} tint={noTint} />
      ))}
    </group>
  )
})
