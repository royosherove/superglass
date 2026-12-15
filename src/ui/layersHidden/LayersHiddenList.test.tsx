// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { PUT_ALL_LAYERS_BACK, PUT_ALL_LAYERS_BACK_HINT, PUT_ALL_LAYERS_BACK_TITLE } from '../../commands/defs/layerRaise'
import { resetApp } from '../../commands/defs/testkit'
import { commandHint } from '../../commands/meta'
import { getCommand } from '../../commands/registry'
import { CUBE_CORNER } from '../../scene/stage/constants'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { sideDoorShown, toggleSidePanel } from '../sidePanel/away'
import { LayersHiddenList } from './LayersHiddenList'
import { bringBackSays, HEADING, PUT_IT_BACK, PUT_THEM_BACK } from './words'

/*
 * The list "Layers hidden here" wired to the real stores, in a page without layout: when it is there, what a
 * row says, and what a press on a row does. Where it stands and how it looks is held against the running app.
 * And the block that stands in its place while layers are raised and none is hidden here: the state as words
 * and one button, which runs a command of the app's own registry. The same button ends the list while a layer
 * is hidden here and a layer is raised.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }
const ui = () => useUI.getState()
const list = () => page.host.querySelector<HTMLElement>('.layers-hidden')
const rows = () => [...page.host.querySelectorAll<HTMLButtonElement>('.layers-hidden__row')]
const names = () => rows().map((row) => row.textContent)
const hide = (...ids: string[]) => act(() => ui().setLayersAside(ids))
const spread = (to: number) => act(() => useDoc.getState().updateSettings({ layerSpacing: to }))
/** A colour as the page keeps it in a style. */
const asDrawn = (colour: string): string => Object.assign(document.createElement('span').style, { background: colour }).background
const press = (row: Element) => act(() => void row.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))

beforeAll(() => registerAllCommands())

beforeEach(() => {
  resetApp()
  useUI.setState({ asideLayerIds: [], showUI: true, presenting: false, exporting: false, viewMode: '2d' })
  page = placeInPage()
  act(() => page.root.render(<LayersHiddenList />))
})

afterEach(() => {
  takeOutOfPage(page)
  useUI.setState({ asideLayerIds: [], showUI: true, presenting: false, exporting: false })
})

