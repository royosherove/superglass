// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from '../../commands/context'
import { registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import { getCommand, keyWord, runCommand, shortcutLabel } from '../../commands/registry'
import { bringsItBack, COPY, NAME_LIST, NOT_READ_YET, notReadYet, SAID_EARLIER, saidEarlierKeys, saidTimes, THE_NAME } from '../../factory/words/leanLines'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { asWhereNoFolderCame, folderHasCome } from '../chrome/leanStands'
import { leanGivesDocksBack } from '../factory/leanDocks'
import { COPIED } from '../kit/useCopy'
import { leanGivesSidePanelBack } from '../sidePanel/away'
import { Toasts } from '../Toasts'
import { startHearer, useSaid } from './hearer'
import { NOTHING_SAID } from './lineSays'
import { PlaceLine } from './PlaceLine'

/*
 * "Said earlier", at the end of the simple UI's (UI-v2's) place line, in a page without layout: the button,
 * its number, the list and its rows. The stores, the registry, the hearer and the pop-ups' part (which holds
 * the command "Show recent messages") are the app's own; the clipboard is a stand-in.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }
let copied: string[]
const earlier = () => page.host.querySelector<HTMLButtonElement>('[data-testid="lean-said-earlier"]')
const list = () => document.querySelector<HTMLElement>('.lean-said-list')
const rowsOf = (within: Element | null) => [...(within?.querySelectorAll('.lean-said-list__row') ?? [])].map((row) => `${row.querySelector('.lean-said-list__when')?.textContent} | ${row.getAttribute('data-tone')} | ${row.querySelector('.lean-said-list__words')?.textContent}`)
const press = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const turn = () => act(() => new Promise<void>((resolve) => queueMicrotask(resolve)))
/** A saying in a turn of its own. */
async function say(words: string, tone?: 'error'): Promise<void> {
  act(() => (tone ? useUI.getState().toast(words, tone) : toast(words)))
  await turn()
}

beforeEach(() => {
  copied = []
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => void copied.push(text) } })
  resetApp()
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null })
  startShell('lean')
  startHearer()
  folderHasCome()
  page = placeInPage()
  act(() =>
    page.root.render(
      <>
        <PlaceLine />
        <Toasts />
      </>,
    ),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  act(() => useSaid.setState({ open: false }))
  takeOutOfPage(page)
  startShell(null)
  asWhereNoFolderCame()
  leanGivesSidePanelBack()
  leanGivesDocksBack()
  for (const one of useUI.getState().toasts) useUI.getState().dismissToast(one.id)
  useSaid.setState({ said: NOTHING_SAID, open: false, delivered: 0 })
})

