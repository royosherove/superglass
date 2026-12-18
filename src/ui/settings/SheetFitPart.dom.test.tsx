// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sheetsFitOwnShapes } from '../../scene/stage/sheets/sheetFit'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { standInBrowser } from './pictureTestkit'
import { SettingsDialog } from './SettingsDialog'
import { chooseSheetFit, resetSheetFit } from './sheetFitChoices'
import { RESET } from './words'

/**
 * The part "In 3D, a layer sheet fits" of Settings, as the dialog draws it on "Look": one line, the heading with
 * two choices beside it, "Its own shapes" chosen as the app opens; what a choice keeps; and the reset of the
 * tab's foot.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.sheetFit'

let page: { host: HTMLDivElement; root: Root }

const look = () => document.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!
const part = () => document.querySelector<HTMLElement>('[data-settings-part="sheetFit"]')!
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
  act(() => resetSheetFit())
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
  press([...document.querySelectorAll<HTMLElement>('.k-dialog [role="tab"]')].find((tab) => tab.textContent === 'Look')!)
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  act(() => resetSheetFit())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "In 3D, a layer sheet fits" of Settings', () => {
  it('stands on "Look" right after "Layer names when sheets are hidden" and before the arch of a loop', () => {
    const parts = [...look().querySelectorAll('[data-settings-part]')]
    expect(parts.slice(3, 6).map((one) => one.getAttribute('data-settings-part'))).toEqual(['layerNames', 'sheetFit', 'loopArch'])
  })

  it('is one line and one small picture under it: its heading with two choices beside it, named by the heading, "Its own shapes" chosen as the app opens; no fold, no sentence, no row and no button of its own', () => {
    const [line, picture] = [...part().children]
    expect(part().children).toHaveLength(2)
    expect([picture.tagName, picture.getAttribute('class')]).toEqual(['svg', 'settings__sample'])
    expect([line.className, line.children.length, line.firstElementChild?.tagName, line.firstElementChild?.textContent]).toEqual(['settings__part-line', 2, 'H3', 'In 3D, a layer sheet fits'])
    expect(line.lastElementChild?.getAttribute('role')).toBe('radiogroup')
    expect(line.lastElementChild?.getAttribute('aria-labelledby')).toBe(line.firstElementChild?.id)
    expect(choices().map((one) => one.textContent)).toEqual(['Its own shapes', 'The whole drawing'])
    expect(part().querySelectorAll('button, [role="switch"], input, select, p')).toHaveLength(2)
    expect([chosen(), sheetsFitOwnShapes(), localStorage.getItem(KEY)]).toEqual(['Its own shapes', true, null])
    // One stop of Tab: the chosen one; the arrow keys go to the other.
    expect(choices().map((one) => one.tabIndex)).toEqual([0, -1])
  })

  it('the small picture under the line draws what a sheet fits and follows a press at once: it asks for no frame, says nothing to a screen reader and is no stop of Tab', () => {
    const browser = standInBrowser('settings__sample')
    const picture = () => part().querySelector<SVGElement>('svg.settings__sample')!
    expect([picture().parentElement, picture().getAttribute('data-sample'), picture().getAttribute('aria-hidden')]).toEqual([part(), 'own', 'true'])
    press(choices()[1])
    expect([picture().getAttribute('data-sample'), browser.framesAsked()]).toEqual(['whole', 0])
    expect(picture().querySelectorAll('a, button, input, title, [tabindex], [role]')).toHaveLength(0)
    expect(picture().hasAttribute('tabindex')).toBe(false)
  })

  it('a press on "The whole drawing" holds at once and is kept under the part’s own key; "Its own shapes" again keeps nothing', () => {
    press(choices()[1])
    expect([chosen(), sheetsFitOwnShapes(), JSON.parse(localStorage.getItem(KEY)!)]).toEqual(['The whole drawing', false, { fit: 'whole' }])
    press(choices()[0])
    expect([chosen(), sheetsFitOwnShapes(), localStorage.getItem(KEY)]).toEqual(['Its own shapes', true, null])
  })

  it('follows a choice made elsewhere, and "Reset to defaults" on "Look" brings "Its own shapes" back and keeps nothing', () => {
    expect(greyed()).toBe(true)
    act(() => chooseSheetFit('whole'))
    expect([chosen(), greyed()]).toEqual(['The whole drawing', false])
    press(reset())
    expect([chosen(), sheetsFitOwnShapes(), localStorage.getItem(KEY), greyed()]).toEqual(['Its own shapes', true, null, true])
  })
})
