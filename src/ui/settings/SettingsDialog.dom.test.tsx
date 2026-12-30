// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_GESTURES } from '../../pointer/gestures'
import { useUI } from '../../store/uiStore'
import { startShell } from '../../store/shellChoice'
import { memoryStorage } from '../../store/testkit'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { layRewording } from '../chrome/leanPlace'
import { startSimpleWords } from '../lean/simpleWords'
import { gesturesInUse, resetGestures } from './choices'
import { chooseLoopArch, loopArchAtDefault, resetLoopArch } from './loopArchChoices'
import { tabbables } from '../kit/focus'
import { forgetAskedPart, openSettingsAt } from './openAt'
import { POINTER_PART, SETTINGS_PARTS } from './parts'
import { SettingsDialog } from './SettingsDialog'
import { RESET, SAVED_WITH_THE_DRAWING } from './words'

/**
 * The dialog "Settings" as the app draws it: its one part with three rows, what each row offers, that a choice
 * holds at once, swaps and says what moved, what never changes, and the reset.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }

const dialog = () => document.querySelector<HTMLElement>('.k-dialog')
const rows = () => [...document.querySelectorAll('.settings__row')].map((row) => `${row.querySelector('.k-field__label')?.textContent}: ${row.querySelector('.k-select__value')?.textContent}`)
const line = () => document.querySelector('.settings__moved')?.textContent ?? ''
const beside = () => document.querySelector('.settings__defaults')?.textContent ?? ''
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('.k-dialog__foot button')].find((one) => one.textContent === name)!
const press = (el: HTMLElement): void => act(() => el.click())

/** Opens a row's list and answers its choices as they are offered. */
function offeredBy(row: number): HTMLElement[] {
  press(document.querySelectorAll<HTMLElement>('.settings__row .k-select')[row])
  return [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]
}

/** Picks a choice of a row by the words it is offered with. */
function pick(row: number, offered: string): void {
  const option = offeredBy(row).find((one) => one.textContent === offered)
  expect(option, offered).toBeDefined()
  press(option!)
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  // The page this test runs in cannot scroll: an open list asks for its row in view.
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => resetGestures())
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  layRewording(null)
  startShell('full')
  vi.unstubAllGlobals()
})

