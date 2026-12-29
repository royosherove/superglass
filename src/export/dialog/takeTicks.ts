import { holdsPointer } from '../../record/pointerMark'
import type { Take } from '../../record/take'
import { takeShowsSelected } from '../../record/takeSelected'
import type { Hover } from '../../store/canvasToolsHidden'
import { holdsCommand, holdsLabel } from '../filmLabel'
import type { FilmTick } from '../keptRecordingFilm'
import { commandSaid } from '../recording'
import { takeShowsCube } from './takeCube'
import { takeShowsGrid } from './takeGrid'
import { takeShowsSheetInHand } from './takeSheetInHand'

/**
 * What a film of a take can show beside the canvas: the one place that answers it. "The recording" in the Export
 * window offers a tick only where its question says yes, and the film of a kept recording that a server asks for
 * says by the same questions which asked tick the recording does not hold. Each reads a take and nothing else;
 * no take in hand holds nothing.
 */

/** True where the take in hand holds where the pointer went: only then is the tick offered. */
export const takeHoldsPointer = (take: Take | null): boolean => take !== null && holdsPointer(take)

/** True where the drawing of the take in hand showed its grid. */
export const takeHasGrid = (take: Take | null): boolean => take !== null && takeShowsGrid(take)

/** True where the take in hand holds a selected shape or connector. */
export const takeHasSelected = (take: Take | null): boolean => take !== null && takeShowsSelected(take)

/** Asks a take whether some entry of its hover shows one thing: read from the take once, since a window asks at each of its drawings and a track holds thousands of entries. */
function hoverSays(shows: (hover: Hover) => boolean): (take: Take | null) => boolean {
  const found = new WeakMap<Take, boolean>()
  return (take) => {
    if (take === null) return false
    const says = found.get(take) ?? take.hover?.some((entry) => shows(entry.is)) ?? false
    found.set(take, says)
    return says
  }
}

/** True where the take in hand holds a shape or a connector that was under the pointer, or a loop that lit up: only then is the tick Hover offered. */
export const takeHasHoverShown = hoverSays(({ nodeId, edgeId, litLoopId }) => nodeId !== null || edgeId !== null || litLoopId !== undefined)

/** True where the hover of the take in hand holds what a tool lies by: a shape, which wears connection dots, or a picked loop, which wears handles. */
export const takeHasHoverTools = hoverSays(({ nodeId, loopId }) => nodeId !== null || loopId !== null)

/** True where the take in hand stood in the 3D view, whose cube a film can show. */
export const takeHasCube = (take: Take | null): boolean => take !== null && takeShowsCube(take)

/** True where a film of the take in hand can show the frame of the layer that was in hand in it: then the take stood in the 3D view too. */
export const takeHasSheetInHand = (take: Take | null): boolean => take !== null && takeShowsSheetInHand(take)

/** True where a film of the take in hand can show a tool of the canvas: only then is their tick offered. */
export const takeHasTools = (take: Take | null): boolean => takeHasGrid(take) || takeHasSelected(take) || takeHasHoverTools(take) || takeHasCube(take)

/** True where a phase held the stage in the take in hand. */
export const takeHoldsPhase = (take: Take | null): boolean => take !== null && holdsLabel(take)

/** True where the take in hand holds a command of which a label says the title. */
export const takeHoldsCommand = (take: Take | null): boolean => take !== null && holdsCommand(take, commandSaid)

/** True where a film of the take in hand can write a label: only then is their tick offered. */
export const takeHoldsWords = (take: Take | null): boolean => takeHoldsPhase(take) || takeHoldsCommand(take)

/** The question of each tick of a film of a kept recording, by the name that it is asked by. There the tools of the canvas bring the hover with them (../keptRecordingFilm.ts). */
export const TAKE_CAN_SHOW: Readonly<Record<FilmTick, (take: Take | null) => boolean>> = { pointer: takeHoldsPointer, canvasTools: (take) => takeHasTools(take) || takeHasHoverShown(take), labels: takeHoldsWords }