describe('the list “Layers hidden here”', () => {
  it('puts nothing in the page while no layer is hidden here', () => {
    expect(page.host.innerHTML).toBe('')
  })

  it('is a group that a screen reader hears by its heading, said once, with one row for each hidden layer, the top layer first', () => {
    hide('base', 'top')
    expect(HEADING).toBe('Layers hidden here')
    expect(page.host.textContent).toBe(`${HEADING}TopBase`)
    expect([list()?.getAttribute('role'), document.getElementById(list()!.getAttribute('aria-labelledby')!)?.textContent]).toEqual(['group', HEADING])
    expect(page.host.querySelectorAll('.layers-hidden__heading button, .layers-hidden > button')).toHaveLength(0)
  })

  it('draws a row as the colour of its layer and its name, a button named “Bring back the layer” with the name whole; a layer with no name is “Unnamed layer”', () => {
    act(() => useDoc.getState().updateLayer('mid', { name: '  ' }))
    hide('mid', 'top')
    const colours = Object.fromEntries(useDoc.getState().doc.layers.map((layer) => [layer.id, layer.color]))
    expect(names()).toEqual(['Top', 'Unnamed layer'])
    expect(rows().map((row) => row.getAttribute('aria-label'))).toEqual([bringBackSays('Top'), 'Bring back the layer Unnamed layer'])
    expect(rows().map((row) => row.querySelector<HTMLElement>('.chrome-status__chip')?.style.background)).toEqual([asDrawn(colours.top), asDrawn(colours.mid)])
    expect(colours.top).not.toBe(colours.mid)
    expect(rows().every((row) => row.querySelector('.chrome-status__chip')?.getAttribute('aria-hidden') === 'true' && row.querySelectorAll('svg, kbd').length === 0)).toBe(true)
  })

  it('brings back the layer of the pressed row alone, at once: the other row stays, and the last press takes the list out of the page', () => {
    hide('base', 'mid', 'top')
    press(rows()[1])
    expect([ui().asideLayerIds, names()]).toEqual([['base', 'top'], ['Top', 'Base']])
    press(rows()[0])
    expect([ui().asideLayerIds, names()]).toEqual([['base'], ['Base']])
    press(rows()[0])
    expect([ui().asideLayerIds, page.host.innerHTML]).toEqual([[], ''])
  })

  it('changes nothing of the drawing by a press: the document is the same object, Undo has no step more, nothing is unsaved, no message is said and the browser keeps no key more', () => {
    hide('mid')
    const before = { doc: useDoc.getState().doc, past: useDoc.getState().past.length, dirty: useDoc.getState().dirty, toasts: ui().toasts.length, keys: window.localStorage.length + window.sessionStorage.length }
    press(rows()[0])
    expect(useDoc.getState().doc).toBe(before.doc)
    expect({ past: useDoc.getState().past.length, dirty: useDoc.getState().dirty, toasts: ui().toasts.length, keys: window.localStorage.length + window.sessionStorage.length }).toEqual({ past: before.past, dirty: before.dirty, toasts: before.toasts, keys: before.keys })
  })

  it('goes when the set is emptied by anyone, with another drawing, and with a diagram inside a shape opened', () => {
    hide('mid')
    hide()
    expect(list()).toBeNull()
    hide('mid')
    const shape = Object.keys(useDoc.getState().doc.nodes)[0]
    act(() => {
      useDoc.getState().createSubDiagram(shape)
      useDoc.getState().enterDiagram(shape)
    })
    expect([ui().asideLayerIds, list()]).toEqual([[], null])
    act(() => useDoc.getState().exitDiagram())
    hide('mid')
    act(() => useDoc.getState().newDocument('Another'))
    expect([ui().asideLayerIds, list()]).toEqual([[], null])
  })

  it('never takes the keyboard by itself, when it comes or when a row is added, and its rows are buttons that Tab reaches', () => {
    hide('mid')
    hide('mid', 'top')
    expect(document.activeElement).toBe(document.body)
    expect(rows().map((row) => [row.tagName, row.tabIndex, row.disabled])).toEqual([['BUTTON', 0, false], ['BUTTON', 0, false]])
  })

  it('is not in the page with the interface off, while someone presents, while a picture or a film is made, nor in the moments its holder names', () => {
    hide('mid')
    for (const state of [{ showUI: false }, { presenting: true }, { exporting: true }]) {
      act(() => useUI.setState(state))
      expect(list(), JSON.stringify(state)).toBeNull()
      act(() => useUI.setState({ showUI: true, presenting: false, exporting: false }))
      expect(list(), JSON.stringify(state)).not.toBeNull()
    }
    act(() => page.root.render(<LayersHiddenList hidden />))
    expect(list()).toBeNull()
  })

  it('stands in the corner of the stage in the flat view, and under the corner, by the height that the view cube keeps, where something has it: the cube in the 3D view, the button that shows the side panel in the flat view', () => {
    hide('mid')
    expect(list()?.style.top).toBe('')
    act(() => useUI.setState({ viewMode: '3d' }))
    expect(list()?.style.top).toBe(`${CUBE_CORNER.height}px`)
    act(() => useUI.setState({ viewMode: '2d' }))
    expect(list()?.style.top).toBe('')
    act(() => toggleSidePanel())
    expect([sideDoorShown(ui(), false), list()?.style.top]).toEqual([true, `${CUBE_CORNER.height}px`])
    act(() => toggleSidePanel())
    expect(list()?.style.top).toBe('')
  })
})

const buttons = () => [...page.host.querySelectorAll<HTMLButtonElement>('.layers-hidden button')]
const raise = (id: string, room: number) => act(() => useDoc.getState().setLayerGap(id, room))
const room = () => ({ ...useDoc.getState().layerGaps() })
/** Which button of the kit a button is: the outlined one shows its edge and its ground at rest, the ghost one does not. */
const kind = (button: Element | undefined) => [...(button?.classList ?? [])].filter((name) => /^k-btn--(default|ghost|primary|danger)$/.test(name))

