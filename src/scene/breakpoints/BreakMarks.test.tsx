// @vitest-environment jsdom
import { createRoot, extend, useFrame } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The scene's own "draw a frame": counted here, so that a test can say when the marks asked for one.
vi.mock('../bridge', async (original) => ({ ...(await original<typeof import('../bridge')>()), invalidate: vi.fn() }))
// Whether the run stands at the last stop is the clock's to say (src/factory/breakStop.test.ts): here the test says it.
const standing = vi.hoisted(() => ({ now: false, flow: false }))
vi.mock('../../factory/breakStop', () => ({ runStandsAtStop: () => standing.now }))
// And whether Basic's data flow stands at its stop is the flow's (src/ui/breakpoints/flowStop.test.ts).
vi.mock('../../ui/breakpoints/flowAtStop', () => ({ flowAtStop: () => standing.flow }))
// And whether work rests at a shape is the stage's picture's (src/factory/stage.ts).
const work = vi.hoisted(() => ({ rests: false }))
vi.mock('../../factory', async (original) => {
  const real = await original<typeof import('../../factory')>()
  return { ...real, stagePicture: () => (work.rests ? ({ resting: [{ item: 1 }] } as unknown as ReturnType<typeof real.stagePicture>) : real.stagePicture()) }
})

import { createDocument, createNode } from '../../model/defaults'
import { nodeStandingTopY } from '../../model/geometry'
import type { ArchDocument, FactoryRun } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { MOST_BREAKPOINTS, setBreakpoints, useRunDebug } from '../../store/runDebug'
import type { RunStop } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { invalidate } from '../bridge'
import { stageFrame } from '../factory/frame'
import { setItemPlaces } from '../factory/itemPlaces'
import type { PlateUniforms } from '../factory/plate'
import type { Box } from '../factory/plateLayout'
import { setTextBoxes, textBoxesOf } from '../factory/stageText'
import { noteSignPlaces } from '../factory/waitSource'
import { hold } from '../stage/testing/laterPlace'
import { BreakMarks } from './BreakMarks'
import { BEAT_GROWS, MARK_ORDER, MARK_RISE, MARK_SIZE, markBox, markFoot, markSize, STOP_BEAT_MS, STOPPED_SIZE } from './breakRules'
import { breakMarks } from './markAt'

/**
 * The signs of the breakpoints on the stage: the real component in a react-three-fiber scene with no graphics
 * card behind it. What is checked is which signs are drawn, that each is pinned to the one foot of its shape
 * whatever stands there, how large, what they say to the stage's book of texts and which drawings they ask
 * for; how the sign looks is checked in the app.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

/** Three boxes of 160 by 80 in a row on one layer, the third turned upside down; and a fourth on a layer of its own. */
function diagram(): ArchDocument {
  const doc = createDocument('marks')
  const layer = doc.layers[0].id
  for (const [id, x, rotation] of [
    ['a', -300, 0],
    ['b', 0, 0],
    ['c', 300, 180],
  ] as const) {
    const node = createNode({ id, kind: 'box', x, z: 0, layerId: layer })
    node.size.width = 160
    node.size.depth = 80
    node.rotation = rotation
    doc.nodes[id] = node
  }
  return doc
}

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
let clock = 1000
/** How many times a picture was painted: a painting begins by clearing its canvas. */
let paintings = 0

const state = (): RootState => store.getState()
const doc = (): ArchDocument => useDoc.getState().doc

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

interface Drawn {
  name: string
  mesh: THREE.Mesh
  uniforms: PlateUniforms
  /** Where the mark is pinned, in the diagram. */
  place: THREE.Vector3
}

/** The marks that are drawn: the stamps of the plain picture, and the mark of the stop. */
function drawn(): Drawn[] {
  const out: Drawn[] = []
  state().scene.traverse((object) => {
    if (!/^break:/.test(object.name) || !object.visible) return
    const mesh = object as THREE.Mesh
    const uniforms = (mesh.material as THREE.ShaderMaterial).uniforms as unknown as PlateUniforms
    out.push({ name: object.name, mesh, uniforms, place: (object.userData.place as THREE.Vector3 | undefined) ?? uniforms.anchor.value })
  })
  return out
}
const stamps = (): Drawn[] => drawn().filter((mark) => mark.name !== 'break:stopped')
const stoppedMark = (): Drawn | undefined => drawn().find((mark) => mark.name === 'break:stopped')
/** The room a mark says it takes on the page. */
const boxOf = (mark: Drawn): Box => mark.mesh.userData.box as Box

