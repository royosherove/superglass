// @vitest-environment jsdom
import { useThree } from '@react-three/fiber'
import type { RootState } from '@react-three/fiber'
import { act, useEffect } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../../../model/defaults'
import type { ArchDocument, Selection } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { InteractionLayer } from '../../InteractionLayer'
import { mountOnStage } from '../../layerCarry/testing'
import type { TestStage } from '../../layerCarry/testing'
import { dotHover, dotPointerDown } from '../controller'
import { DOT_SIDES } from '../dots'
import { useVisuals } from '../visuals'
import { placeDot } from './dotPlacement'
import { sayHeldBack } from './dotsHeldBack'
import { RENDER_ORDER } from './screen'

/**
 * The connection dots in the film of a recording that asked to show the tools of the canvas: the real dots in a
 * react-three-fiber scene with no graphics card behind it, mounted where the stage mounts them
 * (scene/InteractionLayer.tsx). The pictures of a film are stood in for by laying what the film lays (the tick,
 * the selection and the hover of the picture) straight into the store. The layer's other visuals are left out.
 */
vi.mock('../../handles/Handles', () => ({ Handles: () => null }))
/** The controller is not attached to this stage; what a dot would tell it is counted. */
vi.mock('../controller', async (original) => ({
  ...(await original<typeof import('../controller')>()),
  attachInteraction: () => () => {},
  dotHover: vi.fn(),
  dotPointerDown: vi.fn(),
}))
vi.mock('./AlignmentGuides', () => ({ AlignmentGuides: () => null }))
vi.mock('./ConnectionPreview', () => ({ ConnectionPreview: () => null }))
vi.mock('./DropSpot', () => ({ DropSpot: () => null }))
vi.mock('./EndHint', () => ({ EndHint: () => null }))
vi.mock('./HomeLoopDraft', () => ({ HomeLoopDraft: () => null }))
vi.mock('./HomeRing', () => ({ HomeRings: () => null }))
vi.mock('./PlacementGhost', () => ({ PlacementGhost: () => null }))
vi.mock('./useCameraWatch', () => ({ useCameraWatch: () => {} }))
vi.mock('./useStageCursor', () => ({ useStageCursor: () => {} }))
vi.mock('../../layerCarry/CarryPlate', () => ({ CarryPlate: () => null }))
vi.mock('../../dropInto/DropIntoPlate', () => ({ DropIntoPlate: () => null }))
vi.mock('../../layerRaise/DragCard', () => ({ DragCard: () => null }))
/** The places of a wall stand under the dots of a person at work: they are counted by their mounts. */
const walls = vi.hoisted(() => ({ mounted: 0 }))
vi.mock('./WallMarks', () => ({
  WallMarks: () => {
    walls.mounted += 1
    return null
  },
}))
/** What a dot says to the status line is counted where it says it. */
vi.mock('./dotsHeldBack', async (original) => {
  const real = await original<typeof import('./dotsHeldBack')>()
  return { ...real, sayHeldBack: vi.fn(real.sayHeldBack) }
})

let stage: TestStage
const eye: { get: (() => RootState) | null } = { get: null }
const three = (): RootState => eye.get!()

/** Hands the rows the camera and the size of the stage that the dots are placed for. */
function Eye() {
  const get = useThree((s) => s.get)
  useEffect(() => {
    eye.get = get
  }, [get])
  return null
}

const AT_WORK = { exporting: false, filmShowsTools: false, filmShowsHover: false, filmSelection: null, filmHover: null }
const NOTHING: Selection = { nodeIds: [], edgeIds: [] }

