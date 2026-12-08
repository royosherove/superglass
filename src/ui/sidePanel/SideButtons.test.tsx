// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { viewCommands } from '../../commands/defs/view'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { freshSession, useUI } from '../../store/uiStore'
import { HideSideButton, ShowSideButton } from './SideButtons'
import { SIDE_PANEL } from './words'

/* The two buttons that hide the side panel and bring it back: what each is called, its key, and when it is there. */

let host: HTMLDivElement
let root: Root
const button = (which: 'hide' | 'show') => host.querySelector<HTMLButtonElement>(`[data-side-panel="${which}"] button`)
const press = (which: 'hide' | 'show') => act(() => button(which)!.click())

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  registerCommands(viewCommands().filter((command) => command.id === SIDE_PANEL.command))
  useUI.setState({ ...freshSession(), appMode: 'factory', factoryView: 'build', exporting: false })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  // As the app has them: the one in the panel's head for as long as the panel is drawn, the other on the stage.
  act(() => root.render(<><HideSideButton /><ShowSideButton /></>))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  unregisterCommands([SIDE_PANEL.command])
})

describe('the button at the end of the side panel’s tabs', () => {
  it('is called "Hide side panel" and names the command’s key', () => {
    expect(button('hide')?.getAttribute('aria-label')).toBe('Hide side panel')
    expect(button('hide')?.getAttribute('aria-keyshortcuts')).toBe('Alt+\\')
    expect(button('hide')?.dataset.command).toBe('view.panel.side')
  })

  it('puts the panel away at one press', () => {
    press('hide')
    expect([useUI.getState().panels, useUI.getState().sidePanel]).toEqual([{ layers: false, inspector: false }, 'design'])
  })
})

describe('the button at the window’s right edge', () => {
  it('is not there while the panel is', () => {
    expect(button('show')).toBeNull()
  })

  it('stands there once the panel is away, called "Show side panel", as a bar of the stage, with the key', () => {
    press('hide')
    expect(button('show')?.getAttribute('aria-label')).toBe('Show side panel')
    expect(button('show')?.getAttribute('aria-keyshortcuts')).toBe('Alt+\\')
    expect(host.querySelector('[data-side-panel="show"]')?.hasAttribute('data-stage-bar')).toBe(true)
  })

  it('brings the panel back as it was at one press, and goes', () => {
    act(() => useUI.setState({ panels: { layers: true, inspector: false }, sidePanel: 'agent' }))
    press('hide')
    press('show')
    expect([useUI.getState().panels, useUI.getState().sidePanel]).toEqual([{ layers: true, inspector: false }, 'agent'])
    expect(button('show')).toBeNull()
  })

  it.each<[string, Partial<ReturnType<typeof useUI.getState>>]>([
    ['presenting', { presenting: true }],
    ['a picture is made', { exporting: true }],
    ['the interface is hidden', { showUI: false }],
  ])('is not there while %s', (_, state) => {
    press('hide')
    act(() => useUI.setState(state))
    expect(button('show')).toBeNull()
  })

  it('comes and goes with what else brings the panel: the chat asked for, the button is gone', () => {
    press('hide')
    act(() => useUI.getState().setSidePanel('agent'))
    expect(button('show')).toBeNull()
  })
})