describe('“Said earlier”, at the end of the place line', () => {
  it('is not drawn while nothing was said in the page, and stands from the first saying on; its button and “Show recent messages” open the same list: what was not read first, under its heading, then the rest, the newest first, each whole with its moment, and “said 3 times” where it was', async () => {
    expect(earlier()).toBeNull()
    await say('The file “one.png” could not be opened.', 'error')
    expect([earlier()?.textContent, list()]).toEqual([SAID_EARLIER, null])
    for (let n = 0; n < 3; n++) {
      await say('Nothing to paste.')
      await say(`Copied ${n + 1} shapes.`)
    }
    press(earlier()!)
    expect([list()?.getAttribute('role'), list()?.getAttribute('aria-label'), list()?.querySelector('h3')?.textContent]).toEqual(['dialog', SAID_EARLIER, NOT_READ_YET])
    const [unread, rest] = [...list()!.querySelectorAll('ul')]
    expect(rowsOf(unread)).toEqual(['just now | error | The file “one.png” could not be opened.'])
    expect(rowsOf(rest)).toEqual(['just now | info | Copied 3 shapes.', `just now, ${saidTimes(3)} | info | Nothing to paste.`, 'just now | info | Copied 2 shapes.', 'just now | info | Copied 1 shapes.'])
    press(earlier()!)
    expect(list()).toBeNull()
    // The classic UI's command, by the list of commands or by Menu, Help: the same list where the line speaks.
    expect(getCommand('help.messages')?.title).toBe('Show recent messages')
    act(() => void runCommand('help.messages'))
    expect([list()?.querySelectorAll('.lean-said-list__row').length, document.querySelectorAll('.chrome-toast').length]).toEqual([5, 0])
  })

  it('copies a row’s whole words by its one button, which says so in itself, and by no second message', async () => {
    await say('“Checkout” is closed. Its changes are kept: File, Recent diagrams.')
    press(earlier()!)
    const button = list()!.querySelector<HTMLButtonElement>('.lean-said-list__row button')!
    expect([button.textContent, list()!.querySelectorAll('.lean-said-list__row button').length]).toEqual([COPY, 1])
    await act(async () => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })
    expect([copied, button.textContent, useSaid.getState().said.rows.length]).toEqual([[`“Checkout” is closed. Its changes are kept: ${THE_NAME}, ${NAME_LIST.recent}. ${bringsItBack(shortcutLabel('file.reopenPrevious')!)}`], COPIED, 1])
  })

  it('wears the number of what was not read, in the warning’s tone with its picture where an error is among it, and says “2 not read yet” at a rest; closing the list reads them: the number and the heading are gone', async () => {
    await say('The file “one.png” could not be opened.', 'error')
    expect([earlier()?.textContent, earlier()?.getAttribute('data-unread'), earlier()?.getAttribute('title')]).toEqual([SAID_EARLIER, null, 'Show recent messages'])
    act(() => {
      toast('A breakpoint on Dreaming will not stop this run.')
      toast('A breakpoint on Skills will not stop this run.')
    })
    await turn()
    expect([earlier()?.textContent, earlier()?.getAttribute('data-unread'), earlier()?.getAttribute('title'), earlier()?.querySelector('svg') !== null]).toEqual([`${SAID_EARLIER} 2`, 'error', notReadYet(2), true])
    // The picture stands in the kit's own holder before the words, not among them: the kit keeps its gap between the two.
    expect([earlier()?.firstElementChild?.querySelector('svg') !== null, earlier()?.firstElementChild?.classList.contains('k-btn__label'), earlier()?.querySelector('.k-btn__label svg')]).toEqual([true, false, null])
    press(earlier()!)
    expect(list()?.querySelector('ul')?.querySelectorAll('.lean-said-list__row').length).toBe(2)
    press(earlier()!)
    expect([earlier()?.textContent, earlier()?.getAttribute('data-unread'), earlier()?.querySelector('svg')]).toEqual([SAID_EARLIER, null, null])
    press(earlier()!)
    expect([list()?.querySelector('h3'), list()?.querySelectorAll('.lean-said-list__row').length]).toEqual([null, 3])
    // A plain saying that never stood in sight is counted without the warning's tone.
    press(earlier()!)
    act(() => {
      toast('Copied 1 shapes.')
      toast('Copied 2 shapes.')
    })
    await turn()
    expect([earlier()?.textContent, earlier()?.getAttribute('data-unread'), earlier()?.querySelector('svg')]).toEqual([`${SAID_EARLIER} 1`, 'plain', null])
  })

  it('stands in the line without a number while the saying that stands is cut, by the measure of its words and not by their length, measured again when the cell of the words changes its size; a press opens the list with that saying whole in its first row, and the button leaves with a next saying that is not cut', async () => {
    // A page without layout measures nothing, so the measure is handed in: what the words need and what their cell has, in px.
    let cell = { needs: 31, has: 31 }
    const ofTheWords = (what: 'needs' | 'has') =>
      function (this: HTMLElement) {
        return this.classList.contains('lean-said__words') ? cell[what] : 0
      }
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(ofTheWords('needs'))
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(ofTheWords('has'))
    const watching = new Set<() => void>()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        measure: () => void
        constructor(measure: () => void) {
          this.measure = measure
        }
        observe() {
          watching.add(this.measure)
        }
        disconnect() {
          watching.delete(this.measure)
        }
      },
    )
    const resized = () => act(() => watching.forEach((measure) => measure()))
    const button = () => [!earlier()!.classList.contains('lean-said-earlier--away'), earlier()!.textContent, earlier()!.getAttribute('data-unread'), earlier()!.getAttribute('title')]
    const AWAY = [false, SAID_EARLIER, null, 'Show recent messages']
    const BESIDE = [true, SAID_EARLIER, null, 'Show recent messages']
    // Two hundred letters that their cell holds.
    await say('Every shape of the drawing stands where it stood when it was saved. '.repeat(3).trim())
    expect(button()).toEqual(AWAY)
    // Six letters that their cell does not hold.
    cell = { needs: 62, has: 31 }
    await say('Saved.')
    expect(button()).toEqual(BESIDE)
    // The cell grows wider and holds them, then narrower again.
    cell = { needs: 31, has: 31 }
    resized()
    expect(button()).toEqual(AWAY)
    cell = { needs: 47, has: 31 }
    resized()
    expect(button()).toEqual(BESIDE)
    press(earlier()!)
    expect(rowsOf(list())[0]).toBe('just now | info | Saved.')
    press(earlier()!)
    expect([list(), button()]).toEqual([null, BESIDE])
    cell = { needs: 31, has: 31 }
    await say('Copied 1 shapes.')
    expect(button()).toEqual(AWAY)
  })

  it('keeps the picture’s cell between the moment and the words in a row of each tone: empty in a plain row, the tick in the row of a deed done, the triangle in an error’s', async () => {
    await say('The file “one.png” could not be opened.', 'error')
    await say('Copied 1 shapes.')
    act(() => useUI.getState().toast('Saved “Payments”.', 'success'))
    await turn()
    press(earlier()!)
    const rows = [...list()!.querySelectorAll('.lean-said-list__row')].map((row) => {
      const [when, cell, words] = [...row.children]
      const picture = cell.firstElementChild
      return [row.getAttribute('data-tone'), [when.className, cell.className, words.className].join(' | '), cell.childElementCount, ['lucide-circle-check', 'lucide-triangle-alert'].find((name) => picture?.classList.contains(name)) ?? null]
    })
    const PARTS = 'lean-said-list__when | lean-said-list__tone | lean-said-list__words'
    expect(rows.toSorted()).toEqual([
      ['error', PARTS, 1, 'lucide-triangle-alert'],
      ['info', PARTS, 0, null],
      ['success', PARTS, 1, 'lucide-circle-check'],
    ])
  })

  it('wears on its list the sentence of what the keys do there, for the status line', async () => {
    await say('Copied.')
    press(earlier()!)
    expect(list()?.querySelector('[data-status-hint]')?.getAttribute('data-status-hint')).toBe(saidEarlierKeys(keyWord('Enter')))
  })
})
