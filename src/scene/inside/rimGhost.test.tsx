// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LeavingLine } from '../edges/leavesInside'
import { RimArrows } from './RimArrows'
import type { RimArrow } from './rimLayout'

/**
 * The rim asks, in its render, which of its arrows' connectors the stage draws fading from their shapes
 * (`../edges/leavesInside.ts`), and draws no line of its own to those shapes. That question is asked of a pure
 * file and kept in no state of the rim's: mounted once, and mounted as the development server mounts everything
 * (twice, the first taken back), the rim says its plates to the stage's room ONCE as before and takes that back
 * when it leaves, and nothing is thrown. The room, the canvas and the pure file's answer are stand-ins here:
 * which arrows fade is held by `../edges/leavesInside.test.ts`, the line on the stage by the browser's cases.
 */

/** The stage's camera looks straight down, as the flat view's does: no side of a shape faces it more than another. */
const LOOKS_DOWN = vi.hoisted(() => ({ updateMatrixWorld: () => {}, matrixWorld: { elements: [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1] } }))

/** The canvas and the one `get` of the stage, the arrows the rim draws, the lines said to fade, and the wishes that stand in the room. */
const stage = vi.hoisted(() => ({ canvas: document.createElement('canvas'), get: () => ({ camera: LOOKS_DOWN }), arrows: [] as unknown[], fading: [] as unknown[], asked: 0, wishes: new Set<unknown>() }))

vi.mock('@react-three/fiber', () => ({
  useThree: (pick: (three: { gl: { domElement: HTMLCanvasElement }; get: () => unknown }) => unknown) => pick({ gl: { domElement: stage.canvas }, get: stage.get }),
  useFrame: () => {},
}))
vi.mock('@react-three/drei', () => ({ Line: () => null }))
vi.mock('./rimSource', () => ({ drawnRim: () => stage.arrows }))
vi.mock('../edges/leavesInside', () => ({
  leavingLines: () => {
    stage.asked++
    return stage.fading
  },
  leavesFading: (lines: readonly LeavingLine[], arrow: Pick<RimArrow, 'key'>) => lines.some((line) => line.key === arrow.key),
  leavingReach: () => [],
}))
vi.mock('../stageRoom/room', () => ({
  declareOnDrawing: (_id: string, wish: unknown) => {
    stage.wishes.add(wish)
    return () => stage.wishes.delete(wish)
  },
  placedOnDrawing: () => null,
}))

/** An arrow of a connector the open diagram does not hold, whose line the pure file says fades: the rim stands, and draws nothing for it. */
const ARROW = { key: 'e1.target', edgeId: 'e1', end: 'target', side: 'w', points: 'in', words: 'from Source control', drawn: 'from Source control', link: null, said: null, chosen: 'pr', outside: null, hint: '', listHint: '', goHint: '', inner: { x: 0, z: 0 }, outer: { x: -80, z: 0 }, layerId: null, tie: { x: 50, z: 0 } } satisfies RimArrow

let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  stage.arrows = [ARROW]
  stage.fading = [{ key: ARROW.key }]
  stage.asked = 0
  stage.wishes.clear()
  root = createRoot(document.body.appendChild(document.createElement('div')))
  // The page's own renderer knows no <group>: it says so, and renders on.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the rim beside a connector that is drawn fading from its shape', () => {
  it('mounted once: asks which lines fade, one wish stands, none after it has left, and nothing is thrown', () => {
    expect(() => act(() => root.render(<RimArrows />))).not.toThrow()
    expect(stage.asked).toBeGreaterThan(0)
    expect(stage.wishes.size).toBe(1)
    expect(() => act(() => root.unmount())).not.toThrow()
    expect(stage.wishes.size).toBe(0)
  })

  it('under StrictMode, which mounts everything twice: one wish stands, none after it has left, and nothing is thrown', () => {
    expect(() => act(() => root.render(<StrictMode><RimArrows /></StrictMode>))).not.toThrow()
    expect(stage.asked).toBeGreaterThan(0)
    expect(stage.wishes.size).toBe(1)
    expect(() => act(() => root.unmount())).not.toThrow()
    expect(stage.wishes.size).toBe(0)
  })

  it('asks again with every render and keeps nothing of the answer: a line that stops fading changes no wish', () => {
    act(() => root.render(<RimArrows />))
    const [wish] = stage.wishes
    stage.fading = []
    act(() => root.render(<RimArrows />))
    expect([...stage.wishes]).toEqual([wish])
  })
})
