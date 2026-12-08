// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { ui } from '../../commands/defs/testkit'
import { bridge } from '../../scene/bridge'
import { useUI } from '../../store/uiStore'
import { VISITED } from './commands'
import { VisitedCorner } from './Corner'
import { freshPage, visitByHand } from './testkit'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

const corner = () => host.querySelector('.visited-corner')
const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('.visited-corner button')]

beforeEach(() => {
  freshPage()
  // Basic brings a shape into view by the stage's own camera: with no stage here, nothing is moved.
  bridge.store = null
  registerAllCommands()
  act(() => useUI.getState().setAppMode('basic'))
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<VisitedCorner />))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe("Basic's two arrows", () => {
  it('are one bar named “Places you visited” with the two buttons, each by its command, and wear the pair’s look', () => {
    expect([corner()?.getAttribute('role'), corner()?.getAttribute('aria-label'), corner()?.classList.contains('visited-arrows')]).toEqual(['toolbar', 'Places you visited', true])
    expect(buttons().map((button) => button.dataset.command)).toEqual([VISITED.back, VISITED.forward])
  })

  it('go back and forward as the strip’s pair does', async () => {
    await act(() => visitByHand(['a']))
    await act(() => visitByHand(['b']))
    expect(buttons().map((button) => button.getAttribute('aria-label'))).toEqual(['Go back to “Client”', 'Go forward. Nothing to go forward to until you go back'])
    act(() => buttons()[0].click())
    expect(ui().selection.nodeIds).toEqual(['a'])
  })

  it('are not drawn in AI factory, whose pair stands in the strip of views', () => {
    act(() => useUI.getState().setAppMode('factory'))
    expect(corner()).toBeNull()
  })

  it.each([{ showUI: false }, { exporting: true }])('go with the rest of the interface (%o)', (away) => {
    act(() => useUI.setState(away))
    expect(corner()).toBeNull()
  })
})
