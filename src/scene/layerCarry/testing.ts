import { createRoot, extend } from '@react-three/fiber'
import type { RootStore } from '@react-three/fiber'
import { act } from 'react'
import type { ReactNode } from 'react'
import * as THREE from 'three'
import type { Object3D, WebGLRenderer } from 'three'

/**
 * For the tests of this folder: the real react-three-fiber root on a stage with no graphics card behind it. The
 * canvas stands in a box of the page, as the app's does, so what the scene writes over the canvas in HTML (the
 * carry's words) is found in that box. Frames are drawn one at a time, when a test asks.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

export interface TestStage {
  /** The box the canvas stands in. */
  box: HTMLDivElement
  /** Draws one frame. */
  frame(): void
  /** How many frames the scene has asked for: the app's stage draws on demand, this one when a test says. */
  framesAsked(): number
  /** The objects of the scene that have this name. */
  named(name: string): Object3D[]
  scene(): THREE.Scene
  unmount(): void
}

export function mountOnStage(content: ReactNode): TestStage {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const box = document.createElement('div')
  const canvas = document.createElement('canvas')
  box.appendChild(canvas)
  document.body.appendChild(box)
  const root = createRoot(canvas)
  const renderer = {
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: canvas,
    shadowMap: { enabled: false, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  } as unknown as WebGLRenderer
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true })
  let store: RootStore | undefined
  act(() => {
    store = root.render(content)
  })
  const scene = (): THREE.Scene => {
    if (!store) throw new Error('the stage did not mount')
    return store.getState().scene
  }
  let asked = 0
  act(() => store?.setState({ invalidate: () => void (asked += 1) }))
  return {
    box,
    scene,
    frame: () => act(() => store?.getState().advance(performance.now())),
    framesAsked: () => asked,
    named(name) {
      const found: Object3D[] = []
      scene().traverse((o: Object3D) => {
        if (o.name === name) found.push(o)
      })
      return found
    },
    unmount() {
      act(() => root.unmount())
      box.remove()
      globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
    },
  }
}
