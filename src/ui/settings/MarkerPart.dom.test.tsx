// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_MARKER } from '../../hereMarker/choice'
import { AFTER_GOING, COLOUR_SAYS, MARKER_TITLE, MARKER_WHOSE, RESET_MARKER, STANDS_STILL } from '../../hereMarker/words'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { TITLE } from '../../visited/words'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { BY_NAME_DIALOG } from '../connectTo/words'
import { chooseGesture, gesturesInUse, resetGestures } from './choices'
import { chooseMarker, markerInUse, resetMarker } from './markerChoices'
import { MARKER_PART } from './MarkerPart'
import { openSettingsAt } from './openAt'
import { SETTINGS_PARTS } from './parts'
import { SettingsDialog } from './SettingsDialog'
import { RESET } from './words'

/**
 * The part "Marker on what is selected" as Settings draws it: one line as the dialog opens, its heading the
 * button that opens its rows and beside it the switch that shows or hides the marker; behind the line its five
 * rows in plain words, a choice that holds at once and is kept, the line that ends the rows, and the reset.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.marker'
let page: { host: HTMLDivElement; root: Root }
let browser: ReturnType<typeof memoryStorage>

const part = () => document.querySelector<HTMLElement>(`section[aria-label="${MARKER_TITLE}"]`)!
/** The heading's line: the button that opens and closes the part's rows. */
const line = () => part().querySelector<HTMLButtonElement>('.settings__part-head button')!
const rows = () => document.getElementById(line().getAttribute('aria-controls')!)!
/** The switch beside the heading: whether the marker shows. */
const shown = () => part().querySelector<HTMLInputElement>('[role="switch"]')!
const rowNames = () => [...part().querySelectorAll('.settings__flag-row .k-field__label')].map((label) => label.textContent)
const selects = () => [...part().querySelectorAll<HTMLButtonElement>('.k-select')]
const chosen = () => selects().map((select) => select.querySelector('.k-select__value')?.textContent)
const colour = () => part().querySelector<HTMLButtonElement>('.k-colorfield')!
const hints = () => [...part().querySelectorAll('.k-field__hint')].map((hint) => hint.textContent)
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === name)!
const press = (el: HTMLElement): void => act(() => el.click())
const offered = () => [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]
const kept = () => JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown

/** Opens the part's rows where they are closed, as a person does before a row can be pressed. */
function open(): void {
  if (rows().hidden) press(line())
}

/** Picks a choice of a row that is a list: 0 is "Shape", 1 is "Pulses", 2 is "Size", 3 is "Appears". */
function pick(row: number, name: string): void {
  open()
  press(selects()[row])
  press(offered().find((one) => one.textContent === name)!)
}

function key(name: string, on: HTMLElement): void {
  act(() => {
    on.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }))
    on.dispatchEvent(new KeyboardEvent('keyup', { key: name, bubbles: true }))
  })
}

