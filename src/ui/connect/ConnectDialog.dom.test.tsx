// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connectSteps, LIKE_THE_CHAT, NETWORK_WARNING, NO_SERVER } from '../../api/connect'
import type { AgentKind, ConnectFacts } from '../../api/connect'
import { connectPrompt } from '../../api/connectPrompt'
import { ADDRESS, connectFacts as facts, HOME, SCRIPT } from '../../api/testing/connectFacts'
import { useKeeping } from '../../persistence/status'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { SERVE_COMMAND } from '../agent/words'
import * as workspace from '../agent/workspace'
import { COPIED, NOT_COPIED } from '../kit/useCopy'
import { ConnectDialog } from './ConnectDialog'
import { connect, useConnect } from './store'
import type { ConnectPart } from './store'
import * as say from './words'

/**
 * The dialog "Connect your own agent" as the app draws it, with the server's answer stood in for: each state,
 * every Copy against the line beside it (the screen draws a folder from ~, the clipboard takes it whole), the
 * keyboard at opening, the save of a diagram that lives in the browser, and what the first cut never says.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }
let clipboard: string[]

const settle = async (): Promise<void> => {
  await act(async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve()
  })
}

const dialog = () => document.querySelector<HTMLElement>('.k-dialog')
const text = () => dialog()?.textContent ?? ''
const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('.k-dialog button')]
const named = (name: string) => buttons().find((button) => (button.getAttribute('aria-label') ?? button.textContent ?? '').trim() === name)
const inFocus = () => (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').trim()
const press = async (button: HTMLButtonElement | undefined): Promise<void> => {
  expect(button).toBeDefined()
  act(() => button?.click())
  await settle()
}
const step = (id: string) => document.querySelector<HTMLElement>(`[data-step="${id}"]`)!
const choose = async (kind: string): Promise<void> => {
  const option = [...document.querySelectorAll<HTMLElement>('[role="radio"]')].find((radio) => radio.textContent === kind)
  expect(option).toBeDefined()
  act(() => option?.click())
  await settle()
}

/** Opens the dialog over what the store holds, without the store's own look for a server. */
async function open(answer: ConnectFacts | null, diagram: string | null = 'orders'): Promise<void> {
  useConnect.setState({ facts: answer, known: true, checking: false, part: 'agent' })
  useRemote.setState({ connected: answer !== null, documentId: diagram })
  act(() => useUI.getState().openDialog('connect'))
  act(() => page.root.render(<ConnectDialog />))
  await settle()
}

beforeEach(() => {
  countWhatIsInThePageAsOnScreen()
  clipboard = []
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (written: string) => void clipboard.push(written) } })
  vi.spyOn(connect, 'look').mockResolvedValue()
  useDoc.getState().renameDocument('Orders')
  useKeeping.setState({ browserCopy: 'kept' })
  page = placeInPage()
})

afterEach(() => {
  takeOutOfPage(page)
  useUI.getState().openDialog(null)
  useRemote.setState({ connected: false, documentId: null })
  vi.restoreAllMocks()
})

describe('the parts of the dialog', () => {
  const tabs = () => [...document.querySelectorAll<HTMLElement>('.k-dialog [role="tab"]')]

  it('are drawn as the kit\'s tabs where the list has two rows, the first open', async () => {
    await open(facts())
    expect(tabs().map((tab) => tab.textContent)).toEqual([say.PART_AGENT, 'Live events'])
    expect(tabs().map((tab) => tab.getAttribute('aria-selected'))).toEqual(['true', 'false'])
    expect(document.querySelector('[data-connect-face]')).not.toBeNull()
  })

  it('open on the first where the store names a part the list does not hold', async () => {
    useConnect.setState({ facts: facts(), known: true, checking: false, part: 'gone' as ConnectPart })
    useRemote.setState({ connected: true, documentId: 'orders' })
    act(() => useUI.getState().openDialog('connect'))
    act(() => page.root.render(<ConnectDialog />))
    await settle()
    expect(tabs().map((tab) => tab.getAttribute('aria-selected'))).toEqual(['true', 'false'])
    expect(document.querySelector('[data-connect-face]')).not.toBeNull()
  })
})

