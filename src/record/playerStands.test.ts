// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { watchReplacements } from '../persistence/replace'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import type { CameraPose } from '../model/types'
import { useSim } from '../sim/simStore'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { play } from './player'
import type { Replay } from './player'
import { expectSame, HOME, onStage, personNow, personOnStage, poseAt, said } from './replayTestkit'
import { stateAt } from './take'
import type { Take } from './take'

/** The moments of a take that were laid on the stage are counted where the one place answers them. */
vi.mock('./take', async (original) => {
  const real = await original<typeof import('./take')>()
  return { ...real, stateAt: vi.fn(real.stateAt) }
})

let clock = 0
let frames: FrameRequestCallback[] = []
let poses: CameraPose[] = []
let stops: Array<() => void> = []
let ended = 0
let stood: boolean[] = []

/** The next frame of the page, with the clock of the row at `ms`. True where a frame waited. */
function frameAt(ms: number): boolean {
  clock = ms
  const frame = frames.shift()
  frame?.(0)
  return frame !== undefined
}

/** The moments laid since the count was last taken, as the milliseconds that were asked of the take. */
function laid(): number[] {
  const asked = vi.mocked(stateAt).mock.calls.map(([, ms]) => ms)
  vi.mocked(stateAt).mockClear()
  return asked
}

const begin = (take: Take, spares?: (event: Event) => boolean): Replay => {
  const replay = play(take, { now: () => clock, spares, ended: () => void (ended += 1), stood: (stands) => void stood.push(stands) })
  if (!replay) throw new Error('the replay did not begin')
  laid()
  return replay
}

const key = (name: string, more: KeyboardEventInit = {}): KeyboardEvent => new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more })

/** A thing of the replay's own in the page: a button, or a track as the slider of the kit lays one. */
function own(kind: 'button' | 'track'): HTMLElement {
  const thing = document.createElement(kind === 'button' ? 'button' : 'div')
  if (kind === 'track') thing.setAttribute('role', 'slider')
  document.body.append(thing)
  stops.push(() => thing.remove())
  return thing
}

beforeEach(() => {
  clock = 0
  frames = []
  poses = []
  ended = 0
  stood = []
  vi.mocked(stateAt).mockClear()
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
  let pose = HOME
  bridge.camera = {
    getPose: () => pose,
    setPose: (to: CameraPose) => (poses.push(to), (pose = to), Promise.resolve()),
    setInputEnabled: () => undefined,
  } as unknown as CameraApi
  useUI.setState({ appMode: 'basic', record: true, presenting: false, exporting: false, diagramTransition: null, viewMode: '2d', projection: 'perspective' })
  stops = [watchReplacements()]
})

afterEach(() => {
  for (const stop of stops) stop()
  if (useDoc.getState().inGesture()) useDoc.getState().cancel()
  bridge.camera = null
  vi.unstubAllGlobals()
})

describe('a replay that stands', () => {
  it('lays nothing in the frames of the page while it stands, and its time stands', () => {
    const replay = begin(personOnStage('changed'))
    frameAt(40)
    expect(laid()).toEqual([40])
    replay.stand()
    expect([replay.stands(), stood]).toEqual([true, [true]])
    for (const ms of [60, 120, 250, 900]) frameAt(ms)
    expect([laid(), replay.elapsed(), ended]).toEqual([[], 40, 0])
  })

  it('goes on from the moment at which it stood: the time that passed meanwhile is not of the take', () => {
    const take = personOnStage('changed')
    const replay = begin(take)
    frameAt(40)
    replay.stand()
    clock = 5000
    replay.goOn()
    expect([replay.stands(), stood, replay.elapsed()]).toEqual([false, [true, false], 40])
    frameAt(5070)
    expect([laid(), said(onStage()), ended]).toEqual([[40, 110], said(take.states[0].is), 0])
    frameAt(5000 + take.length)
    expect(ended).toBe(1)
  })

  it('stands at the end until it is ended, and Escape ends it', () => {
    const take = personOnStage('changed')
    const replay = begin(take)
    replay.stand()
    replay.pull(take.length)
    for (const ms of [10, 400, 4000]) frameAt(ms)
    expect([laid(), replay.elapsed(), ended, useUI.getState().exporting]).toEqual([[take.length], take.length, 0, true])
    document.body.dispatchEvent(key('Escape'))
    expect([ended, useUI.getState().exporting]).toEqual([1, false])
  })

  it('stands the data flow of the take with it, and gone on the flow is as the take says at that moment', () => {
    const take: Take = { ...personOnStage('changed'), flow: { run: null, playing: true, controls: [{ ms: 150, is: { kind: 'pause' } }] } }
    const replay = begin(take)
    expect(useSim.getState().playing).toBe(true)
    replay.stand()
    expect(useSim.getState().playing).toBe(false)
    replay.goOn()
    expect(useSim.getState().playing).toBe(true)
    replay.stand()
    replay.pull(200)
    frameAt(10)
    replay.goOn()
    expect(useSim.getState().playing).toBe(false)
  })
})

