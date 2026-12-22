// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installScreenStandIn } from '../../commands/screenStandIn'
import { createLayer } from '../../model/defaults'
import { storeys } from '../../model/testing/drawing'
import type { Layer } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { layersToTick } from './layerTicks'
import { movedByTheWheel } from './listOfTheBar'
import { ReaderBar } from './readerBar'
import { LAYER_WORDS } from './readerBarWords'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

/** The whole screen of the browser, which jsdom has not. */
const screen = installScreenStandIn()
const onTheScreen = (on: boolean): void => act(() => screen.change(on ? document.documentElement : null))

let root: Root
function drawn(): void {
  root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(<ReaderBar />))
}

const bar = () => document.querySelector<HTMLElement>('[role="toolbar"]')!
const names = () => [...bar().querySelectorAll<HTMLElement>('[data-control]')].map((control) => control.dataset.control)
const word = () => bar().querySelector<HTMLButtonElement>('[data-control="layers"]')
const list = () => bar().querySelector<HTMLElement>('[data-open-list]')
const ticks = () => [...bar().querySelectorAll<HTMLButtonElement>('[role="checkbox"]')]
/** The list as a reader meets it: each layer by its name, with whether its tick is set. */
const read = () => ticks().map((tick) => [tick.querySelector('bdi')?.textContent, tick.getAttribute('aria-checked')])
const foot = () => list()?.querySelector<HTMLButtonElement>(':scope > button')
const press = (control: HTMLElement | null | undefined) => act(() => control?.click())
const aside = () => useUI.getState().asideLayerIds
/** A text made of code points, so that no mark of it stands in this file. */
const marks = (...points: number[]): string => String.fromCodePoint(...points)

describe('the layers that a reader can tick', () => {
  const layer = (name: string, more: Partial<Layer> = {}): Layer => ({ ...createLayer(name, 0, name), ...more })

  it('are those that the drawing shows, the top one first: a layer whose eye is closed is not offered', () => {
    expect(layersToTick([layer('cellar'), layer('attic store', { visible: false }), layer('shop'), layer('roof')])).toEqual([
      { id: 'roof', name: 'roof' },
      { id: 'shop', name: 'shop' },
      { id: 'cellar', name: 'cellar' },
    ])
  })

  it('are named on one line, within the bound of a name in a row: a long name is cut, and a break in it is a blank', () => {
    const [long, broken] = layersToTick([{ ...layer('b'), name: `north${marks(0x0a)}wing` }, { ...layer('a'), name: 'w'.repeat(300) }])
    expect([long.name.length, long.name.endsWith('…'), broken.name]).toEqual([80, true, 'north wing'])
  })

  it('a name that shows nothing is said as the layer by its number from the top', () => {
    // A mark of no width, a mark that turns the line, and blanks.
    const empty = [marks(0x200b), marks(0x202e), '   ']
    expect(layersToTick(empty.map((name, at) => ({ ...layer(`l${at}`), name }))).map(({ name }) => name)).toEqual([`${LAYER_WORDS.unnamed} 1`, `${LAYER_WORDS.unnamed} 2`, `${LAYER_WORDS.unnamed} 3`])
  })
})

