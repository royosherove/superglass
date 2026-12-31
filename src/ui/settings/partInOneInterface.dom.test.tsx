// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_GESTURES } from '../../pointer/gestures'
import { startShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { USUAL_STAY } from '../whatIs/staysFor'
import { cardStay, chooseCardStay, resetCardStay } from './cardStayChoices'
import { CARD_STAY_PART, CARD_STAY_TITLE } from './CardStayPart'
import { chooseGesture, gesturesInUse, resetGestures } from './choices'
import { MARKER_PART } from './MarkerPart'
import { openSettingsAt } from './openAt'
import type { SettingsPart } from './part'
import { allAtDefaults, resetAll, SETTINGS_PARTS } from './parts'
import { SettingsDialog } from './SettingsDialog'
import { SETTINGS_TABS } from './tabs'
import { RESET } from './words'

/**
 * A part of Settings that says the one interface in which it stands (`onlyIn`): in the other interface it is not
 * drawn, and the reset of its tab neither counts nor resets it. A row lays the fact on a part of the list that
 * stands in both, for its own length: on "Card of a shape", which stands on "General" and keeps its choice in this
 * browser. The one part of the list that says so itself, "Typing on the drawing", has its rows in its own file.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }

const panels = () => [...document.querySelectorAll<HTMLElement>('[role="tabpanel"]')]
/** The headings of each tab, top to bottom, whether or not the tab shows. */
const headings = () => panels().map((panel) => [...panel.querySelectorAll('.settings__part-head')].map((head) => head.textContent))
/** The parts that each tab holds in the page, by their ids. */
const sections = () => panels().map((panel) => [...panel.querySelectorAll<HTMLElement>('[data-settings-part]')].map((part) => part.dataset.settingsPart))
const inThePage = (part: SettingsPart) => document.querySelector(`[data-settings-part="${part.id}"]`) !== null
const tabThatShows = () => document.querySelector('.k-dialog [role="tab"][aria-selected="true"]')?.textContent
const reset = () => [...document.querySelectorAll<HTMLButtonElement>('.k-dialog__foot button')].find((one) => one.textContent === RESET)!
const greyed = () => reset().getAttribute('aria-disabled') === 'true'
const beside = () => document.querySelector('.settings__defaults')?.textContent
const press = (el: HTMLElement): void => act(() => el.click())

/** Puts an interface in use; an open Settings draws again by it. */
const putInUse = (shell: Shell): void => act(() => startShell(shell))

/** Settings opened in an interface, with "Card of a shape" standing in one interface only where the row says which. */
function open(inUse: Shell, cardOnlyIn?: Shell): void {
  if (cardOnlyIn) CARD_STAY_PART.onlyIn = cardOnlyIn
  putInUse(inUse)
  act(() => useUI.getState().openDialog('settings'))
}

/** What Settings draws in an interface where no part has the fact laid on it, tab by tab: what a row then holds its own opening against. */
function drawnIn(inUse: Shell) {
  open(inUse)
  const drawn = { headings: headings(), sections: sections() }
  act(() => useUI.getState().openDialog(null))
  return drawn
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas for the pictures of the parts.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  page = placeInPage()
  act(() => page.root.render(<SettingsDialog />))
})

