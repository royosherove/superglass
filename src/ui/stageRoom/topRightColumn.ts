import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'
import { create } from 'zustand'
import { CUBE_CORNER } from '../../scene/stage/constants'
import { cubeShown } from '../../scene/stage/cubeShown'
import { useUI } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'
import { sideDoorShown, useSidePanelOpen } from '../sidePanel/away'

/**
 * THE TOP RIGHT OF THE STAGE: who stands there and how far under the stage's top, the one place that answers
 * it. The stage's own corner belongs to the view cube in the 3D view and, in the flat view, to the button that
 * shows the side panel; under their room, or in the corner itself where neither is there, stands a column: the
 * corner of Record, then the list of layers hidden here (or its block for raised layers), then the card of an
 * update. Each stands under those before it that are drawn, so no two share a pixel, and none moves for one
 * that comes after it: the button of Record stays where it is when a layer is hidden.
 */

/** The things of the column, from the top down. */
export const COLUMN = ['record', 'layers', 'update'] as const
export type ColumnThing = (typeof COLUMN)[number]

/** How tall each thing is drawn, in px; 0 for one that is not on the stage. */
export type ColumnHeights = Readonly<Record<ColumnThing, number>>

/** What a thing in the stage's own corner keeps from the stage's top, in px: the `--sp-3` of the sheets. */
export const STAGE_CORNER = 12
/** The room between two things of the column, in px. */
export const COLUMN_GAP = 8

type Stage = Pick<UIState, 'viewMode' | 'exporting' | 'presenting' | 'showUI' | 'buildOnly'>

/**
 * Whether the column stands under the room that the view cube keeps: the cube is on the stage, or the button
 * that shows the side panel is. While the corner of Record stands, the room is kept through a replay of its
 * take too, which takes both out of the picture: the button that ends the replay stays where it was pressed.
 */
export function cornerTaken(ui: Stage, panelOpen: boolean, recordStands: boolean): boolean {
  const stage = recordStands ? { ...ui, exporting: false } : ui
  return cubeShown(stage) || sideDoorShown(stage, panelOpen)
}

/**
 * How far under the stage's top a thing of the column stands, in px. Undefined where it has the stage's own
 * corner to itself: its sheet says where that is.
 */
export function columnTop(thing: ColumnThing, heights: ColumnHeights, taken: boolean): number | undefined {
  let above = 0
  for (const other of COLUMN.slice(0, COLUMN.indexOf(thing))) if (heights[other] > 0) above += heights[other] + COLUMN_GAP
  if (!taken && above === 0) return undefined
  return (taken ? CUBE_CORNER.height : STAGE_CORNER) + above
}

const useHeights = create<ColumnHeights>(() => ({ record: 0, layers: 0, update: 0 }))

function say(thing: ColumnThing, height: number): void {
  if (useHeights.getState()[thing] !== height) useHeights.setState({ [thing]: height })
}

/**
 * For a thing of the column that is drawn: tells the column how tall it is for as long as it is in the page, and
 * answers where it stands (`columnTop`). `drawn` is its element, in the page for as long as its component is.
 */
export function useColumnTop(thing: ColumnThing, drawn: RefObject<HTMLElement | null>): number | undefined {
  const panelOpen = useSidePanelOpen()
  const recordStands = useHeights((heights) => heights.record > 0)
  const taken = useUI((ui) => cornerTaken(ui, panelOpen, recordStands))
  useLayoutEffect(() => {
    const element = drawn.current
    if (!element) return
    const measure = (): void => say(thing, Math.ceil(element.getBoundingClientRect().height))
    measure()
    // A page that cannot tell a change of size (a test's) keeps the first measure.
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    watch?.observe(element)
    return () => {
      watch?.disconnect()
      say(thing, 0)
    }
  }, [thing, drawn])
  return useHeights((heights) => columnTop(thing, heights, taken))
}
