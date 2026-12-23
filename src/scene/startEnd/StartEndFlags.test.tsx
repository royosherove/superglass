// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The scene's own "draw a frame": counted here, so that a test can say when the flags asked for one.
vi.mock('../bridge', async (original) => ({ ...(await original<typeof import('../bridge')>()), invalidate: vi.fn() }))
// Which shapes are a start or an end is asked at the one door of src/ui/startEnd: here a map of the test's own making, and a count of how often it was asked.
const page = vi.hoisted(() => ({ points: new Map<string, { start: 'said' | 'read' | null; end: 'said' | 'read' | null }>(), asked: 0 }))
vi.mock('../../ui/startEnd/onPage', () => ({
  pointsOnPage: () => {
    page.asked++
    return page.points
  },
}))
// The run's own stops are another test's.
vi.mock('../../factory/breakStop', () => ({ runStandsAtStop: () => false }))

import { useRun } from '../../factory'
import { createDocument, createNode } from '../../model/defaults'
import { nodeStandingTopY } from '../../model/geometry'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import type { ArchDocument, ID } from '../../model/types'
import { FIRST_SEAT } from '../../startEnd/flag/seats'
import { FLUTTER_MS, STEP_MS } from '../../startEnd/flag/wave'
import { useDoc } from '../../store/docStore'
import { setBreakpoints, useRunDebug } from '../../store/runDebug'
import { wearOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { chooseFlag, resetFlagChoice } from '../../ui/settings/startEndChoices'
import { invalidate } from '../bridge'
import { BreakMarks } from '../breakpoints/BreakMarks'
import { HOLD_MS } from '../breakpoints/breakRules'
import { stageFrame } from '../factory/frame'
import { createPlate } from '../factory/plate'
import type { PlateUniforms } from '../factory/plate'
import type { Box } from '../factory/plateLayout'
import { setTextBoxes, textBoxes, textBoxesOf } from '../factory/stageText'
import { hold, moved } from '../stage/testing/laterPlace'
import { chipBox } from './standsThere'
import { StartEndFlags } from './StartEndFlags'
import { flagPictures } from './startEndPaint'

/**
 * The start and end flags on the stage: the real component in a react-three-fiber scene with no graphics card
 * behind it, on a map of points of the test's own making. What is checked is which flags are drawn, where their
 * poles stand, how large they are, which picture of the wave each shows, what they ask of the stage and what
 * they say to its book; how a flag looks is seen in the app.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

/** Three boxes of 160 by 80 in a row on one layer; `b` is the middle one. */
function diagram(): ArchDocument {
  const doc = createDocument('flags')
  for (const [id, x] of [
    ['a', -300],
    ['b', 0],
    ['c', 300],
  ] as const) {
    const node = createNode({ id, kind: 'box', x, z: 0, layerId: doc.layers[0].id })
    node.size.width = 160
    node.size.depth = 80
    doc.nodes[id] = node
  }
  return doc
}

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
let clock = 0

const state = (): RootState => store.getState()
const doc = (): ArchDocument => useDoc.getState().doc
const START = { start: 'said', end: null } as const
const END = { start: null, end: 'read' } as const
const BOTH = { start: 'said', end: 'said' } as const

/** One drawing of the stage, `after` milliseconds of the wall clock later. */
function frame(after = 0): void {
  clock += after
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

interface Flag {
  shape: string
  seat: number
  kind: string
  size: string
  frame: number
  plain: boolean
  box: Box
  mesh: THREE.Mesh
  uniforms: PlateUniforms
  place: THREE.Vector3
}

/** The flags that are drawn, in the order they were placed. */
function flags(): Flag[] {
  const out: Flag[] = []
  state().scene.traverse((object) => {
    if (!/^start-end:/.test(object.name) || !object.visible) return
    const mesh = object as THREE.Mesh
    const standing = object.userData.standing as { shape: string; seat: number; place: THREE.Vector3 }
    const shows = object.userData.shows as { kind: string; size: string; frame: number; plain: boolean }
    out.push({ ...shows, shape: standing.shape, seat: standing.seat, place: standing.place, box: object.userData.box as Box, mesh, uniforms: (mesh.material as THREE.ShaderMaterial).uniforms as unknown as PlateUniforms })
  })
  return out
}
const flagOf = (shape: string): Flag => flags().find((flag) => flag.shape === shape)!

/** Where a point of the diagram is seen, in pixels of the stage. */
function seenAt(x: number, y: number, z: number): { x: number; y: number } {
  const p = new THREE.Vector3(x, y, z).project(state().camera)
  return { x: (p.x * 0.5 + 0.5) * 800, y: (0.5 - p.y * 0.5) * 600 }
}
const northWest = (shape: string): { x: number; y: number } => seenAt(doc().nodes[shape].position.x - 80, nodeStandingTopY(doc(), doc().nodes[shape]), -40)

/** Draws a flag's stamp: it says to the graphics card where it stands and how large, as it does before each drawing. */
const drawStamp = (flag: Flag): void => (flag.mesh.onBeforeRender as unknown as (renderer: unknown, scene: THREE.Object3D) => void)(null, state().scene)

/** The shape `b` made as wide as said, in units of the drawing. */
const narrowed = (width: number, more: Partial<ArchDocument['nodes'][string]> = {}): ArchDocument => ({ ...doc(), nodes: { ...doc().nodes, b: { ...doc().nodes.b, ...more, size: { ...doc().nodes.b.size, width } } } })

const crosses = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

function mount(scene = <StartEndFlags />): void {
  act(() => {
    store = root.render(scene)
  })
  frame()
}

/** The view at another zoom, and one drawing in it. */
function zoomTo(zoom: number): void {
  act(() => {
    state().camera.zoom = zoom
    state().camera.updateProjectionMatrix()
  })
  frame()
}

/** How many drawings the flags asked for by a timer while `ms` of the wall clock pass, each ask answered by a drawing. */
function drawingsAskedIn(ms: number): number {
  let asked = 0
  let left = ms
  while (vi.getTimerCount() > 0) {
    const from = Date.now()
    vi.advanceTimersToNextTimer()
    const waited = Date.now() - from
    left -= waited
    if (left < 0) break
    asked++
    frame(waited)
  }
  return asked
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
  // A step of the wave has just begun.
  clock = 100 * STEP_MS
  page.points = new Map()
  page.asked = 0
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  // A 2D canvas that draws nothing: jsdom has none to paint on.
  const context = { setTransform() {}, clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, fillStyle: '' }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} })
  stageFrame.width = 800
  stageFrame.height = 600
  stageFrame.pixelRatio.value = 1
  useUI.setState({ appMode: 'factory', exporting: false, presenting: false, diagramTransition: null, shownNodeIds: null, focusLayerIds: [], ghostLayerIds: [] })
  useUI.getState().setViewMode('2d')
  useRunDebug.setState({ kept: [], stopped: null, byStop: null, flowStopped: null })
  useRun.setState({ playing: false })
  resetFlagChoice()
  useDoc.getState().setDocument(diagram())
  for (const owner of ['names', 'hand', 'badges', 'breaks', 'caption', 'legend'] as const) setTextBoxes(owner, [])
  root = createRoot(document.createElement('canvas'))
  void root.configure(CONFIGURATION())
  vi.mocked(invalidate).mockClear()
})

