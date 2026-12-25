import { isHexColor, NO_TEXT_PLATE } from '../../model/colors'
import type { EdgeItem, ID } from '../../model/types'
import { patchEdges } from './edits'

/** What the row "Text colours" sets on a connector: the colour of its text, and of the background behind that text. */
export type TextColourProperty = 'textColor' | 'textBackground'

/** The name of the button and of the command that take the plate from under the text of connectors, and what the row says while it is on. */
export const NO_TEXT_BACKGROUND = 'No text background'

/** Whether the connector says that no plate is drawn under its text. */
export const saysNoTextPlate = (edge: EdgeItem): boolean => edge.style.textPlate === NO_TEXT_PLATE

/** Whether "No text background" is on for these connectors: there is one, and each says that no plate is drawn. */
export const noTextBackgroundIsOn = (edges: readonly EdgeItem[]): boolean => edges.length > 0 && edges.every(saysNoTextPlate)

/**
 * One press of "No text background", in one step of Undo: off where it is on for these connectors, so their
 * plates are drawn again; else on for each of them. The colour of the plate that a connector says is not touched.
 */
export function pressNoTextBackground(edges: readonly EdgeItem[]): void {
  const textPlate = noTextBackgroundIsOn(edges) ? undefined : NO_TEXT_PLATE
  patchEdges(edges.map((edge) => edge.id), { style: { textPlate } })
}

/**
 * What a field of "Text colours" shows for a connector: its colour, or Auto where it says none. The field of the
 * background shows the word for no plate where the connector says it, never the colour that is kept under the word.
 */
export function textColourShown(edge: EdgeItem, property: TextColourProperty): string {
  if (property === 'textBackground' && saysNoTextPlate(edge)) return NO_TEXT_PLATE
  return edge.style[property]?.toLowerCase() ?? 'auto'
}

/**
 * What a field of "Text colours" lays on its connectors: for Auto nothing, so the property goes; else the colour
 * as the field hands it. It is the one way from the row into the drawing: a text that is no colour, or that has
 * a blank beside its colour, lays nothing. A pick for the background draws the plate again, in the same step.
 */
export function layTextColour(ids: readonly ID[], property: TextColourProperty, picked: string): void {
  const plateAgain = property === 'textBackground' ? { textPlate: undefined } : {}
  if (picked === 'auto') patchEdges(ids, { style: { [property]: undefined, ...plateAgain } })
  else if (isHexColor(picked) && picked === picked.trim()) patchEdges(ids, { style: { [property]: picked, ...plateAgain } })
}
