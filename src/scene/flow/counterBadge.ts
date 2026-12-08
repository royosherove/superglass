import { footprintBounds, nodeStandingTopY } from '../../model/geometry'
import type { ArchDocument, NodeItem, Vec3 } from '../../model/types'

/** Layout of the small count badge that floats by a shape while counters are on. Pure numbers, no three.js. */

/** Text size of a badge in world units (a little under a shape label). */
export const BADGE_FONT = 12
export const BADGE_HEIGHT = 18
const BADGE_PADDING = 5
/** Average advance of a character of the label font, as a fraction of the font size. */
const CHARACTER = 0.54
/** How far the badge hovers above the highest point of its shape. */
const HOVER = 14
/** A badge is never drawn shorter than this many pixels: a count nobody can read is not a counter. */
const MIN_SCREEN_HEIGHT = 17
/** …but it stops growing at this multiple of its real size, so a far-away diagram is not buried in badges. */
const MAX_GROWTH = 4

/** A count as short text: 0 … 999, then 1.2k, 12k, 1.2M. */
export function formatCount(count: number): string {
  const n = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0
  if (n < 1000) return String(n)
  if (n < 10_000) return `${trimZero((Math.floor(n / 100) / 10).toFixed(1))}k`
  if (n < 1_000_000) return `${Math.floor(n / 1000)}k`
  if (n < 10_000_000) return `${trimZero((Math.floor(n / 100_000) / 10).toFixed(1))}M`
  return `${Math.floor(n / 1_000_000)}M`
}

function trimZero(text: string): string {
  return text.endsWith('.0') ? text.slice(0, -2) : text
}

/** Width of the pill behind `text`: never narrower than it is tall, so a single digit sits in a circle. */
export function badgeWidth(text: string): number {
  return Math.max(BADGE_HEIGHT, Math.ceil(text.length * BADGE_FONT * CHARACTER + BADGE_PADDING * 2))
}

/**
 * Where a shape's badge goes: above its top face, towards the north-east corner of its footprint.
 * Off-centre on purpose: seen from straight above (the 2D view) a badge over the middle would cover the label,
 * while near the corner it sits like a notification badge on a card. In 3D it still reads as "above the shape":
 * above all of it, so a picture that stands taller than its base does not reach into its own count.
 */
export function badgeAnchor(doc: ArchDocument, node: NodeItem): Vec3 {
  const bounds = footprintBounds(node)
  const halfWidth = (bounds.maxX - bounds.minX) / 2
  const halfDepth = (bounds.maxZ - bounds.minZ) / 2
  // 0.72 of the way to the corner lands on the outline of round shapes and just inside the corner of boxes.
  return {
    x: node.position.x + halfWidth * 0.72,
    y: nodeStandingTopY(doc, node) + HOVER,
    z: node.position.z - halfDepth * 0.72,
  }
}

/**
 * How much to enlarge a badge so it stays readable, given how many screen pixels one world unit covers where
 * the badge is. 1 when zoomed in (the badge is then simply part of the scene), more as the view pulls back.
 */
export function badgeScale(pixelsPerUnit: number): number {
  if (!(pixelsPerUnit > 0)) return 1
  return Math.max(1, Math.min(MAX_GROWTH, MIN_SCREEN_HEIGHT / (BADGE_HEIGHT * pixelsPerUnit)))
}
