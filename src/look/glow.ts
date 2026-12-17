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
