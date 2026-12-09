// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { chooseGesture, gesturesInUse, resetGestures } from './choices'
import { SETTINGS_PARTS } from './parts'
import { SettingsDialog } from './SettingsDialog'
import { TEXT_STEPS, USUAL } from './textSizeChoice'
import { chooseTextSize, resetTextSize, textSizeInUse } from './textSizeChoices'
import { LARGER_STILL, NOT_KEPT, TEXT_SIZE_TITLE, USUAL_TEXT_SIZE } from './TextSizePart'
import { RESET } from './words'

/**
 * The part "Interface text size" as Settings draws it: where it stands, its one row of four sizes side by side,
 * that a choice holds at once by a press and by the arrows, that the row stays under the hand, and its reset.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.textSize'
let page: { host: HTMLDivElement; root: Root }

const part = () => document.querySelector<HTMLElement>(`section[aria-label="${TEXT_SIZE_TITLE}"]`)!
const said = () => [...part().querySelectorAll('p')].map((p) => p.textContent)
const row = () => part().querySelector<HTMLElement>('.settings__flag-rows')!
const options = () => [...part().querySelectorAll<HTMLButtonElement>('[role="radio"]')]
const option = (name: string) => options().find((one) => one.textContent === name)!
const chosen = () => options().find((one) => one.getAttribute('aria-checked') === 'true')?.textContent
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === name)!
const press = (el: HTMLElement): void => act(() => el.click())
const key = (name: string): void => act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
const kept = () => JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown
/** Draws the dialog and shows the tab that the part stands on. */
const draw = (): void => {
  act(() => page.root.render(<SettingsDialog />))
  press([...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === 'Look')!)
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas for the pictures of the other parts.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => {
    resetTextSize()
    resetGestures()
  })
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "Interface text size" of Settings', () => {
  beforeEach(draw)

  it('stands last of the choices about the window itself, before the agent\'s two parts, under its heading, and says what it reaches and what never follows it', () => {
    expect(SETTINGS_PARTS.at(-3)?.title).toBe(TEXT_SIZE_TITLE)
    expect(part().querySelector('.settings__part-head')?.textContent).toBe('Interface text size')
    expect(said()[0]).toBe(
      'How large the words of this window are: its menus, bars, panels, dialogs and messages. The drawing does not change: its zoom is its own, and so are the words on shapes and what you export.',
    )
  })

  it('has one row, "Size", of four sizes side by side with the usual one chosen, and under it where larger still is found', () => {
    expect([...part().querySelectorAll('.settings__flag-row .k-field__label')].map((label) => label.textContent)).toEqual(['Size'])
    expect(options().map((one) => one.textContent)).toEqual(TEXT_STEPS.map((step) => step.said))
    expect(options().map((one) => one.textContent)).toEqual(['Usual', '115%', '130%', '150%'])
    expect(chosen()).toBe('Usual')
    expect(part().querySelector('[role="radiogroup"]')?.classList.contains('k-seg--fill')).toBe(true)
    expect(said()).toEqual([said()[0], LARGER_STILL])
    expect(LARGER_STILL).toContain('your browser’s own zoom from its menu, and come back by the same menu')
  })

  it('holds a pressed size at once: on the page, in the row and in what the browser keeps', () => {
    press(option('130%'))
    expect(textSizeInUse()).toEqual({ step: '130' })
    expect(chosen()).toBe('130%')
    expect(document.documentElement.getAttribute('data-text-size')).toBe('130')
    expect(document.documentElement.style.getPropertyValue('--text-md')).toBe('17px')
    expect(kept()).toEqual({ step: '130' })
  })

  it('is one stop of Tab whose arrows, Home and End move and choose', () => {
    expect(options().map((one) => one.tabIndex)).toEqual([0, -1, -1, -1])
    act(() => option('Usual').focus())
    key('ArrowRight')
    expect([textSizeInUse().step, document.activeElement?.textContent]).toEqual(['115', '115%'])
    key('End')
    expect([textSizeInUse().step, document.activeElement?.textContent]).toEqual(['150', '150%'])
    key('ArrowLeft')
    expect(textSizeInUse().step).toBe('130')
    key('Home')
    expect([textSizeInUse(), kept()]).toEqual([USUAL, null])
  })

  it('stops at its ends: Right or Down on the largest size and Left or Up on the usual one choose nothing', () => {
    act(() => option('Usual').focus())
    key('ArrowLeft')
    key('ArrowUp')
    expect([textSizeInUse(), document.activeElement?.textContent]).toEqual([USUAL, 'Usual'])
    key('End')
    key('ArrowRight')
    key('ArrowDown')
    expect([textSizeInUse().step, document.activeElement?.textContent]).toEqual(['150', '150%'])
    key('ArrowUp')
    expect(textSizeInUse().step).toBe('130')
  })

  it('greys "Usual interface text size" at the usual size, and the button keeps the keyboard', () => {
    expect(button(USUAL_TEXT_SIZE).getAttribute('aria-disabled')).toBe('true')
    expect(button(USUAL_TEXT_SIZE).disabled).toBe(false)
    act(() => chooseTextSize('115'))
    expect(button(USUAL_TEXT_SIZE).getAttribute('aria-disabled')).toBeNull()
  })

  it('brings the usual size back with its own reset, keeps nothing of it, and leaves a changed mouse gesture changed', () => {
    act(() => {
      chooseTextSize('150')
      chooseGesture('pan', 'modDrag')
    })
    press(button(USUAL_TEXT_SIZE))
    expect([textSizeInUse(), kept(), chosen()]).toEqual([USUAL, null, 'Usual'])
    expect(document.documentElement.hasAttribute('data-text-size')).toBe(false)
    expect(gesturesInUse().pan).toBe('modDrag')
  })

  it('goes back to the usual size by the foot’s "Reset to defaults" on its own tab, and a choice of the mouse stays', () => {
    act(() => {
      chooseTextSize('130')
      chooseGesture('pan', 'modDrag')
    })
    press(button(RESET))
    expect(textSizeInUse()).toEqual(USUAL)
    expect(gesturesInUse().pan).toBe('modDrag')
    expect(document.querySelector('.settings__defaults')?.textContent).toBe('The defaults are back.')
  })
})

