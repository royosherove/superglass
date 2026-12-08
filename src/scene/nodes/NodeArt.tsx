import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import { Color as LinearColor, MeshLambertMaterial } from 'three'
import type { Mesh } from 'three'
import { releaseArtworkParts, retainArtworkParts } from '../../geometry/shapes3d'
import type { ArtworkParts } from '../../geometry/shapes3d'
import { mix } from '../../model/colors'
import type { Color } from '../../model/types'
import { MATTE_GAIN } from '../stage/lighting'
import { noRaycast, PULSE_GLOW, PULSE_RIM_GLOW, SHADOW_PRESENCE } from './constants'
import { paintOpacity, usePresencePaint } from './presence'

export interface NodeArtProps {
  /** The artwork's geometry at the shape's size and colour (see `artworkParts`). */
  parts: ArtworkParts
  /** The shape's fill, for the colour of the data-flow flash. */
  fill: Color
  /** The shape's own opacity, times the dimming of an out-of-focus layer. */
  opacity: number
  /** False for a shape that must not throw a shadow whatever it looks like (its layer is inert). */
  shadow: boolean
  /** Filled in with the function that lights the shape up for a data-flow pulse of a given strength (0..1). */
  pulse: RefObject<((strength: number) => void) | null>
}

/**
 * Artwork is perfectly matte, so that seen from above it is its picture to the colour: a face that looks up
 * shows exactly the colour the artwork gives it, as the same artwork does in an exported drawing. The stage's
 * lights are turned up by `MATTE_GAIN` for the basic shapes' glossier material; this takes that back out.
 */
const TRUE_COLOUR = new LinearColor().setScalar(1 / MATTE_GAIN)

/**
 * What every artwork shape is painted with while it is simply there: solid, not flashing. The colours are in
 * the geometry, so one material of each kind serves every shape, whatever its artwork.
 */
const SOLID = new MeshLambertMaterial({ vertexColors: true, color: TRUE_COLOUR })
/** Ink lies a hair above the face it is drawn on; the offset keeps it in front of that face at any distance. */
const INK = new MeshLambertMaterial({
  vertexColors: true,
  color: TRUE_COLOUR,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
})
/** Elements with an opacity of their own: blended, and never hiding what is inside or behind them. */
const GLASS = new MeshLambertMaterial({
  vertexColors: true,
  color: TRUE_COLOUR,
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
})

interface OwnMaterials {
  solid?: MeshLambertMaterial
  ink?: MeshLambertMaterial
  glass?: MeshLambertMaterial
}

/**
 * The body of a shape made of artwork: its relief. Every filled element of the artwork is a slab standing on
 * the shape's base, all of them in one mesh; outlines and marks are ink lying on the slabs, in a second one;
 * see-through elements, if the artwork has any, are a third. None of them is picked: the shape's pick target
 * is a separate, simpler mesh.
 *
 * A shape that is simply there shares its materials with every other artwork shape. Only while it is faint
 * (its layer fading, out of focus, stepped back for what is lit, or the shape see-through itself) or flashing
 * does it paint with materials of its own.
 */
export const NodeArt = memo(function NodeArt({ parts, fill, opacity, shadow, pulse }: NodeArtProps) {
  useEffect(() => {
    retainArtworkParts(parts)
    return () => releaseArtworkParts(parts)
  }, [parts])

  const solid = useRef<Mesh>(null)
  const ink = useRef<Mesh>(null)
  const glass = useRef<Mesh>(null)
  const own = useRef<OwnMaterials>({})
  useEffect(() => {
    const materials = own.current
    return () => {
      materials.solid?.dispose()
      materials.ink?.dispose()
      materials.glass?.dispose()
    }
  }, [])

  // Light enough to show on any fill, including black ones.
  const flash = useMemo(() => mix(fill, '#ffffff', 0.55), [fill])
  const state = useRef({ presence: 1, pulse: 0 })
  const paint = () => {
    const shown = opacity * state.current.presence
    const glow = state.current.pulse
    const materials = own.current
    if (solid.current) {
      if (shown >= 1 && glow === 0) solid.current.material = SOLID
      else {
        const material = (materials.solid ??= SOLID.clone())
        paintOpacity(material, shown)
        material.emissive.set(flash)
        material.emissiveIntensity = glow * PULSE_GLOW
        solid.current.material = material
      }
    }
    if (ink.current) {
      if (shown >= 1 && glow === 0) ink.current.material = INK
      else {
        // The inked lines are the picture's border: they do the flashing, as a basic shape's border does.
        const material = (materials.ink ??= INK.clone())
        paintOpacity(material, shown)
        material.emissive.set(flash)
        material.emissiveIntensity = glow * PULSE_RIM_GLOW
        ink.current.material = material
      }
    }
    if (glass.current) {
      if (shown >= 1 && glow === 0) glass.current.material = GLASS
      else {
        // Blended whatever its strength: only the strength changes. It flashes with the slabs: some artwork
        // (an agent that comes and goes) is see-through all over and has nothing else to light up.
        const material = (materials.glass ??= GLASS.clone())
        if (material.opacity !== shown) material.opacity = shown
        material.emissive.set(flash)
        material.emissiveIntensity = glow * PULSE_GLOW
        glass.current.material = material
      }
    }
  }
  // Nothing faint throws a shadow, whether it is faint by nature or for the moment (arriving, leaving, its
  // layer fading, stepped back for what is lit). Ink is paint on the slabs: it takes shadows and casts none.
  const castsShadow = shadow && opacity > 0.5
  usePresencePaint((shown) => {
    state.current.presence = shown
    paint()
    const casts = castsShadow && shown > SHADOW_PRESENCE
    if (solid.current && solid.current.castShadow !== casts) solid.current.castShadow = casts
  })
  useLayoutEffect(() => {
    pulse.current = (strength) => {
      if (state.current.pulse === strength) return
      state.current.pulse = strength
      paint()
    }
    return () => {
      pulse.current = null
    }
  })

  return (
    <>
      <mesh ref={solid} geometry={parts.solid} material={SOLID} castShadow={castsShadow} receiveShadow raycast={noRaycast} />
      {parts.ink && <mesh ref={ink} geometry={parts.ink} material={INK} receiveShadow raycast={noRaycast} />}
      {parts.glass && <mesh ref={glass} geometry={parts.glass} material={GLASS} receiveShadow raycast={noRaycast} />}
    </>
  )
})
