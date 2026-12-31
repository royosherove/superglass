// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore, ThreeEvent } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../../geometry/routing'
import { createDocument, createEdge, createLayer, createNode } from '../../../model/defaults'
import { thereIn } from '../../../model/phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixtureTurned } from '../../../model/phasesFixture'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { bridge } from '../../bridge'
import { sayNamesUnderHandles } from '../../names'
import { dotPointerDown } from '../controller'
import { useVisuals } from '../visuals'
import { ConnectionDots } from './ConnectionDots'
import { zoomForDotsNow } from './dotsHeldBack'
import { dotOnText } from './dotText'

/**
 * A shape's connection dots and the texts of connectors: what a person sees on top takes the press
 * (view/dotText.ts). A click on the text of a very short connector, straight after the pointer was on the shape,
 * landed on the shape's dot and added a shape nobody asked for.
 *
 * The real dots in a react-three-fiber scene with no graphics card behind it, under a camera that looks
 * straight down with one pixel per world unit. A ray is cast where a pointer would be and what answers first
 * is pressed: the controller (stood in for here) is told which dot took the press.
 */
vi.mock('../controller', async (original) => ({ ...(await original<typeof import('../controller')>()), dotHover: vi.fn(), dotPointerDown: vi.fn() }))

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

function state(): RootState {
  return store.getState()
}

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

/** Two shapes `gap` units apart with 'ab' between them along z = 0 from x = 80, the pointer just off shape 'a'. */
function open(gap: number, label: string, change: (doc: ArchDocument) => void = () => {}): void {
  const doc: ArchDocument = createDocument('Test')
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.nodes.a = createNode({ id: 'a', layerId: 'base', x: 0, z: 0 })
  doc.nodes.b = createNode({ id: 'b', layerId: 'base', x: 160 + gap, z: 0 })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', label })
  change(doc)
  useDoc.getState().setDocument(doc)
  useVisuals.setState({ dotHostId: 'a', hotDot: null, onWork: false })
  act(() => {
    store = root.render(<ConnectionDots />)
  })
  bridge.store = store
  frame()
  frame()
}

/** The view as near as `pixels` of the screen for one unit of the drawing (it opens with one). */
function zoom(pixels: number): void {
  const camera = state().camera as THREE.OrthographicCamera
  camera.zoom = pixels
  camera.updateProjectionMatrix()
  frame()
  frame()
}

