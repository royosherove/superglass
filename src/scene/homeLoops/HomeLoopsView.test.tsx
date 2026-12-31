// @vitest-environment jsdom
import { advance, createRoot, extend, useFrame } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The dive of the camera through the layers, as far as a loop asks about it: a layer is as present as a row says, and wholly there where it says nothing.
const dive = vi.hoisted(() => ({ presence: new Map<string, number>() }))
vi.mock('../layerDive', async (original) => {
  const real = await original<typeof import('../layerDive')>()
  return { ...real, presenceOpacity: (id: string) => dive.presence.get(id) ?? real.presenceOpacity(id) }
})

// The layout of the loops, as it is: counted, so that a row can say that nothing was laid out anew.
vi.mock('../../geometry/homeLoopLayout', async (original) => {
  const real = await original<typeof import('../../geometry/homeLoopLayout')>()
  return { ...real, layoutHomeLoops: vi.fn(real.layoutHomeLoops) }
})

import { driveByMovie } from '../../factory/movie/driving'
import { useRun } from '../../factory/runStore'
import { layoutHomeLoops, ringPoint } from '../../geometry/homeLoopLayout'
import { hoverColor, selectionColor } from '../../model/colors'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { homeLoopsOf, putHomeLoop } from '../../model/homeLoop'
import { nodeTopY } from '../../model/geometry'
import { layerElevation } from '../../model/layers'
import type { ArchDocument } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { loadSample } from '../../samples'
import { THE_LOOPS } from '../../sim/flowLines'
import { addOrTake, showAll, showOnly } from '../../sim/shownAlone'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { leastLengthSeen } from '../edges/EdgeHead'
import { HEAD_IN_FLIGHT_PX } from '../edges/EdgeMesh'
import { DIMMED_OPACITY, MIN_LINE_PX } from '../edges/look'
import { drawsStageAt } from '../edges/pictureLine'
import { worldPerPixel } from '../edges/screen'
import { tintOn } from '../edges/tint'
import { linearColor } from '../flow/packetBuffers'
import { interaction } from '../interaction'
import { useVisuals } from '../interaction/visuals'
import { stageView } from '../stage/viewState'
import { HOME_LOOP_LOOK, HOME_LOOP_TRAVEL, lapSecondsOf } from './drawn'
import { HomeLoopsView } from './HomeLoopsView'
import { PIECE_NUMBERS, PIECES_ROOM, SHADOW_ROOM, TRAVELLERS_ROOM } from './sheaves'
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
/** The one dashed line of the shadows of a sheaf, where the scene has one. */
const shadowsOf = (sheaf: string) => group()?.getObjectByName(`home-loop-shadows:${sheaf}`) as (THREE.Mesh<THREE.InstancedBufferGeometry, DashedLine> & { visible: boolean }) | undefined
type DashedLine = THREE.Material & { linewidth: number; dashed: boolean; dashSize: number; gapSize: number }
const headsOf = (sheaf: string) => group()?.getObjectByName(`home-loop-heads:${sheaf}`) as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>

/** The points of the pieces that the scene draws of a loop: six numbers a piece, where it begins and where it ends. */
function piecesOf(id: string): number[] {
  const { sheaf, firstPiece, pieces } = standing().get(id) as LoopStanding
  const all = ((lineOf(sheaf) as THREE.Mesh).geometry.attributes.instanceStart as THREE.InterleavedBufferAttribute).data.array
  return Array.from(all.slice(firstPiece * PIECE_NUMBERS, (firstPiece + pieces) * PIECE_NUMBERS))
}

/** The colour that the scene draws the line of a loop in, as the three linear numbers of its first piece. */
function lineColourOf(id: string): number[] {
  const { sheaf, firstPiece } = standing().get(id) as LoopStanding
  const all = ((lineOf(sheaf) as THREE.Mesh).geometry.attributes.instanceColorStart as THREE.InterleavedBufferAttribute).data.array
  return Array.from(all.slice(firstPiece * PIECE_NUMBERS, firstPiece * PIECE_NUMBERS + 3))
}

