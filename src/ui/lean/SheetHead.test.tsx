// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import { chordTokens, getCommand, registerCommands } from '../../commands/registry'
import { AGENT, CLOSE, KEEP_OPEN, KEEPING_SAYS, SHEET_NAMES } from '../../factory/words/leanLines'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import type { SidePanelTab, UIState } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { registerFactoryView } from '../factory/slots'
import { HOVER_DELAY } from '../kit/Tooltip'
import { leanGivesSidePanelBack, leanStartsSidePanel } from '../sidePanel/away'
import { SIDE_PANEL } from '../sidePanel/words'
import { startLeanCommands } from './leanCommands'
import { keptOpen } from './placesKeep'
import { SheetHead } from './SheetHead'

/*
 * The head of the simple UI's (UI-v2's) sheet, in a page without layout: the name of the one page that stands at
 * the right of the drawing, "Close", and over the chat the button that says whether an agent can connect. The
 * interface's store and the app's commands are the real ones; the side panel that draws the head in the place
 * of its tabs has its own cases (../SidePanel.test.tsx). What a window paints is the browser cases'.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }
let takeBack: Array<() => void> = []
const head = () => page.host.querySelector<HTMLElement>('[data-testid="lean-sheet"]')!
const name = () => head().querySelector<HTMLElement>('[id^="side-tab-"]')!
const close = () => head().querySelector<HTMLButtonElement>(`button[data-command="${SIDE_PANEL.command}"]`)!
const status = () => head().querySelector<HTMLElement>('[data-testid="lean-connects"]')
/** The head as the side panel draws it: handed the tab that shows and the open view's name. */
const draw = (tab: SidePanelTab, viewName = '') => act(() => page.root.render(<SheetHead tab={tab} viewName={viewName} />))
const lay = (panels: UIState['panels'], sidePanel: SidePanelTab) => act(() => useUI.setState({ panels, sidePanel }))
/** What a control says at a rest of the pointer: its tooltip's words and the keys beside them. */
function atRest(on: Element): { words: string; keys: string } {
  const pointer = (kind: string) => {
    const event = new MouseEvent(kind, { bubbles: true })
    Object.defineProperty(event, 'pointerType', { value: 'mouse' })
    act(() => void on.dispatchEvent(event))
  }
  pointer('pointerover')
  act(() => void vi.advanceTimersByTime(HOVER_DELAY))
  const tip = document.querySelector('[role="tooltip"]')
  const said = { words: tip?.firstElementChild?.textContent ?? '', keys: tip?.querySelector('kbd')?.textContent ?? '' }
  pointer('pointerout')
  act(() => void vi.advanceTimersByTime(HOVER_DELAY))
  return said
}

beforeEach(() => {
  vi.useFakeTimers()
  resetApp()
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false })
  startShell('lean')
  leanStartsSidePanel()
  page = placeInPage()
})

afterEach(() => {
  takeOutOfPage(page)
  for (const undo of takeBack.splice(0)) undo()
  vi.useRealTimers()
  // The classic UI in use and nothing held, whatever a case left.
  startShell(null)
  leanGivesSidePanelBack()
})

describe('the head of the simple UI’s sheet', () => {
  it('names the page that stands: “Layers”, “Properties”, the open view’s name as it is handed in, “Agent”; the name carries the id of the tab that shows and can take the keyboard by a script', () => {
    lay({ layers: true, inspector: false }, 'design')
    draw('design')
    expect([name().textContent, name().id, name().tabIndex, head().dataset.page]).toEqual([SHEET_NAMES.layers, 'side-tab-design', -1, 'layers'])
    lay({ layers: false, inspector: true }, 'design')
    expect([name().textContent, head().dataset.page]).toEqual([SHEET_NAMES.properties, 'properties'])
    takeBack = [registerFactoryView('observe', { Panel: () => null })]
    act(() => useUI.setState({ factoryView: 'observe', sidePanel: 'view' }))
    draw('view', 'Observe')
    expect([name().textContent, name().id, head().dataset.page]).toEqual(['Observe', 'side-tab-view', 'view'])
    lay({ layers: false, inspector: false }, 'agent')
    draw('agent', 'Observe')
    expect([name().textContent, name().id, SHEET_NAMES.agent]).toEqual([AGENT, 'side-tab-agent', AGENT])
    act(() => name().focus())
    expect(document.activeElement).toBe(name())
  })

  it('“Close” wears its word and runs “Show side panel”, which puts the page away; at a rest it says “Hide side panel” with the command’s key', () => {
    const ran: string[] = []
    lay({ layers: true, inspector: false }, 'design')
    draw('design')
    expect([close().textContent, getCommand(SIDE_PANEL.command)?.title]).toEqual([CLOSE, SIDE_PANEL.title])
    expect(atRest(close())).toEqual({ words: SIDE_PANEL.hide, keys: chordTokens(getCommand(SIDE_PANEL.command)!.keys![0]).join('') })
    act(() => close().click())
    expect(useUI.getState().panels).toEqual({ layers: false, inspector: false })
    // The button is the house's own over that command: with the command's deed stood in, a press runs it once.
    act(() => void registerCommands([{ ...getCommand(SIDE_PANEL.command)!, run: () => void ran.push(SIDE_PANEL.command), enabled: () => true }]))
    act(() => close().click())
    expect(ran).toEqual([SIDE_PANEL.command])
  })

  it('over the chat the head holds the button that says whether an agent can connect, between the name and “Close”; over any other page it holds none', () => {
    lay({ layers: false, inspector: false }, 'agent')
    draw('agent')
    const following = (first: Element, then: Element) => (first.compareDocumentPosition(then) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    expect([status() !== null, following(name(), status()!), following(status()!, close())]).toEqual([true, true, true])
    lay({ layers: false, inspector: true }, 'design')
    draw('design')
    expect(status()).toBeNull()
  })

  it('holds “Keep open” between the name and “Close” over every page but the chat: the house’s button over the command that keeps the page for its place; it is lit while the open place keeps this page, and says at a rest what keeping means', () => {
    // The simple UI's own commands, as the folder's file starts them: they follow the choice of interface.
    startLeanCommands()
    const keep = () => head().querySelector<HTMLButtonElement>('button[data-command="view.shell.keepSide"]')
    const lit = () => keep()!.getAttribute('aria-pressed')
    const following = (first: Element, then: Element) => (first.compareDocumentPosition(then) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    lay({ layers: true, inspector: false }, 'design')
    draw('design')
    expect([keep()!.textContent, lit(), keep()!.disabled]).toEqual([KEEP_OPEN, 'false', false])
    expect([following(name(), keep()!), following(keep()!, close())]).toEqual([true, true])
    expect(atRest(keep()!).words).toBe(KEEPING_SAYS)
    act(() => keep()!.click())
    expect([lit(), keptOpen('build')]).toEqual(['true', { side: 'layers' }])
    // Another page of the same place is not the kept one, and another place keeps nothing.
    lay({ layers: false, inspector: true }, 'design')
    draw('design')
    expect(lit()).toBe('false')
    lay({ layers: true, inspector: false }, 'design')
    draw('design')
    act(() => useUI.getState().setFactoryView('story'))
    expect(lit()).toBe('false')
    act(() => useUI.getState().setFactoryView('build'))
    expect(lit()).toBe('true')
    // Pressed again it lets the page go.
    act(() => keep()!.click())
    expect([lit(), keptOpen('build')]).toEqual(['false', {}])
    // No place keeps the chat: its head holds none.
    lay({ layers: false, inspector: false }, 'agent')
    draw('agent')
    expect(keep()).toBeNull()
  })
})
