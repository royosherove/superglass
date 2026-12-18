import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import type { Material, MeshStandardMaterial } from 'three'
import type { StrokeRibbon } from '../../geometry/strokeRibbon'
import type { Color } from '../../model/types'
import { noRaycast, PULSE_RIM_GLOW, pulseLight } from './constants'
import { LINE_BY_HAND } from './freehandLine'
import { paintOpacity, usePresencePaint } from './presence'

export interface NodeFreehandProps {
  /** The line as the pen drew it (freehandLine.ts). */
  ribbon: StrokeRibbon
  /** The colour of the shape's line. */
  color: Color
  /** The shape's fill: what a pulse lights the line toward. */
  fill: Color
  /** When set, the line is drawn in this colour instead, flat and exact (hover / selection). */
  highlight: Color | null
  /** Opacity of the line: 1, or less when the shape is dimmed. */
  opacity: number
  /**
   * How strong the line is at rest and in the colour of a mark, and when it is drawn: a walled zone's alone are
   * its own (zoneWall.ts). `flat`: the line is painted flat and exact in its colour, as the dashes of a zone are.
   */
  paint?: { strength: number; order: number; flat?: boolean }
  /** Filled in with the function that lights the line up for a data-flow pulse of a given strength (0..1). */
  pulse: RefObject<((strength: number) => void) | null>
}

/** The ribbon as a geometry that faces up. Whoever makes it lets it go. */
function lineGeometry(ribbon: StrokeRibbon): BufferGeometry {
  const geometry = new BufferGeometry()
  const normals = new Float32Array(ribbon.positions.length)
  for (let at = 1; at < normals.length; at += 3) normals[at] = 1
  geometry.setAttribute('position', new BufferAttribute(ribbon.positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(normals, 3))
  geometry.setIndex(new BufferAttribute(ribbon.indices, 1))
  return geometry
}

/** The paint of every line but a walled zone's: whole, drawn in its turn. */
const WHOLE: NonNullable<NodeFreehandProps['paint']> = { strength: 1, order: 0 }

/** A line lies a hair above the face of its shape; the offset keeps it in front of that face at any distance. */
const IN_FRONT = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } as const

/**
 * The outline of a plain shape drawn by hand: one object in the place of the border of its body. It is a part
 * of the shape as the border is: it fades and steps back with it, is lit by a pulse, and takes the colour of a
 * hover or a selection without growing wider. It is never picked.
 *
 * The line of a walled zone is see-through as its exact line is: it is blended, never writes depth and is drawn
 * after every wall, so a connector behind a wall is not cut by it.
 */
export const NodeFreehand = memo(function NodeFreehand({ ribbon, color, fill, highlight, opacity, paint = WHOLE, pulse }: NodeFreehandProps) {
  const geometry = useMemo(() => lineGeometry(ribbon), [ribbon])
  useEffect(() => () => geometry.dispose(), [geometry])

  // The line is one of two kinds of material, so it is kept by a setter rather than a typed ref.
  const material = useRef<Material | null>(null)
  const setMaterial = useCallback((made: Material | null) => void (material.current = made), [])
  // In the colour of a hover or a selection the line is one of the shape's marks: as strong as on any shape.
  usePresencePaint((shown, marks) => paintOpacity(material.current, paint.strength * opacity * (highlight ? marks : shown)))

  useLayoutEffect(() => {
    pulse.current = (strength) => {
      // A line in the colour of a mark is drawn flat: that one does not flash.
      const lit = material.current as Partial<MeshStandardMaterial> | null
      if (lit && lit.emissiveIntensity !== undefined) lit.emissiveIntensity = strength * PULSE_RIM_GLOW
    }
    return () => {
      pulse.current = null
    }
  })

  return (
    <mesh name={LINE_BY_HAND} geometry={geometry} renderOrder={paint.order} receiveShadow={!highlight} raycast={noRaycast}>
      {highlight || paint.flat ? (
        <meshBasicMaterial ref={setMaterial} color={highlight ?? color} toneMapped={false} {...IN_FRONT} />
      ) : (
        <meshStandardMaterial ref={setMaterial} color={color} roughness={1} metalness={0} emissive={pulseLight(fill)} emissiveIntensity={0} {...IN_FRONT} />
      )}
    </mesh>
  )
})
