// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { connectorTextSize } from '../../model/textSize'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { enter, undoSteps } from '../factory/build/panel/testkit'
import { LINE_TEXT_SIZE_PART_ID, LINE_TEXT_SIZE_TITLE } from './LineTextSizePart'
import { SettingsDialog } from './SettingsDialog'
import { TEXT_SIZE_PART_ID } from './TextSizePart'
import { DRAWINGS_OWN_LOOK, RESET } from './words'

/**
 * The part "Text size on lines in this drawing" of Settings, as the dialog draws it on "Look": one line, the
 * heading and a number field; that it writes the drawing and nothing in the browser; and the reset of the foot.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }

/** The size of the text on a connector while neither it nor its drawing says one. */
const USUAL = connectorTextSize(undefined, {})
const doc = (): ArchDocument => useDoc.getState().doc
const look = () => document.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!
const part = () => document.querySelector<HTMLElement>(`[data-settings-part="${LINE_TEXT_SIZE_PART_ID}"]`)!
const field = () => part().querySelector<HTMLInputElement>('input')!
const reset = () => [...document.querySelectorAll<HTMLButtonElement>('.k-dialog__foot button')].find((one) => one.textContent === RESET)!
const greyed = () => reset().getAttribute('aria-disabled') === 'true'
const press = (el: HTMLElement): void => act(() => el.click())
/** The names under which the browser keeps something for the page. */
const kept = (): Array<string | null> => Array.from({ length: localStorage.length }, (_, at) => localStorage.key(at))

/** Two shapes and two connectors: `own` says a size for its text, `follows` says none. */
function drawing(): ArchDocument {
  const made = createDocument('Drawing')
  const layerId = made.layers[0].id
  for (const [id, x] of [['a', 0], ['b', 400], ['c', 800]] as const) made.nodes[id] = createNode({ id, kind: 'box', x, z: 0, layerId })
  made.edges.own = createEdge({ id: 'own', source: 'a', target: 'b', label: 'asks', style: { fontSize: 26 } })
  made.edges.follows = createEdge({ id: 'follows', source: 'b', target: 'c', label: 'answers' })
  return made
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas for the pictures of the other parts.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => useDoc.getState().setDocument(drawing()))
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
  press([...document.querySelectorAll<HTMLElement>('.k-dialog [role="tab"]')].find((tab) => tab.textContent === 'Look')!)
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  act(() => useDoc.getState().setDocument(createDocument()))
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "Text size on lines in this drawing" of Settings', () => {
  it('stands right under "Interface text size" on "Look", and the sentence about a drawing’s own look still ends the tab', () => {
    const parts = [...look().querySelectorAll<HTMLElement>('[data-settings-part]')].map((one) => one.dataset.settingsPart)
    expect(parts.slice(0, 2)).toEqual([TEXT_SIZE_PART_ID, LINE_TEXT_SIZE_PART_ID])
    expect(look().lastElementChild?.textContent).toBe(DRAWINGS_OWN_LOOK)
  })

  it('is one line and nothing under it: the heading, and beside it one number field that the heading names, which shows the usual size where the drawing says none', () => {
    expect(part().children).toHaveLength(1)
    const line = part().firstElementChild!
    expect([line.className, line.firstElementChild?.tagName, line.firstElementChild?.textContent]).toEqual(['settings__part-line', 'H3', LINE_TEXT_SIZE_TITLE])
    expect(part().querySelectorAll('input, button, [role="switch"], [role="radio"]')).toHaveLength(1)
    expect([field().getAttribute('aria-label'), Number(field().value)]).toEqual([LINE_TEXT_SIZE_TITLE, USUAL])
    expect(part().querySelector('p')).toBeNull()
  })

  it('has its field in a box of its own at the end of the heading\'s line, which the style sheet keeps short', () => {
    expect(field().closest('.settings__line-text-size')?.parentElement).toBe(part().firstElementChild)
  })

  it('a number typed is written into the drawing in one step of Undo, the connector that says none follows it, and the browser keeps nothing more', () => {
    const [steps, before] = [undoSteps(), kept()]
    enter(field(), '20')
    expect(doc().settings.connectorFontSize).toBe(20)
    expect([connectorTextSize(doc().edges.follows, doc().settings), connectorTextSize(doc().edges.own, doc().settings)]).toEqual([20, 26])
    expect([undoSteps(), kept()]).toEqual([steps + 1, before])
    act(() => useDoc.getState().undo())
    expect('connectorFontSize' in doc().settings).toBe(false)
  })

  it('the usual size typed says nothing again: the drawing keeps no such property, and typing it where nothing is said writes nothing', () => {
    const steps = undoSteps()
    enter(field(), String(USUAL))
    expect(undoSteps()).toBe(steps)
    enter(field(), '20')
    enter(field(), String(USUAL))
    expect(['connectorFontSize' in doc().settings, Number(field().value)]).toEqual([false, USUAL])
  })

  it('"Reset to defaults" is greyed where the drawing says no size; where it says one, it brings the usual size back in one step of Undo and takes no size of a single connector away', () => {
    expect(greyed()).toBe(true)
    enter(field(), '20')
    expect(greyed()).toBe(false)
    const steps = undoSteps()
    press(reset())
    expect(['connectorFontSize' in doc().settings, doc().edges.own.style.fontSize, Number(field().value)]).toEqual([false, 26, USUAL])
    expect([undoSteps(), greyed()]).toEqual([steps + 1, true])
  })
})
