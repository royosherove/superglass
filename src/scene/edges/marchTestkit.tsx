import { createRoot, extend } from '@react-three/fiber'
import type { RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import type { ReactNode } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import type { EdgeLineObject } from './lineMaterial'
import { marchSteps } from './march'
import type { MarchStage } from './march'

/**
 * A stage for the rows of the march: a react-three-fiber scene with no graphics card behind it, as
 * EdgeLine.test.tsx makes one, whose frames are stepped by the row and which counts the frames asked of it.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

export interface MadeStage {
  /** Lays what the stage draws, in place of what it drew. */
  draw: (scene: ReactNode) => void
  state: () => RootState
  /** One frame of the stage, a sixtieth of a second after the one before. */
  frame: () => void
  /** Every line of a connector on the stage. */
  lines: () => EdgeLineObject[]
  /** How many frames were asked of the stage since it was made. */
  asked: () => number
  end: () => void
}

/** A stage whose frames are asked for (`demand`, as the app's) or stepped by hand (`never`, as a picture's). */
export function madeStage(frames: 'demand' | 'never'): MadeStage {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const root = createRoot(document.createElement('canvas'))
  const renderer = {
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: document.createElement('canvas'),
    shadowMap: { enabled: false, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  } as unknown as WebGLRenderer
  void root.configure({ gl: renderer, frameloop: frames, dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } })
  let store!: RootStore
  let time = 0
  let asked = 0
  act(() => {
    store = root.render(null)
  })
  // The frames that the stage is asked for are counted and not drawn: a row steps its own.
  act(() => store.setState({ invalidate: () => void asked++ }))
  return {
    draw: (scene) => act(() => void root.render(scene)),
    state: () => store.getState(),
    frame: () =>
      act(() => {
        time += 1 / 60
        store.getState().advance(time)
      }),
    lines() {
      const found: EdgeLineObject[] = []
      store.getState().scene.traverse((object) => {
        if ((object as { isLineSegments2?: boolean }).isLineSegments2) found.push(object as unknown as EdgeLineObject)
      })
      return found
    },
    asked: () => asked,
    end() {
      act(() => root.unmount())
      globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
    },
  }
}

/**
 * The steps of the march on a stage, a clock and timers of the row's own: no row reads the real clock or waits.
 * `says` hands what the stage answers beyond its clock: whether a step counts, whether it is presented.
 */
export function madeSteps(says: Pick<MarchStage, 'counts' | 'presents'> = {}) {
  const stage = { moves: true, asked: 0, at: 5000, timers: new Map<number, { run: () => void; ms: number }>(), made: 0 }
  const steps = marchSteps({
    invalidate: () => void stage.asked++,
    moves: () => stage.moves,
    now: () => stage.at,
    setTimer: (run, ms) => {
      stage.timers.set(++stage.made, { run, ms })
      return stage.made
    },
    clearTimer: (timer) => void stage.timers.delete(timer),
    ...says,
  })
  return {
    stage,
    steps,
    /** One frame of the stage that takes `took` milliseconds. */
    frame(took = 4) {
      steps.began()
      steps.frame()
      stage.at += took
      steps.ended()
    },
    /** The time of the one timer comes, at `at` on the clock where the row says so: how long the timer was set for. */
    due(at?: number): number {
      const [[timer, { run, ms }]] = [...stage.timers]
      stage.timers.delete(timer)
      stage.at = at ?? stage.at + ms
      run()
      return ms
    },
  }
}
