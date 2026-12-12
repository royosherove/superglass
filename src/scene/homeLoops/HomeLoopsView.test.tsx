// @vitest-environment jsdom
import { advance, createRoot, extend } from '@react-three/fiber'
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
import { DIMMED_OPACITY } from '../edges/look'
import { HOME_LOOP_LOOK } from './drawn'
import { HomeLoopsView } from './HomeLoopsView'
import { PIECE_NUMBERS } from './sheaves'
import type { LoopStanding } from './sheaves'

/** Which loops the scene holds on a frame, with no graphics card behind it: the testing example of one home and three ends. */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore

/** The group of all the loops, where the scene has one. */
const group = (): THREE.Object3D | undefined => store.getState().scene.getObjectByName('home-loops')

/** Where each loop that the scene draws stands, by the loop's id: the table that hangs on the group of all. */
const standing = (): Map<string, LoopStanding> => (group()?.userData.homeLoopsDrawn as Map<string, LoopStanding> | undefined) ?? new Map()

/** The ids of the loops whose pieces stand in a line of the scene. */
const names = (): string[] => [...standing()].filter(([, { sheaf }]) => lineOf(sheaf) !== undefined).map(([id]) => id)

const lineOf = (sheaf: string) => group()?.getObjectByName(`home-loop-lines:${sheaf}`) as THREE.Mesh | undefined
const headsOf = (sheaf: string) => group()?.getObjectByName(`home-loop-heads:${sheaf}`) as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>

/** The points of the pieces that the scene draws of a loop: six numbers a piece, where it begins and where it ends. */
function piecesOf(id: string): number[] {
  const { sheaf, firstPiece, pieces } = standing().get(id) as LoopStanding
  const all = ((lineOf(sheaf) as THREE.Mesh).geometry.attributes.instanceStart as THREE.InterleavedBufferAttribute).data.array
  return Array.from(all.slice(firstPiece * PIECE_NUMBERS, (firstPiece + pieces) * PIECE_NUMBERS))
}

/** How wide the drawn line of a loop is from north to south, by the loop's id. */
function depthOf(id: string): number {
  const south = piecesOf(id).filter((_, at) => at % 3 === 2)
  return Math.max(...south) - Math.min(...south)
}

/** What the scene holds to draw the loops: its meshes, their materials and their geometries, each counted once. */
function held(): { meshes: number; materials: Set<THREE.Material>; geometries: Set<THREE.BufferGeometry> } {
  const all = { meshes: 0, materials: new Set<THREE.Material>(), geometries: new Set<THREE.BufferGeometry>() }
  group()?.traverse((part) => {
    const mesh = part as THREE.Mesh<THREE.BufferGeometry, THREE.Material>
    if (!mesh.isMesh) return
    all.meshes++
    all.materials.add(mesh.material)
    all.geometries.add(mesh.geometry)
  })
  return all
}

const count = () => {
  const { meshes, materials, geometries } = held()
  return { meshes, materials: materials.size, geometries: geometries.size }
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

/** A home with this many ends in rows to its east and a loop to each. */
const homeWithMany = (ends: number): ArchDocument => homeWith(Object.fromEntries(Array.from({ length: ends }, (_, at) => [`e${at}`, [300 + 200 * (at % 50), 200 * Math.floor(at / 50) - 4000]])))

function mount(): void {
  act(() => {
    store = root.render(<HomeLoopsView />)
  })
}

/** One frame of the stage: what a part does a frame, it does now. */
const frame = (): void => act(() => advance(performance.now()))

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
  useUI.setState({ viewMode: '2d', shownNodeIds: null, focusLayerIds: [] })
})