describe('a replay that is pulled', () => {
  it('lays one moment for each pull in a frame of its own, and of three pulls in one frame the last alone', () => {
    const replay = begin(personOnStage('changed'))
    replay.stand()
    for (const [at, ms] of [[10, 250], [20, 30], [30, 190], [40, 100]]) {
      replay.pull(ms)
      frameAt(at)
    }
    expect(laid()).toEqual([250, 30, 190, 100])
    for (const ms of [20, 280, 130]) replay.pull(ms)
    frameAt(50)
    frameAt(60)
    expect([laid(), replay.elapsed()]).toEqual([[130], 130])
  })

  it('shows what the take answers for that moment: the state, the way of looking and the pose', () => {
    const take = personOnStage('changed')
    const replay = begin(take)
    replay.stand()
    replay.pull(190)
    frameAt(10)
    expect([said(onStage()), useUI.getState().viewMode, poses[poses.length - 1]]).toEqual([said(take.states[0].is), '3d', poseAt(4)])
    replay.pull(110)
    frameAt(20)
    expect([said(onStage()), useUI.getState().viewMode, poses[poses.length - 1]]).toEqual([said(take.states[0].is), '2d', poseAt(0)])
  })

  it('takes a pull before the press for the press and one past the end for the end', () => {
    const take = personOnStage('changed')
    const replay = begin(take)
    replay.stand()
    replay.pull(-70)
    frameAt(10)
    replay.pull(take.length + 900)
    frameAt(20)
    expect([laid(), replay.elapsed(), ended]).toEqual([[0, take.length], take.length, 0])
  })

  it('runs on from the moment pulled to where it ran before the pull', () => {
    const take = personOnStage('changed')
    const replay = begin(take)
    frameAt(20)
    replay.pull(210)
    frameAt(30)
    frameAt(50)
    expect([laid(), replay.stands(), said(onStage()), ended]).toEqual([[20, 210, 240], false, said(take.states[1].is), 0])
  })

  it('stands under the hand that pulls: one that ran and is pulled to the end ends when it is let go, never before', () => {
    const take = personOnStage('changed')
    const replay = begin(take)
    frameAt(20)
    replay.pullBegins()
    replay.pull(take.length)
    for (const ms of [30, 700, 6000]) frameAt(ms)
    expect([laid(), ended, replay.stands(), stood]).toEqual([[20, take.length], 0, false, []])
    replay.pullEnds()
    frameAt(6010)
    expect(ended).toBe(1)
  })

  it('leaves a look that stood standing when the hand lets go', () => {
    const replay = begin(personOnStage('changed'))
    replay.stand()
    replay.pullBegins()
    replay.pull(90)
    frameAt(10)
    replay.pullEnds()
    expect([frameAt(4000), replay.stands(), replay.elapsed(), ended]).toEqual([false, true, 90, 0])
  })
})

