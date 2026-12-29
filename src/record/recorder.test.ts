// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { installHotkeys, IS_MAC, onCommandRan, registerCommands, runCommand, unregisterCommands } from '../commands/registry'
import { createDocument } from '../model/defaults'
import type { ArchDocument, CameraPose } from '../model/types'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import { useVisuals } from '../scene/interaction/visuals'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { UIState } from '../store/uiStore'
import { MODES, RECORD_TAKE, RECORDINGS_COMMAND } from '../ui/modes/words'
import { beginTake, record } from './recorder'
import { TAKE_GAP_MS, TAKE_MOST_MS } from './take'
import type { Take } from './take'
import { TAKE_COMMANDS_MOST } from './takeCommands'
import { restOf } from './takeLooking'
import { NOTHING_SELECTED, TAKE_SELECTED_IDS_MOST } from './takeSelected'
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

describe('the pointer in a take', () => {
  /** The canvas of the stage: its box begins 100 from the left and 50 from the top of the window and is 800 by 400. */
  let canvas: HTMLCanvasElement
  let clock = 0
  const BOX = { left: 100, top: 50, width: 800, height: 400 }

  /** The stage says where the pointer is, as its own handler writes it. */
  const pointerAt = (clientX: number, clientY: number, overStage = true): void => void Object.assign(bridge.pointer, { clientX, clientY, overStage })
  /** The canvas hears a button, with the buttons that are down after it. */
  const button = (kind: 'pointerdown' | 'pointerup' | 'pointercancel' | 'pointerenter', buttons: number): void => void canvas.dispatchEvent(new MouseEvent(kind, { buttons }))
  /** A look of the recorder a twentieth of a second later. */
  const look = (taking: ReturnType<typeof beginTake>): void => {
    clock += 50
    taking.look()
  }

  beforeEach(() => {
    clock = 0
    canvas = document.createElement('canvas')
    canvas.getBoundingClientRect = () => ({ ...BOX, right: BOX.left + BOX.width, bottom: BOX.top + BOX.height, x: BOX.left, y: BOX.top, toJSON: () => BOX })
    bridge.store = { getState: () => ({ gl: { domElement: canvas }, invalidate: () => {} }) } as unknown as typeof bridge.store
    pointerAt(0, 0, false)
  })

  afterEach(() => {
    bridge.store = null
    pointerAt(0, 0, false)
  })

  it('notes where a hand moved the pointer over the canvas, as shares of the box of the stage with whole milliseconds, and a button that is down', () => {
    const taking = beginTake(() => clock)
    pointerAt(300, 150)
    look(taking)
    pointerAt(500, 350)
    button('pointerdown', 1)
    look(taking)
    button('pointerup', 0)
    look(taking)
    expect(taking.end().pointer).toEqual([
      { ms: 50, is: { x: 0.25, y: 0.25, down: false } },
      { ms: 100, is: { x: 0.5, y: 0.75, down: true } },
      { ms: 150, is: { x: 0.5, y: 0.75, down: false } },
    ])
  })

  it('notes thirty places a second at the most: a place that is not due waits for the look that is', () => {
    const taking = beginTake(() => clock)
    for (let step = 1; step <= 100; step += 1) {
      clock = step * 10
      pointerAt(100 + step * 8, 250)
      taking.look()
    }
    const track = taking.end().pointer ?? []
    // A look every hundredth of a second: every fourth is due.
    expect(track.map((entry) => entry.ms)).toEqual(Array.from({ length: 25 }, (_, at) => 10 + at * 40))
    expect(track.every((entry, at) => at === 0 || entry.ms - track[at - 1].ms >= TAKE_GAP_MS)).toBe(true)
    expect(track[24].is).toEqual({ x: 0.97, y: 0.5, down: false })
  })

  it('notes nothing while the pointer rests where it was at the press, and nothing of a pointer that is off the canvas, over a tool or outside the box', () => {
    pointerAt(300, 150)
    const taking = beginTake(() => clock)
    look(taking)
    pointerAt(900, 20, false)
    look(taking)
    pointerAt(950, 150)
    look(taking)
    expect('pointer' in taking.end()).toBe(false)
  })

  it('notes once that the pointer left the canvas, and its place again when it is back', () => {
    const taking = beginTake(() => clock)
    pointerAt(500, 250)
    look(taking)
    pointerAt(520, 250, false)
    look(taking)
    pointerAt(540, 250, false)
    look(taking)
    pointerAt(500, 250)
    look(taking)
    expect(taking.end().pointer).toEqual([
      { ms: 50, is: { x: 0.5, y: 0.5, down: false } },
      { ms: 100, is: null },
      { ms: 200, is: { x: 0.5, y: 0.5, down: false } },
    ])
  })

  it('holds a press that was let go between two looks: the button is down in one entry and up in the next', () => {
    const taking = beginTake(() => clock)
    pointerAt(500, 250)
    look(taking)
    button('pointerdown', 1)
    button('pointerup', 0)
    look(taking)
    look(taking)
    expect(taking.end().pointer?.map((entry) => entry.is?.down)).toEqual([false, true, false])
  })

  it('knows the buttons of a pointer that comes back onto the canvas, and that a press that was cancelled is over', () => {
    const taking = beginTake(() => clock)
    pointerAt(500, 250)
    button('pointerenter', 1)
    look(taking)
    button('pointercancel', 0)
    look(taking)
    expect(taking.end().pointer?.map((entry) => entry.is?.down)).toEqual([true, false])
  })

  it('holds no track in a take on a tab that no hand touches, as a take that a program records there', () => {
    pointerAt(300, 150)
    const taking = beginTake(() => clock)
    useDoc.getState().apply((draft) => void (draft.nodes.crane.position.x += 3))
    look(taking)
    pose = poseAt(4)
    look(taking)
    const take = taking.end()
    expect([take.states.length, take.poses.length, 'pointer' in take]).toEqual([1, 1, false])
  })

  it('hears the canvas alone, from the press to Stop: no listener of the window is added, and none is left on the canvas', () => {
    const live = new Set<string>()
    const add = canvas.addEventListener.bind(canvas)
    const remove = canvas.removeEventListener.bind(canvas)
    canvas.addEventListener = ((kind: string, heard: EventListener, how?: AddEventListenerOptions) => (live.add(kind), add(kind, heard, how))) as typeof canvas.addEventListener
    canvas.removeEventListener = ((kind: string, heard: EventListener) => (live.delete(kind), remove(kind, heard))) as typeof canvas.removeEventListener
    const ofWindow = vi.spyOn(window, 'addEventListener')
    const taking = beginTake(() => clock)
    expect([...live].sort()).toEqual(['pointercancel', 'pointerdown', 'pointerenter', 'pointerup'])
    taking.end()
    expect([live.size, ofWindow.mock.calls.length]).toEqual([0, 0])
    button('pointerdown', 1)
    ofWindow.mockRestore()
  })
})

