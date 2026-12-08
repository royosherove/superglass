// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../../commands/defs'
import { resetApp } from '../../../commands/defs/testkit'
import { getCommand } from '../../../commands/registry'
import { phasesFixture } from '../../../model/phasesFixture'
import { useUI } from '../../../store/uiStore'
import { PhaseBar } from '../../phases/PhaseBar'
import { usePhaseBar } from '../../phases/store'
import { putWindowAway, showWindow, usePhasesWindow } from '../../phases/windowKept'
import { ViewTabs } from '../ViewTabs'
import './index'

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../../scene/interaction', async () => (await import('../../../commands/defs/standIns')).interactionStandIn())

/* What the view "Phases" adds to the phases' window and to the shell: "Present" in the window, the open tab's press, the card that takes no room. */

let host: HTMLDivElement
let root: Root

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ appMode: 'factory' })
  registerAllCommands()
})

function start(drawing = phasesFixture()): void {
  resetApp(drawing)
  useUI.setState({ appMode: 'factory', factoryView: 'phases', phaseAt: null, showUI: true, toasts: [] })
  usePhaseBar.setState({ card: null, renaming: null, removing: null, keyboard: null })
  showWindow()
}

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the view “Phases” and the phases’ window', () => {
  it('offers “Present” in the window with its key from two phases on, read from the command, and not with one phase', () => {
    start()
    act(() => root.render(<PhaseBar />))
    const present = host.querySelector<HTMLElement>('[data-testid="phase-bar"] .ph-row--quiet .ph-present')!
    expect(present.querySelector('button')?.textContent).toBe(getCommand('factory.present')!.title)
    expect(present.querySelector('button')?.dataset.command).toBe('factory.present')
    expect(present.querySelector('kbd, .k-kbd')).not.toBeNull()
    const one = phasesFixture()
    one.phases = one.phases!.slice(0, 1)
    start(one)
    act(() => root.render(<PhaseBar />))
    expect(host.querySelector('.ph-present')).toBeNull()
  })

  it('a press on the open tab “Phases” shows a window that was put away; a press on another tab opens that view and shows nothing', () => {
    start()
    putWindowAway()
    act(() => root.render(<ViewTabs />))
    const tab = (name: string) => [...host.querySelectorAll<HTMLElement>('[role="tab"]')].find((one) => one.textContent === name)!
    act(() => tab('Build').click())
    expect(useUI.getState().factoryView).toBe('build')
    act(() => tab('Build').click())
    expect(usePhasesWindow.getState().away).toBe(true)
    act(() => tab('Phases').click())
    expect(useUI.getState().factoryView).toBe('phases')
    expect(usePhasesWindow.getState().away).toBe(true)
    act(() => tab('Phases').click())
    expect(usePhasesWindow.getState().away).toBe(false)
  })

  it('the view’s card has no box while it holds no card and no chip: the sheet’s one rule', () => {
    const sheet = readFileSync('src/ui/factory/phases/phasesView.css', 'utf8')
    const at = sheet.indexOf(".factory-card.factory-card[data-view='phases']:not(:has(.phv-card)) {")
    expect(at).toBeGreaterThan(-1)
    expect(sheet.slice(at, sheet.indexOf('}', at))).toContain('display: contents')
  })
})