describe('with a workspace diagram open', () => {
  it('says the state with the address, what an agent gets, and the diagram that is open', async () => {
    await open(facts())
    expect(text()).toContain(`Agents can connect. This app runs at ${ADDRESS} and answers this computer alone.`)
    expect(text()).toContain(LIKE_THE_CHAT)
    expect(text()).toContain('Open here: “Orders” (orders)')
    expect(text()).toContain(say.TO_STOP)
    expect(text()).not.toContain(NETWORK_WARNING)
  })

  it('opens with the keyboard on "Copy the prompt", and Enter copies the prompt for that diagram, whole', async () => {
    await open(facts())
    expect(inFocus()).toBe(say.COPY_PROMPT)
    await press(named(say.COPY_PROMPT))
    expect(clipboard).toEqual([connectPrompt(facts(), { id: 'orders', name: 'Orders' })])
    expect(clipboard[0]).toContain(`node "${SCRIPT}" add-shape orders`)
    expect(named(COPIED)).toBeDefined()
  })

  it('selects the prompt and says so on a page that has no clipboard, as one read from another computer', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    await open(facts())
    await press(named(say.COPY_PROMPT))
    expect(named(NOT_COPIED.selected)).toBeDefined()
    expect(window.getSelection()?.toString()).toBe(document.querySelector('.connect__prompt')?.textContent)
  })

  it('draws every folder from ~ on the screen, and says that Copy takes the full path', async () => {
    await open(facts())
    expect(text()).not.toContain(HOME)
    expect(document.querySelector('.connect__prompt')?.textContent).toContain('node "~/superglass/cli/bin.js" add-shape orders')
    expect(text()).toContain(say.FULL_PATH)
    expect(step('api').textContent).toContain('Every endpoint: ~/superglass/docs/api.md')
  })

  it.each(['Claude Code', 'Kiro', 'Codex', 'Another agent'])('gives %s four lines, each copied to the letter', async (name) => {
    await open(facts())
    await choose(name)
    const kind = ({ 'Claude Code': 'claude', Kiro: 'kiro', Codex: 'codex', 'Another agent': 'agents' } as const)[name] as AgentKind
    for (const row of connectSteps(facts(), kind)) {
      clipboard = []
      await press(step(row.id).querySelector<HTMLButtonElement>('button') ?? undefined)
      expect(clipboard, row.title).toEqual([row.line])
      expect(step(row.id).textContent, row.title).toContain(row.title)
    }
  })

  it('says who has not tried what on the tools of Claude Code, Kiro and Codex, and on no other row', async () => {
    await open(facts())
    for (const [name, untried] of [['Claude Code', true], ['Kiro', true], ['Codex', true], ['Another agent', false]] as const) {
      await choose(name)
      const sentence = `Nobody has run this with ${name} itself yet.`
      expect(step('tools').textContent?.includes(sentence), name).toBe(untried)
      expect(['skill', 'tools', 'command', 'api'].filter((id) => step(id).textContent?.includes('Nobody has run this')), name).toEqual(untried ? ['tools'] : [])
    }
  })

  it('holds no line to copy that opens the server to a network, and says so where it was opened', async () => {
    await open(facts({ reach: 'network' }))
    expect(text()).toContain(`Agents can connect. This app runs at ${ADDRESS}.`)
    expect(text()).toContain(NETWORK_WARNING)
    expect([...document.querySelectorAll('.k-copyline__text, .connect__prompt')].map((line) => line.textContent).join('\n')).not.toContain('--host')
  })

  it('says first that the command has not been built, where it has not', async () => {
    await open(facts({ command: { script: SCRIPT, built: false } }))
    expect(text()).toContain('The command has not been built: run npm run build in ~/superglass.')
    expect(text()).not.toContain(HOME)
  })

  it('holds no sentence about who spoke: the first cut cannot know', async () => {
    await open(facts())
    for (const words of ['last spoke', 'Last agent', 'Has it worked', 'connected']) expect(text()).not.toContain(words)
  })

  it('ends at its last part: no line under it says what Tab, Enter and Esc do', async () => {
    await open(facts())
    expect(dialog()).not.toBeNull()
    expect(document.querySelector('.k-dialog__foot')).toBeNull()
  })

  it('closes with Esc', async () => {
    await open(facts())
    act(() => void document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect(useUI.getState().dialog).toBeNull()
    expect(dialog()).toBeNull()
  })
})