describe('the block while layers are raised and none is hidden here', () => {
  const button = () => page.host.querySelector<HTMLButtonElement>('.layers-hidden button')

  beforeEach(() => act(() => useUI.setState({ viewMode: '3d' })))

  it('stands in the block of the list with no heading and no row: the state as the status bar says it, as words, and one outlined button that says what a press does, for one layer and for more', () => {
    raise('mid', 240)
    expect([PUT_IT_BACK, PUT_THEM_BACK]).toEqual(['Put it back', 'Put them back'])
    expect([page.host.textContent, button()?.textContent, kind(button()!)]).toEqual([`Mid raised 240${PUT_IT_BACK}`, PUT_IT_BACK, ['k-btn--default']])
    expect([list()?.getAttribute('data-testid'), list()?.querySelectorAll('button').length, page.host.querySelectorAll('.layers-hidden__heading, .layers-hidden__row, svg, kbd, [role="tooltip"]').length]).toEqual(['layers-hidden', 1, 0])
    expect([button()?.getAttribute('aria-label'), button()?.getAttribute('title'), button()?.getAttribute('data-command')]).toEqual([null, null, PUT_ALL_LAYERS_BACK])
    raise('top', 120)
    expect([page.host.textContent, button()?.textContent]).toEqual([`2 layers raised${PUT_THEM_BACK}`, PUT_THEM_BACK])
  })

  it('is a group that a screen reader hears by the state, said once', () => {
    raise('mid', 240)
    expect([list()?.getAttribute('role'), document.getElementById(list()!.getAttribute('aria-labelledby')!)?.textContent]).toEqual(['group', 'Mid raised 240'])
    raise('top', 120)
    expect(document.getElementById(list()!.getAttribute('aria-labelledby')!)?.textContent).toBe('2 layers raised')
  })

  it('runs the command “Put all layers back” at a press: every raised layer is down and the button is gone', () => {
    raise('mid', 240)
    raise('top', 120)
    expect(getCommand(PUT_ALL_LAYERS_BACK)?.title).toBe('Put all layers back')
    press(button()!)
    expect([room(), page.host.innerHTML]).toEqual([{}, ''])
  })

  it('changes nothing of the drawing by a press: the drawing is the same to the letter, Undo has no step more, nothing is unsaved, no message is said and the browser keeps no key more', () => {
    const before = { drawing: JSON.stringify(useDoc.getState().doc), past: useDoc.getState().past, dirty: useDoc.getState().dirty, toasts: ui().toasts.length, keys: window.localStorage.length + window.sessionStorage.length }
    raise('mid', 240)
    press(button()!)
    expect(JSON.stringify(useDoc.getState().doc)).toBe(before.drawing)
    expect(useDoc.getState().past).toBe(before.past)
    expect({ dirty: useDoc.getState().dirty, toasts: ui().toasts.length, keys: window.localStorage.length + window.sessionStorage.length }).toEqual({ dirty: before.dirty, toasts: before.toasts, keys: before.keys })
  })

  it('gives its place to the list while a layer is hidden here, which ends with one row more for the raised layers, and stands where the list stood once the last hidden layer is back', () => {
    raise('mid', 240)
    hide('top')
    expect(page.host.textContent).toBe(`${HEADING}Top${PUT_ALL_LAYERS_BACK_TITLE}`)
    expect(list()?.querySelectorAll('button')).toHaveLength(2)
    const stood = list()?.style.top
    press(rows()[0])
    expect([page.host.textContent, list()?.style.top]).toEqual([`Mid raised 240${PUT_IT_BACK}`, stood])
  })

  it('is not in the page while the layers lie together, where no raise shows, and stands again with the same room once they are spread apart', () => {
    raise('mid', 240)
    spread(0)
    expect(list()).toBeNull()
    spread(40)
    expect(page.host.textContent).toBe(`Mid raised 240${PUT_IT_BACK}`)
  })

  it('goes when the last raise is down by whatever way: a layer let down, another drawing, a diagram inside a shape opened', () => {
    raise('mid', 240)
    raise('mid', 0)
    expect(list()).toBeNull()
    raise('mid', 240)
    const shape = Object.keys(useDoc.getState().doc.nodes)[0]
    act(() => {
      useDoc.getState().createSubDiagram(shape)
      useDoc.getState().enterDiagram(shape)
    })
    expect(list()).toBeNull()
    act(() => useDoc.getState().exitDiagram())
    raise('mid', 240)
    expect(list()).not.toBeNull()
    act(() => useDoc.getState().newDocument('Another'))
    expect(list()).toBeNull()
  })

  it('never takes the keyboard when it comes or when its words change, and is a button that Tab reaches', () => {
    raise('mid', 240)
    raise('top', 120)
    expect(document.activeElement).toBe(document.body)
    expect([button()?.tagName, button()?.tabIndex, button()?.disabled]).toEqual(['BUTTON', 0, false])
  })

  it('is not in the page in the flat view, with the interface off, while someone presents, while a picture or a film is made, nor in the moments its holder names', () => {
    raise('mid', 240)
    for (const state of [{ viewMode: '2d' as const }, { showUI: false }, { presenting: true }, { exporting: true }]) {
      act(() => useUI.setState(state))
      expect(list(), JSON.stringify(state)).toBeNull()
      act(() => useUI.setState({ viewMode: '3d', showUI: true, presenting: false, exporting: false }))
      expect(list(), JSON.stringify(state)).not.toBeNull()
    }
    act(() => page.root.render(<LayersHiddenList hidden />))
    expect(list()).toBeNull()
  })

  it('stands under the corner of the view cube, by the height that the cube keeps', () => {
    raise('mid', 240)
    expect(list()?.style.top).toBe(`${CUBE_CORNER.height}px`)
  })
})

