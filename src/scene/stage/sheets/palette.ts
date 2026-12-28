import { glowOf } from '../../../look/glow'
import { INK_DARK, INK_LIGHT, inkFor, isDark, luminance, mix, quietInkFor } from '../../../model/colors'
import type { Color } from '../../../model/types'

export { GRID_CONTRAST_FLOOR, gridColors, gridColourReads } from '../../../model/gridLook'
export type { GridColors } from '../../../model/gridLook'

/**
 * Colours of a layer sheet, its border, its name tab and the grid. Everything is derived from the scene
 * background and the layer's own tint, so a sheet reads on Blueprint navy and on Paper white alike.
 */

/**
 * The glowing edge of a sheet: a thin bright core on its border and, under the border, a falloff to both sides
 * that is drawn as the halo of a glowing connector is (`CONNECTOR_HALO` of src/look/glow.ts: its bands, its
 * strength, laid as the lighter of two colours on a dark ground and as the darker on a pale one).
 */
export interface EdgeLight {
  /** The core: drawn opaque on the border, mixed with the ground already. `EDGE_LIGHT.coreWidth` wide. */
  core: Color
  /** The colour that the falloff is laid in: the line of the layer at full strength. */
  ink: Color
  /** The glow that the falloff is shown by, 0 … 1: what the layer says, half of it on a layer out of focus. */
  glow: number
}

export interface SheetColors {
  fill: Color
  fillOpacity: number
  /** Drawn opaque: already mixed with the background, so overlapping line joints do not show as dots. */
  border: Color
  /** Screen pixels. */
  borderWidth: number
  /**
   * The soft line of light along the border of the sheet, under the border itself: its colour (mixed with the
   * background already, like the border) and its width in screen pixels. The active sheet with a surface has
   * one. Null and 0 for every other.
   */
  glow: Color | null
  glowWidth: number
  /**
   * The light of a sheet whose layer says a glowing edge (`Layer.sheetGlow`): of a sheet with a surface that is
   * not in hand, and of a sheet that is outline only. Every other sheet has no such key.
   */
  edgeLight?: EdgeLight
  tab: Color
  /** The tab while the pointer is on it: it can be clicked to make its layer the active one. */
  tabHover: Color
  tabText: Color
  /** Strength of the shadows that land on the sheet. */
  shadowOpacity: number
  /**
   * How much of what lies under the sheet it hides, 0 (the glass sheet: nothing) … 1 (a floor: everything).
   * The layer's own number (`Layer.solid`); the fill and its opacity above are already made from it.
   */
  cover: number
  /**
   * The border is striped: how long a stripe and the gap after it are, in the world's units, so that the stripes
   * lie still on the edge while the camera moves. Null for a full line: every sheet but one that is outline only.
   */
  stripes: { dash: number; gap: number } | null
  /**
   * How much wider the border is at the peak of the pulse that marks a layer coming in hand. 0 for every sheet
   * with a surface: there the wash and the line of light carry the pulse.
   */
  borderPulse: number
}

/**
 * How the active sheet is told from the others: its surface is lit more than theirs, so that a person sees
 * which layer is active. Tuned with pictures of the reference at the zoom it opens at (eight sheets,
 * 15%), on a dark diagram and a light one; `palette.test.ts` holds them against what they were before
 * (`ACTIVE_BEFORE`): the wash and the border differ from a neighbour's by more than twice what they did.
 */
export const ACTIVE = {
  /** The wash of its own colour over the whole surface. */
  fill: { dark: 0.24, light: 0.22 },
  /** The border, in the layer's colour at full strength, in screen pixels. */
  borderWidth: 4,
  /** The line of light along it: how far its colour is lifted toward white (dark) or kept (light), and how much of it shows. */
  glowWidth: 13,
  glowLift: { dark: 0.45, light: 0 },
  glowStrength: { dark: 0.42, light: 0.34 },
  /** How much stronger the wash and the line of light are at the peak of the pulse that marks a layer becoming active. */
  pulseFill: 0.2,
  pulseGlow: 0.5,
} as const

/** What the same numbers were before the active sheet was made plain, and what every other sheet still has. */
export const ACTIVE_BEFORE = { fill: { dark: 0.12, light: 0.1 }, borderWidth: 2, borderStrength: 0.95 } as const
export const INACTIVE = { fill: { dark: 0.07, light: 0.06 }, borderWidth: 1, borderStrength: 0.5 } as const

