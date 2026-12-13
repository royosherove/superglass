// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AGENT_KINDS, connectSteps, NOT_TRIED } from '../../api/connect'
import type { AgentKind, ConnectFacts } from '../../api/connect'
import { connectFacts } from '../../api/testing/connectFacts'
import { registerCommands } from '../../commands/registry'
import type { AgentHarness } from '../../remote/agent'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { useConnect } from '../connect/store'
import { COPY_COMMAND, DIALOG_TITLE } from '../connect/words'
import { COPIED } from '../kit/useCopy'
import { agent } from './agent'
import { Composer } from './Composer'
import { COPY_ENTRY, hasBoth, MORE_BEHIND, OWN_AGENT_AWAY_KEY, useOwnAgentAway } from './ownAgentRows'
import { Suggestions } from './States'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from './testing/panelDom'

/**
 * How an agent of the person's own connects, in the empty chat: first, for the agent in use, and as one line at
 * the end once it stepped back. With the chat's real store and what a server says of itself stood in, in a DOM
 * without layout. What a window paints of it is seen in the running app (e2e/agent-native.spec.ts).
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CLAUDE: AgentHarness = { id: 'claude', name: 'Claude Code', installed: true }
const KIRO: AgentHarness = { id: 'kiro', name: 'Kiro CLI', installed: true }
const MINE: AgentHarness = { id: 'mine', name: 'My own agent', installed: true }

let host: HTMLDivElement
let root: Root
let copied: string[]
let opened: number

const part = () => host.querySelector<HTMLElement>('[data-agent-own]')
const line = () => host.querySelector<HTMLButtonElement>('[data-agent-own-line]')
const row = (id: string) => host.querySelector<HTMLElement>(`[data-own-step="${id}"]`) as HTMLElement
const button = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find((one) => (one.getAttribute('aria-label') ?? one.textContent) === name) as HTMLButtonElement
const start = () => [...(host.querySelector('.agent__start') as HTMLElement).children].map((child) => child.getAttribute('data-agent-own') !== null ? 'part' : child.hasAttribute('data-agent-own-line') ? 'line' : child.className)

const press = async (target: HTMLElement): Promise<void> => {
  await act(async () => {
    target.click()
    await Promise.resolve()
  })
}

function show(): void {
  act(() =>
    root.render(
      <section data-agent-panel="">
        <Suggestions />
        <Composer diagram="checkout" working={false} blocked={null} />
      </section>,
    ),
  )
}

/** What a server answers where it looked, for a kind. */
const found = (kind: AgentKind, skill: boolean, tools: boolean): ConnectFacts => {
  const facts = connectFacts()
  return { ...facts, skill: { ...facts.skill, found: { [kind]: skill } }, mcp: { found: { [kind]: tools } } }
}

const server = (facts: ConnectFacts | null): void => act(() => useConnect.setState({ facts, known: true }))

beforeEach(() => {
  countWhatIsInThePageAsOnScreen()
  localStorage.clear()
  copied = []
  opened = 0
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: (text: string) => (copied.push(text), Promise.resolve()) } })
  registerCommands([{ id: 'agent.connect', title: 'Connect', group: 'Agent', run: () => void opened++ }])
  useRemote.setState({ documentId: 'checkout' })
  useUI.setState({ appMode: 'basic', sidePanel: 'agent', showUI: true, selection: { nodeIds: [], edgeIds: [] } })
  agent.store.setState({ service: 'ready', harnesses: [CLAUDE, KIRO, MINE], defaultHarness: 'claude', harnessChoice: null, drafts: {}, suggested: {}, chats: {} })
  useOwnAgentAway.setState({ away: false })
  useConnect.setState({ facts: connectFacts(), known: true })
  ;({ host, root } = placeInPage())
})

afterEach(() => {
  takeOutOfPage({ host, root })
  useConnect.setState({ facts: null, known: false })
  useRemote.setState({ documentId: null })
  vi.unstubAllGlobals()
})

