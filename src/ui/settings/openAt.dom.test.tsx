// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { OPEN_CONNECTIONS, settingsCommands } from './commands'
import { CONNECTIONS_PART_ID, CONNECTIONS_TITLE, LOOK } from './connectionsWords'
import { HEARS_PART_ID, HEARS_TITLE } from './hearsWords'
import { openSettingsAt } from './openAt'
import { COMES_WITH } from './packsWords'
import { SETTINGS_PARTS } from './parts'
import { SettingsDialog } from './SettingsDialog'
import { PACKS_TAB, SETTINGS_TABS, THIS_DRAWING_HEADING } from './tabs'
import { SAVED_WITH_THE_DRAWING, TAB_LOOK, TAB_PACKS, THE_3D_VIEW, THIS_DRAWING } from './words'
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

describe('Settings opened at a part while a field of the page has the keyboard', () => {
  /** The dialog beside a field that has the keyboard, drawn as the app draws it: every effect of what is new runs twice. */
  const fromAField = (): HTMLTextAreaElement => {
    act(() =>
      page.root.render(
        <StrictMode>
          <textarea />
          <SettingsDialog />
        </StrictMode>,
      ),
    )
    const field = page.host.querySelector('textarea')!
    field.focus()
    return field
  }

  it('puts the keyboard on the line of the part, open, and gives it back to the field when Settings closes: "How the app hears"', () => {
    const field = fromAField()
    act(() => openSettingsAt(HEARS_PART_ID))
    const line = document.querySelector<HTMLElement>(`section[aria-label="${HEARS_TITLE}"] .settings__part-head button`)
    expect([line?.textContent, line?.getAttribute('aria-expanded')]).toEqual([HEARS_TITLE, 'true'])
    expect(document.activeElement).toBe(line)
    act(() => useUI.getState().openDialog(null))
    expect(document.activeElement).toBe(field)
  })

  it('opens where it always does the next time, on a row and not on the strip of tabs', () => {
    fromAField()
    act(() => openSettingsAt(HEARS_PART_ID))
    act(() => useUI.getState().openDialog(null))
    act(() => useUI.getState().openDialog('settings'))
    expect(partWithTheKeyboard()).toBe(SETTINGS_PARTS.find((part) => part.id === SETTINGS_TABS[0].parts[0])?.title)
  })
})

describe('Settings opened at a tab', () => {
  const tabThatShows = () => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent
  const panelThatShows = () => document.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')

  it('shows that tab: “Packs”, with what comes with the app under it', () => {
    act(() => openSettingsAt(PACKS_TAB))
    expect(tabThatShows()).toBe(TAB_PACKS)
    expect(panelThatShows()?.textContent).toContain(COMES_WITH)
  })

  it('puts the keyboard on the panel of “Packs”, which is a stop of the Tab key: the keys that scroll its rows work at once', () => {
    act(() => openSettingsAt(PACKS_TAB))
    expect(document.activeElement).toBe(panelThatShows())
  })

  it('puts the keyboard on the first row of a tab whose panel is no stop: the first part of the second tab', () => {
    const [, second] = SETTINGS_TABS
    act(() => openSettingsAt(second.id))
    expect(tabThatShows()).toBe(second.title)
    expect(partWithTheKeyboard()).toBe(SETTINGS_PARTS.find(({ id }) => id === second.parts[0])?.title)
  })

  it('takes an id for one thing: no heading of a tab has the id of a part or of a tab', () => {
    const headings = SETTINGS_TABS.flatMap((tab) => tab.lines.flatMap((line) => (typeof line !== 'string' && line.id ? [line.id] : [])))
    expect(headings).toContain(THIS_DRAWING_HEADING)
    expect(new Set(headings).size).toBe(headings.length)
    expect(headings.filter((id) => SETTINGS_PARTS.some((part) => part.id === id) || SETTINGS_TABS.some((tab) => tab.id === id))).toEqual([])
  })

  it('takes an id for one thing: no tab has the id of a part', () => {
    expect(SETTINGS_TABS.filter((tab) => SETTINGS_PARTS.some((part) => part.id === tab.id)).map(({ id }) => id)).toEqual([])
  })
})

describe('Settings opened at a heading of a tab', () => {
  /** The line of a heading that holds parts: the button that opens and closes them. */
  const lineOf = (heading: string) => document.querySelector<HTMLElement>(`section[aria-label="${heading}"] > .settings__part-line .settings__part-head button`)
  const rowsOf = (line: HTMLElement | null) => document.getElementById(line?.getAttribute('aria-controls') ?? '')

  it('shows the tab of the heading with the heading open and its sentence first behind it: "This drawing" on "Look"', () => {
    act(() => openSettingsAt(THIS_DRAWING_HEADING))
    expect(document.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(TAB_LOOK)
    const line = lineOf(THIS_DRAWING)
    expect([line?.getAttribute('aria-expanded'), rowsOf(line)?.hidden]).toEqual(['true', false])
    expect(rowsOf(line)?.firstElementChild?.textContent).toBe(SAVED_WITH_THE_DRAWING)
  })

  it('puts the keyboard on the line of the heading and brings its section to the top, and no part behind it has the keyboard', () => {
    const intoSight = vi.spyOn(Element.prototype, 'scrollIntoView')
    act(() => openSettingsAt(THIS_DRAWING_HEADING))
    expect(document.activeElement).toBe(lineOf(THIS_DRAWING))
    expect(intoSight).toHaveBeenLastCalledWith({ block: 'start' })
    expect(intoSight.mock.instances.at(-1)).toBe(lineOf(THIS_DRAWING)?.closest('section'))
  })

  it('leaves every other heading of the tab closed: "3D view"', () => {
    act(() => openSettingsAt(THIS_DRAWING_HEADING))
    expect([lineOf(THE_3D_VIEW)?.getAttribute('aria-expanded'), rowsOf(lineOf(THE_3D_VIEW))?.hidden]).toEqual(['false', true])
  })

  it('opens where it always does once it has closed: the first tab, with the heading closed on its own', () => {
    act(() => openSettingsAt(THIS_DRAWING_HEADING))
    act(() => useUI.getState().openDialog(null))
    act(() => useUI.getState().openDialog('settings'))
    expect(document.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(SETTINGS_TABS[0].title)
    expect(lineOf(THIS_DRAWING)?.getAttribute('aria-expanded')).toBe('false')
  })
})
