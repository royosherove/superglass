// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { DID, HAND_WAIT_MS, refusedBecause, TOO_MANY_CAMERA_FLIGHTS } from '../api/view'
import { createDocument } from '../model/defaults'
import type { ArchDocument, CameraPose } from '../model/types'
import { discardTake, startTake, stopTake, useTake } from '../record/takeSession'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { applyAndTell } from './uiActions'

/**
 * The phase in hand and a whole pose of the camera as a program asks for them on a page: what the page then
 * holds, what it drops, that the tab stays where it is, and that a take which is being recorded holds both as
 * it holds a press and a turn of the person.
 */

/** A depot drawn in three phases, p1 to p3. */
const depot = (): ArchDocument =>
  applyOps(createDocument('Depot'), [
    { op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' },
    { op: 'setPhase', name: 'Today' },
    { op: 'setPhase', name: 'Trial yard' },
    { op: 'setPhase', name: 'Whole port' },
  ]).doc

const above: CameraPose = { position: [120, 640, -80], target: [120, 0, -80], projection: 'orthographic', zoom: 2.5 }
const fromTheSide: CameraPose = { position: [400, 300, 500], target: [10, 0, 20], projection: 'perspective', zoom: 1 }
const atTheStart: CameraPose = { position: [0, 500, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 }

let clock = 0
let frames: FrameRequestCallback[] = []
/** Every frame that was asked for is drawn, at this time of the clock. */
const frameAt = (ms: number): void => {
  clock = ms
  for (const frame of frames.splice(0)) frame(0)
}
/** A list that waits for frames of the page, with those frames drawn as they are asked for. */
async function done<T>(asked: Promise<T>): Promise<T> {
  let ended = false
  void asked.finally(() => (ended = true))
  while (!ended) {
    await Promise.resolve()
    frameAt(clock)
  }
  return asked
}
const tell = (...actions: unknown[]) => done(applyAndTell(actions))

/** Where the camera was sent, with whether it flew; it stands where it was last sent. */
let flights: Array<[CameraPose, boolean]> = []
let stands = atTheStart

const phaseIds = (): string[] => (useDoc.getState().doc.phases ?? []).map((phase) => phase.id)
const tab = () => [useUI.getState().appMode, useUI.getState().presenting, useUI.getState().record]
/** The drawing, its steps of Undo and its unsaved mark: what a view command leaves alone. */
const kept = () => [useDoc.getState().doc, useDoc.getState().past.length, useDoc.getState().dirty]

beforeEach(() => {
  clock = 0
  frames = []
  flights = []
  stands = atTheStart
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  bridge.camera = {
    getPose: () => stands,
    setPose: (to: CameraPose, options?: { animate?: boolean }) => (flights.push([to, options?.animate !== false]), (stands = to), Promise.resolve()),
  } as unknown as CameraApi
  useDoc.getState().setDocument(depot())
  useUI.setState({ appMode: 'basic', record: false, presenting: false, exporting: false, showUI: true, viewMode: '2d' })
  useUI.getState().showPhase(null)
})

afterEach(() => {
  discardTake()
  bridge.camera = null
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the phase in hand, as a program asks for it', () => {
  it('is put in hand on the canvas: the tab stays in Basic, nobody presents, and the drawing, Undo and the unsaved mark are as they were', async () => {
    const [, second] = phaseIds()
    const before = kept()
    expect((await tell({ type: 'view', phase: second }))[0].did).toBe(DID.done)
    expect(useUI.getState().phaseAt).toBe(second)
    expect(tab()).toEqual(['basic', false, false])
    expect(kept()).toEqual(before)
  })

  it('null puts every phase back', async () => {
    const [first] = phaseIds()
    await tell({ type: 'view', phase: first })
    expect((await tell({ type: 'view', phase: null }))[0].did).toBe(DID.done)
    expect(useUI.getState().phaseAt).toBeNull()
  })

  it('a phase that the drawing does not have is dropped: the phase in hand stays', async () => {
    const [first] = phaseIds()
    await tell({ type: 'view', phase: first })
    expect((await tell({ type: 'view', phase: 'p_gone' }))[0].did).toBe('dropped: the phase "p_gone" is not there')
    expect(useUI.getState().phaseAt).toBe(first)
  })
})

describe('a whole pose of the camera, as a program asks for it', () => {
  it('the camera flies there as to a saved view, and the page turns to the 3D view for a pose that is not flat', async () => {
    expect((await tell({ type: 'view', pose: fromTheSide }))[0].did).toBe(DID.done)
    expect(flights).toEqual([[fromTheSide, true]])
    expect(useUI.getState().viewMode).toBe('3d')
    expect(tab()).toEqual(['basic', false, false])
  })

  it('a pose straight from above stays in the flat view, and turns a 3D page flat', async () => {
    await tell({ type: 'view', pose: above })
    expect([flights, useUI.getState().viewMode]).toEqual([[[above, true]], '2d'])
    useUI.setState({ viewMode: '3d' })
    await tell({ type: 'view', pose: above })
    expect(useUI.getState().viewMode).toBe('2d')
  })

  it.each([
    ['a number without end', { ...above, zoom: Number.POSITIVE_INFINITY }],
    ['a text for a number', { ...above, position: [1, 'two', 3] }],
    ['a word that is no projection', { ...above, projection: 'fisheye' }],
    ['a missing field', { position: above.position, target: above.target }],
  ])('%s is dropped whole: nothing moves, and the phase beside it is not put in hand', async (_what, pose) => {
    const [first] = phaseIds()
    expect((await tell({ type: 'view', pose, phase: first }))[0].did).toMatch(/^dropped: "pose\./)
    expect(flights).toEqual([])
    expect([useUI.getState().phaseAt, useUI.getState().viewMode]).toEqual([null, '2d'])
  })
})

describe('both under a take of Record', () => {
  it('a take that is being recorded holds the phase and the pose at their moments', async () => {
    const [, second] = phaseIds()
    useUI.setState({ record: true })
    startTake()
    frameAt(200)
    await tell({ type: 'view', phase: second })
    frameAt(400)
    await tell({ type: 'view', pose: fromTheSide })
    frameAt(600)
    frameAt(900)
    stopTake()
    const { take } = useTake.getState()
    expect(take?.look.rest?.phaseAt).toBeNull()
    expect(take?.looks.map((look) => look.is.rest?.phaseAt)).toContain(second)
    expect(take?.looks.at(-1)?.is).toMatchObject({ flat: false, rest: { phaseAt: second } })
    expect(take?.pose).toEqual(atTheStart)
    expect(take?.poses.at(-1)?.is).toEqual(fromTheSide)
  })

  it('under a take that the person began both are done: the tab stays in Basic with Record on, and the take runs on or stays held', async () => {
    const [first] = phaseIds()
    useUI.setState({ record: true })
    startTake()
    frameAt(300)
    expect((await tell({ type: 'view', phase: first, pose: above }))[0].did).toBe(DID.done)
    expect([tab(), useTake.getState().phase]).toEqual([['basic', false, true], 'recording'])
    frameAt(700)
    stopTake()
    expect((await tell({ type: 'view', phase: null }, { type: 'view', pose: fromTheSide })).map((one) => one.did)).toEqual([DID.done, DID.done])
    expect([tab(), useTake.getState().phase, useUI.getState().phaseAt]).toEqual([['basic', false, true], 'taken', null])
  })
})

describe('a list that flies the camera more than once', () => {
  const to = (pose: CameraPose) => ({ type: 'view', pose })
  /** The person opens a dialog the moment the camera is first sent somewhere. */
  function dialogOpensAtTheFirstFlight(): void {
    const camera = bridge.camera!
    bridge.camera = { ...camera, setPose: (pose: CameraPose, options?: { animate?: boolean }) => (flights.length === 0 && useUI.setState({ dialog: 'settings' }), camera.setPose(pose, options)) } as CameraApi
  }
  const busy = `${DID.busy}. The person's hand was busy (in a dialog): nothing was changed. Try again.`

  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] }))
  afterEach(() => {
    useUI.setState({ dialog: null })
    vi.useRealTimers()
  })

  it('holds four flights at the most: a fifth refuses the whole list in one sentence, and the camera is sent nowhere', async () => {
    const five = [above, fromTheSide, above, fromTheSide, above].map(to)
    expect((await tell(...five)).map((one) => one.did)).toEqual(five.map(() => refusedBecause(TOO_MANY_CAMERA_FLIGHTS)))
    expect(flights).toEqual([])
    expect((await tell(...five.slice(1))).map((one) => one.did)).toEqual([DID.done, DID.done, DID.done, DID.done])
  })

  it('asks the hand again before each flight: one that finds it busy after the wait is dropped, and the action after it is judged by itself', async () => {
    dialogOpensAtTheFirstFlight()
    const asked = applyAndTell([to(above), to(fromTheSide), { type: 'select', shapes: ['crane'] }])
    await vi.advanceTimersByTimeAsync(HAND_WAIT_MS)
    expect((await done(asked)).map((one) => one.did)).toEqual([DID.done, busy, DID.done])
    expect(flights).toEqual([[above, true]])
    expect(useUI.getState().selection.nodeIds).toEqual(['crane'])
  })

  it('a flight that waited for the hand and found it free is done, and says that it waited', async () => {
    dialogOpensAtTheFirstFlight()
    const asked = applyAndTell([to(above), to(fromTheSide)])
    await vi.advanceTimersByTimeAsync(HAND_WAIT_MS / 2)
    useUI.setState({ dialog: null })
    expect((await done(asked)).map((one) => one.did)).toEqual([DID.done, DID.waited])
    expect(flights).toEqual([[above, true], [fromTheSide, true]])
  })
})
