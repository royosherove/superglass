// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MockInstance } from 'vitest'
import { NO_SERVER, WAITING_FOR_SERVER, waitingHint } from '../../api/connect'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { agent } from './agent'
import { AgentPanel } from './AgentPanel'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from './testing/panelDom'
import { SERVE_COMMAND } from './words'

/**
 * The Agent tab where the page stopped waiting for its server (the chat's state `unanswered`): what it says and
 * offers, and that it never says that the server is not running nor shows the command as a thing to run. How the
 * chat comes to that state and leaves it by itself is tried on the store (./store.waits.test.ts), and with a
 * real browser that has no connection left in e2e/tab-connections.spec.ts.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
let checks: MockInstance<(asked?: boolean) => Promise<void>>
const chat = agent.store.getState()

const panel = () => host.querySelector<HTMLElement>('[data-agent-panel]')!
const buttons = () => [...panel().querySelectorAll<HTMLButtonElement>('button')]
const nameOf = (button: HTMLButtonElement) => button.querySelector('.k-btn__label')?.textContent ?? button.getAttribute('aria-label') ?? ''
const title = () => panel().querySelector('.k-empty__title')?.textContent ?? null
const hint = () => panel().querySelector('.k-empty__hint')?.textContent ?? null

/** The Agent tab in front on a workspace diagram, with the chat waiting for its server's answer. */
function show(linked: boolean, refreshing = false): void {
  act(() => {
    useRemote.setState({ connected: linked, documentId: 'checkout', state: 'idle' })
    agent.store.setState({ service: 'unanswered', serviceError: null, refreshing })
    root.render(<AgentPanel active />)
  })
}

beforeEach(() => {
  countWhatIsInThePageAsOnScreen()
  checks = vi.spyOn(agent, 'check').mockResolvedValue()
  useUI.setState({ sidePanel: 'agent', showUI: true, toasts: [] })
  ;({ host, root } = placeInPage())
})

afterEach(() => {
  takeOutOfPage({ host, root })
  agent.store.setState(chat, true)
  useRemote.setState({ connected: false, documentId: null, state: 'idle' })
  useUI.setState({ sidePanel: 'design' })
  vi.restoreAllMocks()
})

describe('the Agent tab while the chat waits for its server', () => {
  it('says that it waits, what to do and that the chat comes back by itself, with one button; it says nowhere that the server is not running and shows no command', () => {
    show(true)
    expect(panel().getAttribute('data-agent-state')).toBe('unanswered')
    expect(title()).toBe('Waiting for Superglass')
    expect(hint()).toBe('It is busy. If Superglass is open in other tabs, close the ones you do not need. The chat comes back by itself.')
    expect([title(), hint()]).toEqual([WAITING_FOR_SERVER, waitingHint(null)])
    expect(buttons().map(nameOf)).toEqual(['Check again'])
    expect(panel().textContent).not.toContain(NO_SERVER)
    expect(panel().textContent).not.toContain('not running')
    expect(panel().textContent).not.toContain(SERVE_COMMAND)
    expect(panel().querySelector('.agent__command')).toBeNull()
    // No message box while it waits: there is nobody to send a message to.
    expect(panel().querySelector('[data-agent-message]')).toBeNull()
  })

  it('names the command that starts the server in one sentence more where the page has no link to the server either, and still does not say that it is not running', () => {
    show(false)
    expect(title()).toBe('Waiting for Superglass')
    expect(hint()).toBe(`It is busy. If Superglass is open in other tabs, close the ones you do not need. The chat comes back by itself. If you stopped it, start it again with "${SERVE_COMMAND}".`)
    expect(buttons().map(nameOf)).toEqual(['Check again'])
    expect(panel().textContent).not.toContain('not running')
    expect(panel().querySelector('.agent__command')).toBeNull()
    // The link comes up: the sentence about a stopped server goes.
    act(() => useRemote.setState({ connected: true }))
    expect(hint()).toBe(waitingHint(null))
  })

  it('"Check again" asks the server anew at a press; while a look that was asked for is under way it says "Checking" and takes no second press', () => {
    show(true)
    const [button] = buttons()
    act(() => button.click())
    expect(checks.mock.calls).toEqual([[true]])
    act(() => agent.store.setState({ refreshing: true }))
    expect([nameOf(buttons()[0]), buttons()[0].getAttribute('aria-disabled'), buttons()[0] === button]).toEqual(['Checking', 'true', true])
    act(() => buttons()[0].click())
    expect(checks).toHaveBeenCalledTimes(1)
    // The look ended with no answer: the same state, the same button, to be pressed again.
    act(() => agent.store.setState({ refreshing: false }))
    expect([title(), nameOf(buttons()[0]), buttons()[0].getAttribute('aria-disabled'), buttons()[0] === button]).toEqual(['Waiting for Superglass', 'Check again', null, true])
  })
})
