import { Line } from '@react-three/drei'
import { memo, useEffect, useMemo, useRef } from 'react'
import { DoubleSide, Vector3 } from 'three'
import type { Group, Material, Mesh } from 'three'
import type { Relief } from '../../art/relief'
import { bodyOutlines, outlineLoops } from '../../geometry/shapes3d'
import type { CornerHanded } from '../../model/radiusWord'
import type { Color, ShapeKind, Size3, Vec2 } from '../../model/types'
import { selectionDrawn } from '../../store/canvasToolsHidden'
import { useUI } from '../../store/uiStore'
import { artOutlines } from './artOutline'
import { GLOW_MAX_SELECTED, GLOW_OPACITY, GLOW_WIDTH, HOVER_LINE_PX, noRaycast, ORDER, SELECTED_LINE_PX } from './constants'
import { glowGeometry } from './glow'
import { usePresencePaint } from './presence'
import { ribbonGeometry } from './ribbon'

export interface NodeHighlightProps {
  kind: ShapeKind
  size: Size3
  /** The corners that the shape's style answers (`cornerHanded`): a radius, or cut straight. Absent: the corners of its kind. */
  radius?: CornerHanded
  color: Color
  selected: boolean
  /**
   * The shape's own outline (`nodeFootprint`), for a shape whose kind alone does not give it: one made of
   * artwork. The marks follow it instead of the kind's outline.
   */
  footprint?: readonly Vec2[] | null
  /**
   * The relief of a shape made of artwork. With it the marks follow what the picture paints, part by part:
   * a footprint closes every gap, so traced as a line it would cut across the stage to whatever stands apart
   * from the body of the picture.
   */
  relief?: Relief | null
  /** How tall such a shape stands (`nodeStandingHeight`): its outline is traced round the top of it. */
  top?: number
}

/** The glow lies just above the plane the shape stands on. */
const GLOW_LIFT = 0.3

/**
 * What marks a shape as hovered or selected, beyond its recoloured border:
 * - its outline traced with a line of constant width on screen, drawn over everything, so the state can be
 *   seen however far the view is zoomed out and even when the shape is behind another one;
 * - for a selected shape, a soft glow on the ground around its footprint (not when a great many shapes are
 *   selected at once: the outlines say it, and hundreds of blended glows are slow to draw).
 * Editor-only: never rendered during a capture, never picked. A shape whose layer has faded to a ghost keeps
 * its marks, as faint as it is itself; one that has stepped back because something else is lit (the AI factory
 * interface) keeps them at full strength, so what is selected can always be told.
 */
export const NodeHighlight = memo(function NodeHighlight({ kind, size, radius, color, selected, footprint, relief, top }: NodeHighlightProps) {
  const { width, depth, height } = size
  // Artwork is traced round the top of its tallest slab, as a basic shape is traced round its top face: the
  // outline frames the whole relief from any side instead of cutting through it at the height of its base.
  const level = Math.max(top ?? height, 1)
  // What the marks of such a shape go round: every separate part of the picture, or its footprint when the
  // picture paints nothing to go round.
  const rings = useMemo(() => {
    if (!footprint) return null
    const parts = relief ? artOutlines(relief) : []
    return parts.length > 0 ? parts : [footprint]
  }, [footprint, relief])
  const traced = useMemo(
    () =>
      rings
        ?.filter((ring) => ring.length > 0)
        .map((ring) => {
          const loop = ring.map((p) => new Vector3(p.x, level, p.z))
          loop.push(loop[0].clone())
          return loop
        }) ?? null,
    [rings, level],
  )
  const loops = traced ?? outlineLoops(kind, size, radius)
  const glowing = useUI((s) => selected && selectionDrawn(s).nodeIds.length <= GLOW_MAX_SELECTED)
  const glow = useMemo(() => {
    if (!glowing) return null
    // Round a picture the glow has inside corners and gaps between parts to deal with (glow.ts); round a basic
    // shape it is a plain band.
    if (rings) return glowGeometry(rings, GLOW_LIFT, GLOW_WIDTH, GLOW_OPACITY)
    return ribbonGeometry(bodyOutlines(kind, width, depth, radius), GLOW_LIFT, 1, -GLOW_WIDTH, [GLOW_OPACITY, 0])
  }, [glowing, kind, width, depth, radius, rings])
  useEffect(() => () => glow?.dispose(), [glow])
  const marks = useRef<Group>(null)
  usePresencePaint((_shown, presence) => {
    // Every mark is blended already: only its strength changes. It is the strength of the shape's layer, not of
    // the shape as drawn: one that has stepped back for what is lit keeps its marks whole.
    marks.current?.traverse((object) => {
      const material = (object as Mesh).material as Material | undefined
      if (material && material.opacity !== presence) material.opacity = presence
    })
  })
  return (
    <group ref={marks}>
      {glow && (
        <mesh geometry={glow} renderOrder={ORDER.glow} raycast={noRaycast}>
          <meshBasicMaterial color={color} vertexColors transparent depthWrite={false} side={DoubleSide} toneMapped={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
        </mesh>
      )}
      {loops.map((loop, index) => (
        <Line
          key={index}
          points={loop}
          color={color}
          lineWidth={selected ? SELECTED_LINE_PX : HOVER_LINE_PX}
          transparent
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
          renderOrder={ORDER.outline}
          raycast={noRaycast}
        />
      ))}
    </group>
  )
})
