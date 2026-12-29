// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, CameraPose } from '../model/types'
import { watchReplacements } from '../persistence/replace'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import type { DocState } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { play } from './player'
import type { Replay } from './player'
import { expectSame, flowNow, HOME, onStage, personNow, personOnStage, poseAt, said, SEEN } from './replayTestkit'
import type { Take, TakeLook } from './take'
import { lookingOf, restOf } from './takeLooking'

/** What the browser keeps, to the byte. */
const kept = (): string => JSON.stringify([localStorage, sessionStorage].map((storage) => Object.keys(storage).sort().map((key) => [key, storage.getItem(key)])))

/** Everything of a person that a replay must leave as it was. */
const person = () => ({ ...personNow(), kept: kept() })

/** The same, held to the very objects. */
const expectAsBefore = (before: ReturnType<typeof person>): void => expectSame(before, person())

let clock = 0
let frames: FrameRequestCallback[] = []
let poses: CameraPose[] = []
let input: boolean[] = []
let transitions: Array<[DocState, DocState]> = []
let stops: Array<() => void> = []
let ended = 0

/** The next frame of the page, at `ms` after the replay began. */
function frameAt(ms: number): void {
  clock = ms
  frames.shift()?.(0)
}

/** The stage with the drawing of a person on it: after two steps of theirs, so with unsaved changes, or just opened. */
function stage(work: 'changed' | 'just opened'): Take {
  const take = personOnStage(work)
  stops.push(useDoc.subscribe((state, previous) => void transitions.push([state, previous])))
  return take
}

/** A button of the replay's own, in the page. */
function ownButton(): HTMLButtonElement {
  const own = document.createElement('button')
  document.body.append(own)
  stops.push(() => own.remove())
  return own
}

const begin = (take: Take, spares?: (event: Event) => boolean): Replay => {
  const replay = play(take, { now: () => clock, spares, ended: () => void (ended += 1) })
  if (!replay) throw new Error('the replay did not begin')
  return replay
}

beforeEach(() => {
  clock = 0
  frames = []
  poses = []
  input = []
  transitions = []
  ended = 0
  localStorage.clear()
  sessionStorage.clear()
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
  let pose = HOME
  bridge.camera = {
    getPose: () => pose,
    setPose: (to: CameraPose) => (poses.push(to), (pose = to), Promise.resolve()),
    setInputEnabled: (enabled: boolean) => void input.push(enabled),
  } as CameraApi
  useUI.setState({ appMode: 'basic', record: true, presenting: false, exporting: false, diagramTransition: null, viewMode: '2d', projection: 'perspective' })
  stops = [watchReplacements()]
})