describe('the selection in a take', () => {
  let clock = 0
  const select = (nodeIds: string[], edgeIds: string[] = []): void => useUI.setState({ selection: { nodeIds, edgeIds } })
  /** A look `ms` after the press. */
  const lookAt = (taking: ReturnType<typeof beginTake>, ms: number): void => {
    clock = ms
    taking.look()
  }

  beforeEach(() => {
    clock = 0
    select([])
  })

  it('holds a shape that is selected at the press as its first entry, at 0, as the object of the store itself', () => {
    select(['crane'])
    const held = useUI.getState().selection
    const taking = beginTake(() => clock)
    lookAt(taking, 400)
    const track = taking.end().selection ?? []
    expect(track).toEqual([{ ms: 0, is: { nodeIds: ['crane'], edgeIds: [] } }])
    expect(track[0].is).toBe(held)
  })

  it('notes one entry of a selection that changed three times inside one gap of its pace, and the last one at Stop however short the time', () => {
    const taking = beginTake(() => clock)
    select(['crane'])
    lookAt(taking, 100)
    select(['dock'])
    lookAt(taking, 110)
    select(['crane', 'dock'])
    lookAt(taking, 120)
    select(['dock'], ['rail'])
    clock = 125.5
    expect(taking.end().selection).toEqual([
      { ms: 100, is: { nodeIds: ['crane'], edgeIds: [] } },
      { ms: 125, is: { nodeIds: ['dock'], edgeIds: ['rail'] } },
    ])
  })

  it('notes a selection that waited at the next look that is due, and that it was let go', () => {
    const taking = beginTake(() => clock)
    select(['crane'])
    lookAt(taking, 100)
    select(['dock'])
    lookAt(taking, 110)
    lookAt(taking, 100 + TAKE_GAP_MS)
    select([])
    lookAt(taking, 300)
    expect(taking.end().selection).toEqual([
      { ms: 100, is: { nodeIds: ['crane'], edgeIds: [] } },
      { ms: 133, is: { nodeIds: ['dock'], edgeIds: [] } },
      { ms: 300, is: { nodeIds: [], edgeIds: [] } },
    ])
  })

  it('notes nothing of the same ids that are set again as a new object', () => {
    const taking = beginTake(() => clock)
    select(['crane'], ['rail'])
    lookAt(taking, 100)
    select(['crane'], ['rail'])
    lookAt(taking, 200)
    select(['crane'], ['rail'])
    clock = 300
    expect(taking.end().selection).toHaveLength(1)
  })

  it('holds no track in a take in which nothing was selected, though the store laid a new empty selection', () => {
    const taking = beginTake(() => clock)
    lookAt(taking, 100)
    select([])
    lookAt(taking, 200)
    expect('selection' in taking.end()).toBe(false)
  })

  it('ends the track with one entry that holds nothing where the next entry would pass the bound of ids, and notes no more', () => {
    const many = (salt: string): string[] => Array.from({ length: TAKE_SELECTED_IDS_MOST / 2 }, (_, at) => `${salt}${at}`)
    const taking = beginTake(() => clock)
    select(many('a'))
    lookAt(taking, 100)
    select(many('b'))
    lookAt(taking, 200)
    select(many('c'))
    lookAt(taking, 300)
    select(['crane'])
    lookAt(taking, 400)
    clock = 500
    const track = taking.end().selection ?? []
    expect(track.map((entry) => [entry.ms, entry.is.nodeIds.length])).toEqual([
      [100, TAKE_SELECTED_IDS_MOST / 2],
      [200, TAKE_SELECTED_IDS_MOST / 2],
      [300, 0],
    ])
    expect(track[2].is).toBe(NOTHING_SELECTED)
  })
})

