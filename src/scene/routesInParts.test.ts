import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dragOfShapes, getRoutes, ROUTES_IN_PARTS } from '../geometry/routing'
import { built } from '../geometry/testing/builtRoutes'
import { makeDoc } from '../geometry/testing/drawing'
import { useDoc } from '../store/docStore'
import { bridge } from './bridge'
import { shapesMoved } from './shapesMoved'

vi.mock('../geometry/path', async (importOriginal) => (await import('../geometry/testing/builtRoutes')).pathThatCounts(importOriginal))

/**
 * After a drag of many shapes the routes that moved are worked out a part before each frame: the frames are
 * those the page is asked for here, and the stage is asked to draw after each part.
 */
describe('the routes after a drag of many shapes, a part before each frame', () => {
  let frames: Array<() => void> = []
  let drawn = 0
  const idsOf = (count: number): string[] => Array.from({ length: count }, (_, i) => `g${i}`)
  const grid = (count: number) => {
    const ids = idsOf(count)
    return makeDoc(
      ids.map((id, i) => ({ id, x: (i % 20) * 400, z: Math.floor(i / 20) * 300 })),
      ids.slice(1).map((id, i) => ({ id: `c${i}`, source: ids[i], target: id })),
    )
  }
  /** One step of a drag of every shape, routed as the stage would. */
  const step = (by: number): void => {
    shapesMoved.step((draft) => {
      for (const node of Object.values(draft.nodes)) node.position = { x: node.position.x + by, z: node.position.z }
    })
    getRoutes(useDoc.getState().doc)
  }
  /** `count` shapes in a grid, each joined to the next and routed, dragged as one and let go. */
  const dragAll = (count: number): void => {
    useDoc.getState().setDocument(grid(count))
    getRoutes(useDoc.getState().doc)
    useDoc.getState().begin()
    step(40)
    shapesMoved.end()
    useDoc.getState().commit()
    drawn = 0
    built.routes = 0
  }
  const many = ROUTES_IN_PARTS.over + 60
  const parts = Math.ceil((many - 1) / ROUTES_IN_PARTS.each)
  const nextFrame = (): void => frames.shift()!()

  beforeEach(() => {
    frames = []
    vi.stubGlobal('requestAnimationFrame', (then: () => void) => frames.push(then))
    bridge.store = { getState: () => ({ invalidate: () => void drawn++ }) } as unknown as typeof bridge.store
  })

  afterEach(() => {
    dragOfShapes.forget()
    vi.unstubAllGlobals()
    bridge.store = null
  })

  it('works out one part before each frame until none is left, asks the stage to draw after each, and leaves the document as the drag wrote it', () => {
    dragAll(many)
    const { doc } = useDoc.getState()
    expect(built.routes).toBe(0)
    const left: number[] = []
    while (frames.length > 0) {
      expect(frames).toHaveLength(1)
      nextFrame()
      left.push(dragOfShapes.moved(doc).size)
    }
    expect(left).toEqual(Array.from({ length: parts }, (_, i) => Math.max(0, many - 1 - (i + 1) * ROUTES_IN_PARTS.each)))
    expect(drawn).toBe(parts)
    expect(built.routes).toBe(many - 1)
    expect(useDoc.getState().doc).toBe(doc)
    expect(dragOfShapes.drawn(doc)).toBe(getRoutes(doc))
    expect(built.routes).toBe(many - 1)
  })

  it('asks for no frame after a drag that moved no more routes than the parts begin at', () => {
    dragAll(ROUTES_IN_PARTS.over + 1)
    expect(frames).toHaveLength(0)
  })

  it('ends the parts when another document takes the place of the dragged one, as one Undo does: the frame that was asked for works nothing out', () => {
    dragAll(many)
    nextFrame()
    built.routes = 0
    useDoc.getState().undo()
    nextFrame()
    expect(built.routes).toBe(0)
    expect(frames).toHaveLength(0)
  })

  it('a drag that begins between two parts goes on from the routes as they stand: no route is built at its step, and its end is worked out in parts again', () => {
    dragAll(many)
    nextFrame()
    built.routes = 0
    useDoc.getState().begin()
    step(-80)
    nextFrame()
    expect(built.routes).toBe(0)
    expect(frames).toHaveLength(0)
    shapesMoved.end()
    useDoc.getState().commit()
    for (let part = 0; part < parts; part++) nextFrame()
    expect(frames).toHaveLength(0)
    expect(built.routes).toBe(many - 1)
  })

  it('ends the parts when the stage is taken down', () => {
    dragAll(many)
    bridge.store = null
    built.routes = 0
    nextFrame()
    expect(built.routes).toBe(0)
    expect(frames).toHaveLength(0)
  })
})
