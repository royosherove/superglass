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
import { COMES_WITH } from './packsWords'
import { SETTINGS_PARTS } from './parts'
import { SettingsDialog } from './SettingsDialog'
import { PACKS_TAB, SETTINGS_TABS } from './tabs'
import { TAB_PACKS } from './words'
import { ZONE_WALLS_PART, ZONE_WALLS_TITLE } from './ZoneWallPart'

/**
 * Settings opened at one of its parts (the command "Zone walls…"): the keyboard is on that part's first row;
 * opened as always, on the dialog's first control. The command "Connections…" is run as the list of commands runs it.
 * Opened at one of its tabs, that tab shows: the keyboard is on its first row, or on the tab's own panel where that is a stop of the Tab key.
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
  it('opens the fold of that part and puts the keyboard on its heading’s line: "Zone walls"', () => {
    act(() => openSettingsAt(ZONE_WALLS_PART))
    expect(partWithTheKeyboard()).toBe(ZONE_WALLS_TITLE)
    const line = document.querySelector<HTMLElement>(`section[aria-label="${ZONE_WALLS_TITLE}"] .settings__part-head button`)
    expect([line?.getAttribute('aria-expanded'), document.getElementById(line!.getAttribute('aria-controls')!)?.hidden]).toEqual(['true', false])
    expect(document.activeElement).toBe(line)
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

  it('opens on the first part of its first tab again once it has closed', () => {
    act(() => openSettingsAt(ZONE_WALLS_PART))
    act(() => useUI.getState().openDialog(null))
    act(() => useUI.getState().openDialog('settings'))
    expect(partWithTheKeyboard()).toBe(SETTINGS_PARTS.find((part) => part.id === SETTINGS_TABS[0].parts[0])?.title)
  })
})

describe('Settings opened at a tab', () => {
  const tabThatShows = () => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent
  const panelThatShows = () => document.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')

  it('shows that tab: “Icon packs”, with what comes with the app under it', () => {
    act(() => openSettingsAt(PACKS_TAB))
    expect(tabThatShows()).toBe(TAB_PACKS)
    expect(panelThatShows()?.textContent).toContain(COMES_WITH)
  })

  it('puts the keyboard on the panel of “Icon packs”, which is a stop of the Tab key: the keys that scroll its rows work at once', () => {
    act(() => openSettingsAt(PACKS_TAB))
    expect(document.activeElement).toBe(panelThatShows())
  })

  it('puts the keyboard on the first row of a tab whose panel is no stop: the first part of the second tab', () => {
    const [, second] = SETTINGS_TABS
    act(() => openSettingsAt(second.id))
    expect(tabThatShows()).toBe(second.title)
    expect(partWithTheKeyboard()).toBe(SETTINGS_PARTS.find(({ id }) => id === second.parts[0])?.title)
  })

  it('takes an id for one thing: no tab has the id of a part', () => {
    expect(SETTINGS_TABS.filter((tab) => SETTINGS_PARTS.some((part) => part.id === tab.id)).map(({ id }) => id)).toEqual([])
  })
})
