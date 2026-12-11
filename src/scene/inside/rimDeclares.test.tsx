// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RimArrows } from './RimArrows'
import type { RimArrow } from './rimLayout'

/**
 * The rim says its plates to the stage's room by ONE declaration for as long as it has arrows:
 * mounted once, and mounted as the development server mounts everything (twice, the first taken
 * back), one wish stands; none once the rim has left. The room and the canvas are stand-ins here: what a wish
 * says is the layout's and the room's to hold (./rimLayout.test.ts, ../stageRoom/room.test.ts).
 */

/** The stage's camera looks straight down, as the flat view's does: no side of a shape faces it more than another. */
const LOOKS_DOWN = vi.hoisted(() => ({ updateMatrixWorld: () => {}, matrixWorld: { elements: [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1] } }))

/** The canvas and the one `get` of the stage (the same function for its life, as the stage's is), the arrows the rim draws, and the wishes that stand in the room. */
const stage = vi.hoisted(() => ({ canvas: document.createElement('canvas'), get: () => ({ camera: LOOKS_DOWN }), arrows: [] as unknown[], wishes: new Set<unknown>() }))

vi.mock('@react-three/fiber', () => ({
  useThree: (pick: (three: { gl: { domElement: HTMLCanvasElement }; get: () => unknown }) => unknown) => pick({ gl: { domElement: stage.canvas }, get: stage.get }),
  useFrame: () => {},
}))
vi.mock('@react-three/drei', () => ({ Line: () => null }))
vi.mock('./rimSource', () => ({ drawnRim: () => stage.arrows }))
vi.mock('../stageRoom/room', () => ({
  declareOnDrawing: (_id: string, wish: unknown) => {
    stage.wishes.add(wish)
    return () => stage.wishes.delete(wish)
  },
  placedOnDrawing: () => null,
}))

/** An arrow of a connector the open diagram does not hold: the rim stands, and draws nothing for it. */
const ARROW = { key: 'e1.target', edgeId: 'e1', end: 'target', side: 'w', points: 'in', words: 'from Source control', drawn: 'from Source control', link: null, said: null, chosen: null, outside: null, hint: '', listHint: '', goHint: '', inner: { x: 0, z: 0 }, outer: { x: -80, z: 0 }, layerId: null, tie: null } satisfies RimArrow

let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  stage.arrows = [ARROW]
  stage.wishes.clear()
  root = createRoot(document.body.appendChild(document.createElement('div')))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("the rim's one declaration of its plates", () => {
  it('stands once while the rim has arrows, mounted once, and not at all after it has left', () => {
    act(() => root.render(<RimArrows />))
    expect(stage.wishes.size).toBe(1)
    act(() => root.unmount())
    expect(stage.wishes.size).toBe(0)
  })

  it('stands once under StrictMode, which mounts everything twice, and not at all after it has left', () => {
    act(() => root.render(<StrictMode><RimArrows /></StrictMode>))
    expect(stage.wishes.size).toBe(1)
    act(() => root.unmount())
    expect(stage.wishes.size).toBe(0)
  })

  it('is the same wish from render to render, and is taken back when the last arrow goes', () => {
    act(() => root.render(<RimArrows />))
    const [wish] = stage.wishes
    act(() => root.render(<RimArrows />))
    expect([...stage.wishes]).toEqual([wish])
    stage.arrows = []
    act(() => root.render(<RimArrows />))
    expect(stage.wishes.size).toBe(0)
  })
})