describe('the dialog', () => {
  it('is called Settings and has no sentence under its title', () => {
    expect(dialog()?.querySelector('.k-dialog__title')?.textContent).toBe('Settings')
    expect(dialog()?.querySelector('.k-dialog__desc')).toBeNull()
  })

  it('draws every part of the list that stands in the advanced interface under its heading: "Mouse and track pad", "Marker on what is selected", "Zone walls", "Start and end flags", "Layer names", "A layer sheet fits", "The arch of a loop is", "Card of a shape", then, of the simple interface alone and not drawn here, "Typing on the drawing", "Interface text size", "Text size on lines", "Text size on shapes", "Drawing look", "Connections", "How the app hears", "Read the agent’s answers aloud", then "Agent’s style guide"; and the two headings that hold parts, "This drawing" and "3D view"', () => {
    expect([...document.querySelectorAll('.settings__part-head')].map((head) => head.textContent).sort()).toEqual([...SETTINGS_PARTS.filter((part) => part.onlyIn !== 'lean').map((part) => part.title), 'This drawing', '3D view'].sort())
    expect(SETTINGS_PARTS.map((part) => part.title)).toEqual(['Mouse and track pad', 'Marker on what is selected', 'Zone walls', 'Start and end flags', 'Layer names', 'A layer sheet fits', 'The arch of a loop is', 'Card of a shape', 'Typing on the drawing', 'Interface text size', 'Text size on lines', 'Text size on shapes', 'Text size on layer names', 'Drawing look', 'Connections', 'How the app hears', 'Read the agent’s answers aloud', 'Agent’s style guide'])
  })

  it('draws a heading alone at the head of its part, as "<h3>" with its class and nothing more, unless the part says what stands beside it or that its rows stand behind it: the four sizes stand on the line of "Interface text size"; the heading of "Zone walls" is the button that opens its rows, closed, with the switch on its line', () => {
    const headOf = (id: string) => document.querySelector(`[data-settings-part="${id}"]`)!.firstElementChild!
    expect(SETTINGS_PARTS.filter((part) => part.Beside || part.folds).map((part) => part.title)).toEqual(['Mouse and track pad', 'Marker on what is selected', 'Zone walls', 'Start and end flags', 'Layer names', 'A layer sheet fits', 'The arch of a loop is', 'Card of a shape', 'Typing on the drawing', 'Interface text size', 'Text size on lines', 'Text size on shapes', 'Text size on layer names', 'Drawing look', 'How the app hears', 'Read the agent’s answers aloud', 'Agent’s style guide'])
    for (const { id, title } of SETTINGS_PARTS.filter((part) => !part.Beside && !part.folds)) expect(headOf(id).outerHTML, id).toBe(`<h3 class="settings__part-head">${title}</h3>`)
    const line = headOf('textSize')
    expect([line.className, line.firstElementChild?.tagName, line.firstElementChild?.textContent, line.querySelectorAll('[role="radio"]').length]).toEqual(['settings__part-line', 'H3', 'Interface text size', 4])
    expect(line.querySelector('h3 button')).toBeNull()
    const fold = headOf('zoneWalls')
    const opens = fold.querySelector('h3 > button')
    expect([fold.className, fold.firstElementChild?.tagName, opens?.textContent, opens?.getAttribute('aria-expanded'), fold.querySelectorAll('[role="switch"]').length]).toEqual(['settings__part-line', 'H3', 'Zone walls', 'false', 1])
    expect(document.getElementById(opens?.getAttribute('aria-controls') ?? '')?.hidden).toBe(true)
  })

  it('opens with the keyboard on the first row, the chosen size of "Interface text size", and no line under its parts says what Tab, Enter and Esc do', () => {
    expect(document.activeElement).toBe(document.querySelector('[data-settings-part="textSize"] [role="radio"][aria-checked="true"]'))
    expect(document.activeElement?.textContent).toBe('Usual')
    expect([...dialog()!.querySelectorAll('[role="tabpanel"]')].map((panel) => panel.lastElementChild?.className)).toEqual(['settings__part', 'settings__flag-whose', 'settings__part', 'settings-packs'])
  })

  it('is not drawn while another dialog, or none, is open', () => {
    act(() => useUI.getState().openDialog('shortcuts'))
    expect(dialog()).toBeNull()
  })
})

/** The words on the strip of tabs. */
const tabs = () => [...document.querySelectorAll<HTMLElement>('.k-dialog [role="tab"]')]
/** The tab that shows, and the headings of the parts under it that are not hidden. */
const showing = () => ({
  tab: tabs().find((tab) => tab.getAttribute('aria-selected') === 'true')?.textContent,
  parts: [...document.querySelectorAll('[role="tabpanel"]:not([hidden]) .settings__part-head')].map((head) => head.textContent),
})
/** A key pressed where the keyboard is. */
const key = (name: string): void => act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })))

