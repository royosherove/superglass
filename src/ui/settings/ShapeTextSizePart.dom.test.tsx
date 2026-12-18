// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { scaledFontSize, SHAPE_TEXT_SIZE } from '../../model/textSize'
import type { ArchDocument } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { enter, key, leave, type, undoSteps } from '../factory/build/panel/testkit'
import { LINE_TEXT_SIZE_PART_ID } from './LineTextSizePart'
import { resetAll } from './parts'
import { standInBrowser } from './pictureTestkit'
import { SAMPLE_WORD } from './sampleSketch'
import { SettingsDialog } from './SettingsDialog'
import { SHAPE_TEXT_SIZE_PART_ID, SHAPE_TEXT_SIZE_SAYS, SHAPE_TEXT_SIZE_TITLE, shapeTextSizeStays } from './ShapeTextSizePart'
import { RESET } from './words'
import { DEFAULT_WALLS } from './zoneWallChoice'
import { chooseZoneWalls, zoneWalls } from './zoneWallChoices'

/**
 * The part "Text size on shapes in this drawing" of Settings, as the dialog draws it on "Look": one line, the
 * heading and a number field, and one sentence; that it resizes every text on every shape of the drawing as one
 * step of Undo, writes on Enter or as the field is left and never at a step, and writes nothing in the browser;
 * and the reset of the foot, which leaves it alone.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }

const doc = (): ArchDocument => useDoc.getState().doc
const look = () => document.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!
const part = () => document.querySelector<HTMLElement>(`[data-settings-part="${SHAPE_TEXT_SIZE_PART_ID}"]`)!
const field = () => part().querySelector<HTMLInputElement>('input')!
const reset = () => [...document.querySelectorAll<HTMLButtonElement>('.k-dialog__foot button')].find((one) => one.textContent === RESET)!
const greyed = () => reset().getAttribute('aria-disabled') === 'true'
const press = (el: HTMLElement): void => act(() => el.click())
/** The names under which the browser keeps something for the page. */
const kept = (): Array<string | null> => Array.from({ length: localStorage.length }, (_, at) => localStorage.key(at))
/** The size of each shape of the open diagram, by its id. */
const sizes = (): Record<string, number> => Object.fromEntries(Object.values(doc().nodes).map((node) => [node.id, node.style.fontSize]))
/** Sizes in the share of the number 20 over the usual one, by the one rounding. */
const at20 = (was: Record<string, number>) => Object.fromEntries(Object.entries(was).map(([id, size]) => [id, scaledFontSize(size, SHAPE_TEXT_SIZE, 20)]))

/** A box, a picture with its name under it, a heading and a box that a person sized by hand. */
function drawing(): ArchDocument {
  const made = createDocument('Drawing')
  const layerId = made.layers[0].id
  for (const [id, kind] of [['box', 'box'], ['picture', 'art'], ['heading', 'text']] as const) made.nodes[id] = createNode({ id, kind, x: 0, z: 0, layerId })
  made.nodes.own = createNode({ id: 'own', kind: 'box', x: 400, z: 0, layerId, style: { fontSize: 25.5 } })
  return made
}

/** The drawing as a file may say it: this number for the text on its shapes, laid as a file is opened. */
const open = (size: number): void => act(() => useDoc.getState().setDocument({ ...drawing(), settings: { ...drawing().settings, shapeFontSize: size } }))

/** What the app says at this moment, each message with its tone. */
const said = (): Array<[string, string]> => useUI.getState().toasts.map((toast) => [toast.message, toast.tone])
/** Takes down whatever the app says. */
const unsay = (): void => act(() => useUI.getState().toasts.forEach((toast) => useUI.getState().dismissToast(toast.id)))

/** The drawing as the file of a stranger says it, read by the reader of files: this number for the text on its shapes. */
function openFile(said: number): void {
  const file = JSON.parse(serializeDocument(drawing()))
  file.settings.shapeFontSize = said
  act(() => useDoc.getState().setDocument(parseDocument(file).doc))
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
  // The part stands behind a heading of the tab: its line is pressed first, as a person does, so that the field can take the keyboard.
  press(document.querySelector<HTMLElement>(`[aria-controls="${part().parentElement!.id}"]`)!)
})

