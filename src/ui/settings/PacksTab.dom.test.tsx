// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SHIPPED_SETS } from '../../art/shippedSets'
import { SHIPPED_PACKS } from '../../model/defaults'
import { NAME } from '../../name.mjs'
import { useUI } from '../../store/uiStore'
import { memoryStorage } from '../../store/testkit'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { SETTINGS_PARTS } from './parts'
import { SettingsDialog } from './SettingsDialog'

/**
 * The tab "Icon packs" of the dialog "Settings" as the app draws it: what comes with the app, each row read
 * from the app's own lists, and a foot that has nothing of it to reset.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }

const press = (el: HTMLElement): void => act(() => el.click())
const tab = (name: string) => [...document.querySelectorAll<HTMLElement>('.k-dialog [role="tab"]')].find((one) => one.textContent === name)!
/** The tab's one section, which is in the page whether or not the tab shows. */
const packs = () => document.querySelector<HTMLElement>('[data-settings-part="packs"]')!
/** The rows of a list, each as its words with one space between them. */
const rowsOf = (list: Element | null | undefined) => [...(list?.querySelectorAll('.settings-packs__row') ?? [])].map((row) => [...row.children].map((cell) => cell.textContent).join(' '))
/** The list that a heading of the tab names. */
const listUnder = (heading: string) => document.querySelector(`[aria-labelledby="${[...packs().querySelectorAll('h4')].find((head) => head.textContent === heading)?.id}"]`)
/** The line that folds the packs of shapes, and the rows behind it. */
const fold = () => packs().querySelector<HTMLButtonElement>('button[aria-expanded]')!
const folded = () => document.getElementById(fold().getAttribute('aria-controls')!)!
const foot = () => [...document.querySelectorAll('.k-dialog__foot > *')].map((one) => one.textContent)

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  countWhatIsInThePageAsOnScreen()
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  vi.unstubAllGlobals()
})

describe('what comes with the app', () => {
  it('stands under a heading that says the app’s name: the seven icon sets in the order of the chooser of icon sets, each with its folder’s name', () => {
    press(tab('Icon packs'))
    expect(packs().querySelector('h3')?.textContent).toBe(`Comes with ${NAME.display}`)
    expect(rowsOf(listUnder('Icon sets'))).toEqual(['Icon tiles tiles/', 'Notation notation/', 'Schematic schematic/', 'Slate slate/', 'Pictograms pictograms/', 'Factory floor factory-floor/', 'Silhouettes silhouettes/'])
    expect(rowsOf(listUnder('Icon sets'))).toEqual(SHIPPED_SETS.map((set) => `${set.name} ${set.id}/`))
  })

  it('a fold says how many shapes stand in how many packs and is closed at first, its rows in the page; a press opens it to a row for each pack, whose shapes sum to the count of its line', () => {
    press(tab('Icon packs'))
    const [, shapes, inPacks] = /^(\d+) shapes in (\d+) packs$/.exec(fold().textContent ?? '') ?? []
    expect(fold().getAttribute('aria-expanded')).toBe('false')
    expect(folded().hidden).toBe(true)

    press(fold())
    expect(fold().getAttribute('aria-expanded')).toBe('true')
    expect(folded().hidden).toBe(false)
    const holding = SHIPPED_PACKS.filter((pack) => pack.shapes.length > 0)
    expect(rowsOf(folded())).toEqual(holding.map((pack) => `${pack.name} ${pack.shapes.length} shapes ${pack.id}/`))
    expect(rowsOf(folded())).toContain('Kiro 9 shapes kiro/')
    expect(rowsOf(folded())).toHaveLength(Number(inPacks))
    expect(holding.reduce((sum, pack) => sum + pack.shapes.length, 0)).toBe(Number(shapes))

    press(fold())
    expect(folded().hidden).toBe(true)
  })
})

describe('the tab', () => {
  it('is no part of the list, so the foot has nothing of it to reset: “Done” stands alone there, and the reset with its line again on a tab of parts', () => {
    expect(SETTINGS_PARTS.map((part) => part.id)).not.toContain('packs')
    expect(foot()).toEqual(['These are the defaults.', 'Reset to defaults', 'Done'])
    press(tab('Icon packs'))
    expect(foot()).toEqual(['Done'])
    press(tab('Agent'))
    expect(foot()).toEqual(['These are the defaults.', 'Reset to defaults', 'Done'])
  })

  it('is one stop of the Tab key, so that the keys that scroll work on its list: its panel takes the keyboard, and no other tab’s panel does', () => {
    expect([...document.querySelectorAll<HTMLElement>('[role="tabpanel"]')].map((panel) => panel.getAttribute('tabindex'))).toEqual([null, null, null, '0'])
    expect(packs().closest('[role="tabpanel"]')?.getAttribute('tabindex')).toBe('0')
  })
})
