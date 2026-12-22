// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { createDocument } from '../../model/defaults'
import { useTake } from '../../record/takeSession'
import { CUBE_CORNER } from '../../scene/stage/constants'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { ModesOnStage } from '../modes/mount'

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

  it('reads Stop with the time that runs, then Play and Discard, then Stop with the time of the replay, in the four words and no other', async () => {
    act(() => useUI.setState({ record: true }))
    await loaded()
    press('Record')
    expect(reads()).toEqual(['Stop0:00'])
    act(() => useDoc.getState().apply((draft) => void (draft.nodes.crane.position.x += 3)))
    frameAt(12_400)
    expect(reads()).toEqual(['Stop0:12'])
    press('Stop')
    expect([reads(), useTake.getState().take?.length]).toEqual([['Play', 'Discard'], 12_400])
    clock = 20_000
    press('Play')
    expect(reads()).toEqual(['Stop0:00', 'Discard'])
    frameAt(23_000)
    expect(reads()).toEqual(['Stop0:03', 'Discard'])
    press('Stop')
    expect(reads()).toEqual(['Play', 'Discard'])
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
    expect([useTake.getState().phase, reads()]).toEqual(['taken', ['Play', 'Discard']])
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
    expect([reads(), buttons()[0].disabled, useTake.getState().phase]).toEqual([['Play', 'Discard'], true, 'taken'])
    act(() => useUI.setState({ record: false }))
    expect([corner(), useTake.getState().phase, useTake.getState().take]).toEqual([null, 'idle', null])
  })
})