/** The side of the dot that takes a press where a pointer is over the place (x, z) of the sheet; null when none does. */
function taker(x: number, z: number): string | null {
  const { raycaster, camera, scene } = state()
  raycaster.camera = camera
  raycaster.ray.origin.set(x, 400, z)
  raycaster.ray.direction.set(0, -1, 0)
  // Only what listens for a press answers the pointer (the scene asks no other object): the dots' own targets.
  const handlersOf = (object: THREE.Object3D) =>
    (object as THREE.Object3D & { __r3f?: { handlers: { onPointerDown?: (e: ThreeEvent<PointerEvent>) => void } } }).__r3f?.handlers
  const first = raycaster.intersectObjects(scene.children, true).find((hit) => handlersOf(hit.object)?.onPointerDown)
  if (!first) return null
  vi.mocked(dotPointerDown).mockClear()
  handlersOf(first.object)?.onPointerDown?.({ stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>)
  const call = vi.mocked(dotPointerDown).mock.calls[0]
  return call ? `${call[1]}:${call[2]}` : 'another'
}

/** How many of the shape's four dots are drawn: each is a group of two discs, placed and shown or hidden each frame. */
function drawn(): number {
  let count = 0
  state().scene.traverse((object) => {
    const first = object.children[0] as THREE.Mesh | undefined
    if (object.type === 'Group' && object.children.length === 2 && first?.geometry?.type === 'CircleGeometry' && object.visible) count++
  })
  return count
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  useUI.setState({
    tool: 'select',
    selection: { nodeIds: [], edgeIds: [] },
    activeLayerId: 'base',
    focusLayerIds: [],
    ghostLayerIds: [],
    shownNodeIds: null,
    viewMode: '2d',
    diagramTransition: null,
    editing: null,
    gesture: null,
  })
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
  useVisuals.setState({ dotHostId: null, hotDot: null, carriedTo: null })
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

// The east dot of 'a' stands 14 px outside the middle of its east side: at (94, 0), on the line of 'ab'.
describe('a connection dot that would be drawn on the text of a connector', () => {
  // 24 px of line; "kept" stands at x = 92, 2 px from the dot's middle, on a plate drawn from x = 76 to x = 108.
  it('is not offered: it is not drawn and takes no press, so a click on the text is the text\'s', () => {
    open(24, 'kept')
    expect(drawn()).toBe(3)
    expect(taker(92, 0)).toBeNull()
    expect(taker(94, 0)).toBeNull()
    expect(taker(98, 4)).toBeNull()
    // The shape's other dots are as ever: the north one stands 14 px above the middle of the north side.
    const shape = useDoc.getState().doc.nodes.a
    expect(taker(0, -(shape.size.depth / 2) - 14)).toBe('a:n')
  })

  it('is offered as ever where no text is: on the same line with no text a click on the dot is the dot\'s', () => {
    open(24, '')
    expect(drawn()).toBe(4)
    expect(taker(92, 0)).toBe('a:e')
    expect(taker(94, 0)).toBe('a:e')
    expect(taker(98, 4)).toBe('a:e')
  })

  it('is offered as ever where the text is not there: a connector to a shape on a hidden layer is not drawn', () => {
    open(24, 'kept', (doc) => {
      doc.layers.push({ ...createLayer('Hidden', 1, 'hidden'), visible: false })
      doc.nodes.b.layerId = 'hidden'
    })
    expect(drawn()).toBe(4)
    expect(taker(92, 0)).toBe('a:e')
  })
})

describe('a connection dot that comes up where a name was pressed', () => {
  it('leaves the second press there to the name, and is taken as ever once the pointer has gone on', () => {
    open(24, '')
    let rests = true
    const takeBack = sayNamesUnderHandles({ on: () => null, keepsPress: () => rests })
    expect(drawn()).toBe(4)
    expect(taker(94, 0)).toBeNull()
    rests = false
    expect(taker(94, 0)).toBe('a:e')
    takeBack()
  })
})

describe('a connection dot that stands beside the text of a connector', () => {
  // 80 px of line; "kept" stands at x = 120. Its plate is drawn from x = 104 (10 px from the dot's middle, clear
  // of the dot as drawn) and a press is asked of it from x = 100.
  it('is drawn, and over the plate it is grabbed on what is drawn of it only: its extra reach is all off the plate', () => {
    open(80, 'kept')
    expect(drawn()).toBe(4)
    // 8 px from the dot's middle, over the plate: the text's. (With no text there: the dot's, as ever.)
    expect(taker(102, 0)).toBeNull()
    expect(taker(101, 3)).toBeNull()
    // On the dot as drawn, and off the plate within its reach: the dot's.
    expect(taker(94, 0)).toBe('a:e')
    expect(taker(98, 0)).toBe('a:e')
    expect(taker(94, 9)).toBe('a:e')
    expect(taker(86, 0)).toBe('a:e')
  })

  it('has all its reach where no text is', () => {
    open(80, '')
    expect(taker(102, 0)).toBe('a:e')
    expect(taker(101, 3)).toBe('a:e')
  })
})

// The dot gives way only where it would hide the text itself: where the text's middle would lie under what is
// drawn of the dot (its disc and the ring round it, 6.25 px). A dot that merely touches a text's plate, or is
// drawn over the plate's rim, is what is seen there: it stays, and takes the press on its own disc.
describe('a connection dot by the text of an ordinary connector', () => {
  // "tiny" as it opens: 85 units of line at 1.342 px a unit are 114 px, and "approved" has a plate 75 px wide,
  // whose rim comes within a pixel of the ring round the dot (the dot's middle is 43 px from the text's).
  it('is drawn and takes its own click: an ordinary line with an ordinary text keeps its shapes\' four dots', () => {
    open(85, 'approved')
    zoom(1.342)
    expect(drawn()).toBe(4)
    const dot = 80 + 14 / 1.342
    expect(taker(dot, 0)).toBe('a:e')
    expect(taker(dot - 3 / 1.342, 0)).toBe('a:e')
    expect(taker(dot, 4 / 1.342)).toBe('a:e')
  })

  // "cloned from" has a plate 99 px wide there: the dot's middle is 6 px inside its rim, drawn over the "c".
  it('that is drawn over the rim of a plate takes the press on its own disc, and the plate beside it is the text\'s', () => {
    open(85, 'cloned from')
    zoom(1.342)
    expect(drawn()).toBe(4)
    const dot = 80 + 14 / 1.342
    // On the disc as drawn (4.5 px from its middle), toward the text and away from it: the dot's.
    expect(taker(dot, 0)).toBe('a:e')
    expect(taker(dot + 4 / 1.342, 0)).toBe('a:e')
    expect(taker(dot - 4 / 1.342, 0)).toBe('a:e')
    // 8 px from the dot's middle, on the plate (it is 25 px high there): the text's.
    expect(taker(dot + 8 / 1.342, 0)).toBeNull()
    expect(taker(dot, 8 / 1.342)).toBeNull()
  })

  // One pixel per unit from here. The text of the shape's OWN connector keeps the dot away from as far as the
  // dot reaches (10 px): 46 px of line put "kept" at x = 103, 9 px from the dot's middle.
  it('gives way to the text of its own shape\'s connector where that text\'s middle is within the dot\'s reach', () => {
    open(46, 'kept')
    expect(drawn()).toBe(3)
    expect(taker(94, 0)).toBeNull()
    expect(taker(98, 0)).toBeNull()
    expect(taker(103, 0)).toBeNull()
  })

  // 50 px of line: "kept" stands at x = 105, 11 px from the dot's middle, whose disc lies on the plate's rim.
  it('is back once that text\'s middle is out of its reach: the disc is the dot\'s, the text beside it the text\'s', () => {
    open(50, 'kept')
    expect(drawn()).toBe(4)
    expect(taker(94, 0)).toBe('a:e')
    expect(taker(97, 0)).toBe('a:e')
    expect(taker(105, 0)).toBeNull()
    expect(taker(101, 2)).toBeNull()
  })
})

// A connector that only passes by: 'cd' runs down the gap between 'a' and 'b', and its text stands in the gap.
describe('a connection dot by the text of a connector that is not its own shape\'s', () => {
  /** 60 px between 'a' and 'b' (no text on 'ab'); 'cd' runs from above to below at `x`, "kept" on its middle. */
  function passing(x: number): void {
    open(60, '', (doc) => {
      doc.nodes.c = createNode({ id: 'c', layerId: 'base', x, z: -300 })
      doc.nodes.d = createNode({ id: 'd', layerId: 'base', x, z: 300 })
      doc.edges.cd = createEdge({ id: 'cd', source: 'c', target: 'd', label: 'kept' })
    })
    const text = getRoutes(useDoc.getState().doc).get('cd')?.labelAt
    expect(text?.x).toBeCloseTo(x, 0)
    expect(text?.z).toBeCloseTo(0, 0)
  }

  // The text's middle 9 px from the dot's: the dot lies on the plate, clear of the text's middle.
  it('stays where the text\'s middle is clear of what is drawn of it, and takes the press on its own disc', () => {
    passing(103)
    expect(drawn()).toBe(4)
    expect(taker(94, 0)).toBe('a:e')
    expect(taker(97, 0)).toBe('a:e')
    // The text's middle, 9 px from the dot's and on the plate: the text's.
    expect(taker(103, 0)).toBeNull()
  })

  // The text's middle 5 px from the dot's: under the ring round the dot (6.25 px).
  it('gives way where the text\'s middle would lie under what is drawn of it', () => {
    passing(99)
    expect(drawn()).toBe(3)
    expect(taker(94, 0)).toBeNull()
    expect(taker(99, 0)).toBeNull()
  })
})

describe('whether a dot would be drawn over the middle of a text, in the 3D view', () => {
  // The eye looks down at a slant. A dot stands at the height of its shape's top face and the text on the line,
  // so the two are compared as they are SEEN: along the line of sight through the dot's middle.
  it('is asked along the line of sight: a text straight behind the dot is under it, one beside it is not', () => {
    open(24, 'kept')
    const doc = useDoc.getState().doc
    const text = getRoutes(doc).get('ab')?.labelAt
    if (!text) throw new Error('no route')
    const camera = new THREE.PerspectiveCamera(40, 800 / 600, 1, 5000)
    camera.position.set(text.x + 300, text.y + 400, text.z + 500)
    camera.lookAt(text.x, text.y, text.z)
    const sight = new THREE.Vector3(text.x, text.y, text.z).sub(camera.position).normalize()
    // 30 units nearer the eye on the line of sight to the text's middle: seen exactly on it.
    const before = { x: text.x - sight.x * 30, y: text.y - sight.y * 30, z: text.z - sight.z * 30 }
    expect(dotOnText(doc, before, 6.25, camera)).toBe(true)
    // The same place moved 7 units across the line of sight (along the eye's right): seen 7 units beside it.
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
    const beside = { x: before.x + right.x * 7, y: before.y + right.y * 7, z: before.z + right.z * 7 }
    expect(dotOnText(doc, beside, 6.25, camera)).toBe(false)
    expect(dotOnText(doc, beside, 7.5, camera)).toBe(true)
    // Straight above the text on the sheet's own upright is NOT on the line of sight of an eye that looks at a slant.
    expect(dotOnText(doc, { x: text.x, y: text.y + 30, z: text.z }, 6.25, camera)).toBe(false)
  })
})

// What the stage's status line says of it (dotsHeldBack.ts): the real dots say which of them are held back.
describe('a connection dot that is held back says so, for the status line', () => {
  const SOME = 'Zoom in to connect from the other sides.'

  // The pointer is on the face of 'a', whose dots are up: the sentence is of the shape pointed at.
  beforeEach(() => void useUI.setState({ hoveredNodeId: 'a' }))
  afterEach(() => void useUI.setState({ hoveredNodeId: null }))

  it('on the middle of a connector’s text: the sentence stands while the pointer rests on the shape; with no text there every dot is offered and nothing is said', () => {
    open(24, 'kept')
    expect(drawn()).toBe(3)
    expect(zoomForDotsNow()).toBe(SOME)
    open(24, '')
    expect(drawn()).toBe(4)
    expect(zoomForDotsNow()).toBeNull()
  })

  // 'b' stands 10 px east of 'a': the east dot of 'a', 14 px out, would be drawn on the face of 'b'.
  it('on the face of another shape: the sentence stands, and is gone when a nearer view has the whole dot stand clear', () => {
    open(10, '')
    expect(drawn()).toBe(3)
    expect(zoomForDotsNow()).toBe(SOME)
    // Four pixels a unit: the dot stands 3.5 units out, and what is drawn of it ends 5 units short of 'b'.
    zoom(4)
    expect(drawn()).toBe(4)
    expect(zoomForDotsNow()).toBeNull()
  })

  it('takes its word back when the pointer leaves the shape: dots that come up again have said nothing until they are drawn', () => {
    open(10, '')
    expect(zoomForDotsNow()).toBe(SOME)
    act(() => useVisuals.setState({ dotHostId: null }))
    act(() => useVisuals.setState({ dotHostId: 'a' }))
    expect(zoomForDotsNow()).toBeNull()
    frame()
    expect(zoomForDotsNow()).toBe(SOME)
  })

  it('says nothing while a connector’s end is carried to the shape: its dots are all up and say where the end lands', () => {
    open(10, '')
    act(() => useVisuals.setState({ carriedTo: { nodeId: 'a', dot: null } }))
    frame()
    expect(drawn()).toBe(4)
    expect(zoomForDotsNow()).toBeNull()
  })
})

// The name of a shape opens the moment the shape is dropped, and the hand goes on to pull a line: from that shape or the next.
describe('the connection dots while a name is being typed on the stage', () => {
  it('are drawn round another shape that the pointer is on', () => {
    useUI.setState({ editing: { type: 'node', id: 'b' } })
    open(200, '')
    expect(drawn()).toBe(4)
  })

  it('are drawn round the shape under the pointer while the text of a connector is typed', () => {
    useUI.setState({ editing: { type: 'edge', id: 'ab' } })
    open(200, '')
    expect(drawn()).toBe(4)
  })

  it('are drawn round the shape whose own name is open', () => {
    useUI.setState({ editing: { type: 'node', id: 'a' }, selection: { nodeIds: ['a'], edgeIds: [] } })
    open(200, '')
    expect(drawn()).toBe(4)
  })
})

/*
 * "Review", a reviewer of "Today", is a database of 120 x 120 from "Pilot" on: its dots stand 14 px outside the
 * body that the stage draws.
 */
describe('the connection dots of a shape that is another shape from a later phase on', () => {
  afterEach(() => useUI.getState().holdPhase(null))

  it('stand outside the body that is drawn: by the shape of the file, and by the other shape while its phase is shown', () => {
    const doc = phasesFixtureTurned()
    const review = doc.nodes[FIXTURE_TURNED.shape]
    useDoc.getState().setDocument(doc)
    useUI.setState({ activeLayerId: review.layerId })
    useVisuals.setState({ dotHostId: review.id, hotDot: null, onWork: false })
    act(() => {
      store = root.render(<ConnectionDots />)
    })
    bridge.store = store
    frame()
    frame()
    /** Who takes a press 14 px north of the north side of a body of that depth. */
    const northOf = (depth: number) => taker(review.position.x, review.position.z - depth / 2 - 14)
    expect(northOf(review.size.depth)).toBe(`${review.id}:n`)
    expect(northOf(120)).toBeNull()

    const { shapes, gone } = thereIn(doc, FIXTURE_PHASES.pilot, null)
    act(() => useUI.getState().holdPhase({ phase: FIXTURE_PHASES.pilot, shapes, gone }))
    frame()
    frame()
    expect(northOf(120)).toBe(`${review.id}:n`)
    expect(northOf(review.size.depth)).toBeNull()
  })
})
