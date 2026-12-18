// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { archedTrip } from '../../scene/homeLoops/arched'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { chooseLoopArch, resetLoopArch } from './loopArchChoices'
import { standInBrowser } from './pictureTestkit'
import { SettingsDialog } from './SettingsDialog'
import { DRAWINGS_OWN_LOOK, RESET } from './words'

/**
 * The part "In 3D, the arch of a loop is" of Settings, as the dialog draws it on "Look": the heading with two
 * choices beside it, the way out chosen as the app opens, one sentence under them; what a choice keeps; and the
 * reset of the tab's foot.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.loopArch'

let page: { host: HTMLDivElement; root: Root }

const look = () => document.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!
const part = () => document.querySelector<HTMLElement>('[data-settings-part="loopArch"]')!
const choices = () => [...part().querySelectorAll<HTMLButtonElement>('[role="radio"]')]
const chosen = () => choices().find((one) => one.getAttribute('aria-checked') === 'true')?.textContent
const reset = () => [...document.querySelectorAll<HTMLButtonElement>('.k-dialog__foot button')].find((one) => one.textContent === RESET)!
const greyed = () => reset().getAttribute('aria-disabled') === 'true'
const press = (el: HTMLElement): void => act(() => el.click())

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas for the pictures of the other parts.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => resetLoopArch())
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
  press([...document.querySelectorAll<HTMLElement>('.k-dialog [role="tab"]')].find((tab) => tab.textContent === 'Look')!)
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  act(() => resetLoopArch())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "In 3D, the arch of a loop is" of Settings', () => {
  it('is the last part behind the heading "In the 3D view" of "Look", after "In 3D, a layer sheet fits" and before the text sizes of a drawing, and the sentence about what the Design tab holds still ends the tab', () => {
    const parts = [...look().querySelectorAll('[data-settings-part]')]
    expect(parts.slice(4, 7).map((one) => one.getAttribute('data-settings-part'))).toEqual(['sheetFit', 'loopArch', 'lineTextSize'])
    expect(part().closest('[role="tabpanel"] > *')?.lastElementChild?.lastElementChild).toBe(part())
    expect(look().lastElementChild?.textContent).toBe(DRAWINGS_OWN_LOOK)
  })

  it('is its heading with two choices beside it, named by the heading, "The way out" chosen as the app opens, and under them one sentence and one small picture; no fold, no row and no button of its own', () => {
    const [line, says, picture] = [...part().children]
    expect(part().children).toHaveLength(3)
    expect([picture.tagName, picture.getAttribute('class')]).toEqual(['svg', 'settings__sample'])
    expect([line.className, line.children.length, line.firstElementChild?.tagName, line.firstElementChild?.textContent]).toEqual(['settings__part-line', 2, 'H3', 'In 3D, the arch of a loop is'])
    expect(line.lastElementChild?.getAttribute('role')).toBe('radiogroup')
    expect(line.lastElementChild?.getAttribute('aria-labelledby')).toBe(line.firstElementChild?.id)
    expect(choices().map((one) => one.textContent)).toEqual(['The way out', 'The way back'])
    expect([says.tagName, says.textContent]).toEqual(['P', 'The other way is the dashed line on the floor.'])
    expect(part().querySelectorAll('button, [role="switch"], input, select, p')).toHaveLength(3)
    expect([chosen(), archedTrip(), localStorage.getItem(KEY)]).toEqual(['The way out', 'wayOut', null])
    // One stop of Tab: the chosen one; the arrow keys go to the other.
    expect(choices().map((one) => one.tabIndex)).toEqual([0, -1])
  })

  it('the small picture under the sentence draws the chosen trip as the arch and follows a press at once: it asks for no frame, says nothing to a screen reader and is no stop of Tab', () => {
    const browser = standInBrowser('settings__sample')
    const picture = () => part().querySelector<SVGElement>('svg.settings__sample')!
    expect([picture().parentElement, picture().getAttribute('data-sample'), picture().getAttribute('aria-hidden')]).toEqual([part(), 'wayOut', 'true'])
    press(choices()[1])
    expect([picture().getAttribute('data-sample'), browser.framesAsked()]).toEqual(['wayBack', 0])
    expect(picture().querySelectorAll('a, button, input, title, [tabindex], [role]')).toHaveLength(0)
    expect(picture().hasAttribute('tabindex')).toBe(false)
  })

  it('a press on "The way back" holds at once and is kept under the part’s own key; "The way out" again keeps nothing', () => {
    press(choices()[1])
    expect([chosen(), archedTrip(), JSON.parse(localStorage.getItem(KEY)!)]).toEqual(['The way back', 'wayBack', { trip: 'wayBack' }])
    press(choices()[0])
    expect([chosen(), archedTrip(), localStorage.getItem(KEY)]).toEqual(['The way out', 'wayOut', null])
  })

  it('follows a choice made elsewhere, and "Reset to defaults" on "Look" brings "The way out" back and keeps nothing', () => {
    expect(greyed()).toBe(true)
    act(() => chooseLoopArch('wayBack'))
    expect([chosen(), greyed()]).toEqual(['The way back', false])
    press(reset())
    expect([chosen(), archedTrip(), localStorage.getItem(KEY), greyed()]).toEqual(['The way out', 'wayOut', null, true])
  })
})