/** Where a point of the diagram is seen, in pixels of the stage. */
function seenAt(point: THREE.Vector3): { x: number; y: number } {
  const p = point.clone().project(state().camera)
  return { x: (p.x * 0.5 + 0.5) * 800, y: (0.5 - p.y * 0.5) * 600 }
}

function mount(): void {
  act(() => {
    store = root.render(<BreakMarks />)
  })
  frame()
}

function stopAt(shape: string): void {
  const stop: RunStop = { run: {} as FactoryRun, time: 0, beat: null, station: shape, shape, scope: '', case: 0, item: 0, does: 'stays', why: 'breakpoint' }
  standing.now = true
  act(() => useRunDebug.setState({ stopped: stop }))
}

function CONFIGURATION(): Parameters<ReconcilerRoot<HTMLCanvasElement>['configure']>[0] {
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
  return { gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } }
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  clock = 1000
  paintings = 0
  standing.now = false
  standing.flow = false
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  // A 2D canvas that only counts: jsdom has none to paint on.
  const context = { setTransform() {}, clearRect: () => void paintings++, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, fillRect() {}, fillStyle: '' }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  stageFrame.width = 800
  stageFrame.height = 600
  stageFrame.pixelRatio.value = 1
  useUI.setState({ appMode: 'factory', exporting: false, presenting: false, diagramTransition: null, shownNodeIds: null, focusLayerIds: [], ghostLayerIds: [] })
  useUI.getState().setViewMode('2d')
  useRunDebug.setState({ kept: [], stopped: null, byStop: null, flowStopped: null })
  useDoc.getState().setDocument(diagram())
  root = createRoot(document.createElement('canvas'))
  void root.configure(CONFIGURATION())
  vi.mocked(invalidate).mockClear()
})

afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the sign of a breakpoint, on the stage', () => {
  it('is drawn for no shape while no breakpoint is set, and says no box', () => {
    mount()
    expect(drawn()).toHaveLength(0)
    expect(textBoxesOf('breaks')).toEqual([])
  })

  it('is pinned to the one foot of its shape: its own north-west corner, at the height of its top', () => {
    setBreakpoints(doc(), ['b'], true)
    mount()
    const [mark] = stamps()
    expect(stamps()).toHaveLength(1)
    expect(mark.place.toArray()).toEqual([-80, nodeStandingTopY(doc(), doc().nodes.b), -40])
    expect(mark.place.toArray()).toEqual(markFoot(doc(), doc().nodes.b).toArray())
  })

  it('is pinned to the foot of its shape where the phase shown draws the shape, and where the file has it with no phase shown', () => {
    const inPhases = diagram()
    inPhases.phases = [
      { id: 'p_first', name: 'First' },
      { id: 'p_second', name: 'Second' },
    ]
    inPhases.nodes.b.later = [{ from: 'p_second', position: { x: 40, z: 200 } }]
    act(() => useDoc.getState().setDocument(inPhases))
    setBreakpoints(doc(), ['b'], true)
    mount()
    const top = nodeStandingTopY(doc(), doc().nodes.b)
    expect(stamps().map((mark) => mark.place.toArray())).toEqual([[-80, top, -40]])
    act(() => hold('p_second'))
    frame()
    expect(stamps().map((mark) => mark.place.toArray())).toEqual([[-40, top, 160]])
    act(() => hold(null))
    frame()
    expect(stamps().map((mark) => mark.place.toArray())).toEqual([[-80, top, -40]])
  })

  it('turns with the shape: on one turned upside down the corner is at the page’s south-east', () => {
    setBreakpoints(doc(), ['c'], true)
    mount()
    const [x, , z] = stamps()[0].place.toArray()
    expect([Math.round(x), Math.round(z)]).toEqual([380, 40])
  })

  it('hands the graphics card its own place as it is drawn: the stamps share one material', () => {
    setBreakpoints(doc(), ['a', 'b'], true)
    mount()
    const [first, second] = stamps()
    expect(first.mesh.material).toBe(second.mesh.material)
    for (const mark of [second, first]) {
      ;(mark.mesh.onBeforeRender as unknown as () => void)()
      expect(mark.uniforms.anchor.value.toArray()).toEqual(mark.place.toArray())
      expect((mark.mesh.material as THREE.ShaderMaterial).uniformsNeedUpdate).toBe(true)
    }
  })

  it('is 20 px across at every zoom: it is measured in pixels of the stage, not of the drawing', () => {
    setBreakpoints(doc(), ['b'], true)
    mount()
    expect(markSize(false).across).toBe(MARK_SIZE)
    for (const zoom of [0.15, 1, 3]) {
      act(() => {
        state().camera.zoom = zoom
        state().camera.updateProjectionMatrix()
      })
      frame()
      const { uniforms } = stamps()[0]
      expect([uniforms.pinned.value, uniforms.inWorld.value], `at ${zoom}`).toEqual([1, 0])
      expect(uniforms.size.value.toArray(), `at ${zoom}`).toEqual([markSize(false).width, markSize(false).height])
      // Its foot is the corner: the sign's middle stands 16 px above it.
      expect(uniforms.align.value.toArray()).toEqual([0.5, 0])
      expect(markSize(false).height - markSize(false).margin - MARK_SIZE / 2).toBe(MARK_RISE)
    }
  })

  it('is drawn over everything, above the signs and a callout and under the cards, and takes no pointer', () => {
    setBreakpoints(doc(), ['b'], true)
    mount()
    const { mesh } = stamps()[0]
    expect(mesh.renderOrder).toBe(MARK_ORDER)
    expect(MARK_ORDER).toBeGreaterThan(80)
    expect(MARK_ORDER).toBeLessThan(95)
    expect((mesh.material as THREE.ShaderMaterial).depthTest).toBe(false)
    // A ray straight down through the mark's corner passes through it.
    const ray = new THREE.Raycaster(new THREE.Vector3(-80, 400, -40), new THREE.Vector3(0, -1, 0))
    expect(ray.intersectObject(mesh)).toEqual([])
  })

  it(`is one picture for ${MOST_BREAKPOINTS} marks: painted once, one texture, one material`, () => {
    const many = createDocument('many')
    const ids = Array.from({ length: MOST_BREAKPOINTS }, (_, index) => `s${index}`)
    ids.forEach((id, index) => (many.nodes[id] = createNode({ id, kind: 'box', x: index * 200, z: 0, layerId: many.layers[0].id })))
    act(() => useDoc.getState().setDocument(many))
    setBreakpoints(doc(), ids, true)
    mount()
    frame()
    expect(stamps()).toHaveLength(MOST_BREAKPOINTS)
    expect(paintings).toBe(1)
    expect(new Set(stamps().map((mark) => mark.mesh.material)).size).toBe(1)
    expect(new Set(stamps().map((mark) => mark.uniforms.map.value)).size).toBe(1)
  })

  it('says its box to the stage’s book of texts and to the hover’s, and a breakpoint cleared leaves no plate and no box', () => {
    setBreakpoints(doc(), ['b'], true)
    mount()
    const corner = seenAt(stamps()[0].place)
    expect(textBoxesOf('breaks')).toEqual([markBox(corner, false)])
    expect(stamps()[0].mesh.userData.box).toEqual(markBox(corner, false))
    expect(breakMarks()).toEqual([{ shape: 'b', stopped: false, box: markBox(corner, false) }])
    act(() => void setBreakpoints(doc(), ['b'], false))
    frame()
    expect(stamps()).toHaveLength(0)
    expect(textBoxesOf('breaks')).toEqual([])
    expect(breakMarks()).toEqual([])
  })

  it('asks for a frame when a breakpoint is set or cleared: nothing else would draw one', () => {
    mount()
    vi.mocked(invalidate).mockClear()
    act(() => void setBreakpoints(doc(), ['a'], true))
    expect(invalidate).toHaveBeenCalled()
  })

  it('has no mark at a shape that is not drawn, nor for a breakpoint of a shape in another diagram', () => {
    setBreakpoints(doc(), ['a', 'b'], true)
    act(() => useUI.setState({ shownNodeIds: ['b'] }))
    mount()
    expect(stamps()).toHaveLength(1)
    expect(stamps()[0].place.x).toBe(-80)
    // A shape of a diagram inside another: the tab keeps its breakpoint, the stage has no shape to mark.
    act(() => useRunDebug.setState({ kept: [[doc().id, ['elsewhere']]] }))
    frame()
    expect(stamps()).toHaveLength(0)
  })

  it('is not drawn while a picture or a film is made, and is back afterwards', () => {
    setBreakpoints(doc(), ['b'], true)
    mount()
    act(() => useUI.setState({ exporting: true }))
    frame()
    expect(drawn()).toHaveLength(0)
    expect(textBoxesOf('breaks')).toEqual([])
    act(() => useUI.setState({ exporting: false }))
    frame()
    expect(stamps()).toHaveLength(1)
  })

  it('is drawn before a room: a breakpoint that was prepared shows where what is presented will stand', () => {
    setBreakpoints(doc(), ['b'], true)
    mount()
    act(() => useUI.setState({ presenting: true }))
    frame()
    expect(stamps()).toHaveLength(1)
    expect(textBoxesOf('breaks')).toHaveLength(1)
  })

  it('is drawn in Basic, at the same corner; the mark of the stop there is the one its data flow stands at, not a run’s', () => {
    setBreakpoints(doc(), ['a', 'b'], true)
    useUI.setState({ appMode: 'basic' })
    mount()
    expect(stamps().map((mark) => mark.place.x)).toEqual([-380, -80])
    // A run's stop is AI factory's: it makes no mark larger in Basic.
    stopAt('b')
    frame()
    expect(stoppedMark()).toBeUndefined()
    standing.flow = true
    act(() => useRunDebug.setState({ flowStopped: { shape: 'a', time: 3 } }))
    frame()
    expect(stoppedMark()?.place.x).toBe(-380)
    expect(stamps().map((mark) => mark.place.x)).toEqual([-80])
    // The flow went on: the plain mark again.
    standing.flow = false
    frame()
    expect(stoppedMark()).toBeUndefined()
    expect(stamps()).toHaveLength(2)
  })
})