describe('the tabs', () => {
  it('are "General", "Look", "Agent" and "Packs" on one strip, and a plain opening shows "General" with its three parts of the advanced interface, the interface text size first', () => {
    expect(tabs().map((tab) => tab.textContent)).toEqual(['General', 'Look', 'Agent', 'Packs'])
    expect(showing()).toEqual({ tab: 'General', parts: ['Interface text size', 'Mouse and track pad', 'Card of a shape'] })
  })

  it('keep the fourteen parts of the two tabs that do not show, and the one section of "Packs", in the page, each in its hidden panel', () => {
    expect([...document.querySelectorAll<HTMLElement>('[role="tabpanel"]')].map((panel) => [panel.hidden, panel.querySelectorAll('[data-settings-part]').length])).toEqual([[false, 3], [true, 10], [true, 4], [true, 1]])
  })

  it('the Right key on the strip shows "Look" with its ten parts, the marker first, and the two headings that hold seven of them, and keeps the keyboard on the strip; Left and Right go round at the ends', () => {
    act(() => tabs()[0].focus())
    key('ArrowRight')
    expect(showing()).toEqual({ tab: 'Look', parts: ['Marker on what is selected', 'Zone walls', 'Start and end flags', '3D view', 'Layer names', 'A layer sheet fits', 'The arch of a loop is', 'This drawing', 'Drawing look', 'Text size on shapes', 'Text size on lines', 'Text size on layer names'] })
    expect(document.activeElement).toBe(tabs()[1])
    key('ArrowRight')
    expect(showing()).toEqual({ tab: 'Agent', parts: ['Connections', 'How the app hears', 'Read the agent’s answers aloud', 'Agent’s style guide'] })
    key('ArrowRight')
    expect(showing()).toEqual({ tab: 'Packs', parts: [] })
    key('ArrowRight')
    expect(showing().tab).toBe('General')
    key('ArrowLeft')
    expect(showing().tab).toBe('Packs')
  })

  it('a part keeps what it says while another tab shows: the line of what a choice moved stands after Right and Left', () => {
    pick(2, 'Left-drag on empty space (now: Pan the view)')
    act(() => tabs()[0].focus())
    key('ArrowRight')
    expect(showing().tab).toBe('Look')
    key('ArrowLeft')
    expect(showing().tab).toBe('General')
    expect(line()).toBe('“Pan the view” now has Ctrl + left-drag on empty space.')
  })
})

/** The last line of a tab, which is in the page whether or not the tab shows. */
const endOf = (tab: string) => document.querySelectorAll('[role="tabpanel"]')[tabs().findIndex((one) => one.textContent === tab)]?.lastElementChild

/** The two headings of "Look" that hold parts, top to bottom. */
const HEADINGS = ['3D view', 'This drawing']
/** The line of such a heading: the button that opens and closes the parts behind it. */
const heading = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('.settings__part-head > button')].find((line) => line.textContent === name)!
/** What stands behind such a heading: its parts, shown or hidden. */
const behind = (name: string) => document.getElementById(heading(name).getAttribute('aria-controls')!)!
/** The headings on the tab that shows that are not behind a closed heading, top to bottom. */
const linesThatShow = () => showing().parts.filter((_, at) => !document.querySelectorAll('[role="tabpanel"]:not([hidden]) .settings__part-head')[at].closest('[hidden]'))
/** The tab "Look" shown, by the strip. */
const showLook = (): void => press(tabs().find((tab) => tab.textContent === 'Look')!)

