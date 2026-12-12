// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { putHomeLoop } from '../../model/homeLoop'
import { layerElevation } from '../../model/layers'
import type { ArchDocument } from '../../model/types'
import { LIMITS } from '../../model/validate'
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

/** The parts of one loop as the scene holds them: its lines and its arrowheads. */
function partsOf(loop: THREE.Object3D): { lines: THREE.Mesh[]; heads: THREE.Mesh[] } {
  const parts = { lines: [] as THREE.Mesh[], heads: [] as THREE.Mesh[] }
  loop.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (mesh.isMesh) (mesh.geometry.type.startsWith('Line') ? parts.lines : parts.heads).push(mesh)
  })
  return parts
}

/** How wide the drawn line of a loop is from north to south, by the loop's id. */
function depthOf(id: string): number {
  const [line] = partsOf(drawn().find((part) => part.name === `home-loop:${id}`) as THREE.Object3D).lines
  // A line is pieces, each six numbers: where it begins and where it ends.
  const south = Array.from((line.geometry.attributes.instanceStart as THREE.InterleavedBufferAttribute).data.array).filter((_, at) => at % 3 === 2)
  return Math.max(...south) - Math.min(...south)
}

/** A diagram of boxes at these places, the first the home, with a loop `h_<end>` from it to each of the others. */
function homeWith(ends: Record<string, [x: number, z: number]>): ArchDocument {
  const doc = createDocument('Drawing')
  const layerId = doc.layers[0].id
  const box = (id: string, x: number, z: number) => createNode({ id, layerId, kind: 'box', x, z, size: { width: 120, depth: 80 } })
  doc.nodes.n_h = box('n_h', 0, 0)
  for (const [end, [x, z]] of Object.entries(ends)) {
    doc.nodes[`n_${end}`] = box(`n_${end}`, x, z)
    putHomeLoop(doc, { id: `h_${end}`, home: 'n_h', end: `n_${end}`, color: '#41e0ff' })
  }
  return doc
}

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
  useUI.setState({ viewMode: '2d', shownNodeIds: null })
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

  it('a loop is one line and at most two arrowheads', () => {
    // A loop to an end so near that it is too short for arrowheads, beside the three of the example.
    act(() => {
      const { doc } = useDoc.getState()
      const next = { ...doc, nodes: { ...doc.nodes, n_near: createNode({ id: 'n_near', layerId: doc.groundLayerId, kind: 'box', x: 20, z: 104, size: { width: 120, depth: 80 } }) } }
      putHomeLoop(next, { id: 'h_near', home: 'n_home', end: 'n_near', color: '#ff8fb1' })
      useDoc.getState().setDocument(next)
    })
    mount()
    const parts = Object.fromEntries(drawn().map((loop) => [loop.name, partsOf(loop)]))
    expect(Object.entries(parts).map(([name, { lines, heads }]) => [name, lines.length, heads.length])).toEqual([
      ['home-loop:h_east', 1, 2],
      ['home-loop:h_north', 1, 2],
      ['home-loop:h_southwest', 1, 2],
      ['home-loop:h_near', 1, 0],
    ])
  })

  it('of 2,001 loops in memory 2,000 are drawn', () => {
    const more = LIMITS.loops + 1
    act(() => useDoc.getState().setDocument(homeWith(Object.fromEntries(Array.from({ length: more }, (_, at) => [`e${at}`, [300 + 200 * (at % 50), 200 * Math.floor(at / 50) - 4000]])))))
    expect(Object.keys(useDoc.getState().doc.loops ?? {})).toHaveLength(more)
    mount()
    expect(names()).toHaveLength(LIMITS.loops)
    expect(names()).not.toContain(`home-loop:h_e${more - 1}`)
  })

  it('a loop whose end is off the stage is not drawn, and its neighbour is as wide as without it', () => {
    // Two ends five degrees apart as the home sees them: with both on the stage neither loop has room, and each is 24 wide.
    act(() => useDoc.getState().setDocument(homeWith({ a: [400, 0], b: [398.5, 34.9] })))
    mount()
    expect(names()).toEqual(['home-loop:h_a', 'home-loop:h_b'])
    expect(depthOf('h_a')).toBeCloseTo(24, 1)
    // "Show only" takes the second end off the stage: its loop is gone, and the first is as wide as a loop by itself.
    act(() => useUI.setState({ shownNodeIds: ['n_h', 'n_a'] }))
    expect(names()).toEqual(['home-loop:h_a'])
    expect(depthOf('h_a')).toBeCloseTo(2 * 0.58 * 164, 1)
    act(() => useUI.setState({ shownNodeIds: null }))
    expect(names()).toEqual(['home-loop:h_a', 'home-loop:h_b'])
    expect(depthOf('h_a')).toBeCloseTo(24, 1)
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

  it('a shape whose name changed draws its loops anew; a loop that lies as it lay is not drawn again', () => {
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
    expect(lineOf('north')).not.toBe(north)
    // A shape that moved draws its own loop anew; its neighbours at the home are as wide as they were and stay.
    const renamed = lineOf('north')
    act(() => useDoc.getState().updateNode('n_southwest', { position: { x: -470, z: 210 } }))
    expect(lineOf('east')).toBe(east)
    expect(lineOf('north')).toBe(renamed)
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
