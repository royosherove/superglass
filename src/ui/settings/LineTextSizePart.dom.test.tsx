// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { connectorTextSize } from '../../model/textSize'
import type { ArchDocument } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { enter, undoSteps } from '../factory/build/panel/testkit'
import { LINE_TEXT_SIZE_PART_ID, LINE_TEXT_SIZE_TITLE } from './LineTextSizePart'
import { resetAll } from './parts'
import { standInBrowser } from './pictureTestkit'
import { SAMPLE_WORD } from './sampleSketch'
import { SettingsDialog } from './SettingsDialog'
import { BACK_EXCEPT_DRAWING, DRAWINGS_OWN_LOOK, RESET } from './words'
import { DEFAULT_WALLS } from './zoneWallChoice'
import { chooseZoneWalls, zoneWalls } from './zoneWallChoices'

/**
 * The part "Text size on lines" of Settings, as the dialog draws it on "Look": one line, the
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

describe('the part "Text size on lines" of Settings', () => {
  it('stands with the four parts that are saved with the drawing on "Look", under the text size on shapes and over the one on layer names, and the sentence about what the Design tab holds still ends the tab', () => {
    const parts = [...look().querySelectorAll<HTMLElement>('[data-settings-part]')].map((one) => one.dataset.settingsPart)
    expect(parts.slice(-4)).toEqual(['drawingLook', 'shapeTextSize', LINE_TEXT_SIZE_PART_ID, 'layerTextSize'])
    expect(look().lastElementChild?.textContent).toBe(DRAWINGS_OWN_LOOK)
  })

  it('is one line and one small picture under it: the heading, and beside it one number field that the heading names, which shows the usual size where the drawing says none; the one word under the line is the sample word of the picture', () => {
    expect(part().children).toHaveLength(2)
    const [line, picture] = [...part().children]
    expect([picture.tagName, picture.getAttribute('class'), part().textContent]).toEqual(['svg', 'settings__sample', LINE_TEXT_SIZE_TITLE + SAMPLE_WORD])
    expect([line.className, line.firstElementChild?.tagName, line.firstElementChild?.textContent]).toEqual(['settings__part-line', 'H3', LINE_TEXT_SIZE_TITLE])
    expect(part().querySelectorAll('input, button, [role="switch"], [role="radio"]')).toHaveLength(1)
    expect([field().getAttribute('aria-label'), Number(field().value)]).toEqual([LINE_TEXT_SIZE_TITLE, USUAL])
    expect(part().querySelector('p')).toBeNull()
  })

  it('the small picture under the line draws one word on a line at the size of the field and follows the drawing at once: it asks for no frame, says nothing to a screen reader and is no stop of Tab', () => {
    const browser = standInBrowser('settings__sample')
    const picture = () => part().querySelector<SVGElement>('svg.settings__sample')!
    expect([picture().parentElement, picture().getAttribute('data-sample'), picture().getAttribute('aria-hidden')]).toEqual([part(), String(USUAL), 'true'])
    enter(field(), '20')
    expect([picture().getAttribute('data-sample'), browser.framesAsked()]).toEqual(['20', 0])
    expect(picture().querySelectorAll('a, button, input, title, [tabindex], [role]')).toHaveLength(0)
    expect(picture().hasAttribute('tabindex')).toBe(false)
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

  /** The drawing as a file may say it: this size for the text on its connectors, laid as a file is opened. */
  const open = (size: number): void => act(() => useDoc.getState().setDocument({ ...drawing(), settings: { ...drawing().settings, connectorFontSize: size } }))
  /** The words at the left of the foot. */
  const said = () => document.querySelector('.settings__defaults')?.textContent

  it('"Reset this tab to defaults" is greyed while every choice of "Look" is at its default, whatever size the drawing says: the field says 20 and the button has nothing to bring back', () => {
    expect(greyed()).toBe(true)
    enter(field(), '20')
    expect([greyed(), Number(field().value)]).toEqual([true, 20])
    open(1000)
    expect([greyed(), doc().settings.connectorFontSize]).toEqual([true, 1000])
  })

  it.each([
    ['the button of the foot', 20, () => press(reset())],
    ['the button of the foot', 1000, () => press(reset())],
    ['the reset of every part at once', 20, () => act(() => resetAll())],
    ['the reset of every part at once', 1000, () => act(() => resetAll())],
  ])('%s brings another choice of "Look" back and leaves a drawing that says %s the same to the byte, with no step of Undo more', (_, size, resetIt) => {
    open(size)
    act(() => chooseZoneWalls('size', 'small'))
    expect(greyed()).toBe(false)
    const [steps, before] = [undoSteps(), serializeDocument(doc())]
    resetIt()
    expect([zoneWalls(), greyed()]).toEqual([DEFAULT_WALLS, true])
    expect([serializeDocument(doc()), undoSteps(), doc().edges.own.style.fontSize]).toEqual([before, steps, 26])
  })

  it('says "Back, except this drawing." after the button while the field goes on saying a size of the drawing that is not the usual one', () => {
    enter(field(), '20')
    act(() => chooseZoneWalls('size', 'small'))
    press(reset())
    expect([said(), Number(field().value)]).toEqual([BACK_EXCEPT_DRAWING, 20])
  })
})