describe('the tab "Look"', () => {
  // What a row here chose or asked for is not left to the rows after it, also where the row ends early.
  afterEach(() => {
    act(() => resetLoopArch())
    forgetAskedPart()
  })

  it('ends with one line that says where a drawing’s canvas, grid and icon set are, in the classic interface’s word for that place', () => {
    expect(endOf('Look')?.tagName).toBe('P')
    expect(endOf('Look')?.textContent).toBe('A drawing’s canvas, grid and icon set are in the Design tab, with nothing selected.')
  })

  it('says “Properties” for that place when Settings opens in the simple interface', () => {
    act(() => useUI.getState().openDialog(null))
    startSimpleWords()
    startShell('lean')
    act(() => useUI.getState().openDialog('settings'))
    expect(endOf('Look')?.textContent).toBe('A drawing’s canvas, grid and icon set are in Properties, with nothing selected.')
  })

  it('shows five lines as Settings opens, the marker first: the two headings that hold parts are buttons that say that their parts are closed, with the values beside each and the words of its own beside “This drawing”, and the six parts behind them are in the page and hidden', () => {
    showLook()
    expect(linesThatShow()).toEqual(['Marker on what is selected', 'Zone walls', 'Start and end flags', '3D view', 'This drawing'])
    expect(HEADINGS.map((name) => [heading(name).tagName, heading(name).parentElement?.tagName, heading(name).getAttribute('aria-expanded'), heading(name).parentElement?.parentElement?.children.length])).toEqual([['BUTTON', 'H3', 'false', 2], ['BUTTON', 'H3', 'false', 3]])
    expect(HEADINGS.map((name) => [...behind(name).querySelectorAll<HTMLElement>('[data-settings-part]')].map((part) => part.dataset.settingsPart))).toEqual([['layerNames', 'sheetFit', 'loopArch'], ['drawingLook', 'shapeTextSize', 'lineTextSize', 'layerTextSize']])
    expect(HEADINGS.map((name) => behind(name).hidden)).toEqual([true, true])
  })

  it('“This drawing” begins with the sentence that says where its three are kept and how a change is taken back, then the drawing look and the two text sizes; “3D view” begins with its first part and no heading behind it says “3D” again; nothing behind either heading folds', () => {
    showLook()
    const [sentence, ...parts] = [...behind('This drawing').children]
    expect([sentence.tagName, sentence.textContent]).toEqual(['P', SAVED_WITH_THE_DRAWING])
    expect(parts.map((part) => part.getAttribute('data-settings-part'))).toEqual(['drawingLook', 'shapeTextSize', 'lineTextSize', 'layerTextSize'])
    expect([...behind('3D view').children].map((part) => part.getAttribute('data-settings-part'))).toEqual(['layerNames', 'sheetFit', 'loopArch'])
    expect([...behind('3D view').querySelectorAll('.settings__part-head')].filter((head) => head.textContent?.includes('3D'))).toEqual([])
    expect(HEADINGS.flatMap((name) => [...behind(name).querySelectorAll('[aria-expanded]')])).toEqual([])
  })

  it('a press on a heading shows the parts behind it and a second press hides them, and the other heading stays as it is', () => {
    showLook()
    press(heading('3D view'))
    expect(HEADINGS.map((name) => [heading(name).getAttribute('aria-expanded'), behind(name).hidden])).toEqual([['true', false], ['false', true]])
    expect(linesThatShow()).toEqual(['Marker on what is selected', 'Zone walls', 'Start and end flags', '3D view', 'Layer names', 'A layer sheet fits', 'The arch of a loop is', 'This drawing'])
    press(heading('This drawing'))
    expect(HEADINGS.map((name) => behind(name).hidden)).toEqual([false, false])
    press(heading('3D view'))
    expect(HEADINGS.map((name) => [heading(name).getAttribute('aria-expanded'), behind(name).hidden])).toEqual([['false', true], ['true', false]])
  })

  it('a heading that is closed while one of its parts holds the keyboard takes the keyboard', () => {
    showLook()
    press(heading('This drawing'))
    const field = behind('This drawing').querySelector<HTMLInputElement>('[data-settings-part="shapeTextSize"] input')!
    act(() => field.focus())
    expect(document.activeElement).toBe(field)
    press(heading('This drawing'))
    expect(document.activeElement).toBe(heading('This drawing'))
  })

  it('"Reset this tab to defaults" brings back a choice that stands behind a closed heading: the reset is not greyed, a press brings the choice back and says so', () => {
    act(() => chooseLoopArch('wayBack'))
    showLook()
    expect(behind('3D view').hidden).toBe(true)
    expect(button(RESET).getAttribute('aria-disabled')).toBeNull()
    press(button(RESET))
    expect(loopArchAtDefault()).toBe(true)
    expect(beside()).toBe('The defaults are back.')
    expect(button(RESET).getAttribute('aria-disabled')).toBe('true')
    expect(behind('3D view').hidden).toBe(true)
  })

  it('asked to open at a part that stands behind a heading, Settings opens on "Look" with that heading open, the other closed, and the keyboard on the part', () => {
    act(() => useUI.getState().openDialog(null))
    act(() => openSettingsAt('lineTextSize'))
    expect(showing().tab).toBe('Look')
    expect(HEADINGS.map((name) => [heading(name).getAttribute('aria-expanded'), behind(name).hidden])).toEqual([['false', true], ['true', false]])
    expect(document.activeElement?.closest<HTMLElement>('[data-settings-part]')?.dataset.settingsPart).toBe('lineTextSize')
  })
})

