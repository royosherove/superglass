// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { cardAppears, chooseCardAppears, resetCardAppears } from './cardAppearsChoices'
import { cardStay, chooseCardStay, resetCardStay } from './cardStayChoices'
import { CARD_APPEARS_ROW, CARD_STAY_ROW, CARD_STAY_SAYS, CARD_STAY_TITLE } from './CardStayPart'
import { OPEN_CARD_STAY, settingsCommands } from './commands'
import { SettingsDialog } from './SettingsDialog'

/**
 * The part "Card of a shape" as Settings draws it: its heading opens and closes its two rows, the rows in plain
 * words, the five times and the two places they offer, that a choice holds at once and is kept, and that the
 * dialog’s reset brings the usual ones back, with the rows open or closed.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.card'
const APPEARS_KEY = 'superglass.cardAppears'
let page: { host: HTMLDivElement; root: Root }

const part = () => document.querySelector<HTMLElement>(`section[aria-label="${CARD_STAY_TITLE}"]`)!
const chosen = () => part().querySelector('.k-select__value')?.textContent
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === name)!
const press = (el: HTMLElement): void => act(() => el.click())
const offered = () => [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]

/** The heading’s line: the button that opens and closes the two rows. */
const line = () => part().querySelector<HTMLButtonElement>('.settings__part-head button')!
const rows = () => [...part().querySelectorAll<HTMLElement>('.k-field')]
/** For each row, whether it is hidden behind the heading. */
const rowsHidden = () => rows().map((row) => row.closest('[hidden]') !== null)

/** Shows the two rows, as a press on the heading does. */
const showRows = (): void => press(line())

/** Opens the first row's list. */
const open = (): void => press(part().querySelector<HTMLElement>('.k-select')!)

/** The second row: where a card appears. */
const appearsRow = () => [...part().querySelectorAll<HTMLElement>('.k-field')].find((row) => row.querySelector('.k-field__label')?.textContent === CARD_APPEARS_ROW)!
const appearsChosen = () => appearsRow().querySelector('.k-select__value')?.textContent

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas to paint the other parts' pictures on.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => resetCardStay())
  act(() => resetCardAppears())
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
})

afterEach(() => {
  act(() => resetCardStay())
  act(() => resetCardAppears())
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "Card of a shape" of Settings', () => {
  it('as Settings opens, the heading is the button that opens its rows, closed, and the two rows are in the page and hidden', () => {
    expect([line().parentElement?.tagName, line().textContent, line().getAttribute('aria-expanded')]).toEqual(['H3', 'Card of a shape', 'false'])
    expect(rows().map((row) => row.querySelector('.k-field__label')?.textContent)).toEqual([CARD_STAY_ROW, CARD_APPEARS_ROW])
    expect(rowsHidden()).toEqual([true, true])
  })

  it('a press on the heading shows both rows and a second press hides them', () => {
    showRows()
    expect([line().getAttribute('aria-expanded'), rowsHidden()]).toEqual(['true', [false, false]])
    press(line())
    expect([line().getAttribute('aria-expanded'), rowsHidden()]).toEqual(['false', [true, true]])
  })

  it('with the rows closed, the dialog’s reset is there for choices that are not the usual ones, brings both back and says so', () => {
    act(() => chooseCardStay('five'))
    act(() => chooseCardAppears('beside'))
    expect([line().getAttribute('aria-expanded'), button('Reset to defaults').getAttribute('aria-disabled')]).toEqual(['false', null])

    press(button('Reset to defaults'))
    expect([cardStay(), cardAppears()]).toEqual(['one', 'corner'])
    expect(document.querySelector('.settings__defaults')?.textContent).toBe('The defaults are back.')
    expect(button('Reset to defaults').getAttribute('aria-disabled')).toBe('true')
  })

  it('the command "Card of a shape…" opens Settings on "General" with the two rows open and the keyboard on the heading’s line', () => {
    act(() => useUI.getState().openDialog(null))
    act(() => void settingsCommands().find((command) => command.id === OPEN_CARD_STAY)!.run())

    expect(document.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('General')
    expect([line().getAttribute('aria-expanded'), rowsHidden()]).toEqual(['true', [false, false]])
    expect(document.activeElement).toBe(line())
  })

  it('has its two rows, and one line under the first, which says when the time is counted', () => {
    expect(part().querySelector('.settings__part-head')?.textContent).toBe('Card of a shape')
    expect([...part().querySelectorAll('.k-field__label')].map((label) => label.textContent)).toEqual([CARD_STAY_ROW, CARD_APPEARS_ROW])
    expect(CARD_APPEARS_ROW).toBe('A shape’s card appears')
    expect(CARD_STAY_ROW).toBe('A shape’s card stays for')
    expect(part().querySelector('.k-field__hint')?.textContent).toBe(CARD_STAY_SAYS)
    expect([...part().querySelectorAll('p')].map((line) => line.textContent)).toEqual(['Counted from when the pointer leaves the shape and its card.'])
  })

  it('opens on the usual second and offers five times, shortest first, the usual one said to be the usual', () => {
    showRows()
    expect(chosen()).toBe('1 second (usual)')
    open()

    expect(offered().map((one) => one.textContent)).toEqual(['Half a second', '1 second (usual)', '2 seconds', '5 seconds', 'Until I move on to something else'])
  })

  it('a choice holds at once and is kept in this browser', () => {
    showRows()
    open()
    press(offered().find((one) => one.textContent === '2 seconds')!)

    expect(chosen()).toBe('2 seconds')
    expect(cardStay()).toBe('two')
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ staysFor: 'two' })
  })

  it('has no button of its own: the dialog’s reset brings the usual second back', () => {
    expect([...part().querySelectorAll('button:not(.k-select)')]).toEqual([line()])
    act(() => chooseCardStay('five'))
    expect(chosen()).toBe('5 seconds')
    press(button('Reset to defaults'))
    expect(cardStay()).toBe('one')
    expect(chosen()).toBe('1 second (usual)')
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('the second row opens on the nearest corner and offers the two places', () => {
    showRows()
    expect(appearsChosen()).toBe('In the nearest corner')
    press(appearsRow().querySelector<HTMLElement>('.k-select')!)

    expect(offered().map((one) => one.textContent)).toEqual(['In the nearest corner', 'Beside the shape'])
  })

  it('a place holds at once and is kept in this browser', () => {
    showRows()
    press(appearsRow().querySelector<HTMLElement>('.k-select')!)
    press(offered().find((one) => one.textContent === 'Beside the shape')!)

    expect(appearsChosen()).toBe('Beside the shape')
    expect(cardAppears()).toBe('beside')
    expect(JSON.parse(localStorage.getItem(APPEARS_KEY)!)).toEqual({ appears: 'beside' })
  })

  it('the dialog’s reset is there for a card beside the shape alone, and brings the corner back', () => {
    expect(button('Reset to defaults').getAttribute('aria-disabled')).toBe('true')
    act(() => chooseCardAppears('beside'))
    expect(button('Reset to defaults').getAttribute('aria-disabled')).toBeNull()

    press(button('Reset to defaults'))
    expect(cardAppears()).toBe('corner')
    expect(appearsChosen()).toBe('In the nearest corner')
    expect(localStorage.getItem(APPEARS_KEY)).toBeNull()
  })
})
