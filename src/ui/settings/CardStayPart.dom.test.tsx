// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { cardStay, chooseCardStay, resetCardStay } from './cardStayChoices'
import { CARD_STAY_ROW, CARD_STAY_SAYS, CARD_STAY_TITLE, CARD_STAY_WHOSE, RESET_CARD_STAY } from './CardStayPart'
import { SettingsDialog } from './SettingsDialog'

/**
 * The part "Card of a shape" as Settings draws it: its one row in plain words, the five times it offers, that a
 * choice holds at once and is kept, the reset.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.card'
let page: { host: HTMLDivElement; root: Root }

const part = () => document.querySelector<HTMLElement>(`section[aria-label="${CARD_STAY_TITLE}"]`)!
const chosen = () => part().querySelector('.k-select__value')?.textContent
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === name)!
const press = (el: HTMLElement): void => act(() => el.click())
const offered = () => [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]

/** Opens the row's list. */
const open = (): void => press(part().querySelector<HTMLElement>('.k-select')!)

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas to paint the other parts' pictures on.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => resetCardStay())
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
})

afterEach(() => {
  act(() => resetCardStay())
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "Card of a shape" of Settings', () => {
  it('says which card it is about, and under its row when the time is counted and what still takes the card at once', () => {
    expect(part().querySelector('.settings__part-head')?.textContent).toBe('Card of a shape')
    expect(part().querySelector('.settings__flag-whose')?.textContent).toBe(CARD_STAY_WHOSE)
    expect(CARD_STAY_WHOSE).toContain('small map')
    expect(CARD_STAY_WHOSE).toMatch(/what it is connected to\.$/)
    expect(part().querySelector('.k-field__label')?.textContent).toBe(CARD_STAY_ROW)
    expect(CARD_STAY_ROW).toBe('A shape’s card stays for')
    expect([...part().querySelectorAll('.k-field__hint')].map((hint) => hint.textContent)).toEqual([CARD_STAY_SAYS])
    expect(CARD_STAY_SAYS).toContain('left both the shape and its card')
    expect(CARD_STAY_SAYS).toContain('anew whenever it moves nearer to the card')
    expect(CARD_STAY_SAYS).toContain('A key, a click, the wheel, or resting on another shape')
  })

  it('opens on the usual second and offers five times, shortest first, the usual one said to be the usual', () => {
    expect(chosen()).toBe('1 second (the usual)')
    open()

    expect(offered().map((one) => one.textContent)).toEqual(['Half a second', '1 second (the usual)', '2 seconds', '5 seconds', 'Until I move on to something else'])
  })

  it('a choice holds at once and is kept in this browser', () => {
    open()
    press(offered().find((one) => one.textContent === '2 seconds')!)

    expect(chosen()).toBe('2 seconds')
    expect(cardStay()).toBe('two')
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ staysFor: 'two' })
  })

  it('"Reset the card" brings the usual second back and is greyed while it is the usual; the dialog’s reset brings it back too', () => {
    expect(button(RESET_CARD_STAY).getAttribute('aria-disabled')).toBe('true')
    act(() => chooseCardStay('untilMovedOn'))
    expect(chosen()).toBe('Until I move on to something else')
    expect(button(RESET_CARD_STAY).getAttribute('aria-disabled')).toBeNull()
    press(button(RESET_CARD_STAY))
    expect(cardStay()).toBe('one')
    expect(localStorage.getItem(KEY)).toBeNull()

    act(() => chooseCardStay('five'))
    press(button('Reset to defaults'))
    expect(cardStay()).toBe('one')
  })
})
