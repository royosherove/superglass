// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { sayNamesUnderHandles } from '../names'
import { rayOnStage } from '../inside/rimHit'
import { HitArea } from './HitArea'
import type { HitAreaProps } from './HitArea'
import { ARROW_HEAD, HIT_PAD, PRIORITY } from './metrics'

/**
 * A handle and the plate of a name on the same place of the stage: which of the two the pointer takes. A flat camera
 * over a stage of 800 by 600 with one pixel per world unit; a point of the stage is said from its middle, y up.
 */
const SIZE = { width: 800, height: 600 }

extend({ Group: THREE.Group, Object3D: THREE.Object3D })

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let takeBack = (): void => {}
/** The plate of the name of "oven", in pixels from the middle of the stage. */
let plate: { left: number; right: number; bottom: number; top: number }
let pressed: boolean

/** An upright handle of 6 px round its middle, or a long one from the middle of the stage to the right. */
const KNOB: Partial<HitAreaProps> = { geometry: () => ({ a: { x: 0, y: 0, z: 0 } }), radius: 6 }
const ARROW: Partial<HitAreaProps> = { geometry: () => ({ a: { x: 0, y: 0, z: 0 }, b: { x: 60, y: 0, z: 0 } }), radius: 2, crosses: { nameOf: 'oven', headPx: ARROW_HEAD } }

function draw(props: Partial<HitAreaProps>): void {
  act(() => {
    store = root.render(
      <group name="handle">
        <HitArea id="handle" geometry={() => null} radius={6} priority={PRIORITY.point} cursor="move" onPress={() => {}} {...props} />
      </group>,
    )
  })
}
/** Whether the handle takes a pointer at that point of the stage. */
function takes(x: number, y: number): boolean {
  const { scene, camera } = store.getState()
  camera.updateMatrixWorld()
  const raycaster = new THREE.Raycaster()
  raycaster.setFromCamera(new THREE.Vector2(x / (SIZE.width / 2), y / (SIZE.height / 2)), camera)
  return raycaster.intersectObject(scene.getObjectByName('handle')!, true).length > 0
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ exporting: false, gesture: null })
  plate = { left: 10, right: 40, bottom: -8, top: 8 }
  pressed = false
  const on = (ray: THREE.Ray, camera: THREE.Camera): ID | null => {
    const at = rayOnStage(ray, camera, SIZE)
    const [x, y] = [at.x - SIZE.width / 2, SIZE.height / 2 - at.y]
    return x >= plate.left && x <= plate.right && y >= plate.bottom && y <= plate.top ? 'oven' : null
  }
  takeBack = sayNamesUnderHandles({ on, keepsPress: () => pressed })
  const canvas = document.createElement('canvas')
  root = createRoot(canvas)
  const gl = {
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: canvas,
    shadowMap: { enabled: false, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  } as unknown as WebGLRenderer
  void root.configure({ gl, frameloop: 'never', dpr: 1, size: { ...SIZE, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 0, 100], zoom: 1 } })
})
afterEach(() => {
  takeBack()
  act(() => root.unmount())
})

describe('a handle and the plate of a name', () => {
  it('the handle takes the pointer on what is drawn of it, and leaves it to the name in the reach beside that', () => {
    plate = { left: -40, right: 40, bottom: -8, top: 8 }
    draw(KNOB)
    expect(takes(0, 0)).toBe(true)
    expect(takes(6 + HIT_PAD - 1, 0)).toBe(false)
    plate = { left: 200, right: 240, bottom: -8, top: 8 }
    expect(takes(6 + HIT_PAD - 1, 0)).toBe(true)
  })

  it('an arrow that crosses the name of its shape leaves the name to the pointer, and is taken by the rest of it', () => {
    draw(ARROW)
    expect(takes(25, 0)).toBe(false)
    expect(takes(5, 0)).toBe(true)
    expect(takes(55, 0)).toBe(true)
  })

  it('an arrow whose head lies on the name is taken there, and so is one that crosses the name of another shape', () => {
    plate = { left: 30, right: 80, bottom: -8, top: 8 }
    draw(ARROW)
    expect(takes(55, 0)).toBe(true)
    plate = { left: 10, right: 40, bottom: -8, top: 8 }
    draw({ ...ARROW, crosses: { nameOf: 'counter', headPx: ARROW_HEAD } })
    expect(takes(25, 0)).toBe(true)
  })

  it('no handle takes the pointer while it rests where a name was pressed', () => {
    pressed = true
    draw(KNOB)
    expect(takes(0, 0)).toBe(false)
    pressed = false
    expect(takes(0, 0)).toBe(true)
  })
})