describe('the three rows', () => {
  it('say the owner’s defaults, each with its button', () => {
    expect(rows()).toEqual(['Pan the view: Left-drag on empty space', 'Rotate the 3D view: Right-drag', 'Select with a box: Ctrl + left-drag on empty space'])
  })

  it('offer a choice another row holds with that row’s name, before it is picked; the box is never offered the right button', () => {
    expect(offeredBy(0).map((one) => one.textContent)).toEqual(['Left-drag on empty space', 'Ctrl + left-drag on empty space (now: Select with a box)', 'Right-drag (now: Rotate the 3D view)'])
    press(document.querySelectorAll<HTMLElement>('.settings__row .k-select')[0])
    expect(offeredBy(2).map((one) => one.textContent)).toEqual(['Left-drag on empty space (now: Pan the view)', 'Ctrl + left-drag on empty space'])
  })

  it('a pick holds at once, swaps, is kept in this browser, and one polite line names what moved', () => {
    pick(2, 'Left-drag on empty space (now: Pan the view)')
    expect(rows()).toEqual(['Pan the view: Ctrl + left-drag on empty space', 'Rotate the 3D view: Right-drag', 'Select with a box: Left-drag on empty space'])
    expect(gesturesInUse()).toEqual({ pan: 'modDrag', orbit: 'rightDrag', box: 'drag' })
    expect(JSON.parse(localStorage.getItem('superglass.pointer')!)).toEqual({ pan: 'modDrag', orbit: 'rightDrag', box: 'drag' })
    expect(line()).toBe('“Pan the view” now has Ctrl + left-drag on empty space.')
    expect(document.querySelector('.settings__moved')?.getAttribute('aria-live')).toBe('polite')
  })

  it('where a pick would put the box on the right button, two rows move and the line names both', () => {
    pick(0, 'Right-drag (now: Rotate the 3D view)')
    expect(line()).toBe('“Rotate the 3D view” now has Left-drag on empty space.')
    pick(0, 'Ctrl + left-drag on empty space (now: Select with a box)')
    expect(rows()).toEqual(['Pan the view: Ctrl + left-drag on empty space', 'Rotate the 3D view: Right-drag', 'Select with a box: Left-drag on empty space'])
    expect(line()).toBe('“Rotate the 3D view” now has Right-drag, and “Select with a box” has Left-drag on empty space.')
  })

  it('no two rows ever show one gesture, whatever is picked', () => {
    for (const [row, at] of [[0, 2], [1, 0], [2, 1], [1, 1], [0, 0], [2, 0], [1, 2], [0, 1]]) {
      press(offeredBy(row)[at] ?? offeredBy(row)[0])
      const shown = rows().map((said) => said.split(': ')[1])
      expect(new Set(shown).size, rows().join(' | ')).toBe(3)
      expect(rows()[2]).not.toContain('Right-drag')
    }
  })
})

/** The heading of the part of the mouse, which is the line of its fold. */
const MOUSE = 'Mouse and track pad'

describe('the part "Mouse and track pad"', () => {
  // What a row here asked for is not left to the rows after it.
  afterEach(() => forgetAskedPart())

  it('is closed at a plain opening: its heading is the button of a fold that says so, and its three rows, their picture, the row of scrolling and what never changes are in the page and hidden', () => {
    expect([heading(MOUSE).parentElement?.tagName, heading(MOUSE).getAttribute('aria-expanded'), behind(MOUSE).hidden]).toEqual(['H3', 'false', true])
    expect(['.settings__row', '.settings__gesture-strip', '.settings__flag-row', '.settings__fixed'].map((held) => behind(MOUSE).querySelectorAll(held).length)).toEqual([3, 1, 1, 1])
  })

  it('a press on its heading shows what stands behind it and a second press hides it', () => {
    press(heading(MOUSE))
    expect([heading(MOUSE).getAttribute('aria-expanded'), behind(MOUSE).hidden]).toEqual(['true', false])
    press(heading(MOUSE))
    expect([heading(MOUSE).getAttribute('aria-expanded'), behind(MOUSE).hidden]).toEqual(['false', true])
  })

  it('asked for, Settings opens on "General" with the part open and the keyboard on its heading’s line', () => {
    act(() => useUI.getState().openDialog(null))
    act(() => openSettingsAt(POINTER_PART))
    expect(showing().tab).toBe('General')
    expect([heading(MOUSE).getAttribute('aria-expanded'), behind(MOUSE).hidden]).toEqual(['true', false])
    expect(document.activeElement).toBe(heading(MOUSE))
  })

  it('closed while one of its rows holds the keyboard, its line takes the keyboard', () => {
    press(heading(MOUSE))
    const [firstRow] = tabbables(behind(MOUSE))
    act(() => firstRow.focus())
    expect(document.activeElement).toBe(firstRow)
    press(heading(MOUSE))
    expect(document.activeElement).toBe(heading(MOUSE))
  })

  it('opened by hand it stays open while another tab shows, and is closed again when Settings opens anew', () => {
    press(heading(MOUSE))
    act(() => tabs()[0].focus())
    key('ArrowRight')
    key('ArrowLeft')
    expect([showing().tab, behind(MOUSE).hidden]).toEqual(['General', false])
    act(() => useUI.getState().openDialog(null))
    act(() => useUI.getState().openDialog('settings'))
    expect([heading(MOUSE).getAttribute('aria-expanded'), behind(MOUSE).hidden]).toEqual(['false', true])
  })
})

