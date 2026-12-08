// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { stripHidden } from '../../commands/defs/factory'
import { resetApp, toasts } from '../../commands/defs/testkit'
import { getCommand, runCommand } from '../../commands/registry'
import { SHAPES } from '../../factory/words/leanLines'
import { chooseShell, startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { setClassicBars } from '../chrome/leanPlace'
import { asWhereNoFolderCame } from '../chrome/leanStands'
import { askForAwsPictures } from '../rail/awsArm'
import { awsDoorOpen, setAwsDoorOpen } from '../rail/awsDoorOpen'
import { ToolRail } from '../ToolRail'
import { startAwsDoorWatch } from './awsDoorWatch'
import { ShapeList } from './ShapeList'

/*
 * AWS's door where the simple UI (UI-v2) has no rail: the holder that hangs today's panel on “Shape…”, and the
 * watch that lets no door stand where none can (./awsDoorWatch.ts). In a page without layout: where the panel stands in the window
 * is the browser cases' (e2e/lean-rail.spec.ts). The stores and the registry are the app's own; the simple UI is
 * in use, in Build, with the interface shown, and the watch runs.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
// The pictures that are not in the first download: asked for by the panel as it opens, counted here and never fetched.
vi.mock('../rail/awsArm', async (importOriginal) => ({ ...(await importOriginal<typeof import('../rail/awsArm')>()), askForAwsPictures: vi.fn() }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The registry's command of AWS's door. */
const AWS_DOOR = 'insert.aws'
/** Where the stage's cell begins in this page, under the two lines of the simple UI. */
const STAGE_TOP = 110
let page: { host: HTMLDivElement; root: Root }
let stage: HTMLElement
let stopWatch: () => void

const shapeButton = () => page.host.querySelector<HTMLButtonElement>('button')!
/** The panels of AWS's door in the page, whoever drew them; the one on “Shape…” is the kit's flyout. */
const doors = () => [...document.querySelectorAll<HTMLElement>('.rail-library--aws')]
const held = () => document.querySelector<HTMLElement>('.k-flyout.rail-flyout.rail-flyout--library')
const list = () => document.querySelector<HTMLElement>('.lean-shapes')
const drawList = () => act(() => page.root.render(<ShapeList />))
const flag = (up: boolean) => act(() => setAwsDoorOpen(up))
/** The door's command, run as a key or the list of commands runs it, and the clock run on to the tasks that are due: the command raises the flag in a task of its own. */
function runTheDoor(): void {
  act(() => {
    runCommand(AWS_DOOR)
    vi.advanceTimersByTime(0)
  })
}
/** A press of the pointer, as the page hears it: it goes down, and the click follows. */
function press(on: Element): void {
  act(() => void on.dispatchEvent(Object.assign(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }), { pointerId: 1, pointerType: 'mouse' })))
  act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
}

beforeAll(() => {
  // A page without layout scrolls nothing: the panel asks for its lit row to be in sight as it opens.
  Element.prototype.scrollIntoView = () => undefined
})

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  resetApp()
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null, presenting: false, toasts: [] })
  startShell('lean')
  stopWatch = startAwsDoorWatch()
  stage = document.body.appendChild(document.createElement('main'))
  stage.className = 'app__stage'
  stage.getBoundingClientRect = () => new DOMRect(0, STAGE_TOP, 1280, 544)
  page = placeInPage()
  vi.mocked(askForAwsPictures).mockClear()
})

afterEach(() => {
  takeOutOfPage(page)
  stage.remove()
  setClassicBars('build', false)
  stopWatch()
  setAwsDoorOpen(false)
  startShell(null)
  asWhereNoFolderCame()
  vi.useRealTimers()
})

