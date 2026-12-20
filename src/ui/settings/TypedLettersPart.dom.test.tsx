// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setSingleKeysEnabled, singleKeysEnabled } from '../../commands/registry'
import { DEFAULT_GESTURES } from '../../pointer/gestures'
import { startShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { memoryStorage } from '../../store/testkit'
import { chooseTypedLetters, resetTypedLetters, typedLetters } from '../../store/typedLetters'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { chooseGesture, gesturesInUse, resetGestures } from './choices'
import { SettingsDialog } from './SettingsDialog'
import { layLettersSay } from './typedLettersSay'
import { RESET } from './words'

/**
 * The part "Typing on the drawing" of Settings, as the dialog draws it on "General" in the simple interface: the heading
 * with three choices beside it and one line under them, which says what its sayer answers; what a choice keeps;
 * the choices while single-key shortcuts are off; the reset of the tab's foot; and the advanced interface,
 * where the part is not in the page.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The keys of the browser: the choice of the letters, that the sentence about them was said once, and the switch of single-key shortcuts. */
const [KEPT, SAID, SINGLE_KEYS] = ['superglass.lean.letters', 'superglass.lean.lettersSaid', 'superglass.singleKeys']

let page: { host: HTMLDivElement; root: Root }

const mouse = () => document.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!
const part = () => document.querySelector<HTMLElement>('[data-settings-part="typedLetters"]')!
const choices = () => [...part().querySelectorAll<HTMLButtonElement>('[role="radio"]')]
const chosen = () => choices().find((one) => one.getAttribute('aria-checked') === 'true')?.textContent
const says = () => part().querySelector('p')!
const reset = () => [...document.querySelectorAll<HTMLButtonElement>('.k-dialog__foot button')].find((one) => one.textContent === RESET)!
const greyed = () => reset().getAttribute('aria-disabled') === 'true'
const press = (el: HTMLElement): void => act(() => el.click())
const keptKeys = () => Array.from({ length: localStorage.length }, (_, at) => localStorage.key(at)).sort()

/** A sayer that stands in for the simple interface's: it answers by the choice and by the switch, as that one does. */
const standIn = (): string => `${typedLetters()} while single keys are ${singleKeysEnabled() ? 'on' : 'off'}`

/** Settings opened in an interface, on "General", which shows first. */
function open(inUse: Shell): void {
  act(() => startShell(inUse))
  act(() => useUI.getState().openDialog('settings'))
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas for the pictures of the other parts.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  page = placeInPage()
  act(() => page.root.render(<SettingsDialog />))
})

