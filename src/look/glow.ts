/** The least and the most that a style may say as its glow: of a shape and of a connector, in a file and on the clipboard. */
export const GLOW_BOUNDS = { least: 0, most: 1 } as const

/** A style as far as its glow goes: of a shape or of a connector. */
export interface SaysGlow {
  glow?: number
}

/**
 * How strongly a style glows: its number inside the bounds, and 0 where the style says none or says what is no
 * finite number. Whoever draws, writes or sets a glow asks here.
 */
export function glowOf(style: SaysGlow | undefined): number {
  const glow: unknown = style?.glow
  if (typeof glow !== 'number' || !Number.isFinite(glow)) return 0
  return Math.min(GLOW_BOUNDS.most, Math.max(GLOW_BOUNDS.least, glow))
}

/**
 * A standing halo is drawn at this share of its strength while something else is lit (a run that plays, a step
 * in hand), so that the glow of the work stays the strongest thing on the stage.
 */
export const HALO_SHARE_WHILE_LIT = 0.35

/** A halo fainter than this is not drawn at all: nobody could see it. */
const HALO_GONE = 0.004

/**
 * How strongly a standing halo is drawn, 0 … 1: by the glow of its style, by how faint its thing is drawn
 * (`shown`, 0 … 1) and lower while something else is lit. 0 is no halo at all.
 */
export function haloShown(style: SaysGlow | undefined, shown: number, otherLit: boolean): number {
  const by = glowOf(style) * (shown > 0 ? Math.min(1, shown) : 0) * (otherLit ? HALO_SHARE_WHILE_LIT : 1)
  return by > HALO_GONE ? by : 0
}

/** One band of the halo of a connector: how wide it is, in widths of its line as drawn, and its share of the halo's strength. */
export interface HaloBand {
  widths: number
  share: number
}

/**
 * The halo of a glowing connector: two bands under its line in its own colour, the near one stronger and the far
 * one a breath, so that the edge is soft. `strength` is how much of its colour the near band shows at a glow of 1.
 * A band has no least width on the screen: it is as many widths of its line as it says, however small the line
 * is drawn, so from far a glowing connector stays a line with a soft edge.
 */
export const CONNECTOR_HALO = {
  strength: 0.5,
  bands: [
    { widths: 2.5, share: 1 },
    { widths: 4, share: 0.45 },
  ] as readonly HaloBand[],
} as const

/** The whole halo of a connector is never wider than this many widths of its line. */
export const CONNECTOR_HALO_WIDTHS = Math.max(...CONNECTOR_HALO.bands.map((band) => band.widths))

/** How wide a band of the halo is, in the unit of `line`: the width its line is drawn at this frame. */
export function haloBandWidth(line: number, band: HaloBand): number {
  return line > 0 ? line * band.widths : 0
}

/**
 * The band of a glowing shape: how far it reaches from the outline, in the units of the drawing, and how much of
 * the shape's colour it shows at the outline at a glow of 1. It fades to nothing at its reach.
 */
export const SHAPE_HALO = { reach: 22, strength: 0.6 } as const
