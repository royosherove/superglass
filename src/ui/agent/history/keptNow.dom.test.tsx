// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentApi } from '../../../remote/agent'
import type { AgentChatList, AgentHarness } from '../../../remote/agent'
import { useRemote } from '../../../remote/status'
import { useUI } from '../../../store/uiStore'
import { agent } from '../agent'
import { AgentPanel } from '../AgentPanel'
import { chatFromRecord } from '../chat'
import type { Chat } from '../chat'
import { keptRecord } from '../testing/fakeAgent'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../testing/panelDom'
import { useKeptNow } from './keptNow'

/**
 * The chat itself says while chats are not being kept (the dialog "Chat history" says it too): the Agent tab as
 * the app draws it, with the server's list stood in for. One loss was found so: a turn asked while the folder
 * could not be written, with no word in the chat.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CLAUDE: AgentHarness = { id: 'claude', name: 'Claude Code', installed: true }
const NOT_WRITTEN = 'The folder “.chats” of the workspace could not be written: permission denied.'

let host: HTMLDivElement
let root: Root
/** The server's sentence while a chat is not written; null while every chat is. */
let problem: string | null
/** How often the server was asked for its list. */
let asked: number
let before: ReturnType<typeof agent.store.getState>

const settle = async (): Promise<void> => {
  await act(async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve()
  })
}

const line = () => document.querySelector('.agent__not-kept')?.textContent ?? null

/** The diagram's chat with so many turns, each one ended. */
function chatOf(turns: number): Chat {
  const one = keptRecord('c1').turns[0]
  return chatFromRecord(keptRecord('c1', { turns: Array.from({ length: turns }, (_, i) => ({ ...one, turn: String(i + 1) })) }), 'checkout', 0)
}

function show(active = true): void {
  act(() => root.render(<AgentPanel active={active} />))
}

beforeEach(() => {
  countWhatIsInThePageAsOnScreen()
  problem = null
  asked = 0
  before = agent.store.getState()
  vi.spyOn(agentApi, 'chats').mockImplementation(async (): Promise<AgentChatList> => {
    asked += 1
    return { chats: [], most: 200, folder: '/work/.chats', problem }
  })
  // The chat asks no server here: where its look stands is each test's to say.
  vi.spyOn(agent, 'check').mockResolvedValue()
  useKeptNow.setState({ problem: null })
  useRemote.setState({ connected: true, documentId: 'checkout', state: 'idle' })
  useUI.setState({ sidePanel: 'agent', showUI: true, toasts: [] })
  agent.store.setState({ service: 'ready', serviceError: null, keepsChats: true, harnesses: [CLAUDE], defaultHarness: 'claude', harnessChoice: null, chats: { checkout: chatOf(1) }, restoring: {}, drafts: {} })
  ;({ host, root } = placeInPage())
})

afterEach(() => {
  takeOutOfPage({ host, root })
  agent.store.setState(before, true)
  useRemote.setState({ connected: false, documentId: null, state: 'idle' })
  useUI.setState({ sidePanel: 'design' })
  vi.restoreAllMocks()
})

describe('the chat while chats are not being kept', () => {
  it('says so in one line above the message box, and no longer once a turn has ended and every chat is written', async () => {
    problem = NOT_WRITTEN
    show()
    await settle()
    expect(line()).toBe('Chats are not being kept right now. History says why.')
    expect(document.querySelector('.agent__foot .agent__not-kept')).not.toBeNull()

    // The folder can be written again: the server is asked as the next turn of the chat ends.
    problem = null
    act(() => agent.store.setState({ chats: { checkout: chatOf(2) } }))
    await settle()
    expect([line(), asked]).toEqual([null, 2])
  })

  it('says it as soon as a turn ends that the server could not write', async () => {
    show()
    await settle()
    expect([line(), asked]).toEqual([null, 1])
    problem = NOT_WRITTEN
    act(() => agent.store.setState({ chats: { checkout: chatOf(2) } }))
    await settle()
    expect([line(), asked]).toEqual(['Chats are not being kept right now. History says why.', 2])
  })

  it('asks nothing while the tab is not shown, on a server that keeps no chats, and for a diagram that is not in the workspace', async () => {
    problem = NOT_WRITTEN
    show(false)
    await settle()
    act(() => agent.store.setState({ keepsChats: false }))
    show()
    await settle()
    act(() => void useRemote.setState({ documentId: null }))
    act(() => agent.store.setState({ keepsChats: true }))
    await settle()
    expect([line(), asked]).toEqual([null, 0])
  })
})