describe('the row under the hand that chose', () => {
  /** The row as a page lays it: at `tops` in the window, one after the other, each time it is asked. */
  function rowAt(...tops: number[]): void {
    const asked = vi.spyOn(row(), 'getBoundingClientRect')
    for (const top of tops) asked.mockReturnValueOnce({ top } as DOMRect)
  }

  /** The box of the dialog that scrolls, as the app's sheet makes it. */
  function scrollingBox(): HTMLElement {
    const box = part().parentElement!
    box.style.overflowY = 'auto'
    Object.defineProperty(box, 'scrollTop', { value: 200, writable: true })
    return box
  }

  beforeEach(draw)

  it('stays where it was pressed: the dialog scrolls by as much as the larger words above pushed the row down, and the row is then shown whole by the least move', () => {
    const box = scrollingBox()
    const intoView = vi.spyOn(row(), 'scrollIntoView')
    rowAt(300, 420)
    press(option('150%'))
    expect(box.scrollTop).toBe(320)
    expect(intoView).toHaveBeenCalledWith({ block: 'nearest' })
  })

  it('comes back up with smaller words, by the part’s reset too', () => {
    act(() => chooseTextSize('150'))
    const box = scrollingBox()
    rowAt(300, 180)
    press(button(USUAL_TEXT_SIZE))
    expect(box.scrollTop).toBe(80)
  })
})

describe('in a browser that keeps nothing for the page', () => {
  it('says under the row that the size lasts until the page is closed', () => {
    vi.stubGlobal('localStorage', {
      ...memoryStorage(),
      setItem: () => {
        throw new Error('nothing is kept')
      },
    })
    draw()
    expect(said()).toEqual([said()[0], NOT_KEPT, LARGER_STILL])
    expect(NOT_KEPT).toBe('This browser keeps nothing for this page: the size lasts until the page is closed.')
  })
})
