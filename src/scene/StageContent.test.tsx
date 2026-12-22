// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Vector3 } from 'three'
import { stageContent } from './diagramTransition'
import { STAGE_CONTENT_NAME, StageContent } from './StageContent'

/**
 * The group that the move into a diagram scales, with no canvas behind it: the frame of the canvas is stood in
 * for by what the group hands to it, and the group of the scene by an element that is given a scale and a place.
 */

/** What the group handed to the frame of the canvas. */
const canvas = vi.hoisted(() => ({ frames: [] as Array<() => void> }))

vi.mock('@react-three/fiber', () => ({ useFrame: (frame: () => void) => void canvas.frames.push(frame) }))

/** The group as the scene would hold it: a scale and a place, each three numbers. */
interface Stood {
  scale: Vector3
  position: Vector3
}

let root: Root
let group: Element & Stood

/** One frame of the canvas. */
const frame = (): void => canvas.frames.at(-1)?.()
/** To a thousandth; a nought is a nought whatever its sign. */
const numbers = (of: Vector3): number[] => of.toArray().map((part) => Math.round(part * 1000) / 1000 + 0)

beforeEach(() => {
  canvas.frames.length = 0
  // An element of a drawing: the page then holds a tag of any name without a word about it.
  const box = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  root = createRoot(box)
  act(() => root.render(<StageContent><title>A part of the drawing</title></StageContent>))
  group = Object.assign(box.firstElementChild!, { scale: new Vector3(1, 1, 1), position: new Vector3(0, 0, 0) })
})
afterEach(() => {
  act(() => root.unmount())
  Object.assign(stageContent, { scale: 1, centre: { x: 0, y: 0, z: 0 } })
})

describe('the group that holds the open diagram', () => {
  it('holds its parts and bears its name', () => {
    expect(group.getAttribute('name')).toBe(STAGE_CONTENT_NAME)
    expect(group.textContent).toBe('A part of the drawing')
    expect(canvas.frames).toHaveLength(1)
  })

  it('is at rest at scale 1: a frame writes neither its scale nor its place, wherever the middle is', () => {
    stageContent.centre = { x: 300, y: 20, z: -140 }
    const written = [vi.spyOn(group.scale, 'setScalar'), vi.spyOn(group.position, 'set')]
    frame()
    expect(written.map((write) => write.mock.calls.length)).toEqual([0, 0])
    expect([numbers(group.scale), numbers(group.position)]).toEqual([[1, 1, 1], [0, 0, 0]])
  })

  it('at a scale below 1 it shrinks about the middle of the diagram: the middle stays where it was', () => {
    Object.assign(stageContent, { scale: 0.6, centre: { x: 300, y: 20, z: -140 } })
    frame()
    expect(numbers(group.scale)).toEqual([0.6, 0.6, 0.6])
    expect(numbers(group.position)).toEqual([120, 8, -56])
    // The middle, scaled and moved with the group, is the middle still.
    expect(numbers(new Vector3(300, 20, -140).multiply(group.scale).add(group.position))).toEqual([300, 20, -140])
  })

  it('comes back to its place at scale 1, and a frame at the scale it has writes nothing', () => {
    Object.assign(stageContent, { scale: 0.6, centre: { x: 300, y: 20, z: -140 } })
    frame()
    stageContent.scale = 1
    frame()
    expect([numbers(group.scale), numbers(group.position)]).toEqual([[1, 1, 1], [0, 0, 0]])
    const written = vi.spyOn(group.position, 'set')
    frame()
    expect(written).not.toHaveBeenCalled()
  })
})
