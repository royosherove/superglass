// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentHarness } from '../../remote/agent'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { agent } from './agent'
import { AgentHeader } from './AgentHeader'
import type { AgentHeaderProps } from './AgentHeader'
import { beginTurn, emptyChat, turnAccepted } from './chat'
import type { Chat } from './chat'
import { TUTORIAL_CHAT } from './store'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from './testing/panelDom'

/**
 * "New chat" and "History" in the chat's header: two buttons with their words before
 * the chat's menu, in an empty chat too; each greyed with its reason for a resting pointer, and the rows of the
 * chat's menu with theirs. How they are laid out at each width is tried in the running app.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CLAUDE: AgentHarness = { id: 'claude', name: 'Claude Code', installed: true }

let host: HTMLDivElement
let root: Root

const newChat = () => host.querySelector<HTMLButtonElement>('[data-agent-new-chat]')!
const history = () => host.querySelector<HTMLButtonElement>('[data-agent-history]')!
const menuRows = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map((row) => [row.querySelector('.k-menu__label')?.textContent, row.getAttribute('aria-disabled') === 'true', row.querySelector('.k-menu__desc')?.textContent ?? null])

/** A chat about "checkout" of one message that the server took. */
function begun(): Chat {
  const sent = beginTurn(emptyChat('c1', 'checkout'), 'Explain this diagram', 0)
  return turnAccepted(sent, sent.turns[0].key, '1')
}

function show(props: Partial<AgentHeaderProps> = {}): void {
  act(() =>
    root.render(
      <section data-agent-panel="">
        <AgentHeader diagram="checkout" started={false} {...props} />
      </section>,
    ),
  )
}

/** What a pointer that rests on a control is told. */
function told(control: Element): string | null {
  const pointer = (type: string): void => {
    const event = new MouseEvent(type, { bubbles: true })
    Object.defineProperty(event, 'pointerType', { value: 'mouse' })
    act(() => void control.dispatchEvent(event))
  }
  pointer('pointerover')
  act(() => void vi.advanceTimersByTime(600))
  const said = document.querySelector('[role="tooltip"]')?.textContent ?? null
  pointer('pointerout')
  return said
}

beforeEach(() => {
  vi.useFakeTimers()
  countWhatIsInThePageAsOnScreen()
  HTMLElement.prototype.scrollIntoView = () => {}
  useRemote.setState({ documentId: 'checkout' })
  useUI.setState({ sidePanel: 'agent', showUI: true, toasts: [], dialog: null })
  agent.store.setState({ service: 'ready', keepsChats: true, harnesses: [CLAUDE], defaultHarness: 'claude', harnessChoice: null, chats: {}, drafts: {} })
  ;({ host, root } = placeInPage())
})

afterEach(() => {
  takeOutOfPage({ host, root })
  useRemote.setState({ documentId: null })
  agent.store.setState({ keepsChats: false, chats: {} })
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('"New chat" and "History" in the chat’s header', () => {
  it('stand as two buttons with their words, before the chat’s menu, in an empty chat too', () => {
    show()
    expect([...host.querySelectorAll('[data-agent-doors] > *')].map((door) => door.textContent || door.getAttribute('aria-label'))).toEqual(['New chat', 'History', 'Chat menu'])
    expect([newChat().querySelector('svg') !== null, history().querySelector('svg') !== null]).toEqual([true, true])
  })

  it('"New chat" is greyed while the chat is empty and says why', () => {
    show()
    expect(newChat().disabled).toBe(true)
    expect(told(newChat())).toBe('This chat is empty: there is nothing to clear.')
  })

  it('lit, "New chat" says what a press does and what becomes of the chat: kept, or not', () => {
    act(() => agent.store.setState({ chats: { checkout: begun() } }))
    show({ started: true })
    expect(newChat().disabled).toBe(false)
    expect(told(newChat())).toBe('Clear this chat and start a new one. This chat is kept: History brings it back.')
    act(() => agent.store.setState({ keepsChats: false }))
    expect(told(newChat())).toBe('Clear this chat and start a new one. This chat is not kept.')
  })

  it('"History" is lit where the server keeps chats, says what it is, and opens the dialog', () => {
    show()
    expect(history().disabled).toBe(false)
    expect(told(history())).toBe('Chat history: your earlier chats with the agent')
    act(() => history().click())
    expect(useUI.getState().dialog).toBe('chats')
  })

  it('"History" is greyed on a server that keeps no chats, and says why and what to do', () => {
    act(() => agent.store.setState({ keepsChats: false }))
    show()
    expect(history().disabled).toBe(true)
    expect(told(history())).toBe('This server does not keep chats: it is older than this page. Stop the server and start it again.')
  })

  it('in a tutorial’s practice tab "History" is greyed with its own reason, and "New chat" says that the chat is not kept', () => {
    act(() => agent.store.setState({ chats: { [TUTORIAL_CHAT]: { ...begun(), diagram: TUTORIAL_CHAT } } }))
    show({ diagram: TUTORIAL_CHAT, tutorial: 'First steps', started: true })
    expect(history().disabled).toBe(true)
    expect(told(history())).toBe("A tutorial's chat is not kept. Your own chats are in History when a diagram of yours is open.")
    expect(told(newChat())).toBe('Clear this chat and start a new one. This chat is not kept.')
  })

  it('the chat’s menu has five rows; the greyed ones say why on their second line', () => {
    act(() => agent.store.setState({ keepsChats: false }))
    show()
    act(() => host.querySelector<HTMLElement>('[aria-label="Chat menu"]')?.click())
    expect(menuRows()).toEqual([
      ['Copy the conversation', true, null],
      ['New chat', true, 'This chat is empty: there is nothing to clear.'],
      ['Chat history…', true, 'This server does not keep chats: it is older than this page. Stop the server and start it again.'],
      ['Agent, model and effort…', false, null],
      ['Style guide…', false, null],
    ])
  })

  it('the menu’s row "Chat history…" opens the dialog where the server keeps chats', () => {
    act(() => agent.store.setState({ chats: { checkout: begun() } }))
    show({ started: true })
    act(() => host.querySelector<HTMLElement>('[aria-label="Chat menu"]')?.click())
    expect(menuRows().map(([label, greyed]) => [label, greyed])).toEqual([
      ['Copy the conversation', false],
      ['New chat', false],
      ['Chat history…', false],
      ['Agent, model and effort…', false],
      ['Style guide…', false],
    ])
    act(() => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')][2].click())
    expect(useUI.getState().dialog).toBe('chats')
  })
})
