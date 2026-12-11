// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { useWorkspaceNames } from '../linkedDiagram/workspaceNames'
import { AgentSign } from './AgentSign'
import { useTold } from './news'
import type { Told } from './news'
import { useTailStore } from './tail'

/*
 * The sign of an agent that works in another diagram, in a page without layout, on a clock that the cases turn.
 * Who is at work is the server's news as the tab keeps it; the workspace's list of diagrams, its way of opening
 * one and its stream are stand-ins: no request is made, no stream is opened and no agent is asked anything.
 */

const page0 = vi.hoisted(() => ({ hear: vi.fn(), open: vi.fn(async (): Promise<boolean | null> => true), read: vi.fn(async () => null), stage: 1280, lean: false }))
vi.mock('./tail', async (original) => ({ ...(await original<typeof import('./tail')>()), hear: page0.hear }))
vi.mock('../../store/shellChoice', async (original) => ({ ...(await original<typeof import('../../store/shellChoice')>()), useLeanInUse: () => page0.lean, leanInUse: () => page0.lean }))
vi.mock('../../remote/openDiagram', () => ({ openDiagramOfWorkspace: page0.open }))
vi.mock('../linkedDiagram/workspaceNames', async (original) => ({ ...(await original<typeof import('../linkedDiagram/workspaceNames')>()), readWorkspaceNames: page0.read }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const START = 1_700_000_000_000
/** The streams that the page opened, each with its address and whether it was closed. */
let streams: { address: string; closed: boolean }[]
let page: { host: HTMLDivElement; root: Root }
const sign = () => page.host.querySelector<HTMLElement>('[data-testid="agent-sign"]')
const heard = () => page.host.querySelector('[data-testid="agent-sign-heard"]')?.textContent ?? null
const row = () => sign()?.querySelector<HTMLElement>('.agent-sign__row') ?? null
const words = () => row()?.querySelector('.agent-sign__words')?.textContent ?? null
const clock = () => row()?.querySelector('.agent-sign__clock')?.textContent ?? null
const lines = () => [...(sign()?.querySelectorAll('.agent-sign__lines > li') ?? [])].map((line) => line.textContent)
const ways = () => [...(sign()?.querySelectorAll<HTMLButtonElement>('.agent-sign__ways > button') ?? [])]
const where = () => sign()?.querySelector<HTMLElement>('.agent-sign__where') ?? null
const named = () => [row()?.tagName, row()?.getAttribute('title'), row()?.getAttribute('aria-label'), row()?.getAttribute('aria-expanded')]
const click = (element: HTMLElement) => act(() => void element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
/** Something that the sign reads changes, and the sign looks: its look is a timer's, due at once. */
const changes = (change: () => void): void => {
  act(change)
  act(() => void vi.advanceTimersByTime(0))
}
const wait = (ms: number): void => {
  for (let left = ms; left > 0; left -= 500) act(() => void vi.advanceTimersByTime(Math.min(500, left)))
}
const told = (chat: string, diagram: string, ago = 20_000, from: Told['from'] = 'command'): Told => ({ chat, diagram, from, began: Date.now() - ago })
/** The server's news of who is at work, as the tab keeps it. */
const serverSays = (...runs: Told[]) => changes(() => useTold.setState({ runs }))
const pageIs = (state: DocumentVisibilityState) =>
  changes(() => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
    document.dispatchEvent(new Event('visibilitychange'))
  })
const SHOP = 'Agent at work in “shop architecture”'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(START)
  vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} })
  streams = []
  vi.stubGlobal(
    'EventSource',
    class {
      private readonly stream: { address: string; closed: boolean }
      constructor(address: string) {
        streams.push((this.stream = { address, closed: false }))
      }
      addEventListener(): void {}
      close(): void {
        this.stream.closed = true
      }
    },
  )
  page0.stage = 1280
  page0.lean = false
  for (const stand of [page0.hear, page0.open, page0.read]) stand.mockClear()
  useTold.setState({ runs: [] })
  useTailStore.setState({ chosen: new Map(), quiet: false, offered: null, heard: null })
  useRemote.setState({ connected: true, documentId: 'flow' })
  useWorkspaceNames.setState({
    names: new Map([
      ['flow', 'order flow'],
      ['shop', 'shop architecture'],
      ['bills', 'billing'],
    ]),
  })
  useUI.setState({ presenting: false, exporting: false, showUI: true, sidePanel: 'design' })
  page = placeInPage()
  page.host.getBoundingClientRect = () => new DOMRect(0, 0, page0.stage, 720)
  act(() => page.root.render(<AgentSign />))
})

