// @vitest-environment jsdom
import { advance, createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The two things that draw text draw nothing here: a text is its plate, as large as it is estimated.
vi.mock('../nodes/systemText', () => ({ SystemText: () => null }))
vi.mock('@react-three/drei', async (original) => ({ ...(await original<typeof import('@react-three/drei')>()), Text: () => null }))

import type { HomeLoopTrip } from '../../model/homeLoop'
import type { Vec3 } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { interaction } from '../interaction'
import type { InteractionApi } from '../interaction'
import { stageView } from '../stage/viewState'
import { HomeLoopsView } from './HomeLoopsView'

/**
 * The texts of the loops on the stage as the pointer meets them, with no graphics card behind the scene: the
 * example of loops with East moved beside Home, so that neither text of their loop has room on its line, seen
 * straight from above with one pixel a unit. The middle of the stage of 800 by 600 pixels is the place (0, 0).
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

type Probe = Parameters<InteractionApi['setHomeLoopProbe']>[0]
interface Said {
  id: string
  trip: HomeLoopTrip
  at: Vec3
  halfWidth: number
  halfHeight: number
}

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let probe: Probe = null
const told = vi.spyOn(interaction, 'setHomeLoopProbe')

const frame = (): void => act(() => advance(performance.now()))
/** The client position over a place of the floor. */
const over = ({ x, z }: Pick<Vec3, 'x' | 'z'>): [number, number] => [x + 400, z + 300]

/** The texts that the scene draws, as each says itself on its group. */
function texts(): Said[] {
  const all: Said[] = []
  store.getState().scene.traverse((one) => {
    const said = one.userData.homeLoopLabel as Said | undefined
    if (said) all.push(said)
  })
  return all
}

/** What the scene's own ray cast meets at a client position among the plates of the texts: how many of them. */
function platesUnder(clientX: number, clientY: number): number {
  const { scene, camera } = store.getState()
  const raycaster = new THREE.Raycaster()
  raycaster.setFromCamera(new THREE.Vector2((clientX / 800) * 2 - 1, -(clientY / 600) * 2 + 1), camera)
  const targets: THREE.Object3D[] = []
  scene.traverse((one) => {
    if (one.name === 'home-loop-text-hit') targets.push(one)
  })
  return raycaster.intersectObjects(targets, false).length
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  stageView.flat = 1
  const canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, right: 800, bottom: 600, x: 0, y: 0, width: 800, height: 600, toJSON: () => ({}) })
  root = createRoot(canvas)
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
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } })
  const doc = structuredClone(loadSample('loops')!)
  doc.nodes.n_east.position = { x: 190, z: 0 }
  useDoc.getState().setDocument(doc)
  useDoc.getState().updateHomeLoop('h_east', { outLabel: 'asks', backLabel: 'answers' })
  useUI.setState({ viewMode: '2d', shownNodeIds: null, focusLayerIds: [], pickedHomeLoopId: null, presenting: false, exporting: false, editing: null })
  told.mockClear()
  act(() => {
    store = root.render(<HomeLoopsView />)
  })
  // The camera looks straight down with north up, and the stage is the one that a pointer position is read on.
  const { camera } = store.getState()
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  bridge.store = store
  frame()
  probe = told.mock.lastCall?.[0] ?? null
})

afterEach(() => {
  act(() => root.unmount())
  bridge.store = null
  useUI.setState({ editing: null })
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the texts of the loops under the pointer', () => {
  it('a press at the middle of a text that stands across the line answers its loop and its trip, and the scene meets its plate there', () => {
    const drawn = texts()
    expect(drawn.map(({ id, trip }) => `${id} ${trip}`).sort()).toEqual(['h_east back', 'h_east out'])
    for (const { trip, at } of drawn) {
      // The text left its line: it stands outside the loop, north of the way out and south of the way back.
      expect(Math.abs(at.z), trip).toBeGreaterThan(40)
      expect(probe?.(...over(at)), trip).toMatchObject({ id: 'h_east', trip })
      expect(platesUnder(...over(at)), trip).toBe(1)
    }
  })

  it('beside the plate neither the stage nor the scene finds the text', () => {
    for (const { trip, at, halfWidth, halfHeight } of texts()) {
      const away = Math.sign(at.z)
      const beside = { x: at.x + halfWidth + 12, z: at.z + away * (halfHeight + 12) }
      expect(probe?.(...over(beside)) ?? null, trip).toBeNull()
      expect(platesUnder(...over(beside)), trip).toBe(0)
      // The corner of the plate is still the text.
      const corner = { x: at.x + halfWidth - 1, z: at.z + away * (halfHeight - 1) }
      expect(probe?.(...over(corner)), trip).toMatchObject({ id: 'h_east', trip })
      expect(platesUnder(...over(corner)), trip).toBe(1)
    }
  })

  it('the text whose field is open is no place for a press, and it is one again when the field has closed', () => {
    const back = texts().find(({ trip }) => trip === 'back') as Said
    act(() => useUI.getState().setEditing({ type: 'loop', id: 'h_east', trip: 'back' }))
    expect(texts().map(({ trip }) => trip)).toEqual(['out'])
    expect(probe?.(...over(back.at)) ?? null).toBeNull()
    expect(platesUnder(...over(back.at))).toBe(0)
    act(() => useUI.getState().setEditing(null))
    expect(probe?.(...over(back.at))).toMatchObject({ id: 'h_east', trip: 'back' })
    expect(platesUnder(...over(back.at))).toBe(1)
  })

  it('a text that is taken away is no place any more', () => {
    const out = texts().find(({ trip }) => trip === 'out') as Said
    act(() => {
      useDoc.getState().updateHomeLoop('h_east', { outLabel: null })
    })
    expect(texts().map(({ trip }) => trip)).toEqual(['back'])
    expect(probe?.(...over(out.at)) ?? null).toBeNull()
    expect(platesUnder(...over(out.at))).toBe(0)
  })
})