describe('the layers in the bar of a reader', () => {
  beforeEach(() => {
    screen.reset()
    useDoc.getState().setDocument(storeys())
  })
  afterEach(() => {
    act(() => root.unmount())
    act(() => useUI.getState().setLayersAside([]))
    vi.restoreAllMocks()
    document.body.replaceChildren()
  })

  it('are not offered in the small frame, whatever the drawing holds', () => {
    drawn()
    expect([names().includes('layers'), list()]).toEqual([false, null])
  })

  it('on the whole screen the bar has the word before the control of the screen, after a rule, where the open diagram shows two layers or more; with one layer it has none', () => {
    drawn()
    onTheScreen(true)
    const three = [names(), word()?.textContent, word()?.getAttribute('aria-label'), word()?.getAttribute('aria-expanded'), word()?.parentElement?.previousElementSibling?.tagName, word()?.getAttribute('aria-keyshortcuts')]
    act(() => useDoc.getState().setDocument({ ...storeys(), layers: [createLayer('Mid', 1, 'mid'), { ...createLayer('Top', 2, 'top'), visible: false }] }))
    expect([three, names()]).toEqual([
      [['flat', 'space', 'fit', 'zoomOut', 'zoomIn', 'layers', 'find', 'screen'], LAYER_WORDS.shows, LAYER_WORDS.does, 'false', 'SPAN', null],
      ['flat', 'space', 'fit', 'zoomOut', 'zoomIn', 'find', 'screen'],
    ])
  })

  it('a press on the word opens the list right after it, each layer a tick that is set, the top one first, and Show all at its foot; a press more closes it', () => {
    drawn()
    onTheScreen(true)
    press(word())
    const open = [word()?.getAttribute('aria-expanded'), word()?.nextElementSibling === list(), read(), ticks().every((tick) => tick.tagName === 'BUTTON' && tick.type === 'button'), foot()?.textContent, foot()?.getAttribute('aria-disabled')]
    press(word())
    expect([open, word()?.getAttribute('aria-expanded'), list()]).toEqual([['true', true, [['Top', 'true'], ['Mid', 'true'], ['Low', 'true']], true, LAYER_WORDS.showAll, 'true'], 'false', null])
  })

  it('a press on a tick takes the layer off the stage for this reader and a press more brings it back; Show all brings every layer back; the drawing is the same after any of them', () => {
    drawn()
    onTheScreen(true)
    press(word())
    const before = useDoc.getState().doc
    const written = serializeDocument(before)
    press(ticks()[0])
    press(ticks()[2])
    const two = [aside(), read().map(([, set]) => set), foot()?.getAttribute('aria-disabled')]
    press(ticks()[0])
    const one = aside()
    press(foot())
    expect([two, one, aside(), read().map(([, set]) => set)]).toEqual([[['top', 'low'], ['false', 'true', 'false'], 'false'], ['low'], [], ['true', 'true', 'true']])
    expect([useDoc.getState().doc === before, serializeDocument(useDoc.getState().doc) === written]).toEqual([true, true])
  })

  it('the name of a layer is text in an element of its own, whatever it spells: no element is made of it, and its hint is the same text', () => {
    // "<img src=x onerror=alert(1)>" and a name with a mark that turns the line.
    const spelled = `${marks(0x3c)}img src=x onerror=alert(1)${marks(0x3e)}`
    act(() => useDoc.getState().setDocument({ ...storeys(), layers: [createLayer(spelled, 0, 'a'), createLayer(`ab${marks(0x202e)}cd`, 1, 'b')] }))
    drawn()
    onTheScreen(true)
    press(word())
    const said = ticks().map((tick) => tick.querySelector('bdi')!)
    expect(said.map((name) => [name.textContent, name.childNodes.length, name.firstChild?.nodeType, name.parentElement?.title])).toEqual([
      ['abcd', 1, Node.TEXT_NODE, 'abcd'],
      [spelled, 1, Node.TEXT_NODE, spelled],
    ])
    expect([list()?.querySelectorAll('img, a, [style*="url"]').length, list()?.querySelectorAll('*').length]).toEqual([0, 2 * 3 + 2])
  })

  it('leaving the whole screen puts back every layer and takes the word and its list away; on the screen again the list is closed', () => {
    drawn()
    onTheScreen(true)
    press(word())
    press(ticks()[1])
    const hidden = aside()
    onTheScreen(false)
    const left = [aside(), names().includes('layers'), list()]
    onTheScreen(true)
    expect([hidden, left, word()?.getAttribute('aria-expanded'), list()]).toEqual([['mid'], [[], false, null], 'false', null])
  })

  it('the list is of the open diagram: it is read again when the reader goes inside a shape and comes out, and where the diagram inside shows one layer the word waits outside', () => {
    drawn()
    onTheScreen(true)
    press(word())
    const within = (layers: Layer[]) => act(() => useDoc.getState().setDocument({ ...storeys(true), layers }))
    within([createLayer('Racks', 0, 'racks'), createLayer('Vents', 1, 'vents')])
    const inside = read()
    within([createLayer('Racks', 0, 'racks')])
    const alone = [names().includes('layers'), list()]
    act(() => useDoc.getState().setDocument(storeys()))
    expect([inside, alone, read()]).toEqual([[['Vents', 'true'], ['Racks', 'true']], [false, null], [['Top', 'true'], ['Mid', 'true'], ['Low', 'true']]])
  })

  it('Show all brings back the layers of its list: a layer that the reader took off in the diagram around it is off again once they are back there, until they leave the screen', () => {
    drawn()
    onTheScreen(true)
    press(word())
    press(ticks()[0])
    act(() => useDoc.getState().setDocument({ ...storeys(true), layers: [createLayer('Racks', 0, 'racks'), createLayer('Vents', 1, 'vents')] }))
    const nothingHere = foot()?.getAttribute('aria-disabled')
    press(ticks()[1])
    const here = aside()
    press(foot())
    const shown = aside()
    act(() => useDoc.getState().setDocument(storeys()))
    const around = aside()
    onTheScreen(false)
    expect([nothingHere, here, shown, around, aside()]).toEqual(['true', ['racks'], [], ['top'], []])
  })

  it('a tick is of the layer of its diagram: a layer that the reader took off leaves the layer of the same name and id inside a shape on the stage, and each diagram has its ticks again when the reader is back in it', () => {
    drawn()
    onTheScreen(true)
    press(word())
    press(ticks()[0])
    const outside = [aside(), read()]
    // The diagram inside box b has layers of the same three ids.
    act(() => useDoc.getState().setDocument(storeys(true)))
    const inside = [aside(), read()]
    press(ticks()[1])
    act(() => useDoc.getState().setDocument(storeys()))
    const outsideAgain = [aside(), read()]
    act(() => useDoc.getState().setDocument(storeys(true)))
    const allSet = [['Top', 'true'], ['Mid', 'true'], ['Low', 'true']]
    expect([outside, inside, outsideAgain, aside()]).toEqual([[['top'], [['Top', 'false'], ...allSet.slice(1)]], [[], allSet], [['top'], [['Top', 'false'], ...allSet.slice(1)]], ['mid']])
  })

  it('a diagram inside that shows one layer is never left empty: its layer is on the stage though the reader took off the layer of the same id outside, where the bar has no word to bring it back', () => {
    drawn()
    onTheScreen(true)
    press(word())
    press(ticks()[0])
    act(() => useDoc.getState().setDocument({ ...storeys(true), layers: [createLayer('Top', 0, 'top')] }))
    const inside = [names().includes('layers'), aside()]
    act(() => useDoc.getState().setDocument(storeys()))
    expect([inside, aside()]).toEqual([[false, []], ['top']])
  })

  it('leaving the whole screen forgets the ticks of every diagram, the open one and the others', () => {
    drawn()
    onTheScreen(true)
    press(word())
    press(ticks()[0])
    act(() => useDoc.getState().setDocument(storeys(true)))
    onTheScreen(false)
    onTheScreen(true)
    act(() => useDoc.getState().setDocument(storeys()))
    expect(aside()).toEqual([])
  })

  it('the bar stands for as long as its list is open, wherever the pointer is', () => {
    drawn()
    onTheScreen(true)
    const away = bar().style.opacity
    press(word())
    const open = bar().style.opacity
    press(word())
    expect([away, open, bar().style.opacity]).toEqual(['0', '1', '0'])
  })

  it('a wheel over the ticks moves the list by as much, since the frame keeps every wheel from its page', () => {
    drawn()
    onTheScreen(true)
    press(word())
    // Forty rows in a room of 378 px, which jsdom does not lay out.
    const rows = Object.defineProperties(ticks()[0].parentElement!, { clientHeight: { value: 378 }, scrollHeight: { value: 1360 } })
    const wheel = (deltaY: number, deltaMode: number): number => {
      act(() => void rows.dispatchEvent(Object.assign(new Event('wheel', { bubbles: true }), { deltaY, deltaMode })))
      return rows.scrollTop
    }
    expect([wheel(60, 0), wheel(1, 2), wheel(1e300, 0), wheel(-1e300, 0)]).toEqual([60, 404, 982, 0])
  })
})

