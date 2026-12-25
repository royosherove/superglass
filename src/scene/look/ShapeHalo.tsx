import { useFrame, useThree } from '@react-three/fiber'
import { memo, useCallback, useEffect, useMemo, useRef } from 'react'
import { DoubleSide, Color as ThreeColor } from 'three'
import type { Mesh, MeshBasicMaterial } from 'three'
import type { Relief } from '../../art/relief'
import { bodyOutlines } from '../../geometry/shapes3d'
import { haloShown, SHAPE_HALO } from '../../look/glow'
import type { SaysGlow } from '../../look/glow'
import type { CornerHanded } from '../../model/radiusWord'
import type { Color, ShapeKind, Size3, Vec2 } from '../../model/types'
import { artOutlines } from '../nodes/artOutline'
import { noRaycast, ORDER } from '../nodes/constants'
import { glowGeometry } from '../nodes/glow'
import { usePresencePaint } from '../nodes/presence'
import { ribbonGeometry } from '../nodes/ribbon'
import { SHAPE_HALO_NAME } from './names'
import { otherLightOnStage } from './standing'

export interface ShapeHaloProps {
  /** The style of the shape: how strongly it glows is read from it (`glowOf`). */
  style: SaysGlow
  kind: ShapeKind
  /** The size the outline of the shape is traced by: a zone's with its walls. */
  size: Size3
  /** The corners that the shape's style answers (`cornerHanded`): a radius, or cut straight. Absent: the corners of its kind. */
  radius?: CornerHanded
  /** The colour the shape glows in (`shapeHaloInk` of haloOfShape.ts). */
  color: Color
  /** The shape's own outline, for a shape made of artwork. */
  footprint?: readonly Vec2[] | null
  /** The relief of a shape made of artwork: the band goes round every part that the picture paints. */
  relief?: Relief | null
  /** How tall such a shape stands: the band lies round the top of it. */
  top?: number
  /** How faint the shape is drawn for being out of focus: 1 as usual. */
  opacity: number
}

/**
 * The standing halo of a shape whose style says glow: a soft band round its outline in its own colour, strongest
 * at the outline and gone at its reach. It lies level at the top of the shape, where the outline of a selected
 * shape is traced, so in 3D it reads as the glow of that shape and in the flat view it is the band round the
 * outline. It is part of the drawing (a picture shows it), stands inside its shape, so it goes where the shape
 * goes, and is as faint as the shape is drawn. It hides nothing, takes no pointer and asks for no frame at rest.
 */
export const ShapeHalo = memo(function ShapeHalo({ style, kind, size, radius, color, footprint, relief, top, opacity }: ShapeHaloProps) {
  const { width, depth, height } = size
  const level = Math.max(top ?? height, 1)
  const geometry = useMemo(() => {
    if (!footprint) return ribbonGeometry(bodyOutlines(kind, width, depth, radius), level, 1, -SHAPE_HALO.reach, [1, 0])
    const parts = relief ? artOutlines(relief) : []
    return glowGeometry(parts.length > 0 ? parts : [footprint], level, SHAPE_HALO.reach, 1)
  }, [footprint, relief, kind, width, depth, radius, level])
  useEffect(() => () => geometry.dispose(), [geometry])

  const band = useRef<Mesh>(null)
  const material = useRef<MeshBasicMaterial>(null)
  /** How faint the shape is drawn right now, as its shape says it (presence.ts). */
  const drawn = useRef(1)
  const scene = useThree((state) => state.scene)
  const lay = useCallback(() => {
    // With no background behind the scene there is nothing to glow against.
    const by = scene.background instanceof ThreeColor ? SHAPE_HALO.strength * haloShown(style, drawn.current * opacity, otherLightOnStage()) : 0
    if (band.current && band.current.visible !== by > 0) band.current.visible = by > 0
    if (material.current && material.current.opacity !== by) material.current.opacity = by
  }, [scene, style, opacity])
  usePresencePaint((shown) => {
    drawn.current = shown
    lay()
  })
  // Whether something else is lit is asked every frame that is drawn.
  useFrame(lay)

  // A glow that is set, changed or taken away shows in the next frame.
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    invalidate()
    return () => invalidate()
  }, [style.glow, invalidate])

  // Seen from above and from under, in one pass: a flat band has no back to draw first, and a second pass is a second draw call.
  return (
    <mesh ref={band} name={SHAPE_HALO_NAME} geometry={geometry} visible={false} renderOrder={ORDER.glow - 1} raycast={noRaycast}>
      <meshBasicMaterial ref={material} color={color} vertexColors transparent opacity={0} depthWrite={false} side={DoubleSide} forceSinglePass toneMapped={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
    </mesh>
  )
})