afterEach(() => {
  takeOutOfPage(page)
  useRemote.setState({ connected: false, documentId: null })
  useWorkspaceNames.setState({ names: undefined })
  useTold.setState({ runs: [] })
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('the sign of an agent that works in another diagram', () => {
  it('says in which diagram the agent works, with its clock, and stays folded: nothing opens by itself, and no chat is listened to', () => {
    serverSays(told('describe-1', 'shop'))
    expect([words(), clock(), lines(), ways().length]).toEqual([SHOP, '0:20', [], 0])
    expect(named()).toEqual(['BUTTON', 'Show how to get there', `${SHOP}. Show how to get there`, 'false'])
    wait(6000)
    expect([sign()?.hasAttribute('data-unfolded'), clock(), page0.open.mock.calls.length]).toEqual([false, '0:26', 0])
    expect(page0.hear.mock.calls.every(([chat]) => chat === null)).toBe(true)
  })

  it('a press unfolds a card with the diagram’s whole name above the one button Open the diagram, and no line of the agent; a press on the button opens that diagram by the app’s own way', () => {
    serverSays(told('describe-1', 'shop'))
    expect(where()).toBeNull()
    click(row()!)
    expect([where()?.textContent, where()?.children.length, where()?.nextElementSibling === ways()[0], where()?.attributes.length]).toEqual(['“shop architecture”', 0, true, 1])
    expect([lines(), ways().map((way) => way.textContent), named()[2], named()[3]]).toEqual([[], ['Open the diagram'], `${SHOP}. Hide how to get there`, 'true'])
    expect(page0.hear.mock.calls.every(([chat]) => chat === null)).toBe(true)
    click(ways()[0])
    expect(page0.open.mock.calls).toEqual([['shop']])
    click(row()!)
    expect([ways().length, where(), sign()?.hasAttribute('data-unfolded')]).toEqual([0, null, false])
  })

  it('a name that the row cuts stands in the card as far as the sign shows a name: 40 units, the last of them the ellipsis', () => {
    useWorkspaceNames.setState({ names: new Map([['shop', 'checkout and payments service blueprint 2027']]) })
    serverSays(told('describe-1', 'shop'))
    click(row()!)
    expect([where()?.textContent, ways().map((way) => way.textContent)]).toEqual(['“checkout and payments service blueprint…”', ['Open the diagram']])
  })

  it('a run whose diagram has no name yet, or was deleted, says Agent at work in another diagram and is no button; the workspace’s list is asked once for it', () => {
    useWorkspaceNames.setState({ names: new Map([['flow', 'order flow']]) })
    serverSays(told('describe-1', 'shop'))
    wait(3000)
    expect([words(), clock(), row()?.tagName, ways().length, page0.read.mock.calls.length]).toEqual(['Agent at work in another diagram', '0:23', 'DIV', 0, 1])
    // The list answers with the diagram: the sign names it from then on.
    changes(() => useWorkspaceNames.setState({ names: new Map([['shop', 'shop architecture']]) }))
    expect([words(), row()?.tagName, page0.read.mock.calls.length]).toEqual([SHOP, 'BUTTON', 1])
  })

  it('a server that says a new run in the same unnamed diagram with every news gets one request for the list', () => {
    useWorkspaceNames.setState({ names: new Map([['flow', 'order flow']]) })
    for (let news = 0; news < 50; news += 1) serverSays(told(`c${news}`, 'ghost', 20_000 + news * 3000))
    expect([words(), page0.read.mock.calls.length]).toEqual(['Agent at work in another diagram', 1])
  })

  it('says 2 agents at work in other diagrams for two, with the clock of the one that began first and a button for each diagram', () => {
    serverSays(told('c2', 'bills', 5000, 'page'), told('describe-1', 'shop'))
    expect([words(), clock()]).toEqual(['2 agents at work in other diagrams', '0:20'])
    click(row()!)
    expect([ways().map((way) => way.textContent), where()]).toEqual([['Open “shop architecture”', 'Open “billing”'], null])
    click(ways()[1])
    expect(page0.open.mock.calls).toEqual([['bills']])
  })

  it('a run here and a run elsewhere are 2 agents at work, the one here first: its clock and its card, with the way to the other; when it ends the sign says where the other works', () => {
    serverSays(told('describe-1', 'shop', 90_000), told('c7', 'flow', 20_000, 'page'))
    expect([words(), clock(), named()[2]]).toEqual(['2 agents at work', '0:20', '2 agents at work. Show what it is doing'])
    click(row()!)
    expect(ways().map((way) => way.textContent)).toEqual(['Open “shop architecture”'])
    serverSays(told('describe-1', 'shop', 90_000))
    expect([words(), clock(), ways().length]).toEqual([SHOP, '1:30', 0])
  })

  it('tells a screen reader that an agent is at work in another diagram, without the diagram’s name or a number', () => {
    serverSays(told('describe-1', 'shop'))
    expect(heard()).toBe('An agent is at work in another diagram.')
    serverSays(told('describe-1', 'shop'), told('c2', 'bills'))
    expect(heard()).toBe('Agents are at work in other diagrams.')
    serverSays()
    expect([sign(), heard()]).toEqual([null, ''])
  })

  it('the name is a text of its own on the page: markup in it is letters, a mark of direction is written by its number, also in the row’s name', () => {
    const turns = String.fromCodePoint(0x202e)
    useWorkspaceNames.setState({ names: new Map([['shop', `<img src=x onerror=alert(1)>${turns}`]]) })
    serverSays(told('describe-1', 'shop'))
    expect([sign()?.querySelector('img'), words()?.includes('<img src=x onerror=alert(1)>')]).toEqual([null, true])
    expect([sign()!.outerHTML.includes(turns), row()?.getAttribute('aria-label')?.includes('<img src=x'), row()?.getAttribute('title')]).toEqual([false, true, 'Show how to get there'])
    click(row()!)
    expect([where()?.children.length, where()?.textContent?.startsWith('“<img src=x onerror=alert(1)>'), sign()!.outerHTML.includes(turns)]).toEqual([0, true, false])
  })

  it('does not offer the command that shows what the agent is doing: no agent works on this diagram', () => {
    serverSays(told('describe-1', 'shop'))
    expect(useTailStore.getState().offered).toBeNull()
  })

  it('on a stage under 600 px wide the card does not unfold: the sign is no button', () => {
    page0.stage = 390
    act(() => page.root.render(<AgentSign key="narrow" />))
    serverSays(told('describe-1', 'shop'))
    expect([row()?.tagName, ways().length]).toEqual(['DIV', 0])
  })

  it('in the simple interface too: no line says a run in another diagram', () => {
    page0.lean = true
    act(() => page.root.render(<AgentSign key="lean" />))
    serverSays(told('describe-1', 'shop'))
    expect([sign()?.getAttribute('data-state'), words()]).toEqual(['working', SHOP])
  })
})

describe('a tab that is linked to no workspace diagram', () => {
  it('listens to the workspace’s stream on a server that answers, and hangs up when it is linked', () => {
    expect(streams).toEqual([])
    changes(() => useRemote.setState({ documentId: null }))
    expect(streams).toEqual([{ address: '/api/events', closed: false }])
    serverSays(told('describe-1', 'shop'))
    expect(words()).toBe(SHOP)
    changes(() => useRemote.setState({ documentId: 'shop' }))
    expect(streams).toEqual([{ address: '/api/events', closed: true }])
  })

  it('opens no stream where no server answers, and none while the page is hidden; seen again, it listens again', () => {
    changes(() => useRemote.setState({ connected: false, documentId: null }))
    expect(streams).toEqual([])
    changes(() => useRemote.setState({ connected: true }))
    pageIs('hidden')
    expect(streams.map((stream) => stream.closed)).toEqual([true])
    pageIs('visible')
    expect(streams.map((stream) => stream.closed)).toEqual([true, false])
  })
})