describe('where a wheel moves the list of layers', () => {
  /** Forty rows of 34 px in a room of 378 px: the list ends at 982 px. */
  const room = { clientHeight: 378, scrollHeight: 1360 }
  const [PX, LINES, PAGES] = [0, 1, 2]

  it('by as many px as the wheel counts, and by a row for each line that it counts', () => {
    expect([movedByTheWheel(100, { deltaY: 60, deltaMode: PX }, room), movedByTheWheel(204, { deltaY: -3, deltaMode: LINES }, room), movedByTheWheel(0, { deltaY: 3, deltaMode: LINES }, room)]).toEqual([160, 102, 102])
  })

  it('by the height of its room less a row for each page that the wheel counts, so that the last row seen is the first one after', () => {
    expect([movedByTheWheel(0, { deltaY: 1, deltaMode: PAGES }, room), movedByTheWheel(700, { deltaY: -1, deltaMode: PAGES }, room)]).toEqual([344, 356])
  })

  it('no further than its ends, whatever the number: past what a browser takes it is at its last row, or at its first', () => {
    const far = [1e7, 1e300, Number.MAX_VALUE, Infinity]
    expect([...far.map((deltaY) => movedByTheWheel(136, { deltaY, deltaMode: PX }, room)), ...far.map((deltaY) => movedByTheWheel(136, { deltaY: -deltaY, deltaMode: PAGES }, room))]).toEqual([982, 982, 982, 982, 0, 0, 0, 0])
  })

  it('a list that has room for all of its rows does not move', () => {
    expect(movedByTheWheel(0, { deltaY: 300, deltaMode: PX }, { clientHeight: 378, scrollHeight: 378 })).toBe(0)
  })
})
