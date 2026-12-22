// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { DID, HAND_WAIT_MS } from '../api/view'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { discardTake, saveTake, startTake, stopTake, useTake } from '../record/takeSession'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { RECORD_CORNER, SAVING_STOPPED } from '../ui/record/recordWords'
import { applyRecord, RECORD_REFUSED, RECORD_SAID, recordNow } from './recordAsked'
import { WOULD_FORGET_PERSONS_TAKE } from './takeBeganBy'
import { applyAndTell } from './uiActions'

/** A film that is made until it is told to stop, as the film of a take is: nothing is drawn here. */
vi.mock('../export/recording', () => ({
  saveTakeFilm: (_take: unknown, _name: string, { signal }: { signal: AbortSignal }) => new Promise((_made, ended) => signal.addEventListener('abort', () => ended(new Error('ended')))),
  filmWasEnded: () => true,
}))

/**
 * Record as a program asks for it: each of the four words, what the page answers, the take that the page then
 * holds, and every refusal with what it tells the program to do next.
 */

const depot = (): ArchDocument => applyOps(createDocument('Depot'), [{ op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' }]).doc
/** A batch of a program as the page lays it: a version from outside, with one step of Undo. */
const batchAdds = (id: string): void => useDoc.setState((s) => ({ doc: applyOps(s.doc, [{ op: 'addShape', id, kind: 'box', label: id }]).doc, past: [...s.past, s.doc], future: [], revision: s.revision + 1 }))
const shapes = (): string[] => Object.keys(useDoc.getState().doc.nodes).sort()
const phase = () => useTake.getState().phase
const refused = (sentence: string): string => `${DID.refused}: ${sentence}`

let clock = 0
let frames: FrameRequestCallback[] = []
const frameAt = (ms: number): void => {
  clock = ms
  frames.shift()?.(0)
}
/** The corner of Record is in the page, as after a press on the tab. */
const cornerThere = (): Promise<boolean> => Promise.resolve(true)
const ask = (word: unknown, corner = cornerThere) => applyRecord({ type: 'record', do: word }, corner)

/** A take of 900 ms in which a batch added the shape "gate" before its frame at 500, held after Stop. */
async function held(): Promise<void> {
  await ask('start')
  frameAt(400)
  batchAdds('gate')
  frameAt(500)
  frameAt(900)
  await ask('stop')
}

beforeEach(() => {
  clock = 0
  frames = []
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  useDoc.getState().setDocument(depot())
  useUI.setState({ appMode: 'basic', record: false, presenting: false, exporting: false, showUI: true, viewMode: '2d' })
})

afterEach(() => {
  discardTake()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the four words of record', () => {
  it('start turns the tab Record on and begins a take once the corner stands; the state says so', async () => {
    expect(recordNow()).toBeNull()
    const corner = vi.fn(() => {
      // The tab is on before the corner is waited for, and no take runs until it stands.
      expect([useUI.getState().record, phase()]).toEqual([true, 'idle'])
      return Promise.resolve(true)
    })
    expect(await ask('start', corner)).toBe(RECORD_SAID.started)
    expect(corner).toHaveBeenCalledTimes(1)
    expect([useUI.getState().record, phase()]).toEqual([true, 'recording'])
    frameAt(1_240)
    expect(recordNow()).toEqual({ state: 'recording', seconds: 1.2 })
  })

  it('stop ends the take, says its length and that the person saves it by the corner', async () => {
    await held()
    expect(phase()).toBe('taken')
    expect(recordNow()).toEqual({ state: 'held', seconds: 0.9 })
    await ask('discard')
    await ask('start')
    frameAt(2_900)
    expect(await ask('stop')).toBe('Stopped: a take of 2 s is held. Send "play" to show it or "discard" to forget it. The person saves it as a film with Save beside Play.')
  })

  it('a batch that adds a shape while the take is recorded is in the take, and is seen in the replay', async () => {
    await held()
    const { take } = useTake.getState()
    expect(Object.keys(take?.drawing.nodes ?? {})).toEqual(['crane'])
    expect(take?.states.map((state) => Object.keys(state.is.nodes).sort())).toEqual([['crane', 'gate']])
    // The person takes the shape away again: the replay shows it all the same, from its moment on.
    useDoc.getState().undo()
    expect(shapes()).toEqual(['crane'])
    clock = 5_000
    expect(await ask('play')).toBe('Playing the take of 0.9 s on the stage. It ends by itself, at a key or a press of the person, or at "stop".')
    expect(recordNow()).toEqual({ state: 'playing', seconds: 0.9 })
    frameAt(5_300)
    expect(shapes()).toEqual(['crane'])
    frameAt(5_600)
    expect(shapes()).toEqual(['crane', 'gate'])
    frameAt(5_900)
    expect([phase(), shapes()]).toEqual(['taken', ['crane']])
  })

  it('a key of the person stops a replay that a program started, and the take stays held', async () => {
    await held()
    const mine = useDoc.getState().doc
    clock = 5_000
    await ask('play')
    frameAt(5_500)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true, cancelable: true }))
    expect([phase(), useDoc.getState().doc, recordNow()]).toEqual(['taken', mine, { state: 'held', seconds: 0.9 }])
  })

  it('stop ends a replay as a key of the person does: the drawing and its steps of Undo are theirs again, and the take stays held', async () => {
    await held()
    const { doc: mine, past } = useDoc.getState()
    clock = 5_000
    await ask('play')
    frameAt(5_300)
    expect(useDoc.getState().doc).not.toBe(mine)
    expect(await ask('stop')).toBe('Stopped the replay: the take of 0.9 s is held. Send "play" to show it again or "discard" to forget it.')
    expect([phase(), useDoc.getState().doc, useDoc.getState().past, recordNow()]).toEqual(['taken', mine, past, { state: 'held', seconds: 0.9 }])
    expect(useDoc.getState().past).toBe(past)
    expect([useDoc.getState().inGesture(), useUI.getState().exporting]).toEqual([false, false])
  })

  it('discard in the middle of a replay ends it and forgets the take alone', async () => {
    await held()
    const mine = useDoc.getState().doc
    clock = 5_000
    await ask('play')
    frameAt(5_300)
    expect(await ask('discard')).toBe(RECORD_SAID.discarded)
    expect([phase(), useTake.getState().take, useDoc.getState().doc, useUI.getState().record, useDoc.getState().inGesture()]).toEqual(['idle', null, mine, true, false])
    expect(recordNow()).toEqual({ state: 'ready', seconds: 0 })
  })

  it('stop while the take is saved as a film cancels the saving as Cancel does, and the take stays held', async () => {
    await held()
    const { take } = useTake.getState()
    const said = vi.spyOn(useUI.getState(), 'toast')
    void saveTake({ kind: 'mp4', size: 'recorded' })
    expect(recordNow()).toEqual({ state: 'saving', seconds: 0.9 })
    expect(await ask('stop')).toBe('Stopped the saving: nothing was saved. The take of 0.9 s is held. Send "play" to show it or "discard" to forget it.')
    expect([phase(), useTake.getState().take]).toEqual(['taken', take])
    expect(said.mock.calls).toEqual([[SAVING_STOPPED]])
  })

  it('takes nothing but its four words', async () => {
    for (const odd of [undefined, 'save', 'Start', 3, null]) expect(await ask(odd)).toBe(false)
    expect([useUI.getState().record, phase()]).toEqual([false, 'idle'])
  })
})

