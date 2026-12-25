// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import type { ReactNode } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ViewCube } from './ViewCube'

/**
 * The view cube in the film of a recording that asked to show the tools of the canvas: the real ViewCube in a
 * react-three-fiber scene with no graphics card behind it. The helper that draws the cube paints its faces with
 * the pen of a canvas, which this page has not: it is stood in for by a group and one box, and each time the
 * faces would be painted is counted.
 */
const cube = vi.hoisted(() => ({ painted: 0 }))
vi.mock('@react-three/drei', async (original) => {
  const { useState } = await import('react')
  return {
    ...(await original<typeof import('@react-three/drei')>()),
    GizmoHelper: ({ children }: { children: ReactNode }) => (
      <>
        <orthographicCamera name="pass" args={[-640, 640, 272, -272, 0.1, 1000]} />
        <group name="helper">{children}</group>
      </>
    ),
    GizmoViewcube: () => {
      useState(() => cube.painted++)
      return (
        <mesh name="faces" scale={60}>
          <boxGeometry />
        </mesh>
      )
    },
  }
})

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
const state = (): RootState => store.getState()
const canvas = (): HTMLCanvasElement => state().gl.domElement

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

/** The cube as the stage holds it: its group where it is mounted, else nothing. */
const mounted = (): THREE.Object3D | undefined => state().scene.getObjectByName('helper')?.children[0]
/** Whether the cube is in the picture that the last frame drew. */
const inPicture = (): boolean => mounted()?.visible === true
/** Whether a ray through the middle of the cube finds something that takes the pointer. */
function taken(): boolean {
  const ray = new THREE.Raycaster()
  ray.camera = state().camera
  ray.set(new THREE.Vector3(0, 0, 500), new THREE.Vector3(0, 0, -1))
  return ray.intersectObjects(state().scene.children, true).length > 0
}

const AT_WORK = { exporting: false, filmShowsTools: false, presenting: false, showUI: true } as const
/** The film that asked for the tools draws a picture in this view. */
function film(viewMode: '2d' | '3d'): void {
  act(() => useUI.setState({ exporting: true, filmShowsTools: true, viewMode }))
  frame()
}
/** The drawing buffer has the size of the film, as a capture lays it. */
function filmOf(width: number, height: number): void {
  Object.assign(canvas(), { width, height })
}

function open(viewMode: '2d' | '3d', stage = { width: 1280, height: 544 }): void {
  useDoc.getState().setDocument(createDocument('Test'))
  useUI.setState({ ...AT_WORK, viewMode })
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
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { ...stage, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 0, 500], zoom: 1 } })
  act(() => {
    store = root.render(<ViewCube />)
  })
  filmOf(stage.width, stage.height)
  frame()
  cube.painted = 0
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  Object.defineProperty(document, 'fonts', { configurable: true, value: { check: () => true, load: async () => [] } })
  root = createRoot(document.createElement('canvas'))
})

afterEach(() => {
  act(() => root.unmount())
  useUI.setState({ ...AT_WORK, viewMode: '2d' })
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the view cube in the film of a recording', () => {
  it('is in every picture of the 3D view and in none of the flat view, where the film asked for the tools of the canvas', () => {
    open('2d')
    expect(mounted()).toBeUndefined()
    film('3d')
    expect(inPicture()).toBe(true)
    film('2d')
    expect(inPicture()).toBe(false)
    film('3d')
    expect(inPicture()).toBe(true)
  })

  it('is not mounted in a capture that asked for no tools, in the 3D view either: the film of today', () => {
    open('3d')
    expect(inPicture()).toBe(true)
    act(() => useUI.setState({ exporting: true, filmShowsTools: false }))
    frame()
    expect([mounted(), cube.painted]).toEqual([undefined, 0])
  })

  it('is not mounted for a take that never stood in the 3D view', () => {
    open('2d')
    for (let picture = 0; picture < 12; picture++) film('2d')
    expect([mounted(), cube.painted]).toEqual([undefined, 0])
  })

  it('has its faces painted once in a film that turns between the flat view and the 3D view at every picture', () => {
    open('2d')
    for (let picture = 0; picture < 60; picture++) film(picture % 2 ? '2d' : '3d')
    expect(cube.painted).toBe(1)
    expect(inPicture()).toBe(false)
  })

  it('goes with the film: a person in the flat view has none after it, and a person in the 3D view has their own', () => {
    open('2d')
    film('3d')
    act(() => useUI.setState({ ...AT_WORK, viewMode: '2d' }))
    frame()
    expect(mounted()).toBeUndefined()
    film('3d')
    act(() => useUI.setState({ ...AT_WORK, viewMode: '3d' }))
    frame()
    expect([inPicture(), taken()]).toEqual([true, true])
  })

  it('takes no pointer: a ray finds the cube at work and none in the film, and the cube of the person takes it again after the film', () => {
    open('3d')
    expect(taken()).toBe(true)
    film('3d')
    expect([inPicture(), taken()]).toEqual([true, false])
    act(() => useUI.setState({ ...AT_WORK, viewMode: '3d' }))
    frame()
    expect(taken()).toBe(true)
  })

  it('leaves no cursor of the cube on the stage when the film begins', () => {
    open('3d')
    canvas().style.cursor = 'pointer'
    film('3d')
    expect(canvas().style.cursor).toBe('')
  })

  /** The lens of the pass that draws the cube: how it scales across and down. */
  const lens = (): number[] => {
    const pass = state().scene.getObjectByName('pass') as THREE.OrthographicCamera
    return [pass.projectionMatrix.elements[0], pass.projectionMatrix.elements[5]].map((scale) => Math.round(scale * 1e9) / 1e9)
  }

  it.each([
    ['a canvas of 1281 by 545 recorded as 1280 by 544', { width: 1281, height: 545 }, [1280, 544]],
    ['a canvas of 2560 by 1088 recorded as 1920 by 816', { width: 2560, height: 1088 }, [1920, 816]],
  ] as const)('keeps its cube in a film of the shape of the stage, with the pass that draws it as the helper laid it: %s', (_, stage, [width, height]) => {
    open('3d', stage)
    const laid = lens()
    filmOf(width, height)
    film('3d')
    expect([inPicture(), lens()]).toEqual([true, laid])
  })

  it('stands in the box of the stage in a film of another shape: Full HD on a stage of 1280 by 544 squeezes the pass down to 816 of 1080 and not across, and the pass is as the helper laid it when the film has ended, with no frame drawn', () => {
    open('3d')
    const [across, down] = lens()
    const squeezedDown = Math.round(((down * 816) / 1080) * 1e9) / 1e9
    filmOf(1920, 1080)
    film('3d')
    expect([inPicture(), lens()]).toEqual([true, [across, squeezedDown]])
    film('2d')
    expect(lens()).toEqual([across, squeezedDown])
    act(() => useUI.setState({ ...AT_WORK, viewMode: '3d' }))
    expect(lens()).toEqual([across, down])
  })

  it('is turned as the camera of the picture that is drawn, though nothing has drawn that camera yet', () => {
    open('2d')
    film('3d')
    const camera = state().camera
    camera.position.set(300, 400, 500)
    camera.lookAt(0, 0, 0)
    frame()
    const asked = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeRotationFromQuaternion(camera.quaternion).invert())
    expect(state().scene.getObjectByName('helper')!.quaternion.angleTo(asked)).toBeLessThan(1e-6)
  })
})