describe('in an empty chat, where a server said how an agent connects', () => {
  it('the part stands first, above "Build with an agent", under the dialog’s own title, with two rows and one line of doors', () => {
    show()
    expect(start().slice(0, 2)).toEqual(['part', 'agent__start-title'])
    expect([...(part() as HTMLElement).querySelectorAll('h3, h4')].map((head) => head.firstChild?.textContent)).toEqual([DIALOG_TITLE, 'The skill', 'The tools (MCP)'])
    expect([...(part() as HTMLElement).querySelectorAll('.agent__own-doors button')].map((one) => one.textContent)).toEqual([MORE_BEHIND, 'Put away'])
    expect(line()).toBeNull()
  })

  it.each(Object.keys(AGENT_KINDS) as AgentKind[])('%s: each button of a row copies what the dialog copies for that kind, says what it copies, and draws no command and no entry', async (kind) => {
    act(() => agent.store.setState({ harnesses: [{ id: kind === 'agents' ? 'mine' : kind, name: 'An agent', installed: true }], defaultHarness: null }))
    show()
    expect(part()?.getAttribute('data-agent-own')).toBe(kind)
    for (const step of connectSteps(connectFacts(), kind).slice(0, 2)) {
      const copies = row(step.id).querySelector('button') as HTMLButtonElement
      expect(copies.textContent, step.id).toBe(step.line.includes('\n') ? COPY_ENTRY : COPY_COMMAND)
      await press(copies)
      expect(copied.at(-1), step.id).toBe(step.line)
      // For a moment the button says how the copy went, as the dialog's does.
      expect(copies.textContent, step.id).toBe(COPIED)
    }
    expect(copied).toHaveLength(2)
    expect((part() as HTMLElement).querySelectorAll('code, pre')).toHaveLength(0)
  })

  it('speaks for the agent in use and follows another choice in the header; an agent of the person’s own is "your agent"', () => {
    show()
    expect(row('skill').querySelector('p')?.textContent).toContain('Teaches Claude Code when')
    expect(row('tools').querySelector('.agent__own-mark')?.textContent).toBe(NOT_TRIED)
    act(() => agent.store.setState({ harnessChoice: 'kiro' }))
    expect(part()?.getAttribute('data-agent-own')).toBe('kiro')
    expect(row('skill').querySelector('p')?.textContent).toContain('Teaches Kiro when')
    act(() => agent.store.setState({ harnessChoice: 'mine' }))
    expect(part()?.getAttribute('data-agent-own')).toBe('agents')
    expect(row('skill').querySelector('p')?.textContent).toContain('Teaches your agent when')
  })

  it('a row that is there says so in one line and offers nothing to copy; the other keeps its thing to copy', () => {
    server(found('claude', true, false))
    show()
    expect([row('skill').getAttribute('data-own-face'), row('skill').querySelector('p')?.textContent, row('skill').querySelectorAll('button').length]).toEqual(['there', 'The skill is installed for Claude Code.', 0])
    expect([row('tools').getAttribute('data-own-face'), row('tools').querySelectorAll('button').length]).toEqual(['notThere', 1])
  })

  it('the door under the rows and the line at the end open the dialog that is there already', async () => {
    show()
    await press(button(MORE_BEHIND))
    expect(opened).toBe(1)
    server(found('claude', true, true))
    await press(line() as HTMLButtonElement)
    expect(opened).toBe(2)
  })
})

describe('it steps back', () => {
  it('once both are there: no part, and one line at the end says so; where one is gone again the part stands first again', () => {
    server(found('claude', true, true))
    show()
    expect(part()).toBeNull()
    expect(line()?.textContent).toBe(hasBoth('claude'))
    expect(start().at(-1)).toBe('line')
    server(found('claude', false, true))
    expect(start()[0]).toBe('part')
    expect(line()).toBeNull()
    expect(localStorage.length).toBe(0)
  })

  it('once the person pressed "Put away": the line is the dialog’s title, the keyboard is in the message box, and one key of the browser remembers it', async () => {
    show()
    await press(button('Put away'))
    expect(part()).toBeNull()
    expect(line()?.textContent).toBe(DIALOG_TITLE)
    expect(document.activeElement).toBe(host.querySelector('[data-agent-message]'))
    expect(Object.keys(localStorage)).toEqual([OWN_AGENT_AWAY_KEY])
    // Another agent chosen, or the skill found and gone again: the part never comes back by itself.
    act(() => agent.store.setState({ harnessChoice: 'kiro' }))
    server(found('kiro', false, false))
    expect(part()).toBeNull()
    expect(line()?.textContent).toBe(DIALOG_TITLE)
  })

  it('the line stands under the things to ask and above the line of an agent that cannot answer, which stays the last', () => {
    act(() => agent.store.setState({ harnesses: [{ ...CLAUDE, installed: false }] }))
    server(found('claude', true, true))
    show()
    expect(start().slice(-3)).toEqual(['agent__ideas', 'line', 'agent__start-who'])
  })
})

describe('where the tab is as it was', () => {
  it('shows neither the part nor the line where no server said how an agent connects', () => {
    server(null)
    show()
    expect(start()).toEqual(['agent__start-title', 'agent__start-hint', 'agent__ideas'])
  })
})