describe('a list that arrives while a take holds the stage', () => {
  /** A list as it arrives at a page, and what the page answers for each of its actions. */
  const sent = async (...actions: unknown[]): Promise<string[]> => (await applyAndTell(actions)).map((one) => one.did)
  /** The same, for a list that waits: the wait for the hand runs to its end. */
  const sentAndWaited = async (...actions: unknown[]): Promise<string[]> => {
    const answered = sent(...actions)
    await vi.advanceTimersByTimeAsync(HAND_WAIT_MS)
    return answered
  }
  /** The take of `held` plays, 300 ms in. */
  async function replays(): Promise<void> {
    await held()
    clock = 5_000
    await ask('play')
    frameAt(5_300)
  }

  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] }))
  afterEach(() => void vi.useRealTimers())

  it('stop is not held back by the replay: it ends it at once, and the person has their drawing and their steps of Undo', async () => {
    await held()
    const { doc: mine, past } = useDoc.getState()
    clock = 5_000
    await ask('play')
    frameAt(5_300)
    expect(await sent({ type: 'record', do: 'stop' })).toEqual(['Stopped the replay: the take of 0.9 s is held. Send "play" to show it again or "discard" to forget it.'])
    expect([phase(), useDoc.getState().doc, recordNow()]).toEqual(['taken', mine, { state: 'held', seconds: 0.9 }])
    expect(useDoc.getState().past).toBe(past)
  })

  it('any other list is dropped whole and told that a recording plays; sent again after the replay, it is done', async () => {
    await replays()
    const turn = { type: 'view', mode: '3d' }
    const dropped = 'dropped: the hand was busy. A recording plays on the stage: nothing was changed. Try again after it.'
    expect(await sentAndWaited(turn)).toEqual([dropped])
    expect(await sentAndWaited({ type: 'record', do: 'stop' }, turn)).toEqual([dropped, dropped])
    expect([phase(), useUI.getState().viewMode]).toEqual(['playing', '2d'])
    frameAt(5_900)
    expect(phase()).toBe('taken')
    expect(await sent(turn)).toEqual([DID.done])
    expect(useUI.getState().viewMode).toBe('3d')
  })

  it('a drag of the person holds a word of record back as it holds every list, and says that they drag', async () => {
    await held()
    useDoc.getState().begin()
    expect(await sentAndWaited({ type: 'record', do: 'play' })).toEqual(["dropped: the hand was busy. The person's hand was busy (dragging): nothing was changed. Try again."])
    expect(phase()).toBe('taken')
    useDoc.getState().cancel()
  })
})

