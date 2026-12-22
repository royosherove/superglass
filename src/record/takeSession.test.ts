// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import * as recording from '../export/recording'
import { TAKE_FILM_FIRST } from '../export/recording'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { SAVING_STOPPED } from '../ui/record/recordWords'
import { discardTake, playTake, saveTake, startTake, stopTake, takeIsShown, takePlays, takeTime, useTake } from './takeSession'

const depot = (): ArchDocument => applyOps(createDocument('Depot'), [{ op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' }]).doc
const move = (): void => useDoc.getState().apply((draft) => void (draft.nodes.crane.position.x += 3))
const phase = () => useTake.getState().phase

let clock = 0
let frames: FrameRequestCallback[] = []
const frameAt = (ms: number): void => {
  clock = ms
  frames.shift()?.(0)
}

beforeEach(() => {
  clock = 0
  frames = []
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  useDoc.getState().setDocument(depot())
  useUI.setState({ appMode: 'basic', record: true, presenting: false, exporting: false, viewMode: '2d' })
})

afterEach(() => {
  discardTake()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the take in hand', () => {
  it('goes from none to recording, to taken at Stop, to playing at Play and back to taken at the end of the take; the time is the take’s as it runs', () => {
    expect([phase(), useTake.getState().take, takeTime()]).toEqual(['idle', null, 0])
    startTake()
    startTake()
    frameAt(400)
    move()
    frameAt(900)
    expect([phase(), takeTime()]).toEqual(['recording', 900])
    stopTake()
    const { take } = useTake.getState()
    expect([phase(), take?.length, take?.states.length, takeTime(), takePlays()]).toEqual(['taken', 900, 1, 900, true])

    const mine = useDoc.getState().doc
    clock = 5_000
    playTake()
    expect([phase(), useDoc.getState().doc === mine, takeTime()]).toEqual(['playing', false, 0])
    frameAt(5_300)
    expect(takeTime()).toBe(300)
    frameAt(5_900)
    expect([phase(), useDoc.getState().doc, useTake.getState().take, takeTime()]).toEqual(['taken', mine, take, 900])
  })

  it('Stop ends a replay too, and Discard ends whatever runs: the take is gone and the drawing is the person’s', () => {
    startTake()
    move()
    frameAt(500)
    stopTake()
    const mine = useDoc.getState().doc
    playTake()
    stopTake()
    expect([phase(), useDoc.getState().doc]).toEqual(['taken', mine])
    playTake()
    discardTake()
    expect([phase(), useTake.getState().take, useDoc.getState().doc, useDoc.getState().inGesture()]).toEqual(['idle', null, mine, false])
    startTake()
    discardTake()
    expect([phase(), useTake.getState().take, frames.length]).toEqual(['idle', null, 0])
  })

  it('is gone when the tab is left, while it is recorded and while it plays', () => {
    startTake()
    useUI.setState({ record: false })
    expect([phase(), useTake.getState().take]).toEqual(['idle', null])
    useUI.setState({ record: true })
    startTake()
    move()
    frameAt(500)
    stopTake()
    const mine = useDoc.getState().doc
    playTake()
    useUI.getState().setAppMode('factory')
    expect([phase(), useTake.getState().take, useDoc.getState().doc, useUI.getState().exporting]).toEqual(['idle', null, mine, false])
  })

  it('stops at Stop when presenting starts, and is kept; on another drawing it does not play, and plays again on its own', () => {
    startTake()
    move()
    frameAt(500)
    useUI.setState({ presenting: true })
    expect(phase()).toBe('taken')
    useUI.setState({ presenting: false })
    const mine = useDoc.getState().doc
    const other = createDocument('Another drawing')
    useDoc.getState().setDocument(other)
    playTake()
    expect([takePlays(), phase(), useDoc.getState().doc.id]).toEqual([false, 'taken', other.id])
    useDoc.getState().setDocument(mine)
    playTake()
    expect([phase(), useDoc.getState().inGesture()]).toEqual(['playing', true])
  })

  it('a take of no length is over as it is played', () => {
    startTake()
    stopTake()
    const mine = useDoc.getState().doc
    playTake()
    expect([phase(), useDoc.getState().doc, useDoc.getState().inGesture()]).toEqual(['taken', mine, false])
  })
})

describe('the take in hand, saved as a film', () => {
  /** A take of 900 ms in hand, and a film maker that waits until it is told how it ends. */
  function taken() {
    const asked: Array<{ name: string; hears: string[]; signal?: AbortSignal; progress?: (fraction: number) => void }> = []
    let ends: { made: () => void; fails: (error: unknown) => void } = { made: () => undefined, fails: () => undefined }
    vi.spyOn(recording, 'saveTakeFilm').mockImplementation((_take, name, hears) => {
      asked.push({ name, hears: Object.keys(hears ?? {}).sort(), signal: hears?.signal, progress: hears?.progress })
      return new Promise<void>((made, fails) => {
        ends = { made, fails }
        hears?.signal?.addEventListener('abort', () => fails(new DOMException('ended', 'AbortError')))
      })
    })
    startTake()
    frameAt(900)
    stopTake()
    useUI.setState({ toasts: [] })
    return { asked, ends: () => ends, says: () => useUI.getState().toasts.map((toast) => [toast.message, toast.tone]) }
  }

  it('goes to saving under the name of the drawing, in the kind and size chosen, tells how far the film is, and is taken again when the film is handed over', async () => {
    const { asked, ends, says } = taken()
    const heard: number[] = []
    const saving = saveTake({ kind: 'gif', size: 'fullHd' }, (fraction) => void heard.push(fraction))
    expect([phase(), takeIsShown(), asked.map((one) => one.name)]).toEqual(['saving', true, ['Depot']])
    asked[0].progress?.(0.5)
    expect(heard).toEqual([0.5])
    // No button is named to the film maker as its own: what ends a replay ends the film, on Cancel too.
    expect(asked[0].hears).toEqual(['kind', 'progress', 'signal', 'size'])
    expect(vi.mocked(recording.saveTakeFilm).mock.calls[0][2]).toMatchObject({ kind: 'gif', size: 'fullHd' })
    // A second press does nothing while one film is made.
    expect(await saveTake(TAKE_FILM_FIRST)).toBe('not begun')
    expect(asked.length).toBe(1)
    ends().made()
    expect(await saving).toBe('saved')
    expect([phase(), takeIsShown(), useTake.getState().take?.length, says()]).toEqual(['taken', false, 900, []])
  })

  it('says that nothing was saved where a saving is ended and the take is in hand, by Stop or by the page; answers why, where it failed, and says nothing itself; and nothing at Discard', async () => {
    const { asked, ends, says } = taken()
    let saving = saveTake(TAKE_FILM_FIRST)
    stopTake()
    expect(await saving).toBe('stopped')
    expect([asked[0].signal?.aborted, phase(), says()]).toEqual([true, 'taken', [[SAVING_STOPPED, 'info']]])

    useUI.setState({ toasts: [] })

    saving = saveTake(TAKE_FILM_FIRST)
    ends().fails(new DOMException('ended', 'AbortError'))
    await saving
    expect([asked[1].signal?.aborted, phase(), says()]).toEqual([false, 'taken', [[SAVING_STOPPED, 'info']]])

    useUI.setState({ toasts: [] })
    saving = saveTake(TAKE_FILM_FIRST)
    ends().fails(new Error('The encoder gave up'))
    expect(await saving).toEqual({ failed: 'The encoder gave up' })
    expect([phase(), says()]).toEqual(['taken', []])

    useUI.setState({ toasts: [] })
    saving = saveTake(TAKE_FILM_FIRST)
    discardTake()
    await saving
    expect([asked[3].signal?.aborted, phase(), useTake.getState().take, says()]).toEqual([true, 'idle', null, []])
  })

  it('does not save on another drawing, and the stage shows the take while it plays or is saved and at no other time', async () => {
    const { asked } = taken()
    const mine = useDoc.getState().doc
    useDoc.getState().setDocument(createDocument('Another drawing'))
    expect(await saveTake(TAKE_FILM_FIRST)).toBe('not begun')
    expect([asked.length, phase(), takeIsShown()]).toEqual([0, 'taken', false])
    useDoc.getState().setDocument(mine)
    playTake()
    expect([phase(), takeIsShown()]).toEqual(['playing', true])
    stopTake()
    discardTake()
    startTake()
    expect([phase(), takeIsShown()]).toEqual(['recording', false])
  })
})
