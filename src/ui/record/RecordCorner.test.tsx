// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { useRecordingEntry } from '../../export/dialog/recordingEntry'
import * as recording from '../../export/recording'
import { createDocument } from '../../model/defaults'
import { saveTake, useTake } from '../../record/takeSession'
import { doorRefuses, folderStandIn, keepingSettled, listsOneTake } from '../../record/takesKeptTestkit'
import { CUBE_CORNER } from '../../scene/stage/constants'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { ModesOnStage } from '../modes/mount'
import { NOT_KEPT, NOTHING_RECORDED, SAVES_ON_ITS_DRAWING, SAVING_STOPPED } from './recordWords'

let page: ReturnType<typeof placeInPage>
let clock = 0
let frames: FrameRequestCallback[] = []

const corner = () => document.querySelector<HTMLElement>('.record-corner')
const buttons = () => [...(corner()?.querySelectorAll('button') ?? [])]
const reads = () => buttons().map((button) => button.textContent)
const press = (says: string) => act(() => void buttons().find((button) => button.textContent?.startsWith(says))!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const frameAt = (ms: number) =>
  act(() => {
    clock = ms
    frames.shift()?.(0)
    vi.advanceTimersByTime(250)
  })
/** The corner is a part of the app that is loaded late: the page is given the time to load it. */
const loaded = async () => {
  for (let turn = 0; turn < 50 && !corner(); turn += 1) await act(async () => void (await vi.dynamicImportSettled()))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  clock = 0
  frames = []
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  useDoc.getState().setDocument(applyOps(createDocument('Depot'), [{ op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' }]).doc)
  useUI.setState({ appMode: 'basic', record: false, presenting: false, exporting: false, showUI: true, viewMode: '2d' })
  page = placeInPage()
  act(() => page.root.render(<ModesOnStage />))
})

afterEach(() => {
  takeOutOfPage(page)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the corner of Record', () => {
  it('is not in the page while the tab is off; with the tab on it holds one button that reads Record, and it leaves the page with the tab', async () => {
    expect([corner(), document.querySelectorAll('button').length]).toEqual([null, 0])
    act(() => useUI.setState({ record: true }))
    await loaded()
    expect([reads(), corner()?.getAttribute('role'), corner()?.getAttribute('aria-label')]).toEqual([['Record'], 'group', 'Recording'])
    act(() => useUI.setState({ record: false }))
    expect(corner()).toBeNull()
  })

  it('reads Stop with the time that runs, then Play, Save with the dots of a window that follows, and Discard, then Stop with the time of the replay, Pause and Discard, in those words and no other', async () => {
    act(() => useUI.setState({ record: true }))
    await loaded()
    press('Record')
    expect(reads()).toEqual(['Stop0:00'])
    act(() => useDoc.getState().apply((draft) => void (draft.nodes.crane.position.x += 3)))
    frameAt(12_400)
    expect(reads()).toEqual(['Stop0:12'])
    press('Stop')
    expect([reads(), useTake.getState().take?.length]).toEqual([['Play', 'Save…', 'Discard'], 12_400])
    clock = 20_000
    press('Play')
    expect(reads()).toEqual(['Stop0:00', 'Pause', 'Discard'])
    frameAt(23_000)
    expect(reads()).toEqual(['Stop0:03', 'Pause', 'Discard'])
    press('Stop')
    expect(reads()).toEqual(['Play', 'Save…', 'Discard'])
    press('Discard')
    expect([reads(), useTake.getState().take]).toEqual([['Record'], null])
  })

  it('goes on under a press on its own button while the take plays, and ends the replay at a press elsewhere', async () => {
    act(() => useUI.setState({ record: true }))
    await loaded()
    press('Record')
    frameAt(2_000)
    press('Stop')
    press('Play')
    act(() => void buttons()[0].dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(useTake.getState().phase).toBe('playing')
    act(() => void document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect([useTake.getState().phase, reads()]).toEqual(['taken', ['Play', 'Save…', 'Discard']])
  })

  it('stands under the room of the view cube in 3D and at the corner in the flat view; it is away while presenting and while the interface is hidden, and the take goes on', async () => {
    act(() => useUI.setState({ record: true }))
    await loaded()
    expect(corner()?.style.top).toBe('')
    act(() => useUI.setState({ viewMode: '3d' }))
    expect(corner()?.style.top).toBe(`${CUBE_CORNER.height}px`)
    press('Record')
    act(() => useUI.setState({ showUI: false }))
    expect([corner(), useTake.getState().phase]).toEqual([null, 'recording'])
    act(() => useUI.setState({ showUI: true }))
    expect(reads()).toEqual(['Stop0:00'])
  })

  it('greys Play while another drawing is on the stage, and the tab left takes the take with it', async () => {
    act(() => useUI.setState({ record: true }))
    await loaded()
    press('Record')
    frameAt(1_000)
    act(() => useDoc.getState().setDocument(createDocument('Another drawing')))
    expect([reads(), buttons()[0].disabled, useTake.getState().phase]).toEqual([['Play', 'Save…', 'Discard'], true, 'taken'])
    act(() => useUI.setState({ record: false }))
    expect([corner(), useTake.getState().phase, useTake.getState().take]).toEqual([null, 'idle', null])
  })

  it('greys Save with its reason while another drawing is on the stage and for a take of no length; a take with a length can be saved', async () => {
    act(() => useUI.setState({ record: true }))
    await loaded()
    press('Record')
    frameAt(1_000)
    press('Stop')
    const save = () => buttons().find((button) => button.textContent === 'Save…')!
    /** What Save says at a rest of the pointer. */
    const reason = () => {
      act(() => void save().dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
      act(() => void vi.advanceTimersByTime(1_000))
      const says = document.querySelector('[role="tooltip"]')?.textContent ?? null
      act(() => void save().dispatchEvent(new MouseEvent('pointerout', { bubbles: true })))
      return says
    }
    vi.useFakeTimers()
    expect(save().disabled).toBe(false)
    const mine = useDoc.getState().doc
    act(() => useDoc.getState().setDocument(createDocument('Another drawing')))
    expect([save().disabled, reason()]).toEqual([true, SAVES_ON_ITS_DRAWING])
    act(() => useDoc.getState().setDocument(mine))
    act(() => useTake.setState({ take: { ...useTake.getState().take!, length: 0 } }))
    expect([save().disabled, reason()]).toEqual([true, NOTHING_RECORDED])
  })

  it('opens the Export window on the take at Save and makes no film by itself; while the film is made it reads Cancel and no number, and a press on Cancel ends the saving', async () => {
    let stopped: AbortSignal | undefined
    const film = vi.spyOn(recording, 'saveTakeFilm').mockImplementation((_take, _name, hears) => {
      stopped = hears?.signal
      return new Promise((_resolve, reject) => stopped?.addEventListener('abort', () => reject(new DOMException('ended', 'AbortError'))))
    })
    act(() => useUI.setState({ record: true }))
    await loaded()
    press('Record')
    frameAt(1_000)
    press('Stop')
    act(() => useUI.setState({ toasts: [] }))
    press('Save')
    expect([useUI.getState().dialog, useRecordingEntry.getState().inHand, film.mock.calls.length, reads()]).toEqual(['export', true, 0, ['Play', 'Save…', 'Discard']])
    act(() => {
      useUI.getState().openDialog(null)
      useRecordingEntry.getState().rest()
      void saveTake({ kind: 'webm', size: 'fullHd' })
    })
    expect([reads(), corner()?.textContent]).toEqual([['Cancel'], 'Cancel'])
    expect(film.mock.calls[0].slice(0, 2)).toEqual([useTake.getState().take, 'Depot'])
    press('Cancel')
    await act(async () => undefined)
    expect([stopped?.aborted, useTake.getState().phase, reads(), useUI.getState().toasts.map((toast) => toast.message)]).toEqual([true, 'taken', ['Play', 'Save…', 'Discard'], [SAVING_STOPPED]])
  })
})

describe('the corner of a take that is kept', () => {
  const settled = () => act(async () => void (await keepingSettled()))
  const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
  /** A take of 1.4 s, held after Stop, and the answer of the folder taken in. */
  const recorded = async (): Promise<void> => {
    act(() => useUI.setState({ record: true, toasts: [] }))
    await loaded()
    press('Record')
    act(() => useDoc.getState().apply((draft) => void (draft.nodes.crane.position.x += 3)))
    frameAt(1_400)
    press('Stop')
    await settled()
  }

  // What a row before this one began has ended before the stand-in of a row stands.
  beforeEach(() => keepingSettled())

  it('reads Close after Discard once the take is kept, and not while the take plays; Close lets the take go and forgets nothing', async () => {
    const folder = folderStandIn()
    await recorded()
    expect(reads()).toEqual(['Play', 'Save…', 'Discard', 'Close'])
    clock = 20_000
    press('Play')
    expect(reads()).toEqual(['Stop0:00', 'Pause', 'Discard'])
    press('Stop')
    press('Close')
    await settled()
    expect([reads(), useTake.getState().take, folder.at('forget').length, folder.kept.size, toasts()]).toEqual([['Record'], null, 0, 1, []])
  })

  it('Discard forgets the kept take: one forget of its name', async () => {
    const folder = folderStandIn()
    await recorded()
    const [name] = folder.kept.keys()
    press('Discard')
    await settled()
    expect([reads(), folder.at('forget').map((one) => one.take), folder.kept.size]).toEqual([['Record'], [name], 0])
  })

  it('the corner leaving the page with the tab forgets nothing: the take stays kept', async () => {
    const folder = folderStandIn()
    await recorded()
    act(() => useUI.setState({ record: false }))
    await settled()
    expect([corner(), useTake.getState().take, folder.at('forget').length, folder.kept.size]).toEqual([null, null, 0, 1])
  })

  it('a full folder: one sentence, the take in hand, and Discard alone beside Play and Save', async () => {
    folderStandIn({ keep: () => doorRefuses(507, 'full'), list: listsOneTake })
    await recorded()
    expect([reads(), toasts(), useTake.getState().take === null]).toEqual([['Play', 'Save…', 'Discard'], [NOT_KEPT.full], false])
  })
})