afterEach(() => {
  for (const stop of stops) stop()
  if (useDoc.getState().inGesture()) useDoc.getState().cancel()
  bridge.camera = null
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe.each(['changed', 'just opened'] as const)('a replay on a drawing that the person has %s', (work) => {
  it('shows the take as it went: each state at its time, the camera where it was, 3D when it was; with the tools of the stage out and the camera not the person’s', () => {
    const take = stage(work)
    begin(take)
    expect([said(onStage()), useUI.getState().exporting, input, poses]).toEqual([said(take.drawing), true, [false], [poseAt(0)]])
    frameAt(99)
    expect(said(onStage())).toBe(said(take.drawing))
    frameAt(100)
    expect(said(onStage())).toBe(said(take.states[0].is))
    frameAt(150)
    expect(poses[poses.length - 1]).toEqual(poseAt(4))
    frameAt(180)
    expect([useUI.getState().viewMode, useUI.getState().projection]).toEqual(['3d', 'orthographic'])
    frameAt(200)
    expect([said(onStage()), Object.keys(onStage().nodes)]).toEqual([said(take.states[1].is), ['crane', 'dock', 'gate']])
    expect(ended).toBe(0)
  })

  it('lays a state as the object that was recorded where the drawing has unsaved changes, and as that object under another one where it has none', () => {
    const take = stage(work)
    begin(take)
    frameAt(100)
    const laid = onStage()
    if (work === 'changed') expect(laid).toBe(take.states[0].is)
    else expect([laid === take.states[0].is, laid.nodes, laid.layers]).toEqual([false, take.states[0].is.nodes, take.states[0].is.layers])
    expect(laid.nodes).toBe(take.states[0].is.nodes)
  })

  const ways: Array<[string, (replay: Replay, take: Take) => void]> = [
    ['runs to its end', () => [100, 200, 300].forEach(frameAt)],
    ['is ended by its own button', (replay) => (frameAt(100), replay.end())],
    ['is ended by Escape', () => (frameAt(200), document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))],
    ['is ended by a press anywhere on the page', () => (frameAt(100), document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })))],
    ['is ended by a file dropped on the page', () => (frameAt(100), window.dispatchEvent(new Event('drop')))],
    [
      'meets an error in the middle',
      () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined)
        frameAt(100)
        const camera = bridge.camera as CameraApi
        const { setPose } = camera
        camera.setPose = () => {
          camera.setPose = setPose
          throw new Error('the camera is gone for a moment')
        }
        frameAt(150)
      },
    ],
    ['finds a change of somebody else on the state that it shows', () => (frameAt(100), useDoc.getState().apply((draft) => void (draft.nodes.crane.position.z += 9)))],
    [
      'finds the selection emptied under it',
      () => {
        frameAt(100)
        useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
        frameAt(300)
      },
    ],
  ]

  it.each(ways)('when it %s, the drawing is the very object of before, Undo has its steps and its top, the mark, the view, the selection and what the browser keeps are as they were', (_, way) => {
    const take = stage(work)
    const before = person()
    const replay = begin(take)
    way(replay, take)
    expect([ended, frames.length, input, poses[poses.length - 1], useDoc.getState().inGesture()]).toEqual([1, 0, [false, true], HOME, false])
    expectAsBefore(before)
    // A frame that was asked for before the end shows nothing more.
    frameAt(250)
    replay.end()
    expect(ended).toBe(1)
    expectAsBefore(before)
  })

  it('never looks like a save to a file or like another drawing that was opened, from its first state to the drawing given back', () => {
    const take = stage(work)
    const before = person()
    begin(take)
    ;[100, 150, 200, 300].forEach(frameAt)
    expectAsBefore(before)
    expect(transitions.length).toBeGreaterThan(3)
    for (const [state, previous] of transitions) {
      // What the title bar takes for a save: the mark goes and the document stays.
      expect(previous.dirty && !state.dirty && state.doc === previous.doc).toBe(false)
      // What the keeper of recent drawings takes for another drawing: other content with no mark and no step of Undo.
      const bare = !state.dirty && state.past.length === 0 && state.future.length === 0
      expect(bare && state.doc !== previous.doc && said(state.doc) !== said(previous.doc)).toBe(false)
      expect([state.past, state.future]).toEqual([previous.past, previous.future])
    }
    if (work === 'changed') expect(transitions.every(([state]) => state.dirty)).toBe(true)
  })

  const ENDINGS: Array<[string, () => Event]> = [
    ['a key', () => new KeyboardEvent('keydown', { key: 'o', bubbles: true, cancelable: true })],
    ['a chord', () => new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })],
    ['a paste with no key', () => new Event('paste', { bubbles: true, cancelable: true })],
    ['a cut with no key', () => new Event('cut', { bubbles: true, cancelable: true })],
    ['a press of the pointer', () => new Event('pointerdown', { bubbles: true, cancelable: true })],
  ]

  it.each(ENDINGS)('%s that ends the replay is spent on ending it and reaches nobody; the next one reaches the page and finds the drawing of the person', (_, make) => {
    const take = stage(work)
    const before = person()
    begin(take)
    frameAt(100)
    const found: ArchDocument[] = []
    const hears = (): void => void found.push(onStage())
    const kinds = ['keydown', 'paste', 'cut', 'pointerdown']
    for (const kind of kinds) document.body.addEventListener(kind, hears)
    const [first, next] = [make(), make()]
    document.body.dispatchEvent(first)
    expect([ended, found, first.defaultPrevented]).toEqual([1, [], true])
    expectAsBefore(before)
    document.body.dispatchEvent(next)
    for (const kind of kinds) document.body.removeEventListener(kind, hears)
    expect([found, next.defaultPrevented]).toEqual([[before.doc], false])
    expect(found[0]).toBe(before.doc)
    expectAsBefore(before)
  })

  const MOVES = ['entering', 'leaving'] as const

  it.each(MOVES)('does not begin while a move between diagrams runs (%s), and touches nothing then', (move) => {
    const take = stage(work)
    const before = person()
    useUI.setState({ diagramTransition: move })
    expect(play(take, { now: () => clock })).toBeNull()
    expect([frames.length, input, poses, useDoc.getState().inGesture()]).toEqual([0, [], [], false])
    expectAsBefore(before)
  })

  it.each(MOVES)('ends the moment a move between diagrams begins (%s): the drawing is back before the move touches it', (move) => {
    const take = stage(work)
    const before = person()
    begin(take)
    frameAt(100)
    useUI.getState().setDiagramTransition(move)
    expect([ended, frames.length, input, poses[poses.length - 1], useDoc.getState().inGesture()]).toEqual([1, 0, [false, true], HOME, false])
    expectAsBefore(before)
  })

  /** What somebody else may ask of the store in mid replay, by any road, and whether the store cancels the bracket for it. */
  const others: Array<[string, () => void, 'cancels' | 'commits']> = [
    ['leaves a diagram', () => void useDoc.getState().exitDiagram(), 'commits'],
    ['goes into the diagram of a shape', () => void useDoc.getState().enterDiagram('gate'), 'cancels'],
    ['commits the bracket', () => useDoc.getState().commit(), 'commits'],
    ['cancels the bracket', () => useDoc.getState().cancel(), 'cancels'],
    ['commits the bracket and opens one of their own', () => (useDoc.getState().commit(), useDoc.getState().begin()), 'commits'],
  ]

  it.each(others)('when somebody else %s in mid replay, no state of the take is the drawing after: the replay has ended and all is as before', (_, does, how) => {
    const take = stage(work)
    const before = person()
    begin(take)
    frameAt(100)
    does()
    frameAt(200)
    if (useDoc.getState().inGesture()) useDoc.getState().cancel()
    expect([ended, frames.length, input, poses[poses.length - 1]]).toEqual([1, 0, [false, true], HOME])
    // A cancel of the store's own on a drawing with no unsaved changes is content that changes with no mark: the list of recent drawings takes note of it.
    const noted = how === 'cancels' && work === 'just opened'
    expectAsBefore(noted ? { ...before, kept: person().kept } : before)
  })

  it('a leave of the diagram that the person stands in, asked of the store in mid replay, goes from their drawing: it gives what it gives with no replay, and Undo has its steps', () => {
    const take = stage(work)
    const store = useDoc.getState()
    store.createSubDiagram('gate')
    if (work === 'just opened') store.setDocument(onStage())
    store.enterDiagram('gate')
    store.exitDiagram()
    const left = said(onStage())
    /** The flow of the diagram outside: it is set aside while the person stands in the gate. */
    const outside = flowNow()
    store.enterDiagram('gate')
    const before = person()
    begin(take)
    frameAt(100)
    expect(store.exitDiagram()).toBe('gate')
    const after = person()
    expect([said(after.doc), ended, poses[poses.length - 1]]).toEqual([left, 1, HOME])
    expect(after.top).toBe(before.top)
    expect({ ...after, doc: 0, top: 0, flow: 0 }).toEqual({ ...before, doc: 0, top: 0, flow: 0 })
    // The run that was set aside for the diagram outside went through the replay: it flows there again.
    expect([after.flow, before.flow.run.flights.length]).toEqual([outside, 0])
  })

  const closings: Array<[string, () => void]> = [
    ['closed', () => useDoc.getState().cancel()],
    ['closed and opened again by somebody else', () => (useDoc.getState().cancel(), useDoc.getState().begin())],
  ]

  it.each(closings)('lays no state once its bracket was %s without a word, and puts the view back', (_, does) => {
    const take = stage(work)
    const before = person()
    // A take that begins as the drawing stands: nothing but the drawing itself is on the stage, so the store says nothing of the closing.
    begin({ ...take, drawing: before.doc })
    does()
    frameAt(100)
    if (useDoc.getState().inGesture()) useDoc.getState().cancel()
    expect([ended, frames.length, input, poses[poses.length - 1]]).toEqual([1, 0, [false, true], HOME])
    expectAsBefore(before)
  })
})

