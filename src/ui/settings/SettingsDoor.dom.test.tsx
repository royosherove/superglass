// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { splitDefs } from '../../commands/meta'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { OPEN_SETTINGS, settingsCommands } from './commands'
import { askedPart, forgetAskedPart } from './openAt'
import { POINTER_PART } from './parts'
import { SettingsDoor } from './SettingsDoor'

/** The button that leads to Settings from the shortcuts sheet: its words, the key of Settings, and that a press opens Settings at the part of the mouse. */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }

beforeEach(() => {
  registerCommands(splitDefs(settingsCommands()))
  page = placeInPage()
  act(() => page.root.render(<SettingsDoor />))
})

afterEach(() => {
  takeOutOfPage(page)
  unregisterCommands([OPEN_SETTINGS])
  useUI.getState().openDialog(null)
  forgetAskedPart()
})

describe('the button "Change these in Settings"', () => {
  const button = () => page.host.querySelector('button')!

  it('says where it leads and shows the key of the command that opens Settings', () => {
    expect(button().textContent).toContain('Change these in Settings')
    expect(button().getAttribute('aria-keyshortcuts')).not.toBeNull()
    expect(button().querySelector('kbd, .k-kbd')).not.toBeNull()
  })

  it('pressed over the shortcuts sheet, it opens Settings in the sheet’s place, asked to open at the part of the mouse', () => {
    useUI.getState().openDialog('shortcuts')
    act(() => button().click())
    expect(useUI.getState().dialog).toBe('settings')
    expect(askedPart()).toBe(POINTER_PART)
  })
})
