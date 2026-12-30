// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { DEFAULT_GESTURES } from '../../pointer/gestures'
import { chooseGesture, gesturesInUse, resetGestures } from './choices'
import { chooseLoopArch, loopArchAtDefault, resetLoopArch } from './loopArchChoices'
import { SETTINGS_PARTS } from './parts'
import { SettingsDialog } from './SettingsDialog'
import { TEXT_STEPS, USUAL } from './textSizeChoice'
import { chooseTextSize, resetTextSize, textSizeInUse } from './textSizeChoices'
import { LARGER_STILL, NOT_KEPT, TEXT_SIZE_TITLE } from './TextSizePart'
import { RESET } from './words'

/**
 * The part "Interface text size" as Settings draws it: where it stands, its four sizes side by side on the
 * heading's line, that a choice holds at once by a press and by the arrows, what it says under the line and when,
 * and the way back to the usual size.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.textSize'
let page: { host: HTMLDivElement; root: Root }

const part = () => document.querySelector<HTMLElement>(`section[aria-label="${TEXT_SIZE_TITLE}"]`)!
const said = () => [...part().querySelectorAll('p')].map((p) => p.textContent)
const options = () => [...part().querySelectorAll<HTMLButtonElement>('[role="radio"]')]
const option = (name: string) => options().find((one) => one.textContent === name)!
const chosen = () => options().find((one) => one.getAttribute('aria-checked') === 'true')?.textContent
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === name)!
const press = (el: HTMLElement): void => act(() => el.click())
const key = (name: string): void => act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
const kept = () => JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown
/** Draws the dialog, which opens on the tab that the part stands on. */
const draw = (): void => act(() => void page.root.render(<SettingsDialog />))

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
    resetLoopArch()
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

  it('stands last of the choices about the window itself, before the text sizes on a drawing’s lines, shapes and layer names, the drawing look and the agent\'s four parts, and first on the tab "General", which Settings opens on, under its heading; at the usual size it says no sentence', () => {
    expect(SETTINGS_PARTS.at(-9)?.title).toBe(TEXT_SIZE_TITLE)
    expect(document.querySelector('[role="tabpanel"]:not([hidden])')?.firstElementChild).toBe(part())
    expect(part().querySelector('.settings__part-head')?.textContent).toBe('Interface text size')
    expect(said()).toEqual([])
  })

  it('has its four sizes on the heading\'s line, side by side with the usual one chosen, and the heading names them: no label "Size"', () => {
    const line = part().firstElementChild!
    const heading = line.querySelector('.settings__part-head')
    const sizes = line.querySelector('[role="radiogroup"]')
    expect(line.className).toBe('settings__part-line')
    expect([...line.querySelectorAll('[role="radio"]')].map((one) => one.textContent)).toEqual(TEXT_STEPS.map((step) => step.said))
    expect(options().map((one) => one.textContent)).toEqual(['Usual', '115%', '130%', '150%'])
    expect(chosen()).toBe('Usual')
    expect(sizes?.classList.contains('k-seg--fill')).toBe(true)
    expect([heading?.textContent, document.getElementById(sizes?.getAttribute('aria-labelledby') ?? '')]).toEqual(['Interface text size', heading])
    expect(part().querySelector('.k-field__label')).toBeNull()
  })

  it('says where larger still is found at 150% and at no other size', () => {
    for (const { step } of TEXT_STEPS) {
      act(() => chooseTextSize(step))
      expect(said(), step).toEqual(step === '150' ? [LARGER_STILL] : [])
    }
    expect(LARGER_STILL).toBe('For larger still, use the zoom in your browser’s own menu.')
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

  it('has no button of its own: a press on "Usual", the first of the four, brings the usual size back, keeps nothing of it, and leaves a changed mouse gesture changed', () => {
    act(() => {
      chooseTextSize('150')
      chooseGesture('pan', 'modDrag')
    })
    expect(part().querySelectorAll('button:not([role="radio"])')).toHaveLength(0)
    expect(options()[0].textContent).toBe('Usual')
    press(option('Usual'))
    expect([textSizeInUse(), kept(), chosen()]).toEqual([USUAL, null, 'Usual'])
    expect(document.documentElement.hasAttribute('data-text-size')).toBe(false)
    expect(gesturesInUse().pan).toBe('modDrag')
  })

  it('goes back to the usual size by the foot’s "Reset this tab to defaults" on its own tab, where a choice of the mouse goes back with it, and a choice of "Look" stays', () => {
    act(() => {
      chooseTextSize('130')
      chooseGesture('pan', 'modDrag')
      chooseLoopArch('wayBack')
    })
    press(button(RESET))
    expect(textSizeInUse()).toEqual(USUAL)
    expect(gesturesInUse()).toEqual(DEFAULT_GESTURES)
    expect(loopArchAtDefault()).toBe(false)
    expect(document.querySelector('.settings__defaults')?.textContent).toBe('The defaults are back.')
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
    expect(said()).toEqual([NOT_KEPT])
    expect(NOT_KEPT).toBe('This browser keeps nothing for this page: the size lasts until the page is closed.')
  })
})