afterEach(() => {
  act(() => root.unmount())
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the loops on the stage', () => {
  it('the flat view draws each loop of the diagram once, by its id, in the order they were made', () => {
    mount()
    expect(names()).toEqual(['h_east', 'h_north', 'h_southwest'])
  })

  it('the 3D view draws none, and the flat view draws them again', () => {
    mount()
    act(() => useUI.setState({ viewMode: '3d' }))
    expect(names()).toEqual([])
    act(() => useUI.setState({ viewMode: '2d' }))
    expect(names()).toHaveLength(3)
  })

  it('a loop is in the buffers once: its pieces and at most two arrowheads', () => {
    // A loop to an end so near that it is too short for arrowheads, beside the three of the example.
    act(() => {
      const { doc } = useDoc.getState()
      const next = { ...doc, nodes: { ...doc.nodes, n_near: createNode({ id: 'n_near', layerId: doc.groundLayerId, kind: 'box', x: 20, z: 104, size: { width: 120, depth: 80 } }) } }
      putHomeLoop(next, { id: 'h_near', home: 'n_home', end: 'n_near', color: '#ff8fb1' })
      useDoc.getState().setDocument(next)
    })
    mount()
    expect([...standing()].map(([id, { heads }]) => [id, heads])).toEqual([
      ['h_east', 2],
      ['h_north', 2],
      ['h_southwest', 2],
      ['h_near', 0],
    ])
    // Each loop has pieces of its own in a line of the scene, and the scene draws as many pieces and arrowheads as the loops have room for.
    for (const id of standing().keys()) expect(piecesOf(id).length).toBeGreaterThan(0)
    const sheaves = new Set([...standing().values()].map(({ sheaf }) => sheaf))
    expect(sheaves.size).toBe(4)
    for (const sheaf of sheaves) expect(headsOf(sheaf).count).toBe(2)
  })

  it('2,000 loops at one shape are drawn by as many meshes and materials as twenty-four', () => {
    act(() => useDoc.getState().setDocument(homeWithMany(24)))
    mount()
    const few = count()
    expect(few).toEqual({ meshes: 24, materials: 24, geometries: 13 })
    act(() => useDoc.getState().setDocument(homeWithMany(LIMITS.loops)))
    expect(names()).toHaveLength(LIMITS.loops)
    expect(count()).toEqual(few)
  })

  it('every loop a colour of its own makes no mesh more', () => {
    act(() => {
      const doc = homeWithMany(48)
      const loops = Object.fromEntries(Object.values(doc.loops ?? {}).map((loop, at) => [loop.id, { ...loop, color: `#${(0x102030 + at * 0x050709).toString(16).padStart(6, '0')}` }]))
      useDoc.getState().setDocument({ ...doc, loops })
    })
    mount()
    expect(names()).toHaveLength(48)
    expect(count()).toEqual({ meshes: 24, materials: 24, geometries: 13 })
  })

  it('loops between other layers are drawn by meshes of their own, faint when one of their layers is out of focus', () => {
    act(() => {
      const { doc } = useDoc.getState()
      const upper = createLayer('Upper', 1, 'l_upper')
      useDoc.getState().setDocument({ ...doc, layers: [...doc.layers, upper], nodes: { ...doc.nodes, n_north: { ...doc.nodes.n_north, layerId: upper.id } } })
    })
    mount()
    const [east, north] = ['h_east', 'h_north'].map((id) => (standing().get(id) as LoopStanding).sheaf)
    expect(lineOf(north)).not.toBe(lineOf(east))
    expect(headsOf(north)).not.toBe(headsOf(east))
    frame()
    const faint = (sheaf: string) => [(lineOf(sheaf) as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material, headsOf(sheaf).material].map((material) => (material.transparent ? material.blendAlpha : 1))
    expect([faint(east), faint(north)]).toEqual([[1, 1], [1, 1]])
    // The ground layer alone in focus: the loop that ends on the upper layer is faint, line and arrowheads; the others are not.
    act(() => useUI.setState({ focusLayerIds: [useDoc.getState().doc.groundLayerId] }))
    frame()
    expect([faint(east), faint(north)]).toEqual([[1, 1], [DIMMED_OPACITY, DIMMED_OPACITY]])
  })

  it('of 2,001 loops in memory 2,000 are drawn', () => {
    const more = LIMITS.loops + 1
    act(() => useDoc.getState().setDocument(homeWithMany(more)))
    expect(Object.keys(useDoc.getState().doc.loops ?? {})).toHaveLength(more)
    mount()
    expect(names()).toHaveLength(LIMITS.loops)
    expect(names()).not.toContain(`h_e${more - 1}`)
  })

  it('a loop whose end is off the stage is not drawn, and its neighbour is as wide as without it', () => {
    // Two ends five degrees apart as the home sees them: with both on the stage neither loop has room, and each is 24 wide.
    act(() => useDoc.getState().setDocument(homeWith({ a: [400, 0], b: [398.5, 34.9] })))
    mount()
    expect(names()).toEqual(['h_a', 'h_b'])
    expect(depthOf('h_a')).toBeCloseTo(24, 1)
    // "Show only" takes the second end off the stage: its loop is gone, and the first is as wide as a loop by itself.
    act(() => useUI.setState({ shownNodeIds: ['n_h', 'n_a'] }))
    expect(names()).toEqual(['h_a'])
    expect(depthOf('h_a')).toBeCloseTo(2 * 0.58 * 164, 1)
    act(() => useUI.setState({ shownNodeIds: null }))
    expect(names()).toEqual(['h_a', 'h_b'])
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
    expect(names()).toEqual(['h_east', 'h_southwest'])
    act(() => useDoc.getState().updateLayer('l_upper', { visible: true }))
    expect(names()).toHaveLength(3)
  })

  it('a shape that moved has its loop written into the line that stood: no line and no mesh of arrowheads is made anew', () => {
    mount()
    const sheaf = (standing().get('h_southwest') as LoopStanding).sheaf
    const [line, heads, geometry] = [lineOf(sheaf), headsOf(sheaf), lineOf(sheaf)?.geometry]
    const [east, southwest] = [piecesOf('h_east'), piecesOf('h_southwest')]
    // Its neighbours at the home are as wide as they were, and stay as they are.
    act(() => useDoc.getState().updateNode('n_southwest', { position: { x: -470, z: 210 } }))
    expect(piecesOf('h_southwest')).not.toEqual(southwest)
    expect(piecesOf('h_east')).toEqual(east)
    expect([lineOf(sheaf), headsOf(sheaf), lineOf(sheaf)?.geometry]).toEqual([line, heads, geometry])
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
    expect(names()).toEqual(['h_east', 'h_north', 'h_southwest', 'h_up'])
    const { doc } = useDoc.getState()
    /** How high the pieces and the arrowheads of a loop lie, each height once. */
    const heights = (id: string): number[] => {
      const { sheaf, firstHead, heads } = standing().get(id) as LoopStanding
      const found = new Set(piecesOf(id).filter((_, at) => at % 3 === 1))
      const placed = new THREE.Matrix4()
      for (let head = firstHead; head < firstHead + heads; head++) {
        headsOf(sheaf).getMatrixAt(head, placed)
        found.add(new THREE.Vector3().setFromMatrixPosition(placed).y)
      }
      return [...found].map((y) => Math.round(y * 1000) / 1000)
    }
    expect(heights('h_east')).toEqual([layerElevation(doc, doc.groundLayerId) + HOME_LOOP_LOOK.lift])
    expect(heights('h_up')).toEqual([layerElevation(doc, 'l_upper') + HOME_LOOP_LOOK.lift])
  })

  it('far out an arrowhead is grown back from its tip to five pixels, and the line is never under a pixel or so wide', () => {
    mount()
    frame()
    const { sheaf, firstHead } = standing().get('h_east') as LoopStanding
    const sized = () => {
      const placed = new THREE.Matrix4()
      headsOf(sheaf).getMatrixAt(firstHead, placed)
      return { tip: new THREE.Vector3().setFromMatrixPosition(placed), length: new THREE.Vector3().setFromMatrixScale(placed).y, width: ((lineOf(sheaf) as THREE.Mesh).material as THREE.Material & { linewidth: number }).linewidth }
    }
    const near = sized()
    expect(near.length).toBeCloseTo(15, 5)
    expect(near.width).toBe(HOME_LOOP_LOOK.width)
    // A tenth of the zoom: a pixel covers ten units of the diagram.
    act(() => {
      const { camera } = store.getState()
      camera.zoom = 0.1
      camera.updateProjectionMatrix()
    })
    frame()
    const far = sized()
    expect(far.length).toBeCloseTo(50, 5)
    expect(far.width).toBeCloseTo(11.5, 5)
    expect(far.tip).toEqual(near.tip)
  })

  it('after ten changes of the view the scene holds as many geometries and materials of loops as after one', () => {
    mount()
    const first = count()
    const made = new Set<THREE.EventDispatcher<{ dispose: object }>>()
    const freed = new Set<object>()
    const watch = () => {
      const { materials, geometries } = held()
      for (const thing of [...materials, ...geometries]) {
        if (made.has(thing)) continue
        made.add(thing)
        thing.addEventListener('dispose', () => freed.add(thing))
      }
    }
    watch()
    for (let change = 0; change < 10; change++) {
      act(() => useUI.setState({ viewMode: '3d' }))
      expect(count()).toEqual({ meshes: 0, materials: 0, geometries: 0 })
      act(() => useUI.setState({ viewMode: '2d' }))
      watch()
    }
    expect(count()).toEqual(first)
    // What was made for a view that went is freed, but for the cone that every arrowhead of the stage shares.
    const { materials, geometries } = held()
    const kept = [...made].filter((thing) => !freed.has(thing))
    expect(kept.filter((thing) => !materials.has(thing as THREE.Material) && !geometries.has(thing as THREE.BufferGeometry))).toEqual([])
    const cone = headsOf((standing().get('h_east') as LoopStanding).sheaf).geometry
    expect(freed.has(cone)).toBe(false)
  })
})
