// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { stageContent, whenDiagramSteady } from '../../scene/diagramTransition'
import { aReaderLooks } from '../../scene/readersStage'
import { holdReadOnly, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { drawingOfTwoLevels, IN_THE_MILL, MILL } from './insideTestkit'
import { DiagramVeil, VEIL_NAME } from './stillVeil'
import { goInside, goOut, readerGoesInside, takeBack } from './wayInside'

/**
 * The way of a reader into the diagram inside a shape and out of it, as it is seen: what the veil of the still
 * stage shows and the scale that the group of the stage is given, frame by frame, from a press until the stage
 * is steady. No row waits for a time: each waits for the steady stage and counts what the frames showed.
 */

/** What one frame showed: whether the veil was down, and the scale of the group. */
interface Shown {
  down: boolean
  scale: number
}

let root: Root
let box: HTMLElement

/** Asks of the page as a reader's computer answers: for less motion, or not. */
const lessMotion = (asked: boolean): void => void (window.matchMedia = (() => ({ matches: asked })) as unknown as typeof window.matchMedia)

/** What each frame shows from here until the stage is steady after `move`, the frame at rest last. */
async function framesOf(move: () => Promise<boolean>): Promise<Shown[]> {
  const veil = box.querySelector<HTMLElement>(`[data-testid="${VEIL_NAME}"]`)!
  const shown: Shown[] = []
  let looking = true
  const look = (): void => {
    shown.push({ down: veil.style.opacity === '1', scale: stageContent.scale })
    if (looking) requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
  expect(await move()).toBe(true)
  await whenDiagramSteady()
  looking = false
  await new Promise((frame) => requestAnimationFrame(frame))
  look()
  return shown
}

/** How many times the veil came down in these frames. */
const cameDown = (shown: Shown[]): number => shown.filter((frame, at) => frame.down && !shown[at - 1]?.down).length
/** The first frame after the veil lifted. */
const atTheLift = (shown: Shown[]): Shown => shown[shown.findLastIndex((frame) => frame.down) + 1]

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false })
  lessMotion(false)
  holdReadOnly(false)
  useDoc.getState().setDocument(drawingOfTwoLevels())
  holdReadOnly(true)
  useUI.getState().clearSelection()
  aReaderLooks()
  readerGoesInside()
  takeBack()
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  act(() => root.render(<DiagramVeil />))
})
afterEach(() => {
  act(() => root.unmount())
  box.remove()
  holdReadOnly(false)
})

describe('the way in and the way out of a reader, with the veil and the burst', () => {
  it('on the way in the veil comes down once; the diagram inside is below its full size when the veil lifts, and whole at rest', async () => {
    const shown = await framesOf(() => goInside(MILL))
    expect(useDoc.getState().doc.openDiagramId).toBe(IN_THE_MILL)
    expect(cameDown(shown)).toBe(1)
    expect(atTheLift(shown).scale).toBeLessThan(1)
    expect(shown.at(-1)).toEqual({ down: false, scale: 1 })
    // Before the veil is down the drawing keeps its size: the camera alone moves.
    expect(shown.slice(0, shown.findIndex((frame) => frame.down)).every((frame) => frame.scale === 1)).toBe(true)
  })

  it('on the way out the veil comes down once and the diagram shrinks under it; the diagram that comes back is whole when the veil lifts', async () => {
    await framesOf(() => goInside(MILL))
    const shown = await framesOf(goOut)
    expect(useDoc.getState().doc.openDiagramId ?? null).toBeNull()
    expect(cameDown(shown)).toBe(1)
    expect(shown.filter((frame) => frame.down && frame.scale < 1).length).toBeGreaterThan(0)
    expect(atTheLift(shown)).toEqual({ down: false, scale: 1 })
    expect(shown.at(-1)).toEqual({ down: false, scale: 1 })
  })

  it('where less motion is asked the veil never comes down and the drawing never leaves its full size, in and out', async () => {
    lessMotion(true)
    const shown = [...(await framesOf(() => goInside(MILL))), ...(await framesOf(goOut))]
    expect(useDoc.getState().doc.openDiagramId ?? null).toBeNull()
    expect(shown.length).toBeGreaterThan(2)
    expect(shown.filter((frame) => frame.down || frame.scale !== 1)).toEqual([])
  })
})