/** One drawing in which the camera has gone `by` pixels along the page, a sixtieth of a second later. */
function pan(by: number): void {
  state().camera.position.x += by
  state().camera.updateMatrixWorld()
  clock += 16
  frame()
}

/** Where the foot of a mark's box stands on the page: the middle of its lower edge. */
const footOf = (box: Box): { x: number; y: number } => ({ x: box.x + box.width / 2, y: box.y + box.height })

describe('the sign stands on its foot, whatever stands there, so that it does not move as a person moves the map', () => {
  beforeEach(() => {
    setBreakpoints(doc(), ['b'], true)
    mount()
  })

  afterEach(() => {
    for (const book of ['names', 'hand'] as const) setTextBoxes(book, [])
    noteSignPlaces(null)
    setItemPlaces(null)
    work.rests = false
    useUI.setState({ hoveredNodeId: null, selection: { nodeIds: [], edgeIds: [] } })
  })

  /** The sign of `b` is pinned to its foot, and its box stands on that foot as this drawing sees it. */
  function onItsFoot(): void {
    const [mark] = stamps()
    expect(stamps()).toHaveLength(1)
    expect(mark.place.toArray()).toEqual(markFoot(doc(), doc().nodes.b).toArray())
    expect(mark.uniforms.pinned.value).toBe(1)
    expect(boxOf(mark)).toEqual(markBox(seenAt(mark.place), false))
  }

  it.each([
    ['a readable name', () => setTextBoxes('names', [boxOf(stamps()[0])])],
    ['the name of a selected shape, in hand', () => (setTextBoxes('hand', [boxOf(stamps()[0])]), useUI.setState({ selection: { nodeIds: ['b'], edgeIds: [] } }))],
    ['a name the pointer’s hover lit', () => (setTextBoxes('hand', [boxOf(stamps()[0])]), useUI.setState({ hoveredNodeId: 'a' }))],
    ['the disc of a wait’s sign', () => noteSignPlaces(new Map([['b', { ...footOf(boxOf(stamps()[0])), reach: 12, text: null }]]))],
    ['the pile of work that rests at the shape', () => ((work.rests = true), setItemPlaces({ placeOf: () => false, boxesOf: () => [boxOf(stamps()[0])] }))],
  ])('%s on the corner moves it nowhere, in any of ten drawings, and asks for none', (_what, lay) => {
    onItsFoot()
    lay()
    vi.mocked(invalidate).mockClear()
    for (let drawing = 0; drawing < 10; drawing++) {
      frame()
      onItsFoot()
    }
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('at the stage’s edge it is cut with its shape and takes no other place: its box leaves the stage with the corner and is back with it', () => {
    // The camera goes 400 px along the page: the corner, at 320 px from the left, is 80 px beyond the stage's left edge.
    pan(400)
    frame()
    onItsFoot()
    expect(boxOf(stamps()[0]).x + boxOf(stamps()[0]).width).toBeLessThan(0)
    pan(-400)
    frame()
    onItsFoot()
    expect(boxOf(stamps()[0]).x).toBeGreaterThan(0)
  })

  it('a corner behind the eye has no box, and the sign is pinned to it all the same', () => {
    act(() => {
      state().camera.position.y = -500
      state().camera.updateMatrixWorld()
    })
    frame()
    expect(stamps()[0].place.toArray()).toEqual(markFoot(doc(), doc().nodes.b).toArray())
    expect(stamps()[0].mesh.userData.box).toBeNull()
    expect(textBoxesOf('breaks')).toEqual([])
    expect(breakMarks()).toEqual([])
  })

  it('goes with its shape when the shape moves, is turned or grows taller, and nowhere else', () => {
    for (const change of [{ position: { x: 40, z: 25 } }, { rotation: 90 }, { size: { width: 160, depth: 80, height: 140 } }]) {
      act(() => useDoc.getState().setDocument({ ...doc(), nodes: { ...doc().nodes, b: { ...doc().nodes.b, ...change } } }))
      act(() => void setBreakpoints(doc(), ['b'], true))
      frame()
      onItsFoot()
    }
  })

  it('remembers nothing: after thirty drawings of a pan and its way back, under a name that sweeps over it, it stands where a sign set this moment stands', () => {
    for (let drawing = 0; drawing < 30; drawing++) {
      setTextBoxes('names', drawing % 2 === 0 ? [boxOf(stamps()[0])] : [])
      pan(drawing < 15 ? 7 : -7)
      expect(stamps()[0].place.toArray()).toEqual(markFoot(doc(), doc().nodes.b).toArray())
    }
    frame()
    const walked = boxOf(stamps()[0])
    act(() => void setBreakpoints(doc(), ['b'], false))
    frame()
    act(() => void setBreakpoints(doc(), ['b'], true))
    frame()
    expect(boxOf(stamps()[0])).toEqual(walked)
  })
})

describe('the drawings asked for while signs stand (the marks’ frame runs before the camera’s rig moves the camera)', () => {
  /** How many drawings the rig still moves the camera in, and how far in each. */
  const rig = { left: 0, by: 9 }
  /** Whether the rig asked for the next drawing; the stage’s book, which the marks say their boxes to, asks through the scene’s own `invalidate` when a box of it has changed. */
  let asked = false
  /** A stand-in for the camera’s rig: it moves the camera AFTER the marks’ frame, and asks for the next drawing only while it moves. */
  function Rig() {
    useFrame(({ camera }) => {
      if (rig.left === 0) return
      rig.left--
      camera.position.x += rig.by
      camera.updateMatrixWorld()
      asked = true
    }, -0.5)
    return null
  }

  /** Draws for as long as a drawing is asked for; answers how many were drawn, and in how many of them the book asked for one more. */
  function drawWhileAsked(): { drawn: number; byBook: number } {
    let drawings = 0
    let byBook = 0
    let more = true
    while (more && drawings < 50) {
      asked = false
      vi.mocked(invalidate).mockClear()
      frame()
      drawings++
      const bookAsked = vi.mocked(invalidate).mock.calls.length > 0
      if (bookAsked) byBook++
      more = asked || bookAsked
    }
    return { drawn: drawings, byBook }
  }

  beforeEach(() => {
    rig.left = 0
    setBreakpoints(doc(), ['a', 'b'], true)
    act(() => {
      store = root.render(
        <>
          <BreakMarks />
          <Rig />
        </>,
      )
    })
    frame()
    frame()
  })

  it('at a rest none is asked for', () => {
    expect(drawWhileAsked()).toEqual({ drawn: 1, byBook: 0 })
  })

  it('the view moves and stops: in the LAST drawing asked every box of the book and of the hover’s stands on its foot as the standing camera sees it; one drawing was asked for after the view’s last move, by the book whose boxes changed, and none after it: the marks ask for none of their own', () => {
    rig.left = 5
    const { drawn, byBook } = drawWhileAsked()
    const feet = ['a', 'b'].map((id) => markBox(seenAt(markFoot(doc(), doc().nodes[id])), false))
    expect(textBoxesOf('breaks')).toEqual(feet)
    expect(breakMarks().map((mark) => mark.box)).toEqual(feet)
    expect(stamps().map(boxOf)).toEqual(feet)
    // Five drawings in which the rig moved; one more, in which the marks' frame saw the view that stands and said other boxes; and the one in which nothing differed, which asked for none.
    expect(drawn).toBe(7)
    // The book asked in each drawing in which the marks saw another view than in the one before: the second to the fifth of the move, and the one after its last.
    expect(byBook).toBe(5)
    expect(drawWhileAsked()).toEqual({ drawn: 1, byBook: 0 })
  })
})

describe('the sign of the breakpoint a run stands at', () => {
  beforeEach(() => {
    setBreakpoints(doc(), ['a', 'b'], true)
    mount()
  })

  it('is the larger one, with its rim, on the same foot; the other shape keeps the plain sign', () => {
    const plain = stamps().find((mark) => mark.place.x === -80)!
    const before = boxOf(plain)
    stopAt('b')
    frame()
    const mark = stoppedMark()!
    expect(mark.place.toArray()).toEqual(markFoot(doc(), doc().nodes.b).toArray())
    expect(mark.uniforms.anchor.value.toArray()).toEqual(mark.place.toArray())
    expect(mark.uniforms.pinned.value).toBe(1)
    expect(markSize(true).across).toBe(STOPPED_SIZE)
    expect(boxOf(mark)).toEqual(markBox(seenAt(mark.place), true))
    // Both boxes stand on one foot: the larger one contains the plain one.
    expect(footOf(boxOf(mark))).toEqual(footOf(before))
    expect(boxOf(mark).x).toBeLessThan(before.x)
    expect(boxOf(mark).y).toBeLessThan(before.y)
    expect(stamps()).toHaveLength(1)
    expect(stamps()[0].place.x).toBe(-380)
    expect(mark.mesh.renderOrder).toBeGreaterThan(MARK_ORDER)
    const widths = textBoxesOf('breaks').map((box) => box.width).sort()
    expect(widths).toEqual([markSize(false).width, markSize(true).width])
    expect(breakMarks().map((each) => [each.shape, each.stopped])).toEqual([
      ['a', false],
      ['b', true],
    ])
  })

  it('beats three times by the wall clock, asking for frames, then stands and asks for none', () => {
    stopAt('b')
    frame()
    const rest = markSize(true).width
    clock += STOP_BEAT_MS / 2
    vi.mocked(invalidate).mockClear()
    frame()
    expect(stoppedMark()?.uniforms.size.value.x).toBeCloseTo(rest * (1 + BEAT_GROWS))
    // It grows about its foot: the plate's lower edge stays on the corner.
    expect(stoppedMark()?.uniforms.align.value.toArray()).toEqual([0.5, 0])
    expect(invalidate).toHaveBeenCalled()
    clock += STOP_BEAT_MS * 3
    vi.mocked(invalidate).mockClear()
    frame()
    expect(stoppedMark()?.uniforms.size.value.x).toBe(rest)
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('stands still from the first frame where less motion is asked', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    stopAt('b')
    frame()
    clock += STOP_BEAT_MS / 2
    vi.mocked(invalidate).mockClear()
    frame()
    expect(stoppedMark()?.uniforms.size.value.x).toBe(markSize(true).width)
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('is the plain sign again, on the same foot, once the run has gone on', () => {
    const before = stamps().map(boxOf)
    stopAt('b')
    frame()
    standing.now = false
    frame()
    expect(stoppedMark()).toBeUndefined()
    expect(stamps().map(boxOf)).toEqual(before)
  })
})
