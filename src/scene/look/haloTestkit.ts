import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import type { ReactNode } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import type { Color } from '../../model/types'

/**
 * A stage for the rows of the standing halos: a real react-three-fiber scene with no graphics card behind it, a
 * parallel camera straight above and one unit of the world a pixel. A row renders the real component into it,
 * asks for frames by hand and reads what the objects of the scene are painted with.
 */
export interface BareStage {
  render(node: ReactNode): void
  state(): RootState
  /** Draws one frame. */
  frame(): void
  /** Zooms the stage: at 0.4 one unit of the world is 0.4 pixels of the screen. */
  zoom(to: number): void
  /** Every object of the scene with this name. */
  named<T extends THREE.Object3D = THREE.Object3D>(name: string): T[]
  /** Every fat line of the scene. */
  lines<T extends THREE.Object3D = THREE.Object3D>(): T[]
  end(): void
}

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

function configuration(): Parameters<ReconcilerRoot<HTMLCanvasElement>['configure']>[0] {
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
  return { gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } }
}

/** Opens a stage with `background` behind the scene, or with none where it is null. Call `end` when the row is over. */
export function bareStage(background: Color | null): BareStage {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const root = createRoot(document.createElement('canvas'))
  void root.configure(configuration())
  let store: RootStore | null = null
  let time = 0
  const state = (): RootState => {
    if (!store) throw new Error('nothing is rendered on the stage yet')
    return store.getState()
  }
  const frame = (): void => {
    act(() => {
      time += 1 / 60
      state().advance(time)
    })
  }
  const found = <T extends THREE.Object3D>(is: (object: THREE.Object3D) => boolean): T[] => {
    const all: T[] = []
    state().scene.traverse((object) => {
      if (is(object)) all.push(object as T)
    })
    return all
  }
  return {
    render(node) {
      act(() => {
        store = root.render(node)
      })
      state().scene.background = background === null ? null : new THREE.Color(background)
      frame()
    },
    state,
    frame,
    zoom(to) {
      const camera = state().camera
      camera.zoom = to
      camera.updateProjectionMatrix()
      frame()
    },
    named: (name) => found((object) => object.name === name),
    lines: () => found((object) => (object as { isLineSegments2?: boolean }).isLineSegments2 === true),
    end() {
      act(() => root.unmount())
      globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
    },
  }
}

/** A colour as the screen has it: red, green and blue of 0 … 255. */
export function onScreen(color: THREE.Color | Color): number[] {
  const { r, g, b } = new THREE.Color(color).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace)
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)]
}

/** A see-through layer of `top` at `opacity` over `under`, as the screen has it. */
export function seeThrough(top: Color, under: Color, opacity: number): number[] {
  const a = onScreen(top)
  const b = onScreen(under)
  return a.map((value, i) => Math.round(b[i] + (value - b[i]) * opacity))
}
