// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MockInstance } from 'vitest'
import type { UiZoom } from '../../api/view'
import { fakeCamera } from '../../commands/defs/testkit'
import type { FakeCamera } from '../../commands/defs/testkit'
import { driveByMovie } from '../../factory/movie/driving'
import { useRun } from '../../factory/runStore'
import { createDocument, createNode } from '../../model/defaults'
import { poseOfTurn, turnedAfter } from '../../model/slowTurn'
import type { ArchDocument, CameraPose } from '../../model/types'
import { useKeeping } from '../../persistence'
import { useTake } from '../../record/takeSession'
import { bridge } from '../../scene/bridge'
import { ANGLE_EPSILON } from '../../scene/stage/constants'
import { zoomView } from '../../remote/viewReach'
import { somethingPlays } from '../../sim/pulse'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { honourStartViews } from './startView'
import { endTurn, turnOnce } from './turnsOnce'

/**
 * The slow turn of a drawing that opens with one, on a stand-in stage whose frames the rows draw themselves, each
 * with the seconds it took: where the turn starts, what it sends the camera, and everything that ends it.
 */

const SAVED: CameraPose = { position: [820, 640, 560], target: [20, 0, -40], projection: 'perspective', zoom: 1 }
const SLANTED: CameraPose = { position: [300, 400, 500], target: [0, 0, 0], projection: 'orthographic', zoom: 1.5 }
const FLAT: CameraPose = { position: [40, 1000, 60], target: [40, 0, 60], projection: 'orthographic', zoom: 2.5 }
const ELSEWHERE: CameraPose = { position: [-300, 900, 100], target: [5, 0, 5], projection: 'perspective', zoom: 1 }
/** A camera through a lens that looks at the middle of the ground from 900 units, this many radians off upright. */
const leaning = (radians: number): CameraPose => ({ position: [Math.sin(radians) * 900, Math.cos(radians) * 900, 0], target: [0, 0, 0], projection: 'perspective', zoom: 1 })
/** A camera through a lens that looks at a point 900,000 units out from this far beside and above it: a millionth of that is 0.9 units. */
const farOut = (beside: number, above: number): CameraPose => ({ position: [9e5 + beside, above, 0], target: [9e5, 0, 0], projection: 'perspective', zoom: 1 })
/** A sixteenth of a second: a frame whose degrees add up with no rest. */
const FRAME = 1 / 16
/** What a person does that ends the turn. */
const ENDS_IT = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'gesturestart']

/** The frames that were asked for and are not drawn yet, and the clock of the stand-in stage in milliseconds. */
let asked: Map<number, FrameRequestCallback>
let clock: number
let camera: FakeCamera
let endHonouring: () => void
let add: MockInstance<typeof window.addEventListener>
let remove: MockInstance<typeof window.removeEventListener>

/** Draws one frame, this many seconds after the one before. */
function frame(seconds = FRAME): void {
  clock += seconds * 1000
  const due = [...asked.values()]
  asked.clear()
  for (const draw of due) draw(clock)
}

function frames(count: number): void {
  for (let drawn = 0; drawn < count; drawn++) frame()
}

/** A camera that stands where it was sent last and writes down what it was asked. */
function standingCamera(): FakeCamera {
  const stand = fakeCamera()
  let at = stand.getPose()
  return {
    ...stand,
    getPose: () => at,
    setPose: async (pose: CameraPose, options?: { animate?: boolean }) => {
      at = pose
      stand.calls.push(['setPose', pose, options])
    },
  }
}

/** A drawing with one shape whose start view looks through this camera and says, unless told otherwise, that it opens turning. */
function drawing(pose: CameraPose = SAVED, slowTurn = true): ArchDocument {
  const doc = createDocument('Turns')
  doc.nodes.n_a = createNode({ id: 'n_a', layerId: doc.layers[0].id })
  doc.views = [{ id: 'v_start', name: 'Start view', pose, start: true, ...(slowTurn ? { slowTurn: true as const } : {}) }]
  return doc
}