describe('the last row of the list while a layer is hidden here and a layer is raised', () => {
  const last = () => buttons().at(-1)!

  it('is the outlined button of the block under the title of the command, after the rows of layers and none of them: no colour chip, and its tip is the second line of the command', () => {
    raise('mid', 240)
    hide('base', 'top')
    expect([PUT_ALL_LAYERS_BACK_TITLE, PUT_ALL_LAYERS_BACK_HINT]).toEqual([getCommand(PUT_ALL_LAYERS_BACK)?.title, commandHint(PUT_ALL_LAYERS_BACK)])
    expect(buttons().map((button) => button.textContent)).toEqual(['Top', 'Base', 'Put all layers back'])
    expect([names(), kind(last()), last().closest('li'), last().querySelectorAll('.chrome-status__chip, svg, kbd').length, last().getAttribute('data-command')]).toEqual([['Top', 'Base'], ['k-btn--default'], null, 0, PUT_ALL_LAYERS_BACK])
    vi.useFakeTimers()
    try {
      const over = new MouseEvent('pointerover', { bubbles: true })
      Object.defineProperty(over, 'pointerType', { value: 'mouse' })
      act(() => void last().dispatchEvent(over))
      act(() => void vi.advanceTimersByTime(2000))
      expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('Raised layers go back to their places and layers hidden here show again')
    } finally {
      vi.useRealTimers()
    }
  })

  it('stands in the 3D view and in the flat view alike, where the list stands', () => {
    raise('mid', 240)
    hide('top')
    expect([ui().viewMode, last().textContent]).toEqual(['2d', PUT_ALL_LAYERS_BACK_TITLE])
    act(() => useUI.setState({ viewMode: '3d' }))
    expect(last().textContent).toBe(PUT_ALL_LAYERS_BACK_TITLE)
  })

  it('is not there while the layers lie together, where no raise shows, and is back once they are spread apart', () => {
    hide('top')
    raise('mid', 240)
    spread(0)
    expect(buttons()).toEqual(rows())
    spread(40)
    expect(buttons()).toHaveLength(2)
  })

  it('is not there while no layer is raised, and goes when the last raise is down while the list stays', () => {
    hide('top')
    expect(buttons()).toEqual(rows())
    raise('mid', 240)
    expect(buttons()).toHaveLength(2)
    raise('mid', 0)
    expect([page.host.textContent, buttons()]).toEqual([`${HEADING}Top`, rows()])
  })

  it('runs the command at a press: no layer is hidden here, no layer has room and the block is gone; the drawing is the same to the letter, Undo has no step more, nothing is unsaved, no message is said and the browser keeps no key more', () => {
    const before = { drawing: JSON.stringify(useDoc.getState().doc), past: useDoc.getState().past, dirty: useDoc.getState().dirty, toasts: ui().toasts.length, keys: window.localStorage.length + window.sessionStorage.length }
    raise('mid', 240)
    hide('base', 'top')
    press(last())
    expect([ui().asideLayerIds, room(), page.host.innerHTML]).toEqual([[], {}, ''])
    expect(JSON.stringify(useDoc.getState().doc)).toBe(before.drawing)
    expect(useDoc.getState().past).toBe(before.past)
    expect({ dirty: useDoc.getState().dirty, toasts: ui().toasts.length, keys: window.localStorage.length + window.sessionStorage.length }).toEqual({ dirty: before.dirty, toasts: before.toasts, keys: before.keys })
  })

  it('never takes the keyboard when it comes, and is a button that Tab reaches after the rows of layers', () => {
    hide('base', 'top')
    raise('mid', 240)
    expect(document.activeElement).toBe(document.body)
    expect([buttons().indexOf(last()), last().tagName, last().tabIndex, last().disabled]).toEqual([2, 'BUTTON', 0, false])
  })
})
