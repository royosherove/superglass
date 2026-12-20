// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api'
import { OWN_COLOURS } from '../../look/testing/ownColours'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { lookTitle } from '../look/words'
import { SettingsDialog } from './SettingsDialog'
import { DRAWINGS_OWN_LOOK, RESET, SAVED_WITH_THE_DRAWING, THIS_DRAWING } from './words'

/**
 * The part "Drawing look" of Settings, as the dialog draws it on "Look": one line, the heading with the three
 * choices beside it, the look of the open drawing chosen; a press is the press of the row in the list of
 * commands; and the reset of the tab's foot leaves the look of a drawing alone.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }

const look = () => document.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!
const part = () => document.querySelector<HTMLElement>('[data-settings-part="drawingLook"]')!
const choices = () => [...part().querySelectorAll<HTMLButtonElement>('[role="radio"]')]
const chosen = () => choices().find((one) => one.getAttribute('aria-checked') === 'true')?.textContent
/** The choice that holds the keyboard, if one of the three does. */
const holdsKeyboard = () => choices().find((one) => one === document.activeElement)?.textContent
const heading = () => part().closest('.settings__part:not([data-settings-part])')!.querySelector<HTMLButtonElement>('.settings-fold__line')!
const reset = () => [...document.querySelectorAll<HTMLButtonElement>('.k-dialog__foot button')].find((one) => one.textContent === RESET)!
const press = (el: HTMLElement): void => act(() => el.click())
const messages = () => useUI.getState().toasts.map((toast) => toast.message)

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas for the pictures of the other parts.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => useDoc.getState().setDocument(applyOps(createDocument('Colours of my own'), OWN_COLOURS).doc))
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
  press([...document.querySelectorAll<HTMLElement>('.k-dialog [role="tab"]')].find((tab) => tab.textContent === 'Look')!)
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  for (const toast of useUI.getState().toasts) useUI.getState().dismissToast(toast.id)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "Drawing look" of Settings', () => {
  it('is one line, the first part behind the heading "This drawing", right under the sentence that says where the look is kept: its heading with "As drawn", "Dark" and "Neon" beside it and no rows, and the sentence about what the Design tab holds still ends the tab', () => {
    expect(part().previousElementSibling?.textContent).toBe(SAVED_WITH_THE_DRAWING)
    expect(part().closest('.settings__part:not([data-settings-part])')?.getAttribute('aria-label')).toBe(THIS_DRAWING)
    expect(part().querySelector('.settings__part-head')?.textContent).toBe('Drawing look')
    expect(choices().map((one) => one.textContent)).toEqual(['As drawn', 'Dark', 'Neon'])
    expect([...part().querySelectorAll('p, input, select')]).toEqual([])
    expect(look().lastElementChild?.textContent).toBe(DRAWINGS_OWN_LOOK)
  })

  it('shows the look of the open drawing, also when the list of commands or Undo changed it', () => {
    expect(chosen()).toBe('As drawn')
    act(() => void useDoc.getState().setDrawingLook('dark'))
    expect(chosen()).toBe('Dark')
    act(() => useDoc.getState().undo())
    expect(chosen()).toBe('As drawn')
  })

  it('keeps the keyboard on the look that is chosen: the Left arrow from "As drawn" chooses "Neon" and stands on it, and a press of "Dark" leaves the keyboard on "Dark"', () => {
    press(heading())
    const [asDrawn, dark] = choices()
    act(() => asDrawn.focus())
    act(() => void asDrawn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })))
    expect([chosen(), holdsKeyboard()]).toEqual(['Neon', 'Neon'])
    act(() => dark.focus())
    press(dark)
    expect([chosen(), holdsKeyboard()]).toEqual(['Dark', 'Dark'])
  })

  it('a press of "Neon" turns the drawing in one step of Undo and says the message of the row; "As drawn" brings every colour back', () => {
    const drawn = useDoc.getState().doc
    const steps = useDoc.getState().past.length
    press(choices()[2])
    expect([chosen(), useDoc.getState().doc.settings.palette, useDoc.getState().past.length - steps]).toEqual(['Neon', 'neon', 1])
    expect(messages().at(-1)).toMatch(new RegExp(`^${lookTitle('neon')}\\. .* 4 border, text or connector colours of your own are automatic now: “As drawn” brings them back\\.`))
    press(choices()[0])
    expect([chosen(), useDoc.getState().doc.nodes, useDoc.getState().doc.edges]).toEqual(['As drawn', drawn.nodes, drawn.edges])
  })

  it('"Reset this tab to defaults" leaves the look of the drawing: the part has nothing that the browser keeps', () => {
    press(choices()[1])
    press(reset())
    expect([chosen(), useDoc.getState().doc.settings.palette]).toEqual(['Dark', 'dark'])
  })
})
