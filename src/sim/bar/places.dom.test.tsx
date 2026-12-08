// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { flowCommands } from '../../commands/defs/flow'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ConnectDialog } from '../../ui/connect/ConnectDialog'
import { useConnect } from '../../ui/connect/store'
import { StatusBar } from '../../ui/StatusBar'
import { publishFeedCounters, receiveFeedMessage, resetLiveFeed, stopLiveEvents, useLiveFeed } from '../liveFeed'
import { docOf } from '../testkit'
import { LIVE_ARRIVING_MS } from './feedText'

/**
 * Where live events are said outside the flow bar, as the app draws them: the fact at the head of the status
 * bar's facts in both interfaces, and the part "Live events" of the dialog "Connect your own agent".
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

function draw(what: ReactNode): void {
  act(() => root.render(what))
}

const settle = async (): Promise<void> => {
  await act(async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve()
  })
}

beforeEach(() => {
  resetLiveFeed()
  useUI.setState({ appMode: 'factory', dialog: null })
  useDoc.getState().setDocument(docOf([{ id: 'a', label: 'Planner' }, { id: 'b', x: 240, label: 'Orders' }], [{ id: 'ab', source: 'a', target: 'b' }]))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  resetLiveFeed()
  useUI.setState({ dialog: null })
})

describe('the status bar', () => {
  const facts = (): string[] => [...host.querySelectorAll('.chrome-status__facts > *')].map((fact) => fact.textContent ?? '')
  const liveFact = (): string | null => host.querySelector('[data-testid="live-fact"]')?.textContent ?? null

  it.each(['factory', 'basic'] as const)('in %s says from whom live events arrive and how many were shown, first of its facts', (appMode) => {
    useUI.setState({ appMode })
    draw(<StatusBar />)
    expect(liveFact()).toBeNull()
    act(() => {
      receiveFeedMessage([{ from: 'Planner', to: 'Orders' }], 'cli')
    })
    expect(facts()[0]).toBe('Live events: the command line, 1 shown')
    act(() => {
      receiveFeedMessage([{ node: 'Nobody' }], 'mcp')
      // The counts reach the interface a few times a second: here they are brought up to date at once.
      publishFeedCounters()
    })
    expect(liveFact()).toBe('Live events: an agent, 1 shown, 1 ignored')
  })

  it('says that live events are stopped for as long as they are', () => {
    draw(<StatusBar />)
    act(() => stopLiveEvents(true))
    expect(liveFact()).toBe('Live events: stopped')
    expect(host.querySelector('[data-testid="live-fact"]')?.getAttribute('data-state')).toBe('stopped')
    act(() => stopLiveEvents(false))
    expect(liveFact()).toBeNull()
  })

  it('says nothing of live events once none has come for five seconds', async () => {
    draw(<StatusBar />)
    act(() => {
      receiveFeedMessage([{ from: 'Planner', to: 'Orders' }], 'cli')
    })
    expect(liveFact()).not.toBeNull()
    const real = Date.now
    try {
      const later = real() + LIVE_ARRIVING_MS + 100
      Date.now = () => later
      // Any draw of the bar after that moment reads the clock again.
      draw(<StatusBar key="again" />)
      expect(liveFact()).toBeNull()
    } finally {
      Date.now = real
    }
  })
})

describe('the hint of "Connect a live feed" in the list of commands, in AI factory', () => {
  const hint = (): string | undefined => {
    const said = flowCommands().find((command) => command.id === 'flow.liveFeed')?.meta?.hint
    return typeof said === 'function' ? said() : said
  }

  it('says from whom events arrive through the app, where it said that the feed is off', () => {
    expect(hint()).toBe('Real events light the drawing. The feed is off')
    receiveFeedMessage([{ from: 'Planner', to: 'Orders' }], 'cli')
    expect(hint()).toBe('Real events light the drawing. Live events: the command line')
    stopLiveEvents(true)
    expect(hint()).toBe('Real events light the drawing. Live events: stopped')
  })

  it('says what the bar says while a WebSocket is on as well, never "The feed is on" beside "Live events: stopped"', () => {
    useLiveFeed.setState({ state: 'open' })
    receiveFeedMessage([{ from: 'Planner', to: 'Orders' }], 'cli')
    expect(hint()).toBe('Real events light the drawing. Live events: the command line. Again: turns the WebSocket feed off')
    stopLiveEvents(true)
    expect(hint()).toBe('Real events light the drawing. Live events: stopped. Again: turns the WebSocket feed off')
  })
})

describe('the dialog "Connect your own agent"', () => {
  it('has the part "Live events", which is the panel, without a name of its own and without taking the keyboard', async () => {
    useConnect.setState({ part: 'live', known: true, facts: null })
    useUI.setState({ dialog: 'connect' })
    draw(<ConnectDialog />)
    await settle()
    const tabs = [...document.querySelectorAll('[role="tab"]')].map((tab) => [tab.textContent, tab.getAttribute('aria-selected')])
    expect(tabs).toEqual([
      ['Connect an agent', 'false'],
      ['Live events', 'true'],
    ])
    const dialog = document.querySelector('.k-dialog')!
    expect(dialog.querySelector('.livefeed')).not.toBeNull()
    expect(dialog.textContent).toContain('Events you send light the shapes and the connector they name.')
    expect(dialog.textContent).toContain('Show live events')
    expect(dialog.querySelector('.livefeed h2')).toBeNull()
    expect(dialog.querySelector('.livefeed [data-autofocus]')).toBeNull()
  })
})
