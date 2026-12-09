// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { chooseGesture, resetGestures } from './choices'
import { chooseScroll, resetScroll, scrollInUse } from './scrollChoices'
import { SettingsDialog } from './SettingsDialog'
import { DEFAULTS_ARE_BACK } from './words'

/**
 * The row "Scrolling on the diagram" as Settings draws it in "Mouse and track pad": where it stands, its three
 * names, the sentence under it, that a choice holds at once, and that the dialog's foot and its reset know it.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }

const part = () => document.querySelector<HTMLElement>('section[data-settings-part="pointer"]')!
const row = () => part().querySelector<HTMLElement>('.settings__flag-row')!
const chosen = () => row().querySelector('.k-select__value')?.textContent
const says = () => row().querySelector('.k-field__hint')?.textContent
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === name)!
const press = (el: HTMLElement): void => act(() => el.click())
const offered = () => [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]
const foot = () => document.body.textContent ?? ''

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas to paint the other parts' pictures on.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => resetScroll())
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
})

afterEach(() => {
  act(() => {
    resetScroll()
    resetGestures()
  })
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the row "Scrolling on the diagram" of Settings', () => {
  it('stands after the three rows of gestures and before "Always the same", and is no fourth row of that table', () => {
    const order = [...part().querySelectorAll('.settings__rows, .settings__moved, .settings__flag-row, .settings__fixed-head')].map((el) => el.className.split(' ').find((name) => name.startsWith('settings__')))
    expect(order).toEqual(['settings__rows', 'settings__moved', 'settings__flag-row', 'settings__fixed-head'])
    expect(part().querySelectorAll('.settings__row')).toHaveLength(3)
    expect(row().querySelector('.k-field__label')?.textContent).toBe('Scrolling on the diagram')
  })

  it('shows “Zooms” with nothing set, says what that does, and offers the three by what a person gets', () => {
    expect(chosen()).toBe('Zooms')
    expect(says()).toBe('Scrolling zooms about the pointer, with any mouse and with two fingers. To pan, drag on empty space.')
    press(row().querySelector<HTMLElement>('.k-select')!)
    expect(offered().map((option) => option.textContent)).toEqual(['Zooms', 'Pans, as on a track pad', 'Mouse zooms, track pad pans'])
  })

  it('a pick holds at once, is kept, and the sentence under the row follows it', () => {
    press(row().querySelector<HTMLElement>('.k-select')!)
    press(offered()[2])
    expect(scrollInUse()).toBe('byDevice')
    expect(localStorage.getItem('superglass.scroll')).toBe('byDevice')
    expect(chosen()).toBe('Mouse zooms, track pad pans')
    expect(says()).toBe('A mouse wheel zooms and two fingers on a track pad pan. A Magic Mouse or a smooth wheel is taken for a track pad.')
    act(() => chooseScroll('pan'))
    expect(chosen()).toBe('Pans, as on a track pad')
    expect(says()).toBe('Scrolling pans, with a mouse wheel too. To zoom, pinch, or hold Ctrl and scroll.')
  })

  it('names the pan by the gesture the rows above give it', () => {
    act(() => void chooseGesture('pan', 'rightDrag'))
    expect(says()).toBe('Scrolling zooms about the pointer, with any mouse and with two fingers. To pan, right-drag.')
  })

  it('the foot knows a choice that is not the default, and "Reset to defaults" brings “Zooms” back', () => {
    expect(foot()).toContain('These are the defaults.')
    act(() => chooseScroll('pan'))
    expect(foot()).not.toContain('These are the defaults.')
    press(button('Reset to defaults'))
    expect(scrollInUse()).toBe('zoom')
    expect(chosen()).toBe('Zooms')
    expect(localStorage.getItem('superglass.scroll')).toBeNull()
    expect(foot()).toContain(DEFAULTS_ARE_BACK)
  })
})
