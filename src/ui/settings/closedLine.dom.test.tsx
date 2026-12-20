// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { tabbables } from '../kit/focus'
import { chooseCardAppears, resetCardAppears } from './cardAppearsChoices'
import { chooseCardStay, resetCardStay } from './cardStayChoices'
import { chooseGesture, resetGestures } from './choices'
import { resetLayerNames } from './layerNameChoices'
import { chooseLoopArch, resetLoopArch } from './loopArchChoices'
import { resetScroll } from './scrollChoices'
import { scrollCommands, SCROLL_COMMANDS } from './scrollCommands'
import { SettingsDialog } from './SettingsDialog'
import { chooseSheetFit, resetSheetFit } from './sheetFitChoices'
import { NOT_RESET, RESET } from './words'

/**
 * The four folded lines of Settings that have no control beside their heading, as the dialog draws them: each
 * says the values behind it while it is closed, in words that follow whatever changes a value, and its heading
 * alone while it is open; “This drawing” says beside its heading, closed and open, that the reset leaves it. The heading and the name of its button stay the heading.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }

/** Every choice that a line says, as the app opens with it. */
function usualChoices(): void {
  for (const reset of [resetGestures, resetScroll, resetCardStay, resetCardAppears, resetLayerNames, resetSheetFit, resetLoopArch]) reset()
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => {
    usualChoices()
    useDoc.getState().setDocument(createDocument('A drawing'))
  })
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => {
    useUI.getState().openDialog(null)
    usualChoices()
  })
  vi.unstubAllGlobals()
})

const MOUSE = 'Mouse and track pad'
const CARD = 'Card of a shape'
const THE_3D = '3D view'
const DRAWING = 'This drawing'
const FOUR = [MOUSE, CARD, THE_3D, DRAWING]

/** The line of a heading: the button that opens and closes what stands behind it, found by its whole text. */
const line = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('.settings__part-head > button')].find((one) => one.textContent === name)!
/** The words that the line is described by, in the order a screen reader hears them after the line's name. */
const described = (name: string) => (line(name).getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id))
/** What the line says of the values behind it: the last words that it is described by, if it says any. */
const says = (name: string) => described(name).at(-1)?.textContent
const press = (el: HTMLElement): void => act(() => el.click())
const reset = () => [...document.querySelectorAll<HTMLButtonElement>('.k-dialog__foot button')].find((one) => one.textContent === RESET)!
const showTab = (name: string): void => press([...document.querySelectorAll<HTMLElement>('.k-dialog [role="tab"]')].find((tab) => tab.textContent === name)!)