describe.each(['changed', 'just opened'] as const)('after a replay that stood and was pulled, on a drawing that the person has %s', (work) => {
  it.each([
    ['Escape', () => void document.body.dispatchEvent(key('Escape'))],
    ['its end', (replay: Replay) => (replay.goOn(), void frameAt(90_000))],
    ['whoever ends it', (replay: Replay) => replay.end()],
  ])('the drawing, the steps of Undo and Redo, the mark, the view, the selection and the flow of the person are back: ended by %s', (_, ends) => {
    const take = personOnStage(work)
    const before = personNow()
    const replay = begin(take)
    frameAt(120)
    replay.stand()
    for (const [at, ms] of [[130, 290], [140, 10], [150, 205]]) {
      replay.pull(ms)
      frameAt(at)
    }
    ends(replay)
    expect(ended).toBe(1)
    expectSame(before, personNow())
  })
})

describe('a take that holds less than a take of today', () => {
  const less: Array<[string, (take: Take) => Take]> = [
    [
      'no head',
      (take) => {
        const { head, ...rest } = take
        return head ? rest : take
      },
    ],
    ['no look and no pose after the press, and no flow, pointer or command', (take) => ({ ...take, looks: [], poses: [] })],
    ['no state after the press', (take) => ({ ...take, states: [] })],
  ]
  it.each(less)('plays, stands, is pulled and ends: %s', (_, without) => {
    const whole = personOnStage('changed')
    const before = personNow()
    const take = without(whole)
    const replay = begin(take)
    frameAt(50)
    replay.stand()
    replay.pull(260)
    frameAt(60)
    replay.goOn()
    frameAt(70)
    expect([laid(), ended]).toEqual([[50, 260, 270], 0])
    frameAt(900)
    expect(ended).toBe(1)
    expectSame(before, personNow())
  })

  it('a take of no length ends at once, and neither stands nor is pulled after it', () => {
    const replay = play({ ...personOnStage('changed'), length: 0 }, { now: () => clock, ended: () => void (ended += 1), stood: (stands) => void stood.push(stands) })
    replay?.stand()
    replay?.pull(40)
    expect([ended, replay?.stands(), stood, frames.length]).toEqual([1, false, [], 0])
  })
})

