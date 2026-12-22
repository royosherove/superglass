// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installScreenStandIn } from '../../commands/screenStandIn'
import { createLayer } from '../../model/defaults'
import { storeys } from '../../model/testing/drawing'
import type { ArchDocument, CameraPose, SavedView } from '../../model/types'
import { bridge } from '../../scene/bridge'
import type { CameraApi } from '../../scene/bridge'
import { stageView } from '../../scene/stage/viewState'
import { holdReadOnly, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ReaderBar } from './readerBar'
import { SCREEN_KEYS, screenKeyShown } from './readerBarActs'
import { LAYER_WORDS, VIEW_WORDS } from './readerBarWords'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

vi.mock('./openingView', async (standing) => ({ ...(await standing<typeof import('./openingView')>()), stageWasSent: vi.fn() }))

/** The whole screen of the browser, which jsdom has not. */
const screen = installScreenStandIn()
const onTheScreen = (on: boolean): void => act(() => screen.change(on ? document.documentElement : null))

const poseOver = (over: number): CameraPose => ({ position: [over, 500, 0], target: [over, 0, 0], projection: 'orthographic', zoom: 1 })
const view = (id: string, name: string, over: number): SavedView => ({ id, name, pose: poseOver(over) })
const camera = { getPose: vi.fn(() => poseOver(-40)), setPose: vi.fn(() => Promise.resolve()), panBy: vi.fn(), fit: vi.fn(), framingIsAutomatic: vi.fn(() => false) }

/** A dairy on three layers with two saved views: the bar of the whole screen has both words for it. */
const dairy = (): ArchDocument => ({ ...storeys(), views: [view('v_churn', 'The churn', 100), view('v_cellar', 'The cellar', 200)] })
/** The same dairy on one layer and with no saved view: the bar has neither word. */
const oneRoom = (): ArchDocument => ({ ...storeys(), layers: [createLayer('Mid', 1, 'mid')] })

let root: Root
function drawn(doc: ArchDocument = dairy()): void {
  useDoc.getState().setDocument(doc)
  holdReadOnly(true)
  root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(<ReaderBar />))
}

const bar = () => document.querySelector<HTMLElement>('[role="toolbar"]')!
const word = (name: string) => bar().querySelector<HTMLButtonElement>(`[data-control="${name}"]`)
/** The lists that are open under the words of the bar, each by its word. */
const open = () => [...bar().querySelectorAll<HTMLElement>('[data-open-list]')].map((list) => list.dataset.openList)
const field = () => bar().querySelector('input')
/** A key that comes down in `into`, as a keyboard sends it. Answers whether it was taken from the browser. */
function keyDown(typed: string, into: EventTarget = document.body, held: KeyboardEventInit = {}): boolean {
  const pressed = new KeyboardEvent('keydown', { key: typed, code: typed.length === 1 ? `Key${typed.toUpperCase()}` : typed, bubbles: true, cancelable: true, ...held })
  act(() => void into.dispatchEvent(pressed))
  return pressed.defaultPrevented
}
/** The drawing as it is held: its revision, its document and the mark of unsaved changes. */
const held = () => [useDoc.getState().revision, useDoc.getState().doc, useDoc.getState().dirty]

describe('the keys of the words Layers and Views, for a reader whose frame has the whole screen', () => {
  beforeEach(() => {
    screen.reset()
    useUI.getState().setViewMode('2d')
    useUI.getState().setLayersAside([])
    bridge.camera = camera as unknown as CameraApi
    Object.assign(stageView, { width: window.innerWidth, height: window.innerHeight })
  })
  afterEach(() => {
    act(() => root.unmount())
    holdReadOnly(false)
    bridge.camera = null
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it('L opens the list of Layers and L again closes it; V while Layers is open leaves one list open, and it is Views', () => {
    drawn()
    onTheScreen(true)
    const before = held()
    const first = [keyDown('l'), open()]
    const again = [keyDown('l'), open()]
    keyDown('l')
    const other = [keyDown('v'), open()]
    expect([first, again, other]).toEqual([
      [true, ['layers']],
      [true, []],
      [true, ['views']],
    ])
    expect(held()).toEqual(before)
  })

  it('the word has the keyboard after its key, when its list opens and when it closes', () => {
    drawn()
    onTheScreen(true)
    keyDown('l')
    const opened = document.activeElement === word('layers')
    keyDown('v')
    const other = document.activeElement === word('views')
    keyDown('v')
    expect([opened, other, document.activeElement === word('views'), open()]).toEqual([true, true, true, []])
  })

  it('each word says its key in its tip and in its key hint', () => {
    drawn()
    onTheScreen(true)
    expect([word('layers')?.title, word('layers')?.getAttribute('aria-keyshortcuts'), word('views')?.title, word('views')?.getAttribute('aria-keyshortcuts')]).toEqual([
      `${LAYER_WORDS.does} (${screenKeyShown('layers')})`,
      SCREEN_KEYS.layers,
      `${VIEW_WORDS.does} (${screenKeyShown('views')})`,
      SCREEN_KEYS.views,
    ])
  })

  it('where the bar has not the word its key is not taken: with one layer and no saved view L and V open nothing', () => {
    drawn(oneRoom())
    onTheScreen(true)
    expect([word('layers'), word('views'), keyDown('l'), keyDown('v'), open()]).toEqual([null, null, false, false, []])
  })

  it('a key reads what is offered at its press: a second layer that comes after the bar was drawn, then L', () => {
    drawn(oneRoom())
    onTheScreen(true)
    const before = keyDown('l')
    // The frame is handed another drawing, which the hold on a reader lets through for no reader.
    holdReadOnly(false)
    act(() => useDoc.getState().setDocument(dairy()))
    holdReadOnly(true)
    expect([before, keyDown('l'), open()]).toEqual([false, true, ['layers']])
  })

  it('in the field of Find the three keys are the field’s: no list opens, and no key is taken from the field', () => {
    drawn()
    onTheScreen(true)
    act(() => word('find')?.click())
    const into = field()!
    const taken = [keyDown('l', into), keyDown('v', into), keyDown('Backspace', into)]
    expect([document.activeElement === into, taken, open()]).toEqual([true, [false, false, false], ['find']])
  })

  it('on a tick of Layers and on a row of Views the keys count: they are buttons, and no fields', () => {
    drawn()
    onTheScreen(true)
    keyDown('l')
    const onATick = keyDown('v', bar().querySelector('[role="checkbox"]')!)
    const afterV = open()
    const onARow = keyDown('l', bar().querySelector('[role="listitem"] > button')!)
    expect([onATick, afterV, onARow, open()]).toEqual([true, ['views'], true, ['layers']])
  })

  it('in the small frame the three keys do nothing and are not taken; nor with Shift held or at a repeat on the whole screen', () => {
    drawn()
    const small = [keyDown('l'), keyDown('v'), keyDown('Backspace'), open()]
    onTheScreen(true)
    expect([small, keyDown('l', document.body, { shiftKey: true }), keyDown('v', document.body, { repeat: true }), keyDown('Backspace'), open()]).toEqual([[false, false, false, []], false, false, false, []])
  })
})