describe('the hover in a take', () => {
  let clock = 0
  const point = (hoveredNodeId: string | null, hoveredEdgeId: string | null = null): void => useUI.setState({ hoveredNodeId, hoveredEdgeId })
  const pick = (pickedHomeLoopId: string | null): void => useUI.setState({ pickedHomeLoopId })
  /** The loop that the resting pointer lights: the store of the interaction holds it. */
  const light = (litHomeLoopId: string | null): void => useVisuals.setState({ litHomeLoopId })
  /** A look `ms` after the press. */
  const lookAt = (taking: ReturnType<typeof beginTake>, ms: number): void => {
    clock = ms
    taking.look()
  }

  beforeEach(() => {
    clock = 0
    point(null)
    pick(null)
    light(null)
    useUI.setState({ selection: NOTHING_SELECTED })
  })

  it('holds no track in a take in which nothing came under the pointer and no loop was picked: the keys of the take are those of a take without it', () => {
    const taking = beginTake(() => clock)
    lookAt(taking, 100)
    point(null)
    lookAt(taking, 200)
    clock = 300
    const take = taking.end()
    expect('hover' in take).toBe(false)
    expect(Object.keys(take)).toEqual(['head', 'drawing', 'pose', 'look', 'states', 'poses', 'looks', 'flow', 'length', 'full'])
  })

  it('holds a shape that comes under the pointer with its time, and its leaving as an entry of nothing', () => {
    const taking = beginTake(() => clock)
    point('crane')
    lookAt(taking, 100.6)
    point(null)
    lookAt(taking, 250)
    clock = 400
    expect(taking.end().hover).toEqual([
      { ms: 100, is: { nodeId: 'crane', edgeId: null, loopId: null } },
      { ms: 250, is: { nodeId: null, edgeId: null, loopId: null } },
    ])
  })

  it('holds a connector that comes under the pointer with its time, and its leaving as an entry of nothing', () => {
    const taking = beginTake(() => clock)
    point(null, 'rail')
    lookAt(taking, 60)
    point(null)
    lookAt(taking, 120)
    clock = 400
    expect(taking.end().hover).toEqual([
      { ms: 60, is: { nodeId: null, edgeId: 'rail', loopId: null } },
      { ms: 120, is: { nodeId: null, edgeId: null, loopId: null } },
    ])
  })

  it('holds a picked loop until it is let go, beside what is under the pointer', () => {
    const taking = beginTake(() => clock)
    pick('retry')
    lookAt(taking, 50)
    point('dock')
    lookAt(taking, 100)
    lookAt(taking, 150)
    pick(null)
    lookAt(taking, 200)
    clock = 300
    expect(taking.end().hover).toEqual([
      { ms: 50, is: { nodeId: null, edgeId: null, loopId: 'retry' } },
      { ms: 100, is: { nodeId: 'dock', edgeId: null, loopId: 'retry' } },
      { ms: 200, is: { nodeId: 'dock', edgeId: null, loopId: null } },
    ])
  })

  it('holds a loop that lit up with its time, the light that went as an entry without it, and one that stood lit at the press at 0', () => {
    light('reload')
    const taking = beginTake(() => clock)
    light(null)
    lookAt(taking, 90.2)
    light('reweigh')
    point('crane')
    lookAt(taking, 180)
    light(null)
    lookAt(taking, 270)
    clock = 400
    expect(taking.end().hover).toEqual([
      { ms: 0, is: { nodeId: null, edgeId: null, loopId: null, litLoopId: 'reload' } },
      { ms: 90, is: { nodeId: null, edgeId: null, loopId: null } },
      { ms: 180, is: { nodeId: 'crane', edgeId: null, loopId: null, litLoopId: 'reweigh' } },
      { ms: 270, is: { nodeId: 'crane', edgeId: null, loopId: null } },
    ])
  })

  it('bears the key of a lit loop in 0 entries of a take in which none was lit', () => {
    const taking = beginTake(() => clock)
    point('crane')
    lookAt(taking, 100)
    pick('retry')
    lookAt(taking, 200)
    point(null)
    lookAt(taking, 300)
    clock = 400
    const track = taking.end().hover ?? []
    expect(track).toHaveLength(3)
    expect(track.filter((entry) => 'litLoopId' in entry.is)).toHaveLength(0)
  })

  it('holds what stood at the press as its first entry, at 0', () => {
    point('crane')
    pick('retry')
    const taking = beginTake(() => clock)
    lookAt(taking, 400)
    expect(taking.end().hover).toEqual([{ ms: 0, is: { nodeId: 'crane', edgeId: null, loopId: 'retry' } }])
  })

  it('notes one entry of two changes inside one gap of its pace, and the look at Stop however short the time', () => {
    const taking = beginTake(() => clock)
    point('crane')
    lookAt(taking, 100)
    point('dock')
    lookAt(taking, 110)
    point(null, 'rail')
    lookAt(taking, 120)
    clock = 125
    expect(taking.end().hover).toEqual([
      { ms: 100, is: { nodeId: 'crane', edgeId: null, loopId: null } },
      { ms: 125, is: { nodeId: null, edgeId: 'rail', loopId: null } },
    ])
  })

  it('hears nothing before the press or after Stop', () => {
    point('crane')
    point(null)
    const taking = beginTake(() => clock)
    lookAt(taking, 100)
    clock = 200
    const take = taking.end()
    point('dock')
    pick('retry')
    expect('hover' in take).toBe(false)
  })

  it('leaves the tracks of the selection and of the commands entry for entry as in the same take with nothing under the pointer', () => {
    const taken = (pointing: boolean): Take => {
      clock = 0
      point(null)
      pick(null)
      useUI.setState({ selection: NOTHING_SELECTED })
      const taking = beginTake(() => clock)
      if (pointing) point('crane')
      useUI.setState({ selection: { nodeIds: ['crane'], edgeIds: [] } })
      lookAt(taking, 100)
      if (pointing) point(null, 'rail')
      useUI.setState({ selection: { nodeIds: ['dock'], edgeIds: ['rail'] } })
      lookAt(taking, 200)
      if (pointing) pick('retry')
      lookAt(taking, 300)
      clock = 400
      return taking.end()
    }
    // A take with a hover also says what of a card and of a small model came with it: that none stood.
    const { hover, card, model, ...rest } = taken(true)
    const plain = taken(false)
    expect(hover).toHaveLength(3)
    expect([card, model]).toEqual([[{ ms: 0, is: null }], [{ ms: 0, is: null }]])
    expect(Object.keys(rest)).toEqual(Object.keys(plain))
    expect(rest.selection).toEqual(plain.selection)
    expect(rest.commands).toEqual(plain.commands)
    expect(rest.pointer).toEqual(plain.pointer)
    expect(rest.selection).toHaveLength(2)
  })
})

