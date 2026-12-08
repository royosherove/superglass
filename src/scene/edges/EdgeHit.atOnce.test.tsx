// @vitest-environment jsdom
import { createRoot, extend, useThree } from '@react-three/fiber'
import type { ReconcilerRoot } from '@react-three/fiber'
import { act, useLayoutEffect } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Vec3 } from '../../model/types'
import { EdgeHit } from './EdgeHit'

/**
 * A connector's target answers the pointer from the commit that draws it. The scene asks the target it was handed
 * in that commit; a target that joined the others a task later answered "no line here" to a pointer move that
 * fell in between, and nothing asked again until the pointer moved. Where the stage is drawn in software that
 * gap is a frame long: a pointer brought to a line while the drawing settled found no line there.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>

/** A level line 200 units long, `beside` units to one side of the middle. */
function lineAt(beside: number): Vec3[] {
  return [
    { x: -100, y: 0, z: beside },
    { x: 100, y: 0, z: beside },
  ]
}

const isTarget = (object: THREE.Object3D) => (object as { __r3f?: { handlers?: { onPointerDown?: unknown } } }).__r3f?.handlers?.onPointerDown !== undefined

/** Asks in the commit itself, after the target's own effects, whether a target answers a ray that comes straight down `beside` units off the middle. */
function AskInCommit({ beside, heard }: { beside: number; heard: (answers: boolean) => void }) {
  const scene = useThree((state) => state.scene)
  useLayoutEffect(() => {
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 400, beside), new THREE.Vector3(0, -1, 0))
    const hits: THREE.Intersection[] = []
    scene.traverse((object) => {
      if (isTarget(object)) object.raycast(ray, hits)
    })
    heard(hits.length > 0)
  })
  return null
}

/** Draws a connector's line `beside` units off the middle and says what a ray on it was answered in each commit so far. */
function drawn(beside: number, answered: boolean[]): void {
  act(() => {
    root.render(
      <>
        <EdgeHit id="line" samples={lineAt(beside)} width={2} plate={null} />
        <AskInCommit beside={beside} heard={(answers) => answered.push(answers)} />
      </>,
    )
  })
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  root = createRoot(document.createElement('canvas'))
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
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } })
})

afterEach(() => {
  act(() => root.unmount())
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

it('a connector’s target answers a ray in the very commit that draws it', () => {
  const answered: boolean[] = []
  drawn(0, answered)
  expect(answered).toEqual([true])
})

it('a connector’s target answers a ray on its new line in the very commit that moves it', () => {
  const answered: boolean[] = []
  drawn(0, answered)
  drawn(40, answered)
  expect(answered).toEqual([true, true])
})
