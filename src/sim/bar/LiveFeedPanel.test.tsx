// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The panel is driven here, not the network: connecting is only watched.
const connectSocket = vi.hoisted(() => vi.fn())
vi.mock('../liveFeed', async (original) => ({
  ...(await original<typeof import('../liveFeed')>()),
  connectLiveFeed: connectSocket,
}))

// What the server says of itself is the test's to say; the door to the workspace is only watched.
const look = vi.hoisted(() => vi.fn())
vi.mock('../../ui/connect/store', async () => {
  const { create } = await import('zustand')
  const useConnect = create<{ facts: unknown; known: boolean }>()(() => ({ facts: null, known: true }))
  return { useConnect, connect: { look } }
})
const saveToWorkspace = vi.hoisted(() => vi.fn(() => Promise.resolve('line')))
vi.mock('../../ui/agent/workspace', () => ({ saveToWorkspace }))

import { NO_SERVER } from '../../api/connect'
import type { ConnectFacts } from '../../api/connect'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useConnect } from '../../ui/connect/store'
import { HANDLE } from '../handle'
import { DEFAULT_FEED_URL, receiveFeedMessage, resetLiveFeed, useLiveFeed } from '../liveFeed'
import { docOf } from '../testkit'
import { LiveFeedPanel } from './LiveFeedPanel'

const FACTS: ConnectFacts = {
  address: 'http://127.0.0.1:4317',
  reach: 'this-computer',
  workspace: '/home/someone/diagrams',
  home: '/home/someone',
  command: { script: '/opt/superglass/cli/bin.js', built: true },
  entry: { mcpServers: { superglass: { command: 'node', args: ['/opt/superglass/cli/bin.js', 'mcp'] } } },
  skill: { folder: '/opt/superglass/skills/superglass' },
  open: [],
  live: true,
}

let host: HTMLDivElement
let root: Root

function show(panel = <LiveFeedPanel popover />): void {
  act(() => root.render(panel))
}

const words = (): string => host.textContent ?? ''
const addressField = (): HTMLInputElement => host.querySelector<HTMLInputElement>('input[type="text"]')!
const button = (name: string): HTMLButtonElement | undefined => [...host.querySelectorAll('button')].find((one) => one.textContent === name || one.getAttribute('aria-label') === name)

/** Presses Enter in the address field and returns the event, so a test can ask what became of it. */
function pressEnter(init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init })
  act(() => {
    addressField().dispatchEvent(event)
  })
  return event
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  connectSocket.mockClear()
  look.mockClear()
  saveToWorkspace.mockClear()
  resetLiveFeed()
  useUI.setState({ appMode: 'basic' })
  useConnect.setState({ facts: null, known: true })
  useRemote.setState({ documentId: null })
  useDoc.getState().setDocument(docOf([{ id: 'a', label: 'Planner' }, { id: 'b', x: 240, label: 'Orders' }], [{ id: 'ab', source: 'a', target: 'b' }]))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  show()
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  resetLiveFeed()
})

describe('Enter in the WebSocket address field', () => {
  it('connects to the address in the field', () => {
    const event = pressEnter()
    expect(connectSocket).toHaveBeenCalledTimes(1)
    expect(connectSocket).toHaveBeenCalledWith(DEFAULT_FEED_URL)
    expect(event.defaultPrevented).toBe(true)
  })

  it('is left to an input method that is putting a word together: the address is not typed yet', () => {
    const event = pressEnter({ isComposing: true })
    expect(connectSocket).not.toHaveBeenCalled()
    // The press is the input method's: it must reach it untouched.
    expect(event.defaultPrevented).toBe(false)
  })

  it('leaves the field able to hold the keyboard while the WebSocket is on, so that Escape still reaches the popover', () => {
    act(() => useLiveFeed.setState({ state: 'open' }))
    expect(addressField().disabled).toBe(false)
    expect(addressField().readOnly).toBe(true)
    expect(button('Disconnect')).toBeDefined()
    // Enter there connects nothing a second time.
    pressEnter()
    expect(connectSocket).not.toHaveBeenCalled()
  })
})

