import type { DocSettings } from '../model/types'
import { LOOKS } from './palette'
import type { LookAsked, LookKept } from './palette'

/**
 * What the rule of a look keeps between two turns, as the two settings of a drawing file: `palette`, the look
 * that the drawing is in, and `paletteOver`, the canvas colour that the look replaced. The one place that
 * turns the one into the other, read by everything that lays a look.
 */

/** What can be asked for, in the order in which it is offered: each look, then the drawing as it was drawn. */
export const LOOKS_ASKED: readonly LookAsked[] = [...LOOKS, 'none']

/** What the settings keep of the look of their drawing; nothing where the drawing is as drawn. */
export function keptOf(settings: DocSettings): LookKept | undefined {
  if (settings.palette === undefined) return undefined
  return settings.paletteOver === undefined ? { look: settings.palette } : { look: settings.palette, over: settings.paletteOver }
}

/** The settings with what the rule answered to keep; with nothing to keep they say no look. */
export function withKept(settings: DocSettings, kept: LookKept | undefined): DocSettings {
  const { palette: _look, paletteOver: _over, ...rest } = settings
  if (!kept) return rest
  return kept.over === undefined ? { ...rest, palette: kept.look } : { ...rest, palette: kept.look, paletteOver: kept.over }
}
