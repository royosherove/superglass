// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { SettingsDialog } from './SettingsDialog'
import { DEFAULT_WALLS } from './zoneWallChoice'
import { chooseZoneWalls, resetZoneWalls, zoneWalls } from './zoneWallChoices'
import { RESET_WALLS, SIZE_OF_WALLS, WALLS_NOT_SHOWN, ZONE_WALLS_WHOSE } from './ZoneWallPart'

/**
 * The part "Zone walls" as Settings draws it: its two rows in plain words, the slider worked by the arrow keys,
 * that a choice holds at once and is kept, the picture that follows it, the reset.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.zoneWalls'
let page: { host: HTMLDivElement; root: Root }

const part = () => document.querySelector<HTMLElement>('section[aria-label="Zone walls"]')!
const slider = () => part().querySelector<HTMLElement>('[role="slider"]')!
const sizeSaid = () => part().querySelector('.k-slider__value')?.textContent
const picture = () => part().querySelector<HTMLCanvasElement>('canvas.settings__walls')!
const hints = () => [...part().querySelectorAll('.k-field__hint')].map((hint) => hint.textContent)
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === name)!
const press = (el: HTMLElement): void => act(() => el.click())

function key(name: string): void {
  act(() => {
    slider().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }))
    slider().dispatchEvent(new KeyboardEvent('keyup', { key: name, bubbles: true }))
  })
}

/** Picks a choice of the row "Shown". */
function show(offered: string): void {
  press(part().querySelector<HTMLElement>('.k-select')!)
  press([...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')].find((one) => one.textContent === offered)!)
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas to paint the picture on.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => resetZoneWalls())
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

describe('the part "Zone walls" of Settings', () => {
  it('says what follows its choices and what never does', () => {
    expect(part().querySelector('.settings__part-head')?.textContent).toBe('Zone walls')
    expect(part().querySelector('.settings__flag-whose')?.textContent).toBe(ZONE_WALLS_WHOSE)
    expect(ZONE_WALLS_WHOSE).toMatch(/^A picture or a film of the stage shows the walls as you see them; /)
    expect(ZONE_WALLS_WHOSE).toContain('always have the usual size')
  })

  it('opens on the usual walls: shown always, the slider on its third stop of four, which it calls "Large (usual)"', () => {
    expect(part().querySelector('.k-select__value')?.textContent).toBe('Always')
    expect([slider().getAttribute('aria-valuemin'), slider().getAttribute('aria-valuenow'), slider().getAttribute('aria-valuemax')]).toEqual(['0', '2', '3'])
    expect(slider().getAttribute('aria-valuetext')).toBe('Large (usual)')
    expect(sizeSaid()).toBe('Large (usual)')
    expect(hints()).toEqual([SIZE_OF_WALLS])
    expect(picture().dataset.walls).toBe('1')
  })

  it('the arrow keys move the slider a size at a time; each holds at once, is kept, and the picture follows', () => {
    slider().focus()
    key('ArrowLeft')
    expect(sizeSaid()).toBe('Medium')
    expect(zoneWalls().size).toBe('medium')
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ shown: 'always', size: 'medium' })
    expect(picture().dataset.walls).toBe('0.5')
    key('End')
    expect(sizeSaid()).toBe('Extra large')
    expect(picture().dataset.walls).toBe('1.5')
    key('Home')
    expect(sizeSaid()).toBe('Small')
    expect(picture().dataset.walls).toBe('0.25')
  })

  it('never shown: the picture has no wall, the slider is greyed and says why', () => {
    show('Never')
    expect(zoneWalls().shown).toBe('never')
    expect(picture().dataset.walls).toBe('0')
    expect(slider().getAttribute('aria-disabled')).toBe('true')
    expect(hints()).toEqual([WALLS_NOT_SHOWN])
  })

  it('"Reset the walls" brings the usual walls back and is greyed while they are the usual; the dialog’s reset brings them back too', () => {
    expect(button(RESET_WALLS).getAttribute('aria-disabled')).toBe('true')
    act(() => chooseZoneWalls('size', 'small'))
    expect(button(RESET_WALLS).getAttribute('aria-disabled')).toBeNull()
    press(button(RESET_WALLS))
    expect(zoneWalls()).toEqual(DEFAULT_WALLS)
    expect(localStorage.getItem(KEY)).toBeNull()
    act(() => chooseZoneWalls('shown', 'never'))
    press([...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === 'Look')!)
    press(button('Reset to defaults'))
    expect(zoneWalls()).toEqual(DEFAULT_WALLS)
  })
})