describe('the panel, one component in both places and both interfaces', () => {
  it('says what an event does in the interface that is up, and speaks of packets in Basic alone', () => {
    expect(words()).toContain('Events you send travel the diagram as packets, whether or not the data flow is playing.')
    expect(words()).toContain('Add "count" for more packets, "color" to tint them.')
    act(() => useUI.setState({ appMode: 'factory' }))
    expect(words()).toContain('Events you send light the shapes and the connector they name.')
    expect(words()).not.toContain('packets')
  })

  it('says its name and takes the keyboard in the flow bar\'s popover alone', () => {
    expect(host.querySelector('h2')?.textContent).toBe('Live events')
    expect(addressField().hasAttribute('data-autofocus')).toBe(true)
    show(<LiveFeedPanel />)
    expect(host.querySelector('h2')).toBeNull()
    expect(addressField().hasAttribute('data-autofocus')).toBe(false)
  })

  it('gives the line to copy for the console with the handle that the declaration writes', () => {
    expect([...host.querySelectorAll('code')].map((line) => line.textContent)).toContain(`window.${HANDLE}.flow.emit({ from: "Planner", to: "Orders" })`)
  })

  it('says that events arrive and from whom, with the counts, while no WebSocket is on', () => {
    expect(host.querySelector('[role="status"]')?.textContent).toBe('No live events are arriving.')
    act(() => {
      receiveFeedMessage([{ from: 'Planner', to: 'Orders' }, { node: 'Nobody' }], 'cli')
    })
    expect(host.querySelector('[role="status"]')?.textContent).toBe(
      'Live events arrive through this app, from the command line.1 message received, 1 event shown, 1 ignored (latest: No shape is called "Nobody".)',
    )
  })

  it('has a switch that stops live events and shows them again', () => {
    const stop = host.querySelector<HTMLInputElement>('input[role="switch"]')!
    expect(stop.closest('label')?.textContent).toBe('Show live events')
    expect(stop.checked).toBe(true)
    act(() => stop.click())
    expect(useLiveFeed.getState().stopped).toBe(true)
    expect(host.querySelector('[role="status"]')?.textContent).toBe('Live events are stopped.')
    act(() => stop.click())
    expect(useLiveFeed.getState().stopped).toBe(false)
  })

  it('says after a reload that the WebSocket was on, under its address', () => {
    act(() => useLiveFeed.setState({ wasOn: true }))
    expect(words()).toContain(`The feed at ${useLiveFeed.getState().url} was on before this page was loaded again.`)
  })
})

describe('the first way in, through this app', () => {
  it('asks once for the server as the panel opens', () => {
    expect(look).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('says nothing before it knows whether a server answers', () => {
    act(() => useConnect.setState({ known: false }))
    expect(words()).not.toContain(`${NO_SERVER}.`)
    expect(words()).not.toContain('Through this app')
  })

  it('with no server: says so, and gives no command', () => {
    expect(words()).toContain('The local Superglass server is not running.')
    expect(words()).not.toContain('--server')
  })

  it('with a diagram that lives in the browser: says events cannot reach it, with the door to the workspace', async () => {
    act(() => useConnect.setState({ facts: FACTS }))
    expect(words()).toContain('This diagram lives only in this browser: events sent through the app cannot reach it.')
    expect(words()).not.toContain('--server')
    await act(async () => button('Save to the workspace')!.click())
    expect(saveToWorkspace).toHaveBeenCalledOnce()
  })

  it('with a workspace diagram open: nothing to connect, the command to copy and what to tell an agent', () => {
    act(() => {
      useConnect.setState({ facts: FACTS })
      useRemote.setState({ documentId: 'ticket-line' })
    })
    expect(words()).toContain('Through this app: an agent or a script on this computer sends events to http://127.0.0.1:4317. Nothing to connect.')
    expect(words()).toContain(`echo '{ "from": "Planner", "to": "Orders" }' | node "/opt/superglass/cli/bin.js" live ticket-line --server http://127.0.0.1:4317`)
    expect(button('Copy this command')).toBeDefined()
    expect(button('Copy what to tell your agent')).toBeDefined()
  })

  it('draws the command with the home folder as ~, for an audience reads the screen, and copies the whole path', async () => {
    const copied: string[] = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (line: string) => Promise.resolve(void copied.push(line)) } })
    act(() => {
      useConnect.setState({ facts: { ...FACTS, command: { script: '/home/someone/superglass/cli/bin.js', built: true } } })
      useRemote.setState({ documentId: 'ticket-line' })
    })
    expect(words()).toContain(`echo '{ "from": "Planner", "to": "Orders" }' | node "~/superglass/cli/bin.js" live ticket-line --server http://127.0.0.1:4317`)
    expect(words()).not.toContain('/home/someone')
    await act(async () => button('Copy this command')!.click())
    expect(copied).toEqual([`echo '{ "from": "Planner", "to": "Orders" }' | node "/home/someone/superglass/cli/bin.js" live ticket-line --server http://127.0.0.1:4317`])
  })
})
