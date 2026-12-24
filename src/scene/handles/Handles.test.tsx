// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { settledInto, chain } from '../../geometry/testing/sankeys'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { group } from '../../model/group'
import { putHomeLoop } from '../../model/homeLoop'
import { thereIn } from '../../model/phases'
import type { ArchDocument } from '../../model/types'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixtureTurned } from '../../model/phasesFixture'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { BAND_BOW } from './bandBow'
import { Handles } from './Handles'
import { FRAME, IDLE, useHandleState } from './handleStore'
import { refreshHoverSoon } from './hover'
import { visibleHandles } from './registry'

/**
 * The handles of a selection ask the scene to look again where the pointer rests whenever something other than
 * the pointer may have moved a handle under it or away from it. The real handles in a react-three-fiber scene
 * with no graphics card behind it; the look itself (hover.ts) is stood in for and counted.
 */
vi.mock('./hover', async (original) => ({ ...(await original<typeof import('./hover')>()), refreshHoverSoon: vi.fn() }))
/** The plates that the handles draw, by what each is handed: a plate itself needs a page to stand on. */
const plates = vi.hoisted(() => ({ drawn: [] as Array<{ text: string; place?: string }> }))
vi.mock('./Readout', () => ({
  Readout: (props: { text: string; place?: string }) => {
    plates.drawn.push(props)
    return null
  },
}))

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

const state = (): RootState => store.getState()
const looks = () => vi.mocked(refreshHoverSoon).mock.calls.length

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

/** One box, selected, with its handles drawn and at rest: whatever they asked for while they appeared is forgotten. */
function open(): void {
  const doc = createDocument('Test')
  doc.nodes.a = createNode({ id: 'a', layerId: doc.layers[0].id, kind: 'box', x: 0, z: 0 })
  useDoc.getState().setDocument(doc)
  useUI.setState({ selection: { nodeIds: ['a'], edgeIds: [] } })
  act(() => {
    store = root.render(<Handles />)
  })
  bridge.store = store
  frame()
  frame()
  vi.mocked(refreshHoverSoon).mockClear()
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  useUI.setState({ viewMode: '2d', tool: 'select', editing: null, gesture: null, exporting: false, diagramTransition: null })
  useHandleState.setState({ ...IDLE })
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
  bridge.store = null
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the handles while the camera travels under a pointer at rest', () => {
  it('ask the scene to look again after every frame in which the camera stands otherwise than in the frame before, and after no other', () => {
    open()
    frame()
    frame()
    expect(looks()).toBe(0)

    // A view on its way: each of its frames asks once, and the frames after it has come to rest ask no more.
    for (let step = 1; step <= 3; step++) {
      state().camera.position.x += 10
      frame()
      expect(looks()).toBe(step)
    }
    frame()
    frame()
    expect(looks()).toBe(3)
  })

  it('ask it after a frame in which the view has come nearer too: its lens has changed', () => {
    open()
    const camera = state().camera as THREE.OrthographicCamera
    camera.zoom = 2
    camera.updateProjectionMatrix()
    frame()
    expect(looks()).toBe(1)
    frame()
    expect(looks()).toBe(1)
  })

  it('never while a handle is pressed: that press is the pointer\'s own', () => {
    open()
    useHandleState.setState({ pressed: 'resize:ne' })
    state().camera.position.x += 10
    frame()
    expect(looks()).toBe(0)
  })

  it('never while no handle is on the stage', () => {
    open()
    act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: [] } }))
    frame()
    vi.mocked(refreshHoverSoon).mockClear()
    state().camera.position.x += 10
    frame()
    expect(looks()).toBe(0)
  })
})

