// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentReach, CONNECT_TITLE, NETWORK_WARNING, REACH_WORDS } from '../../api/connect'
import { CONNECTS_SHORT } from '../../factory/words/leanLines'
import { connectFacts } from '../../api/testing/connectFacts'
import { splitDefs } from '../../commands/meta'
import { getCommand, registerCommands, unregisterCommands } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { connectCommands } from '../connect/commands'
import { connect, useConnect } from '../connect/store'
import { DIALOG_TITLE, PRESS_FOR } from '../connect/words'
import { HOVER_DELAY } from '../kit/Tooltip'
import { AgentConnects } from './AgentConnects'

/*
 * The button in the chat's head of the simple UI (UI-v2) that says whether an agent of the person's own can
 * connect, in a page without layout. The plug's store and its two commands are the app's own; each case lays
 * what the store holds, and no server is asked. What a window paints (nothing, with its place kept, until the
 * first answer) is the browser cases'.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const COMMANDS = connectCommands().map((command) => command.id)
let page: { host: HTMLDivElement; root: Root }
const holder = () => page.host.querySelector<HTMLElement>('[data-testid="lean-connects"]')!
const button = () => holder().querySelector<HTMLButtonElement>('button')!
/** The words that stand on the button now: of every wording in its one cell, the state's. */
const words = () => [...button().querySelectorAll('.lean-connects__label [data-current]')].map((one) => one.textContent)
const picture = () => button().querySelector('svg')?.getAttribute('class') ?? ''
const press = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
/** What a control says at a rest of the pointer: its tooltip's words. */
function atRest(on: Element): string {
  const pointer = (kind: string) => {
    const event = new MouseEvent(kind, { bubbles: true })
    Object.defineProperty(event, 'pointerType', { value: 'mouse' })
    act(() => void on.dispatchEvent(event))
  }
  pointer('pointerover')
  act(() => void vi.advanceTimersByTime(HOVER_DELAY))
  const said = document.querySelector('.k-tooltip')?.textContent ?? ''
  pointer('pointerout')
  act(() => void vi.advanceTimersByTime(HOVER_DELAY))
  return said
}
const draw = () => act(() => page.root.render(<AgentConnects />))
const answered = (facts: ReturnType<typeof connectFacts> | null, at: number) => act(() => useConnect.setState({ facts, known: true, at }))

beforeEach(() => {
  vi.useFakeTimers()
  registerCommands(splitDefs(connectCommands()))
  useConnect.setState({ facts: null, known: false, at: 0, checking: false, part: 'agent' })
  useUI.getState().openDialog(null)
  page = placeInPage()
})

afterEach(() => {
  takeOutOfPage(page)
  unregisterCommands(COMMANDS)
  useUI.getState().openDialog(null)
  useConnect.setState({ facts: null, known: false, at: 0, checking: false, part: 'agent' })
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('the chat’s head of the simple UI: whether an agent of one’s own can connect', () => {
  it('says the state on a button in the classic plug’s own words, with its picture: “Agents: cannot connect” with the pulled plug where no server answers, “Agents: can connect” with the plug where one does; at a rest the state’s sentence and “Press for the prompt and the steps to copy.”; and until the first answer is in no word stands on it, with every wording in its one cell', () => {
    draw()
    expect([holder().getAttribute('data-state'), words(), button().querySelectorAll('.lean-connects__label > *').length]).toEqual(['unknown', [], Object.keys(REACH_WORDS).length])
    answered(null, 1)
    expect([holder().getAttribute('data-state'), words(), picture().includes('lucide-unplug')]).toEqual(['cannot', ['Agents: cannot connect'], true])
    expect(atRest(button())).toContain(`${agentReach(null, 1).detail} ${PRESS_FOR}`)
    answered(connectFacts(), 2)
    expect([holder().getAttribute('data-state'), words(), picture().includes('lucide-plug')]).toEqual(['can', ['Agents: can connect'], true])
    expect(atRest(button())).toContain(`${agentReach(connectFacts(), 2).detail} ${PRESS_FOR}`)
    expect(button().getAttribute('aria-label')).toBe(`${REACH_WORDS.can.label}. ${DIALOG_TITLE}`)
    // A server that answers other computers says so before what a press does, as on the classic plug.
    answered(connectFacts({ reach: 'network' }), 3)
    expect(atRest(button())).toContain(`${NETWORK_WARNING} ${PRESS_FOR}`)
  })

  it('opens by one press the dialog of “Connect your own agent to this app…”, on its first part: the command’s own deed, which looks for the server once', () => {
    // The dialog's one look is answered here, by nobody: nothing leaves the case.
    const fetched = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }))
    answered(null, 1)
    act(() => useConnect.setState({ part: 'live' }))
    draw()
    expect([getCommand('agent.connect')?.title, button().disabled, useUI.getState().dialog]).toEqual([CONNECT_TITLE, false, null])
    press(button())
    expect([useUI.getState().dialog, useConnect.getState().part]).toEqual(['connect', 'agent'])
    expect(fetched.mock.calls.length).toBeLessThanOrEqual(1)
  })

  it('holds the long and the short words of each state, every wording of a form in one cell, in a room that the house’s fit lays in a form: the roomiest in a page without layout', () => {
    draw()
    answered(connectFacts(), 1)
    const cell = (form: 'label' | 'short') => [...button().querySelectorAll(`.lean-connects__${form} > span`)].map((one) => [one.textContent, one.hasAttribute('data-current')])
    expect(cell('label')).toEqual([[REACH_WORDS.cannot.label, false], [REACH_WORDS.can.label, true]])
    // The short words are the simple UI's own: beside the head's name they say what can be done, where the classic plug's "Agents: yes" answers a question nobody asked.
    expect(cell('short')).toEqual([['Cannot connect', false], ['Can connect', true]])
    expect([CONNECTS_SHORT, REACH_WORDS.can.short]).toEqual([{ cannot: 'Cannot connect', can: 'Can connect' }, 'Agents: yes'])
    expect(holder().getAttribute('data-form')).toBe('long')
  })

  it('holds the classic plug’s short words, “Agents: yes” and “Agents: no”, nowhere: its button has the two cells of words and no third, so where the room holds neither the plug stands alone, and names the state for a screen reader', () => {
    draw()
    for (const facts of [null, connectFacts()]) {
      answered(facts, 1)
      expect(button().querySelectorAll('.chrome-swap').length).toBe(2)
      for (const state of Object.values(REACH_WORDS)) expect(holder().textContent).not.toContain(state.short)
      expect(button().getAttribute('aria-label')).toBe(`${agentReach(facts, 1).label}. ${DIALOG_TITLE}`)
    }
  })

  it('begins no watch of its own (a guard): drawn and taken away again it has not asked for one, and a beat that the top line began goes on', () => {
    const stop = vi.fn()
    const watch = vi.spyOn(connect, 'watch').mockReturnValue(stop)
    draw()
    answered(connectFacts(), 1)
    takeOutOfPage(page)
    page = placeInPage()
    expect([watch.mock.calls.length, stop.mock.calls.length]).toEqual([0, 0])
  })
})