/** The drawing that turns, with a second saved view beside its start view. */
function drawingOfTwoViews(): ArchDocument {
  const doc = drawing()
  doc.views.push({ id: 'v_two', name: 'Second', pose: ELSEWHERE })
  return doc
}

/** The app starts on this drawing, with the turn handed in as the app hands it. */
function startOn(doc: ArchDocument, address = { namesViewMode: false, namesWorkspaceDiagram: false }): void {
  useDoc.getState().setDocument(doc)
  endHonouring = honourStartViews(address, turnOnce)
}

/**
 * The drawing comes onto the stage of an app that started on another, and the stage frames it: its start view is
 * shown. `meanwhile` happens while the stage still frames the drawing.
 */
function arrives(doc: ArchDocument, meanwhile: () => void = () => {}): void {
  startOn(createDocument('Plain'))
  useDoc.getState().setDocument(doc)
  meanwhile()
  frames(4)
}

/** The drawing arrives and its turn has gone this many frames. */
function turnsFor(count: number, doc = drawing()): void {
  arrives(doc)
  frame()
  frames(count)
}

/** The cameras the stage was sent to. */
const sent = () => camera.calls.filter(([name]) => name === 'setPose').map(([, pose, options]) => ({ pose, ...(options as object) }))
/** The camera of the turn after this many frames of it. */
const turned = (count: number, from = SAVED) => ({ pose: poseOfTurn(from, count * turnedAfter(0, FRAME)), animate: false })
/** What the window still listens to of what ends the turn. */
const listening = () =>
  add.mock.calls.filter(([type, hear]) => ENDS_IT.includes(type) && !remove.mock.calls.some(([gone, heard]) => gone === type && heard === hear)).map(([type]) => type)
/** The turn is over: the stage is asked for no frame, the window listens to nothing of it and the bridge of the scene holds no way to end it. */
function expectAtRest(): void {
  expect(asked.size).toBe(0)
  expect(listening()).toEqual([])
  expect('endTurn' in bridge).toBe(false)
}

/** What the system says of less motion. */
const lessMotion = (wanted: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: wanted && query === '(prefers-reduced-motion: reduce)' }))

/** Everything that the stage never turns under: how it comes about and how it goes. */
const NEVER: [string, () => void, () => void][] = [
  ['the system asks for less motion', () => lessMotion(true), () => lessMotion(false)],
  ['the app presents', () => useUI.setState({ presenting: true }), () => useUI.setState({ presenting: false })],
  ['a picture or a film is exported', () => useUI.setState({ exporting: true }), () => useUI.setState({ exporting: false })],
  [
    'something plays',
    () => {
      useRun.setState({ playing: true })
      expect(somethingPlays()).toBe(true)
    },
    () => useRun.setState({ playing: false }),
  ],
  ['a movie drives the stage', () => driveByMovie(true), () => driveByMovie(false)],
  ...(['recording', 'taken', 'playing', 'saving'] as const).map((phase): [string, () => void, () => void] => [
    `a take of Record is ${phase}`,
    () => useTake.setState({ phase }),
    () => useTake.setState({ phase: 'idle' }),
  ]),
]

beforeEach(() => {
  asked = new Map()
  clock = 0
  let last = 0
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => {
    asked.set(++last, draw)
    return last
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => void asked.delete(id))
  add = vi.spyOn(window, 'addEventListener')
  remove = vi.spyOn(window, 'removeEventListener')
  camera = standingCamera()
  bridge.camera = camera
  useUI.setState({ viewMode: '2d' })
  endHonouring = () => {}
})