beforeEach(() => {
  browser = memoryStorage()
  vi.stubGlobal('localStorage', browser)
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
  // Closed while it is still in the page: the dialog then forgets the part it was asked to open at.
  act(() => useUI.getState().openDialog(null))
  takeOutOfPage(page)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "Marker on what is selected" of Settings', () => {
  it('stands second, after the mouse\'s part, and is one line as Settings opens: its heading is a button that says its rows are closed, the switch stands beside it, and the rows are in the page, hidden', () => {
    expect(SETTINGS_PARTS.map((one) => one.title).indexOf(MARKER_TITLE)).toBe(1)
    expect(part().querySelector('.settings__part-head')?.textContent).toBe('Marker on what is selected')
    expect([line().type, line().getAttribute('aria-expanded')]).toEqual(['button', 'false'])
    expect(part().querySelector('.settings__part-line')?.contains(shown())).toBe(true)
    expect([rows().hidden, rows().contains(selects()[0]), rows().contains(colour()), rows().contains(button(RESET_MARKER)), rows().contains(shown())]).toEqual([true, true, true, true, false])
  })

  it('a press on the heading’s line opens its rows, and a second press closes them', () => {
    press(line())
    expect([line().getAttribute('aria-expanded'), rows().hidden]).toEqual(['true', false])
    press(line())
    expect([line().getAttribute('aria-expanded'), rows().hidden]).toEqual(['false', true])
  })

  it('opened at the part, Settings shows "Look" with the rows open and the keyboard on the heading’s line', () => {
    act(() => useUI.getState().openDialog(null))
    act(() => openSettingsAt(MARKER_PART.id))
    expect(document.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('Look')
    expect([line().getAttribute('aria-expanded'), rows().hidden]).toEqual(['true', false])
    expect(document.activeElement).toBe(line())
  })

  it('the switch is named "Marker on what is selected: shown" and keeps "never" or "always" under the marker’s own key and nothing else; a press and Enter turn it, and neither opens the rows', () => {
    expect([shown().getAttribute('aria-label'), shown().checked]).toEqual(['Marker on what is selected: shown', true])
    press(shown())
    expect([shown().checked, markerInUse().shown]).toEqual([false, 'never'])
    expect([...browser.items]).toEqual([[KEY, JSON.stringify({ ...DEFAULT_MARKER, shown: 'never' })]])
    key('Enter', shown())
    expect([shown().checked, markerInUse().shown]).toEqual([true, 'always'])
    expect([...browser.items]).toEqual([])
    expect([line().getAttribute('aria-expanded'), rows().hidden]).toEqual(['false', true])
  })

  it('has five rows behind its heading, and opens on a medium drop in the colour of the selection that is shown, pulses when it arrives and appears whenever something is selected', () => {
    expect(rowNames()).toEqual(['Shape', 'Colour', 'Pulses', 'Size', 'Appears'])
    expect([shown().checked, ...chosen()]).toEqual([true, 'Drop', 'When it arrives', 'Medium', 'On every selection'])
    expect(colour().getAttribute('aria-label')).toBe('Colour: Auto')
    expect(colour().querySelector('.k-colorfield__text')?.textContent).toBe('Auto')
  })

  it('wears none of the class the mouse\'s rows are counted by', () => {
    expect(part().querySelectorAll('.settings__row')).toHaveLength(0)
  })

  it('turns the marker off by the switch, at once and kept: the rows behind the heading are greyed and keep their values', () => {
    pick(0, 'Arrow')
    press(shown())
    expect(markerInUse().shown).toBe('never')
    expect(kept()).toEqual({ ...DEFAULT_MARKER, shown: 'never', shape: 'arrow' })
    expect([...selects().map((list) => list.disabled), colour().disabled]).toEqual([true, true, true, true, true])
    expect(chosen()).toEqual(['Arrow', 'When it arrives', 'Medium', 'On every selection'])
    press(shown())
    expect([...selects().map((list) => list.disabled), colour().disabled]).toEqual([false, false, false, false, false])
  })

  it('offers a drop, a pin and an arrow under "Shape", each with its picture, and no "None"', () => {
    open()
    press(selects()[0])
    expect(offered().map((one) => one.textContent)).toEqual(['Drop', 'Pin', 'Arrow'])
    for (const one of offered()) expect(one.querySelector('svg.settings__marker path')).not.toBeNull()
    const drawn = offered().map((one) => one.querySelector('svg.settings__marker')?.innerHTML)
    expect(new Set(drawn).size).toBe(3)
  })

  it('holds a picked shape at once and keeps it', () => {
    pick(0, 'Pin')
    expect(markerInUse().shape).toBe('pin')
    expect(kept()).toEqual({ ...DEFAULT_MARKER, shape: 'pin' })
    expect(chosen()[0]).toBe('Pin')
  })

  it('offers "Auto" and the four ready colours under "Colour", and says in one sentence what Auto is', () => {
    expect(hints()).toEqual([COLOUR_SAYS])
    expect(COLOUR_SAYS).toBe('Auto is the colour of the selection.')
    open()
    press(colour())
    const palette = document.querySelector('.k-colorpop__palette')!
    expect(palette.querySelector('.k-colorpop__auto > span:last-child')?.textContent).toBe('Auto')
    expect([...palette.querySelectorAll('.k-colorpop__grid [role="radio"]')].map((one) => one.getAttribute('aria-label'))).toEqual(['Pink', 'Sky blue', 'Blue', 'Orange'])
  })

  it('holds a picked colour at once and keeps it', () => {
    open()
    press(colour())
    press(document.querySelector<HTMLElement>('.k-colorpop__grid [role="radio"][aria-label="Pink"]')!)
    expect(markerInUse().colour).toBe('#cc79a7')
    expect(kept()).toEqual({ ...DEFAULT_MARKER, colour: '#cc79a7' })
  })

  it('offers "When it arrives", "Always" and "Never" under "Pulses", and holds a pick at once and keeps it', () => {
    open()
    press(selects()[1])
    expect(offered().map((one) => one.textContent)).toEqual(['When it arrives', 'Always', 'Never'])
    press(offered()[1])
    expect(markerInUse().pulses).toBe('showing')
    expect(kept()).toEqual({ ...DEFAULT_MARKER, pulses: 'showing' })
    expect(chosen()[1]).toBe('Always')
  })

  it('says under "Pulses" that the marker stands still, only where the system asks for less motion', () => {
    expect(hints()).not.toContain(STANDS_STILL)
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
    act(() => chooseMarker('shape', 'pin'))
    expect(hints()).toEqual([COLOUR_SAYS, STANDS_STILL])
    expect(STANDS_STILL).toBe('Your system asks for less motion, so the marker stands still.')
  })

  it('offers "Small", "Medium" and "Large" under "Size", and holds a pick at once and keeps it', () => {
    open()
    press(selects()[2])
    expect(offered().map((one) => one.textContent)).toEqual(['Small', 'Medium', 'Large'])
    press(offered()[2])
    expect(markerInUse().size).toBe('large')
    expect(kept()).toEqual({ ...DEFAULT_MARKER, size: 'large' })
    expect(chosen()[2]).toBe('Large')
  })

  it('offers "On every selection" and "After going to an item" under "Appears", the last row, and holds a pick at once and keeps it', () => {
    open()
    press(selects()[3])
    expect(offered().map((one) => one.textContent)).toEqual(['On every selection', 'After going to an item'])
    press(offered()[1])
    expect(markerInUse().appears).toBe('going')
    expect(kept()).toEqual({ ...DEFAULT_MARKER, appears: 'going' })
    expect(chosen()[3]).toBe('After going to an item')
  })

  it('says under "Appears" what a going is, by the names the app has for each way, only while "After going to an item" is chosen', () => {
    expect(hints()).toEqual([COLOUR_SAYS])
    pick(3, 'After going to an item')
    expect(hints()).toEqual([COLOUR_SAYS, AFTER_GOING])
    for (const name of [BY_NAME_DIALOG, TITLE.back, TITLE.forward]) expect(AFTER_GOING).toContain(name)
    pick(3, 'On every selection')
    expect(hints()).toEqual([COLOUR_SAYS])
  })

  it('ends its rows with one line: where the marker never shows at the left, the part’s reset at the right; no sentence stands over the rows', () => {
    const end = rows().lastElementChild!
    expect([...end.children].map((one) => `${one.tagName}: ${one.textContent}`)).toEqual([`P: ${MARKER_WHOSE}`, `BUTTON: ${RESET_MARKER}`])
    expect(MARKER_WHOSE).toBe('Never in a picture, film or file of a drawing.')
    expect(rows().firstElementChild?.matches('.settings__flag-rows')).toBe(true)
    expect(part().querySelectorAll('.settings__flag-whose')).toHaveLength(1)
  })

  it('greys "Reset the marker" while every choice is its default, and the button keeps the keyboard', () => {
    expect(button(RESET_MARKER).getAttribute('aria-disabled')).toBe('true')
    expect(button(RESET_MARKER).disabled).toBe(false)
    act(() => chooseMarker('shape', 'arrow'))
    expect(button(RESET_MARKER).getAttribute('aria-disabled')).toBeNull()
  })

  it('brings the marker\'s defaults back with "Reset the marker", keeps nothing of it, and leaves a changed mouse gesture changed', () => {
    act(() => {
      chooseMarker('shown', 'never')
      chooseMarker('shape', 'arrow')
      chooseMarker('colour', '#cc79a7')
      chooseMarker('pulses', 'off')
      chooseMarker('size', 'large')
      chooseMarker('appears', 'going')
      chooseGesture('pan', 'modDrag')
    })
    open()
    press(button(RESET_MARKER))
    expect(markerInUse()).toEqual(DEFAULT_MARKER)
    expect(localStorage.getItem(KEY)).toBeNull()
    expect([shown().checked, ...chosen()]).toEqual([true, 'Drop', 'When it arrives', 'Medium', 'On every selection'])
    expect(gesturesInUse().pan).toBe('modDrag')
  })

  it('goes back to its defaults by the foot\'s "Reset this tab to defaults" on its own tab, and a choice of the mouse stays', () => {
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
