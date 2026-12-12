import { isHexColor } from '../model/colors'
import type { AutoColor } from '../model/types'

/**
 * The marker on what is selected, as a person chose it in the settings: which shape it has, whether it
 * pulses, when it appears, and its colours. The choice is the person's and
 * is kept in their browser: nothing of it is in a drawing, and no agent sees it.
 */

export const SHOWN = ['always', 'never'] as const
export const SHAPES = ['drop', 'pin', 'arrow'] as const
export const SIZES = ['small', 'medium', 'large'] as const
/** A list from its first day, so that "for as long as it shows" came as one more value and no new control. */
export const PULSES = ['arriving', 'showing', 'off'] as const
/** When what is selected bears the marker: whenever it is selected, or only after a going selected it. */
export const APPEARS = ['selecting', 'going'] as const

export type Shown = (typeof SHOWN)[number]
export type MarkerShape = (typeof SHAPES)[number]
export type MarkerSize = (typeof SIZES)[number]
export type Pulses = (typeof PULSES)[number]
export type Appears = (typeof APPEARS)[number]

export interface Marker {
  shown: Shown
  shape: MarkerShape
  /** A colour of the person's own, or `'auto'`: the colour of the selection on the canvas of the drawing in hand. */
  colour: AutoColor
  size: MarkerSize
  /** `'arriving'`: it hops when it comes to an item, then stands. `'showing'`: it hops for as long as it shows. */
  pulses: Pulses
  /** `'selecting'`: on what is selected, however it was selected. `'going'`: only on what a going selected (Go to, Go back, a key that walks to the next item), until the selection changes. */
  appears: Appears
}

export const DEFAULT_MARKER: Marker = { shown: 'always', shape: 'drop', colour: 'auto', size: 'medium', pulses: 'arriving', appears: 'selecting' }

const FIELDS = Object.keys(DEFAULT_MARKER) as ReadonlyArray<keyof Marker>

function oneOf<Choice extends string>(offered: readonly Choice[], kept: unknown, usual: Choice): Choice {
  return (offered as readonly unknown[]).includes(kept) ? (kept as Choice) : usual
}

function colourKept(kept: unknown): AutoColor {
  return isHexColor(kept) ? kept.trim().toLowerCase() : DEFAULT_MARKER.colour
}

/**
 * What was kept, FIELD BY FIELD: a field that is missing, or holds a value this version does not know, is its
 * default and costs the other fields nothing. So a choice kept by a later version, or before a field existed,
 * keeps all it can.
 */
export function read(kept: unknown): Marker {
  if (typeof kept !== 'object' || kept === null) return DEFAULT_MARKER
  const fields = kept as Partial<Record<keyof Marker, unknown>>
  return {
    shown: oneOf(SHOWN, fields.shown, DEFAULT_MARKER.shown),
    shape: oneOf(SHAPES, fields.shape, DEFAULT_MARKER.shape),
    colour: colourKept(fields.colour),
    size: oneOf(SIZES, fields.size, DEFAULT_MARKER.size),
    pulses: oneOf(PULSES, fields.pulses, DEFAULT_MARKER.pulses),
    appears: oneOf(APPEARS, fields.appears, DEFAULT_MARKER.appears),
  }
}

/** Whether a choice is the defaults: nothing to keep, and nothing for a reset to bring back. */
export function areDefaults(marker: Marker): boolean {
  return FIELDS.every((field) => marker[field] === DEFAULT_MARKER[field])
}

/** A choice with one field chosen anew; the same choice where the field already says so. */
export function withChoice<Field extends keyof Marker>(marker: Marker, field: Field, value: Marker[Field]): Marker {
  return marker[field] === value ? marker : { ...marker, [field]: value }
}
