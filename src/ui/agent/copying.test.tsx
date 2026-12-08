// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentEvent } from '../../remote/agent'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { agent } from './agent'
import { applyEvent, beginTurn, emptyChat, turnAccepted } from './chat'
import type { Chat } from './chat'
import { Conversation } from './Conversation'
import { COPY_REFUSED, copyConversation } from './copy'
import { placeInPage, takeOutOfPage } from './testing/panelDom'

/**
 * Copying out of the chat, in a DOM without layout: what an answer's
 * Copy button, Mod+C on a message and "Copy the conversation" put on the clipboard, which is stood in for. The
 * real clipboard, a real selection with the mouse and how it looks are tried in the running app.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const MARKDOWN = 'I added a **review agent**:\n\n- `n14` Review agent\n- a connector to Pipeline'

function play(chat: Chat, events: AgentEvent[]): Chat {
  return events.reduce((c, event, i) => applyEvent(c, event, 1000 + i), chat)
}

/** Two finished turns and, when asked, a third the agent is still on. */
function conversation(working = false): Chat {
  let chat = beginTurn(emptyChat('c1', 'checkout'), 'Add a review agent', 500)
  chat = turnAccepted(chat, chat.turns[0].key, '1')
  chat = play(chat, [
    { type: 'activity', turn: '1', line: 'Added 1 shape and 2 connectors', kind: 'add' },
    { type: 'text', turn: '1', delta: MARKDOWN },
    { type: 'done', turn: '1', ok: true, stopped: false },
  ])
  chat = beginTurn(chat, 'Colour it red', 2000)
  chat = turnAccepted(chat, chat.turns[1].key, '2')
  chat = play(chat, [
    { type: 'text', turn: '2', delta: 'It is red now.' },
    { type: 'done', turn: '2', ok: true, stopped: false },
  ])
  if (!working) return chat
  chat = beginTurn(chat, 'And the pipeline?', 3000)
  chat = turnAccepted(chat, chat.turns[2].key, '3')
  return play(chat, [{ type: 'text', turn: '3', delta: 'Looking at the pipe' }])
}

let host: HTMLDivElement
let root: Root
let written: string[]
let refuse = false

const messages = () => [...host.querySelectorAll<HTMLElement>('[data-agent-msg]')]
const copyButtons = () => [...host.querySelectorAll<HTMLButtonElement>('[data-agent-copy]')]
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
/** Lets the promise of a copy settle, and what follows from it be drawn. */
const settle = () => act(async () => void (await Promise.resolve()))

function press(target: HTMLElement, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  act(() => void target.dispatchEvent(event))
  return event
}

function show(chat: Chat): void {
  act(() => root.render(<Conversation chat={chat} />))
}

beforeEach(() => {
  vi.useFakeTimers()
  written = []
  refuse = false
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: (text: string) => {
        if (refuse) return Promise.reject(new Error('NotAllowedError'))
        written.push(text)
        return Promise.resolve()
      },
    },
  })
  useUI.setState({ toasts: [] })
  ;({ host, root } = placeInPage())
})

afterEach(() => {
  takeOutOfPage({ host, root })
  window.getSelection()?.removeAllRanges()
  vi.useRealTimers()
})

describe('an answer\'s Copy button', () => {
  it('is on every answer that has ended, and on none the agent is still writing', () => {
    show(conversation(true))
    expect(host.querySelectorAll('.agent__answer')).toHaveLength(3)
    expect(copyButtons().map((button) => button.textContent)).toEqual(['Copy', 'Copy'])
    expect(host.querySelector('[data-agent-turn="working"] [data-agent-copy]')).toBeNull()
  })

  it('copies the answer as it was written, Markdown kept, and says "Copied" for two seconds', async () => {
    show(conversation())
    const [first] = copyButtons()
    act(() => first.click())
    await settle()
    expect(written).toEqual([MARKDOWN])
    expect(copyButtons().map((button) => button.textContent)).toEqual(['Copied', 'Copy'])
    expect(host.querySelector('[role="status"].agent__sr')?.textContent).toBe('Copied')
    act(() => void vi.advanceTimersByTime(1900))
    expect(copyButtons()[0].textContent).toBe('Copied')
    act(() => void vi.advanceTimersByTime(200))
    expect(copyButtons().map((button) => button.textContent)).toEqual(['Copy', 'Copy'])
    expect(toasts()).toEqual([])
  })

  it('says so when the browser will not let the page copy, and does not say "Copied"', async () => {
    show(conversation())
    refuse = true
    act(() => copyButtons()[0].click())
    await settle()
    expect(written).toEqual([])
    expect(copyButtons()[0].textContent).toBe('Copy')
    expect(toasts()).toEqual([COPY_REFUSED])
  })
})

