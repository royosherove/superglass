// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentCommands } from '../../commands/defs/agent'
import { splitDefs } from '../../commands/meta'
import { getCommand, registerCommands, unregisterCommands } from '../../commands/registry'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { agent } from '../agent/agent'
import { beginTurn, emptyChat, turnAbandoned, workingTurn } from '../agent/chat'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { useWorkspaceNames } from '../linkedDiagram/workspaceNames'
import { AgentSign } from './AgentSign'
import { useTold } from './news'
import type { Told } from './news'
import { useTailStore } from './tail'

/*
 * "Stop the agent" in the card of the sign, in a page without layout, on a clock that the cases turn. The chat's
 * store, the server's news of who is at work and the command are the app's own; what the command runs is only
 * written down, and the workspace's list and its stream are stand-ins: no request is made and no agent is asked.
 */

const page0 = vi.hoisted(() => ({ stop: vi.fn(), hear: vi.fn(), read: vi.fn(async () => null) }))
vi.mock('../agent/actions', async (original) => ({ ...(await original<typeof import('../agent/actions')>()), stopAgent: page0.stop }))
vi.mock('./tail', async (original) => ({ ...(await original<typeof import('./tail')>()), hear: page0.hear }))
vi.mock('../linkedDiagram/workspaceNames', async (original) => ({ ...(await original<typeof import('../linkedDiagram/workspaceNames')>()), readWorkspaceNames: page0.read }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const START = 1_700_000_000_000
const STOP = 'agent.stop'
const COMMANDS = splitDefs(agentCommands())
let page: { host: HTMLDivElement; root: Root }
let stage: number
const sign = () => page.host.querySelector<HTMLElement>('[data-testid="agent-sign"]')
const row = () => sign()?.querySelector<HTMLElement>('.agent-sign__row') ?? null
const stop = () => sign()?.querySelector<HTMLButtonElement>('.agent-sign__stop > button') ?? null
const ways = () => [...(sign()?.querySelectorAll('.agent-sign__ways > button') ?? [])].map((way) => way.textContent)
const canStop = () => getCommand(STOP)?.enabled?.() === true
const changes = (change: () => void): void => {
  act(change)
  act(() => void vi.advanceTimersByTime(0))
}
const wait = (ms: number): void => {
  for (let left = ms; left > 0; left -= 500) act(() => void vi.advanceTimersByTime(Math.min(500, left)))
}
const click = (element: HTMLElement) => act(() => void element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const key = (element: HTMLElement, name: string) => act(() => void element.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
const told = (chat: string, diagram: string, from: Told['from']): Told => ({ chat, diagram, from, began: Date.now() - 20_000 })
const serverSays = (...runs: Told[]) => changes(() => useTold.setState({ runs }))
/** This tab's chat about the diagram on the stage: empty, or with a message that the agent works on. */
const chatHolds = (turn: 'nothing' | 'a turn at work') =>
  changes(() => {
    const chat = emptyChat('mine', 'flow')
    agent.store.setState({ chats: { flow: turn === 'nothing' ? chat : beginTurn(chat, 'add a gate', Date.now()) }, stopping: null })
  })
/** The stop is asked, as the chat's store says it from the press on. */
const stopIsAsked = () => changes(() => agent.store.setState({ stopping: workingTurn(agent.store.getState().chats.flow)!.key }))
/** The turn ends stopped, as the chat's store ends it. */
const theRunEnds = () =>
  changes(() => {
    const chat = agent.store.getState().chats.flow
    agent.store.setState({ chats: { flow: turnAbandoned(chat, workingTurn(chat)!.key, 'stopped') }, stopping: null })
  })
/** The sign of this tab's own run stands, and a press unfolds its card. */
const ownCardUnfolded = () => {
  chatHolds('a turn at work')
  wait(400)
  click(row()!)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(START)
  vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} })
  vi.stubGlobal('EventSource', class { addEventListener(): void {} close(): void {} })
  for (const stand of [page0.stop, page0.hear, page0.read]) stand.mockClear()
  registerCommands(COMMANDS)
  useTold.setState({ runs: [] })
  useTailStore.setState({ chosen: new Map(), quiet: false, offered: null, heard: null })
  useRemote.setState({ connected: true, documentId: 'flow' })
  useWorkspaceNames.setState({ names: new Map([['flow', 'order flow'], ['shop', 'shop architecture']]) })
  useUI.setState({ presenting: false, exporting: false, showUI: true, sidePanel: 'design' })
  agent.store.setState({ chats: {}, stopping: null })
  stage = 1280
  page = placeInPage()
  page.host.getBoundingClientRect = () => new DOMRect(0, 0, stage, 720)
  act(() => page.root.render(<AgentSign />))
})