/**
 * The measures of a glowing edge (`EdgeLight`), in screen pixels whatever the number of the layer says, which
 * sets the strength alone. The core is thinner than the border of the layer in hand and covers the border of
 * every other sheet with a surface. `line` is the width that the bands of the falloff are counted in
 * (`haloBandWidth`): the widest band shows on both sides of every border and stays narrower than the line of
 * light of the layer in hand, which is the widest on the stage. Chosen with pictures of a drawing of three layers
 * at 0.15, 0.4 and 1, on a dark diagram and a light one.
 */
export const EDGE_LIGHT = { coreWidth: 2, line: 3 } as const

/**
 * A sheet that is OUTLINE ONLY, the far left of the pane's slider (nothing of it is seen but its outer
 * edge, which becomes a striped line, and its label): no surface, no shadow on
 * it and no line of light of the layer in hand, only its outer edge, striped, and its name tab as it is. Where
 * its layer says a glowing edge, each stripe has the core on it and the falloff under it, cut as the stripe is.
 *
 * With the wash gone the line says the layer by itself, so another layer's line is wider than a glass sheet's
 * border. The layer in hand keeps the wide border in its colour at full strength, and the pulse of a layer that
 * has just come in hand swells that line. Tuned with pictures of the first visit's example at the zoom it opens
 * at (15%) and of a drawing of three layers (35%), on a dark diagram and a light one; `palette.test.ts` holds
 * the line of the layer in hand against a neighbour's as it holds the border's.
 */
export const OUTLINE = {
  /**
   * The line of a layer that is not in hand: screen pixels, and how much of the layer's colour it has. On a
   * light diagram the layers' colours are pale against the ground, so the line has more of its colour there:
   * it reads about as it does on a dark one (a contrast of 2.3 to 3.1 with the ground, where 0.55 gave 1.7 to
   * 2.1), and the layer in hand still has twice its width at full strength.
   */
  borderWidth: 2,
  borderStrength: { dark: 0.55, light: 0.8 },
  /** A stripe and the gap after it, in the world's units: about 11 and 7 pixels at 15%, 72 and 48 at 100%. */
  dash: 72,
  gap: 48,
  /** How much wider the line of the layer in hand is at the peak of its pulse. */
  pulseWidth: 0.75,
} as const

/**
 * How a sheet goes from glass to a floor as its layer is made more solid (a layer can be made opaque by degrees).
 *
 * A solid sheet is what the glass sheet looks like over the bare ground of the diagram, with nothing showing
 * through: the ground with the same quiet wash of the layer's colour on it (0.07 of it, 0.24 for the active
 * layer, whose floor is therefore the stronger tone). So whatever stands ON the layer reads on a floor exactly
 * as it reads today on a sheet with nothing under it, on a dark diagram and on a light one. In between, the
 * ground comes in under the wash in even steps: at `solid` s what lies under the sheet shows by (1 - s) of
 * what the glass lets through.
 *
 * `wash` is the opacity of the glass sheet's wash. Returns the colour and the opacity of ONE blended surface
 * that paints exactly that: at 0 the layer's colour at `wash` (the sheet as it always was, to the pixel), at 1
 * the floor's tone at full strength.
 *
 * `dyed` is how much of that ground is in the layer's colour (`dyeOf`): 0 for a layer that wears no more of it. It
 * turns the ground alone, so it shows by as much as the sheet is solid and hides nothing more.
 */
export function solidFill(background: Color, tint: Color, wash: number, solid: number, dyed = 0): { fill: Color; fillOpacity: number } {
  const s = solidity(solid)
  if (s === 0) return { fill: tint, fillOpacity: wash }
  // below × (1 - s)(1 - wash) + ground × s(1 - wash) + tint × wash, written as one surface over what is below.
  const ground = s * (1 - wash)
  const fillOpacity = wash + ground
  return { fill: fillOpacity > 0 ? mix(tint, background, (ground * (1 - dyed)) / fillOpacity) : tint, fillOpacity }
}

/**
 * The contrast that the automatic ink of a name keeps on the strongest colour a floor can wear, and the one that
 * the quieter automatic ink keeps. An ink that has less than that on the canvas itself keeps what it has there.
 */