describe('Mod+C with the keyboard on a message', () => {
  it('copies what the person asked, and says so', async () => {
    show(conversation())
    const asked = messages()[0]
    expect(asked.className).toBe('agent__said')
    const event = press(asked, { key: 'c', code: 'KeyC', metaKey: true })
    await settle()
    expect(event.defaultPrevented).toBe(true)
    // The words for a screen reader ("You asked:") are not part of the message.
    expect(written).toEqual(['Add a review agent'])
    expect(toasts()).toEqual(['Copied your message.'])
  })

  it('copies the agent\'s answer, from the answer and from a control inside it, and its button says "Copied"', async () => {
    show(conversation())
    const answer = messages()[1]
    expect(answer.className).toBe('agent__answer')
    const event = press(answer, { key: 'c', code: 'KeyC', ctrlKey: true })
    await settle()
    expect(event.defaultPrevented).toBe(true)
    expect(written).toEqual([MARKDOWN])
    expect(copyButtons()[0].textContent).toBe('Copied')
    press(copyButtons()[1], { key: 'с', code: 'KeyC', metaKey: true })
    await settle()
    expect(written).toEqual([MARKDOWN, 'It is red now.'])
  })

  it('leaves the key to the browser while text is selected on the page, and for other keys', async () => {
    show(conversation())
    const answer = messages()[1]
    const range = document.createRange()
    range.selectNodeContents(answer.querySelector('.agent__text') as HTMLElement)
    window.getSelection()?.addRange(range)
    expect(press(answer, { key: 'c', code: 'KeyC', metaKey: true }).defaultPrevented).toBe(false)
    window.getSelection()?.removeAllRanges()
    expect(press(answer, { key: 'c', code: 'KeyC' }).defaultPrevented).toBe(false)
    expect(press(answer, { key: 'c', code: 'KeyC', metaKey: true, shiftKey: true }).defaultPrevented).toBe(false)
    expect(press(answer, { key: 'x', code: 'KeyX', metaKey: true }).defaultPrevented).toBe(false)
    await settle()
    expect(written).toEqual([])
  })
})

describe('what the mouse can select in a message of the person', () => {
  it('is the message alone, in a block of its own that fills the bubble: the words for a screen reader stand outside it', () => {
    show(conversation())
    const asked = messages()[0]
    // A drag that starts at the bubble's edge starts in this block (seen in the running app, with the real mouse).
    const text = asked.querySelector('.agent__said-text')
    expect(text?.textContent).toBe('Add a review agent')
    const heard = asked.querySelector('.agent__sr')
    expect(heard?.textContent).toBe('You asked: ')
    expect(text?.contains(heard)).toBe(false)
    expect([...asked.children].map((child) => child.className)).toEqual(['agent__sr', 'agent__said-text'])
  })
})

describe('the keyboard among the messages', () => {
  const stops = () => messages().filter((message) => message.tabIndex === 0)

  it('Tab stops at one message, the last, and at that answer\'s button only', () => {
    show(conversation())
    expect(messages()).toHaveLength(4)
    expect(stops()).toEqual([messages()[3]])
    expect(copyButtons().map((button) => button.tabIndex)).toEqual([-1, 0])
  })

  it('↑, ↓, Home and End go from message to message, and the stop goes with the keyboard', () => {
    show(conversation())
    const [askedFirst, answerFirst, askedSecond, answerSecond] = messages()
    act(() => answerSecond.focus())
    expect(press(answerSecond, { key: 'ArrowUp' }).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(askedSecond)
    expect(stops()).toEqual([askedSecond])
    press(askedSecond, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(answerFirst)
    expect(copyButtons().map((button) => button.tabIndex)).toEqual([0, -1])
    press(answerFirst, { key: 'Home' })
    expect(document.activeElement).toBe(askedFirst)
    // At the first message ↑ stays, and is still the message's key (it does not nudge a shape).
    expect(press(askedFirst, { key: 'ArrowUp' }).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(askedFirst)
    press(askedFirst, { key: 'End' })
    expect(document.activeElement).toBe(answerSecond)
    press(answerSecond, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(answerSecond)
  })

  it('the arrows inside a message belong to what has the keyboard there', () => {
    show(conversation())
    const button = copyButtons()[1]
    act(() => button.focus())
    expect(press(button, { key: 'ArrowUp' }).defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(button)
  })
})

describe('"Copy the conversation"', () => {
  afterEach(() => {
    useRemote.setState({ documentId: null })
    agent.store.setState({ chats: {} })
  })

  it('copies every message in order, "You:" and "Agent:" before each', async () => {
    useRemote.setState({ documentId: 'checkout' })
    agent.store.setState({ chats: { checkout: conversation() } })
    copyConversation()
    await settle()
    expect(written).toEqual([`You: Add a review agent\n\nAgent: ${MARKDOWN}\n\nYou: Colour it red\n\nAgent: It is red now.`])
    expect(toasts()).toEqual(['Copied the conversation.'])
  })

  it('says that there is nothing to copy for a chat with nothing in it', async () => {
    useRemote.setState({ documentId: 'checkout' })
    agent.store.setState({ chats: { checkout: emptyChat('c1', 'checkout') } })
    copyConversation()
    await settle()
    expect(written).toEqual([])
    expect(toasts()).toEqual(['There is no conversation to copy yet.'])
  })
})
