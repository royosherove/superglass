// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands, unregisterCommands } from '../../../../commands/registry'
import { useUI } from '../../../../store/uiStore'
import { registerFactoryView } from '../../slots'
import { registerPlayInHand } from '../../whatIfActions'
import { findings } from '../reading'
import type { WorthALook } from '../reading'
import { Findings, WHAT_TO_TRY } from './Findings'
import { waitForCard } from '../../viewsTestkit'

// `needsCard` is gone from the table of views: the fifth view is in the first paint, as the
// four are. This file holds "What to try" coming and going with the
// fifth view's tab, so it makes the view wait for its card itself.
waitForCard('bottleneck')

/*
 * The button "What to try" on a row of "Worth a look" (ai-factory-toc.md, T6.2 and row 22 of T10):
 * a finding that names the thing to try that answers it carries the button, which hands that thing
 * to Bottleneck through the shell and opens the view. The rows are given here as the shared findings will say
 * them; the registry, the views' table and the shell's hand-over are the real ones.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../reading', async (original) => ({ ...(await original<typeof import('../reading')>()), findings: vi.fn(() => []) }))

const SECOND_LINE: WorthALook = {
  id: 'secondLine:coder',
  code: 'secondLine',
  level: 'hint',
  say: 'A second line grows at Coding agents: 188 in line at the end.',
  play: 'startLess',
}
const STILL_OPEN: WorthALook = { id: 'stillOpen', code: 'stillOpen', level: 'warn', say: '596 pull requests are still open at the end.' }
const HAS_ROOM: WorthALook = { id: 'hasRoom:merge', code: 'hasRoom', level: 'hint', say: 'Merge queue has room: busy 13% of the time.', play: 'spendLess' }

let host: HTMLDivElement
let root: Root
let undo: Array<() => void> = []
let opened: string[] = []

const rows = () => [...host.querySelectorAll<HTMLElement>('[data-testid="observe-findings"] > li')]
const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('[data-testid="observe-what-to-try"] button')]
const draw = () => act(() => root.render(<Findings all={false} onAll={() => {}} />))
/** Bottleneck has its tab: it has registered a card. */
const withTab = () => act(() => void undo.push(registerFactoryView('bottleneck', { part: 'load', needsRun: true, Card: () => null })))

beforeEach(() => {
  undo = []
  opened = []
  useUI.setState({ appMode: 'factory', factoryView: 'observe' })
  vi.mocked(findings).mockReturnValue([STILL_OPEN, SECOND_LINE, HAS_ROOM])
  // The command that opens the view, by the id the views' table gives it: here it notes that it ran.
  registerCommands([{ id: 'factory.view.bottleneck', title: 'Go to Bottleneck', group: 'Factory', run: () => void opened.push('factory.view.bottleneck') }])
  undo.push(() => unregisterCommands(['factory.view.bottleneck']))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  for (const take of undo.splice(0).reverse()) take()
})

describe('"What to try" on a finding that names a thing to try', () => {
  it('is not there while Bottleneck has no tab: no button leads to a view that is not there', () => {
    undo.push(registerFactoryView('bottleneck', { part: 'load', needsRun: true }))
    draw()
    expect(rows()).toHaveLength(3)
    expect(buttons()).toHaveLength(0)
    expect(host.textContent).not.toContain(WHAT_TO_TRY)
  })

  it('stands on each row whose finding names one, and on no other, once the view is on the strip; it comes and goes with the tab', () => {
    draw()
    expect(buttons()).toHaveLength(0)
    withTab()
    expect(WHAT_TO_TRY).toBe('What to try')
    expect(buttons().map((button) => button.textContent)).toEqual(['What to try', 'What to try'])
    const carrying = rows().filter((row) => row.querySelector('[data-testid="observe-what-to-try"]'))
    expect(carrying.map((row) => row.dataset.code)).toEqual(['secondLine', 'hasRoom'])
    expect([...host.querySelectorAll<HTMLElement>('[data-testid="observe-what-to-try"]')].map((el) => el.dataset.play)).toEqual(['startLess', 'spendLess'])
    // Two buttons with the same words are told apart by the sentence each answers.
    expect(buttons().map((button) => button.getAttribute('aria-label'))).toEqual([`What to try: ${SECOND_LINE.say}`, `What to try: ${HAS_ROOM.say}`])
    // The card is taken back: the buttons go with the tab.
    act(() => undo.pop()?.())
    expect(buttons()).toHaveLength(0)
  })

  it('hands the thing to try to Bottleneck through the shell, then opens the view by its command', () => {
    const taken: string[] = []
    undo.push(registerPlayInHand((play) => void taken.push(`${play} (opened: ${opened.length})`)))
    withTab()
    draw()
    act(() => buttons()[1].click())
    // In hand first, so the view opens on it.
    expect(taken).toEqual(['spendLess (opened: 0)'])
    expect(opened).toEqual(['factory.view.bottleneck'])
    act(() => buttons()[0].click())
    expect(taken).toEqual(['spendLess (opened: 0)', 'startLess (opened: 1)'])
    expect(opened).toHaveLength(2)
  })

  it('opens the view all the same while nothing takes the thing to try', () => {
    withTab()
    draw()
    act(() => buttons()[0].click())
    expect(opened).toEqual(['factory.view.bottleneck'])
  })

  it('keeps the sentence whole in a small window on a row that carries the button, as on one that brings a fix', () => {
    // This DOM has no media queries of its own: here every one matches, as in a window under 1400 by 800.
    const before = Object.getOwnPropertyDescriptor(window, 'matchMedia')
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }),
    })
    try {
      withTab()
      draw()
      const cut = rows().map((row) => row.querySelector('.observe-panel__finding-say')?.classList.contains('is-cut'))
      expect(cut).toEqual([true, false, false])
    } finally {
      if (before) Object.defineProperty(window, 'matchMedia', before)
      else delete (window as { matchMedia?: unknown }).matchMedia
    }
  })
})