describe('the handles of the picked loop', () => {
  /** Two boxes with a loop from the first to the second, the loop picked, and the handles drawn. */
  function openLoop(change: (doc: ReturnType<typeof createDocument>) => void = () => {}): void {
    const doc = createDocument('Test')
    doc.nodes.a = createNode({ id: 'a', layerId: doc.layers[0].id, kind: 'box', x: -200, z: 0 })
    doc.nodes.b = createNode({ id: 'b', layerId: doc.layers[0].id, kind: 'box', x: 200, z: 0 })
    putHomeLoop(doc, { id: 'h1', home: 'a', end: 'b', color: '#41e0ff' })
    change(doc)
    useDoc.getState().setDocument(doc)
    useUI.getState().pickHomeLoop('h1')
    act(() => {
      store = root.render(<Handles />)
    })
    bridge.store = store
    frame()
    frame()
  }
  const onStage = (): string[] => visibleHandles().map(({ entry }) => entry.id).sort()
  /** The handles of a picked loop in the flat view: the round one on each end and the square outside each arch. */
  const OF_A_LOOP = ['loopEnd:end', 'loopEnd:home', 'loopWidth:back', 'loopWidth:out']

  afterEach(() => useUI.setState({ pickedHomeLoopId: null, presenting: false, viewMode: '2d' }))

  it('a picked loop has a handle on each of its two ends, and they go with the pick', () => {
    openLoop()
    expect(onStage()).toEqual(OF_A_LOOP)
    act(() => useUI.getState().pickHomeLoop(null))
    frame()
    expect(onStage()).toEqual([])
  })

  it('the plate of the square under the pointer stands over it on the right, and on the left where a line of another loop lies under it there', () => {
    const rests = (): { text: string; place?: string } | undefined => {
      act(() => useHandleState.setState({ hovered: 'loopWidth:out' }))
      frame()
      return plates.drawn.at(-1)
    }
    openLoop()
    expect(rests()).toMatchObject({ text: expect.stringMatching(/^Width \d+\. /), place: 'above' })
    act(() => useHandleState.setState({ ...IDLE }))
    openLoop((doc) => {
      doc.nodes.c = createNode({ id: 'c', layerId: doc.layers[0].id, kind: 'box', x: 100, z: -190 })
      doc.nodes.d = createNode({ id: 'd', layerId: doc.layers[0].id, kind: 'box', x: 400, z: -190 })
      putHomeLoop(doc, { id: 'h2', home: 'c', end: 'd', color: '#41e0ff' })
    })
    expect(rests()).toMatchObject({ text: expect.stringMatching(/^Width \d+\. /), place: 'aboveLeft' })
  })

  it('a loop that passes a shape on one trip has the square of its other side alone, and one that passes a shape on each trip has none', () => {
    const passes = (out: string[], back: string[]) => (doc: ReturnType<typeof createDocument>) => {
      doc.nodes.m = createNode({ id: 'm', layerId: doc.layers[0].id, kind: 'box', x: -110, z: -150, size: { width: 20, depth: 20 } })
      doc.nodes.s = createNode({ id: 's', layerId: doc.layers[0].id, kind: 'box', x: 110, z: 150, size: { width: 20, depth: 20 } })
      putHomeLoop(doc, { id: 'h1', home: 'a', end: 'b', color: '#41e0ff', out, ...(back.length > 0 && { back }) })
    }
    openLoop(passes(['m'], []))
    expect(onStage()).toEqual(['loopEnd:end', 'loopEnd:home', 'loopWidth:back'])
    act(() => useUI.getState().pickHomeLoop(null))
    openLoop(passes(['m'], ['s']))
    expect(onStage()).toEqual(['loopEnd:end', 'loopEnd:home'])
  })

  it('in the 3D view it has its two round handles and no square', () => {
    openLoop()
    act(() => useUI.setState({ viewMode: '3d' }))
    frame()
    expect(onStage()).toEqual(['loopEnd:end', 'loopEnd:home'])
  })

  it('a selected shape has its own handles and none of a loop', () => {
    openLoop()
    act(() => useUI.getState().select({ nodeIds: ['a'] }))
    frame()
    expect(onStage().filter((id) => id.startsWith('loop'))).toEqual([])
    expect(onStage().length).toBeGreaterThan(0)
  })

  it('a selected shape that stands back while another stands out has no handles, and has them again when that ends', () => {
    openLoop()
    act(() => useUI.getState().select({ nodeIds: ['a'] }))
    frame()
    const own = onStage()
    act(() => useUI.getState().setStandOut({ nodeIds: ['b'], edgeIds: [] }))
    frame()
    expect(onStage()).toEqual([])
    act(() => useUI.getState().setStandOut(null))
    frame()
    expect(onStage()).toEqual(own)
  })

  it('it has none in front of a room, none where its layer is locked, and none where nothing of it is drawn', () => {
    openLoop()
    act(() => useUI.setState({ presenting: true }))
    frame()
    expect(onStage()).toEqual([])
    act(() => useUI.setState({ presenting: false }))
    frame()
    expect(onStage()).toEqual(OF_A_LOOP)

    act(() => useDoc.getState().updateLayer(useDoc.getState().doc.layers[0].id, { locked: true }))
    frame()
    expect(onStage()).toEqual([])
    act(() => useDoc.getState().updateLayer(useDoc.getState().doc.layers[0].id, { locked: false }))
    frame()
    expect(onStage()).toEqual(OF_A_LOOP)

    act(() => useDoc.getState().updateNode('b', { position: { x: -200, z: 0 } }))
    frame()
    expect(onStage()).toEqual([])
  })
})

