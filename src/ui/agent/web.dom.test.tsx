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
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from './testing/panelDom'
import { DEFAULT_WEB_STAND, useWebReach } from './webReach'
import { noWebWords, WEB_IN_A_FOLDER, WEB_WORDS, WHOLE_WEB_COST } from './webWords'

/**
 * What the agent may read of the web, in the chat's header (docs/agent.md, "The web"), in a DOM without layout:
 * the row and its select, where it is drawn and where not, what it says greyed, and the sentence on a folder.
 * How it looks is tried in the running app.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CLAUDE: AgentHarness = { id: 'claude', name: 'Claude Code', installed: true, web: true }
const KIRO: AgentHarness = { id: 'kiro', name: 'Kiro CLI', installed: true }
const NO_WEB_AT_ALL: AgentHarness = { id: 'claude', name: 'Claude Code', installed: true }

let host: HTMLDivElement
let root: Root

const row = () => host.querySelector<HTMLElement>('[data-agent-setting="web"]')
const select = () => row()?.querySelector<HTMLButtonElement>('.k-select') ?? null
const cost = () => row()?.querySelector('[data-agent-web-cost]')?.textContent ?? null
const rows = () => [...(host.querySelector('.agent__head')?.children ?? [])].map((child) => child.className)

function show(props: Partial<AgentHeaderProps> = {}): void {
  act(() => root.render(<AgentHeader diagram="checkout" started={false} {...props} />))
}

function listed(harnesses: AgentHarness[], more: Record<string, unknown> = {}): void {
  act(() => agent.store.setState({ harnesses, defaultHarness: harnesses[0].id, ...more }))
}

beforeEach(() => {
  countWhatIsInThePageAsOnScreen()
  HTMLElement.prototype.scrollIntoView = () => {}
  window.localStorage?.clear?.()
  useRemote.setState({ documentId: 'checkout' })
  useUI.setState({ sidePanel: 'agent', showUI: true, toasts: [] })
  useWebReach.setState({ stand: DEFAULT_WEB_STAND })
  agent.store.setState({ service: 'ready', harnesses: [CLAUDE, KIRO], defaultHarness: 'claude', harnessChoice: null, modelChoices: {}, effortChoices: {}, configError: null, chats: {}, drafts: {}, takesFolders: true, folders: {} })
  ;({ host, root } = placeInPage())
})

afterEach(() => {
  takeOutOfPage({ host, root })
  useRemote.setState({ documentId: null })
  agent.store.setState({ takesFolders: false, folders: {}, drafts: {} })
  vi.restoreAllMocks()
})

describe('the row of the web in the chat\'s header', () => {
  it('stands under the folder\'s row with its word and one select that says "Links I paste" before any choice', () => {
    show()
    expect(rows()).toEqual(['agent__who-row', 'agent__folder', 'agent__web', 'agent__answers', 'agent__diagram'])
    expect(row()?.querySelector('.agent__pick-name')?.textContent).toBe('Web')
    expect(select()?.getAttribute('aria-label')).toBe('What the agent may read of the web')
    expect(select()?.disabled).toBe(false)
    expect(select()?.textContent).toBe('Links I paste')
    expect(row()?.getAttribute('title')).toBe(WEB_WORDS.links.does)
  })

  it('shows the stand in use, and a choice made in it is the stand a message names', () => {
    show()
    act(() => useWebReach.getState().choose('web'))
    expect(select()?.textContent).toBe('The whole web')
    expect(row()?.getAttribute('title')).toBe(WEB_WORDS.web.does)
    act(() => select()?.click())
    const offered = [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]
    expect(offered.map((option) => option.textContent)).toEqual([`Links I paste${WEB_WORDS.links.does}`, `The whole web${WEB_WORDS.web.does}`, `No web${WEB_WORDS.none.does}`])
    act(() => offered[2].click())
    expect(useWebReach.getState().stand).toBe('none')
    expect(select()?.textContent).toBe('No web')
  })

  it('is greyed for an agent that is given no web, and says why', () => {
    listed([CLAUDE, KIRO], { harnessChoice: 'kiro' })
    show()
    expect(select()?.disabled).toBe(true)
    expect(select()?.textContent).toBe('No web')
    expect(row()?.getAttribute('title')).toBe(noWebWords('Kiro CLI'))
    expect(row()?.querySelector('[data-agent-why]')?.textContent).toBe(noWebWords('Kiro CLI'))
    expect(cost()).toBeNull()
  })

  it('is not drawn where the server gives no agent the web, nor in a chat about a tutorial', () => {
    listed([NO_WEB_AT_ALL, KIRO])
    show()
    expect(row()).toBeNull()
    expect(rows()).toEqual(['agent__who-row', 'agent__folder', 'agent__answers', 'agent__diagram'])
    listed([CLAUDE, KIRO])
    show({ tutorial: 'Build a story' })
    expect(row()).toBeNull()
  })

  it('says in one line what the stand in use can cost: any of the web with a folder set, and the whole web by itself', () => {
    show()
    expect(cost()).toBeNull()
    act(() => agent.store.setState({ folders: { checkout: { folder: '~/code/shop', noted: true } } }))
    expect(cost()).toBe(WEB_IN_A_FOLDER.links)
    act(() => useWebReach.getState().choose('web'))
    expect(cost()).toBe(WEB_IN_A_FOLDER.web)
    act(() => useWebReach.getState().choose('none'))
    expect(cost()).toBeNull()
    act(() => useWebReach.getState().choose('web'))
    act(() => agent.store.setState({ folders: {} }))
    expect(cost()).toBe(WHOLE_WEB_COST)
    act(() => useWebReach.getState().choose('links'))
    expect(cost()).toBeNull()
  })
})