const NAME_CONTRAST = 4.5
const QUIET_CONTRAST = 3

/** The strongest colour is looked for in steps of this share of the layer's colour. */
const SHARE_STEPS = 200

/** The strongest shares found so far, by canvas and colour: a stage asks for the same few in every sheet and every title. */
const sharesFound = new Map<string, number>()
const MOST_SHARES_KEPT = 64

/**
 * How much of a layer's colour the strongest floor of this canvas has, 0 (the canvas) … 1 (the colour itself): as
 * far as the colour can be mixed onto the canvas with every automatic ink still reading on it, all the way there.
 */
export function strongestShare(background: Color, tint: Color): number {
  const asked = `${background} ${tint}`
  const found = sharesFound.get(asked) ?? shareSought(background, tint)
  if (sharesFound.size >= MOST_SHARES_KEPT) sharesFound.clear()
  sharesFound.set(asked, found)
  return found
}

function shareSought(background: Color, tint: Color): number {
  const inks = [
    { ink: inkFor(background), atLeast: NAME_CONTRAST },
    { ink: quietInkFor(background), atLeast: QUIET_CONTRAST },
  ].map(({ ink, atLeast }) => ({ ink, atLeast: Math.min(atLeast, contrast(ink, background)) }))
  let step = 0
  while (step < SHARE_STEPS) {
    const floor = mix(tint, background, 1 - (step + 1) / SHARE_STEPS)
    if (inks.some(({ ink, atLeast }) => contrast(ink, floor) < atLeast)) break
    step++
  }
  return step / SHARE_STEPS
}

/**
 * How much of the ground of a solid sheet is in the layer's colour (`solidFill`), where the layer says that its
 * floor goes `worn` of the way, 0 … 1, from the quiet wash to the strongest colour of this canvas. A wash that is
 * as strong as that already stays as it is. A layer out of focus has half of what it wears.
 */
function dyeOf(background: Color, tint: Color, active: boolean, dimmed: boolean, worn: number): number {
  if (!(worn > 0)) return 0
  const quiet = washOf(background, active, false)
  const share = (quiet + Math.min(1, worn) * Math.max(0, strongestShare(background, tint) - quiet)) * strengthOf(dimmed)
  const wash = washOf(background, active, dimmed)
  return (share - wash) / (1 - wash)
}

/** What lies on the canvas: a surface over it, as one colour. */
function toneOver(background: Color, { fill, fillOpacity }: { fill: Color; fillOpacity: number }): Color {
  return mix(background, fill, fillOpacity)
}

/** A mark goes toward the ink by this share at a time until it tells from the floor. */
const MARK_STEP = 0.05

/**
 * A line of a sheet as it is drawn on a floor that wears more of the layer's colour: it tells from that floor as
 * well as it tells from the quiet one, which it would otherwise sink into, for both are the layer's colour. It goes
 * toward the ink of the canvas, and no further than that needs.
 */
function markOn(floor: Color, quiet: Color, mark: Color, ink: Color): Color {
  const needed = contrast(mark, quiet)
  for (let share = 0; share < 1; share += MARK_STEP) {
    const lifted = share === 0 ? mark : mix(mark, ink, share)
    if (contrast(lifted, floor) >= needed) return lifted
  }
  return ink
}

/**
 * A layer's number as the sheet reads it: 0 for none (or anything that is no number), never outside 0 … 1, and
 * in hundredths, as the pane and the outline say it and as the sliders write it. So a number only a file or an
 * agent can write (0.996) is drawn, picked and hidden behind as what it is called: a sheet that is said to be
 * "solid" is a floor, and one that is a floor is said to be solid.
 */
export function solidity(solid: number | undefined): number {
  return typeof solid === 'number' && solid > 0 ? Math.round(Math.min(1, solid) * 100) / 100 : 0
}

/** The tone of a floor: a sheet at `solid` 1, drawn over anything. What a legend or a test compares with. */
export function floorTone(background: Color, tint: Color, active: boolean, dimmed = false): Color {
  return solidFill(background, tint, washOf(background, active, dimmed), 1).fill
}

/** The opacity of the glass sheet's wash: the active layer's is the stronger one, a layer out of focus has half. */
function washOf(background: Color, active: boolean, dimmed: boolean): number {
  const theme = isDark(background) ? 'dark' : 'light'
  return (active ? ACTIVE.fill[theme] : INACTIVE.fill[theme]) * strengthOf(dimmed)
}