describe('the handles of a shape that is another shape from a later phase on', () => {
  /** How far the resize handles reach, in the diagram's units: from the westmost to the eastmost, from the northmost to the southmost. */
  function reach(): { width: number; depth: number } {
    const at = visibleHandles()
      .filter(({ entry }) => entry.id.startsWith('resize:'))
      .map(({ entry }) => entry.extent(state().camera, state().size.height)!.a)
    const [east, south] = [at.map((p) => p.x), at.map((p) => p.z)]
    return { width: Math.max(...east) - Math.min(...east), depth: Math.max(...south) - Math.min(...south) }
  }

  it('stand at the corners of the body that the stage draws: the shape of the file, and the other shape while its phase is shown', () => {
    const doc = phasesFixtureTurned()
    const { width, depth } = doc.nodes[FIXTURE_TURNED.shape].size
    useDoc.getState().setDocument(doc)
    useUI.setState({ selection: { nodeIds: [FIXTURE_TURNED.shape], edgeIds: [] } })
    act(() => {
      store = root.render(<Handles />)
    })
    bridge.store = store
    frame()
    expect(reach()).toEqual({ width, depth })

    const { shapes, gone } = thereIn(doc, FIXTURE_PHASES.pilot, null)
    act(() => useUI.getState().holdPhase({ phase: FIXTURE_PHASES.pilot, shapes, gone }))
    frame()
    expect(reach()).toEqual({ width: 120, depth: 120 })

    act(() => useUI.getState().holdPhase(null))
    frame()
    expect(reach()).toEqual({ width, depth })
  })
})

