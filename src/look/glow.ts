/**
 * The least and the most that a style may say as its glow: of a shape and of a connector, in a file and on the
 * clipboard. The edge of a layer's sheet glows inside the same two (`Layer.sheetGlow`, src/model/layerSheet.ts).
 */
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

/**
 * A halo that is not stronger than this is not drawn at all: nobody could see it. The edge of a layer's sheet keeps
 * no glow that is not over it (src/model/layerSheet.ts).
 */
export const HALO_GONE = 0.004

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

/**
 * At the most this many standing halos are drawn at a time, shapes and connectors together. Measured on a
 * graphics card with a drawing of 500 shapes: up to here the middle frame is within 2 ms of the same drawing
 * with no glow, in both views. The soft glow of selected shapes goes by the same number (`GLOW_MAX_SELECTED`).
 */
export const HALOS_MOST = 50

/** The two kinds of thing that wear a halo, in the order in which they take their turns. */
const HALO_KINDS = ['shapes', 'connectors'] as const

/** Ids of shapes and of connectors, each list for itself: a shape and a connector may share an id. */
export interface HaloIds<Ids> {
  shapes: Ids
  connectors: Ids
}

/**
 * Which of the glowing things of a drawing wear their halo, `most` at the most: those in hand first, then
 * shapes and connectors by turns, each in the order of the drawing. The view has no say, so no halo comes or
 * goes as the view turns; a drawing past the bound is told nothing.
 */
export function haloWearers(glowing: HaloIds<readonly string[]>, inHand: HaloIds<ReadonlySet<string>>, most: number = HALOS_MOST): HaloIds<ReadonlySet<string>> {
  const worn = { shapes: new Set<string>(), connectors: new Set<string>() }
  let left = most
  const take = (kind: (typeof HALO_KINDS)[number], id: string) => {
    if (left <= 0 || worn[kind].has(id)) return
    worn[kind].add(id)
    left--
  }
  for (const kind of HALO_KINDS) for (const id of glowing[kind]) if (inHand[kind].has(id)) take(kind, id)
  const longest = Math.max(glowing.shapes.length, glowing.connectors.length)
  for (let at = 0; left > 0 && at < longest; at++) for (const kind of HALO_KINDS) if (at < glowing[kind].length) take(kind, glowing[kind][at])
  return worn
}

/**
 * A colour has a hue of its own where its strongest channel lies at least this share of the whole range from its
 * weakest. Taken from pictures of halos on the light canvases: under it (ink, slate, a navy) a halo reads as a
 * shadow, over it (a strong blue, a dark red, every lively colour of the palette) as the colour of its thing.
 */
export const HALO_HUE_LEAST = 0.35
