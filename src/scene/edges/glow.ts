import { AddEquation, Color as ThreeColor, CustomBlending, MaxEquation, MinEquation, OneFactor, SRGBColorSpace, ZeroFactor } from 'three'
import type { Material } from 'three'
import { parseHex } from '../../model/colors'
import type { Color } from '../../model/types'

/**
 * A connector that work has just travelled glows (docs/design/ai-factory-core.md 5.2). How strongly is the
 * run's to say (see run.ts: 1 while something is on the connector, easing to 0 in under a second of watching
 * once it has passed); this file says what a glow looks like.
 *
 * A connector is drawn in flat colour, and unless it was given one of its own, in the ink of its background:
 * the strongest colour the scene has, so the line itself has nothing brighter to turn to. What lights up is
 * the room round it: a halo, a second, wider line under the first, in the connector's own colour and
 * see-through by the glow. The halo keeps a few pixels on the screen at any zoom, so a glow reads where the
 * line is one pixel wide. The line is drawn heavier with it, and a faint connector (an opacity of its own)
 * comes up to the full strength of its colour, arrowheads with it. A connector's colour is the person's:
 * nothing here changes its hue, on a dark background or a light one. The words on it keep their colour.
 *
 * On the screen a glow comes on at once and goes out over a moment (`settleGlow`), also when the run lets go of
 * it from one frame to the next: a line that snaps back to its width reads as a fault, one that settles as work
 * having passed.
 *
 * At a glow of 0 nothing here writes anything: the connector is exactly as it is drawn without a run.
 */

/** At the height of its glow a line is this much wider: 0.6 makes it 160% of what it is at rest. */
export const GLOW_WIDEN = 0.6

/** A glow on the screen goes out no faster than this: from its height to nothing in this many seconds. */
export const GLOW_SETTLE_SECONDS = 0.35

/** At the height of the glow the halo shows this much of the connector's colour over what is behind it. */
export const HALO_OPACITY = 0.45

/** The halo reaches this many widths of the line (as it is at rest) beyond each of its sides… */
export const HALO_REACH = 0.8

/** …and never less than this many pixels of the screen, so it shows however far the view is zoomed out. */
export const HALO_MIN_PX = 3

/** At or below this nothing of a halo would show: less than one step of an 8-bit colour. It is then not drawn. */
const HALO_GONE = 0.004

function strength(glow: number): number {
  return glow > 0 ? Math.min(1, glow) : 0
}

/**
 * The glow to draw this frame: what the run says (`glow`), except that it falls from what was drawn last frame
 * (`drawn`) no faster than `GLOW_SETTLE_SECONDS` allows in the `delta` seconds since. It rises at once, and a
 * glow that fades slower than that by itself is drawn as it is. A delta that is no time at all holds the glow
 * (the same frame drawn twice); one that is not a number lets it go.
 */
export function settleGlow(drawn: number, glow: number, delta: number): number {
  const asked = strength(glow)
  if (!(drawn > asked) || !(delta >= 0)) return asked
  return Math.max(asked, drawn - delta / GLOW_SETTLE_SECONDS)
}

/**
 * The glow a connector is drawn with this frame: what work that travelled it has left of its glow (`travelled`,
 * as `settleGlow` gives it), or how far the connector is lit in front of a room or by a step of a story
 * (`lit`, run.ts: `edgeSpot`),
 * whichever is more. The room's share is NOT settled: it eases by itself, and a capture, which draws with no
 * time going by and so holds a settling glow, must show none of it from its first frame.
 */
export function glowShown(travelled: number, lit: number): number {
  return Math.max(strength(travelled), strength(lit))
}

/** The width a line is drawn at for a glow of 0 … 1. At 0, and for anything that is not a glow, its own. */
export function glowWidth(width: number, glow: number): number {
  const by = strength(glow)
  return by > 0 ? width * (1 + GLOW_WIDEN * by) : width
}

/** The two colours a part of a connector goes between as it glows, made once for a colour and not every frame. */
export interface GlowPaint {
  /** The colour of the part at rest: what its material is given by React. */
  base: ThreeColor
  /** The colour at the height of the glow; null for a part that keeps its colour. */
  lit: ThreeColor | null
}

/**
 * `lit` is the colour at the height of the glow: the connector's own colour at full strength, which only a
 * faint connector is not drawn in already. Null for a part that keeps its colour whatever travels: one drawn in
 * the colour of a selection or of the pointer.
 */
export function glowPaint(color: Color, lit: Color | null): GlowPaint {
  return { base: new ThreeColor(color), lit: lit === null || lit === color ? null : new ThreeColor(lit) }
}

/** The part of a material that glowing touches: the fat line's and the arrowhead's both have it. */
interface GlowingMaterial {
  color: ThreeColor
  userData: Record<string, unknown>
}

const GLOWING = 'arch3dEdgeGlowing'