describe('the handles in the film of a recording that asked to show them', () => {
  /** Whether a ray straight down onto each corner of the box finds a handle to take the pointer. */
  function cornersTaken(): boolean[] {
    const { width, depth } = useDoc.getState().doc.nodes.a.size
    const ray = new THREE.Raycaster()
    ray.camera = state().camera
    return [-1, 1].flatMap((x) =>
      [-1, 1].map((z) => {
        ray.set(new THREE.Vector3((x * width) / 2, 400, (z * depth) / 2), new THREE.Vector3(0, -1, 0))
        return ray.intersectObjects(state().scene.children, true).length > 0
      }),
    )
  }
  const film = (laid: string[]): void => act(() => useUI.setState({ exporting: true, filmShowsTools: true, filmSelection: { nodeIds: laid, edgeIds: [] } }))

  afterEach(() => void useUI.setState({ exporting: false, filmShowsTools: false, filmSelection: null }))

  it('stand on the shape that the film laid, though the person holds none, and go with it', () => {
    open()
    act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: [] } }))
    frame()
    expect(visibleHandles()).toEqual([])
    film(['a'])
    frame()
    expect(visibleHandles().length).toBeGreaterThan(0)
    film([])
    frame()
    expect(visibleHandles()).toEqual([])
  })

  it('are not those of the person: a shape that the person holds selected has none in a film that laid nothing', () => {
    open()
    act(() => useUI.setState({ exporting: true, filmShowsTools: true, filmSelection: null }))
    frame()
    expect(visibleHandles()).toEqual([])
  })

  it('take no pointer: a ray onto a corner finds a handle at work and none in the film', () => {
    open()
    expect(cornersTaken()).toEqual([true, true, true, true])
    film(['a'])
    frame()
    expect(cornersTaken()).toEqual([false, false, false, false])
  })

  it('ask no look of the pointer once they stand: not when the drawing changes, not when the camera travels', () => {
    open()
    act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: [] } }))
    frame()
    film(['a'])
    frame()
    // The look that each hit area asks as it comes finds nothing: its ray test answers nothing in a film.
    vi.mocked(refreshHoverSoon).mockClear()
    act(() => useDoc.getState().apply((draft) => void (draft.nodes.a.position.x += 5)))
    frame()
    state().camera.position.x += 10
    frame()
    expect(looks()).toBe(0)
  })

  describe('of a connector or a whole group that the film laid', () => {
    const onStage = (): string[] => visibleHandles().map(({ entry }) => entry.id).sort()
    const laid = (nodeIds: string[], edgeIds: string[]): void => {
      act(() => useUI.setState({ exporting: true, filmShowsTools: true, filmSelection: { nodeIds, edgeIds } }))
      frame()
    }
    const person = (nodeIds: string[], edgeIds: string[]): void => {
      act(() => useUI.setState({ selection: { nodeIds, edgeIds } }))
      frame()
    }
    /** The handles on this drawing, with nothing selected. */
    function show(doc: ArchDocument): void {
      useDoc.getState().setDocument(doc)
      useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
      act(() => {
        store = root.render(<Handles />)
      })
      bridge.store = store
      frame()
      frame()
    }
    /** Three vats in a row, the first two one whole group, and a hose with one bend from the first to the third. */
    function yard(): ArchDocument {
      const doc = createDocument('Yard')
      const layerId = doc.layers[0].id
      for (const [id, x] of [['vat-1', -280], ['vat-2', 0], ['vat-3', 280]] as const) doc.nodes[id] = createNode({ id, layerId, kind: 'box', x, z: 0 })
      group(doc, ['vat-1', 'vat-2'], 'pair')
      doc.edges.hose = createEdge({ id: 'hose', source: 'vat-1', target: 'vat-3', waypoints: [{ x: 0, z: 190 }] })
      return doc
    }
    const OF_A_HOSE = ['end:source', 'end:target', 'waypoint:0']
    const withoutFaintDots = (ids: string[]): string[] => ids.filter((id) => !id.startsWith('mid:'))
    const CORNERS = ['ne', 'nw', 'se', 'sw'].map((corner) => `${FRAME}:${corner}`)

    afterEach(() => void useUI.setState({ viewMode: '2d', gizmo: useUI.getInitialState().gizmo }))

    it('the dots of a laid connector stand though the person holds none, and go with it', () => {
      show(yard())
      expect(onStage()).toEqual([])
      laid([], ['hose'])
      expect(withoutFaintDots(onStage())).toEqual(OF_A_HOSE)
      laid([], [])
      expect(onStage()).toEqual([])
    })

    it('a ray onto an end of a laid connector finds a handle at work and none in the film', () => {
      const doc = yard()
      show(doc)
      const end = getRoutes(doc).get('hose')!.points[0]
      const taken = (): boolean => {
        const ray = new THREE.Raycaster()
        ray.camera = state().camera
        ray.set(new THREE.Vector3(end.x, 400, end.z), new THREE.Vector3(0, -1, 0))
        return ray.intersectObjects(state().scene.children, true).length > 0
      }
      person([], ['hose'])
      expect(taken()).toBe(true)
      laid([], ['hose'])
      expect(taken()).toBe(false)
    })

    it('a bend point that the person has in hand is drawn in a film as every bend: no plate of words stands', () => {
      show(yard())
      person([], ['hose'])
      act(() => useHandleState.setState({ inHand: { edgeId: 'hose', index: 0 } }))
      frame()
      expect(plates.drawn.length).toBeGreaterThan(0)
      laid([], ['hose'])
      plates.drawn.length = 0
      act(() => useUI.setState({ filmSelection: { nodeIds: [], edgeIds: ['hose'] } }))
      frame()
      expect(withoutFaintDots(onStage())).toEqual(OF_A_HOSE)
      expect(plates.drawn).toEqual([])
    })

    it('a laid band of a Sankey wears its two ends and no dot at its middle, which it has at work', () => {
      const doc = settledInto(chain(2, 0))
      const [band] = Object.keys(doc.edges)
      show(doc)
      person([], [band])
      expect(onStage()).toContain(BAND_BOW)
      laid([], [band])
      expect(onStage()).toEqual(['end:source', 'end:target'])
    })

    it.each([
      ['the flat view', '2d', false],
      ['the 3D view with the gizmo of the person on', '3d', true],
    ] as const)('the frame of a laid whole group stands with its four corners and no gizmo in %s', (_, viewMode, gizmo) => {
      show(yard())
      act(() => useUI.setState({ viewMode, gizmo }))
      laid(['vat-1', 'vat-2'], [])
      expect(onStage()).toEqual(CORNERS)
    })

    it('two laid shapes that are no whole group have no handle, in the 3D view with the gizmo on either', () => {
      show(yard())
      act(() => useUI.setState({ viewMode: '3d', gizmo: true }))
      laid(['vat-2', 'vat-3'], [])
      expect(onStage()).toEqual([])
    })

    it('the whole group of the person gives no frame in a film that laid one shape: the handles are those of that shape', () => {
      show(yard())
      person(['vat-3'], [])
      const ofOneVat = onStage()
      expect(ofOneVat.length).toBeGreaterThan(CORNERS.length)
      person(['vat-1', 'vat-2'], [])
      expect(onStage()).toEqual(CORNERS)
      laid(['vat-3'], [])
      expect(onStage()).toEqual(ofOneVat)
    })

    it('the connector that the person holds selected has no dot in a film that laid another thing or nothing', () => {
      show(yard())
      person([], ['hose'])
      expect(withoutFaintDots(onStage())).toEqual(OF_A_HOSE)
      laid([], [])
      expect(onStage()).toEqual([])
    })
  })
})