describe('a replay and the rest of looking', () => {
  const rest = (): unknown => restOf(useUI.getState())

  it('shows readable names as the take had them from its first frame, and the phase in hand, show only and the layers in focus from their times on: in the theme of the person, with no word in what the browser keeps', () => {
    const take = stage('changed')
    const before = person()
    begin(take)
    expect([useUI.getState().theme, useUI.getState().names, rest()]).toEqual(['dark', false, SEEN.press])
    frameAt(119)
    expect(rest()).toEqual(SEEN.press)
    frameAt(120)
    expect(rest()).toEqual(SEEN.phase)
    frameAt(180)
    expect([rest(), useUI.getState().theme, kept()]).toEqual([SEEN.focus, 'dark', before.kept])
    frameAt(300)
    expectAsBefore(before)
  })

  it('plays a take that holds no rest of looking as before: what the person looks at stays theirs from the first frame to the last', () => {
    const take = stage('changed')
    const plain = (look: TakeLook): TakeLook => ({ flat: look.flat, projection: look.projection })
    const before = lookingOf(useUI.getState())
    begin({ ...take, head: undefined, look: plain(take.look), looks: take.looks.map((look) => ({ ms: look.ms, is: plain(look.is) })) })
    for (const ms of [0, 120, 180, 250]) {
      frameAt(ms)
      expect(lookingOf(useUI.getState()), `at ${ms}`).toEqual(before)
    }
    expect(ended).toBe(0)
  })

  it('lays once more what a keeper of the store turned in answer: after a replay that moved the phase in hand the story in hand is the person’s', () => {
    const take = stage('changed')
    useUI.setState({ scenarioId: 'night-shift' })
    const before = person()
    // As the keeper of phases does: a phase in hand that moves takes the story that fits it.
    stops.push(useUI.subscribe((state, previous) => void (state.phaseAt !== previous.phaseAt && useUI.setState({ scenarioId: `fits ${state.phaseAt}` }))))
    begin(take)
    frameAt(120)
    expect(useUI.getState().scenarioId).toBe('fits spring')
    frameAt(300)
    expect(ended).toBe(1)
    expectAsBefore(before)
  })

  it('gives readable names back where another drawing came, and leaves the rest of looking to that drawing', () => {
    const take = stage('changed')
    begin(take)
    frameAt(120)
    useDoc.getState().setDocument(createDocument('Another'))
    expect([ended, useUI.getState().theme, useUI.getState().names, rest()]).toEqual([1, 'dark', true, SEEN.phase])
  })
})