afterEach(() => {
  window.dispatchEvent(new Event('keydown'))
  endHonouring()
  for (const [, , goes] of NEVER) goes()
  bridge.camera = null
  bridge.store = null
  useKeeping.setState({ viewRestored: false })
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a drawing that arrives with a start view in 3D that says it opens turning', () => {
  it('is sent the saved camera once and then, from the second frame of the turn on, one turned camera a frame, without a flight', () => {
    arrives(drawing())
    expect(sent()).toEqual([{ pose: SAVED, animate: false }])
    frame()
    expect(sent()).toHaveLength(1)
    frames(3)
    expect(sent()).toEqual([{ pose: SAVED, animate: false }, turned(1), turned(2), turned(3)])
  })

  it('turns through a lens without depth too, at its zoom', () => {
    turnsFor(2, drawing(SLANTED))
    expect(sent()).toEqual([{ pose: SLANTED, animate: false }, turned(1, SLANTED), turned(2, SLANTED)])
  })

  it('turns from the saved camera at every step, whatever the camera reads back', () => {
    turnsFor(40)
    expect(sent().at(-1)).toEqual(turned(40))
  })

  it('counts a frame of five seconds as a tenth of a second', () => {
    arrives(drawing())
    frame()
    frame(5)
    expect(sent().at(-1)).toEqual({ pose: poseOfTurn(SAVED, turnedAfter(0, 0.1)), animate: false })
  })

  it('listens on the window for a press, a key, a wheel, a touch and a pinch while it turns: on their way in, and eating nothing', () => {
    turnsFor(1)
    expect(listening()).toEqual(ENDS_IT)
    for (const type of ENDS_IT) expect(add).toHaveBeenCalledWith(type, expect.any(Function), { capture: true, passive: true })
  })

  it('stands at the saved camera after one whole turn, asks for no frame more and listens no longer', () => {
    turnsFor(960)
    expect(sent()).toHaveLength(961)
    expect(sent().at(-1)).toEqual({ pose: SAVED, animate: false })
    expectAtRest()
    frames(3)
    expect(sent()).toHaveLength(961)
  })
})

describe('the turn never starts', () => {
  it.each(NEVER)('while %s: no frame is asked for and nothing is listened to', (_what, comes) => {
    arrives(drawing(), comes)
    expectAtRest()
    frames(5)
    expect(sent()).toEqual([{ pose: SAVED, animate: false }])
    expectAtRest()
  })

  it('for a flat start view: the word stays and the drawing opens flat and still', () => {
    arrives(drawing(FLAT))
    expectAtRest()
    frames(5)
    expect(useUI.getState().viewMode).toBe('2d')
    expect(sent()).toEqual([{ pose: FLAT, animate: false }])
    expect(useDoc.getState().doc.views[0].slowTurn).toBe(true)
    expectAtRest()
  })

  it.each<[string, CameraPose]>([
    ['right over the point it looks at', leaning(0)],
    ['right under it', leaning(Math.PI)],
    ['over it, off upright by less than the least angle of the stage', leaning(ANGLE_EPSILON * 0.99)],
    ['under it, off upright by less than that', leaning(Math.PI - ANGLE_EPSILON * 0.99)],
    ['at the point it looks at', { ...SAVED, position: SAVED.target }],
    ['nearer to a far point than a millionth of how far out that point lies', farOut(0.5, 0.3)],
  ])('for a start view through a lens that stands %s: the drawing opens in 3D and still', (_where, pose) => {
    arrives(drawing(pose))
    expectAtRest()
    frames(5)
    expect(useUI.getState().viewMode).toBe('3d')
    expect(sent()).toEqual([{ pose, animate: false }])
    expectAtRest()
  })

  it('for a start view that does not say the word', () => {
    arrives(drawing(SAVED, false))
    expectAtRest()
    frames(5)
    expect(sent()).toEqual([{ pose: SAVED, animate: false }])
    expectAtRest()
  })

  it('for a start view that is passed over because nothing of the drawing would be in sight', () => {
    startOn(createDocument('Plain'))
    bridge.store = { getState: () => ({ size: { width: 1280, height: 720 }, invalidate: () => {} }) } as unknown as typeof bridge.store
    useDoc.getState().setDocument(drawing({ position: [1e7, 1e7, 1e7], target: [-1e7, -1e7, -1e7], projection: 'perspective', zoom: 1 }))
    frames(9)
    expect(sent()).toEqual([])
    expectAtRest()
  })

  it('after a reload of the tab: the drawing comes back still', () => {
    useKeeping.setState({ viewRestored: true })
    startOn(drawing())
    frames(9)
    expect(sent()).toEqual([])
    expectAtRest()
  })

  it('on a page whose address names a view mode, as every picture that the server takes', () => {
    useUI.setState({ viewMode: '3d' })
    startOn(drawing(), { namesViewMode: true, namesWorkspaceDiagram: false })
    frames(9)
    expect(sent()).toEqual([])
    expectAtRest()
  })

  it('for a drawing that comes back to a stage it has left', () => {
    const turning = drawing()
    turnsFor(2, turning)
    useDoc.getState().setDocument(createDocument('Another'))
    frames(6)
    const before = sent().length
    useDoc.getState().setDocument(turning)
    frames(9)
    expect(sent()).toHaveLength(before)
    expectAtRest()
  })
})

