// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, registerCommands, shortcutLabel, unregisterCommands } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import { AppMenus } from '../chrome/AppMenus'
import { MODES } from './words'

/*
 * The key of the menu bar (the chrome's one command, src/ui/chrome/AppMenus.tsx) in the distraction-free build:
 * the bar it opens is off the screen there, so the command is greyed and says how to get the bar back.
 */

const BUILD_ONLY = MODES.buildOnly.command
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  registerCommands([{ id: BUILD_ONLY, title: MODES.buildOnly.title, group: 'View', keys: ['Shift+Mod+\\'], run: () => {} }])
  useUI.setState({ appMode: 'factory', showUI: true, buildOnly: false })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<AppMenus />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  unregisterCommands([BUILD_ONLY, 'help.menuBar'])
  useUI.setState({ showUI: true, buildOnly: false })
})

describe('"Open the menu bar" where the top bar is not on the screen', () => {
  it('runs while the top bar is there', () => {
    expect(isEnabled(getCommand('help.menuBar')!)).toBe(true)
    expect(commandUnavailable('help.menuBar')).toBeUndefined()
  })

  it('is greyed in the distraction-free build and says which key brings the bar back', () => {
    useUI.setState({ buildOnly: true })
    expect(isEnabled(getCommand('help.menuBar')!)).toBe(false)
    expect(commandUnavailable('help.menuBar')).toBe(`${shortcutLabel(BUILD_ONLY)} leaves the distraction-free build first`)
  })

  it('is greyed while the interface is hidden, as it always was, with nothing said of the mode', () => {
    useUI.setState({ showUI: false })
    expect(isEnabled(getCommand('help.menuBar')!)).toBe(false)
    expect(commandUnavailable('help.menuBar')).toBeUndefined()
  })
})