describe('what record refuses, each with what to do next', () => {
  it('start while a take is recorded, and while one is held: the take stays', async () => {
    await ask('start')
    frameAt(700)
    expect(await ask('start')).toBe(refused('A take is being recorded. Send "stop" first.'))
    expect(phase()).toBe('recording')
    await ask('stop')
    const { take } = useTake.getState()
    expect(await ask('start')).toBe(refused('A take of 0.7 s is held, and a start would throw it away. Send "discard" first if the person no longer needs it.'))
    expect([phase(), useTake.getState().take]).toEqual(['taken', take])
  })

  it('stop with nothing that runs', async () => {
    expect(await ask('stop')).toBe(refused('Nothing is being recorded. Send "start" to record.'))
    await held()
    expect(await ask('stop')).toBe(refused('Nothing is being recorded. A take of 0.9 s is held: send "play" or "discard".'))
  })

  it('play with no take, while one is recorded, while it plays, and on another drawing', async () => {
    expect(await ask('play')).toBe(refused('No take is held. Send "start", then "stop", and then "play".'))
    await ask('start')
    expect(await ask('play')).toBe(refused('The take is still being recorded. Send "stop" first.'))
    frameAt(900)
    await ask('stop')
    clock = 5_000
    await ask('play')
    expect(await ask('play')).toBe(refused('The take is playing on the stage. Send "stop" first to end the replay.'))
    expect(await ask('start')).toBe(refused('The take is playing on the stage. Send "stop" first to end the replay.'))
    expect(phase()).toBe('playing')
    frameAt(5_900)
    expect(phase()).toBe('taken')
    const other = createDocument('Another')
    useDoc.getState().setDocument(other)
    expect(await ask('play')).toBe(refused('The take plays on the drawing it was recorded on, and another drawing is on the stage. Bring that drawing back, or send "discard".'))
    expect([phase(), useDoc.getState().doc.id]).toEqual(['taken', other.id])
  })

  it('discard with nothing held, and while a take is recorded', async () => {
    expect(await ask('discard')).toBe(refused('No take is held, so there is nothing to discard.'))
    await ask('start')
    expect(await ask('discard')).toBe(refused('The take is still being recorded. Send "stop" first.'))
    expect(phase()).toBe('recording')
  })

  it('every word while an export runs and while the person presents; every word but stop while the take is saved as a film', async () => {
    useUI.setState({ exporting: true })
    for (const word of ['start', 'stop', 'play', 'discard']) expect(await ask(word)).toBe(refused('An export is running on that tab. Send the command again when it has ended.'))
    useUI.setState({ exporting: false, presenting: true })
    for (const word of ['start', 'stop', 'play', 'discard']) expect(await ask(word)).toBe(refused('The person is presenting. Send the command again after the presentation.'))
    expect(useUI.getState().record).toBe(false)
    useUI.setState({ presenting: false })
    await held()
    const { take } = useTake.getState()
    void saveTake({ kind: 'mp4', size: 'recorded' })
    // The flag of a capture is the film's own while it is made.
    useUI.setState({ exporting: true })
    for (const word of ['start', 'play', 'discard']) expect(await ask(word)).toBe(refused('The take is being saved as a film. Send "stop" to cancel the saving, or send the command again when the film is made.'))
    expect([phase(), useTake.getState().take]).toEqual(['saving', take])
    useUI.setState({ exporting: false })
  })

  it('every word on a tab that is not in Basic, and says where Record is today', async () => {
    useUI.setState({ appMode: 'factory' })
    for (const word of ['start', 'stop', 'play', 'discard']) expect(await ask(word)).toBe(refused('Record is in the Basic interface alone today. Take the tab to Basic first, then send the command again.'))
    expect(useUI.getState().record).toBe(false)
  })

  it('start where the interface is hidden, and where the corner does not come: no take begins', async () => {
    useUI.setState({ showUI: false })
    expect(await ask('start')).toBe(refused('The interface is hidden on that tab, so the button of Record is not there. Ask the person to show it, then send "start" again.'))
    expect([useUI.getState().record, phase()]).toEqual([false, 'idle'])
    useUI.setState({ showUI: true })
    expect(await ask('start', () => Promise.resolve(false))).toBe(refused('The button of Record did not come to the page. Send "start" again.'))
    expect(phase()).toBe('idle')
    // The person left the tab Record while the corner was waited for.
    expect(await ask('start', () => (useUI.getState().setRecord(false), Promise.resolve(true)))).toBe(refused(RECORD_REFUSED.noCorner))
    expect(phase()).toBe('idle')
  })

  it('waits for the corner by its name in the page, and for the frames after it', async () => {
    const corner = document.createElement('div')
    corner.setAttribute('role', 'group')
    corner.setAttribute('aria-label', RECORD_CORNER)
    // Three frames go by at once: the corner comes with the first, and the take begins after the two that follow.
    let atOnce = 3
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
      if (atOnce <= 0) return frames.push(frame)
      atOnce -= 1
      if (corner.parentNode === null) document.body.append(corner)
      queueMicrotask(() => frame(0))
      return 0
    })
    try {
      expect(await applyRecord({ type: 'record', do: 'start' })).toBe(RECORD_SAID.started)
      expect(phase()).toBe('recording')
    } finally {
      corner.remove()
    }
  })
})

