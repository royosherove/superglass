import { EXTENT, LIMITS, WORLD } from '../../model/validate'

/**
 * The most the document format takes: the validator's own numbers (model/validate.ts). The panel never writes
 * more than this, so nothing made here comes back "repaired" after a reload. `limits.test.ts` checks that a
 * shape at a limit survives a file untouched and one past it does not.
 */

/** Furthest a shape's X or Y may be from the origin. */
export const POSITION_LIMIT: number = WORLD

/** Largest width, depth, height or lift of a shape. */
export const EXTENT_LIMIT: number = EXTENT

/** Most characters in the text of a shape or a connector. */
export const LABEL_LIMIT: number = LIMITS.label

export function clampTo(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/** The first `LABEL_LIMIT` characters of a text, without leaving half of a character pair at the cut. */
export function withinLabelLimit(text: string): string {
  if (text.length <= LABEL_LIMIT) return text
  const last = text.charCodeAt(LABEL_LIMIT - 1)
  const splitsPair = last >= 0xd800 && last <= 0xdbff
  return text.slice(0, splitsPair ? LABEL_LIMIT - 1 : LABEL_LIMIT)
}
