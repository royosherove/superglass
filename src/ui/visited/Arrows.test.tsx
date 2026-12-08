// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { toasts, ui } from '../../commands/defs/testkit'
import { getCommand, shortcutLabel, unregisterCommands } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { VisitedArrows } from './Arrows'
import { VISITED } from './commands'
import { aTaskLater, freshPage, visitByHand } from './testkit'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('.visited-arrows button')]
const read = () => buttons().map((button) => ({ says: button.getAttribute('aria-label'), greyed: button.getAttribute('aria-disabled') === 'true', disabled: button.disabled }))
/** A person's visit, drawn. */
const visit = (ids: string[]) => act(() => visitByHand(ids))

beforeEach(() => {
  freshPage()
  registerAllCommands()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<VisitedArrows />))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the two arrows', () => {
  it('are one group named “Places you visited”, each button by its command', () => {
    const group = host.querySelector('.visited-arrows')!
    expect([group.getAttribute('role'), group.getAttribute('aria-label')]).toEqual(['group', 'Places you visited'])
    expect(buttons().map((button) => button.dataset.command)).toEqual([VISITED.back, VISITED.forward])
  })

  it('on a page loaded anew both are greyed for a person, not disabled for the browser, and each says why after its name', () => {
    expect(read()).toEqual([
      { says: 'Go back. Nowhere to go back to yet', greyed: true, disabled: false },
      { says: 'Go forward. Nothing to go forward to until you go back', greyed: true, disabled: false },
    ])
  })

  it('follow a visit, which is taken a task after the selection changed: lit, an arrow says where it goes, with its key', async () => {
    await visit(['a'])
    await visit(['b'])
    expect(read()[0]).toEqual({ says: 'Go back to “Client”', greyed: false, disabled: false })
    expect(buttons()[0].getAttribute('aria-keyshortcuts')).not.toBeNull()
    expect(shortcutLabel(VISITED.back)).not.toBe('')
  })

  it('a press on a lit arrow goes there; a press on a greyed one says the reason once and does nothing else', async () => {
    await visit(['a'])
    await visit(['b'])
    act(() => buttons()[0].click())
    expect(ui().selection.nodeIds).toEqual(['a'])
    expect(read().map((arrow) => arrow.says)).toEqual(['Go back. This is the first place you visited', 'Go forward to “Route”'])
    act(() => buttons()[0].click())
    expect(ui().selection.nodeIds).toEqual(['a'])
    expect(toasts()).toEqual(['This is the first place you visited.'])
  })

  it('off the place the lit arrow says the place itself, though the command neither turned on nor off', async () => {
    await visit(['a'])
    await visit(['b'])
    act(() => useUI.getState().clearSelection())
    expect(read()[0]).toEqual({ says: 'Go back to “Route”', greyed: false, disabled: false })
  })

  it('say the name an item has NOW', async () => {
    await visit(['a'])
    await visit(['b'])
    act(() => useDoc.getState().updateNode('a', { label: 'Webhook' }))
    await act(aTaskLater)
    expect(read()[0].says).toBe('Go back to “Webhook”')
  })

  it('where no command is registered the pair is there, greyed, and a press does nothing', async () => {
    act(() => unregisterCommands([VISITED.back, VISITED.forward]))
    expect(getCommand(VISITED.back)).toBeUndefined()
    expect(read().map((arrow) => [arrow.says, arrow.greyed])).toEqual([
      ['Go back', true],
      ['Go forward', true],
    ])
    act(() => buttons()[0].click())
    expect(toasts()).toEqual([])
  })
})