describe('a folded line of Settings with no control beside its heading', () => {
  it('says the usual values while it is closed, two at the most, at the end of the heading’s line and outside the heading: the heading and the name of its button stay the heading alone', () => {
    expect(FOUR.map(says)).toEqual(['Drag pans, scroll zooms', '1 second, in the corner', 'Layer names shown, sheets fit their shapes', 'As drawn, text on shapes 15'])
    for (const name of FOUR) {
      const words = described(name).at(-1)!
      expect([line(name).parentElement?.textContent, words.parentElement?.lastElementChild, words.tagName, words.className, words.tabIndex, words.getAttribute('role')], name).toEqual([name, words, 'SPAN', 'settings-fold__says', -1, null])
    }
  })

  it('is the only kind of line that says its values in words: a line with a control beside its heading says its value by that control, and the packs and the agent’s lines gain nothing', () => {
    expect([...document.querySelectorAll('.settings-fold__says')].map((words) => words.parentElement?.querySelector('.settings__part-head')?.textContent)).toEqual([MOUSE, CARD, THE_3D, DRAWING])
  })

  it('shows its heading alone while it is open, with nothing that describes its button but the words of “This drawing” that stay on its line, and says its values again once it is closed', () => {
    for (const name of FOUR) {
      const before = says(name)
      press(line(name))
      // “This drawing” keeps the words of its own on its line, and is described by them alone.
      const own = name === DRAWING ? [NOT_RESET] : []
      expect([line(name).getAttribute('aria-expanded'), described(name).flatMap((words) => words?.textContent ?? []), line(name).closest('.settings__part-line')?.children.length], name).toEqual(['true', own, 1 + own.length])
      press(line(name))
      expect(says(name), name).toBe(before)
    }
    expect(document.querySelectorAll('.settings-fold__says').length).toBe(4)
  })

  it('opens at a press on its words as at a press on its heading, and the line takes the keyboard', () => {
    press(described(CARD).at(-1)!)
    expect([line(CARD).getAttribute('aria-expanded'), document.activeElement === line(CARD), says(CARD)]).toEqual(['true', true, undefined])
  })

  it('says a value that differs from what the app opens with first: a choice of a row is on the closed line at once, and so is each of two that differ, in the order of their rows', () => {
    act(() => void chooseGesture('box', 'drag'))
    expect(says(MOUSE)).toBe('Drag selects, scroll zooms')
    act(() => chooseCardAppears('beside'))
    expect(says(CARD)).toBe('Beside the shape, 1 second')
    act(() => chooseCardStay('untilMovedOn'))
    expect(says(CARD)).toBe('Until I move on, beside the shape')
    act(() => chooseLoopArch('wayBack'))
    expect(says(THE_3D)).toBe('Arch on the way back, layer names shown')
    act(() => chooseSheetFit('whole'))
    expect(says(THE_3D)).toBe('Sheets fit the drawing, arch on the way back')
  })

  it('follows a command that sets the scrolling, and “Reset this tab to defaults” on a closed line brings the usual words back', () => {
    act(() => scrollCommands().find(({ id }) => id === SCROLL_COMMANDS.pan.id)!.run())
    expect(says(MOUSE)).toBe('Scroll pans, drag pans')
    press(reset())
    expect(says(MOUSE)).toBe('Drag pans, scroll zooms')
  })

  it('asks the drawing itself for what the drawing keeps: under the look Dark the line says “Dark, text on shapes 15” while the reset of the tab stays greyed, and Undo and Redo of the look turn the words', () => {
    showTab('Look')
    act(() => void useDoc.getState().setDrawingLook('dark'))
    expect([says(DRAWING), reset().getAttribute('aria-disabled')]).toEqual(['Dark, text on shapes 15', 'true'])
    act(() => useDoc.getState().undo())
    expect(says(DRAWING)).toBe('As drawn, text on shapes 15')
    act(() => useDoc.getState().redo())
    expect(says(DRAWING)).toBe('Dark, text on shapes 15')
  })

  it('follows a change of the drawing that comes from elsewhere while Settings is open: a text size that is written, and another drawing that opens', () => {
    act(() => void useDoc.getState().setShapeTextSize(18))
    expect(says(DRAWING)).toBe('Text on shapes 18, as drawn')
    act(() => useDoc.getState().updateSettings({ connectorFontSize: 16 }))
    expect(says(DRAWING)).toBe('Text on shapes 18, text on lines 16')
    act(() => useDoc.getState().setDocument(createDocument('Another drawing')))
    expect(says(DRAWING)).toBe('As drawn, text on shapes 15')
  })

  it('says on the tab “Look”, while “This drawing” is closed and while it is open, that its choices are not reset: “Not reset” right after the heading and before the values, on that line alone, and a press on the words opens the line', () => {
    showTab('Look')
    const onLine = () => [...line(DRAWING).closest('.settings__part-line')!.children].map((one) => one.textContent)
    expect([onLine(), described(DRAWING).map((words) => words?.textContent)]).toEqual([[DRAWING, 'Not reset', 'As drawn, text on shapes 15'], ['Not reset', 'As drawn, text on shapes 15']])
    expect([...document.querySelectorAll('.settings-fold__note')].map((words) => [words.textContent, words.previousElementSibling?.textContent])).toEqual([[NOT_RESET, DRAWING]])
    press(described(DRAWING)[0]!)
    expect([line(DRAWING).getAttribute('aria-expanded'), document.activeElement === line(DRAWING), onLine()]).toEqual(['true', true, [DRAWING, 'Not reset']])
  })

  it('adds no stop of the Tab key: no words of a line are among the stops of the dialog, on any tab', () => {
    for (const tab of ['General', 'Look', 'Agent', 'Packs']) {
      showTab(tab)
      expect(tabbables(document.querySelector<HTMLElement>('.k-dialog')!).filter((stop) => stop.closest('.settings-fold__says, .settings-fold__note')), tab).toEqual([])
    }
  })

  it('tells nobody as its words change: they stand in no place that speaks by itself', () => {
    for (const name of FOUR) for (const words of described(name)) expect(words!.closest('[aria-live], [role="status"], [role="alert"]'), name).toBeNull()
  })
})