describe('the turn ends for good, the camera left where it is', () => {
  it.each(ENDS_IT)('at the first %s anywhere on the page, which goes on to whoever listens for it', (type) => {
    turnsFor(2)
    let heard: Event | null = null
    document.addEventListener(type, (event) => (heard = event))
    const event = new Event(type, { bubbles: true, cancelable: true })
    expect(document.body.dispatchEvent(event)).toBe(true)
    frames(5)
    expect(heard).toBe(event)
    expect(event.defaultPrevented).toBe(false)
    expect(sent()).toEqual([{ pose: SAVED, animate: false }, turned(1), turned(2)])
    expectAtRest()
  })

  it.each(NEVER)('the moment %s, and does not start again when that is over', (_what, comes, goes) => {
    turnsFor(2)
    comes()
    frames(2)
    goes()
    frames(3)
    expect(sent()).toEqual([{ pose: SAVED, animate: false }, turned(1), turned(2)])
    expectAtRest()
  })

  it.each<[string, CameraPose]>([
    ['sends the camera elsewhere', ELSEWHERE],
    ['moves the camera a hundredth of a unit', { ...poseOfTurn(SAVED, 2 * turnedAfter(0, FRAME)), position: [...poseOfTurn(SAVED, 2 * turnedAfter(0, FRAME)).position].map((at, axis) => (axis === 0 ? at + 0.01 : at)) as CameraPose['position'] }],
    ['changes the lens', { ...poseOfTurn(SAVED, 2 * turnedAfter(0, FRAME)), projection: 'orthographic' }],
  ])('when somebody else %s', (_what, theirs) => {
    turnsFor(2)
    void camera.setPose(theirs, { animate: true })
    frames(4)
    expect(sent()).toEqual([{ pose: SAVED, animate: false }, turned(1), turned(2), { pose: theirs, animate: true }])
    expectAtRest()
  })

  it('when somebody else changes the zoom of a lens without depth', () => {
    turnsFor(2, drawing(SLANTED))
    void camera.setPose({ ...turned(2, SLANTED).pose, zoom: 3 })
    frames(4)
    expect(sent()).toHaveLength(4)
    expectAtRest()
  })

  it.each<[string, () => void]>([
    ['is removed', () => useDoc.getState().removeView('v_start')],
    ['loses the mark of the start view to another view', () => void useDoc.getState().setStartView('v_two')],
    ['loses the mark of the start view', () => void useDoc.getState().setStartView(null)],
    ['no longer says that the drawing opens turning', () => useDoc.getState().apply((doc) => void delete doc.views[0].slowTurn)],
    ['is removed and comes back by Undo without the mark', () => (useDoc.getState().setStartView('v_two'), useDoc.getState().removeView('v_start'), useDoc.getState().undo())],
  ])('where it is, when the view that turns %s', (_what, happens) => {
    turnsFor(2, drawingOfTwoViews())
    happens()
    frames(4)
    expect(sent()).toEqual([{ pose: SAVED, animate: false }, turned(1), turned(2)])
    expectAtRest()
  })

  it.each<[string, UiZoom]>([
    ['a step in', 'in'],
    ['a step out', 'out'],
    ['to a per cent', 50],
  ])('when an agent zooms %s, before the camera has moved: through a lens too, whose distance the turn does not read', (_how, zoom) => {
    turnsFor(2)
    zoomView(zoom)
    expectAtRest()
    frames(4)
    expect(sent()).toEqual([{ pose: SAVED, animate: false }, turned(1), turned(2)])
    expect(camera.calls.filter(([name]) => name === 'zoomBy' || name === 'zoomTo')).toHaveLength(1)
  })

  it('when it is told to end, and telling it again or with no turn under way does nothing', () => {
    endTurn()
    turnsFor(2)
    endTurn()
    endTurn()
    frames(4)
    expect(sent()).toEqual([{ pose: SAVED, animate: false }, turned(1), turned(2)])
    expectAtRest()
  })

  it('when it is told to end by the bridge of the scene, where the way to end it stands only while it turns', () => {
    expect('endTurn' in bridge).toBe(false)
    turnsFor(2)
    bridge.endTurn?.()
    frames(4)
    expect(sent()).toEqual([{ pose: SAVED, animate: false }, turned(1), turned(2)])
    expectAtRest()
  })

  it('when another drawing takes the stage', () => {
    turnsFor(2)
    useDoc.getState().setDocument(createDocument('Another'))
    frames(6)
    expect(sent()).toEqual([{ pose: SAVED, animate: false }, turned(1), turned(2)])
    expectAtRest()
  })

  it('when the drawing goes inside one of its shapes, and does not start again on the way out', () => {
    turnsFor(2)
    useDoc.getState().createSubDiagram('n_a')
    useDoc.getState().enterDiagram('n_a')
    frames(2)
    useDoc.getState().exitDiagram()
    frames(6)
    expect(sent()).toEqual([{ pose: SAVED, animate: false }, turned(1), turned(2)])
    expectAtRest()
  })

  it('when the stage is turned flat', () => {
    turnsFor(2)
    useUI.getState().setViewMode('2d')
    frames(4)
    expect(sent()).toEqual([{ pose: SAVED, animate: false }, turned(1), turned(2)])
    expectAtRest()
  })

  it('when the stage has another camera', () => {
    turnsFor(2)
    bridge.camera = standingCamera()
    frames(4)
    expect(sent()).toEqual([{ pose: SAVED, animate: false }, turned(1), turned(2)])
    expectAtRest()
  })
})

