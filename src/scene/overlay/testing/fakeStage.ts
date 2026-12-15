import * as THREE from 'three'
import { bridge } from '../../bridge'

/** Where the stand-in stage stands in the window, in client pixels. */
interface StageBox {
  left: number
  top: number
  width: number
  height: number
}

interface FakeStage {
  /** 800 × 600 at the window's corner when none is given. */
  box?: StageBox
  /** How many objects of the scene are under the pointer. */
  hovered?: number
}

/**
 * A stand-in for the stage that answers a request for a frame and, beside it, only what the test gives: a camera,
 * a size, a canvas, or an `invalidate` of its own to count frames. A test that needs a stage calls this and types
 * no object of its own; it takes the stand-in away again with `bridge.store = null`.
 */
export function standInStage(answers: object = {}): void {
  const root = { invalidate: () => {}, ...answers }
  bridge.store = { getState: () => root } as unknown as typeof bridge.store
}

/**
 * The tests' one stand-in for the stage, as far as the overlay and the canvas's panels read a scene root: its box
 * in the window, a camera that sees it straight from above (one pixel per world unit, the world's origin in the
 * middle of the box) and what is under the pointer. A test takes it away again with `bridge.store = null`.
 */
export function mountFakeStage({ box = { left: 0, top: 0, width: 800, height: 600 }, hovered = 0 }: FakeStage = {}): void {
  const camera = new THREE.OrthographicCamera(-box.width / 2, box.width / 2, box.height / 2, -box.height / 2, 1, 5000)
  camera.position.set(0, 1000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const domElement = { getBoundingClientRect: () => box }
  const root = { camera, size: box, invalidate: () => {}, gl: { domElement }, internal: { hovered: new Map(Array.from({ length: hovered }, (_, i) => [String(i), {}])) } }
  standInStage(root)
}