// What a row chose goes back, passed or failed: the keepers hold their choices for the whole file.
afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  takeOutOfPage(page)
  act(() => {
    startShell('lean')
    resetTypedLetters()
    resetGestures()
    setSingleKeysEnabled(true)
    layLettersSay(null)
  })
  startShell('full')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "Typing on the drawing" of Settings, in the simple interface', () => {
  it('stands on "General" between the interface text size and the mouse: its heading with three choices beside it, named by the heading, "Adds a shape" chosen in a browser that kept nothing, and one polite line under them that is empty until its sayer is laid; no fold, no row and no button of its own', () => {
    open('lean')
    expect([...mouse().querySelectorAll('[data-settings-part]')].map((one) => one.getAttribute('data-settings-part'))).toEqual(['textSize', 'typedLetters', 'pointer', 'cardStay'])
    const [line, under] = [...part().children]
    expect(part().children).toHaveLength(2)
    expect([line.className, line.children.length, line.firstElementChild?.tagName, line.firstElementChild?.textContent]).toEqual(['settings__part-line', 2, 'H3', 'Typing on the drawing'])
    expect(line.lastElementChild?.getAttribute('role')).toBe('radiogroup')
    expect(line.lastElementChild?.getAttribute('aria-labelledby')).toBe(line.firstElementChild?.id)
    expect(choices().map((one) => one.textContent)).toEqual(['Adds a shape', 'Finds a shape', 'Runs shortcuts'])
    expect(under).toBe(says())
    expect([under.tagName, under.textContent, under.getAttribute('role'), under.getAttribute('aria-live')]).toEqual(['P', '', 'status', 'polite'])
    // The class by which the stylesheet keeps the line close to the line over it and its sentence close under it.
    expect(under.className).toBe('settings__flag-whose settings__letters-say')
    expect(part().querySelectorAll('button, [role="switch"], input, select, p')).toHaveLength(4)
    expect([chosen(), typedLetters(), localStorage.getItem(KEPT)]).toEqual(['Adds a shape', 'shape', null])
    // One stop of Tab: the chosen one; the arrow keys go to the others.
    expect(choices().map((one) => one.tabIndex)).toEqual([0, -1, -1])
  })

  it('says under the choices what its sayer answers from the moment the sayer is laid, and again when the choice turns and when the switch of single-key shortcuts does', () => {
    open('lean')
    act(() => layLettersSay(standIn))
    const first = says().textContent
    expect(first).toBe(standIn())
    press(choices()[1])
    const second = says().textContent
    expect([second, second === first]).toEqual([standIn(), false])
    press(choices()[2])
    const third = says().textContent
    expect([third, third === second]).toEqual([standIn(), false])
    act(() => setSingleKeysEnabled(false))
    expect([says().textContent, says().textContent === third]).toEqual([standIn(), false])
  })

  it('a press on "Finds a shape" or on "Runs shortcuts" holds at once and is kept under one key of the browser, as the one word of the choice; a choice made elsewhere turns the line, and "Adds a shape" keeps nothing', () => {
    open('lean')
    const keptAsItOpens = keptKeys()
    press(choices()[1])
    expect([chosen(), typedLetters(), localStorage.getItem(KEPT)]).toEqual(['Finds a shape', 'find', 'find'])
    expect(keptKeys().filter((key) => !keptAsItOpens.includes(key))).toEqual([KEPT])
    press(choices()[2])
    expect([chosen(), typedLetters(), localStorage.getItem(KEPT)]).toEqual(['Runs shortcuts', 'shortcuts', 'shortcuts'])
    expect(keptKeys().filter((key) => !keptAsItOpens.includes(key))).toEqual([KEPT])
    act(() => chooseTypedLetters('find'))
    expect([chosen(), localStorage.getItem(KEPT)]).toEqual(['Finds a shape', 'find'])
    act(() => chooseTypedLetters('shape'))
    expect([chosen(), localStorage.getItem(KEPT)]).toEqual(['Adds a shape', null])
    expect(keptKeys()).toEqual(keptAsItOpens)
  })

  it('with single-key shortcuts off all three choices are greyed with the one that was made still shown, Tab stops on none and a press changes nothing; turned on again under the open Settings they are live', () => {
    open('lean')
    press(choices()[1])
    act(() => setSingleKeysEnabled(false))
    expect(choices().map((one) => [one.disabled, one.tabIndex])).toEqual([[true, -1], [true, -1], [true, -1]])
    expect([part().querySelector('[role="radiogroup"]')?.getAttribute('aria-disabled'), chosen()]).toEqual(['true', 'Finds a shape'])
    press(choices()[0])
    press(choices()[2])
    expect([chosen(), typedLetters()]).toEqual(['Finds a shape', 'find'])
    act(() => setSingleKeysEnabled(true))
    expect(choices().map((one) => [one.disabled, one.tabIndex])).toEqual([[false, -1], [false, 0], [false, -1]])
    press(choices()[0])
    expect(chosen()).toBe('Adds a shape')
  })

  it('"Reset this tab to defaults" on "General" is lit by "Finds a shape" and by "Runs shortcuts", also while single-key shortcuts are off, and brings "Adds a shape" back with nothing kept; it leaves single-key shortcuts off, and what the browser keeps of the sentence said once neither lights it nor is forgotten by it', () => {
    localStorage.setItem(SAID, 'on')
    open('lean')
    expect(greyed()).toBe(true)
    press(choices()[2])
    expect(greyed()).toBe(false)
    press(choices()[1])
    expect(greyed()).toBe(false)
    act(() => setSingleKeysEnabled(false))
    expect(greyed()).toBe(false)
    press(reset())
    expect([chosen(), typedLetters(), localStorage.getItem(KEPT), greyed()]).toEqual(['Adds a shape', 'shape', null, true])
    expect([singleKeysEnabled(), localStorage.getItem(SINGLE_KEYS), localStorage.getItem(SAID)]).toEqual([false, 'off', 'on'])
  })
})

describe('the part "Typing on the drawing" of Settings, in the advanced interface', () => {
  it.each(['shortcuts', 'find'])('is not in the page: "General" has no section and no heading of it; with `%s` kept in the browser the reset is greyed, and a reset that another part lit leaves the kept word as it is', (kept) => {
    localStorage.setItem(KEPT, kept)
    open('full')
    expect(part()).toBeNull()
    expect([...mouse().querySelectorAll('.settings__part-head')].map((head) => head.textContent)).not.toContain('Typing on the drawing')
    expect(greyed()).toBe(true)
    act(() => void chooseGesture('pan', 'modDrag'))
    expect(greyed()).toBe(false)
    press(reset())
    expect([gesturesInUse(), localStorage.getItem(KEPT), greyed()]).toEqual([DEFAULT_GESTURES, kept, true])
  })
})
