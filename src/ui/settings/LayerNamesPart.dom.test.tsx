// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { chooseLayerNames, layerNamesShown, resetLayerNames } from './layerNameChoices'
import { standInBrowser } from './pictureTestkit'
import { SettingsDialog } from './SettingsDialog'
import { DRAWINGS_OWN_LOOK, RESET } from './words'

/**
 * The part "Layer names when sheets are hidden" of Settings, as the dialog draws it on "Look": one line, the
 * heading and a switch, on as the app opens; what the switch keeps; and the reset of the tab's foot.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.layerNames'

let page: { host: HTMLDivElement; root: Root }

const look = () => document.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!
const part = () => document.querySelector<HTMLElement>('[data-settings-part="layerNames"]')!
const turn = () => part().querySelector<HTMLInputElement>('[role="switch"]')!
const on = () => turn().checked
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
  act(() => resetLayerNames())
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
  press([...document.querySelectorAll<HTMLElement>('.k-dialog [role="tab"]')].find((tab) => tab.textContent === 'Look')!)
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  act(() => resetLayerNames())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "Layer names when sheets are hidden" of Settings', () => {
  it('is the fourth part of "Look", after the flags and before what a layer sheet fits and the arch of a loop, and the sentence about what the Design tab holds still ends the tab', () => {
    const parts = [...look().querySelectorAll('[data-settings-part]')]
    expect(parts.slice(2, 4).map((one) => one.getAttribute('data-settings-part'))).toEqual(['startEnd', part().getAttribute('data-settings-part')])
    expect(look().lastElementChild?.textContent).toBe(DRAWINGS_OWN_LOOK)
  })

  it('is one line and one small picture under it: the heading, and beside it one switch named "Layer names when sheets are hidden: shown", on as the app opens; no row, no fold, no sentence and no button of its own', () => {
    expect(part().children).toHaveLength(2)
    const [line, picture] = [...part().children]
    expect([picture.tagName, picture.getAttribute('class')]).toEqual(['svg', 'settings__sample'])
    expect([line.className, line.children.length, line.firstElementChild?.tagName, line.firstElementChild?.textContent]).toEqual(['settings__part-line', 2, 'H3', 'Layer names when sheets are hidden'])
    expect(part().querySelectorAll('button, [role="switch"], input, select, p')).toHaveLength(1)
    expect([turn().getAttribute('aria-label'), on()]).toEqual(['Layer names when sheets are hidden: shown', true])
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('the small picture under the line draws two hidden sheets with their names or without and follows a press at once: it asks for no frame, says nothing to a screen reader and is no stop of Tab', () => {
    const browser = standInBrowser('settings__sample')
    const picture = () => part().querySelector<SVGElement>('svg.settings__sample')!
    expect([picture().parentElement, picture().getAttribute('data-sample'), picture().getAttribute('aria-hidden')]).toEqual([part(), 'always', 'true'])
    press(turn())
    expect([picture().getAttribute('data-sample'), browser.framesAsked()]).toEqual(['never', 0])
    expect(picture().querySelectorAll('a, button, input, title, [tabindex], [role]')).toHaveLength(0)
    expect(picture().hasAttribute('tabindex')).toBe(false)
  })

  it('a press on the switch holds at once and is kept under the part’s own key; a second press keeps nothing again', () => {
    press(turn())
    expect([on(), layerNamesShown(), JSON.parse(localStorage.getItem(KEY)!)]).toEqual([false, 'never', { shown: 'never' }])
    press(turn())
    expect([on(), layerNamesShown(), localStorage.getItem(KEY)]).toEqual([true, 'always', null])
  })

  it('follows a choice made elsewhere, and "Reset this tab to defaults" on "Look" switches it on again and keeps nothing', () => {
    expect(greyed()).toBe(true)
    act(() => chooseLayerNames('never'))
    expect([on(), greyed()]).toEqual([false, false])
    press(reset())
    expect([on(), layerNamesShown(), localStorage.getItem(KEY), greyed()]).toEqual([true, 'always', null, true])
  })
})