/** A take that the person began by their own press on Record, 700 ms long, held after their Stop. */
function personsHeld(): void {
  useUI.setState({ record: true })
  startTake()
  frameAt(700)
  stopTake()
}

describe('a take that the person began is theirs to forget', () => {
  it('discard of a program is refused and says who discards it: the take stays held and still plays', async () => {
    personsHeld()
    expect(await ask('discard')).toBe(refused(RECORD_REFUSED.personsTake))
    expect([phase(), useTake.getState().take?.length]).toEqual(['taken', 700])
    expect(await ask('play')).toBe(RECORD_SAID.playing(0.7))
    // In the middle of the replay too: the replay plays on.
    expect(await ask('discard')).toBe(refused(RECORD_REFUSED.personsTake))
    expect(phase()).toBe('playing')
  })

  it('a start over it is refused and names the person, not the word discard', async () => {
    personsHeld()
    const said = await ask('start')
    expect(said).toBe(refused(RECORD_REFUSED.wouldThrowAway('0.7 s')))
    expect(said).toContain('the person began')
    expect(said).not.toContain('"discard"')
    expect(phase()).toBe('taken')
  })

  it('no answer tells a program to discard it: after a stop of their recording, of its replay, and where nothing runs', async () => {
    useUI.setState({ record: true })
    startTake()
    frameAt(700)
    const stopped = await ask('stop')
    await ask('play')
    const replayStopped = await ask('stop')
    const nothingRuns = await ask('stop')
    for (const said of [stopped, replayStopped, nothingRuns]) expect(said).not.toContain('"discard"')
    expect(stopped).toBe(RECORD_SAID.stopped(0.7))
  })

  it('a take that a program began is discarded by a program as before, also after the person worked in it and stopped it', async () => {
    await ask('start')
    frameAt(300)
    batchAdds('gate')
    frameAt(600)
    stopTake()
    expect(await ask('discard')).toBe(RECORD_SAID.discarded)
    expect(phase()).toBe('idle')
  })

  it('the fact goes with its take: after a take of a program is discarded by the person, the take they then record is theirs', async () => {
    await held()
    discardTake()
    personsHeld()
    expect(await ask('discard')).toBe(refused(RECORD_REFUSED.personsTake))
    expect(phase()).toBe('taken')
    // And the other way: once their take is gone, a take that a program begins is the program's.
    discardTake()
    await ask('start')
    frameAt(1200)
    await ask('stop')
    expect(await ask('discard')).toBe(RECORD_SAID.discarded)
  })
})