/** How much of a wash, a line or a plate shows: a layer out of focus has half. */
function strengthOf(dimmed: boolean): number {
  return dimmed ? 0.5 : 1
}

/**
 * A layer's colour as a line of it reads on this background. A light tint washes out on a light background (and
 * a dark one sinks into a dark background): the line and the tab lean toward the ink so they keep their edge.
 */
function lineOf(background: Color, tint: Color): Color {
  return mix(tint, inkFor(background), isDark(background) ? 0.12 : 0.22)
}

/** WCAG contrast ratio of two colours. */
function contrast(a: Color, b: Color): number {
  const la = luminance(a)
  const lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** A name on a tab is small type: it has to read at this contrast at the least. */
const TAB_CONTRAST = 4.6

/**
 * A plate filled with a layer's colour, and the ink that reads on it: the darker or the lighter ink, whichever
 * stands out more. A colour of middling lightness carries neither well; it is lifted (or sunk) a little at a
 * time until the name reads at `atLeast`, which keeps it the layer's colour. A name tab's plate on the stage,
 * and the plate of the layer's name on the page (src/ui/layerSign).
 */
export function plateAndInk(colour: Color, atLeast: number = TAB_CONTRAST): { plate: Color; ink: Color } {
  let plate = colour
  for (let step = 0; step < 16; step++) {
    const ink = contrast(INK_DARK, plate) >= contrast(INK_LIGHT, plate) ? INK_DARK : INK_LIGHT
    if (contrast(ink, plate) >= atLeast) return { plate, ink }
    plate = mix(plate, ink === INK_DARK ? '#ffffff' : '#000000', 0.06)
  }
  return { plate, ink: contrast(INK_DARK, plate) >= contrast(INK_LIGHT, plate) ? INK_DARK : INK_LIGHT }
}

/** The line of a layer as a light has it: lifted toward white on a dark ground, kept on a pale one (`ACTIVE.glowLift`). */
function litLine(background: Color, tint: Color): Color {
  return mix(lineOf(background, tint), '#ffffff', ACTIVE.glowLift[isDark(background) ? 'dark' : 'light'])
}

/** The line of light along the border of the sheet in hand: the lit line of the layer, mixed with the ground. */
function lineOfLight(background: Color, tint: Color, dimmed: boolean): Color {
  return mix(background, litLine(background, tint), ACTIVE.glowStrength[isDark(background) ? 'dark' : 'light'] * strengthOf(dimmed))
}

/**
 * The glowing edge of a sheet whose layer says that glow, 0 … 1, on the border that the sheet is drawn with:
 * no key at 0. The core goes from that border to the lit line of the layer as the number rises, so a faint
 * light is a border a little brighter and a strong one a line of light. On a pale ground nothing is brighter
 * than the ground: there the core is the layer at full strength and the falloff deepens the ground toward it,
 * as the halo of a glowing shape does.
 */
function glowingEdge(background: Color, tint: Color, dimmed: boolean, glow: number, border: Color): Pick<SheetColors, 'edgeLight'> {
  if (!(glow > 0)) return {}
  const strength = strengthOf(dimmed)
  return { edgeLight: { core: mix(border, mix(background, litLine(background, tint), strength), glow), ink: lineOf(background, tint), glow: glow * strength } }
}

/**
 * How a layer's sheet is drawn: with its surface (the glass sheet at `solid` 0, a floor at 1), or, where the
 * layer is outline only, with nothing but its striped edge. The name tab is the same either way. `glow` is the
 * glowing edge that the layer says (`Layer.sheetGlow`), 0 for none, and `worn` how much more of its colour its solid
 * sheet wears (`sheetTintOf`), 0 for the quiet wash. A sheet with a surface has the light of its edge while it
 * is not in hand (in hand it is drawn as it is without one), a sheet that is outline only in hand or not.
 */
export function sheetColors(background: Color, tint: Color, active: boolean, dimmed: boolean, solid = 0, outlineOnly = false, glow = 0, worn = 0): SheetColors {
  const edge = glowOf({ glow })
  // An outline-only sheet has no number: whatever comes with it is not read.
  if (outlineOnly) return edgeAlone(surfaceColors(background, tint, active, dimmed, 0, 0, 0), background, tint, active, dimmed, edge)
  return surfaceColors(background, tint, active, dimmed, solid, edge, worn)
}

/**
 * The same sheet with its surface taken away: what is left is its edge, striped, and its name tab untouched;
 * and on that edge the light of a layer that says a glowing edge.
 */
function edgeAlone(sheet: SheetColors, background: Color, tint: Color, active: boolean, dimmed: boolean, glow: number): SheetColors {
  const border = active ? sheet.border : mix(background, lineOf(background, tint), OUTLINE.borderStrength[isDark(background) ? 'dark' : 'light'] * strengthOf(dimmed))
  return {
    ...sheet,
    fillOpacity: 0,
    cover: 0,
    shadowOpacity: 0,
    glow: null,
    glowWidth: 0,
    ...glowingEdge(background, tint, dimmed, glow, border),
    border,
    borderWidth: active ? sheet.borderWidth : OUTLINE.borderWidth,
    stripes: { dash: OUTLINE.dash, gap: OUTLINE.gap },
    borderPulse: OUTLINE.pulseWidth,
  }
}

/** A sheet with its surface: the glass sheet, a floor, and everything between. Not in hand, it wears the glowing edge that its layer says. */
function surfaceColors(background: Color, tint: Color, active: boolean, dimmed: boolean, solid: number, glow: number, worn: number): SheetColors {
  const dark = isDark(background)
  const ink = inkFor(background)
  const line = lineOf(background, tint)
  const strength = strengthOf(dimmed)
  const cover = solidity(solid)
  const wash = washOf(background, active, dimmed)
  const dyed = cover > 0 ? dyeOf(background, tint, active, dimmed, worn) : 0
  const surface = solidFill(background, tint, wash, cover, dyed)
  /** A line of the sheet as it is drawn on this surface: as it is where the surface wears no more of its colour. */
  const drawn = (mark: Color): Color => (dyed > 0 ? markOn(toneOver(background, surface), toneOver(background, solidFill(background, tint, wash, cover)), mark, ink) : mark)
  if (active) {
    // The tab is filled with the layer's colour, and its name is in the ink that reads on that colour.
    // It reads at least as well as the names of the other layers do on their tabs.
    const others = contrast(mix(ink, background, 0.22), mix(background, line, 0.24))
    const { plate: tab, ink: tabText } = plateAndInk(mix(background, line, 0.92 * strength), Math.max(TAB_CONTRAST, others))
    // The pointer on it: a step toward its ink, no further than the name still reads.
    const hover = mix(tab, tabText, 0.1)
    return {
      ...surface,
      cover,
      border: drawn(mix(background, line, strength)),
      borderWidth: ACTIVE.borderWidth,
      glow: drawn(lineOfLight(background, tint, dimmed)),
      glowWidth: ACTIVE.glowWidth,
      tab,
      tabHover: contrast(tabText, hover) >= 4.5 ? hover : mix(tab, tabText === INK_DARK ? '#ffffff' : '#000000', 0.1),
      tabText,
      shadowOpacity: dark ? 0.34 : 0.17,
      stripes: null,
      borderPulse: 0,
    }
  }
  const border = drawn(mix(background, line, INACTIVE.borderStrength * strength))
  return {
    ...surface,
    cover,
    border,
    borderWidth: INACTIVE.borderWidth,
    glow: null,
    glowWidth: 0,
    ...glowingEdge(background, tint, dimmed, glow, border),
    tab: mix(background, line, 0.24 * strength),
    tabHover: mix(background, line, 0.4),
    tabText: mix(ink, background, dimmed ? 0.5 : 0.22),
    shadowOpacity: dark ? 0.34 : 0.17,
    stripes: null,
    borderPulse: 0,
  }
}

/**
 * The surface of a layer's sheet over the bare canvas, as one colour: what lies on the sheet, like the grid of the
 * layer in hand, is seen against it. The sheet at its full wash: a sheet out of focus stands between this and the
 * canvas.
 */
export function sheetTone(background: Color, tint: Color, active: boolean, solid = 0, outlineOnly = false, worn = 0): Color {
  return toneOver(background, sheetColors(background, tint, active, false, solid, outlineOnly, 0, worn))
}