afterEach(() => {
  act(() => root.unmount())
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('a start or an end flag, on the stage', () => {
  it('a drawing with no start and no end has nothing of the flags: no stamp, no picture, no box, and no drawing asked', () => {
    const before = flagPictures()
    mount()
    frame(500)
    expect(state().scene.getObjectByName('start-end:0')).toBeUndefined()
    expect(flagPictures()).toBe(before)
    expect(textBoxesOf('starts')).toEqual([])
    expect(invalidate).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('stands its pole on the shape’s north-west corner, at the height of its top, the cloth to the right: the foot is the box’s lower left corner', () => {
    page.points.set('b', START)
    mount()
    const [flag] = flags()
    expect(flags()).toHaveLength(1)
    expect(flag.place.toArray()).toEqual([-80, nodeStandingTopY(doc(), doc().nodes.b), -40])
    expect(flag.uniforms.align.value.toArray()).toEqual([0, 0])
    const foot = northWest('b')
    expect(flag.box).toEqual({ x: foot.x, y: foot.y - 46, width: 38, height: 46 })
    drawStamp(flag)
    expect([flag.uniforms.pinned.value, flag.uniforms.inWorld.value]).toEqual([1, 0])
    expect(flag.uniforms.anchor.value.toArray()).toEqual(flag.place.toArray())
  })

  it('flies a start cloth, an end cloth, or both on one pole: Large where the shape has room, 38 x 46 and 38 x 70', () => {
    page.points.set('a', START).set('b', END).set('c', BOTH)
    mount()
    expect(flags().map((flag) => [flag.shape, flag.kind, flag.size, flag.box.width, flag.box.height])).toEqual([
      ['a', 'start', 'large', 38, 46],
      ['b', 'end', 'large', 38, 46],
      ['c', 'both', 'large', 38, 70],
    ])
    expect(flagOf('c').uniforms.size.value.toArray()).toEqual([38, 70])
  })

  it('follows the drawing’s own scale: zoomed out it is as small beside its shape as at 100 per cent, in the very drawing the view moves in, and nearer than 100 per cent it is no larger', () => {
    page.points.set('b', START).set('c', BOTH)
    mount()
    frame(HOLD_MS + 1)
    zoomTo(0.5)
    expect(flags().map((flag) => [flag.size, flag.plain, flag.box.width, flag.box.height])).toEqual([
      ['large', false, 19, 23],
      ['large', false, 19, 35],
    ])
    // The picture is the one painted for the table's size: the stamp says how large it is drawn.
    drawStamp(flagOf('b'))
    expect(flagOf('b').uniforms.size.value.toArray()).toEqual([19, 23])
    zoomTo(2)
    expect(flags().map((flag) => [flag.box.width, flag.box.height])).toEqual([
      [38, 46],
      [38, 70],
    ])
  })

  it('stays a flag, 8 px across at the least, while its shape is 16 px across or more; on a smaller shape it is a plain mark, which does not wave and never goes entirely', () => {
    page.points.set('b', START)
    mount()
    frame(HOLD_MS + 1)
    // The shape is 24 px across: at the drawing's scale the flag would be 6.
    zoomTo(0.15)
    expect([flagOf('b').size, flagOf('b').plain, flagOf('b').box.width, flagOf('b').box.height]).toEqual(['large', false, 8, 10])
    // The shape is 8 px across.
    zoomTo(0.05)
    expect([flagOf('b').plain, flagOf('b').box.width, flagOf('b').box.height]).toEqual([true, 4, 5])
    // The view moves, so a flag would step: the mark stays on its one picture.
    frame(STEP_MS)
    expect(flagOf('b').frame).toBe(0)
    zoomTo(0.01)
    expect([flagOf('b').plain, flagOf('b').box.width, flagOf('b').box.height]).toEqual([true, 4, 5])
  })

  it('is Medium where its shape is small in the drawing itself, at every zoom, and takes another size of the table only when the view has come to rest', () => {
    act(() => useDoc.getState().setDocument(narrowed(40)))
    page.points.set('b', START)
    mount()
    frame(HOLD_MS + 1)
    expect([flagOf('b').size, flagOf('b').box.width, flagOf('b').box.height]).toEqual(['medium', 26, 32])
    // Zoomed out the shape is as small in the drawing as it was: Medium still, drawn smaller, and never more than half as wide as its shape's 20 px.
    zoomTo(0.5)
    frame(HOLD_MS + 1)
    const small = flagOf('b')
    expect([small.size, small.plain]).toEqual(['medium', false])
    expect(small.box.width).toBeGreaterThanOrEqual(8)
    expect(small.box.width).toBeLessThanOrEqual(10)
    expect(small.box.height).toBe(Math.round((32 * small.box.width) / 26))
    // Nearer than 100 per cent the shape has room for Large: the view has just moved, so the flag keeps the size it wore.
    zoomTo(2)
    expect(flagOf('b').size).toBe('medium')
    frame(HOLD_MS + 1)
    expect([flagOf('b').size, flagOf('b').box.width, flagOf('b').box.height]).toEqual(['large', 38, 46])
  })

  it('is never wider than its shape is on the page', () => {
    act(() => useDoc.getState().setDocument(narrowed(20)))
    page.points.set('b', START)
    mount()
    // Medium is 26 wide in the table: on a shape 20 wide it is drawn as wide as the shape's drawn corners leave it, in the same form.
    const { size, box } = flagOf('b')
    expect(size).toBe('medium')
    expect(box.width).toBeLessThanOrEqual(20)
    expect(box.width).toBeGreaterThanOrEqual(18)
    expect(box.height).toBe(Math.round((32 * box.width) / 26))
  })

  it('asks for one drawing when a view that moved has come to rest, though nothing else draws: the flags take their size of the table and their places anew then', () => {
    page.points.set('b', START)
    chooseFlag('motion', 'still')
    mount()
    frame(HOLD_MS + 1)
    zoomTo(0.15)
    expect(vi.getTimerCount()).toBe(1)
    expect(drawingsAskedIn(1000)).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('is drawn over the names and the breakpoints’ marks, with no depth test, and takes no pointer', () => {
    page.points.set('b', START)
    mount()
    const { mesh } = flagOf('b')
    expect(mesh.renderOrder).toBe(92)
    expect((mesh.material as THREE.ShaderMaterial).depthTest).toBe(false)
    const hits: THREE.Intersection[] = []
    mesh.raycast(new THREE.Raycaster(), hits)
    expect(hits).toEqual([])
  })

  it('says its boxes to the stage’s book under "starts", in no answer of the whole book, and takes them back when the shape is no start', () => {
    page.points.set('a', START).set('b', END)
    mount()
    expect(textBoxesOf('starts')).toEqual([flagOf('a').box, flagOf('b').box])
    expect(textBoxes()).toEqual([])
    page.points = new Map()
    frame()
    expect(flags()).toHaveLength(0)
    expect(textBoxesOf('starts')).toEqual([])
  })

  it('a breakpoint set on a flagged shape moves the flag in that same drawing, and never the mark', () => {
    page.points.set('b', START)
    mount(
      <>
        <BreakMarks />
        <StartEndFlags />
      </>,
    )
    expect(flagOf('b').seat).toBe(0)
    setBreakpoints(doc(), ['b'], true)
    frame()
    const [mark] = textBoxesOf('breaks')
    expect(mark).toBeDefined()
    expect(flagOf('b').seat).not.toBe(0)
    expect(crosses(flagOf('b').box, mark)).toBe(false)
    frame()
    frame()
    expect(textBoxesOf('breaks')).toEqual([mark])
  })

  it('stands on no name: where a name lies on its corner it goes to the head of its own shape’s name, and no name moves', () => {
    page.points.set('b', START)
    const corner = seenAt(-80, 0, -40)
    const names = [{ x: corner.x - 10, y: corner.y - 20, width: 60, height: 16 }]
    setTextBoxes('names', names)
    mount()
    expect(flagOf('b').seat).not.toBe(0)
    expect(crosses(flagOf('b').box, names[0])).toBe(false)
    expect(textBoxesOf('names')).toEqual(names)
  })

  it('goes back to its north-west corner when the view has come to rest and that corner is free again: it holds another place only while the view moves', () => {
    page.points.set('b', START)
    const corner = seenAt(-80, 0, -40)
    setTextBoxes('names', [{ x: corner.x - 10, y: corner.y - 20, width: 60, height: 16 }])
    mount()
    frame(HOLD_MS + 1)
    expect(flagOf('b').seat).not.toBe(0)
    const away = flagOf('b').seat
    // The name has gone and the view pans: the flag keeps the place it has.
    setTextBoxes('names', [])
    act(() => {
      state().camera.position.x += 5
      state().camera.updateMatrixWorld()
    })
    frame(10)
    expect(flagOf('b').seat).toBe(away)
    frame(HOLD_MS + 1)
    expect(flagOf('b').seat).toBe(0)
  })

  it('at rest leaves a place each time a name comes to lie on it: it never stays on a name while another place is free', () => {
    page.points.set('b', START)
    mount()
    frame(HOLD_MS + 1)
    expect(flagOf('b').seat).toBe(0)
    for (let times = 0; times < 3; times++) {
      const under = flagOf('b').box
      const name = { x: under.x + 4, y: under.y + 10, width: 40, height: 16 }
      setTextBoxes('names', [name])
      frame(50)
      expect(crosses(flagOf('b').box, name), `the ${times + 1}. time`).toBe(false)
    }
  })

  it('at rest is back on its north-west corner in the drawing after the name that lay there has gone: the same drawing in the same view shows a flag at the same place, whatever lay there before', () => {
    page.points.set('b', START)
    const corner = northWest('b')
    setTextBoxes('names', [{ x: corner.x - 10, y: corner.y - 20, width: 60, height: 16 }])
    mount()
    frame(HOLD_MS + 1)
    expect(flagOf('b').seat).not.toBe(0)
    setTextBoxes('names', [])
    frame(50)
    expect(flagOf('b').seat).toBe(0)
    expect(flagOf('b').box.x).toBeCloseTo(corner.x)
  })

  it('holds its place through a moving view though names sweep over it, and takes its place anew when the view has come to rest', () => {
    page.points.set('b', START)
    mount()
    frame(HOLD_MS + 1)
    const seats: number[] = []
    for (let moves = 0; moves < 30; moves++) {
      const under = flagOf('b').box
      setTextBoxes('names', [{ x: under.x + 4, y: under.y + 10, width: 40, height: 16 }])
      act(() => {
        state().camera.position.x += 1
        state().camera.updateMatrixWorld()
      })
      frame(40)
      seats.push(flagOf('b').seat)
    }
    expect(new Set(seats)).toEqual(new Set([0]))
    frame(HOLD_MS + 1)
    expect(flagOf('b').seat).not.toBe(0)
    expect(crosses(flagOf('b').box, textBoxesOf('names')[0])).toBe(false)
  })

  it.each(['caption', 'legend'] as const)('stands on no %s: where its plate lies on the flag’s corner the flag takes a place clear of it, and is back when the plate has gone', (owner) => {
    page.points.set('b', START)
    mount()
    expect(flagOf('b').seat).toBe(0)
    const corner = northWest('b')
    const plate = { x: corner.x - 10, y: corner.y - 20, width: 60, height: 16 }
    setTextBoxes(owner, [plate])
    frame()
    expect(flagOf('b').seat).not.toBe(0)
    expect(crosses(flagOf('b').box, plate)).toBe(false)
    setTextBoxes(owner, [])
    frame()
    expect(flagOf('b').seat).toBe(0)
  })

  it('leaves a place the caption comes to lie on at once, also while the view moves: a film’s camera never carries a flag over a caption', () => {
    page.points.set('b', START)
    mount()
    frame(HOLD_MS + 1)
    for (let moves = 0; moves < 10; moves++) {
      const under = flagOf('b').box
      setTextBoxes('caption', [{ x: under.x + 4, y: under.y + 10, width: 40, height: 16 }])
      act(() => {
        state().camera.position.x += 1
        state().camera.updateMatrixWorld()
      })
      frame(40)
      expect(crosses(flagOf('b').box, textBoxesOf('caption')[0]), `move ${moves}`).toBe(false)
    }
  })

  it('is not drawn where every place it has lies under the caption, and stands again when the caption has gone', () => {
    page.points.set('b', START)
    mount()
    setTextBoxes('caption', [{ x: 0, y: 0, width: 800, height: 600 }])
    frame()
    expect(flags()).toEqual([])
    expect(textBoxesOf('starts')).toEqual([])
    setTextBoxes('caption', [])
    frame()
    expect(flagOf('b').seat).toBe(0)
  })

  it('while a run plays leaves a place only when something comes to stand there: it does not go back while the run plays, and does when it stops', () => {
    page.points.set('b', START)
    mount()
    frame(HOLD_MS + 1)
    const corner = flagOf('b').box
    act(() => useRun.setState({ playing: true }))
    setTextBoxes('names', [{ x: corner.x + 4, y: corner.y + 10, width: 40, height: 16 }])
    frame(50)
    const away = flagOf('b').seat
    expect(away).not.toBe(0)
    setTextBoxes('names', [])
    frame(50)
    expect(flagOf('b').seat).toBe(away)
    act(() => useRun.setState({ playing: false }))
    frame(50)
    expect(flagOf('b').seat).toBe(0)
  })

  it('lies on a line under a shape before it lies on a name: where no place is clear of both it takes the first that is clear of every name', () => {
    page.points.set('b', START)
    mount()
    frame(HOLD_MS + 1)
    const corner = flagOf('b').box
    // A line under a shape lies on the north-west corner, and a name over the whole stage but that corner's column.
    setTextBoxes('badges', [{ x: corner.x + 4, y: corner.y + 10, width: 12, height: 8 }])
    setTextBoxes('names', [
      { x: 0, y: 0, width: corner.x - 1, height: 600 },
      { x: corner.x + corner.width + 1, y: 0, width: 800, height: 600 },
      { x: 0, y: corner.y + corner.height + 1, width: 800, height: 600 },
    ])
    frame(50)
    expect(flagOf('b').seat).toBe(0)
  })

  it('hides no neighbour’s shape where its own shape has a place clear of them: it leaves the north-west corner a neighbour stands at', () => {
    const above = createNode({ id: 'above', kind: 'box', x: -60, z: -100, layerId: doc().layers[0].id })
    above.size.width = 160
    above.size.depth = 80
    act(() => useDoc.getState().setDocument({ ...doc(), nodes: { ...doc().nodes, above } }))
    page.points.set('b', START)
    mount()
    frame(HOLD_MS + 1)
    const neighbour = { x: 400 - 60 - 80, y: 300 - 100 - 40, width: 160, height: 80 }
    expect(flagOf('b').seat).toBe(3)
    expect(crosses(flagOf('b').box, neighbour)).toBe(false)
  })

  it('a name comes before a neighbour’s shape: where every place lies on a name or a neighbour, the flag stands on no name', () => {
    const above = createNode({ id: 'above', kind: 'box', x: -60, z: -100, layerId: doc().layers[0].id })
    above.size.width = 160
    above.size.depth = 80
    act(() => useDoc.getState().setDocument({ ...doc(), nodes: { ...doc().nodes, above } }))
    page.points.set('b', START)
    // Names lie on the two southern corners' places; the north-west corner's lies on the neighbour alone.
    const southEast = seenAt(80, 0, 40)
    const southWest = seenAt(-80, 0, 40)
    const names = [
      { x: southEast.x, y: southEast.y - 30, width: 40, height: 16 },
      { x: southWest.x, y: southWest.y - 30, width: 40, height: 16 },
    ]
    setTextBoxes('names', names)
    mount()
    frame(HOLD_MS + 1)
    expect(flagOf('b').seat).toBe(0)
    for (const name of names) expect(crosses(flagOf('b').box, name)).toBe(false)
  })

  it('two neighbours a flag’s width apart: the second flag keeps off the first, placed before it', () => {
    const near = createNode({ id: 'near', kind: 'box', x: 30, z: 0, layerId: doc().layers[0].id })
    near.size.width = 160
    near.size.depth = 80
    act(() => useDoc.getState().setDocument({ ...doc(), nodes: { ...doc().nodes, near } }))
    page.points.set('b', START).set('near', END)
    mount()
    expect(flagOf('b').seat).toBe(0)
    expect(flagOf('near').seat).not.toBe(0)
    expect(crosses(flagOf('b').box, flagOf('near').box)).toBe(false)
  })

  it('forty flags move no name: the book’s answer is the same with them and without, and no flag lies on a name', () => {
    const nodes: ArchDocument['nodes'] = {}
    const names: Box[] = []
    for (let index = 0; index < 40; index++) {
      const node = createNode({ id: `n${index}`, kind: 'box', x: -350 + (index % 8) * 100, z: -200 + Math.floor(index / 8) * 100, layerId: doc().layers[0].id })
      node.size.width = 30
      node.size.depth = 24
      nodes[node.id] = node
      page.points.set(node.id, index % 2 === 0 ? START : END)
    }
    act(() => useDoc.getState().setDocument({ ...doc(), nodes }))
    for (const node of Object.values(nodes)) {
      const under = seenAt(node.position.x, 0, node.position.z + 12)
      names.push({ x: under.x - 24, y: under.y + 4, width: 48, height: 16 })
    }
    setTextBoxes('names', names)
    const without = textBoxes()
    mount()
    frame()
    expect(flags()).toHaveLength(40)
    expect(textBoxes()).toEqual(without)
    expect(textBoxesOf('names')).toEqual(names)
    for (const flag of flags()) expect(names.some((name) => crosses(flag.box, name)), flag.shape).toBe(false)
    const boxes = flags().map((flag) => flag.box)
    expect(boxes.some((box, index) => boxes.some((other, at) => at > index && crosses(box, other)))).toBe(false)
  })

  it('has no flag at a shape on a hidden layer, nor while a diagram opens or closes', () => {
    page.points.set('a', START).set('b', END)
    mount()
    expect(flags()).toHaveLength(2)
    act(() => useDoc.getState().setDocument({ ...doc(), layers: doc().layers.map((layer) => ({ ...layer, visible: false })) }))
    frame()
    expect(flags()).toHaveLength(0)
    act(() => useDoc.getState().setDocument(diagram()))
    act(() => useUI.setState({ diagramTransition: 'entering' }))
    frame()
    expect(flags()).toHaveLength(0)
    act(() => useUI.setState({ diagramTransition: null }))
    frame()
    expect(flags()).toHaveLength(2)
  })

  it('covers no chip: a small shape that holds a diagram and is a start itself keeps its chip clear, where its corner is taken too', () => {
    act(() => useDoc.getState().setDocument(narrowed(30, { explodesTo: 'inner' })))
    page.points.set('b', START)
    mount()
    frame(HOLD_MS + 1)
    const corner = seenAt(-15, nodeStandingTopY(doc(), doc().nodes.b), -40)
    setTextBoxes('names', [{ x: corner.x - 2, y: corner.y - 30, width: 30, height: 28 }])
    frame()
    frame()
    const chip = chipBox(doc().nodes.b, nodeStandingTopY(doc(), doc().nodes.b), flagOf('b').mesh.parent as THREE.Group, state().camera, 800, 600)!
    expect(chip.width).toBeGreaterThan(0)
    expect(flagOf('b').seat).not.toBe(0)
    expect(crosses(flagOf('b').box, chip)).toBe(false)
  })

  it('covers no warning mark of Build: where one stands at the north-east corner of a small shape the flag goes to the head of its shape’s name', () => {
    act(() => useDoc.getState().setDocument(narrowed(30)))
    page.points.set('b', START)
    mount()
    frame(HOLD_MS + 1)
    expect(flagOf('b').seat).toBe(0)
    // The shape's readable name, as the names leave it in the scene and in the book.
    const under = seenAt(0, 0, 40)
    const name = { x: under.x - 24, y: under.y + 4, width: 48, height: 16 }
    const names = new THREE.Group()
    names.name = 'shape-names'
    const plate = new THREE.Mesh()
    plate.name = 'name:b'
    plate.userData.box = name
    names.add(plate)
    setTextBoxes('names', [name])
    // Build's marks as StationBadges leaves them in the scene: a group whose first child is named, and a plate for each mark.
    const marks = new THREE.Group()
    const first = new THREE.Mesh()
    first.name = 'badges:first'
    const warning = createPlate({ order: 60, depthTest: false })
    warning.mesh.name = 'mark:b'
    warning.mesh.visible = true
    warning.uniforms.anchor.value.set(15, nodeStandingTopY(doc(), doc().nodes.b), -40)
    warning.uniforms.size.value.set(14, 14)
    marks.add(first, warning.mesh)
    act(() => void state().scene.add(marks, names))
    frame()
    frame()
    const at = seenAt(15, 0, -40)
    expect(flagOf('b').seat).toBe(1)
    expect(crosses(flagOf('b').box, { x: at.x - 7, y: at.y - 7, width: 14, height: 14 })).toBe(false)
    expect(crosses(flagOf('b').box, name)).toBe(false)
    // At its name the flag is fixed to the page where the name stands in the drawing that is made.
    drawStamp(flagOf('b'))
    expect(flagOf('b').uniforms.pinned.value).toBe(0)
    expect(flagOf('b').uniforms.anchor.value.x).toBeCloseTo((name.x - 2 - 26) / 800)
    expect(flagOf('b').uniforms.anchor.value.y).toBeCloseTo(1 - (name.y + name.height) / 600)
  })

  it('"Shown: Never": no flag on any drawing, and which shapes are points is not asked', () => {
    page.points.set('a', START).set('b', END)
    chooseFlag('shown', 'never')
    mount()
    frame()
    expect(flags()).toHaveLength(0)
    expect(page.asked).toBe(0)
    expect(textBoxesOf('starts')).toEqual([])
    act(() => chooseFlag('shown', 'always'))
    frame()
    expect(flags()).toHaveLength(2)
  })

  it('leaves nothing of the flags in the scene once none is worn: after "Shown: Never", and after the last start is taken back', () => {
    const inScene = (): number => {
      let stamps = 0
      state().scene.traverse((object) => {
        if (/^start-end:/.test(object.name)) stamps++
      })
      return stamps
    }
    page.points.set('a', START).set('b', END)
    mount()
    frame()
    expect(inScene()).toBe(2)
    act(() => chooseFlag('shown', 'never'))
    frame()
    expect(inScene()).toBe(0)
    act(() => chooseFlag('shown', 'always'))
    frame()
    expect(flags()).toHaveLength(2)
    page.points.clear()
    frame()
    expect(inScene()).toBe(0)
  })

  it('is in a picture and a film, standing still on picture one', () => {
    page.points.set('b', START)
    chooseFlag('motion', 'always')
    mount()
    act(() => useUI.setState({ exporting: true }))
    for (let step = 0; step < 6; step++) {
      frame(STEP_MS)
      expect(flagOf('b').frame).toBe(0)
    }
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('the motion of a flag, on the stage', () => {
  it('a flag that newly stands flutters for two seconds through all four pictures, one drawing asked a step, then stands and asks for none', () => {
    page.points.set('b', START)
    mount()
    const seen = new Set<number>([flagOf('b').frame])
    let asked = 0
    while (vi.getTimerCount() > 0) {
      const from = Date.now()
      vi.advanceTimersToNextTimer()
      frame(Date.now() - from)
      seen.add(flagOf('b').frame)
      asked++
    }
    expect(seen).toEqual(new Set([0, 1, 2, 3]))
    expect(asked).toBeGreaterThanOrEqual(Math.floor(FLUTTER_MS / STEP_MS))
    expect(asked).toBeLessThanOrEqual(14)
    expect(clock - 100 * STEP_MS).toBeLessThan(FLUTTER_MS + STEP_MS + 2)
    expect(flagOf('b').frame).toBe(0)
    // At rest: a lone drawing (a hover, a selection) keeps the picture and asks for nothing.
    vi.mocked(invalidate).mockClear()
    for (let lone = 0; lone < 10; lone++) {
      frame(70)
      expect(flagOf('b').frame).toBe(0)
    }
    expect(invalidate).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not flutter because another shape was edited, and does when its own shape becomes an end as well', () => {
    page.points.set('b', START)
    mount()
    frame(FLUTTER_MS + STEP_MS)
    expect(flagOf('b').frame).toBe(0)
    act(() => useDoc.getState().updateNode('a', { label: 'Another name' }))
    for (let step = 0; step < 4; step++) {
      frame(STEP_MS)
      expect(flagOf('b').frame).toBe(0)
    }
    expect(vi.getTimerCount()).toBe(0)
    page.points = new Map([['b', BOTH]])
    const seen = new Set<number>()
    for (let step = 0; step < 4; step++) {
      frame(STEP_MS)
      seen.add(flagOf('b').frame)
    }
    expect(seen.size).toBe(4)
  })

  it('flutters anew when the view turns between flat and 3D', () => {
    page.points.set('b', START)
    mount()
    frame(FLUTTER_MS + STEP_MS)
    act(() => useUI.getState().setViewMode('3d'))
    const seen = new Set<number>()
    for (let step = 0; step < 4; step++) {
      frame(STEP_MS)
      seen.add(flagOf('b').frame)
    }
    expect(seen.size).toBe(4)
  })

  it('steps while a run plays, at no ask of its own, and returns to picture one when the run stops', () => {
    page.points.set('b', START)
    mount()
    frame(FLUTTER_MS + STEP_MS)
    expect(vi.getTimerCount()).toBe(0)
    act(() => useRun.setState({ playing: true }))
    const seen = new Set<number>()
    for (let step = 0; step < 4; step++) {
      frame(STEP_MS)
      seen.add(flagOf('b').frame)
    }
    expect(seen.size).toBe(4)
    expect(vi.getTimerCount()).toBe(0)
    vi.mocked(invalidate).mockClear()
    act(() => useRun.setState({ playing: false }))
    // The end of the run asks for the one drawing that shows picture one.
    expect(invalidate).toHaveBeenCalled()
    frame(1)
    expect(flagOf('b').frame).toBe(0)
  })

  it('steps while the view moves, and returns to picture one by a drawing of its own asking when the view has come to rest', () => {
    page.points.set('b', START)
    mount()
    frame(FLUTTER_MS + STEP_MS)
    const seen = new Set<number>()
    for (let step = 0; step < 4; step++) {
      act(() => {
        state().camera.position.x += 5
        state().camera.updateMatrixWorld()
      })
      frame(STEP_MS)
      seen.add(flagOf('b').frame)
    }
    expect(seen.size).toBe(4)
    expect(drawingsAskedIn(2000)).toBe(1)
    expect(flagOf('b').frame).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('"Keeps waving": one drawing a step for as long as it shows, at most seven a second, and neighbours do not wave as one', () => {
    page.points.set('a', START).set('b', START).set('c', END)
    chooseFlag('motion', 'always')
    mount()
    frame(FLUTTER_MS + STEP_MS)
    const asked = drawingsAskedIn(3000)
    expect(asked).toBeGreaterThanOrEqual(17)
    expect(asked).toBeLessThanOrEqual(21)
    expect(new Set(flags().map((flag) => flag.frame)).size).toBeGreaterThan(1)
  })

  it('"Still", and less motion asked of the system with any motion chosen: no picture changes and nothing is asked', () => {
    page.points.set('b', START)
    chooseFlag('motion', 'still')
    mount()
    for (let step = 0; step < 8; step++) {
      frame(STEP_MS)
      expect(flagOf('b').frame).toBe(0)
    }
    expect(vi.getTimerCount()).toBe(0)
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    for (const motion of ['little', 'always'] as const) {
      act(() => chooseFlag('motion', motion))
      page.points = new Map([['b', motion === 'little' ? END : BOTH]])
      for (let step = 0; step < 8; step++) {
        frame(STEP_MS)
        expect(flagOf('b').frame, motion).toBe(0)
      }
      expect(vi.getTimerCount(), motion).toBe(0)
    }
  })

  it('paints nothing at a step: after its four pictures 300 steps of the wave paint none, and make no stamp and no material', () => {
    page.points.set('a', START).set('b', START)
    chooseFlag('motion', 'always')
    mount()
    for (let step = 0; step < 8; step++) frame(STEP_MS)
    const painted = flagPictures()
    const materials = new Set(flags().map((flag) => flag.mesh.material))
    const stamps = flags().map((flag) => flag.mesh)
    for (let step = 0; step < 300; step++) {
      frame(STEP_MS)
      materials.add(flagOf('a').mesh.material).add(flagOf('b').mesh.material)
    }
    expect(flagPictures()).toBe(painted)
    expect(materials.size).toBeLessThanOrEqual(4)
    expect(flags().map((flag) => flag.mesh)).toEqual(stamps)
  })

  it('the stage follows a choice of a look at once: the pictures are painted anew for it, once', () => {
    page.points.set('b', START)
    chooseFlag('motion', 'still')
    mount()
    const painted = flagPictures()
    vi.mocked(invalidate).mockClear()
    act(() => chooseFlag('start', 'plain'))
    expect(invalidate).toHaveBeenCalled()
    frame()
    frame()
    expect(flagPictures()).toBe(painted + 1)
  })
})

describe('the flags while a phase is shown from which on a shape is drawn otherwise', () => {
  const { today: FIRST, pilot: LATER } = FIXTURE_PHASES
  /** A shape of the first phase, an empty place north of its row, and a footprint that is not its own. */
  const FLAGGED = 'n_review'
  const NORTH = { x: 72, z: -156 }
  const SMALLER = { width: 76, depth: 58 }
  /** A shape of every phase that stands two steps west of the flagged one in the file. */
  const NEIGHBOUR = 'n_build'
  /** A shape that is not there before the later phase. */
  const COMES_LATER = 'n_reviewer_agent'

  afterEach(() => {
    act(() => {
      wearOnStage(new Map())
      hold(null)
    })
  })

  /** The drawing of three phases with the flagged shape at that footprint: said of a phase on, or in the file itself. */
  function sized(from: ID | null): ArchDocument {
    const drawing = phasesFixture()
    if (from === null) Object.assign(drawing.nodes[FLAGGED].size, SMALLER)
    else drawing.nodes[FLAGGED].later = [{ from, size: { ...SMALLER } }]
    return drawing
  }

  /** The flag of that shape as it stands now: its pole, its seat, its size, its room, its box and what the book has under "starts". Null where the shape wears none. */
  function standing(shape: ID = FLAGGED) {
    const flag = flags().find((one) => one.shape === shape)
    return flag ? { pole: flag.place.toArray(), seat: flag.seat, size: flag.size, room: (flag.mesh.userData.standing as { room: unknown }).room, box: flag.box, starts: textBoxesOf('starts') } : null
  }

  /** That flag once that drawing has come to rest with that phase shown and that shape a start; nothing is remembered from the drawing before, since a drawing with no point forgets every flag. */
  function said(drawing: ArchDocument, phase: ID | null, shape: ID = FLAGGED) {
    page.points = new Map()
    frame()
    act(() => {
      useDoc.getState().setDocument(drawing)
      hold(phase)
    })
    page.points = new Map([[shape, START]])
    frame()
    frame(HOLD_MS + FLUTTER_MS + STEP_MS)
    frame()
    return standing(shape)
  }

  it.each([
    ['stands in another place', (from: ID | null) => moved(FLAGGED, NORTH, from)],
    ['has another size', sized],
  ])('stands its pole at the corner of the shape as drawn, with the seat, the room and the box of a drawing whose file has the shape so, where the shape %s from the phase shown on', (_, differing) => {
    mount()
    const drawn = said(differing(LATER), LATER)
    expect(drawn).not.toBeNull()
    expect(drawn).toEqual(said(differing(null), LATER))
    expect(drawn).not.toEqual(said(phasesFixture(), LATER))
  })

  it.each([
    ['no phase', null],
    ['the first phase', FIRST],
  ])('with %s shown it says, to the number, what it says on the drawing without the entry', (_, phase) => {
    mount()
    const plain = said(phasesFixture(), phase)
    expect(plain).not.toBeNull()
    expect(said(moved(FLAGGED, NORTH, LATER), phase)).toEqual(plain)
    expect(said(sized(LATER), phase)).toEqual(plain)
  })

  it('stands where it stood while a story gives its shape another name, state and fill colour', () => {
    mount()
    const plain = said(phasesFixture(), null)
    expect(plain).not.toBeNull()
    act(() => wearOnStage(new Map([[FLAGGED, { label: 'Second reading', state: 'waiting', style: { fill: '#2f6f8f' } }]])))
    frame()
    expect(standing()).toEqual(plain)
    expect(said(phasesFixture(), null)).toEqual(plain)
  })

  it('keeps off a neighbour where the phase shown draws it, and not off the place where only the file has it', () => {
    mount()
    const plain = said(phasesFixture(), LATER)!
    expect(plain.seat).toBe(FIRST_SEAT)
    // The neighbour north of the corner that the pole stands at: over the first place of the flag and over no other.
    const corner = { x: plain.pole[0] - 40, z: plain.pole[2] - 60 }
    expect(said(moved(NEIGHBOUR, corner, LATER), LATER)!.seat).not.toBe(FIRST_SEAT)
    // The other way about: the file has the neighbour on that corner, and from the later phase on it stands back in its row.
    const back = phasesFixture().nodes[NEIGHBOUR].position
    const fileHasItThere = moved(NEIGHBOUR, corner, null)
    fileHasItThere.nodes[NEIGHBOUR].later = [{ from: LATER, position: { x: back.x, z: back.z } }]
    expect(said(fileHasItThere, LATER)).toEqual(plain)
    expect(said(fileHasItThere, FIRST)!.seat).not.toBe(FIRST_SEAT)
  })

  it('flies none at a shape that is not there in the phase shown, and one from its phase on', () => {
    mount()
    expect(said(phasesFixture(), FIRST, COMES_LATER)).toBeNull()
    expect(textBoxesOf('starts')).toEqual([])
    expect(said(phasesFixture(), LATER, COMES_LATER)).not.toBeNull()
  })

  it('goes with its shape at a press on a phase and does not flutter anew', () => {
    mount()
    const before = said(moved(FLAGGED, NORTH, LATER), FIRST)!
    act(() => hold(LATER))
    frame()
    const home = phasesFixture().nodes[FLAGGED].position
    const { pole } = standing()!
    expect([pole[0] - before.pole[0], pole[2] - before.pole[2]]).toEqual([NORTH.x - home.x, NORTH.z - home.z])
    // A flag that newly stands shows a picture a step and asks for each: this one stays on picture one and asks for none.
    for (let step = 0; step < 4; step++) {
      frame(STEP_MS)
      expect(flagOf(FLAGGED).frame).toBe(0)
    }
    expect(vi.getTimerCount()).toBe(0)
  })

  it('comes to rest while a later phase stays: no more drawings asked than while no phase is shown, by the book or by a timer', () => {
    mount()
    /** What the flags asked for in ten drawings in which nothing changed. */
    const stirredAt = (phase: ID | null): { asked: number; timers: number } => {
      said(moved(FLAGGED, NORTH, LATER), phase)
      vi.mocked(invalidate).mockClear()
      for (let lone = 0; lone < 10; lone++) frame(70)
      return { asked: vi.mocked(invalidate).mock.calls.length, timers: vi.getTimerCount() }
    }
    expect(stirredAt(LATER)).toEqual(stirredAt(null))
    expect(stirredAt(LATER)).toEqual({ asked: 0, timers: 0 })
  })
})
