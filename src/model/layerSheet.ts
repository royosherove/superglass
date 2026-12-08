import type { Layer } from './types'

/**
 * What a layer keeps of its sheet in the 3D view, and how that is said. A layer keeps a number (`Layer.solid`,
 * above 0: how solid its sheet is), or that it is outline only (`Layer.outlineOnly`: no surface, a striped
 * edge), or nothing: the see-through sheet every layer starts with. Never both. Pure, so that a file's reader,
 * an operation, the outline and the diff a script reads, and the Layers pane keep it and say it by these lines.
 */

/** What a layer keeps of its sheet: nothing (the see-through sheet), a number, or that it is outline only. Never both. */
export type SheetKept = Pick<Layer, 'solid' | 'outlineOnly'>

/** The sheet with no surface, as it is called wherever it is said. */
export const OUTLINE_ONLY = 'outline only'

/**
 * What a layer keeps, read from something that may say more than a layer may keep: a number above 0 alone (a
 * file that says both is read as its number, which is what every build from before "outline only" draws from
 * the same file), else that it is outline only, else nothing.
 */
export function sheetKept(of: SheetKept): SheetKept {
  if (typeof of.solid === 'number' && of.solid > 0) return { solid: of.solid }
  return of.outlineOnly ? { outlineOnly: true } : {}
}

/** Makes a layer keep that of its sheet and nothing else: the one writer of the two fields. */
export function keepSheet(layer: Layer, of: SheetKept): void {
  const { solid, outlineOnly } = sheetKept(of)
  if (solid === undefined) delete layer.solid
  else layer.solid = solid
  if (outlineOnly) layer.outlineOnly = true
  else delete layer.outlineOnly
}

/**
 * A sheet that is not the see-through one, in the pane's words and rounding: "outline only" where nothing of it
 * is drawn but its edge, "solid" from 99.5%, else how solid ("60% solid"). Null for the see-through sheet, and
 * for a number under half a percent.
 */
export function sheetMark(layer: SheetKept): string | null {
  if (layer.outlineOnly) return OUTLINE_ONLY
  const percent = typeof layer.solid === 'number' && layer.solid > 0 ? Math.round(Math.min(1, layer.solid) * 100) : 0
  if (percent <= 0) return null
  return percent >= 100 ? 'solid' : `${percent}% solid`
}
