import type { ID, Selection } from '../model/types'
import type { UIState } from './uiStore'

/**
 * What is under the pointer and which loop is picked: the id of a shape, of a connector and of a loop, each or
 * none. The loop that lit up where the pointer rested on its line, and the connector whose band of a Sankey is
 * under the pointer: an id each, and no key where there is none.
 */
export interface Hover {
  readonly nodeId: ID | null
  readonly edgeId: ID | null
  readonly loopId: ID | null
  readonly litLoopId?: ID
  readonly bandId?: ID
}

type CaptureFlags = Pick<UIState, 'exporting' | 'filmShowsTools'>
type DrawnFlags = CaptureFlags & Pick<UIState, 'selection' | 'filmSelection'>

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
export function selectionDrawn(ui: DrawnFlags): Selection {
  if (!ui.exporting) return ui.selection
  return (ui.filmShowsTools && ui.filmSelection) || NOTHING
}

/** The set of a long list of ids, made once for one list object: a selection of many is not walked for each shape or connector that asks. */
const sets = new WeakMap<readonly ID[], Set<ID>>()

function among(ids: readonly ID[], id: ID): boolean {
  if (ids.length < 8) return ids.includes(id)
  let set = sets.get(ids)
  if (!set) {
    set = new Set(ids)
    sets.set(ids, set)
  }
  return set.has(id)
}

/**
 * Whether the canvas draws this shape as selected now (`selectionDrawn`). A yes or a no: a shape that asks in a
 * selector is drawn again only where its own answer moved.
 */
export function shapeDrawnSelected(ui: DrawnFlags, id: ID): boolean {
  return among(selectionDrawn(ui).nodeIds, id)
}

/** Whether the canvas draws this connector as selected now: the same reader, asked for a connector. */
export function connectorDrawnSelected(ui: DrawnFlags, id: ID): boolean {
  return among(selectionDrawn(ui).edgeIds, id)
}

type FilmFlags = CaptureFlags & Pick<UIState, 'filmShowsHover'>
type HoverFlags = FilmFlags & Pick<UIState, 'hoveredNodeId' | 'hoveredEdgeId' | 'filmHover'>
type LoopFlags = CaptureFlags & Pick<UIState, 'pickedHomeLoopId' | 'filmHover'>

/**
 * Whether a film draws marks of its laid hover now: what the pointer did (`filmShowsHover`), the tools of the
 * canvas, or both. The entry that it laid is the whole of what the recording holds, and each reader under this
 * one takes of it what its own flag asks for.
 */
export function hoverLaidFilmed(ui: FilmFlags): boolean {
  return ui.exporting && (ui.filmShowsHover || ui.filmShowsTools)
}

/** What a capture draws as under the pointer and as picked where nothing was laid for it: nothing. */
const NOTHING_HOVERED: Hover = { nodeId: null, edgeId: null, loopId: null }

/**
 * What a capture draws as under the pointer and as the lit loop: in the film that shows what the pointer did,
 * what the film laid for the picture it draws (`filmHover`), and else nothing. What the person points at and the
 * loop that their pointer lights are in no capture: their pointer rests on the window that saves.
 */
function hoverFilmed(ui: Pick<UIState, 'filmShowsHover' | 'filmHover'>): Hover {
  return (ui.filmShowsHover && ui.filmHover) || NOTHING_HOVERED
}

/** What a capture draws of the tools that lie by the laid hover: the same entry in the film that asked to show the tools of the canvas, and else nothing. */
function toolsOfHoverFilmed(ui: Pick<UIState, 'filmShowsTools' | 'filmHover'>): Hover {
  return (ui.filmShowsTools && ui.filmHover) || NOTHING_HOVERED
}

/** Whether the canvas draws this shape as under the pointer now: at work the one that the person points at, in a capture as `hoverFilmed` says. */
export function shapeDrawnHovered(ui: HoverFlags, id: ID): boolean {
  return (ui.exporting ? hoverFilmed(ui).nodeId : ui.hoveredNodeId) === id
}

/** Whether the canvas draws this connector as under the pointer now: the same reader, asked for a connector. */
export function connectorDrawnHovered(ui: HoverFlags, id: ID): boolean {
  return (ui.exporting ? hoverFilmed(ui).edgeId : ui.hoveredEdgeId) === id
}

/** The shape under the pointer that wears its connection dots in a film: the laid one where the film shows the tools of the canvas, whether or not it shows the hover. */
export function shapeWithDotsFilmed(ui: Pick<UIState, 'filmShowsTools' | 'filmHover'>): ID | null {
  return toolsOfHoverFilmed(ui).nodeId
}

/** The loop that the canvas draws as picked now, or none: at work the one that the person picked, in a capture as `toolsOfHoverFilmed` says. */
export function loopDrawnPicked(ui: LoopFlags): ID | null {
  return ui.exporting ? toolsOfHoverFilmed(ui).loopId : ui.pickedHomeLoopId
}

/**
 * The loop that the canvas draws as lit now, or none: at work the one that the pointer of the person lights
 * (`ofThePerson`: the store of the interaction holds it, and whoever asks hands it in), in a capture as
 * `hoverFilmed` says.
 */
export function loopDrawnLit(ui: Pick<UIState, 'exporting' | 'filmShowsHover' | 'filmHover'>, ofThePerson: ID | null): ID | null {
  return ui.exporting ? (hoverFilmed(ui).litLoopId ?? null) : ofThePerson
}

/**
 * The band of a Sankey that the canvas draws as under the pointer now, by its connector, or none: at work the one
 * that the person points at (`ofThePerson`: the stage finds it, and whoever asks hands it in), in a capture as
 * `hoverFilmed` says.
 */
export function bandHoveredDrawn(ui: Pick<UIState, 'exporting' | 'filmShowsHover' | 'filmHover'>, ofThePerson: ID | null): ID | null {
  return ui.exporting ? (hoverFilmed(ui).bandId ?? null) : ofThePerson
}