afterEach(() => {
  takeOutOfPage(page)
  unregisterCommands(COMMANDS.map((command) => command.id))
  agent.store.setState({ chats: {}, stopping: null })
  useRemote.setState({ connected: false, documentId: null })
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('Stop the agent in the card of the sign', () => {
  it('the card of a run that this tab started holds one button under what the agent did, right above the row: it says the command’s own title and a press runs the command', () => {
    ownCardUnfolded()
    expect([stop()?.textContent, stop()?.getAttribute('data-command'), stop()?.disabled, canStop()]).toEqual([getCommand(STOP)!.title, STOP, false, true])
    expect([sign()?.querySelectorAll('button:not(.agent-sign__row)').length, sign()?.lastElementChild === row(), row()?.previousElementSibling === stop()?.parentElement]).toEqual([1, true, true])
    click(stop()!)
    expect(page0.stop).toHaveBeenCalledTimes(1)
  })

  it('the card stays folded until the sign is pressed: stopping an agent takes two presses, never one', () => {
    chatHolds('a turn at work')
    wait(400)
    expect([sign()?.hasAttribute('data-unfolded'), stop()]).toEqual([false, null])
    wait(60_000)
    expect(stop()).toBeNull()
    click(row()!)
    expect(stop()).not.toBeNull()
  })

  it('from the press to the end the button stays where it stood, grey, its words unchanged, and takes no second press; it leaves with the run', () => {
    ownCardUnfolded()
    const words = stop()!.textContent
    click(stop()!)
    stopIsAsked()
    expect([stop()?.textContent, stop()?.disabled, row()?.previousElementSibling === stop()?.parentElement]).toEqual([words, true, true])
    click(stop()!)
    expect(page0.stop).toHaveBeenCalledTimes(1)
    theRunEnds()
    expect([sign()?.getAttribute('data-state'), stop()]).toEqual(['stopped', null])
  })

  it.each<[string, () => void]>([
    ['another tab', () => serverSays(told('theirs', 'flow', 'page'))],
    ['the command line', () => serverSays(told('describe-1', 'flow', 'command'))],
    ['another diagram', () => serverSays(told('describe-1', 'shop', 'command'))],
    [
      'this tab’s own chat after a reload, before the tab holds the turn',
      () => {
        chatHolds('nothing')
        serverSays(told('mine', 'flow', 'page'))
      },
    ],
  ])('the card of a run of %s holds no such button, and the command cannot run there', (_, comes) => {
    comes()
    expect(sign()?.getAttribute('data-state')).toBe('working')
    if (!sign()!.hasAttribute('data-unfolded') && row()!.tagName === 'BUTTON') click(row()!)
    expect([stop(), canStop()]).toEqual([null, false])
  })

  it('with this tab’s run here and an agent in another diagram the card holds the way there and, under it, the button', () => {
    serverSays(told('describe-1', 'shop', 'command'))
    ownCardUnfolded()
    expect([ways().length, stop()?.textContent, canStop()]).toEqual([1, getCommand(STOP)!.title, true])
    expect(sign()?.querySelector('.agent-sign__ways')?.nextElementSibling).toBe(stop()?.parentElement)
  })

  it('on a stage under 600 px wide no card unfolds and no button is laid: the sign is no button there', () => {
    stage = 390
    act(() => page.root.render(<AgentSign key="narrow" />))
    chatHolds('a turn at work')
    wait(400)
    expect([row()?.tagName, stop(), canStop()]).toEqual(['DIV', null, true])
  })
})

describe('the keyboard and the button', () => {
  it('a press of the pointer on the button leaves the keyboard where it is', () => {
    ownCardUnfolded()
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    act(() => void stop()!.dispatchEvent(down))
    expect(down.defaultPrevented).toBe(true)
  })

  it('the keyboard goes to the row of the sign when the button turns grey with the keyboard on it, and stays there when the run has ended', () => {
    ownCardUnfolded()
    act(() => stop()!.focus())
    expect(document.activeElement).toBe(stop())
    stopIsAsked()
    expect([document.activeElement === row(), row()?.tagName]).toEqual([true, 'BUTTON'])
    theRunEnds()
    expect([document.activeElement === row(), row()?.tagName, row()?.getAttribute('aria-disabled')]).toEqual([true, 'BUTTON', 'true'])
  })

  it('the keyboard goes to the row when the run ends with the keyboard on the button', () => {
    ownCardUnfolded()
    act(() => stop()!.focus())
    theRunEnds()
    expect([stop(), document.activeElement === row()]).toEqual([null, true])
  })

  it('Esc on the button folds the card, as on the row, and the keyboard goes to the row', () => {
    ownCardUnfolded()
    act(() => stop()!.focus())
    key(stop()!, 'Escape')
    expect([sign()?.hasAttribute('data-unfolded'), stop(), document.activeElement === row()]).toEqual([false, null, true])
  })
})
