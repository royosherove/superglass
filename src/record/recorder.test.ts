// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { createDocument } from '../model/defaults'
import type { ArchDocument, CameraPose } from '../model/types'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { UIState } from '../store/uiStore'
import { beginTake, record } from './recorder'
import { TAKE_GAP_MS, TAKE_MOST_MS } from './take'
import type { Take } from './take'
import { restOf } from './takeLooking'
import type { LookRest } from './takeLooking'

const poseAt = (x: number): CameraPose => ({ position: [x, 40, 0], target: [x, 0, 0], projection: 'orthographic', zoom: 1 })
const depot = (): ArchDocument =>
  applyOps(createDocument('Depot'), [
    { op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' },
    { op: 'addShape', id: 'dock', kind: 'box', label: 'Dock' },
  ]).doc
const onStage = (): ArchDocument => useDoc.getState().doc
/** No phase in hand, everything shown, no layer in focus. */
const NONE: LookRest = { phaseAt: null, phaseHolds: null, shownNodeIds: null, shownBy: null, focusLayerIds: [] }

/** The pose that the stand-in camera says. */
let pose = poseAt(0)

/** Counts who listens to a store now. */
function listenersOf(store: { subscribe: (listener: never) => () => void }): { live: () => number; restore: () => void } {
  const real = store.subscribe
  let live = 0
  store.subscribe = ((listener: never) => {
    live += 1
    const stop = real(listener)
    return () => {
      live -= 1
      stop()
    }
  }) as typeof store.subscribe
  return { live: () => live, restore: () => void (store.subscribe = real) }
}

beforeEach(() => {
  pose = poseAt(0)
  bridge.camera = { getPose: () => pose } as CameraApi
  useDoc.getState().setDocument(depot())
  useUI.setState({ appMode: 'basic', record: true, presenting: false, exporting: false, viewMode: '2d', projection: 'perspective' })
})

afterEach(() => {
  bridge.camera = null
  vi.unstubAllGlobals()
})

describe('what the recorder notes', () => {
  it('takes a move of a shape, a new shape, Undo, a batch of operations and a move of the camera alike: each as what stands on the stage, with its time', () => {
    let clock = 1_000
    const taking = beginTake(() => clock)
    const start = onStage()
    const seen: ArchDocument[] = []
    const after = (change: () => void): void => {
      clock += 40
      change()
      taking.look()
      seen.push(onStage())
    }
    after(() => useDoc.getState().apply((draft) => void (draft.nodes.crane.position.x += 3)))
    after(() => useDoc.getState().apply((draft) => void (draft.nodes.spare = { ...draft.nodes.dock, id: 'spare' })))
    after(() => useDoc.getState().undo())
    // A batch of an agent comes onto the stage as one new document with the old one as a step of Undo.
    after(() => useDoc.setState((s) => ({ doc: applyOps(s.doc, [{ op: 'addShape', id: 'gate', kind: 'box', label: 'Gate' }]).doc, past: [...s.past, s.doc], future: [], revision: s.revision + 1, dirty: true })))
    after(() => void (pose = poseAt(9)))
    after(() => useUI.setState({ viewMode: '3d' }))
    const take = taking.end()

    expect(take.drawing).toBe(start)
    expect(take.states.map((state) => state.ms)).toEqual([40, 80, 120, 160])
    take.states.forEach((state, at) => expect(state.is, `state ${at}`).toBe(seen[at]))
    // Undo puts the very object of the step before back on the stage, and the take holds it as that object.
    expect([seen[2] === seen[0], new Set([start, ...seen.slice(0, 4)]).size]).toEqual([true, 4])
    expect(take.poses).toEqual([{ ms: 200, is: poseAt(9) }])
    expect(take.looks.map((look) => [look.ms, look.is.flat, look.is.projection])).toEqual([[240, false, 'perspective']])
    expect([take.pose, take.look.flat, take.look.projection, take.length, take.full]).toEqual([poseAt(0), true, 'perspective', 240, false])
  })

  it('notes the phase in hand, show only and the layers in focus with their times, as the store held them; the theme and readable names once, at the press', () => {
    useUI.setState({ theme: 'light', names: false, ...NONE })
    let clock = 0
    const taking = beginTake(() => clock)
    const turns: Array<Partial<UIState>> = [
      { phaseAt: 'spring', phaseHolds: { phase: 'spring', shapes: ['crane'], gone: [] }, shownNodeIds: ['crane'], shownBy: 'phase' },
      { shownNodeIds: ['crane', 'dock'], shownBy: 'person' },
      { focusLayerIds: ['yard'] },
      // The same lists under other objects, and the theme turned in mid take, are no change of looking.
      { focusLayerIds: ['yard'], shownNodeIds: ['crane', 'dock'], theme: 'dark', names: true },
    ]
    const held = turns.map((turn, at) => {
      clock = (at + 1) * 50
      useUI.setState(turn)
      taking.look()
      return restOf(useUI.getState())
    })
    const take = taking.end()
    useUI.setState(NONE)

    expect(take.head).toEqual({ theme: 'light', names: false })
    expect(take.look.rest).toEqual(NONE)
    expect(take.looks.map((look) => look.ms)).toEqual([50, 100, 150])
    take.looks.forEach((look, at) => expect(look.is.rest, `look ${at}`).toEqual(held[at]))
    expect(take.looks[2].is.rest?.focusLayerIds).toBe(held[2].focusLayerIds)
  })

  it('notes the drawing with a look that turned, however short the time since the state before: a replay lays the two together', () => {
    let clock = 0
    const taking = beginTake(() => clock)
    const move = (): void => useDoc.getState().apply((draft) => void (draft.nodes.crane.position.x += 1))
    const at = (ms: number, also?: Partial<UIState>): void => {
      clock = ms
      move()
      if (also) useUI.setState(also)
      taking.look()
    }
    at(40)
    at(45)
    at(50, { shownNodeIds: ['dock'], shownBy: 'person' })
    const take = taking.end(false)
    useUI.setState(NONE)
    expect([take.states.map((state) => state.ms), take.looks.map((look) => look.ms)]).toEqual([[40, 50], [50]])
    expect(take.states[1].is).toBe(onStage())
  })

  it('takes thirty states and thirty poses a second at the most; what waited is taken at the next look that is due, and at Stop whatever the time', () => {
    let clock = 0
    const taking = beginTake(() => clock)
    const move = (): void => useDoc.getState().apply((draft) => void (draft.nodes.crane.position.x += 1))
    for (let at = 1; at <= 100; at += 1) {
      clock = at * 10
      move()
      pose = poseAt(at)
      taking.look()
    }
    const sofar = taking.end(false)
    // A second of looks every ten milliseconds: one entry for every gap of a thirtieth of a second.
    expect([sofar.states.length, sofar.poses.length]).toEqual([25, 26])
    const gaps = sofar.states.slice(1).map((state, at) => state.ms - sofar.states[at].ms)
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(TAKE_GAP_MS)

    clock += 1
    move()
    const take = taking.end()
    expect([take.states.length, take.states[take.states.length - 1].is]).toEqual([26, onStage()])
  })

  it('says that it is full at ten minutes, and the take is that long and no longer', () => {
    let clock = 0
    const taking = beginTake(() => clock)
    clock = TAKE_MOST_MS - 1
    expect(taking.look()).toBe(false)
    clock = TAKE_MOST_MS + 5_000
    expect([taking.look(), taking.elapsed()]).toEqual([true, TAKE_MOST_MS])
    expect([taking.end().length, taking.end().full]).toEqual([TAKE_MOST_MS, true])
  })
})

describe('recording from the press to Stop', () => {
  let frames: FrameRequestCallback[] = []
  let ui: ReturnType<typeof listenersOf>
  let drawing: ReturnType<typeof listenersOf>

  beforeEach(() => {
    frames = []
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
    vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
    ui = listenersOf(useUI)
    drawing = listenersOf(useDoc)
  })

  afterEach(() => {
    ui.restore()
    drawing.restore()
  })

  const takes = (): { taken: Take[]; stop: () => void } => {
    const taken: Take[] = []
    const { stop } = record((take) => void taken.push(take))
    return { taken, stop }
  }

  it('listens to nothing before the press and to nothing after Stop, and tells the take once', () => {
    expect([ui.live(), drawing.live(), frames.length]).toEqual([0, 0, 0])
    const { taken, stop } = takes()
    expect([ui.live(), drawing.live(), frames.length]).toEqual([1, 1, 1])
    useDoc.getState().apply((draft) => void (draft.nodes.crane.position.x += 3))
    stop()
    stop()
    expect([ui.live(), drawing.live(), frames.length, taken.length]).toEqual([0, 0, 0, 1])
    expect(taken[0].states.map((state) => state.is)).toEqual([onStage()])
  })

  it.each([
    ['the tab is left', () => useUI.setState({ record: false })],
    ['Basic is left', () => useUI.getState().setAppMode('factory')],
    ['presenting starts', () => useUI.setState({ presenting: true })],
    ['an export starts', () => useUI.setState({ exporting: true })],
  ])('stops by itself, as if Stop were pressed, when %s', (_, change) => {
    const { taken } = takes()
    useDoc.getState().apply((draft) => void (draft.nodes.crane.position.x += 3))
    const moved = onStage()
    change()
    expect([taken.length, ui.live(), drawing.live(), frames.length]).toEqual([1, 0, 0, 0])
    expect(taken[0].states.map((state) => state.is)).toEqual([moved])
  })

  it('stops by itself when another drawing comes to the stage, and takes nothing of that drawing', () => {
    const { taken } = takes()
    useDoc.getState().setDocument(createDocument('Another drawing'))
    expect([taken.length, taken[0].states.length, ui.live(), drawing.live()]).toEqual([1, 0, 0, 0])
  })

  it('stops by itself at the look that finds the take full', () => {
    let clock = 0
    vi.spyOn(performance, 'now').mockImplementation(() => clock)
    const { taken } = takes()
    clock = TAKE_MOST_MS + 1_000
    frames.shift()?.(0)
    expect([taken.length, taken[0].full, taken[0].length, frames.length]).toEqual([1, true, TAKE_MOST_MS, 0])
    vi.restoreAllMocks()
  })
})
