import { createContext, useContext, useLayoutEffect } from 'react'
import type { Material } from 'three'

/**
 * How present a shape is, for everything the shape is drawn from.
 *
 * As the camera dives through a layer (scene/layerDive.ts) the layer's content fades to a ghost, a little
 * every frame. That is too often for React: a shape reads its layer's opacity in its frame callback and hands
 * it to the pieces it is drawn from, each of which paints its own materials. A piece says how with
 * `usePresencePaint`; the function it gives is the one place that sets the opacity of what it draws.
 *
 * A shape also steps back while something else is lit (the AI factory interface: `stationLook(id).emphasis`,
 * docs/design/ai-factory-core.md 5.1). That goes the same way, as a second number, because it does not reach
 * everything: the shape itself is drawn fainter, the marks that say it is pointed at or selected are not.
 */
export interface Presence {
  /** How solid the shape is by itself right now: 1 on a solid layer, less on a fading one, or while it arrives or leaves. */
  value: number
  /** How far forward it stands: 1 as usual, less while something else is lit. */
  emphasis: number
  /** The pieces to tell when either changes. */
  readonly painters: Set<PresencePaint>
}

/**
 * How a piece paints itself. `shown` is what the shape is drawn with: its presence times its emphasis. `marks`
 * is its presence alone, for what stays at full strength on a shape that has stepped back.
 */
export type PresencePaint = (shown: number, marks: number) => void

export function createPresence(value = 1, emphasis = 1): Presence {
  return { value, emphasis, painters: new Set() }
}

/** Tells every piece of a shape about a new value or a new emphasis. Returns true when either changed. */
export function setPresence(presence: Presence, value: number, emphasis = 1): boolean {
  if (presence.value === value && presence.emphasis === emphasis) return false
  presence.value = value
  presence.emphasis = emphasis
  for (const paint of presence.painters) paint(value * emphasis, value)
  return true
}

/** A shape provides its own; anything drawn outside a shape is simply solid. */
export const PresenceContext = createContext<Presence>(createPresence())

/**
 * Registers the function that sets the opacity of what a piece draws. It is called with the current values
 * after every render of the piece (its materials may be new, or have had their props applied again) and then
 * whenever one of them changes.
 */
export function usePresencePaint(paint: PresencePaint): void {
  const presence = useContext(PresenceContext)
  useLayoutEffect(() => {
    paint(presence.value * presence.emphasis, presence.value)
    presence.painters.add(paint)
    return () => {
      presence.painters.delete(paint)
    }
  })
}

/**
 * Sets a material's opacity, and with it everything that follows from being see-through or not.
 * A see-through surface is blended and leaves the depth buffer alone, so it never hides what is inside or
 * behind it (labels in a zone, the layer under a ghost); a solid one is drawn as plain opaque geometry.
 * `blended` forces blending for a surface that may have see-through parts of its own (a picture).
 */
export function paintOpacity(material: Material | null | undefined, opacity: number, blended = false): void {
  if (!material) return
  const seeThrough = opacity < 1
  const transparent = seeThrough || blended
  if (material.transparent !== transparent) {
    material.transparent = transparent
    // Whether a surface is opaque is compiled into its shader.
    material.needsUpdate = true
  }
  if (material.depthWrite === seeThrough) material.depthWrite = !seeThrough
  if (material.opacity !== opacity) material.opacity = opacity
}
