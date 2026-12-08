// @vitest-environment jsdom
import { createRoot } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import type { Vector2, WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { stageFrame } from './factory/frame'
import { StageFrameReader } from './StageFrameReader'

/** A renderer with no graphics card behind it: a drawing buffer of a size, and nothing drawn. */
function rendererOf(canvas: HTMLCanvasElement, width: number, height: number): WebGLRenderer {
  const renderer = {
    getDrawingBufferSize: (into: Vector2) => into.set(width, height),
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: canvas,
    shadowMap: { enabled: true, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  }
  return renderer as unknown as WebGLRenderer
}

describe('the reader of the frame that every stage has', () => {
  let root: ReconcilerRoot<HTMLCanvasElement>
  let store: RootStore

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    stageFrame.resolution.value.set(1, 1)
    stageFrame.pixelRatio.value = 1
    stageFrame.width = 1
    stageFrame.height = 1
    const canvas = document.createElement('canvas')
    root = createRoot(canvas)
    void root.configure({ gl: rendererOf(canvas, 2560, 1440), frameloop: 'never', dpr: 1, size: { width: 1280, height: 720, top: 0, left: 0 } })
    act(() => {
      store = root.render(<StageFrameReader />)
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
  })

  it('says the size of the stage and of its drawing buffer in the frame it is asked for, with nothing of a run mounted', () => {
    act(() => store.getState().advance(1 / 60))
    expect([stageFrame.width, stageFrame.height]).toEqual([1280, 720])
    expect(stageFrame.pixelRatio.value).toBe(2)
    expect([stageFrame.resolution.value.x, stageFrame.resolution.value.y]).toEqual([2560, 1440])
  })

  it('reads before the ordinary work of a frame and leaves the drawing of the frame to the stage', () => {
    const { subscribers, priority } = store.getState().internal
    expect(subscribers.map((subscriber) => subscriber.priority)).toEqual([-3])
    // A callback that took the drawing over would be counted here, and the stage would stop drawing by itself.
    expect(priority).toBe(0)
  })
})
