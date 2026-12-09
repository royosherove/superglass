// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { OPEN_CONNECTIONS, settingsCommands } from './commands'
import { CONNECTIONS_PART_ID, CONNECTIONS_TITLE, LOOK } from './connectionsWords'
import { openSettingsAt } from './openAt'
import { SETTINGS_PARTS } from './parts'
import { SettingsDialog } from './SettingsDialog'
import { ZONE_WALLS_PART, ZONE_WALLS_TITLE } from './ZoneWallPart'

/**
 * Settings opened at one of its parts (the command "Zone walls…"): the keyboard is on that part's first row;
 * opened as always, on the dialog's first control. The command "Connections…" is run as the list of commands runs it.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }

/** The heading of the part that holds the keyboard. */
const partWithTheKeyboard = () => document.activeElement?.closest('section')?.getAttribute('aria-label')

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas to paint the parts' pictures on.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  page = placeInPage()
  act(() => page.root.render(<SettingsDialog />))
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  takeOutOfPage(page)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Settings opened at a part', () => {
  it('puts the keyboard on the first row of that part: "Shown" of "Zone walls"', () => {
    act(() => openSettingsAt(ZONE_WALLS_PART))
    expect(partWithTheKeyboard()).toBe(ZONE_WALLS_TITLE)
    expect(document.activeElement).toBe(document.querySelector(`section[aria-label="${ZONE_WALLS_TITLE}"] .k-select`))
  })

  it('shows the tab that the part stands on: "Look" for "Zone walls", with the part in a panel that is not hidden', () => {
    act(() => openSettingsAt(ZONE_WALLS_PART))
    expect(document.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('Look')
    expect(document.querySelector(`[data-settings-part="${ZONE_WALLS_PART}"]`)?.closest<HTMLElement>('[role="tabpanel"]')?.hidden).toBe(false)
  })

  it('run by the command "Connections…", brings that part to the top and puts the keyboard on its one button', () => {
    const intoSight = vi.spyOn(Element.prototype, 'scrollIntoView')

    act(() => void settingsCommands().find((command) => command.id === OPEN_CONNECTIONS)!.run())

    expect(useUI.getState().dialog).toBe('settings')
    expect(intoSight.mock.instances).toEqual([document.querySelector(`[data-settings-part="${CONNECTIONS_PART_ID}"]`)])
    expect(intoSight).toHaveBeenCalledWith({ block: 'start' })
    expect(partWithTheKeyboard()).toBe(CONNECTIONS_TITLE)
    expect(document.activeElement?.textContent).toBe(LOOK)
  })

  it('opens on its first part again once it has closed', () => {
    act(() => openSettingsAt(ZONE_WALLS_PART))
    act(() => useUI.getState().openDialog(null))
    act(() => useUI.getState().openDialog('settings'))
    expect(partWithTheKeyboard()).toBe(SETTINGS_PARTS[0].title)
  })
})
