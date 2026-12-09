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
import { flagChoice, resetFlagChoice } from './startEndChoices'
import { LESS_MOTION_ASKED, RESET_FLAGS, SIZE_IS_THE_MOST, START_END_WHOSE } from './StartEndPart'

/**
 * The part "Start and end flags" as Settings draws it: its four rows, what each offers in plain words, that a
 * choice holds at once and is kept, the picture beside the two looks, the sentence for less motion, the reset.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }
/** Whether the system asks for less motion, as the page's `matchMedia` answers. */
let lessMotion = false

/** The part's rows as they say the defaults. */
const DEFAULT_ROWS = ['Shown: Always', 'Motion: Waves a little', 'Start flag: Flag with a play sign', 'End flag: Chequered', 'Size: Large', 'Colour: Green']

const part = () => document.querySelector<HTMLElement>('section[aria-label="Start and end flags"]')!
const rows = () => [...part().querySelectorAll('.settings__flag-row')].map((row) => `${row.querySelector('.k-field__label')?.textContent}: ${row.querySelector('.k-select__value')?.textContent}`)
const press = (el: HTMLElement): void => act(() => el.click())
const foot = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('.k-dialog__foot button')].find((one) => one.textContent === name)!

/** Opens a row's list and answers its choices as they are offered. */
function offeredBy(row: number): HTMLElement[] {
  press(part().querySelectorAll<HTMLElement>('.settings__flag-row .k-select')[row])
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

beforeEach(() => {
  lessMotion = false
  vi.stubGlobal('localStorage', memoryStorage())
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
  it('says first that which shapes wear a flag is the drawing’s', () => {
    open()
    expect(part().querySelector('.settings__part-head')?.textContent).toBe('Start and end flags')
    expect(part().querySelector('.settings__flag-whose')?.textContent).toBe(START_END_WHOSE)
    expect(START_END_WHOSE).toMatch(/^Which shapes are a start point or an end point is part of the drawing: /)
  })

  it('has six rows that say the defaults: shown, waving a little, a play sign, a chequer, Large at the most, green', () => {
    open()
    expect(rows()).toEqual(DEFAULT_ROWS)
  })

  it('offers each row’s choices in plain words', () => {
    open()
    expect(offeredBy(0).map((one) => one.textContent)).toEqual(['Always', 'Never'])
    press(part().querySelectorAll<HTMLElement>('.settings__flag-row .k-select')[0])
    expect(offeredBy(1).map((one) => one.textContent)).toEqual(['Still', 'Waves a little', 'Keeps waving'])
    press(part().querySelectorAll<HTMLElement>('.settings__flag-row .k-select')[1])
    expect(offeredBy(2).map((one) => one.textContent)).toEqual(['Flag with a play sign', 'Plain flag'])
    press(part().querySelectorAll<HTMLElement>('.settings__flag-row .k-select')[2])
    expect(offeredBy(3).map((one) => one.textContent)).toEqual(['Chequered', 'Stop square'])
  })

  it('a pick holds at once and is kept in this browser under superglass.startEnd', () => {
    open()
    pick(1, 'Keeps waving')
    pick(3, 'Stop square')
    expect(rows()).toEqual(['Shown: Always', 'Motion: Keeps waving', 'Start flag: Flag with a play sign', 'End flag: Stop square', 'Size: Large', 'Colour: Green'])
    expect(flagChoice()).toEqual({ ...DEFAULT_CHOICE, motion: 'always', end: 'square' })
    expect(JSON.parse(localStorage.getItem('superglass.startEnd')!)).toEqual({ ...DEFAULT_CHOICE, motion: 'always', end: 'square' })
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

  it('"Size" and "Colour": the pictures beside the rows follow, and the choice is kept', () => {
    open()
    pick(4, 'Medium')
    pick(5, 'Sky blue')
    expect(rows().slice(4)).toEqual(['Size: Medium', 'Colour: Sky blue'])
    expect(flagChoice()).toEqual({ ...DEFAULT_CHOICE, size: 'medium', colour: 'sky' })
    const picture = part().querySelector<HTMLCanvasElement>('canvas.settings__flag')!
    expect([picture.style.width, picture.style.height]).toEqual(['26px', '32px'])
    expect(part().textContent).toContain(SIZE_IS_THE_MOST)
  })

  it('says nothing under "Motion" unless the system asks for less motion; then it says the flags stand still', () => {
    open()
    expect(part().textContent).not.toContain(LESS_MOTION_ASKED)
    takeOutOfPage(page)
    lessMotion = true
    open()
    expect(part().querySelectorAll('.settings__flag-row')[1].textContent).toContain('Your system asks for less motion, so the flags stand still.')
  })

  it('"Reset to defaults" brings the part’s defaults back and keeps nothing', () => {
    open()
    press([...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === 'Look')!)
    pick(0, 'Never')
    expect(foot('Reset to defaults').getAttribute('aria-disabled')).toBeNull()
    press(foot('Reset to defaults'))
    expect(rows()).toEqual(DEFAULT_ROWS)
    expect(localStorage.getItem('superglass.startEnd')).toBeNull()
    expect(foot('Reset to defaults').getAttribute('aria-disabled')).toBe('true')
  })

  it('has a reset of its own, greyed at the defaults: it brings the flags’ defaults back and leaves the mouse’s choices as they are', () => {
    open()
    const own = () => [...part().querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === RESET_FLAGS)!
    expect(own().getAttribute('aria-disabled')).toBe('true')
    act(() => void chooseGesture('pan', 'rightDrag'))
    const mouse = gesturesInUse()
    pick(0, 'Never')
    pick(2, 'Plain flag')
    expect(own().getAttribute('aria-disabled')).toBeNull()
    press(own())
    expect(rows()).toEqual(DEFAULT_ROWS)
    expect(localStorage.getItem('superglass.startEnd')).toBeNull()
    expect(gesturesInUse()).toEqual(mouse)
    expect(mouse.pan).toBe('rightDrag')
    expect(own().getAttribute('aria-disabled')).toBe('true')
  })
})
