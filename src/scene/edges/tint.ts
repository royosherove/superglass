import { Color as ThreeColor } from 'three'
import { INK_DARK, isDark, mix } from '../../model/colors'
import type { Color } from '../../model/types'
import type { EdgeLook } from './look'

/**
 * A connector in the colour of its group in the lens (docs/design/ai-factory-spec.md 2.7, 6.1, 6.2): with the
 * lens Memory and context a connector that reads a store is pale blue and one that writes is blue. Which colour
 * is the lens's to say (`connectorLook(id).tint`, read every frame: run.ts); this file says which part of a
 * connector is drawn in it.
 *
 * The colour replaces the connector's own. It is mixed with nothing of the connector: not with the colour the
 * connector was given, and not toward the background by the opacity of its style, so on a dark diagram a
 * connector is in its group's colour to the value, as the legend shows it. On a light diagram the colour is
 * deepened toward ink first (`tintOn`): pale blue on a near-white ground would hardly read. What says hand-off,
 * call, use or relation is left alone: the width, the dashes, the arrowheads and the route. Everything that
 * makes a connector faint for a while (stepping back, the dive, being out of focus, arriving and leaving) is
 * blended (fade.ts) and so fades the lens's colour exactly as it fades the connector's own.
 *
 * A connector that is selected or under the pointer keeps the mark's colour on its line and arrowheads, or
 * nobody could see what they had just picked; its label and the halo of its glow are in the lens's colour. The
 * plate behind the label stays the background's.
 *
 * With no colour from the lens nothing here writes anything: the connector is exactly what it is without one.
 */

/**
 * On a light diagram the colour a lens gives a connector is deepened this far toward ink before the connector
 * is drawn in it, and the tone of a sign on a connector with it (scene/factory/signPaint.ts reads `tintOn`).
 * The colour of the lens itself does not change (docs/design/ai-factory-spec.md 2.7): whoever draws it as a
 * line on a light ground deepens it here, by this one number.
 */
export const DEEPEN = 0.42

/**
 * The colour a connector is drawn in for the colour its lens gives it, on a diagram of this background: the
 * colour itself on a dark one, deepened toward ink on a light one.
 */
export function tintOn(tint: Color, background: Color): Color {
  return isDark(background) ? tint : mix(tint, INK_DARK, DEEPEN)
}

/** The colour of each part of a connector. */
export interface EdgeColours {
  /** The line and both arrowheads. */
  line: Color
  /**
   * The line and the arrowheads at the height of a glow (glow.ts): the connector's own colour at full strength.
   * Null when they keep their colour whatever travels: a mark, and a connector in the colour of its lens.
   */
  lit: Color | null
  /** The halo of a glow. */
  halo: Color
  /** The text of the label. */
  label: Color
}

/**
 * Which colour each part of a connector is drawn in.
 *
 * `look` is the connector with no lens (look.ts: its own colour, or the mark's on its line), `own` its own
 * colour at full strength, `tint` the colour it is drawn in for its group in the lens (`tintOn`; null for none)
 * and `marked` whether its line is the mark of a selection or of the pointer, which it never is in a capture
 * or while presenting.
 */
export function edgeColours(look: Pick<EdgeLook, 'line' | 'label'>, own: Color, tint: Color | null, marked: boolean): EdgeColours {
  if (tint === null) return { line: look.line, lit: marked ? null : own, halo: own, label: look.label }
  return { line: marked ? look.line : tint, lit: null, halo: tint, label: tint }
}

/**
 * The colours of a connector that is lit while someone presents ("Spotlight", docs/design/ai-factory-spec.md
 * 2.8), or that a step of a story lights beside the work. `rest` is the connector with no lens, `light` the
 * colour of the ring round a lit shape and `by` how far
 * the connector is lit, 0 … 1 (it eases in and out). The line and both arrowheads go from their own colour to
 * `light`, and the halo of the glow is in `light`. Unlike a lens's colour, `light` is NOT deepened on a light
 * diagram: it answers for the canvas already (`selectionColor`), so the ring and the line are one colour. The
 * words keep their colour, and so does a line that is the mark of a selection or of the pointer.
 */
export function spotColours(rest: EdgeColours, light: Color, by: number, marked: boolean): EdgeColours {
  return { line: marked ? rest.line : mix(rest.line, light, by), lit: null, halo: light, label: rest.label }
}

/** The part of a material the colour of a lens touches: the fat line's and the arrowhead's both have it. */
interface TintedMaterial {
  color: ThreeColor
  userData: Record<string, unknown>
}

/** What a material remembers of the lens's colour it is drawn in. */
interface Tinted {
  of: Color
  color: ThreeColor
}

const TINTED = 'arch3dEdgeTinted'

/**
 * Draws a part in the colour its lens gives it this frame (`tint`), and gives the part its own colour (`own`)
 * back, to the bit, on the frame the lens lets go of it: the colour follows the lens within a frame, with no
 * easing. Returns true while the part is in the lens's colour: it is then not the glow's to paint (glow.ts).
 *
 * The colour is made when the lens changes, not every frame, but it is looked at every frame: React paints the
 * material again whenever the connector's own colour changes, and the lens's colour must come out on top.
 *
 * A material the lens has no colour for and had none for is left alone, colour and all: it is React's to paint,
 * and without a lens nothing here ever touches it.
 */
export function paintTint(material: TintedMaterial, own: ThreeColor, tint: Color | null): boolean {
  const held = material.userData[TINTED] as Tinted | undefined
  if (tint === null) {
    if (held) {
      material.userData[TINTED] = undefined
      material.color.copy(own)
    }
    return false
  }
  let paint = held
  if (!paint || paint.of !== tint) {
    paint = { of: tint, color: new ThreeColor(tint) }
    material.userData[TINTED] = paint
  }
  if (!material.color.equals(paint.color)) material.color.copy(paint.color)
  return true
}

/**
 * Remembers what was last made of a lens's colour (the paint of a halo, say), so that it is made again when
 * the lens changes and not every frame.
 */
export function tintMemo<T>(make: (tint: Color) => T): (tint: Color) => T {
  let of: Color | null = null
  let made: T
  return (tint) => {
    if (tint !== of) {
      made = make(tint)
      of = tint
    }
    return made
  }
}