describe('the keys of a replay that stands and is pulled', () => {
  it('Space on the page turns it once and reaches nobody; held down it turns it once', () => {
    const replay = begin(personOnStage('changed'))
    const heard: string[] = []
    const hears = (event: KeyboardEvent): void => void heard.push(event.key)
    window.addEventListener('keydown', hears)
    stops.push(() => window.removeEventListener('keydown', hears))
    const first = key(' ')
    document.body.dispatchEvent(first)
    expect([replay.stands(), stood, first.defaultPrevented, heard, ended]).toEqual([true, [true], true, [], 0])
    for (let held = 0; held < 4; held += 1) document.body.dispatchEvent(key(' ', { repeat: true }))
    expect([replay.stands(), stood, heard, ended]).toEqual([true, [true], [], 0])
    document.body.dispatchEvent(key(' '))
    expect([replay.stands(), stood, heard, ended]).toEqual([false, [true, false], [], 0])
  })

  it('Space with a key held beside it ends the replay as every chord does', () => {
    const replay = begin(personOnStage('changed'))
    document.body.dispatchEvent(key(' ', { shiftKey: true }))
    expect([replay.stands(), ended]).toEqual([false, 1])
  })

  it('Space on a button of the replay stays of the button, and on its track it turns the replay', () => {
    const button = own('button')
    const track = own('track')
    const replay = begin(personOnStage('changed'), (event) => event.target === button || event.target === track)
    const onButton = key(' ')
    button.dispatchEvent(onButton)
    expect([replay.stands(), onButton.defaultPrevented, ended]).toEqual([false, false, 0])
    const onTrack = key(' ')
    track.dispatchEvent(onTrack)
    expect([replay.stands(), onTrack.defaultPrevented, ended]).toEqual([true, true, 0])
  })

  it.each(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])('%s on the track of the replay reaches the track, held down too, and on the page it ends the replay', (name) => {
    const track = own('track')
    begin(personOnStage('changed'), (event) => event.target === track)
    const heard: boolean[] = []
    track.addEventListener('keydown', (event) => void heard.push(event.repeat))
    for (const event of [key(name), key(name, { repeat: true }), key(name, { shiftKey: true })]) {
      track.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
    }
    expect([heard, ended]).toEqual([[false, true, false], 0])
    track.dispatchEvent(key(name, { ctrlKey: true }))
    expect(ended).toBe(1)
  })

  it('an arrow on the page, and one on a track that is not of the replay, end it and reach nobody', () => {
    const track = own('track')
    const heard: string[] = []
    track.addEventListener('keydown', (event) => void heard.push(event.key))
    for (const target of [document.body, track]) {
      begin(personOnStage('changed'), () => false)
      const arrow = key('ArrowRight')
      target.dispatchEvent(arrow)
      expect(arrow.defaultPrevented).toBe(true)
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }))
    }
    expect([heard, ended]).toEqual([[], 2])
  })

  /** A thing of the page that is no part of the replay: a field that takes typed text, or a control that takes none. */
  function ofThePage(kind: 'input' | 'textarea' | 'edited in place' | 'tick' | 'select'): HTMLElement {
    const thing = document.createElement(kind === 'edited in place' ? 'p' : kind === 'tick' ? 'input' : kind)
    if (kind === 'edited in place') thing.setAttribute('contenteditable', 'true')
    if (kind === 'tick') thing.setAttribute('type', 'checkbox')
    document.body.append(thing)
    stops.push(() => thing.remove())
    return thing
  }

  it.each(['input', 'textarea', 'edited in place'] as const)('Space in a field that takes typed text is the field\'s own, held down too: it reaches the page, turns nothing and ends nothing (%s)', (kind) => {
    const field = ofThePage(kind)
    const replay = begin(personOnStage('changed'))
    const heard: boolean[] = []
    const hears = (event: KeyboardEvent): void => void heard.push(event.repeat)
    window.addEventListener('keydown', hears)
    stops.push(() => window.removeEventListener('keydown', hears))
    const blanks = [key(' '), key(' ', { repeat: true }), key(' ', { repeat: true })]
    for (const blank of blanks) field.dispatchEvent(blank)
    expect([blanks.map((blank) => blank.defaultPrevented), heard, replay.stands(), stood, ended]).toEqual([[false, false, false], [false, true, true], false, [], 0])
    field.dispatchEvent(key('a'))
    expect(ended).toBe(1)
  })

  it.each(['tick', 'select'] as const)('Space on a control of the page that takes no typed text turns the replay and reaches nobody (%s)', (kind) => {
    const control = ofThePage(kind)
    const replay = begin(personOnStage('changed'))
    const blank = key(' ')
    control.dispatchEvent(blank)
    expect([replay.stands(), stood, blank.defaultPrevented, ended]).toEqual([true, [true], true, 0])
  })

  it('Space in a field that takes typed text ends a replay that is stepped by its caller, as on the page', () => {
    const field = ofThePage('input')
    const replay = play(personOnStage('changed'), { stepped: true, ended: () => void (ended += 1) })
    const blank = key(' ')
    field.dispatchEvent(blank)
    expect([ended, blank.defaultPrevented, replay?.at(150)]).toEqual([1, true, false])
  })

  it('Space ends a replay that is stepped by its caller and stands nothing there; its doors of standing and pulling do nothing', () => {
    const take = personOnStage('changed')
    const replay = play(take, { stepped: true, ended: () => void (ended += 1), stood: (stands) => void stood.push(stands) })
    replay?.stand()
    replay?.pullBegins()
    replay?.pull(200)
    expect([replay?.stands(), frames.length, stood, laid()]).toEqual([false, 0, [], []])
    expect(replay?.at(100)).toBe(true)
    document.body.dispatchEvent(key(' '))
    expect([ended, stood, replay?.at(150)]).toEqual([1, [], false])
  })
})