describe('with a diagram that lives only in this browser', () => {
  it('says so, opens with the keyboard on the save, and the prompt asks for a new diagram', async () => {
    await open(facts({ open: [] }), null)
    expect(text()).toContain(say.BROWSER_ONLY)
    expect(inFocus()).toBe(say.SAVE)
    expect(text()).toContain('No diagram of the workspace is open')
    expect(text()).toContain(say.NEW_DIAGRAM)
  })

  it('after the save the keyboard is on "Copy the prompt" and the box holds the prompt for the new id', async () => {
    vi.spyOn(workspace, 'saveToWorkspace').mockImplementation(async () => {
      useRemote.setState({ documentId: 'orders-2' })
      return 'orders-2'
    })
    await open(facts({ open: [] }), null)
    await press(named(say.SAVE))
    expect(inFocus()).toBe(say.COPY_PROMPT)
    expect(text()).toContain('Open here: “Orders” (orders-2)')
    expect(document.querySelector('.connect__prompt')?.textContent).toContain('add-shape orders-2 --concept service')
    expect(text()).not.toContain(say.BROWSER_ONLY)
    // The server is asked which diagrams are open now.
    expect(connect.look).toHaveBeenCalledWith(false, true)
  })

  it('says why where the save failed, and keeps the keyboard on the save', async () => {
    vi.spyOn(workspace, 'saveToWorkspace').mockRejectedValue(new Error('The local Superglass server is not answering, so the diagram was not saved.'))
    await open(facts({ open: [] }), null)
    await press(named(say.SAVE))
    expect(text()).toContain('The local Superglass server is not answering, so the diagram was not saved.')
    expect(inFocus()).toBe(say.SAVE)
  })

  it("offers no save for a tutorial's practice drawing", async () => {
    useKeeping.setState({ browserCopy: 'practice' })
    await open(facts({ open: [] }), null)
    expect(named(say.SAVE)).toBeUndefined()
    expect(text()).toContain(say.PRACTICE)
    expect(inFocus()).toBe(say.COPY_PROMPT)
  })
})

describe('with no server behind the page', () => {
  it("says so in the Agent tab's own words, with the one command that starts it", async () => {
    await open(null, null)
    expect(text()).toContain(NO_SERVER)
    expect(text()).toContain(say.IN_THE_FOLDER)
    expect(text()).toContain(SERVE_COMMAND)
    expect(text()).toContain(say.KEPT_IN_BROWSER)
    expect(text()).not.toContain('Agents can connect')
  })

  it('opens with the keyboard on the copy of that command, which copies it', async () => {
    await open(null, null)
    expect(inFocus()).toBe(say.COPY_COMMAND)
    await press(named(say.COPY_COMMAND))
    expect(clipboard).toEqual([SERVE_COMMAND])
  })

  it('"Check again" asks for a server, and for the installation afresh', async () => {
    await open(null, null)
    await press(named(say.CHECK_AGAIN))
    expect(connect.look).toHaveBeenCalledWith(true, true)
  })

  it('shows the prompt, with the keyboard on its copy, as soon as a server is found', async () => {
    await open(null)
    act(() => useConnect.setState({ facts: facts() }))
    await settle()
    expect(text()).toContain('Agents can connect')
    expect(inFocus()).toBe(say.COPY_PROMPT)
  })
})
