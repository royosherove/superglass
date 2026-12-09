// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CHOICE } from '../../startEnd/flag/choice'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { chooseGesture, gesturesInUse, resetGestures } from './choices'
import { SettingsDialog } from './SettingsDialog'
import { chooseFlag, flagChoice, resetFlagChoice } from './startEndChoices'
import { LESS_MOTION_ASKED, RESET_FLAGS, START_END_WHOSE } from './StartEndPart'

/**
 * The part "Start and end flags" as Settings draws it: one line as the dialog opens, its heading the button that
 * opens its rows and beside it the switch that shows or hides the flags; behind the line its five rows, what each
 * offers in plain words, that a choice holds at once and is kept, the picture beside the two looks, the sentence
 * for less motion, the line that ends the rows, the reset.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.startEnd'
let page: { host: HTMLDivElement; root: Root }
let kept: ReturnType<typeof memoryStorage>
/** Whether the system asks for less motion, as the page's `matchMedia` answers. */
let lessMotion = false

/** The part's rows as they say the defaults. */
const DEFAULT_ROWS = ['Motion: Waves a little', 'Start flag: Flag with a play sign', 'End flag: Chequered', 'Largest size: Large', 'Start flag colour: Green']

const part = () => document.querySelector<HTMLElement>('section[aria-label="Start and end flags"]')!
/** The heading's line: the button that opens and closes the part's rows. */
const line = () => part().querySelector<HTMLButtonElement>('.settings__part-head button')!
/** What stands behind the heading's line: the rows, and the line that ends them. */
const behind = () => document.getElementById(line().getAttribute('aria-controls')!)!
/** The switch beside the heading: whether the flags show. */
const shown = () => part().querySelector<HTMLInputElement>('[role="switch"]')!
const lists = () => [...part().querySelectorAll<HTMLButtonElement>('.settings__flag-row .k-select')]
const rows = () => [...part().querySelectorAll('.settings__flag-row')].map((row) => `${row.querySelector('.k-field__label')?.textContent}: ${row.querySelector('.k-select__value')?.textContent}`)
/** The part's own reset. */
const own = () => [...part().querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === RESET_FLAGS)!
const press = (el: HTMLElement): void => act(() => el.click())
const foot = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('.k-dialog__foot button')].find((one) => one.textContent === name)!

/** Opens a row's list and answers its choices as they are offered. */
function offeredBy(row: number): HTMLElement[] {
  press(lists()[row])
  return [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]
}

function pick(row: number, offered: string): void {
  const option = offeredBy(row).find((one) => one.textContent === offered)
  expect(option, offered).toBeDefined()
  press(option!)
}

function open(): void {
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
}

/** Settings with the part's rows open, as after a press on its heading's line. */
function openRows(): void {
  open()
  press(line())
}

