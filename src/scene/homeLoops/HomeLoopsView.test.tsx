// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createLayer, createNode } from '../../model/defaults'
import { putHomeLoop } from '../../model/homeLoop'
import { layerElevation } from '../../model/layers'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { HOME_LOOP_LOOK } from './drawn'
import { HomeLoopsView } from './HomeLoopsView'

/** Which loops the scene holds on a frame, with no graphics card behind it: the testing example of one home and three ends. */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore

/** The groups of the scene that are a loop's, by their names. */
function drawn(): THREE.Object3D[] {
  const found: THREE.Object3D[] = []
  store.getState().scene.traverse((part) => {
    if (part.name.startsWith('home-loop:')) found.push(part)
  })
  return found
}

const names = () => drawn().map((part) => part.name)

function mount(): void {
  act(() => {
    store = root.render(<HomeLoopsView />)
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
  useDoc.getState().setDocument(loadSample('loops')!)
  useUI.setState({ viewMode: '2d' })
})

afterEach(() => {
  act(() => root.unmount())
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the loops on the stage', () => {
  it('the flat view draws each loop of the diagram once, by its id, in the order they were made', () => {
    mount()
    expect(names()).toEqual(['home-loop:h_east', 'home-loop:h_north', 'home-loop:h_southwest'])
  })

  it('the 3D view draws none, and the flat view draws them again', () => {
    mount()
    act(() => useUI.setState({ viewMode: '3d' }))
    expect(names()).toEqual([])
    act(() => useUI.setState({ viewMode: '2d' }))
    expect(names()).toHaveLength(3)
  })

  it('a loop is drawn while the layers of both its shapes are shown', () => {
    mount()
    act(() => {
      const { doc } = useDoc.getState()
      const upper = createLayer('Upper', 1, 'l_upper')
      const moved = { ...doc.nodes.n_north, layerId: upper.id }
      useDoc.getState().setDocument({ ...doc, layers: [...doc.layers, { ...upper, visible: false }], nodes: { ...doc.nodes, n_north: moved } })
    })
    expect(names()).toEqual(['home-loop:h_east', 'home-loop:h_southwest'])
    act(() => useDoc.getState().updateLayer('l_upper', { visible: true }))
    expect(names()).toHaveLength(3)
  })

  it('a loop that lies where it lay is not drawn anew when another shape changes; one whose end moved is', () => {
    mount()
    /** The line of a loop as the scene holds it: the object is made anew whenever the loop is drawn anew. */
    const lineOf = (end: string): THREE.BufferGeometry => {
      const found: THREE.BufferGeometry[] = []
      drawn()
        .find((part) => part.name === `home-loop:h_${end}`)
        ?.traverse((child) => {
          const { geometry } = child as THREE.Mesh
          if (geometry?.type.startsWith('Line')) found.push(geometry)
        })
      expect(found.length).toBeGreaterThan(0)
      return found[0]
    }
    const [east, north] = [lineOf('east'), lineOf('north')]
    act(() => useDoc.getState().updateNode('n_north', { label: 'Renamed' }))
    expect(lineOf('east')).toBe(east)
    expect(lineOf('north')).toBe(north)
    act(() => useDoc.getState().updateNode('n_north', { position: { x: 80, z: -280 } }))
    expect(lineOf('east')).toBe(east)
    expect(lineOf('north')).not.toBe(north)
  })

  it('a loop lies a little over the plane of its home\'s layer, and a new loop is drawn at once', () => {
    mount()
    act(() => {
      const { doc } = useDoc.getState()
      const upper = createLayer('Upper', 1, 'l_upper')
      const next = { ...doc, layers: [...doc.layers, upper], nodes: { ...doc.nodes, n_up: createNode({ id: 'n_up', layerId: upper.id, x: 300, z: 300 }) } }
      putHomeLoop(next, { id: 'h_up', home: 'n_up', end: 'n_home', color: '#ff8fb1' })
      useDoc.getState().setDocument(next)
    })
    expect(names()).toEqual(['home-loop:h_east', 'home-loop:h_north', 'home-loop:h_southwest', 'home-loop:h_up'])
    const { doc } = useDoc.getState()
    const heights = (part: THREE.Object3D): number[] => {
      const found = new Set<number>()
      part.traverse((child) => {
        const mesh = child as THREE.Mesh
        if (mesh.isMesh && mesh.geometry.type !== 'LineGeometry' && mesh.geometry.type !== 'LineSegmentsGeometry') found.add(Math.round(mesh.getWorldPosition(new THREE.Vector3()).y * 1000) / 1000)
      })
      return [...found]
    }
    // The arrowheads say the height: those of a loop on the ground layer and those of the loop whose home is above.
    expect(heights(drawn()[0])).toEqual([layerElevation(doc, doc.groundLayerId) + HOME_LOOP_LOOK.lift])
    expect(heights(drawn()[3])).toEqual([layerElevation(doc, 'l_upper') + HOME_LOOP_LOOK.lift])
  })
})