describe('the commands in a take', () => {
  let clock = 0
  let uninstall = (): void => {}
  const RECORDS_OWN = [MODES.record.command, RECORD_TAKE.command, RECORDINGS_COMMAND.command]
  const typed = ['t.letter', 't.capital', 't.digit', 't.mark', 't.blank']
  const mine = ['t.align', 't.tidy', 't.greyed', 't.inner', 't.chord', 't.out', 't.along', ...typed, ...RECORDS_OWN]
  /** A look `ms` after the press. */
  const lookAt = (taking: ReturnType<typeof beginTake>, ms: number): boolean => {
    clock = ms
    return taking.look()
  }
  const press = (init: KeyboardEventInit): boolean => document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  const pressShiftTab = (): boolean => press({ key: 'Tab', code: 'Tab', shiftKey: true })
  /** The presses of the five commands whose key types a sign, in the order of `typed`. */
  const TYPED: KeyboardEventInit[] = [
    { key: 'j', code: 'KeyJ' },
    { key: 'J', code: 'KeyJ', shiftKey: true },
    { key: '8', code: 'Digit8' },
    { key: ';', code: 'Semicolon' },
    { key: ' ', code: 'Space' },
  ]
  const ran: string[] = []
  let unhear = (): void => {}

  beforeEach(() => {
    clock = 0
    useUI.setState({ diagramTransition: null, dialog: null, selection: NOTHING_SELECTED })
    registerCommands([
      { id: 't.align', title: 'Align', group: 'Arrange', keys: ['Shift+Tab'], run: () => {} },
      { id: 't.tidy', title: 'Tidy', group: 'Arrange', run: () => {} },
      { id: 't.greyed', title: 'Greyed', group: 'Arrange', run: () => {}, enabled: () => false },
      { id: 't.inner', title: 'Inner words', group: 'Edit', run: () => {}, hidden: true },
      { id: 't.chord', title: 'Chord', group: 'Arrange', keys: ['Mod+J'], run: () => {} },
      { id: 't.out', title: 'Out', group: 'Arrange', keys: ['Escape'], run: () => {} },
      { id: 't.along', title: 'Along', group: 'Arrange', keys: ['ArrowRight'], run: () => {} },
      ...['J', 'Shift+J', '8', ';', 'Space'].map((key, at) => ({ id: typed[at], title: key, group: 'Arrange' as const, keys: [key], run: () => {} })),
      ...RECORDS_OWN.map((id) => ({ id, title: id, group: 'View' as const, run: () => {} })),
    ])
    uninstall = installHotkeys(window)
    ran.length = 0
    unhear = onCommandRan((id) => ran.push(id))
  })

  afterEach(() => {
    unhear()
    uninstall()
    unregisterCommands(mine)
  })

  it('holds a command that ran with its id and its time in whole milliseconds, and that no key ran it', () => {
    const taking = beginTake(() => clock)
    lookAt(taking, 400)
    clock = 733.6
    expect(runCommand('t.tidy')).toBe(true)
    expect(taking.end().commands).toEqual([{ ms: 733, is: { id: 't.tidy', byKey: false } }])
  })

  it('says of a command that its key ran that a key did, and holds neither the key nor the title', () => {
    const taking = beginTake(() => clock)
    clock = 250
    pressShiftTab()
    const take = taking.end()
    expect(take.commands).toEqual([{ ms: 250, is: { id: 't.align', byKey: true } }])
    expect(JSON.stringify(take.commands)).not.toMatch(/Tab|Align/)
  })

  it('holds nothing of a command that a key ran which types a sign: a letter, a capital, a digit, a mark, the blank', () => {
    const taking = beginTake(() => clock)
    for (const [at, init] of TYPED.entries()) {
      clock = 50 * (at + 1)
      press(init)
      lookAt(taking, clock + 10)
    }
    expect(ran).toEqual(['t.letter', 't.capital', 't.digit', 't.mark', 't.blank'])
    expect('commands' in taking.end()).toBe(false)
  })

  it('holds a command that a key ran which types no sign, or one held with Ctrl or Cmd, and says that a key did', () => {
    const taking = beginTake(() => clock)
    for (const [at, init] of [{ key: 'j', code: 'KeyJ', [IS_MAC ? 'metaKey' : 'ctrlKey']: true }, { key: 'Escape', code: 'Escape' }, { key: 'ArrowRight', code: 'ArrowRight' }].entries()) {
      clock = 50 * (at + 1)
      press(init)
      lookAt(taking, clock + 10)
    }
    expect(taking.end().commands).toEqual([
      { ms: 50, is: { id: 't.chord', byKey: true } },
      { ms: 100, is: { id: 't.out', byKey: true } },
      { ms: 150, is: { id: 't.along', byKey: true } },
    ])
  })

  it('holds the command of a menu that follows a typed letter before the next look: the letter takes no place', () => {
    const taking = beginTake(() => clock)
    clock = 20
    press(TYPED[0])
    runCommand('t.tidy')
    expect(taking.end().commands).toEqual([{ ms: 20, is: { id: 't.tidy', byKey: false } }])
  })

  it('holds nothing of a command that could not run, of one that is hidden and of the three of Record itself', () => {
    const taking = beginTake(() => clock)
    for (const [at, id] of ['t.greyed', 't.nowhere', 't.inner', ...RECORDS_OWN].entries()) {
      runCommand(id)
      lookAt(taking, 100 * (at + 1))
    }
    expect('commands' in taking.end()).toBe(false)
  })

  it('holds the first alone of several that ran between two looks, and the next one after the look', () => {
    const taking = beginTake(() => clock)
    clock = 90
    runCommand('t.inner')
    runCommand('t.tidy')
    clock = 95
    pressShiftTab()
    lookAt(taking, 100)
    clock = 140
    pressShiftTab()
    runCommand('t.tidy')
    expect(taking.end().commands).toEqual([
      { ms: 90, is: { id: 't.tidy', byKey: false } },
      { ms: 140, is: { id: 't.align', byKey: true } },
    ])
  })

  it('hears nothing before the press and nothing after Stop', () => {
    runCommand('t.tidy')
    const taking = beginTake(() => clock)
    lookAt(taking, 300)
    const take = taking.end()
    runCommand('t.tidy')
    pressShiftTab()
    expect('commands' in take).toBe(false)
    const next = beginTake(() => clock)
    runCommand('t.tidy')
    const heard = next.end().commands
    runCommand('t.tidy')
    expect(heard).toHaveLength(1)
  })

  it('ends the track at its bound, and the take goes on: the drawing is still noted and the take is not full', () => {
    const taking = beginTake(() => clock)
    let full = false
    for (let at = 1; at <= TAKE_COMMANDS_MOST + 5; at += 1) {
      runCommand('t.tidy')
      full ||= lookAt(taking, at * 40)
    }
    useDoc.getState().apply((draft) => void (draft.nodes.crane.position.x += 3))
    const take = taking.end()
    expect(full).toBe(false)
    expect(take.commands).toHaveLength(TAKE_COMMANDS_MOST)
    expect(take.commands?.at(-1)?.ms).toBe((TAKE_COMMANDS_MOST - 1) * 40)
    expect(take.states.at(-1)?.is).toBe(onStage())
  })

  it('holds no track in a take in which no command ran: its keys are those of a take before commands were heard', () => {
    const taking = beginTake(() => clock)
    lookAt(taking, 400)
    expect(Object.keys(taking.end()).sort()).toEqual(['drawing', 'flow', 'full', 'head', 'length', 'look', 'looks', 'pose', 'poses', 'states'])
  })
})

describe('the layer in hand in a take', () => {
  let clock = 0
  const hold = (activeLayerId: string): void => useUI.setState({ activeLayerId })
  const lookAt = (taking: ReturnType<typeof beginTake>, ms: number): void => {
    clock = ms
    taking.look()
  }

  beforeEach(() => {
    clock = 0
    hold('cellar')
  })

  it('is held once, at 0, where it never changes', () => {
    const taking = beginTake(() => clock)
    lookAt(taking, 100)
    lookAt(taking, 200)
    clock = 300
    expect(taking.end().layer).toEqual([{ ms: 0, is: 'cellar' }])
  })

  it('is held with its time at each change, the last one at Stop too, and nothing after it', () => {
    const taking = beginTake(() => clock)
    hold('loft')
    lookAt(taking, 100.4)
    lookAt(taking, 200)
    hold('cellar')
    clock = 210
    const take = taking.end()
    hold('loft')
    expect(take.layer).toEqual([
      { ms: 0, is: 'cellar' },
      { ms: 100, is: 'loft' },
      { ms: 210, is: 'cellar' },
    ])
  })
})