beforeEach(() => {
  lessMotion = false
  kept = memoryStorage()
  vi.stubGlobal('localStorage', kept)
  vi.stubGlobal('matchMedia', () => ({ matches: lessMotion, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas to paint the two pictures on.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => {
    resetGestures()
    resetFlagChoice()
  })
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "Start and end flags" of Settings', () => {
  it('is one line as Settings opens: its heading is a button that says its rows are closed, the switch stands beside it, and its five lists and its reset are in the page, hidden', () => {
    open()
    expect(part().querySelector('.settings__part-head')?.textContent).toBe('Start and end flags')
    expect([line().type, line().getAttribute('aria-expanded')]).toEqual(['button', 'false'])
    expect(part().querySelector('.settings__part-line')?.contains(shown())).toBe(true)
    expect([behind().hidden, lists().filter((list) => behind().contains(list)).length, behind().contains(own()), behind().contains(shown())]).toEqual([true, 5, true, false])
  })

  it('a press on the heading’s line opens its rows and a second press closes them; the rows of "Zone walls" stay closed', () => {
    open()
    const walls = document.querySelector<HTMLButtonElement>('[data-settings-part="zoneWalls"] .settings__part-head button')!
    press(line())
    expect([line().getAttribute('aria-expanded'), behind().hidden, walls.getAttribute('aria-expanded')]).toEqual(['true', false, 'false'])
    press(line())
    expect([line().getAttribute('aria-expanded'), behind().hidden]).toEqual(['false', true])
  })

  it('the switch is named "Start and end flags: shown" and keeps "never" or "always" under the flags’ own key and nothing else; a press turns it and does not open the rows', () => {
    open()
    expect([shown().getAttribute('aria-label'), shown().checked]).toEqual(['Start and end flags: shown', true])
    press(shown())
    expect([shown().checked, flagChoice().shown]).toEqual([false, 'never'])
    expect([...kept.items].map(([key, value]) => [key, JSON.parse(value)])).toEqual([[KEY, { ...DEFAULT_CHOICE, shown: 'never' }]])
    press(shown())
    expect([shown().checked, flagChoice().shown]).toEqual([true, 'always'])
    expect([...kept.items]).toEqual([])
    expect([line().getAttribute('aria-expanded'), behind().hidden]).toEqual(['false', true])
  })

  it('has five rows behind its heading that say the defaults: waving a little, a play sign, a chequer, Large at the most, green', () => {
    open()
    expect(rows()).toEqual(DEFAULT_ROWS)
  })

  it('offers each row’s choices in plain words', () => {
    openRows()
    expect(offeredBy(0).map((one) => one.textContent)).toEqual(['Still', 'Waves a little', 'Keeps waving'])
    press(lists()[0])
    expect(offeredBy(1).map((one) => one.textContent)).toEqual(['Flag with a play sign', 'Plain flag'])
    press(lists()[1])
    expect(offeredBy(2).map((one) => one.textContent)).toEqual(['Chequered', 'Stop square'])
    press(lists()[2])
    expect(offeredBy(3).map((one) => one.textContent)).toEqual(['Large', 'Medium', 'Small'])
    press(lists()[3])
    expect(offeredBy(4).map((one) => one.textContent)).toEqual(['Green', 'Sky blue', 'Orange', 'Pink'])
  })

  it('a pick holds at once and is kept in this browser under superglass.startEnd', () => {
    openRows()
    pick(0, 'Keeps waving')
    pick(2, 'Stop square')
    expect(rows()).toEqual(['Motion: Keeps waving', 'Start flag: Flag with a play sign', 'End flag: Stop square', 'Largest size: Large', 'Start flag colour: Green'])
    expect(flagChoice()).toEqual({ ...DEFAULT_CHOICE, motion: 'always', end: 'square' })
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ ...DEFAULT_CHOICE, motion: 'always', end: 'square' })
  })

  it('shows each flag as it is drawn with the choice, beside the row that chooses it, and says nothing of it to a screen reader', () => {
    open()
    const pictures = [...part().querySelectorAll<HTMLCanvasElement>('canvas.settings__flag')]
    expect(pictures.map((picture) => picture.dataset.flag)).toEqual(['start', 'end'])
    expect(pictures.map((picture) => picture.previousElementSibling?.querySelector('.k-field__label')?.textContent)).toEqual(['Start flag', 'End flag'])
    for (const picture of pictures) {
      expect(picture.getAttribute('aria-hidden')).toBe('true')
      expect([picture.style.width, picture.style.height]).toEqual(['38px', '46px'])
      expect(picture.previousElementSibling?.classList.contains('settings__flag-row')).toBe(true)
    }
  })

  it('"Largest size" and "Start flag colour" keep the fields size and colour: the pictures beside the rows follow, and no sentence stands under either row', () => {
    openRows()
    pick(3, 'Medium')
    pick(4, 'Sky blue')
    expect(rows().slice(3)).toEqual(['Largest size: Medium', 'Start flag colour: Sky blue'])
    expect(flagChoice()).toEqual({ ...DEFAULT_CHOICE, size: 'medium', colour: 'sky' })
    const picture = part().querySelector<HTMLCanvasElement>('canvas.settings__flag')!
    expect([picture.style.width, picture.style.height]).toEqual(['26px', '32px'])
    expect(part().querySelectorAll('.k-field__hint')).toHaveLength(0)
  })

  it('says nothing under "Motion" unless the system asks for less motion; then it says the flags stand still', () => {
    open()
    expect(part().textContent).not.toContain(LESS_MOTION_ASKED)
    takeOutOfPage(page)
    lessMotion = true
    open()
    expect(part().querySelectorAll('.settings__flag-row')[0].textContent).toContain('Your system asks for less motion, so the flags stand still.')
  })

  it('while the flags are not shown its five lists are greyed and keep their values; shown again, they take a choice', () => {
    act(() => {
      chooseFlag('motion', 'always')
      chooseFlag('size', 'small')
    })
    openRows()
    press(shown())
    expect(lists().map((list) => list.disabled)).toEqual([true, true, true, true, true])
    expect(rows()).toEqual(['Motion: Keeps waving', 'Start flag: Flag with a play sign', 'End flag: Chequered', 'Largest size: Small', 'Start flag colour: Green'])
    expect(flagChoice()).toEqual({ ...DEFAULT_CHOICE, shown: 'never', motion: 'always', size: 'small' })
    press(shown())
    expect(lists().map((list) => list.disabled)).toEqual([false, false, false, false, false])
    pick(0, 'Still')
    expect(flagChoice()).toEqual({ ...DEFAULT_CHOICE, motion: 'still', size: 'small' })
  })

  it('ends its open rows with one line: how a shape becomes a start or an end point at the left, the part’s reset at the right', () => {
    open()
    const end = behind().lastElementChild!
    expect([...end.children].map((one) => `${one.tagName}: ${one.textContent}`)).toEqual([`P: ${START_END_WHOSE}`, `BUTTON: ${RESET_FLAGS}`])
    expect(START_END_WHOSE).toBe('Right click a shape to make it a start or an end point.')
    expect(part().querySelectorAll('p')).toHaveLength(1)
  })

  it('"Reset to defaults" brings the part’s defaults back and keeps nothing', () => {
    open()
    press([...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === 'Look')!)
    press(shown())
    expect(foot('Reset to defaults').getAttribute('aria-disabled')).toBeNull()
    press(foot('Reset to defaults'))
    expect([shown().checked, rows()]).toEqual([true, DEFAULT_ROWS])
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(foot('Reset to defaults').getAttribute('aria-disabled')).toBe('true')
  })

  it('has a reset of its own, greyed at the defaults: it brings the flags’ defaults back and leaves the mouse’s choices as they are', () => {
    openRows()
    expect(own().getAttribute('aria-disabled')).toBe('true')
    act(() => void chooseGesture('pan', 'rightDrag'))
    const mouse = gesturesInUse()
    pick(1, 'Plain flag')
    press(shown())
    expect(own().getAttribute('aria-disabled')).toBeNull()
    press(own())
    expect([shown().checked, rows()]).toEqual([true, DEFAULT_ROWS])
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(gesturesInUse()).toEqual(mouse)
    expect(mouse.pan).toBe('rightDrag')
    expect(own().getAttribute('aria-disabled')).toBe('true')
  })
})
