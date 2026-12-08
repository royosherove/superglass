// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STYLE_CHANGED } from '../../api/agentStyle'
import { AgentApiError, agentApi } from '../../remote/agent'
import type { AgentEvent, AgentStyleGuide } from '../../remote/agent'
import { useUI } from '../../store/uiStore'
import { applyEvent, beginTurn, emptyChat, turnAccepted } from './chat'
import type { Chat } from './chat'
import { Conversation } from './Conversation'
import { PUT_BACK, STYLE_IS_BACK, WAS_PUT_BACK } from '../settings/agentStyleWords'

/**
 * "Put back" beside the chat's line "Changed the style guide": the one press that makes the person's style
 * guide what it was before that turn, asked of the server by the chat and the turn; what the server answers
 * is said in the app's voice.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
let asked: ReturnType<typeof vi.spyOn>

const BACK: AgentStyleGuide = { text: 'Mine.', own: false, most: 4000, file: '/work/agent-style.md' }

/** A chat whose one turn did these things, each a line. */
function chatThatDid(lines: string[], more: AgentEvent[] = []): Chat {
  let chat = beginTurn(emptyChat('c1', 'checkout'), 'Change the style guide: purple stores.', 500)
  chat = turnAccepted(chat, chat.turns[0].key, '7')
  const events: AgentEvent[] = [...lines.map((line): AgentEvent => ({ type: 'activity', turn: '7', line, kind: 'change' })), ...more]
  return events.reduce((held, event, at) => applyEvent(held, event, 1000 + at), chat)
}

const show = (chat: Chat): void => act(() => root.render(<Conversation chat={chat} />))
const lines = () => [...host.querySelectorAll('.agent__activity .k-status')].map((line) => line.textContent)
const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('[data-agent-style-back]')]
const settle = (): Promise<void> => act(async () => void (await Promise.resolve()))
const toasts = () => useUI.getState().toasts.map((toast) => [toast.message, toast.tone])

beforeEach(() => {
  Element.prototype.scrollIntoView ??= () => {}
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  asked = vi.spyOn(agentApi, 'putStyleBack').mockResolvedValue(BACK)
  act(() => useUI.setState({ toasts: [] }))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

describe('"Put back" beside the line "Changed the style guide"', () => {
  it('stands beside that line and beside no other', () => {
    show(chatThatDid(['Changed 2 shapes', STYLE_CHANGED, 'This did not work: changed the style guide (not asked)']))
    expect(lines()).toEqual(['Changed 2 shapes', `${STYLE_CHANGED}${PUT_BACK}`, 'This did not work: changed the style guide (not asked)'])
    expect(buttons()).toHaveLength(1)
  })

  it('one press asks the server by the chat and the turn; the app says that it is back, and the button says so and asks no more', async () => {
    show(chatThatDid([STYLE_CHANGED]))
    act(() => buttons()[0].click())
    await settle()
    expect(asked.mock.calls).toEqual([['c1', '7']])
    expect(toasts()).toEqual([[STYLE_IS_BACK, 'info']])
    expect(buttons()[0].textContent).toBe(WAS_PUT_BACK)
    expect(buttons()[0].getAttribute('aria-disabled')).toBe('true')
    act(() => buttons()[0].click())
    await settle()
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('what the server will not put back is said in its sentence, and the button stays', async () => {
    asked.mockRejectedValue(new AgentApiError('busy', 'Nothing was put back: the style guide has changed since the agent changed it.', 409))
    show(chatThatDid([STYLE_CHANGED]))
    act(() => buttons()[0].click())
    await settle()
    expect(toasts()).toEqual([['Nothing was put back: the style guide has changed since the agent changed it.', 'error']])
    expect(buttons()[0].textContent).toBe(PUT_BACK)
    expect(buttons()[0].getAttribute('aria-disabled')).toBeNull()
  })

  it('a sub-agent\'s change has it too, and among many steps the line stays in sight with it', () => {
    const many = chatThatDid(['Read the diagram', 'Changed 1 shape', 'Changed 2 shapes', 'Changed 3 shapes', 'Changed 4 shapes', 'Changed 5 shapes', 'A sub-agent: changed the style guide', 'Tidied the layout'])
    show(many)
    expect(buttons()).toHaveLength(1)
    expect(buttons()[0].closest('.k-status')?.textContent).toBe(`A sub-agent: changed the style guide${PUT_BACK}`)
  })

  it('a turn the server has not named yet has no way back to ask for', () => {
    let chat = beginTurn(emptyChat('c1', 'checkout'), 'Change the style guide.', 500)
    chat = { ...chat, turns: chat.turns.map((turn) => ({ ...turn, items: [{ type: 'activity' as const, lines: [{ line: STYLE_CHANGED, kind: 'change' }] }] })) }
    show(chat)
    expect(lines()).toEqual([STYLE_CHANGED])
    expect(buttons()).toHaveLength(0)
  })
})