const asDrawn = (hex: string): number[] => linearColor(hex).map(Math.fround)
/** The colour of the editor's mark on the open diagram, and the colour of a loop of it at rest. */
const markColour = (): number[] => asDrawn(selectionColor(useDoc.getState().doc.settings.background))
/** The colour of a loop under the pointer on the open diagram. */
const lightColour = (): number[] => asDrawn(hoverColor(useDoc.getState().doc.settings.background))
/** The stage says which loop is under the pointer, or that none is. */
const light = (id: string | null): void => act(() => useVisuals.setState({ litHomeLoopId: id }))
function ownColour(id: string): number[] {
  const { doc } = useDoc.getState()
  return asDrawn(tintOn(homeLoopsOf(doc).find((one) => one.id === id)?.color ?? '', doc.settings.background))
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

/**
 * No camera rig is mounted in these rows. The number that says how far the switch between the views has come goes
 * with the mode at once, as the rig writes it where it places the camera with no travel.
 */
let placedWithTheMode = (): void => {}

beforeEach(() => {
  placedWithTheMode = useUI.subscribe(({ viewMode }) => {
    stageView.flat = viewMode === '2d' ? 1 : 0
  })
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
  useUI.setState({ viewMode: '2d', shownNodeIds: null, focusLayerIds: [], pickedHomeLoopId: null, presenting: false, exporting: false })
  useVisuals.setState({ litHomeLoopId: null })
})

afterEach(() => {
  act(() => root.unmount())
  placedWithTheMode()
  stageView.flat = 1
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the loops on the stage', () => {
  it('the flat view draws each loop of the diagram once, by its id, in the order they were made', () => {
    mount()
    expect(names()).toEqual(['h_east', 'h_north', 'h_southwest'])
  })

  it('the 3D view draws each loop too, and the flat view draws them again', () => {
    mount()
    const { doc } = useDoc.getState()
    const floor = layerElevation(doc, doc.groundLayerId) + HOME_LOOP_LOOK.lift
    const highest = (id: string) => Math.max(...piecesOf(id).filter((_, at) => at % 3 === 1))
    expect(names().map(highest)).toEqual([floor, floor, floor])
    act(() => useUI.setState({ viewMode: '3d' }))
    expect(names()).toEqual(['h_east', 'h_north', 'h_southwest'])
    // Each is its arch now, over its shapes: no piece of it lies on the floor, at the height of its dashed line.
    for (const id of names()) {
      expect(highest(id)).toBeGreaterThan(nodeTopY(doc, doc.nodes.n_home))
      expect(Math.min(...piecesOf(id).filter((_, at) => at % 3 === 1))).toBeGreaterThan(floor)
    }
    act(() => useUI.setState({ viewMode: '2d' }))
    expect(names().map(highest)).toEqual([floor, floor, floor])
  })

  it('the stage is told how to find the loop under a press in both views', () => {
    const told = vi.spyOn(interaction, 'setHomeLoopProbe')
    mount()
    expect(told).toHaveBeenLastCalledWith(expect.any(Function))
    act(() => useUI.setState({ viewMode: '3d' }))
    expect(told).toHaveBeenLastCalledWith(expect.any(Function))
    told.mockRestore()
  })

  it('in the 3D view a picked loop wears the colour of the selection on every piece of its arch and on both its arrowheads', () => {
    mount()
    act(() => useUI.setState({ viewMode: '3d', pickedHomeLoopId: 'h_east' }))
    const { sheaf, firstPiece, pieces, firstHead, heads } = standing().get('h_east') as LoopStanding
    const heights = piecesOf('h_east').filter((_, at) => at % 3 === 1)
    expect(Math.max(...heights)).toBeGreaterThan(Math.min(...heights) + 30)
    const colours = ((lineOf(sheaf) as THREE.Mesh).geometry.attributes.instanceColorStart as THREE.InterleavedBufferAttribute).data.array
    const worn = Array.from({ length: 2 * pieces }, (_, end) => Array.from(colours.slice(firstPiece * PIECE_NUMBERS + 3 * end, firstPiece * PIECE_NUMBERS + 3 * end + 3)))
    expect(worn).toEqual(worn.map(markColour))
    // Its two arrowheads: the first lies on the floor at the end of its dashed line, under every piece of the arch.
    expect(heads).toBe(2)
    const headColours = (headsOf(sheaf).instanceColor as THREE.InstancedBufferAttribute).array
    for (let head = firstHead; head < firstHead + heads; head++) expect(Array.from(headColours.slice(3 * head, 3 * head + 3))).toEqual(markColour())
    const placed = new THREE.Matrix4()
    headsOf(sheaf).getMatrixAt(firstHead, placed)
    expect(new THREE.Vector3().setFromMatrixPosition(placed).y).toBeLessThan(Math.min(...heights))
    expect(lineColourOf('h_north')).toEqual(ownColour('h_north'))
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
    // Twelve depth slots, each a line, a mesh of arrowheads and a mesh of what travels while it plays; every arrowhead is the one cone.
    expect(few).toEqual({ meshes: 36, materials: 36, geometries: 13 })
    act(() => useDoc.getState().setDocument(homeWithMany(LIMITS.loops)))
    expect(names()).toHaveLength(LIMITS.loops)
    expect(count()).toEqual(few)
  })

  it('in 3D 2,000 loops at one shape are drawn by as many meshes and materials as twenty-four', () => {
    act(() => {
      useUI.setState({ viewMode: '3d' })
      useDoc.getState().setDocument(homeWithMany(24))
    })
    mount()
    const few = count()
    // As the flat view, and for each of the twelve depth slots one dashed line more: the shadows of its loops.
    expect(few).toEqual({ meshes: 48, materials: 48, geometries: 25 })
    act(() => useDoc.getState().setDocument(homeWithMany(LIMITS.loops)))
    expect(names()).toHaveLength(LIMITS.loops)
    expect(count()).toEqual(few)
  })

  it('the flat view mounts no line of shadows; the 3D view mounts one a sheaf, as faint as the line of its sheaf, and none on a layer not yet shown', () => {
    const upper = createLayer('Upper', 1, 'l_upper')
    act(() => {
      const { doc } = useDoc.getState()
      useDoc.getState().setDocument({ ...doc, layers: [...doc.layers, upper], nodes: { ...doc.nodes, n_north: { ...doc.nodes.n_north, layerId: upper.id } } })
    })
    mount()
    const sheaves = () => [...new Set([...standing().values()].map(({ sheaf }) => sheaf))]
    expect(sheaves()).toHaveLength(3)
    expect(sheaves().map(shadowsOf)).toEqual([undefined, undefined, undefined])
    act(() => useUI.setState({ viewMode: '3d' }))
    frame()
    const [east, north] = ['h_east', 'h_north'].map((id) => (standing().get(id) as LoopStanding).sheaf)
    // One dashed line a sheaf, of as many pieces as its loops have room for; it takes no pointer and stands in the depth slot of its sheaf.
    for (const sheaf of sheaves()) {
      const shadows = shadowsOf(sheaf)!
      expect(shadows.material.dashed).toBe(true)
      expect(shadows.geometry.instanceCount).toBe(SHADOW_ROOM)
      expect(shadows.material.polygonOffsetUnits).toBe((lineOf(sheaf) as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.polygonOffsetUnits)
      const hits: THREE.Intersection[] = []
      shadows.raycast(new THREE.Raycaster(new THREE.Vector3(0, 500, 0), new THREE.Vector3(0, -1, 0)), hits)
      expect(hits).toEqual([])
    }
    const faint = (mesh: { material: THREE.Material } | undefined) => (mesh?.material.transparent ? mesh.material.blendAlpha : 1)
    const seen = (sheaf: string) => [lineOf(sheaf) as THREE.Mesh<THREE.BufferGeometry, THREE.Material> | undefined, shadowsOf(sheaf)].map((mesh) => [mesh?.visible, faint(mesh)])
    expect([seen(east), seen(north)]).toEqual([[[true, 1], [true, 1]], [[true, 1], [true, 1]]])
    try {
      // The ground layer alone in focus: the shadow of the loop that ends on the upper layer is as faint as its loop.
      act(() => useUI.setState({ focusLayerIds: [useDoc.getState().doc.groundLayerId] }))
      frame()
      expect([seen(east), seen(north)]).toEqual([[[true, 1], [true, 1]], [[true, DIMMED_OPACITY], [true, DIMMED_OPACITY]]])
      // The upper layer is not shown yet: its loop is not drawn, and neither is its shadow.
      dive.presence.set(upper.id, 0)
      frame()
      expect([seen(east).map(([visible]) => visible), seen(north).map(([visible]) => visible)]).toEqual([[true, true], [false, false]])
    } finally {
      dive.presence.delete(upper.id)
    }
    act(() => useUI.setState({ viewMode: '2d' }))
    // The arrays keep the form of the 3D view until a frame finds the camera arrived in the flat view.
    frame()
    expect(sheaves().map(shadowsOf)).toEqual([undefined, undefined, undefined])
  })

  it('far out the shadow is never under a pixel or so wide, and its dash and its gap are four and three times its width', () => {
    act(() => useUI.setState({ viewMode: '3d' }))
    mount()
    frame()
    const { material } = shadowsOf((standing().get('h_east') as LoopStanding).sheaf)!
    const drawn = () => [material.linewidth, material.dashSize, material.gapSize]
    const near = drawn()
    expect(near[0]).toBe(1.2)
    expect(near[1]).toBeCloseTo(4.8, 5)
    expect(near[2]).toBeCloseTo(3.6, 5)
    // A tenth of the zoom: a pixel covers ten units of the diagram.
    act(() => {
      const { camera } = store.getState()
      camera.zoom = 0.1
      camera.updateProjectionMatrix()
    })
    frame()
    const far = drawn()
    expect(far[0]).toBeCloseTo(10 * MIN_LINE_PX, 5)
    expect(far[0]).toBeCloseTo(11.5, 5)
    expect(far[1]).toBeCloseTo(46, 5)
    expect(far[2]).toBeCloseTo(34.5, 5)
  })

  it('in a picture smaller than the stage the line of a loop is one pixel of that picture wide at the least', () => {
    mount()
    frame()
    const { material } = lineOf((standing().get('h_east') as LoopStanding).sheaf) as THREE.Mesh<THREE.BufferGeometry, DashedLine>
    const { size } = store.getState()
    drawsStageAt({ scale: 0.1, stageHeight: size.height })
    frame()
    // A pixel of the stage covers a unit of the diagram, and one of the picture ten.
    expect(material.linewidth).toBeCloseTo(10, 5)
    drawsStageAt(null)
    frame()
    expect(material.linewidth).toBe(HOME_LOOP_LOOK.width)
  })

  it('far out in the 3D view the line of a loop is never under two pixels wide', () => {
    act(() => useUI.setState({ viewMode: '3d' }))
    mount()
    frame()
    const { material } = lineOf((standing().get('h_east') as LoopStanding).sheaf) as THREE.Mesh<THREE.BufferGeometry, DashedLine>
    expect(material.linewidth).toBe(HOME_LOOP_LOOK.width)
    // A tenth of the zoom: a pixel covers ten units of the diagram.
    act(() => {
      const { camera } = store.getState()
      camera.zoom = 0.1
      camera.updateProjectionMatrix()
    })
    frame()
    expect(material.linewidth).toBeCloseTo(20, 5)
  })

  it('through the switch the dashed line goes one way only from the solid line of the flat view to its own look: it thins, and its gaps open while a dash and its gap together stay as long as in the 3D view', () => {
    act(() => useUI.setState({ viewMode: '3d' }))
    mount()
    frame()
    const { sheaf } = standing().get('h_east') as LoopStanding
    const shadows = shadowsOf(sheaf)!
    const drawn = () => [shadows.material.linewidth, shadows.material.dashSize, shadows.material.gapSize]
    const atRest = drawn()
    let before = [HOME_LOOP_LOOK.width, atRest[1] + atRest[2], 0]
    // The camera on its way: the number is between the two views, whichever way the switch goes.
    for (const flat of [0.75, 0.5, 0.25]) {
      stageView.flat = flat
      frame()
      const now = drawn()
      expect(shadows.visible).toBe(true)
      expect(now[0]).toBeCloseTo(flat * HOME_LOOP_LOOK.width + (1 - flat) * atRest[0], 9)
      expect(now[0]).toBeLessThan(before[0])
      expect(now[2]).toBeGreaterThan(before[2])
      expect(now[2]).toBeLessThan(atRest[2])
      expect(now[1] + now[2]).toBeCloseTo(atRest[1] + atRest[2], 9)
      before = now
    }
    // Far out the least width of the line of the loops is between that of the flat view and that of the 3D view.
    act(() => {
      const { camera } = store.getState()
      camera.zoom = 0.1
      camera.updateProjectionMatrix()
    })
    stageView.flat = 0.5
    frame()
    expect((lineOf(sheaf) as THREE.Mesh<THREE.BufferGeometry, DashedLine>).material.linewidth).toBeCloseTo(10 * (HOME_LOOP_LOOK.leastArchPx + MIN_LINE_PX) * 0.5, 5)
    act(() => {
      const { camera } = store.getState()
      camera.zoom = 1
      camera.updateProjectionMatrix()
    })
    stageView.flat = 0
    frame()
    expect(drawn()).toEqual(atRest)
  })

  it('with less motion asked no frame draws a loop between the two views: where the camera is placed at once the loops are as its view draws them at rest in the very next frame, for a picture too', () => {
    mount()
    frame()
    const lying = piecesOf('h_east')
    act(() => useUI.setState({ viewMode: '3d' }))
    frame()
    const arched = piecesOf('h_east')
    const { sheaf } = standing().get('h_east') as LoopStanding
    expect(arched).not.toEqual(lying)
    expect(shadowsOf(sheaf)?.visible).toBe(true)
    // A picture places the camera in the flat view and draws one frame, with the mode as it was: the loops lie, and no dashed line is drawn.
    stageView.flat = 1
    frame()
    expect(piecesOf('h_east')).toEqual(lying)
    expect(shadowsOf(sheaf)?.visible ?? false).toBe(false)
    stageView.flat = 0
    frame()
    expect(piecesOf('h_east')).toEqual(arched)
    expect(shadowsOf(sheaf)?.visible).toBe(true)
    // The keys, with the camera placed at once: every frame draws the one view or the other.
    for (const viewMode of ['2d', '3d', '2d', '3d'] as const) {
      act(() => useUI.setState({ viewMode }))
      frame()
      expect(piecesOf('h_east')).toEqual(viewMode === '2d' ? lying : arched)
      frame()
      expect(piecesOf('h_east')).toEqual(viewMode === '2d' ? lying : arched)
    }
  })

  it('every loop a colour of its own makes no mesh more', () => {
    act(() => {
      const doc = homeWithMany(48)
      const loops = Object.fromEntries(Object.values(doc.loops ?? {}).map((loop, at) => [loop.id, { ...loop, color: `#${(0x102030 + at * 0x050709).toString(16).padStart(6, '0')}` }]))
      useDoc.getState().setDocument({ ...doc, loops })
    })
    mount()
    expect(names()).toHaveLength(48)
    expect(count()).toEqual({ meshes: 36, materials: 36, geometries: 13 })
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

  /** A home on the first layer with a loop to a shape at its very place and to one that stands apart, both on a layer above. */
  function homeUnderUpper(): ArchDocument {
    const doc = homeWith({ on: [0, 0], far: [400, 0] })
    const upper = createLayer('Upper', 1, 'l_upper')
    for (const id of ['n_on', 'n_far']) doc.nodes[id] = { ...doc.nodes[id], layerId: upper.id }
    return { ...doc, layers: [...doc.layers, upper] }
  }

  it('a loop that came with a file, between a shape and the shape of another layer that lies over it, is drawn with both its arrowheads and nowhere across the two', () => {
    act(() => useDoc.getState().setDocument(homeUnderUpper()))
    mount()
    expect(names()).toEqual(['h_on', 'h_far'])
    const { sheaf, heads } = standing().get('h_on') as LoopStanding
    expect(heads).toBe(2)
    expect(lineOf(sheaf)).toBeDefined()
    // No end of a piece of its line lies under the two outlines: both are 120 wide and 80 deep about the middle.
    const numbers = piecesOf('h_on')
    const ends = numbers.flatMap((x, at) => (at % 3 === 0 ? [{ x, z: numbers[at + 2] }] : []))
    expect(ends.length).toBeGreaterThan(8)
    for (const { x, z } of ends) expect(Math.abs(x) >= 60 - 1e-4 || Math.abs(z) >= 40 - 1e-4).toBe(true)
  })

  it('a loop between two layers, whether its shapes stand apart or lie over each other, is drawn only while both its layers are shown', () => {
    act(() => useDoc.getState().setDocument(homeUnderUpper()))
    mount()
    const first = useDoc.getState().doc.layers[0].id
    for (const layer of ['l_upper', first]) {
      act(() => useDoc.getState().updateLayer(layer, { visible: false }))
      // Also with the upper layer hidden, where the shape beneath stands free: its loop needs both shapes.
      expect(names()).toEqual([])
      act(() => useDoc.getState().updateLayer(layer, { visible: true }))
      expect(names()).toEqual(['h_on', 'h_far'])
    }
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
    // In 3D each sheaf has one line more, of the shadows of its loops: a mesh, a material and a geometry.
    const sheaves = [...new Set([...standing().values()].map(({ sheaf }) => sheaf))]
    const standingUp = { meshes: first.meshes + sheaves.length, materials: first.materials + sheaves.length, geometries: first.geometries + sheaves.length }
    const ofShadows = new Set<object>()
    for (let change = 0; change < 10; change++) {
      act(() => useUI.setState({ viewMode: '3d' }))
      expect(count()).toEqual(standingUp)
      watch()
      for (const sheaf of sheaves) ofShadows.add(shadowsOf(sheaf)!.geometry).add(shadowsOf(sheaf)!.material)
      act(() => useUI.setState({ viewMode: '2d' }))
      watch()
    }
    expect(count()).toEqual(first)
    // What was made for a view that went is freed, each line of shadows among it, but for the cone that every arrowhead of the stage shares.
    const { materials, geometries } = held()
    const kept = [...made].filter((thing) => !freed.has(thing))
    expect(kept.filter((thing) => !materials.has(thing as THREE.Material) && !geometries.has(thing as THREE.BufferGeometry))).toEqual([])
    expect(ofShadows.size).toBe(10 * 2 * sheaves.length)
    expect([...ofShadows].every((thing) => freed.has(thing))).toBe(true)
    const cone = headsOf((standing().get('h_east') as LoopStanding).sheaf).geometry
    expect(freed.has(cone)).toBe(false)
  })
})

describe('a picked loop on the stage', () => {
  const pick = (id: string | null): void => act(() => useUI.getState().pickHomeLoop(id))

  it('picking a loop writes that loop alone and lays out nothing anew', () => {
    mount()
    const laidOut = vi.mocked(layoutHomeLoops).mock.calls.length
    const places = ['h_east', 'h_north', 'h_southwest'].map(piecesOf)
    expect(lineColourOf('h_east')).toEqual(ownColour('h_east'))
    pick('h_east')
    expect(lineColourOf('h_east')).toEqual(markColour())
    expect(markColour()).not.toEqual(ownColour('h_east'))
    for (const id of ['h_north', 'h_southwest']) expect(lineColourOf(id)).toEqual(ownColour(id))
    pick('h_north')
    expect(['h_east', 'h_north'].map(lineColourOf)).toEqual([ownColour('h_east'), markColour()])
    pick(null)
    for (const id of ['h_east', 'h_north', 'h_southwest']) expect(lineColourOf(id)).toEqual(ownColour(id))
    expect(['h_east', 'h_north', 'h_southwest'].map(piecesOf)).toEqual(places)
    expect(layoutHomeLoops).toHaveBeenCalledTimes(laidOut)
  })

  it('picking one of 2,000 loops makes no mesh and no material', () => {
    act(() => useDoc.getState().setDocument(homeWithMany(LIMITS.loops)))
    mount()
    const before = held()
    pick('h_e1000')
    const after = held()
    expect(lineColourOf('h_e1000')).toEqual(markColour())
    expect(after.meshes).toBe(before.meshes)
    expect([...after.materials].every((material) => before.materials.has(material))).toBe(true)
    expect([...after.geometries].every((geometry) => before.geometries.has(geometry))).toBe(true)
  })

  it('a loop under the pointer is written in the hover colour: that loop alone, and the one that went dark, and nothing is laid out anew', () => {
    mount()
    const laidOut = vi.mocked(layoutHomeLoops).mock.calls.length
    const places = ['h_east', 'h_north', 'h_southwest'].map(piecesOf)
    light('h_east')
    expect(lineColourOf('h_east')).toEqual(lightColour())
    expect(lightColour()).not.toEqual(markColour())
    for (const id of ['h_north', 'h_southwest']) expect(lineColourOf(id)).toEqual(ownColour(id))
    light('h_north')
    expect(['h_east', 'h_north', 'h_southwest'].map(lineColourOf)).toEqual([ownColour('h_east'), lightColour(), ownColour('h_southwest')])
    light(null)
    for (const id of ['h_east', 'h_north', 'h_southwest']) expect(lineColourOf(id)).toEqual(ownColour(id))
    expect(['h_east', 'h_north', 'h_southwest'].map(piecesOf)).toEqual(places)
    expect(layoutHomeLoops).toHaveBeenCalledTimes(laidOut)
  })

  it('a loop that is picked and under the pointer keeps the selection colour, and another under the pointer lights beside it', () => {
    mount()
    pick('h_east')
    light('h_east')
    expect(lineColourOf('h_east')).toEqual(markColour())
    light('h_north')
    expect(['h_east', 'h_north'].map(lineColourOf)).toEqual([markColour(), lightColour()])
    light(null)
    expect(['h_east', 'h_north'].map(lineColourOf)).toEqual([markColour(), ownColour('h_north')])
  })

  it('lighting one of 2,000 loops makes no mesh and no material', () => {
    act(() => useDoc.getState().setDocument(homeWithMany(LIMITS.loops)))
    mount()
    const before = held()
    light('h_e1000')
    const after = held()
    expect(lineColourOf('h_e1000')).toEqual(lightColour())
    expect(after.meshes).toBe(before.meshes)
    expect([...after.materials].every((material) => before.materials.has(material))).toBe(true)
    expect([...after.geometries].every((geometry) => before.geometries.has(geometry))).toBe(true)
  })

  it('a picture and a room show a loop under the pointer as every other loop', () => {
    mount()
    light('h_east')
    for (const plain of [{ exporting: true }, { presenting: true }]) {
      act(() => useUI.setState(plain))
      expect(lineColourOf('h_east')).toEqual(ownColour('h_east'))
      act(() => useUI.setState({ exporting: false, presenting: false }))
      expect(lineColourOf('h_east')).toEqual(lightColour())
    }
  })

  it('a picture shows a picked loop as every other loop', () => {
    mount()
    pick('h_east')
    for (const plain of [{ exporting: true }, { presenting: true }]) {
      act(() => useUI.setState(plain))
      expect(lineColourOf('h_east')).toEqual(ownColour('h_east'))
      // The pick stands through it, and its mark is back with the editor.
      expect(useUI.getState().pickedHomeLoopId).toBe('h_east')
      act(() => useUI.setState({ exporting: false, presenting: false }))
      expect(lineColourOf('h_east')).toEqual(markColour())
    }
  })
})

describe('a loop in the film of a recording that asked for the tools of the canvas', () => {
  const film = { exporting: true, filmShowsTools: true }
  const laid = (loopId: string | null) => ({ nodeId: null, edgeId: null, loopId })
  afterEach(() => act(() => useUI.setState({ exporting: false, filmShowsTools: false, filmHover: null, pickedHomeLoopId: null })))

  it('is in the colour of a selection where the film laid it as picked, and as every other loop where the film laid another or none', () => {
    mount()
    act(() => useUI.setState({ ...film, filmHover: laid('h_east') }))
    expect([lineColourOf('h_east'), lineColourOf('h_north')]).toEqual([markColour(), ownColour('h_north')])
    act(() => useUI.setState({ filmHover: laid('h_north') }))
    expect([lineColourOf('h_east'), lineColourOf('h_north')]).toEqual([ownColour('h_east'), markColour()])
    act(() => useUI.setState({ filmHover: null }))
    expect([lineColourOf('h_east'), lineColourOf('h_north')]).toEqual([ownColour('h_east'), ownColour('h_north')])
  })

  it('shows neither the loop that the person picked nor the one that their pointer lights', () => {
    mount()
    act(() => useUI.getState().pickHomeLoop('h_east'))
    light('h_north')
    act(() => useUI.setState({ ...film, filmHover: laid(null) }))
    expect([lineColourOf('h_east'), lineColourOf('h_north')]).toEqual([ownColour('h_east'), ownColour('h_north')])
    expect(useUI.getState().pickedHomeLoopId).toBe('h_east')
    light(null)
  })

  it('draws every loop as it is, and throws nothing, where the film laid a loop that the drawing does not hold', () => {
    mount()
    act(() => useUI.setState({ ...film, filmHover: laid('never-drawn') }))
    expect([lineColourOf('h_east'), lineColourOf('h_north')]).toEqual([ownColour('h_east'), ownColour('h_north')])
  })
})

const travellersOf = (sheaf: string) => group()?.getObjectByName(`home-loop-travellers:${sheaf}`) as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>

/** Where the tip of each small arrowhead stands that the scene draws on a loop right now, by its number among the loop's three. */
function travelling(id: string): Map<number, { x: number; y: number; z: number }> {
  const { sheaf, firstPiece } = standing().get(id) as LoopStanding
  const mesh = travellersOf(sheaf)
  const drawn = new Map<number, { x: number; y: number; z: number }>()
  if (!mesh.visible) return drawn
  const placed = new THREE.Matrix4()
  for (let k = 0; k < TRAVELLERS_ROOM; k++) {
    const instance = (firstPiece / PIECES_ROOM) * TRAVELLERS_ROOM + k
    if (instance >= mesh.count) continue
    mesh.getMatrixAt(instance, placed)
    if (new THREE.Vector3().setFromMatrixScale(placed).y > 0) drawn.set(k, { x: placed.elements[12], y: placed.elements[13], z: placed.elements[14] })
  }
  return drawn
}

/** How many small arrowheads the scene draws on all the loops right now. */
const travellers = (): number => [...standing().keys()].reduce((sum, id) => sum + travelling(id).size, 0)

/** One frame of the stage, this many seconds after the last. */
const after = (seconds: number): void => act(() => advance(store.getState().clock.elapsedTime + seconds))

/** Frames of the stage for this many seconds of watching, a tenth of a second each: a longer frame counts as a tenth. */
function watch(seconds: number): void {
  for (let frames = Math.round(seconds * 10); frames > 0; frames--) after(0.1)
}

/** Every number that the scene draws the loops at rest from: the pieces and the colours of each line, the matrices and the colours of its arrowheads. */
function atRest(): number[][] {
  return [...new Set([...standing().values()].map(({ sheaf }) => sheaf))].flatMap((sheaf) => {
    const { instanceStart, instanceColorStart } = (lineOf(sheaf) as THREE.Mesh).geometry.attributes
    const heads = headsOf(sheaf)
    return [(instanceStart as THREE.InterleavedBufferAttribute).data.array, (instanceColorStart as THREE.InterleavedBufferAttribute).data.array, heads.instanceMatrix.array, (heads.instanceColor as THREE.InstancedBufferAttribute).array, [heads.count]].map((numbers) => Array.from(numbers))
  })
}

/** The example of loops on a drawing that plays, in this interface, on the stage and at rest. */
function mountPlaying(app: 'basic' | 'factory'): void {
  useUI.getState().setAppMode(app)
  useDoc.getState().setDocument(loadSample('loops-play')!)
  mount()
  after(1 / 30)
}

const LOOPS = ['h_checks', 'h_ci', 'h_review', 'h_ticket', 'h_approver']

/** The loops of the drawing by their home, each home's in the order the drawing holds them: the first of a home begins its lap as it begins to play. */
function loopsByHome(): string[][] {
  const atHome = new Map<string, string[]>()
  for (const { id, home } of homeLoopsOf(useDoc.getState().doc)) atHome.set(home, [...(atHome.get(home) ?? []), id])
  return [...atHome.values()]
}

describe('the loops while it plays', () => {
  afterEach(() => {
    act(() => {
      useSim.getState().pause()
      useRun.getState().pause()
      useUI.setState({ exporting: false })
    })
    driveByMovie(false)
    dive.presence.clear()
    vi.unstubAllGlobals()
    useUI.getState().setAppMode('factory')
  })

  it('in the 3D view the travellers go out on the floor and back over the arch while it plays, and a turn of the view keeps them at their place of the lap', () => {
    mountPlaying('basic')
    const floors = new Map(LOOPS.map((id) => [id, Math.min(...piecesOf(id).filter((_, at) => at % 3 === 1))]))
    act(() => useUI.setState({ viewMode: '3d' }))
    act(() => useSim.getState().play())
    after(1 / 30)
    // Through six seconds every traveller lies on the floor or stands over it, and both are seen.
    let [lying, risen] = [0, 0]
    for (let step = 0; step < 60; step++) {
      after(0.1)
      for (const id of LOOPS) {
        for (const { y } of travelling(id).values()) {
          expect(y).toBeGreaterThanOrEqual(floors.get(id)!)
          if (y === floors.get(id)) lying++
          else risen++
        }
      }
    }
    expect(lying).toBeGreaterThan(LOOPS.length)
    expect(risen).toBeGreaterThan(LOOPS.length)
    // A frame that takes no time, either side of a turn of the view: it plays on, and a traveller that stood on an arch lies on the floor in the flat view, on the way back beside where the arch stands.
    watch(0.7)
    after(0)
    const arched = new Map(LOOPS.map((id) => [id, travelling(id)]))
    act(() => useUI.setState({ viewMode: '2d' }))
    after(0)
    expect(useSim.getState().playing).toBe(true)
    let both = 0
    for (const id of LOOPS) {
      for (const [k, flat] of travelling(id)) {
        const stood = arched.get(id)?.get(k)
        expect(flat.y).toBe(floors.get(id))
        if (!stood || stood.y === floors.get(id)) continue
        both++
      }
    }
    expect(both).toBeGreaterThan(0)
    // And back: they stand where they stood on the floor and on the arches.
    act(() => useUI.setState({ viewMode: '3d' }))
    after(0)
    expect(useSim.getState().playing).toBe(true)
    expect(new Map(LOOPS.map((id) => [id, travelling(id)]))).toEqual(arched)
  })

  it('while the data flow plays, three small arrowheads travel round each loop', () => {
    mountPlaying('basic')
    expect(travellers()).toBe(0)
    act(() => useSim.getState().play())
    expect(useSim.getState().playing).toBe(true)
    // The frame in which it begins: the first loop of every home is at the beginning of its lap, its first traveller under its home.
    after(1 / 30)
    for (const [id] of loopsByHome()) expect(travelling(id).has(0)).toBe(false)
    expect(travellers()).toBeGreaterThan(0)
    // Through the longest that a lap takes each of the three is seen on every loop, and a traveller is elsewhere a moment later.
    const seen = new Map(LOOPS.map((id) => [id, new Set<number>()]))
    let last = travelling('h_review').get(1)
    for (let step = 0; step < HOME_LOOP_TRAVEL.mostLap * 10; step++) {
      after(0.1)
      for (const id of LOOPS) for (const k of travelling(id).keys()) seen.get(id)?.add(k)
      const now = travelling('h_review').get(1)
      if (last && now) expect(Math.hypot(now.x - last.x, now.z - last.z)).toBeGreaterThan(1)
      last = now
    }
    expect([...seen].map(([id, ks]) => [id, [...ks].sort()])).toEqual(LOOPS.map((id) => [id, [0, 1, 2]]))
    expect(travellers()).toBeLessThanOrEqual(3 * LOOPS.length)
  })

  it('when it begins to play the loops of one home are a share of a lap apart, and after a turn of the view each is where it was', () => {
    mountPlaying('basic')
    act(() => useSim.getState().play())
    after(1 / 30)
    const laid = layoutHomeLoops(useDoc.getState().doc)
    const homes = loopsByHome()
    expect(homes.map((ids) => ids.length).sort()).toEqual([1, 4])
    /** How many travellers are drawn, each where its loop is this many seconds after it began behind by its place among the loops of its home. */
    const standApart = (seconds: number): number => {
      let seen = 0
      for (const ids of homes) {
        ids.forEach((id, place) => {
          const lap = seconds / lapSecondsOf(laid.get(id)!)
          for (const [k, tip] of travelling(id)) {
            const at = ringPoint(laid.get(id)!, Math.PI * (1 + 2 * (lap - place / (ids.length * TRAVELLERS_ROOM) + k / TRAVELLERS_ROOM)))
            expect(tip.x).toBeCloseTo(at.x, 2)
            expect(tip.z).toBeCloseTo(at.z, 2)
            seen++
          }
        })
      }
      return seen
    }
    // The frame in which it begins: the loops of one home are a share of a lap apart.
    expect(standApart(0)).toBeGreaterThan(LOOPS.length)
    // 1.2 seconds on each has gone on by the seconds of its own lap, a shorter loop further round.
    watch(1.2)
    expect(standApart(1.2)).toBeGreaterThan(LOOPS.length)
    const flat = new Map(LOOPS.map((id) => [id, travelling(id)]))
    act(() => useUI.setState({ viewMode: '3d' }))
    after(0)
    act(() => useUI.setState({ viewMode: '2d' }))
    after(0)
    expect(new Map(LOOPS.map((id) => [id, travelling(id)]))).toEqual(flat)
  })

  it('while it plays the travellers of a picked loop travel on in the colour of its mark', () => {
    mountPlaying('basic')
    act(() => useSim.getState().play())
    after(1 / 30)
    const colourOf = (id: string): number[] => {
      const { sheaf, firstPiece } = standing().get(id) as LoopStanding
      const first = (firstPiece / PIECES_ROOM) * TRAVELLERS_ROOM * 3
      return Array.from((travellersOf(sheaf).instanceColor as THREE.InstancedBufferAttribute).array.slice(first, first + 3))
    }
    expect(colourOf('h_review')).toEqual(ownColour('h_review'))
    act(() => useUI.getState().pickHomeLoop('h_review'))
    watch(1)
    expect(travelling('h_review').size).toBeGreaterThan(0)
    expect(colourOf('h_review')).toEqual(markColour())
    expect(colourOf('h_ci')).toEqual(ownColour('h_ci'))
  })

  it('while a run plays in AI factory they travel too, also while the run itself rests at a step', () => {
    mountPlaying('factory')
    expect(travellers()).toBe(0)
    act(() => useRun.getState().play())
    expect(useRun.getState().playing).toBe(true)
    after(1 / 30)
    // A sixth of the lap of the loop that is read: its first traveller is on its way out.
    const lap = lapSecondsOf(layoutHomeLoops(useDoc.getState().doc).get('h_checks')!)
    watch(lap / 6)
    // Nothing on this stage moves the run on: its time stands, and the travellers go by the watching.
    const time = useRun.getState().time
    const first = travelling('h_checks').get(0)
    watch(lap / 12)
    expect(useRun.getState().time).toBe(time)
    expect(travelling('h_checks').get(0)?.x).toBeGreaterThan((first as { x: number }).x + 1)
    act(() => useRun.getState().pause())
    after(1 / 30)
    expect(travellers()).toBe(0)
  })

  it('a step taken while it is paused moves no traveller', () => {
    mountPlaying('factory')
    act(() => useRun.getState().stepForward())
    after(1 / 30)
    watch(1)
    expect(useRun.getState().playing).toBe(false)
    expect(travellers()).toBe(0)
    // In Basic a burst sent while the data flow is paused moves packets, and the flow does not play.
    act(() => useUI.getState().setAppMode('basic'))
    act(() => useSim.getState().burst())
    after(1 / 30)
    watch(1)
    expect(useSim.getState().playing).toBe(false)
    expect(travellers()).toBe(0)
  })

  it('while some colours of the data flow are shown alone no traveller is drawn and the arrays are as at rest; with the line of the loops shown too they travel again, from their first places; in a picture they travel whatever is shown', () => {
    mountPlaying('basic')
    const rest = atRest()
    act(() => useSim.getState().play())
    after(1 / 30)
    watch(1.4)
    expect(travellers()).toBeGreaterThan(0)
    act(() => showOnly('#9178ff'))
    after(1 / 30)
    expect(travellers()).toBe(0)
    for (const id of LOOPS) expect(travellersOf((standing().get(id) as LoopStanding).sheaf).visible).toBe(false)
    expect(atRest()).toEqual(rest)
    watch(1)
    expect(travellers()).toBe(0)
    // The loops added to what is shown: they begin anew, the first traveller of the first loop of every home under its home.
    act(() => addOrTake(THE_LOOPS))
    after(1 / 30)
    for (const [id] of loopsByHome()) expect(travelling(id).has(0)).toBe(false)
    watch(1.4)
    expect(travellers()).toBeGreaterThan(0)
    act(() => addOrTake(THE_LOOPS))
    after(1 / 30)
    expect(travellers()).toBe(0)
    act(() => useUI.setState({ exporting: true }))
    after(1 / 30)
    watch(1.4)
    expect(travellers()).toBeGreaterThan(0)
    act(() => showAll())
  })

  it('when it pauses, the next frame draws no traveller and the arrays are as before it played', () => {
    mountPlaying('basic')
    const rest = atRest()
    act(() => useSim.getState().play())
    after(1 / 30)
    watch(1.4)
    expect(travellers()).toBeGreaterThan(0)
    act(() => useSim.getState().pause())
    after(1 / 30)
    expect(travellers()).toBe(0)
    for (const id of LOOPS) expect(travellersOf((standing().get(id) as LoopStanding).sheaf).visible).toBe(false)
    expect(atRest()).toEqual(rest)
    // Played again, it begins anew: the first traveller of the first loop of every home is under its home again.
    act(() => useSim.getState().play())
    after(1 / 30)
    for (const [id] of loopsByHome()) expect(travelling(id).has(0)).toBe(false)
  })

  it('the frame in which a run ends draws no traveller', () => {
    // What moves a run on does so ahead of everything else of a frame, and may end the run inside it.
    let ends = false
    function EndsTheRun() {
      useFrame(() => {
        if (ends) useRun.setState({ playing: false })
      }, -2)
      return null
    }
    useUI.getState().setAppMode('factory')
    useDoc.getState().setDocument(loadSample('loops-play')!)
    act(() => {
      store = root.render(
        <>
          <EndsTheRun />
          <HomeLoopsView />
        </>,
      )
    })
    act(() => useRun.getState().play())
    after(1 / 30)
    watch(1)
    expect(travellers()).toBeGreaterThan(0)
    ends = true
    after(1 / 30)
    expect(useRun.getState().playing).toBe(false)
    expect(travellers()).toBe(0)
  })

  it('with less motion asked for no traveller is drawn; while a picture is made or a movie drives they are', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion') }))
    for (const app of ['basic', 'factory'] as const) {
      mountPlaying(app)
      act(() => (app === 'basic' ? useSim : useRun).getState().play())
      after(1 / 30)
      watch(1)
      expect(travellers()).toBe(0)
      // A picture or a clip that is being made is not watched: it moves as always, from the beginning of a lap.
      act(() => useUI.setState({ exporting: true }))
      after(1 / 30)
      watch(1)
      expect(travellers()).toBeGreaterThan(0)
      act(() => useUI.setState({ exporting: false }))
      after(1 / 30)
      expect(travellers()).toBe(0)
      // A movie that drives was chosen to be played.
      driveByMovie(true)
      after(1 / 30)
      watch(1)
      expect(travellers()).toBeGreaterThan(0)
      driveByMovie(false)
      act(() => (app === 'basic' ? useSim : useRun).getState().pause())
      act(() => root.unmount())
      root = createRoot(document.createElement('canvas'))
      void root.configure({ gl: store.getState().gl, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } })
    }
  })

  it('a faint loop has faint travellers, and a loop on a layer not yet shown has none', () => {
    useUI.getState().setAppMode('basic')
    const sample = loadSample('loops-play')!
    const upper = createLayer('Upper', 1, 'l_upper')
    useDoc.getState().setDocument({ ...sample, layers: [...sample.layers, upper], nodes: { ...sample.nodes, n_ticket: { ...sample.nodes.n_ticket, layerId: upper.id } } })
    mount()
    act(() => useSim.getState().play())
    after(1 / 30)
    watch(1)
    const [ground, up] = ['h_review', 'h_ticket'].map((id) => travellersOf((standing().get(id) as LoopStanding).sheaf))
    const faint = (mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>) => (mesh.material.transparent ? mesh.material.blendAlpha : 1)
    expect([ground.visible, up.visible, faint(ground), faint(up)]).toEqual([true, true, 1, 1])
    expect(travelling('h_ticket').size).toBeGreaterThan(0)
    // The ground layer alone in focus: what travels on the loop that ends on the upper layer is as faint as its loop.
    act(() => useUI.setState({ focusLayerIds: [useDoc.getState().doc.groundLayerId] }))
    after(0.1)
    expect([faint(ground), faint(up)]).toEqual([1, DIMMED_OPACITY])
    expect(faint(headsOf((standing().get('h_ticket') as LoopStanding).sheaf))).toBe(DIMMED_OPACITY)
    // The upper layer is not shown yet: its loop is not drawn and nothing travels on it.
    dive.presence.set(upper.id, 0)
    after(0.1)
    expect([ground.visible, up.visible]).toEqual([true, false])
    expect(travelling('h_ticket').size).toBe(0)
    expect(travelling('h_review').size).toBeGreaterThan(0)
  })

  it('far out a traveller is grown back from its tip to nine pixels, the least of an arrowhead that stands on a connector\'s line', () => {
    mountPlaying('basic')
    act(() => useSim.getState().play())
    after(1 / 30)
    watch(1.2)
    const sized = () => {
      const { sheaf, firstPiece } = standing().get('h_review') as LoopStanding
      const placed = new THREE.Matrix4()
      // Its second traveller: the first is under its home now.
      travellersOf(sheaf).getMatrixAt((firstPiece / PIECES_ROOM) * TRAVELLERS_ROOM + 1, placed)
      return new THREE.Vector3().setFromMatrixScale(placed).y
    }
    expect(sized()).toBeCloseTo(9, 5)
    // A tenth of the zoom: a pixel covers ten units of the diagram.
    act(() => {
      const { camera } = store.getState()
      camera.zoom = 0.1
      camera.updateProjectionMatrix()
    })
    after(0)
    expect(sized()).toBeCloseTo(HEAD_IN_FLIGHT_PX * 10, 4)
  })

  /** Looks at the middle of the drawing from this far east of it and this high, far out. */
  const lookFrom = (camera: THREE.OrthographicCamera | THREE.PerspectiveCamera, east: number, high: number): void => {
    act(() => {
      camera.position.set(east, high, 0)
      camera.lookAt(0, 0, 0)
      camera.updateMatrixWorld()
      store.setState({ camera })
    })
    after(0)
  }

  it('in the 3D view a traveller that runs away from the eye is seen nine pixels long, with a lens and without, one that points at the eye is lengthened three times and no more, and one whose line ends close behind it is shorter', () => {
    mountPlaying('basic')
    act(() => useSim.getState().play())
    after(1 / 30)
    watch(1.2)
    const { size } = store.getState()
    /** Every traveller that is drawn as long as the rule of the least says: how many pixels long it is seen, and how many times nine pixels across the line of sight it is long. `held` counts those that their line holds shorter. */
    const drawn = (): { seen: number; stretched: number }[] & { held: number } => {
      const { camera } = store.getState()
      const all = Object.assign([] as { seen: number; stretched: number }[], { held: 0 })
      const placed = new THREE.Matrix4()
      const onScreen = (point: THREE.Vector3) => point.project(camera).multiply(new THREE.Vector3(size.width / 2, size.height / 2, 0))
      for (const sheaf of new Set([...standing().values()].map((loop) => loop.sheaf))) {
        const mesh = travellersOf(sheaf)
        for (let instance = 0; instance < mesh.count; instance++) {
          mesh.getMatrixAt(instance, placed)
          const tip = new THREE.Vector3().setFromMatrixPosition(placed)
          const along = new THREE.Vector3().setFromMatrixColumn(placed, 1)
          if (along.length() === 0) continue
          const pixel = worldPerPixel(camera, size.height, tip)
          const whole = leastLengthSeen(tip, along.clone().normalize(), HEAD_IN_FLIGHT_PX, pixel, camera, size)
          // One that its line holds shorter is still its own size at the least.
          if (along.length() < whole * 0.9999) {
            expect(along.length()).toBeGreaterThan(8.999)
            all.held++
            continue
          }
          all.push({ seen: onScreen(tip.clone()).distanceTo(onScreen(tip.clone().sub(along))), stretched: along.length() / (HEAD_IN_FLIGHT_PX * pixel) })
        }
      }
      return all
    }
    const flat = store.getState().camera as THREE.OrthographicCamera
    flat.zoom = 0.2
    flat.updateProjectionMatrix()
    const lens = new THREE.PerspectiveCamera(50, size.width / size.height, 10, 100000)
    for (const [camera, tolerance] of [[flat, 0.01], [lens, 1]] as const) {
      // From 37 degrees above: one that runs away from the eye is lengthened and seen nine pixels long, as every other is.
      lookFrom(camera, 4000, 3000)
      const above = drawn()
      expect(above.length).toBeGreaterThan(5)
      expect(above.length).toBeGreaterThan(above.held)
      for (const { seen } of above) expect(Math.abs(seen - HEAD_IN_FLIGHT_PX)).toBeLessThan(tolerance)
      expect(Math.max(...above.map(({ stretched }) => stretched))).toBeGreaterThan(1.3)
      // From low: one that points nearly at the eye is three times as long as one that lies across, and no longer.
      lookFrom(camera, 5000, 400)
      const low = drawn()
      for (const { seen, stretched } of low) {
        expect(stretched).toBeLessThan(3.0001)
        if (stretched < 2.999) expect(Math.abs(seen - HEAD_IN_FLIGHT_PX)).toBeLessThan(tolerance)
        else expect(seen).toBeLessThan(HEAD_IN_FLIGHT_PX + tolerance)
      }
      expect(Math.max(...low.map(({ stretched }) => stretched))).toBeCloseTo(3, 3)
    }
  })

  it('in the 3D view a traveller whose own length is under nine pixels is drawn no wider than 0.88 of nine pixels across the line of sight, from low, from above and along a loop, with a lens and without', () => {
    mountPlaying('basic')
    act(() => useSim.getState().play())
    after(1 / 30)
    watch(1.2)
    const { size } = store.getState()
    /** Of every traveller that is drawn: how many pixels across the line of sight it is wide, long and thick. */
    const drawn = (): number[][] => {
      const { camera } = store.getState()
      const all: number[][] = []
      const placed = new THREE.Matrix4()
      for (const sheaf of new Set([...standing().values()].map((loop) => loop.sheaf))) {
        const mesh = travellersOf(sheaf)
        for (let instance = 0; instance < mesh.count; instance++) {
          mesh.getMatrixAt(instance, placed)
          const sides = new THREE.Vector3().setFromMatrixScale(placed)
          if (sides.y === 0) continue
          all.push(sides.divideScalar(worldPerPixel(camera, size.height, new THREE.Vector3().setFromMatrixPosition(placed))).toArray())
        }
      }
      return all
    }
    const flat = store.getState().camera as THREE.OrthographicCamera
    flat.zoom = 0.2
    flat.updateProjectionMatrix()
    const lens = new THREE.PerspectiveCamera(50, size.width / size.height, 10, 100000)
    for (const camera of [flat, lens]) {
      // From 37 degrees above, from low, and nearly level along the loops that run east.
      for (const [east, high] of [[4000, 3000], [5000, 400], [6000, 60]]) {
        lookFrom(camera, east, high)
        const all = drawn()
        expect(all.length).toBeGreaterThan(5)
        for (const [wide, , thick] of all) {
          expect(wide).toBeLessThan(0.88 * HEAD_IN_FLIGHT_PX + 0.01)
          expect(thick).toBeLessThan(wide + 0.01)
        }
        // Some are lengthened for the eye: longer than nine pixels across the line of sight, and no wider for it.
        expect(Math.max(...all.map(([, long]) => long))).toBeGreaterThan(1.3 * HEAD_IN_FLIGHT_PX)
      }
    }
  })

  it.each([
    ['2d', { meshes: 36, materials: 36, geometries: 13 }],
    ['3d', { meshes: 48, materials: 48, geometries: 25 }],
  ] as const)('while it plays in the %s view, 2,000 loops are drawn by as many meshes, materials and geometries as twenty-four, and by no more than that view holds at rest', (viewMode, atRest) => {
    useUI.getState().setAppMode('basic')
    act(() => {
      useUI.setState({ viewMode })
      useDoc.getState().setDocument(homeWithMany(24))
    })
    mount()
    expect(count()).toEqual(atRest)
    // Such a drawing has no connector and Play declines on it: the fact that it plays is laid here.
    act(() => useSim.setState({ playing: true }))
    after(1 / 30)
    watch(1)
    expect(count()).toEqual(atRest)
    expect(travellers()).toBeGreaterThan(24)
    // A drawing that is laid anew stops what played.
    act(() => useDoc.getState().setDocument(homeWithMany(LIMITS.loops)))
    act(() => useSim.setState({ playing: true }))
    after(1 / 30)
    watch(1)
    expect(travellers()).toBeGreaterThan(LIMITS.loops)
    expect(count()).toEqual(atRest)
    act(() => useSim.setState({ playing: false }))
  })

  it('playing changes nothing of the document, and Undo has no step for it', () => {
    for (const app of ['basic', 'factory'] as const) {
      mountPlaying(app)
      const { doc, past } = useDoc.getState()
      const kept = JSON.stringify(doc)
      act(() => (app === 'basic' ? useSim : useRun).getState().play())
      after(1 / 30)
      for (let step = 0; step < 30; step++) after(0.1)
      expect(travellers()).toBeGreaterThan(0)
      act(() => (app === 'basic' ? useSim : useRun).getState().pause())
      after(1 / 30)
      expect(useDoc.getState().doc).toBe(doc)
      expect(JSON.stringify(useDoc.getState().doc)).toBe(kept)
      expect(useDoc.getState().past).toBe(past)
      act(() => root.unmount())
      root = createRoot(document.createElement('canvas'))
      void root.configure({ gl: store.getState().gl, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } })
    }
  })
})

describe('a loop that the film of a recording laid as lit', () => {
  const film = { exporting: true, filmShowsHover: true }
  const laid = (litLoopId: string, loopId: string | null = null) => ({ nodeId: null, edgeId: null, loopId, litLoopId })
  const ALL = ['h_east', 'h_north', 'h_southwest']
  afterEach(() => act(() => useUI.setState({ exporting: false, filmShowsTools: false, filmShowsHover: false, filmHover: null, presenting: false })))

  it('is written in the hover colour, that loop alone of three, and is as every loop again where the film lays an entry without it', () => {
    mount()
    act(() => useUI.setState({ ...film, filmHover: laid('h_north') }))
    expect(ALL.map(lineColourOf)).toEqual([ownColour('h_east'), lightColour(), ownColour('h_southwest')])
    expect(ALL.filter((id) => String(lineColourOf(id)) !== String(ownColour(id)))).toHaveLength(1)
    act(() => useUI.setState({ filmHover: { nodeId: null, edgeId: null, loopId: null } }))
    expect(ALL.map(lineColourOf)).toEqual(ALL.map(ownColour))
  })

  it('is drawn as picked where the film laid the same loop as picked, and beside the picked one where it laid another', () => {
    mount()
    act(() => useUI.setState({ ...film, filmShowsTools: true, filmHover: laid('h_east', 'h_east') }))
    expect(ALL.map(lineColourOf)).toEqual([markColour(), ownColour('h_north'), ownColour('h_southwest')])
    act(() => useUI.setState({ filmHover: laid('h_north', 'h_east') }))
    expect(ALL.map(lineColourOf)).toEqual([markColour(), lightColour(), ownColour('h_southwest')])
  })

  it('lays out nothing anew, makes no mesh and no material, and writes nothing into the store of the person: 0 writes', () => {
    mount()
    const laidOut = vi.mocked(layoutHomeLoops).mock.calls.length
    const before = held()
    let writes = 0
    const unheard = useVisuals.subscribe(() => void (writes += 1))
    act(() => useUI.setState({ ...film, filmHover: laid('h_east') }))
    unheard()
    const after = held()
    expect(lineColourOf('h_east')).toEqual(lightColour())
    expect(layoutHomeLoops).toHaveBeenCalledTimes(laidOut)
    expect(after.meshes).toBe(before.meshes)
    expect([...after.materials].every((material) => before.materials.has(material))).toBe(true)
    expect([...after.geometries].every((geometry) => before.geometries.has(geometry))).toBe(true)
    expect([writes, useVisuals.getState().litHomeLoopId]).toEqual([0, null])
  })

  it('draws every loop as it is, and throws nothing, where the laid lit loop is one that the drawing does not hold', () => {
    mount()
    act(() => useUI.setState({ ...film, filmHover: laid('never-drawn') }))
    expect(ALL.map(lineColourOf)).toEqual(ALL.map(ownColour))
  })

  it('is as every loop in front of a room and in a capture that did not ask', () => {
    mount()
    act(() => useUI.setState({ ...film, filmHover: laid('h_east'), presenting: true }))
    expect(lineColourOf('h_east')).toEqual(ownColour('h_east'))
    act(() => useUI.setState({ presenting: false, filmShowsHover: false }))
    expect(lineColourOf('h_east')).toEqual(ownColour('h_east'))
  })

  it('is lit and not picked in the film that shows the hover alone, and picked and not lit in the one that shows the tools alone', () => {
    mount()
    act(() => useUI.setState({ ...film, filmHover: laid('h_north', 'h_east') }))
    expect(ALL.map(lineColourOf)).toEqual([ownColour('h_east'), lightColour(), ownColour('h_southwest')])
    act(() => useUI.setState({ filmShowsHover: false, filmShowsTools: true }))
    expect(ALL.map(lineColourOf)).toEqual([markColour(), ownColour('h_north'), ownColour('h_southwest')])
  })
})