/** A brewery: a kettle and a fermenter that take connections, a bottler that is locked and a tap on a loft that is hidden. */
function brewery(): ArchDocument {
  const doc = createDocument('Brewery')
  const layerId = doc.layers[0].id
  doc.nodes.kettle = createNode({ id: 'kettle', layerId, kind: 'box', x: -160, z: 40 })
  doc.nodes.fermenter = createNode({ id: 'fermenter', layerId, kind: 'box', x: 220, z: -70 })
  doc.nodes.bottler = { ...createNode({ id: 'bottler', layerId, kind: 'box', x: 60, z: 260 }), locked: true }
  doc.layers.push({ ...createLayer('Loft', 1, 'loft'), visible: false })
  doc.nodes.tap = createNode({ id: 'tap', layerId: 'loft', kind: 'box', x: -300, z: -200 })
  return doc
}

/** The film lays these for the picture that it draws: the shapes selected and the shape under the pointer. */
function laid(nodeIds: string[], hovered: string | null = null, tick = true): void {
  act(() =>
    useUI.setState({
      exporting: true,
      filmShowsTools: tick,
      filmSelection: { nodeIds, edgeIds: [] },
      filmHover: hovered ? { nodeId: hovered, edgeId: null, loopId: null } : null,
    }),
  )
  stage.frame()
}
/** The person selects this shape alone at work. */
function person(nodeId: string): void {
  act(() => useUI.setState({ ...AT_WORK, selection: { nodeIds: [nodeId], edgeIds: [] } }))
  stage.frame()
}

/** The discs of the dots that the scene holds, in the order in which they were mounted. */
function discs(): THREE.Mesh[] {
  const found: THREE.Mesh[] = []
  stage.scene().traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o.renderOrder === RENDER_ORDER.dot) found.push(o as THREE.Mesh)
  })
  return found
}
const drawn = (): THREE.Mesh[] => discs().filter((disc) => disc.parent?.visible)
const larger = (): number => discs().filter((disc) => disc.scale.x !== 1).length

/** How many dots a ray of the camera through the middle of the first disc finds. */
function found(): number {
  const { camera } = three()
  const [disc] = discs()
  if (!disc) return 0
  const along = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion)
  const raycaster = new THREE.Raycaster(disc.parent!.position.clone().addScaledVector(along, -500), along)
  raycaster.camera = camera
  return raycaster.intersectObjects(stage.scene().children, true).length
}

/** The camera stands at picture `i` of sixty of one whole round and looks at the middle of the stage from a slant. */
function roundAt(i: number): void {
  const { camera } = three()
  const turn = (i * 6 * Math.PI) / 180
  camera.position.set(900 * Math.sin(turn), 700, 900 * Math.cos(turn))
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
}

beforeEach(() => {
  useDoc.getState().setDocument(brewery())
  useUI.setState({ ...AT_WORK, viewMode: '3d', tool: 'select', gesture: null, diagramTransition: null, selection: NOTHING, shownNodeIds: null, focusLayerIds: [], presenting: false })
  useVisuals.setState({ dotHostId: null, hotDot: null, carriedTo: null })
  stage = mountOnStage(
    <>
      <InteractionLayer />
      <Eye />
    </>,
  )
  roundAt(7)
  walls.mounted = 0
  vi.mocked(sayHeldBack).mockClear()
  vi.mocked(dotHover).mockClear()
  vi.mocked(dotPointerDown).mockClear()
})

afterEach(() => {
  stage.unmount()
  useUI.setState({ ...AT_WORK, viewMode: '2d', selection: NOTHING })
  useVisuals.setState({ dotHostId: null, hotDot: null, carriedTo: null })
})

