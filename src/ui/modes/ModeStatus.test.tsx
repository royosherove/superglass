// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { installScreenStandIn } from '../../commands/screenStandIn'
import { useUI } from '../../store/uiStore'
import { ModeStatus, WHOLE_SCREEN } from './ModeStatus'
import { MODES } from './words'

/* The status bar's corner in the distraction-free build: what says how to leave the mode, for as long as it lasts. */

const BUILD_ONLY = MODES.buildOnly.command
const FULL_SCREEN = MODES.fullScreen.command
let host: HTMLDivElement
let root: Root
let ran = 0
let ranFullScreen = 0
const screen = installScreenStandIn()
const browserChangesScreen = (element: Element | null) => act(() => screen.change(element))
const words = () => [...host.querySelectorAll('button .k-btn__label')].map((label) => label.textContent)

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ran = 0
  ranFullScreen = 0
  screen.reset()
  registerCommands([
    { id: BUILD_ONLY, title: MODES.buildOnly.title, group: 'View', keys: ['Shift+Mod+\\'], run: () => void ran++ },
    { id: FULL_SCREEN, title: MODES.fullScreen.title, group: 'View', keys: ['Alt+Enter'], run: () => void ranFullScreen++ },
  ])
  useUI.setState({ buildOnly: false })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ModeStatus />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  unregisterCommands([BUILD_ONLY, FULL_SCREEN])
  useUI.setState({ buildOnly: false })
})

describe('the status bar’s corner in the distraction-free build', () => {
  it('is not there while the mode is off', () => {
    expect(host.textContent).toBe('')
  })

  it('names the mode and has one button, "Bring the windows back", with the key cap of the mode’s key', () => {
    act(() => useUI.setState({ buildOnly: true }))
    expect(host.querySelector('.modes-status__name')?.textContent).toBe('Distraction-free build')
    const buttons = host.querySelectorAll('button')
    expect(buttons).toHaveLength(1)
    expect(buttons[0].querySelector('.k-btn__label')?.textContent).toBe('Bring the windows back')
    expect([...buttons[0].querySelectorAll('.k-kbd__key')].map((key) => key.textContent).at(-1)).toBe('\\')
    expect(buttons[0].querySelectorAll('.k-kbd__key').length).toBe(3)
  })

  it('runs the mode’s command at a press: the one way out is the command, by the key or by this button', () => {
    act(() => useUI.setState({ buildOnly: true }))
    act(() => host.querySelector('button')!.click())
    expect(ran).toBe(1)
  })

  it('goes with the mode', () => {
    act(() => useUI.setState({ buildOnly: true }))
    act(() => useUI.setState({ buildOnly: false }))
    expect(host.querySelector('button')).toBeNull()
  })

  it('has one button more while the page has the whole screen: "Leave full screen" with its key caps, before the one that leaves the mode', () => {
    act(() => useUI.setState({ buildOnly: true }))
    expect(words()).toEqual(['Bring the windows back'])
    browserChangesScreen(document.documentElement)
    expect(words()).toEqual(['Leave full screen', 'Bring the windows back'])
    const leave = host.querySelector<HTMLButtonElement>(`button[data-command="${FULL_SCREEN}"]`)!
    expect([...leave.querySelectorAll('.k-kbd__key')]).toHaveLength(2)
    expect(host.querySelector('.modes-status')!.hasAttribute(WHOLE_SCREEN)).toBe(true)
    act(() => leave.click())
    expect(ranFullScreen).toBe(1)
    expect(ran).toBe(0)
    // The browser's own way out is followed: the corner is as it was.
    browserChangesScreen(null)
    expect(words()).toEqual(['Bring the windows back'])
    expect(host.querySelector('.modes-status')!.hasAttribute(WHOLE_SCREEN)).toBe(false)
  })

  it('says nothing of the whole screen while the mode is off: the top bar has the lit button then', () => {
    browserChangesScreen(document.documentElement)
    expect(host.textContent).toBe('')
  })
})