afterEach(() => {
  unsay()
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  act(() => useDoc.getState().setDocument(createDocument()))
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "Text size on shapes in this drawing" of Settings', () => {
  it('stands right under the text size on lines, on "Look"', () => {
    const parts = [...look().querySelectorAll<HTMLElement>('[data-settings-part]')].map((one) => one.dataset.settingsPart)
    expect(parts.slice(6, 8)).toEqual([LINE_TEXT_SIZE_PART_ID, SHAPE_TEXT_SIZE_PART_ID])
  })

  it('is one line and one sentence: the heading, at its end one number field that the heading names, which shows 15 where the drawing says nothing, and under the line the sentence, one small picture and no other word but the sample word of the picture', () => {
    expect(part().children).toHaveLength(3)
    const [line, under, picture] = [...part().children]
    expect([picture.tagName, picture.getAttribute('class')]).toEqual(['svg', 'settings__sample'])
    expect([line.className, line.firstElementChild?.tagName, line.firstElementChild?.textContent]).toEqual(['settings__part-line', 'H3', SHAPE_TEXT_SIZE_TITLE])
    expect(part().querySelectorAll('input, button, [role="switch"], [role="radio"]')).toHaveLength(1)
    expect([field().getAttribute('aria-label'), Number(field().value)]).toEqual([SHAPE_TEXT_SIZE_TITLE, 15])
    expect(field().closest('.settings__line-text-size')?.parentElement).toBe(line)
    expect([under.tagName, under.className, under.textContent]).toEqual(['P', 'settings__flag-whose', SHAPE_TEXT_SIZE_SAYS])
    expect([SHAPE_TEXT_SIZE_TITLE, SHAPE_TEXT_SIZE_SAYS]).toEqual(['Text size on shapes in this drawing', '15 is the usual size. Another number makes every text on shapes larger or smaller by the same share.'])
    expect(part().textContent).toBe(SHAPE_TEXT_SIZE_TITLE + SHAPE_TEXT_SIZE_SAYS + SAMPLE_WORD)
  })

  it('the small picture under the sentence draws one word under a shape at the size of the field and follows the drawing, not an arrow key: it asks for no frame, says nothing to a screen reader and is no stop of Tab', () => {
    const browser = standInBrowser('settings__sample')
    const picture = () => part().querySelector<SVGElement>('svg.settings__sample')!
    expect([picture().parentElement, picture().getAttribute('data-sample'), picture().getAttribute('aria-hidden')]).toEqual([part(), '15', 'true'])
    act(() => field().focus())
    key(field(), 'ArrowUp')
    expect(picture().getAttribute('data-sample')).toBe('15')
    enter(field(), '20')
    expect([picture().getAttribute('data-sample'), browser.framesAsked()]).toEqual(['20', 0])
    expect(picture().querySelectorAll('a, button, input, title, [tabindex], [role]')).toHaveLength(0)
    expect(picture().hasAttribute('tabindex')).toBe(false)
  })

  it('shows the number that the drawing says, also one beyond what the field takes', () => {
    open(20)
    expect(Number(field().value)).toBe(20)
    open(1000)
    expect(Number(field().value)).toBe(1000)
  })

  it.each([
    [1000, '15'],
    [1, '15'],
    [3, '15'],
    [200.4, '15'],
    [999.96, '15'],
    [15.04, '15'],
    [40.26, '40.3'],
    [6.04, '6'],
    [40, '40'],
  ])('a file that says %s over shapes at 15 to 25.5: the field shows %s, a number that it can write itself, and that number typed again changes nothing', (said, shown) => {
    openFile(said)
    const [steps, before, was] = [undoSteps(), serializeDocument(doc()), sizes()]
    expect([field().value, was]).toEqual([shown, { box: 15, picture: 17, heading: 20, own: 25.5 }])
    type(field(), '7')
    enter(field(), shown)
    expect([undoSteps(), serializeDocument(doc()), field().value]).toEqual([steps, before, shown])
    key(field(), 'ArrowUp')
    expect(Number(field().value)).toBe(Number(shown) + 1)
    key(field(), 'Escape')
    leave(field())
    expect([undoSteps(), serializeDocument(doc())]).toEqual([steps, before])
  })

  it('a number that would bring a text to the most a size may be is not written: the drawing is the same to the byte with no step of Undo, one sentence says why and what to try, and the field shows the number that stands again', () => {
    const made = drawing()
    made.nodes.own = createNode({ id: 'own', kind: 'text', x: 400, z: 0, layerId: made.layers[0].id, style: { fontSize: 128 } })
    act(() => useDoc.getState().setDocument(made))
    const [steps, before, was] = [undoSteps(), serializeDocument(doc()), doc()]
    const sentence = 'That size would make some text too large to keep its proportions. Try a number nearer to 15.'
    enter(field(), '120')
    expect([undoSteps(), serializeDocument(doc()), doc() === was, field().value]).toEqual([steps, before, true, '15'])
    expect([said(), shapeTextSizeStays('most', 15)]).toEqual([[[sentence, 'error']], sentence])
    // The field stands at 15 again in every way: an arrow key steps from 15, and 15 typed is no change.
    key(field(), 'ArrowUp')
    expect(field().value).toBe('16')
    key(field(), 'Escape')
    enter(field(), '15')
    expect([undoSteps(), doc() === was]).toEqual([steps, true])
    // Asked again, as the field is left: said once, not twice, and nothing is written.
    unsay()
    type(field(), '120')
    leave(field())
    type(field(), '120')
    leave(field())
    expect([said(), undoSteps(), doc() === was, field().value]).toEqual([[[sentence, 'error']], steps, true, '15'])
    // A number nearer to 15 is taken.
    enter(field(), '100')
    expect([doc().settings.shapeFontSize, doc().nodes.own.style.fontSize, undoSteps(), field().value]).toEqual([100, 853.33, steps + 1, '100'])
  })

  it('a number that would bring a text to the least a size may be is not written either: over a file that says 200, 6 typed leaves the drawing as it is and the field at 200', () => {
    openFile(200)
    const [steps, before] = [undoSteps(), serializeDocument(doc())]
    enter(field(), '6')
    expect([undoSteps(), serializeDocument(doc()), field().value]).toEqual([steps, before, '200'])
    expect(said()).toEqual([['That size would make some text too small to keep its proportions. Try a number nearer to 200.', 'error']])
    enter(field(), '15')
    expect([sizes(), 'shapeFontSize' in doc().settings, undoSteps()]).toEqual([{ box: 1.13, picture: 1.27, heading: 1.5, own: 1.91 }, false, steps + 1])
    enter(field(), '200')
    expect([sizes(), undoSteps()]).toEqual([{ box: 15.07, picture: 16.93, heading: 20, own: 25.47 }, steps + 2])
  })

  it('a look writes nothing: the field taken and left, Enter with nothing typed and the shown number typed again leave the drawing the same to the byte, with no step of Undo', () => {
    const [steps, before, was] = [undoSteps(), serializeDocument(doc()), doc()]
    act(() => field().focus())
    leave(field())
    act(() => field().focus())
    key(field(), 'Enter')
    enter(field(), '15')
    type(field(), '15')
    leave(field())
    expect([undoSteps(), serializeDocument(doc()), doc() === was]).toEqual([steps, before, true])
  })

  it('20 typed and Enter makes every text on every shape a third larger, one sized by hand too, as one step of Undo; the drawing says 20 and the browser keeps nothing more', () => {
    const [steps, before, was, file] = [undoSteps(), kept(), sizes(), serializeDocument(doc())]
    enter(field(), '20')
    expect(sizes()).toEqual(at20(was))
    expect(sizes()).toEqual({ box: 20, picture: 22.67, heading: 26.67, own: 34 })
    expect([doc().settings.shapeFontSize, undoSteps(), kept(), Number(field().value)]).toEqual([20, steps + 1, before, 20])
    act(() => useDoc.getState().undo())
    expect([serializeDocument(doc()), Number(field().value)]).toEqual([file, 15])
  })

  it('a number typed is written as the field is left, once', () => {
    const [steps, was] = [undoSteps(), sizes()]
    type(field(), '20')
    expect([undoSteps(), 'shapeFontSize' in doc().settings]).toEqual([steps, false])
    leave(field())
    expect([sizes(), doc().settings.shapeFontSize, undoSteps()]).toEqual([at20(was), 20, steps + 1])
  })

  it('an arrow key changes the number in the field and writes nothing: five presses up and the field left are one change from 15 to 20, as 20 typed is', () => {
    const [steps, was, file] = [undoSteps(), sizes(), serializeDocument(doc())]
    act(() => field().focus())
    for (let press = 0; press < 5; press++) key(field(), 'ArrowUp')
    expect([field().value, undoSteps(), serializeDocument(doc())]).toEqual(['20', steps, file])
    leave(field())
    expect([sizes(), doc().settings.shapeFontSize, undoSteps()]).toEqual([at20(was), 20, steps + 1])
  })

  it('15 typed gives every size back and the drawing says nothing again; fifteen presses of an arrow key and 15 typed leave no size a hair off', () => {
    const file = serializeDocument(doc())
    enter(field(), '20')
    enter(field(), '15')
    expect(['shapeFontSize' in doc().settings, serializeDocument(doc()), Number(field().value)]).toEqual([false, file, 15])
    for (let press = 0; press < 15; press++) key(field(), 'ArrowUp')
    key(field(), 'Enter')
    expect(doc().settings.shapeFontSize).toBe(30)
    enter(field(), '15')
    expect(serializeDocument(doc())).toBe(file)
  })

  it('Esc takes a number that stands unwritten in the field back, as in every number field: nothing is written', () => {
    const [steps, file] = [undoSteps(), serializeDocument(doc())]
    type(field(), '40')
    key(field(), 'Escape')
    leave(field())
    expect([undoSteps(), serializeDocument(doc()), Number(field().value)]).toEqual([steps, file, 15])
  })

  it('"Reset to defaults" stays greyed with 20 typed and nothing else changed: the number is the drawing\'s, and the button has nothing to bring back', () => {
    expect(greyed()).toBe(true)
    enter(field(), '20')
    expect([greyed(), Number(field().value)]).toEqual([true, 20])
  })

  it.each([
    ['the button of the foot', () => press(reset())],
    ['the reset of every part at once', () => act(() => resetAll())],
  ])('%s brings another choice of "Look" back and leaves the number and every size: the drawing is the same to the byte, with no step of Undo more', (_, resetIt) => {
    enter(field(), '20')
    act(() => chooseZoneWalls('size', 'small'))
    expect(greyed()).toBe(false)
    const [steps, before] = [undoSteps(), serializeDocument(doc())]
    resetIt()
    expect([zoneWalls(), greyed()]).toEqual([DEFAULT_WALLS, true])
    expect([serializeDocument(doc()), undoSteps(), doc().settings.shapeFontSize, Number(field().value)]).toEqual([before, steps, 20, 20])
  })
})