describe('the press of the pointer that ends a replay', () => {
  /** The rest of a press, in an order in which a browser sends it. */
  const REST = ['contextmenu', 'pointerup', 'click']
  /** Ends a replay by a press on the page; then says which of `kinds`, sent to the page in turn, reach it. */
  function afterThePress(kinds: string[], between: () => void = () => undefined): string[] {
    begin(stage('changed'))
    frameAt(100)
    const until = ended
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }))
    expect(ended).toBe(until + 1)
    between()
    const heard: string[] = []
    const hears = (event: Event): void => void heard.push(event.type)
    for (const kind of new Set(kinds)) document.body.addEventListener(kind, hears)
    for (const kind of kinds) document.body.dispatchEvent(kind === 'click' ? new MouseEvent(kind, { bubbles: true, cancelable: true, detail: 1 }) : new Event(kind, { bubbles: true, cancelable: true }))
    for (const kind of new Set(kinds)) document.body.removeEventListener(kind, hears)
    return heard
  }

  it('is spent whole: its pointerup, its click and its menu reach nobody, so it never presses the button that came under it', () => {
    expect(afterThePress(['pointerup', 'click'])).toEqual([])
    expect(afterThePress(['contextmenu', 'pointerup'])).toEqual([])
    expect(afterThePress(['pointerup', 'contextmenu'])).toEqual([])
  })

  it('is over with its click: the click after it reaches the page', () => {
    expect(afterThePress(['pointerup', 'click', 'click'])).toEqual(['click'])
  })

  it('is not a click that a key or the page made: such a click reaches the page while the rest of the press is still waited for', () => {
    let made = 0
    const hears = (): void => void (made += 1)
    document.body.addEventListener('click', hears)
    stops.push(() => document.body.removeEventListener('click', hears))
    const rest = afterThePress(['pointerup', 'click'], () => document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
    expect([made, rest]).toEqual([1, []])
  })

  it('is over when the turn of its pointerup is: a drag that ends with no click leaves the next click to the page', () => {
    vi.useFakeTimers()
    stops.push(() => vi.useRealTimers())
    const heard = afterThePress(['pointerup'])
    vi.advanceTimersByTime(0)
    expect([heard, afterThePress(REST, () => (document.body.dispatchEvent(new Event('pointerup', { bubbles: true })), vi.advanceTimersByTime(0)))]).toEqual([[], REST])
  })

  it('is over at the next press: that press and all that follows it are the page’s', () => {
    expect(afterThePress(['pointerdown', ...REST])).toEqual(['pointerdown', ...REST])
  })

  it('is over after two seconds at the latest: a pointerup that never came does not leave the page deaf', () => {
    vi.useFakeTimers()
    stops.push(() => vi.useRealTimers())
    expect(afterThePress(REST, () => vi.advanceTimersByTime(1_999))).toEqual([])
    expect(afterThePress(REST, () => vi.advanceTimersByTime(2_000))).toEqual(REST)
  })
})