describe('AWS’s door on “Shape…”, where the simple UI has no rail', () => {
  it('stands with the flag up as the kit’s flyout under the command’s own title, holding the door’s panel of today inside the rail’s frame, which is handed the stage’s cell: the panel begins where the stage begins; Esc closes it and the flag is down', () => {
    drawList()
    expect([held(), doors()]).toEqual([null, []])
    flag(true)
    expect([held()?.getAttribute('role'), held()?.getAttribute('aria-label'), doors().length, held()?.contains(doors()[0])]).toEqual(['dialog', getCommand(AWS_DOOR)!.title, 1, true])
    expect(held()!.querySelector<HTMLElement>('.rail-flyout__frame')!.style.getPropertyValue('--rail-stage-top')).toBe(`${STAGE_TOP}px`)
    expect(document.activeElement).toBe(held()!.querySelector('input'))
    // The field is empty: the first Esc is the panel's own way out.
    act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect([held(), awsDoorOpen()]).toEqual([null, false])
  })

  it('draws nothing while the rail stands in the page, and with a place’s classic bars the rail’s own door reads the flag: one panel, and it is the rail’s; in the next place the holder has the door again (a guard)', () => {
    act(() =>
      page.root.render(
        <>
          <ToolRail />
          <ShapeList />
        </>,
      ),
    )
    act(() => setClassicBars('build', true))
    flag(true)
    expect([doors().length, held()]).toEqual([1, null])
    flag(false)
    act(() => useUI.setState({ factoryView: 'story' }))
    // (The rail's cell is the app's to take out of the page: here the rail still stands beside the list, and its door reads the flag too.)
    flag(true)
    expect(held()).not.toBeNull()
  })

  it('makes and asks for nothing of AWS’s until the door opens: no panel in the page and no picture asked for; opened, the pictures are asked for once (a guard)', () => {
    drawList()
    expect([doors(), vi.mocked(askForAwsPictures).mock.calls.length]).toEqual([[], 0])
    flag(true)
    expect([doors().length, vi.mocked(askForAwsPictures).mock.calls.length]).toEqual([1, 1])
  })

  it('with the interface hidden lets no door stand: the flag that the door’s command raises is lowered, “Show the interface first” is said once, no panel is drawn, and none opens when the interface is shown again; so too in a place that has its classic bars, where the rail is mounted and not drawn', () => {
    drawList()
    for (const classicBars of [false, true]) {
      act(() => setClassicBars('build', classicBars))
      act(() => useUI.setState({ showUI: false, toasts: [] }))
      const sentence = stripHidden()
      runTheDoor()
      expect([classicBars, awsDoorOpen(), doors(), toasts()]).toEqual([classicBars, false, [], [sentence]])
      act(() => useUI.setState({ showUI: true }))
      expect([awsDoorOpen(), doors()]).toEqual([false, []])
    }
    expect(stripHidden()).toBeUndefined()
  })

  it('leaves the classic UI as it is: there the flag that the command raises with the interface hidden stays up and nothing is said (a guard)', () => {
    act(() => startShell(null))
    act(() => useUI.setState({ showUI: false, toasts: [] }))
    runTheDoor()
    expect([awsDoorOpen(), toasts()]).toEqual([true, []])
  })

  it('lowers the flag as it leaves the page with its door open: the door does not open again by itself when the holder is back', () => {
    drawList()
    flag(true)
    expect(held()).not.toBeNull()
    act(() => page.root.render(null))
    expect([awsDoorOpen(), doors()]).toEqual([false, []])
    drawList()
    expect(held()).toBeNull()
  })

  it('leaves one panel on “Shape…”: with the door open a press on “Shape…” closes the door and opens the list of shapes; and with the list open the door’s command closes the list and opens the door', () => {
    drawList()
    flag(true)
    press(shapeButton())
    expect([awsDoorOpen(), held(), list()?.getAttribute('aria-label')]).toEqual([false, null, SHAPES])
    runTheDoor()
    expect([awsDoorOpen(), held() !== null, list()]).toEqual([true, true, null])
  })

  it('lets no door stand open through a switch of the interface, there or back, nor as the watch starts: a door of the rail that stood open at a page’s first switch is closed when the folder comes', () => {
    drawList()
    flag(true)
    act(() => chooseShell('full'))
    expect(awsDoorOpen()).toBe(false)
    flag(true)
    act(() => chooseShell('lean'))
    expect([awsDoorOpen(), held()]).toEqual([false, null])
    stopWatch()
    flag(true)
    act(() => void (stopWatch = startAwsDoorWatch()))
    expect([awsDoorOpen(), held()]).toEqual([false, null])
  })
})