describe('the connection dots in the film of a recording that asked to show the tools', () => {
  it.each(['2d', '3d'] as const)('one laid selected shape has its four dots in the %s view', (viewMode) => {
    act(() => useUI.setState({ viewMode }))
    laid(['kettle'])
    expect(drawn().length).toBe(4)
  })

  it('a laid shape under the pointer has its four, the same shape laid as both has four, and two laid selected shapes have none', () => {
    laid([], 'fermenter')
    expect(drawn().length).toBe(4)
    laid(['fermenter'], 'fermenter')
    expect(discs().length).toBe(4)
    laid(['kettle'], 'fermenter')
    expect(discs().length).toBe(8)
    laid(['kettle', 'fermenter'])
    expect(discs().length).toBe(0)
  })

  it('a locked shape, a shape on a hidden layer and a shape that the drawing does not hold have none', () => {
    const counts = ['bottler', 'tap', 'cask'].flatMap((id) => {
      laid([id])
      const selected = discs().length
      laid([], id)
      return [selected, discs().length]
    })
    expect(counts).toEqual([0, 0, 0, 0, 0, 0])
  })

  it('shows the same four at rest, none larger and no places of a wall, while the person has a dot lit, a host and a carried end', () => {
    person('kettle')
    act(() => useVisuals.setState({ hotDot: { nodeId: 'kettle', side: 'e' } }))
    expect([discs().length, larger()]).toEqual([4, 1])
    expect(walls.mounted).toBeGreaterThan(0)
    walls.mounted = 0
    act(() => useVisuals.setState({ dotHostId: 'fermenter', carriedTo: { nodeId: 'fermenter', dot: 'w' } }))
    act(() => useUI.setState({ tool: 'connect' }))
    laid(['kettle'])
    walls.mounted = 0
    stage.frame()
    expect([discs().length, drawn().length, larger()]).toEqual([4, 4, 0])
    expect(discs().every((disc) => disc.parent?.parent === discs()[0].parent?.parent)).toBe(true)
    expect(walls.mounted).toBe(0)
  })

  it('takes no pointer: a ray onto a dot finds it at work and none in the film', () => {
    person('kettle')
    expect(found()).toBe(1)
    laid(['kettle'])
    expect(discs().length).toBe(4)
    expect(found()).toBe(0)
  })

  it('over sixty pictures of one whole round of the camera each dot stands where its placing gives it for the camera of that picture, mounted once, and nothing of the person is written', () => {
    laid(['kettle'], 'fermenter')
    const mounted = new Set<string>()
    let writes = 0
    const stops = [useVisuals.subscribe(() => void (writes += 1)), useUI.subscribe((now, before) => void (writes += now.selection === before.selection ? 0 : 1))]
    vi.mocked(sayHeldBack).mockClear()
    let late = 0
    for (let i = 0; i < 60; i++) {
      roundAt(i)
      stage.frame()
      const { camera, size } = three()
      const doc = useDoc.getState().doc
      const places = ['fermenter', 'kettle'].flatMap((id) => DOT_SIDES.map((side) => ({ id, side })))
      const all = discs()
      expect(all.length).toBe(places.length)
      places.forEach(({ id, side }, at) => {
        const group = all[at].parent!
        mounted.add(group.uuid)
        const place = new THREE.Vector3()
        const scale = placeDot(doc, doc.nodes[id], side, camera, size, place)
        if (group.position.distanceTo(place) > 1e-9 || group.scale.x !== scale) late += 1
      })
    }
    for (const stop of stops) stop()
    expect(late).toBe(0)
    expect(mounted.size).toBe(8)
    expect([writes, vi.mocked(sayHeldBack).mock.calls.length, vi.mocked(dotHover).mock.calls.length, vi.mocked(dotPointerDown).mock.calls.length]).toEqual([0, 0, 0, 0])
  })

  it('they stand round the shape under the pointer whether or not the film shows the hover too, and a film that shows the hover alone has none', () => {
    laid([], 'fermenter')
    expect(drawn().length).toBe(4)
    act(() => useUI.setState({ filmShowsHover: true }))
    stage.frame()
    expect(drawn().length).toBe(4)
    laid([], 'fermenter', false)
    expect(discs().length).toBe(0)
  })

  it('a film without the tick and every other capture mount none', () => {
    laid(['kettle'], 'fermenter', false)
    expect(discs().length).toBe(0)
    person('kettle')
    expect(discs().length).toBe(4)
    act(() => useUI.setState({ exporting: true }))
    stage.frame()
    expect(discs().length).toBe(0)
  })
})