/** The words over what never changes, among the rows of the mouse. */
const sameHead = () => behind(MOUSE).querySelector<HTMLElement>('.settings__fixed-head')!

describe('what never changes', () => {
  it('stands under the words “Always the same” as eight plain lines: zoom, the track pad, the right click, the old ways, the flat view; no fold stands among the rows of the mouse, so it shows whenever they do', () => {
    expect([sameHead().tagName, sameHead().textContent, sameHead().nextElementSibling?.className]).toEqual(['H4', 'Always the same', 'settings__fixed'])
    expect(behind(MOUSE).querySelector('.settings-fold__line, .settings-fold__rows')).toBeNull()
    expect([...sameHead().nextElementSibling!.querySelectorAll('li')].map((item) => item.textContent)).toEqual([
      'A pinch zooms.',
      'Ctrl + scroll zooms.',
      'Shift + scroll pans; a mouse wheel pans sideways.',
      'On a track pad, the right button is a press with two fingers, or Ctrl + press on a Mac.',
      'A right click opens the menu.',
      'Alt + drag, the middle button and Shift + right-drag rotate the 3D view.',
      'The Hand tool pans.',
      'The flat view never turns: a gesture that rotates pans there.',
    ])
  })
})

describe('the foot', () => {
  it('while nothing differs the reset is greyed and keeps the keyboard, and the line beside it is empty', () => {
    expect(button(RESET).getAttribute('aria-disabled')).toBe('true')
    expect(button(RESET).disabled).toBe(false)
    expect(beside()).toBe('')
  })

  it('after a pick the reset brings the three back, removes what this browser kept, and says so', () => {
    pick(2, 'Left-drag on empty space (now: Pan the view)')
    expect(button(RESET).getAttribute('aria-disabled')).toBeNull()
    expect(beside()).toBe('')
    press(button(RESET))
    expect(rows()).toEqual(['Pan the view: Left-drag on empty space', 'Rotate the 3D view: Right-drag', 'Select with a box: Ctrl + left-drag on empty space'])
    expect(gesturesInUse()).toEqual(DEFAULT_GESTURES)
    expect(localStorage.getItem('superglass.pointer')).toBeNull()
    expect(beside()).toBe('The defaults are back.')
    expect(line()).toBe('')
    expect(button(RESET).getAttribute('aria-disabled')).toBe('true')
  })

  it('says "The defaults are back." for the reset that was just pressed alone: after defaults picked by hand the line is empty, and nothing is kept', () => {
    pick(2, 'Left-drag on empty space (now: Pan the view)')
    press(button(RESET))
    expect(beside()).toBe('The defaults are back.')
    pick(2, 'Left-drag on empty space (now: Pan the view)')
    expect(beside()).toBe('')
    pick(2, 'Ctrl + left-drag on empty space (now: Pan the view)')
    expect(gesturesInUse()).toEqual(DEFAULT_GESTURES)
    expect(beside()).toBe('')
    expect(button(RESET).getAttribute('aria-disabled')).toBe('true')
    expect(localStorage.getItem('superglass.pointer')).toBeNull()
  })

  it('"Done" closes the dialog', () => {
    press(button('Done'))
    expect(useUI.getState().dialog).toBeNull()
    expect(dialog()).toBeNull()
  })
})