// What a row laid on a part and chose goes back, passed or failed: the keepers hold their choices for the whole
// file, and a reset no longer reaches a part that is not there.
afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  takeOutOfPage(page)
  delete CARD_STAY_PART.onlyIn
  delete MARKER_PART.onlyIn
  act(() => {
    resetCardStay()
    resetGestures()
  })
  startShell('full')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a part of Settings that stands in one interface only', () => {
  it('is not drawn in the other interface: no section and no heading of it is in the page, and every other part stands where it stood', () => {
    const usual = drawnIn('full')
    expect(usual.headings[0]).toContain(CARD_STAY_TITLE)
    open('full', 'lean')
    expect(inThePage(CARD_STAY_PART)).toBe(false)
    expect(headings()).toEqual(usual.headings.map((tab) => tab.filter((heading) => heading !== CARD_STAY_TITLE)))
    expect(sections()).toEqual(usual.sections.map((tab) => tab.filter((id) => id !== CARD_STAY_PART.id)))
  })

  it('is not counted there: with its choice away from its default the reset on "General" stays greyed and the line beside it stays empty', () => {
    act(() => chooseCardStay('five'))
    open('full', 'lean')
    expect(greyed()).toBe(true)
    expect(beside()).toBe('')
  })

  it('is not reset there: a press on the reset brings another part of "General" back and leaves its choice as it was, in what this browser keeps too', () => {
    act(() => {
      chooseCardStay('five')
      chooseGesture('pan', 'modDrag')
    })
    open('full', 'lean')
    expect(greyed()).toBe(false)
    press(reset())
    expect(gesturesInUse()).toEqual(DEFAULT_GESTURES)
    expect(cardStay()).toBe('five')
    expect(JSON.parse(localStorage.getItem('superglass.card')!)).toEqual({ staysFor: 'five' })
    expect(greyed()).toBe(true)
  })

  it('in the interface that it names is drawn where it stands today, lights the reset and is brought back by it', () => {
    const usual = drawnIn('lean')
    expect(usual.headings[0]).toContain(CARD_STAY_TITLE)
    act(() => chooseCardStay('five'))
    open('lean', 'lean')
    expect({ headings: headings(), sections: sections() }).toEqual(usual)
    expect(greyed()).toBe(false)
    press(reset())
    expect(cardStay()).toBe(USUAL_STAY)
    expect(localStorage.getItem('superglass.card')).toBeNull()
    expect(greyed()).toBe(true)
  })

  it('leaves the page when the interface changes under an open Settings, and the reset that only its choice had lit is greyed; its choice stays', () => {
    act(() => chooseCardStay('five'))
    open('lean', 'lean')
    expect([inThePage(CARD_STAY_PART), greyed()]).toEqual([true, false])
    putInUse('full')
    expect([inThePage(CARD_STAY_PART), greyed()]).toEqual([false, true])
    expect(cardStay()).toBe('five')
    expect(tabThatShows()).toBe('General')
  })

  it('comes into the page when its interface comes into use under an open Settings, and a choice then made in it lights the reset at once', () => {
    open('full', 'lean')
    expect([inThePage(CARD_STAY_PART), greyed()]).toEqual([false, true])
    putInUse('lean')
    expect([inThePage(CARD_STAY_PART), greyed()]).toEqual([true, true])
    act(() => chooseCardStay('five'))
    expect(greyed()).toBe(false)
  })

  it('asked to open at it where it is not there, Settings opens on its tab with the keyboard on the first row of that tab that is there: on "Look", the part under "Marker on what is selected"', () => {
    MARKER_PART.onlyIn = 'lean'
    act(() => openSettingsAt(MARKER_PART.id))
    const look = SETTINGS_TABS.find((tab) => tab.parts.includes(MARKER_PART.id))!
    expect(tabThatShows()).toBe(look.title)
    expect(inThePage(MARKER_PART)).toBe(false)
    expect(look.parts[0]).toBe(MARKER_PART.id)
    expect(document.activeElement?.closest<HTMLElement>('[data-settings-part]')?.dataset.settingsPart).toBe(look.parts[1])
  })

  it('is asked at each call, not once: every part at once neither counts nor resets it in the other interface, and counts and resets it once its interface is in use', () => {
    CARD_STAY_PART.onlyIn = 'lean'
    act(() => chooseCardStay('five'))
    expect(allAtDefaults()).toBe(true)
    act(() => resetAll())
    expect(cardStay()).toBe('five')
    putInUse('lean')
    expect(allAtDefaults()).toBe(false)
    act(() => resetAll())
    expect(cardStay()).toBe(USUAL_STAY)
  })
})

describe('the parts of the list that stand in both interfaces', () => {
  it('stand under the same headings on the same tabs, in the same order, in the simple interface as in the advanced one, and a part that names one of the two stands in that one besides', () => {
    const only = (shell: Shell) => SETTINGS_PARTS.filter((part) => part.onlyIn === shell).map((part) => part.title)
    const besides = (shell: Shell, drawn: (string | null)[][]) => drawn.map((tab) => tab.filter((heading) => !only(shell).includes(heading ?? '')))
    const [advanced, simple] = [drawnIn('full').headings, drawnIn('lean').headings]
    expect(besides('lean', simple)).toEqual(besides('full', advanced))
    expect(simple.flat()).toEqual(expect.arrayContaining(only('lean')))
    expect(advanced.flat()).toEqual(expect.arrayContaining(only('full')))
    expect(only('lean')).toContain('Typing on the drawing')
  })
})
