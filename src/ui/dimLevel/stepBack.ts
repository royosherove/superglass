import { dimLevel } from '../../factory/dim'
import { backgroundOf } from '../../model/backgroundOf'
import { DIM_LEVEL } from '../../model/dimSetting'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'

/** The setting's bounds in whole per cent, as a person reads and moves them. */
export const LEAST_PERCENT = Math.round(DIM_LEVEL.least * 100)
export const MOST_PERCENT = Math.round(DIM_LEVEL.most * 100)

/** How far the rest steps back on a drawing: by its own word or reckoned, and what the stage reads either way, in per cent. */
export function stepBackOf(doc: ArchDocument): { byHand: boolean; percent: number } {
  const background = backgroundOf(doc)
  const { dimLevel: said } = doc.settings
  return { byHand: said !== undefined, percent: Math.round(dimLevel(background, said) * 100) }
}

/** Writes the drawing's own level, kept within the setting's bounds; 'auto' takes it away, and the level is reckoned again. */
export function setStepBack(percent: number | 'auto'): void {
  useDoc.getState().apply((draft) => {
    if (percent === 'auto') delete draft.settings.dimLevel
    else draft.settings.dimLevel = Math.min(MOST_PERCENT, Math.max(LEAST_PERCENT, Math.round(percent))) / 100
  })
}