describe('the turn goes on', () => {
  it('while another view of the drawing is removed and Undo brings it back', () => {
    turnsFor(2, drawingOfTwoViews())
    useDoc.getState().removeView('v_two')
    frame()
    useDoc.getState().undo()
    frame()
    expect(sent().slice(3)).toEqual([turned(3), turned(4)])
  })

  it.each<[string, CameraPose]>([
    ['off upright by a little more than the least angle of the stage', leaning(ANGLE_EPSILON * 1.01)],
    ['a little farther from a far point than a millionth of how far out it lies', farOut(1.5, 1)],
  ])('from its start for a lens that stands %s', (_where, pose) => {
    turnsFor(2, drawing(pose))
    expect(sent()).toEqual([{ pose, animate: false }, turned(1, pose), turned(2, pose)])
  })

  it('while a lens camera is read back from farther along its line of sight, as after the stage has changed its height', () => {
    turnsFor(2)
    const { position, target } = turned(2).pose
    const farther = position.map((at, axis) => target[axis] + 2 * (at - target[axis])) as CameraPose['position']
    camera.getPose = () => ({ ...turned(2).pose, position: farther })
    frame()
    expect(sent().at(-1)).toEqual(turned(3))
  })

  it('from its own saved camera when a second drawing that says the word takes the stage', () => {
    turnsFor(2)
    useDoc.getState().setDocument({ ...drawing(SLANTED), id: 'doc_second' })
    frames(4)
    frame()
    frames(2)
    expect(sent().slice(3)).toEqual([{ pose: SLANTED, animate: false }, turned(1, SLANTED), turned(2, SLANTED)])
    expect(listening()).toEqual(ENDS_IT)
  })
})