describe('a key that is held down and a replay', () => {
  it('presses nothing: its repeats neither press a button of the replay nor end it, and after the end they are spent until the key is let go', () => {
    const take = stage('changed')
    const own = ownButton()
    begin(take, (event) => event.target === own)
    frameAt(100)
    const heard: string[] = []
    const hears = (event: KeyboardEvent): void => void heard.push(event.key)
    own.addEventListener('keydown', hears)
    stops.push(() => own.removeEventListener('keydown', hears))
    /** One more repeat of Enter on the button: whether it was spent. */
    const repeat = (): boolean => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })
      own.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect([repeat(), repeat(), ended, heard]).toEqual([true, true, 0, []])
    // The take runs out with the key still down.
    ;[200, 300].forEach(frameAt)
    expect([ended, repeat(), repeat(), heard]).toEqual([1, true, true, []])
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }))
    expect([repeat(), heard]).toEqual([false, ['Enter']])
  })

  it('is the next key’s own again: after a replay a key that is pressed anew repeats as ever', () => {
    const take = stage('changed')
    begin(take).end()
    const fresh = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
    const again = new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: true, bubbles: true, cancelable: true })
    document.body.dispatchEvent(fresh)
    document.body.dispatchEvent(again)
    expect([fresh.defaultPrevented, again.defaultPrevented]).toEqual([false, false])
  })
})

describe('what a replay hears after its end', () => {
  /** The listeners of the window that were laid since and are still there, by the kind of what they hear. */
  const heardOnWindow = (): (() => string[]) => {
    const laid: Array<[string, unknown]> = []
    const [add, remove] = [window.addEventListener.bind(window), window.removeEventListener.bind(window)]
    const adds = vi.spyOn(window, 'addEventListener').mockImplementation((kind: string, listener: EventListenerOrEventListenerObject, how?: boolean | AddEventListenerOptions) => {
      laid.push([kind, listener])
      add(kind, listener, how)
    })
    const removes = vi.spyOn(window, 'removeEventListener').mockImplementation((kind: string, listener: EventListenerOrEventListenerObject, how?: boolean | EventListenerOptions) => {
      const at = laid.findIndex(([one, by]) => one === kind && by === listener)
      if (at >= 0) laid.splice(at, 1)
      remove(kind, listener, how)
    })
    stops.push(() => [adds, removes].forEach((spy) => spy.mockRestore()))
    return () => laid.map(([kind]) => kind).sort()
  }
  /** A repeat of a key that is held down: whether it was spent. */
  const repeat = (): boolean => {
    const event = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })
    document.body.dispatchEvent(event)
    return event.defaultPrevented
  }
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    stops.push(() => vi.useRealTimers())
  })

  it('is nothing two seconds later, of ten replays one after the other as of one: no key has to be pressed for it', () => {
    const take = stage('changed')
    const heard = heardOnWindow()
    for (let count = 0; count < 10; count += 1) begin(take).end()
    vi.advanceTimersByTime(1_999)
    expect(new Set(heard())).toEqual(new Set(['keydown', 'keyup']))
    vi.advanceTimersByTime(1)
    expect(heard()).toEqual([])
  })

  it('is a key that is still held down for as long as it repeats, and nothing once it is let go', () => {
    const take = stage('changed')
    const heard = heardOnWindow()
    begin(take).end()
    for (let held = 0; held < 4; held += 1) {
      vi.advanceTimersByTime(1_500)
      expect(repeat()).toBe(true)
    }
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }))
    expect([heard(), repeat()]).toEqual([[], false])
  })
})

