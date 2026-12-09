// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_MARKER } from '../../hereMarker/choice'
import { COLOUR_SAYS, MARKER_TITLE, MARKER_WHOSE, RESET_MARKER, STANDS_STILL } from '../../hereMarker/words'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { chooseGesture, gesturesInUse, resetGestures } from './choices'
import { chooseMarker, markerInUse, resetMarker } from './markerChoices'
import { SETTINGS_PARTS } from './parts'
import { SettingsDialog } from './SettingsDialog'
import { RESET } from './words'

/**
 * The part "Marker on what is selected" as Settings draws it: where it stands, its five rows in plain words,
 * that a choice holds at once and is kept, that "Never" greys the rows under it, and its own reset.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.marker'
let page: { host: HTMLDivElement; root: Root }

const part = () => document.querySelector<HTMLElement>(`section[aria-label="${MARKER_TITLE}"]`)!
const rowNames = () => [...part().querySelectorAll('.settings__flag-row .k-field__label')].map((label) => label.textContent)
const selects = () => [...part().querySelectorAll<HTMLButtonElement>('.k-select')]
const chosen = () => selects().map((select) => select.querySelector('.k-select__value')?.textContent)
const colour = () => part().querySelector<HTMLButtonElement>('.k-colorfield')!
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === name)!
const press = (el: HTMLElement): void => act(() => el.click())
const offered = () => [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]
const kept = () => JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown

/** Picks a choice of a row that is a list: 0 is "Shown", 1 is "Shape", 2 is "Pulses", 3 is "Size". */
function pick(row: number, name: string): void {
  press(selects()[row])
  press(offered().find((one) => one.textContent === name)!)
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas for the pictures of the other parts.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => {
    resetMarker()
    resetGestures()
  })
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "Marker on what is selected" of Settings', () => {
  it('stands second, after the mouse\'s part, under its heading, and says what the marker is and where it never shows', () => {
    expect(SETTINGS_PARTS.map((one) => one.title).indexOf(MARKER_TITLE)).toBe(1)
    expect(part().querySelector('.settings__part-head')?.textContent).toBe('Marker on what is selected')
    expect(part().querySelector('.settings__flag-whose')?.textContent).toBe(MARKER_WHOSE)
    expect(MARKER_WHOSE).toMatch(/ It is in no picture, film or file of a drawing\.$/)
  })

  it('has five rows, "Shown" first, and opens on a medium drop in the colour of the selection that shows whenever something is selected and pulses when it arrives', () => {
    expect(rowNames()).toEqual(['Shown', 'Shape', 'Colour', 'Pulses', 'Size'])
    expect(chosen()).toEqual(['Whenever something is selected', 'Drop', 'When it arrives', 'Medium'])
    expect(colour().getAttribute('aria-label')).toBe('Colour: Auto')
    expect(colour().querySelector('.k-colorfield__text')?.textContent).toBe('Auto')
  })

  it('wears none of the class the mouse\'s rows are counted by', () => {
    expect(part().querySelectorAll('.settings__row')).toHaveLength(0)
  })

  it('offers "Whenever something is selected" and "Never" under "Shown"', () => {
    press(selects()[0])
    expect(offered().map((one) => one.textContent)).toEqual(['Whenever something is selected', 'Never'])
  })

  it('turns the marker off with "Never", at once and kept: the rows under it are greyed and keep their values', () => {
    pick(1, 'Arrow')
    pick(0, 'Never')
    expect(markerInUse().shown).toBe('never')
    expect(kept()).toEqual({ ...DEFAULT_MARKER, shown: 'never', shape: 'arrow' })
    expect(selects().map((list) => list.disabled)).toEqual([false, true, true, true])
    expect(colour().disabled).toBe(true)
    expect(chosen()).toEqual(['Never', 'Arrow', 'When it arrives', 'Medium'])
    pick(0, 'Whenever something is selected')
    expect([...selects().map((list) => list.disabled), colour().disabled]).toEqual([false, false, false, false, false])
  })

  it('offers a drop, a pin and an arrow under "Shape", each with its picture, and no "None"', () => {
    press(selects()[1])
    expect(offered().map((one) => one.textContent)).toEqual(['Drop', 'Pin', 'Arrow'])
    for (const one of offered()) expect(one.querySelector('svg.settings__marker path')).not.toBeNull()
    const drawn = offered().map((one) => one.querySelector('svg.settings__marker')?.innerHTML)
    expect(new Set(drawn).size).toBe(3)
  })

  it('holds a picked shape at once and keeps it', () => {
    pick(1, 'Pin')
    expect(markerInUse().shape).toBe('pin')
    expect(kept()).toEqual({ ...DEFAULT_MARKER, shape: 'pin' })
    expect(chosen()[1]).toBe('Pin')
  })

  it('offers "Auto" and the four ready colours under "Colour", and says what Auto is and that every marker has two rims', () => {
    expect([...part().querySelectorAll('.k-field__hint')].map((hint) => hint.textContent)).toEqual([COLOUR_SAYS])
    press(colour())
    const palette = document.querySelector('.k-colorpop__palette')!
    expect(palette.querySelector('.k-colorpop__auto > span:last-child')?.textContent).toBe('Auto')
    expect([...palette.querySelectorAll('.k-colorpop__grid [role="radio"]')].map((one) => one.getAttribute('aria-label'))).toEqual(['Pink', 'Sky blue', 'Blue', 'Orange'])
  })

  it('holds a picked colour at once and keeps it', () => {
    press(colour())
    press(document.querySelector<HTMLElement>('.k-colorpop__grid [role="radio"][aria-label="Pink"]')!)
    expect(markerInUse().colour).toBe('#cc79a7')
    expect(kept()).toEqual({ ...DEFAULT_MARKER, colour: '#cc79a7' })
  })

  it('offers "When it arrives" and "Never" under "Pulses", and holds a pick at once and keeps it', () => {
    press(selects()[2])
    expect(offered().map((one) => one.textContent)).toEqual(['When it arrives', 'Never'])
    press(offered()[1])
    expect(markerInUse().pulses).toBe('off')
    expect(kept()).toEqual({ ...DEFAULT_MARKER, pulses: 'off' })
    expect(chosen()[2]).toBe('Never')
  })

  it('says under "Pulses" that the marker stands still, only where the system asks for less motion', () => {
    const hints = () => [...part().querySelectorAll('.k-field__hint')].map((hint) => hint.textContent)
    expect(hints()).not.toContain(STANDS_STILL)
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
    act(() => chooseMarker('shape', 'pin'))
    expect(hints()).toEqual([COLOUR_SAYS, STANDS_STILL])
  })

  it('offers "Small", "Medium" and "Large" under "Size", and holds a pick at once and keeps it', () => {
    press(selects()[3])
    expect(offered().map((one) => one.textContent)).toEqual(['Small', 'Medium', 'Large'])
    press(offered()[2])
    expect(markerInUse().size).toBe('large')
    expect(kept()).toEqual({ ...DEFAULT_MARKER, size: 'large' })
    expect(chosen()[3]).toBe('Large')
  })

  it('greys "Reset the marker" while every choice is its default, and the button keeps the keyboard', () => {
    expect(button(RESET_MARKER).getAttribute('aria-disabled')).toBe('true')
    expect(button(RESET_MARKER).disabled).toBe(false)
    act(() => chooseMarker('shape', 'arrow'))
    expect(button(RESET_MARKER).getAttribute('aria-disabled')).toBeNull()
  })

  it('brings the marker\'s defaults back with "Reset the marker", keeps nothing of it, and leaves a changed mouse gesture changed', () => {
    act(() => {
      chooseMarker('shape', 'arrow')
      chooseMarker('colour', '#cc79a7')
      chooseMarker('pulses', 'off')
      chooseMarker('size', 'large')
      chooseGesture('pan', 'modDrag')
    })
    press(button(RESET_MARKER))
    expect(markerInUse()).toEqual(DEFAULT_MARKER)
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(chosen()).toEqual(['Whenever something is selected', 'Drop', 'When it arrives', 'Medium'])
    expect(gesturesInUse().pan).toBe('modDrag')
  })

  it('goes back to its defaults by the foot\'s "Reset to defaults" on its own tab, and a choice of the mouse stays', () => {
    act(() => {
      chooseMarker('shown', 'never')
      chooseGesture('pan', 'modDrag')
    })
    press([...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === 'Look')!)
    press(button(RESET))
    expect(markerInUse()).toEqual(DEFAULT_MARKER)
    expect(gesturesInUse().pan).toBe('modDrag')
  })
})
