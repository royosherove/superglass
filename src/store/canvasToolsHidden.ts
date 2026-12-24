import type { Selection } from '../model/types'
import type { UIState } from './uiStore'

type CaptureFlags = Pick<UIState, 'exporting' | 'filmShowsTools'>

/**
 * Whether the tools that lie in the canvas are hidden now. A capture draws the canvas alone, so they are hidden
 * while one runs, unless it is the film that asked to show them (`filmShowsTools`). Pure: whoever draws a tool
 * in a frame hands in the store as it stands at that moment.
 */
export function canvasToolsHidden(ui: CaptureFlags): boolean {
  return ui.exporting && !ui.filmShowsTools
}

/**
 * Whether the tools of the canvas are drawn for a film now, and not for a person at work. A film holds what a
 * recording holds: a tool that lies by something a recording does not hold lies in a film where it holds for
 * every person.
 */
export function canvasToolsFilmed(ui: CaptureFlags): boolean {
  return ui.exporting && ui.filmShowsTools
}

/** What a capture draws as selected where nothing was laid for it: nothing. */
const NOTHING: Selection = { nodeIds: [], edgeIds: [] }

/**
 * The selection that the canvas draws now: that of the person at work; nothing in a capture; in the film that
 * asked to show the tools of the canvas, what the film laid for the picture it draws (`filmSelection`), and
 * nothing where it laid nothing. The selection of the person is in no capture. The same answer is the same
 * object, so whoever reads it in a selector is drawn again only where the answer moved.
 */
export function selectionDrawn(ui: CaptureFlags & Pick<UIState, 'selection' | 'filmSelection'>): Selection {
  if (!ui.exporting) return ui.selection
  return (ui.filmShowsTools && ui.filmSelection) || NOTHING
}