describe('a replay and what is not its own', () => {
  it('leaves another drawing that comes to the stage as it came, lays nothing on it and gives the camera and the flag back', () => {
    const take = stage('changed')
    begin(take)
    frameAt(100)
    const other = createDocument('Another drawing')
    useDoc.getState().setDocument(other)
    const arrived = onStage()
    frameAt(200)
    expect([onStage(), said(onStage()), ended, frames.length, input, useUI.getState().exporting, useDoc.getState().inGesture()]).toEqual([arrived, said(other), 1, 0, [false, true], false, false])
    // The camera is where that drawing put it: the view of before was of the drawing that left.
    expect(poses).not.toContainEqual(HOME)
  })

  it('goes on under its own buttons and under a key that only holds another; Escape reaches nobody else', () => {
    const take = stage('changed')
    const own = document.createElement('button')
    document.body.append(own)
    begin(take, (event) => event.target === own)
    frameAt(100)
    own.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    for (const key of ['Enter', ' ', 'Tab']) own.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    own.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }))
    expect(ended).toBe(0)
    const heard: string[] = []
    const hears = (event: KeyboardEvent): void => void heard.push(event.key)
    document.body.addEventListener('keydown', hears)
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(escape)
    document.body.removeEventListener('keydown', hears)
    own.remove()
    expect([ended, heard, escape.defaultPrevented]).toEqual([1, [], true])
  })

  it('ends at Escape while the keyboard stands on one of its own buttons', () => {
    const take = stage('changed')
    const before = person()
    const own = document.createElement('button')
    document.body.append(own)
    begin(take, (event) => event.target === own)
    frameAt(100)
    own.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    own.remove()
    expect(ended).toBe(1)
    expectAsBefore(before)
  })

  it('ends when a file is dropped on one of its own buttons', () => {
    const take = stage('changed')
    const before = person()
    const own = ownButton()
    begin(take, (event) => event.target === own)
    frameAt(100)
    own.dispatchEvent(new Event('drop', { bubbles: true }))
    expect(ended).toBe(1)
    expectAsBefore(before)
  })

  it('with no clock of its own shows what it is asked for, in any order, asks the page for no frame and says when it has ended', () => {
    const take = stage('changed')
    const before = person()
    const replay = play(take, { stepped: true, ended: () => void (ended += 1) })
    if (!replay) throw new Error('the replay did not begin')
    expect([frames.length, useUI.getState().exporting, useDoc.getState().inGesture()]).toEqual([0, true, true])
    const shows = (ms: number) => [replay.at(ms), said(onStage())]
    expect(shows(150)).toEqual([true, said(take.states[0].is)])
    expect(shows(0)).toEqual([true, said(take.drawing)])
    // Past its length it shows its last moment, and goes on until it is told to end.
    expect(shows(take.length * 9)).toEqual([true, said(take.states[1].is)])
    expect([frames.length, ended]).toEqual([0, 0])
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q' }))
    expect([replay.at(100), ended]).toEqual([false, 1])
    expectAsBefore(before)
  })

  it('does not begin while a drag or a capture holds the drawing, and touches nothing then', () => {
    const take = stage('changed')
    const before = person()
    useDoc.getState().begin()
    expect(play(take, { now: () => clock })).toBeNull()
    useDoc.getState().cancel()
    useUI.setState({ exporting: true })
    expect(play(take, { now: () => clock })).toBeNull()
    useUI.setState({ exporting: false })
    expect([frames.length, input, poses]).toEqual([0, [], []])
    expectAsBefore(before)
  })

  it.each([false, true])('does not begin while the stage holds another drawing than the one of the take (stepped by its caller: %s), and touches nothing then', (stepped) => {
    const take = stage('changed')
    useDoc.getState().setDocument(createDocument('Another drawing'))
    const before = person()
    expect(play(take, { now: () => clock, stepped })).toBeNull()
    expect([frames.length, input, poses]).toEqual([0, [], []])
    expectAsBefore(before)
  })

  it('shows a state inside the diagram of a shape as the document that it is, and calls neither the way into a diagram nor a setter of the store of looking', () => {
    const take = stage('changed')
    const inside = { ...take.states[0].is, openDiagramId: 'inner' } as ArchDocument
    const called: string[] = []
    const spy = (owner: object, name: string): void => void vi.spyOn(owner as Record<string, () => unknown>, name).mockImplementation(() => void called.push(name))
    for (const name of ['enterDiagram', 'exitDiagram', 'apply', 'commit', 'setDocument', 'undo', 'redo']) spy(useDoc.getState(), name)
    const setters = Object.entries(useUI.getState()).filter(([, value]) => typeof value === 'function')
    expect(setters.length).toBeGreaterThan(40)
    for (const [name] of setters) spy(useUI.getState(), name)

    begin({ ...take, states: [{ ms: 100, is: inside }, take.states[1]] })
    frameAt(100)
    expect([onStage(), onStage().openDiagramId]).toEqual([inside, 'inner'])
    ;[180, 200, 300].forEach(frameAt)
    expect([ended, called]).toEqual([1, []])
  })
})