/**
 * Gives a material the colour of this frame's glow, and its own colour back when the glow is over.
 * Returns true while the colour is not the part's own.
 *
 * A material that is not glowing and was not is left alone, colour and all: it is React's to paint, and
 * without a run nothing here ever touches it.
 */
export function paintGlow(material: GlowingMaterial, paint: GlowPaint, glow: number): boolean {
  const by = strength(glow)
  if (by > 0 && paint.lit) {
    material.userData[GLOWING] = true
    // At its height the colour is the lit one to the bit, not the nearest thing arithmetic comes to.
    if (by >= 1) material.color.copy(paint.lit)
    else material.color.copy(paint.base).lerp(paint.lit, by)
    return true
  }
  if (material.userData[GLOWING]) {
    material.userData[GLOWING] = false
    material.color.copy(paint.base)
  }
  return false
}

/* ------------------------------------------------------------------ the halo */

/**
 * How wide the halo of a line is, in world units: the line as it is drawn this frame (`shown`) and, beyond each
 * of its sides, `HALO_REACH` widths of the line at rest (`resting`) or `HALO_MIN_PX` pixels of the screen
 * (`pixel` is what one of them measures in the world at the line), whichever is more.
 */
export function haloWidth(shown: number, resting: number, pixel: number): number {
  const reach = Math.max(HALO_REACH * resting, HALO_MIN_PX * pixel)
  return shown + 2 * (reach > 0 ? reach : 0)
}

/**
 * How much of its colour the halo shows this frame, 0 … `HALO_OPACITY`: by the glow, and by how faint the
 * connector itself is drawn (`alpha`: out of focus, a ghost, stepped back, on its way out). 0 is no halo at all,
 * and so is the last of a glow that nobody could see: a halo is drawn or it is not, never "at nothing", because
 * one laid down in the colour of the background would still cover what is darker than the background under it.
 */
export function haloStrength(glow: number, alpha: number): number {
  const by = HALO_OPACITY * strength(glow) * (alpha > 0 ? Math.min(1, alpha) : 0)
  return by > HALO_GONE ? by : 0
}

/** A colour as the screen has it: red, green and blue of 0 … 1, not yet made linear. */
interface ScreenColor {
  r: number
  g: number
  b: number
}

/** The colour of a halo, made once for a connector's colour and not every frame. */
export type HaloPaint = Readonly<ScreenColor>

export function haloPaint(color: Color): HaloPaint {
  const { r, g, b } = parseHex(color)
  return { r: r / 255, g: g / 255, b: b / 255 }
}

function lightness({ r, g, b }: ScreenColor): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** A material a halo can be painted with: the fat line's is one. */
type HaloMaterial = Material & { color: ThreeColor }

/**
 * Makes a line's material a halo's, once. A halo is not blended over what is behind it: it is laid down as
 * "the lighter of the two" (or the darker, see `paintHalo`), in the colour a see-through line would come to.
 * Laying the same colour down twice changes nothing, so the pieces of the line may overlap at every bend, round
 * ends and all, and no bead or notch shows: a blended line that wide would show one at every joint.
 *
 * It never writes depth (it hides nothing) and never the alpha of the picture, which belongs to what is behind it.
 */
export function tuneHaloMaterial(material: HaloMaterial): void {
  material.transparent = true
  material.depthWrite = false
  material.blending = CustomBlending
  material.blendEquation = MaxEquation
  // The lighter and the darker of two take no factors; these are for the alpha, which is left as it was.
  material.blendSrc = OneFactor
  material.blendDst = OneFactor
  material.blendEquationAlpha = AddEquation
  material.blendSrcAlpha = ZeroFactor
  material.blendDstAlpha = OneFactor
}

const behindOnScreen: ScreenColor = { r: 0, g: 0, b: 0 }

/**
 * Paints a halo for this frame: the colour `paint` shown by `strength` (0 … 1, see `haloStrength`) over
 * `behind`, the colour of the scene's background. On the background itself that is, to the value, a see-through
 * line in the connector's colour. A colour lighter than the background lightens what is under the halo and
 * leaves anything lighter still alone; a darker one darkens, and leaves anything darker alone.
 */
export function paintHalo(material: HaloMaterial, paint: HaloPaint, behind: ThreeColor, strength: number): void {
  behind.getRGB(behindOnScreen, SRGBColorSpace)
  const by = strength > 0 ? Math.min(1, strength) : 0
  material.blendEquation = lightness(paint) >= lightness(behindOnScreen) ? MaxEquation : MinEquation
  material.color.setRGB(
    behindOnScreen.r + (paint.r - behindOnScreen.r) * by,
    behindOnScreen.g + (paint.g - behindOnScreen.g) * by,
    behindOnScreen.b + (paint.b - behindOnScreen.b) * by,
    SRGBColorSpace,
  )
}
