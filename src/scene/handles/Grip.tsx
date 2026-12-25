import { useFrame, useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type * as THREE from 'three'
import type { Vec3 } from '../../model/types'
import type { Ray3 } from './axisMath'
import { applyDotLook, createDotMaterial, dotQuadSize, UNIT_QUAD } from './dotMaterial'
import type { DotLook, DotShape } from './dotMaterial'
import { hotHandle } from './handleStore'
import { useHandsDrawn } from './handsDrawn'
import { HitArea } from './HitArea'
import type { HitGeometry } from './HitArea'
import { BORDER, END_HALO, ORDER } from './metrics'
import { worldPerPixel } from './screenSpace'
import type { ViewInfo } from './screenSpace'
import { useHandlePalette } from './useHandlePalette'

/** How a grip is filled: hollow (the default), solid (an existing bend point), or faint (a bend that could be made). */
export type GripTone = 'outline' | 'solid' | 'ghost'

export interface GripProps {
  /** Handle id (see handleStore.ts). */
  id: string
  /** Where the grip is anchored, in world space. */
  at: Vec3
  /**
   * Shift from the anchor, in screen pixels along the world axes: the rotate knob floats a fixed number of
   * pixels beyond its side, whatever the zoom.
   */
  offset?: Vec3
  shape: DotShape
  /** Width in pixels. */
  size: number
  tone?: GripTone
  /** Draw the turning-arrow glyph inside (the rotate knob). */
  glyph?: boolean
  /** Border colour, when it is not the selection colour (the gizmo's axis colours). */
  color?: string
  /** Extra pixels around the grip that still grab it, for the handles that must be easy to catch. */
  reach?: number
  /** Wear a soft ring while the pointer is on it or dragging it: "take hold of me" (a connector's ends). */
  halo?: boolean
  /** Wear a thin ring this many pixels across, always: "this one is in hand" (a connector's bend point). */
  ring?: number
  /** True where a pointer ray is over the shape the grip belongs to: there it grabs only on what is drawn of it. */
  overBody?: (ray: Ray3) => boolean
  /** Lower wins when several handles are under the pointer (see PRIORITY in metrics.ts). */
  priority: number
  cursor: string | (() => string)
  /** Asked every frame: false hides the grip and makes it unpickable (too crowded, or useless from this angle). */
  usable?: (view: ViewInfo) => boolean
  onPress: (e: ThreeEvent<PointerEvent>) => void
  onDoubleClick?: (e: ThreeEvent<MouseEvent>) => void
}

/**
 * A small two-tone handle (a square or a circle) that always faces the camera and keeps its size in pixels.
 * It lights up while the pointer is on it or dragging it.
 */
export function Grip(props: GripProps) {
  const { id, at, offset, shape, size, tone = 'outline', glyph, color, priority, cursor, usable, onPress } = props
  const { onDoubleClick, reach = 0, halo = false, ring, overBody } = props
  const palette = useHandlePalette()
  const invalidate = useThree((s) => s.invalidate)
  const hot = useHandsDrawn((s) => hotHandle(s) === id)
  const dot = useRef<THREE.Group>(null)
  /** Whether the last frame drew this grip; a hidden grip cannot be picked. */
  const shown = useRef(true)

  const line = color ?? palette.line
  const filled = hot || tone === 'solid'
  const look: DotLook = {
    shape,
    size: hot ? size + 2 : size,
    fill: filled || tone === 'ghost' ? line : palette.fill,
    stroke: filled ? palette.fill : line,
    border: BORDER,
    fillOpacity: tone === 'ghost' && !hot ? 0.3 : 1,
    glyph,
  }
  const quad = dotQuadSize(look)
  const lookKey = JSON.stringify(look)

  const material = useMemo(() => createDotMaterial(), [])
  useEffect(() => () => material.dispose(), [material])
  useLayoutEffect(() => {
    applyDotLook(material, JSON.parse(lookKey) as DotLook)
    invalidate()
  }, [material, lookKey, invalidate])

  // The ring is one more dot behind the grip: the same colour, mostly see-through, no border of its own.
  const ringLook: DotLook = { shape, size: size + END_HALO, fill: line, stroke: line, border: 0, fillOpacity: 0.26 }
  const ringQuad = dotQuadSize(ringLook)
  const ringKey = JSON.stringify(ringLook)
  const ringMaterial = useMemo(() => (halo ? createDotMaterial() : null), [halo])
  useEffect(() => () => ringMaterial?.dispose(), [ringMaterial])
  useLayoutEffect(() => {
    if (ringMaterial) applyDotLook(ringMaterial, JSON.parse(ringKey) as DotLook)
  }, [ringMaterial, ringKey])

  // The thin ring is a dot of its own too: only its border is drawn.
  const thinLook: DotLook = { shape, size: ring ?? size, fill: line, stroke: line, border: BORDER, fillOpacity: 0 }
  const thinQuad = dotQuadSize(thinLook)
  const thinKey = JSON.stringify(thinLook)
  const thinMaterial = useMemo(() => (ring ? createDotMaterial() : null), [ring])
  useEffect(() => () => thinMaterial?.dispose(), [thinMaterial])
  useLayoutEffect(() => {
    if (thinMaterial) applyDotLook(thinMaterial, JSON.parse(thinKey) as DotLook)
    invalidate()
  }, [thinMaterial, thinKey, invalidate])

  const ox = offset?.x ?? 0
  const oy = offset?.y ?? 0
  const oz = offset?.z ?? 0
  const { x, y, z } = at

  const geometry = useCallback<HitGeometry>(
    (camera, viewportHeight) => {
      if (!shown.current) return null
      if (ox === 0 && oy === 0 && oz === 0) return { a: { x, y, z } }
      const scale = worldPerPixel(camera, viewportHeight, { x, y, z })
      return scale > 0 ? { a: { x: x + ox * scale, y: y + oy * scale, z: z + oz * scale } } : null
    },
    [x, y, z, ox, oy, oz],
  )

  useFrame(({ camera, size: viewport }) => {
    const scale = worldPerPixel(camera, viewport.height, { x, y, z })
    const visible = scale > 0 && (!usable || usable({ camera, viewportHeight: viewport.height }))
    shown.current = visible
    const d = dot.current
    if (!d) return
    d.visible = visible
    if (!visible) return
    d.position.set(x + ox * scale, y + oy * scale, z + oz * scale)
    d.scale.setScalar(scale)
    // Facing the camera: the handle is a flat badge, not part of the scene's geometry.
    d.quaternion.copy(camera.quaternion)
  })

  return (
    <>
      <group ref={dot}>
        {ringMaterial && hot && (
          <mesh
            geometry={UNIT_QUAD}
            material={ringMaterial}
            scale={[ringQuad, ringQuad, 1]}
            renderOrder={ORDER.halo}
            frustumCulled={false}
          />
        )}
        {thinMaterial && (
          <mesh
            geometry={UNIT_QUAD}
            material={thinMaterial}
            scale={[thinQuad, thinQuad, 1]}
            renderOrder={ORDER.halo}
            frustumCulled={false}
          />
        )}
        <mesh
          geometry={UNIT_QUAD}
          material={material}
          scale={[quad, quad, 1]}
          renderOrder={hot ? ORDER.hot : ORDER.grip}
          frustumCulled={false}
        />
      </group>
      <HitArea
        id={id}
        geometry={geometry}
        radius={size / 2 + reach}
        drawn={size / 2}
        priority={priority}
        cursor={cursor}
        overBody={overBody}
        onPress={onPress}
        onDoubleClick={onDoubleClick}
      />
    </>
  )
}
