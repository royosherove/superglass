// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../../model/defaults'
import { connectorTextSize, shapeTextSize } from '../../model/textSize'
import { useDoc } from '../../store/docStore'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { drawingLook } from '../look/drawingLook'
import { chooseGesture, gesturesInUse, resetGestures } from './choices'
import { SettingsDialog } from './SettingsDialog'
import { USUAL } from './textSizeChoice'
import { chooseTextSize, resetTextSize, textSizeInUse } from './textSizeChoices'
import { BACK_EXCEPT_DRAWING, DEFAULTS_ARE_BACK, DONE, RESET } from './words'
import { DEFAULT_WALLS } from './zoneWallChoice'
import { chooseZoneWalls, resetZoneWalls, zoneWalls } from './zoneWallChoices'

/**
 * The foot of Settings on each of its tabs: "Reset this tab to defaults" brings back the parts of the tab that shows and
 * no other, is greyed while that tab is at its defaults, and is not drawn on a tab that has nothing to bring back.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }

/** What stands in the foot, left to right: the line beside the reset where there is one, then the buttons. */
const foot = () => [...document.querySelectorAll('.k-dialog__foot > *')].map((one) => one.textContent)
const reset = () => [...document.querySelectorAll<HTMLButtonElement>('.k-dialog__foot button')].find((one) => one.textContent === RESET)!
const greyed = () => reset().getAttribute('aria-disabled') === 'true'
const press = (el: HTMLElement): void => act(() => el.click())
/** Shows a tab by a press on its word. */
const show = (name: string): void => press([...document.querySelectorAll<HTMLElement>('.k-dialog [role="tab"]')].find((tab) => tab.textContent === name)!)

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas for the pictures of the parts.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => {
    resetGestures()
    resetZoneWalls()
    resetTextSize()
    // A drawing that keeps the usual choices: what a row before left in the drawing does not turn the foot's sentence.
    useDoc.getState().setDocument(createDocument('A drawing'))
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

describe('the reset in the foot of Settings', () => {
  it('stays greyed on "General" after a choice on "Look", and a press on it there changes nothing', () => {
    act(() => chooseZoneWalls('size', 'small'))
    expect(greyed()).toBe(true)
    press(reset())
    expect(zoneWalls().size).toBe('small')
    expect(foot()).toEqual(['', RESET, DONE])
  })

  it('on "Look" brings back the parts of "Look" and leaves a choice of "General" as it is', () => {
    act(() => {
      chooseZoneWalls('size', 'small')
      chooseGesture('pan', 'modDrag')
    })
    show('Look')
    expect(greyed()).toBe(false)
    press(reset())
    expect(zoneWalls()).toEqual(DEFAULT_WALLS)
    expect(gesturesInUse().pan).toBe('modDrag')
    expect(greyed()).toBe(true)
    show('General')
    expect(greyed()).toBe(false)
  })

  it('on "Look" leaves what is saved with the drawing: with the drawing look and the two text sizes changed and nothing else the reset is greyed, and beside a choice of the tab it brings that choice back and the drawing keeps its three', () => {
    const kept = () => [drawingLook(), shapeTextSize(useDoc.getState().doc.settings), connectorTextSize(undefined, useDoc.getState().doc.settings)]
    act(() => {
      useDoc.getState().setDocument(createDocument('Kept in the file'))
      useDoc.getState().setDrawingLook('dark')
      useDoc.getState().setShapeTextSize(20)
      useDoc.getState().updateSettings({ connectorFontSize: 18 })
    })
    expect(kept()).toEqual(['dark', 20, 18])
    show('Look')
    expect(greyed()).toBe(true)
    act(() => chooseZoneWalls('size', 'small'))
    press(reset())
    expect(zoneWalls()).toEqual(DEFAULT_WALLS)
    expect(kept()).toEqual(['dark', 20, 18])
    expect(greyed()).toBe(true)
  })

  it('on "General" is lit by a larger interface text size and brings the usual size back; on "Look" that size leaves it greyed and a press there leaves the size', () => {
    act(() => chooseTextSize('130'))
    show('Look')
    expect(greyed()).toBe(true)
    press(reset())
    expect(textSizeInUse().step).toBe('130')
    show('General')
    expect(greyed()).toBe(false)
    press(reset())
    expect(textSizeInUse()).toEqual(USUAL)
    expect(foot()).toEqual([DEFAULTS_ARE_BACK, RESET, DONE])
  })

  it('says "The defaults are back." on the tab whose reset was pressed and on no other, and not again when that tab comes back', () => {
    act(() => chooseZoneWalls('size', 'small'))
    show('Look')
    press(reset())
    expect(foot()).toEqual([DEFAULTS_ARE_BACK, RESET, DONE])
    show('General')
    expect(foot()).toEqual(['', RESET, DONE])
    show('Look')
    expect(foot()).toEqual(['', RESET, DONE])
  })

  it('says "Back, except this drawing." on "Look" after a press while a choice that is saved with the drawing is not the usual one, and "The defaults are back." once Undo has made it usual; on "General" the drawing does not turn the sentence', () => {
    act(() => {
      useDoc.getState().setDocument(createDocument('Kept in the file'))
      useDoc.getState().setShapeTextSize(20)
      chooseZoneWalls('size', 'small')
      chooseTextSize('130')
    })
    show('Look')
    press(reset())
    expect(foot()).toEqual(['Back, except this drawing.', RESET, DONE])
    expect(BACK_EXCEPT_DRAWING).toBe('Back, except this drawing.')
    act(() => useDoc.getState().undo())
    expect(foot()).toEqual([DEFAULTS_ARE_BACK, RESET, DONE])
    act(() => useDoc.getState().redo())
    show('General')
    press(reset())
    expect(foot()).toEqual([DEFAULTS_ARE_BACK, RESET, DONE])
  })

  it('is not in the foot on "Agent" and on "Packs", whatever the other tabs hold: "Done" stands alone', () => {
    act(() => chooseGesture('pan', 'modDrag'))
    for (const tab of ['Agent', 'Packs']) {
      show(tab)
      expect(foot(), tab).toEqual([DONE])
    }
  })

  it('reads "Reset this tab to defaults" on "General" and on "Look": the words say that the reset reaches the tab that shows', () => {
    for (const tab of ['General', 'Look']) {
      show(tab)
      expect(foot(), tab).toEqual(['', 'Reset this tab to defaults', DONE])
    }
  })
})
