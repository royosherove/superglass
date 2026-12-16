import { isHexColor } from '../../model/colors'
import type { ID } from '../../model/types'
import { patchEdges } from './edits'

/** What the row "Text colours" sets on a connector: the colour of its text, and of the background behind that text. */
export type TextColourProperty = 'textColor' | 'textBackground'

/**
 * What a field of "Text colours" lays on its connectors: for Auto nothing, so the property goes; else the colour
 * as the field hands it. It is the one way from the row into the drawing: a text that is no colour, or that has
 * a blank beside its colour, lays nothing.
 */
export function layTextColour(ids: readonly ID[], property: TextColourProperty, picked: string): void {
  if (picked === 'auto') patchEdges(ids, { style: { [property]: undefined } })
  else if (isHexColor(picked) && picked === picked.trim()) patchEdges(ids, { style: { [property]: picked } })
}