describe('a list of a program that would leave Record under a take that the person began', () => {
  const leaves = { type: 'factory', mode: 'factory' }
  const back = { type: 'factory', mode: 'basic' }
  const said = { understood: true, did: refused(WOULD_FORGET_PERSONS_TAKE) }

  it('is dropped whole while the take is held: the tab Record stays on, the take is held, and nothing of the list is done', async () => {
    personsHeld()
    useUI.getState().select({ nodeIds: [], edgeIds: [] })
    const select = { type: 'select', shapes: ['crane'] }
    expect(await applyAndTell([select, leaves, back])).toEqual([said, said, said])
    expect([useUI.getState().appMode, useUI.getState().record, phase(), useTake.getState().take?.length]).toEqual(['basic', true, 'taken', 700])
    expect(useUI.getState().selection.nodeIds).toEqual([])
  })

  it('is dropped whole while the take is being recorded: the take runs on', async () => {
    useUI.setState({ record: true })
    startTake()
    expect(await applyAndTell([leaves])).toEqual([said])
    expect([useUI.getState().appMode, useUI.getState().record, phase()]).toEqual(['basic', true, 'recording'])
  })

  /** The person presses Record, and with `stops` Stop, the moment the first action of a list has landed. */
  function personRecordsInMidList(stops: boolean): void {
    const landed = useUI.subscribe((ui, was) => {
      if (ui.selection === was.selection) return
      landed()
      if (stops) return personsHeld()
      useUI.setState({ record: true })
      startTake()
    })
  }
  const select = { type: 'select', shapes: ['crane'] }
  const done = { understood: true, did: DID.done }

  it('is asked before each action: a take that the person began and stopped in mid list is held, what came before the leaving is done, and what comes after it is judged by itself', async () => {
    useUI.getState().select({ nodeIds: [], edgeIds: [] })
    personRecordsInMidList(true)
    expect(await applyAndTell([select, leaves, { type: 'view', mode: '3d' }, leaves])).toEqual([done, said, done, said])
    expect([useUI.getState().appMode, useUI.getState().record, phase(), useTake.getState().take?.length]).toEqual(['basic', true, 'taken', 700])
    expect([useUI.getState().selection.nodeIds, useUI.getState().viewMode]).toEqual([['crane'], '3d'])
  })

  it('a take that is being recorded when the leaving comes runs on: the smallest list, one action and the leaving', async () => {
    useUI.getState().select({ nodeIds: [], edgeIds: [] })
    personRecordsInMidList(false)
    expect(await applyAndTell([select, leaves])).toEqual([done, said])
    expect([useUI.getState().appMode, useUI.getState().record, phase()]).toEqual(['basic', true, 'recording'])
  })

  it('is done where a program began the take, and where no take is in hand: the tab leaves Basic as before', async () => {
    await held()
    expect((await applyAndTell([leaves]))[0].did).toBe(DID.done)
    expect([useUI.getState().appMode, useUI.getState().record, phase()]).toEqual(['factory', false, 'idle'])
    useUI.setState({ appMode: 'basic', record: true })
    expect((await applyAndTell([leaves]))[0].did).toBe(DID.done)
  })

  it('what a program sends of the AI factory without its interface leaves the tab in Basic and the take held', async () => {
    personsHeld()
    for (const action of [{ view: 'story' }, { scenario: 'builtin:day' }, { part: 'lead' }, { whatIf: null }, { lens: 'none' }, { slide: 'next' }, { present: true }, { present: false }]) {
      await applyAndTell([{ type: 'factory', ...action }])
      expect([action, useUI.getState().appMode, useUI.getState().record, phase()]).toEqual([action, 'basic', true, 'taken'])
    }
  })

  it('a list that stays in Basic is done under the person\'s take, and their own press on another interface forgets it as before', async () => {
    personsHeld()
    await applyAndTell([{ type: 'select', shapes: ['crane'] }])
    expect([useUI.getState().selection.nodeIds, phase()]).toEqual([['crane'], 'taken'])
    useUI.getState().setAppMode('factory')
    expect([useUI.getState().record, phase()]).toEqual([false, 'idle'])
  })
})

describe('a start says what is so after the wait for the corner', () => {
  it('a second start in the same turn is told that a take is being recorded', async () => {
    const [first, second] = await Promise.all([ask('start'), ask('start')])
    expect([first, second]).toEqual([RECORD_SAID.started, refused(RECORD_REFUSED.recording)])
    expect(phase()).toBe('recording')
  })

  it('the person left Basic, hid the interface or began presenting within the wait: each is said, and no take begins', async () => {
    const within = (does: () => void) => ask('start', () => (does(), Promise.resolve(false)))
    expect(await within(() => useUI.setState({ showUI: false }))).toBe(refused(RECORD_REFUSED.hidden))
    useUI.setState({ showUI: true })
    expect(await within(() => useUI.setState({ presenting: true }))).toBe(refused(RECORD_REFUSED.presenting))
    useUI.setState({ presenting: false })
    expect(await within(() => useUI.getState().setAppMode('factory'))).toBe(refused(RECORD_REFUSED.notBasic))
    expect(phase()).toBe('idle')
  })

  it('a tab that is not in front is told so where the corner did not come', async () => {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    expect(await ask('start', () => Promise.resolve(false))).toBe(refused(RECORD_REFUSED.notInFront))
    expect(phase()).toBe('idle')
  })
})
