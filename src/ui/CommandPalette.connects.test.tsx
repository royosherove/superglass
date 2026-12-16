// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../commands/defs'
import { connectorsFrom, doc, node, resetApp, select, toasts, ui } from '../commands/defs/testkit'
import { shortcutLabel } from '../commands/registry'
import { askWhichShape, waitingPull } from '../scene/interaction/pullWaits'
import { useDoc } from '../store/docStore'
import { startShell } from '../store/shellChoice'
import { useUI } from '../store/uiStore'
import { CommandPalette } from './CommandPalette'
import { connectedToast } from './connectTo/words'

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('../commands/defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

/**
 * The list of commands as it is drawn while one shape is selected: the line between the field and the rows that
 * says what a pick of the lit row will do with that shape, its × and its key, the button that puts the connection
 * back in the ×'s place, and what Enter, Option+Enter and a press on the row then do. The rule of when a pick connects, and the deed, are src/commands/palette/pickLands.ts
 * and are tested there; this is the component's wiring, on the commands' small document (the selected shape is
 * "Store"). Where the line stands on the screen, and that the rows do not move, is e2e/list-connects.spec.ts.
 *
 * And on the row of a shape that is already on the drawing: the line says the key and the two shapes it connects,
 * Option+Enter draws that connector, and Enter and a press go to the shape as they did.
 *
 * And the same list as a new connector opens it that was pulled out of a shape and let go on empty space: the
 * list of shapes for that connector (src/commands/palette/pullLands.ts). The pull by a real pointer, and where
 * the list then stands in the window, is e2e/pull-opens-list.spec.ts.
 */

let host: HTMLDivElement
let root: Root

beforeAll(() => registerAllCommands())

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  resetApp()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<CommandPalette />))
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  act(() => root.unmount())
  host.remove()
})

/** Opens the list and types into its field, as a keyboard does. */
function listFor(text: string): void {
  act(() => useUI.getState().openDialog('palette'))
  const field = document.querySelector<HTMLInputElement>('.palette input')
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setValue?.call(field, text)
    field?.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** A key in the list's field. */
function key(name: string, init: KeyboardEventInit = {}): void {
  const field = document.querySelector<HTMLElement>('.palette [role="combobox"]')
  act(() => void field?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })))
}

const litRow = () => document.querySelector<HTMLElement>('.palette [role="option"][aria-selected="true"]')
const line = () => document.querySelector<HTMLElement>('.palette .palette__joins')
/** The line's one button, while it is called so; null while it is called otherwise, and where the line has none. */
function lineButton(called: string): HTMLButtonElement | null {
  const button = line()?.querySelector<HTMLButtonElement>('button')
  return button?.getAttribute('aria-label') === called ? button : null
}
const takesOff = () => lineButton('Take the connection off')
const putsBack = () => lineButton('Put the connection back')

/** The line as a person reads it: its sentence, whether the × is there, and the key printed beside it. */
function lineSays() {
  return {
    says: line()?.querySelector('.palette__joins-says')?.textContent ?? null,
    canBeTakenOff: takesOff() !== null,
    key: line()?.querySelector('kbd.k-kbd:not(.is-unseen)')?.textContent ?? null,
  }
}

const shapes = () => Object.keys(doc().nodes).length

/** What a pick left, counted from the drawing as the commands' kit sets it up (four shapes). */
function left() {
  const [selected] = ui().selection.nodeIds
  return {
    listOpen: ui().dialog === 'palette',
    shapes: shapes(),
    fromStore: selected ? connectorsFrom('c', selected).length : 0,
    inHand: ui().tool === 'place' ? ui().placing : null,
    selected: ui().selection.nodeIds.length,
    nameOpen: ui().editing !== null,
  }
}

const LANDED_CONNECTED = { listOpen: false, shapes: 5, fromStore: 1, inHand: null, selected: 1, nameOpen: true }
const IN_THE_HAND_ALONE = { listOpen: false, shapes: 4, fromStore: 0, inHand: { concept: 'database' }, selected: 0, nameOpen: false }
/** Basic's pick as it always was: the shape in the hand and the selected shape still selected. */
const IN_THE_HAND_AS_BASIC_PICKS = { ...IN_THE_HAND_ALONE, selected: 1 }

describe('the line between the field and the rows of the list of commands', () => {
  it('says from which shape a pick of the lit row connects, with a × that takes it off and the key that does the same', () => {
    select(['c'])
    listFor('database')
    expect(litRow()?.dataset.command).toBe('insert.concept.database')
    expect(lineSays()).toEqual({ says: 'Connects from Store', canBeTakenOff: true, key: expect.stringMatching(/^(⌥⏎|AltEnter)$/) })
    expect(takesOff()?.getAttribute('aria-label')).toBe('Take the connection off')
    expect(line()?.previousElementSibling?.className).toBe('palette__search')
    expect(line()?.nextElementSibling?.className).toBe('palette__list')
    expect(litRow()?.getAttribute('aria-describedby')?.split(' ')).toContain(line()?.id)
  })

  it('keeps its room and says nothing while the lit row is no shape: the rows stand where they stood', () => {
    select(['c'])
    listFor('select all')
    expect(litRow()?.dataset.command).toBe('select.all')
    expect(line()).not.toBeNull()
    expect(line()?.textContent).toBe('')
    expect(litRow()?.getAttribute('aria-describedby')?.split(' ') ?? []).not.toContain(line()?.id)
  })

  it.each([
    ['nothing is selected', () => {}],
    ['two shapes are selected', () => select(['b', 'c'])],
  ])('is not there at all where no pick could connect: %s', (_where, arrange) => {
    arrange()
    listFor('database')
    expect(litRow()?.dataset.command).toMatch(/^insert\./)
    expect(line()).toBeNull()
  })
})

describe('a shape picked in the list of commands while one shape is selected', () => {
  it('lands connected within the Enter that chose it', () => {
    select(['c'])
    listFor('database')
    key('Enter')
    expect(left()).toEqual(LANDED_CONNECTED)
  })

  it('lands connected by a press on its row, once the press is over', async () => {
    select(['c'])
    listFor('database')
    await act(async () => {
      litRow()?.click()
      await new Promise((resolve) => window.setTimeout(resolve, 0))
    })
    expect(left()).toEqual(LANDED_CONNECTED)
  })

  it('after the × lands on its own: the line says so, its button is now the one that puts the connection back, its key is gone, and Enter puts the shape in the hand with the selected shape let go', () => {
    select(['c'])
    listFor('database')
    act(() => takesOff()?.click())
    expect(lineSays()).toEqual({ says: 'Lands on its own', canBeTakenOff: false, key: null })
    expect(putsBack()).not.toBeNull()
    key('Enter')
    expect(left()).toEqual(IN_THE_HAND_ALONE)
  })

  it('after a second press, on the button that stands in the ×’s place, connects again: the line is what it was, and Enter lands the shape connected', () => {
    select(['c'])
    listFor('database')
    const was = lineSays()
    act(() => takesOff()?.click())
    act(() => putsBack()?.click())
    expect(was.says).toBe('Connects from Store')
    expect(lineSays()).toEqual(was)
    expect(putsBack()).toBeNull()
    key('Enter')
    expect(left()).toEqual(LANDED_CONNECTED)
  })

  it('with Option+Enter lands on its own that once, the × untouched', () => {
    select(['c'])
    listFor('database')
    key('Enter', { altKey: true })
    expect(left()).toEqual(IN_THE_HAND_ALONE)
  })

  it('connects again at the next opening: what was taken off is not remembered', () => {
    select(['c'])
    listFor('database')
    act(() => takesOff()?.click())
    key('Escape')
    act(() => useUI.getState().openDialog(null))
    listFor('database')
    expect(lineSays().says).toBe('Connects from Store')
    key('Enter')
    expect(left()).toEqual(LANDED_CONNECTED)
  })

  it('runs a row that is no shape with Option+Enter as with Enter: there is nothing to take off', () => {
    select(['c'])
    listFor('select all')
    key('Enter', { altKey: true })
    expect(ui().dialog).toBeNull()
    expect(ui().selection.nodeIds.length).toBeGreaterThan(1)
  })
})

/** The list for a word, with the highlight walked down to the row of this shape of the drawing. */
function litOn(word: string, item: string): void {
  listFor(word)
  for (let presses = 0; presses < 12 && litRow()?.dataset.item !== item; presses++) key('ArrowDown')
  expect(litRow()?.dataset.item).toBe(item)
}

const connectors = () => Object.keys(doc().edges).length
const undoSteps = () => useDoc.getState().past.length

/** What a key or a press on a row of the drawing left, counted from the commands' small document (four shapes, two connectors). */
function leftOnDrawing() {
  return { listOpen: ui().dialog === 'palette', shapes: shapes(), connectors: connectors(), selected: ui().selection.nodeIds, ringed: ui().hoveredNodeId }
}

const GONE_TO_CLIENT = { listOpen: false, shapes: 4, connectors: 2, selected: ['a'], ringed: null }

describe.each([
  ['the AI factory interface', 'factory'],
  ['Basic', 'basic'],
] as const)('the row of a shape that is already on the drawing while one shape is selected, in %s', (_name, appMode) => {
  beforeEach(() => useUI.setState({ appMode }))

  it('is said by the line: the caps of the key first, then the two shapes it connects, and no button; the row still ends in “Go to” and is described by the line', () => {
    select(['c'])
    litOn('client', 'a')
    expect(lineSays()).toEqual({ says: 'connects Store to Client', canBeTakenOff: false, key: expect.stringMatching(/^(⌥⏎|AltEnter)$/) })
    expect(line()?.firstElementChild?.tagName).toBe('KBD')
    expect(line()?.querySelector('button')).toBeNull()
    expect(litRow()?.textContent).toMatch(/Go to$/)
    expect(litRow()?.getAttribute('aria-describedby')).toBe(line()?.id)
  })

  it('gets a connector from the selected shape with Option+Enter: the list is closed, the same shape is still selected, the app says which two it joined, and one Undo takes the connector', () => {
    select(['c'])
    litOn('client', 'a')
    const steps = undoSteps()
    key('Enter', { altKey: true })
    expect(leftOnDrawing()).toEqual({ listOpen: false, shapes: 4, connectors: 3, selected: ['c'], ringed: null })
    expect(connectorsFrom('c', 'a')).toHaveLength(1)
    expect(toasts()).toEqual([connectedToast('Store', 'Client', shortcutLabel('edit.undo'))])
    expect(undoSteps() - steps).toBe(1)
    act(() => useDoc.getState().undo())
    expect(connectors()).toBe(2)
  })

  it('is gone to with Enter, as it always was: nothing is connected', () => {
    select(['c'])
    litOn('client', 'a')
    key('Enter')
    expect(leftOnDrawing()).toEqual(GONE_TO_CLIENT)
  })

  it.each([
    ['', false],
    [' with Option held', true],
  ])('is gone to by a press on it%s, once the press is over: nothing is connected', async (_held, altKey) => {
    select(['c'])
    litOn('client', 'a')
    await act(async () => {
      litRow()?.dispatchEvent(new MouseEvent('click', { bubbles: true, altKey }))
      await new Promise((resolve) => window.setTimeout(resolve, 0))
    })
    expect(leftOnDrawing()).toEqual(GONE_TO_CLIENT)
  })
})

describe('a row of the drawing where there is nothing to connect, while one shape is selected', () => {
  it('of the selected shape itself: the line keeps its room and says nothing, the row is not described by it, and Option+Enter goes to the shape as Enter does', () => {
    select(['c'])
    litOn('store', 'c')
    expect(line()).not.toBeNull()
    expect(line()?.textContent).toBe('')
    expect(litRow()?.hasAttribute('aria-describedby')).toBe(false)
    key('Enter', { altKey: true })
    expect(leftOnDrawing()).toEqual({ ...GONE_TO_CLIENT, selected: ['c'] })
  })

  it('of a shape that a connector already leads to from the selected one: the line says nothing, and Option+Enter goes to the shape and draws no second connector', () => {
    select(['a'])
    litOn('route', 'b')
    expect(line()?.textContent).toBe('')
    key('Enter', { altKey: true })
    expect(leftOnDrawing()).toEqual({ ...GONE_TO_CLIENT, selected: ['b'] })
    expect(connectorsFrom('a', 'b')).toHaveLength(1)
  })

  it('of a shape on a layer that is not shown, a greyed row: the line says nothing and Option+Enter does nothing, as Enter', () => {
    act(() => useDoc.getState().updateLayer('mid', { visible: false }))
    select(['c'])
    litOn('cache', 'm')
    expect(line()?.textContent).toBe('')
    key('Enter', { altKey: true })
    expect(leftOnDrawing()).toMatchObject({ listOpen: true, connectors: 2, selected: ['c'] })
  })

  it('that begins “All”: the line says nothing and Option+Enter opens the dialog of every shape found, as Enter does', () => {
    act(() => {
      for (let n = 1; n <= 6; n++) useDoc.getState().addNode({ layerId: 'base', x: n * 240, z: 600, label: `Worker ${n}` })
    })
    select(['c'])
    litOn('worker', 'all')
    expect(line()?.textContent).toBe('')
    key('Enter', { altKey: true })
    expect({ dialog: ui().dialog, connectors: connectors(), selected: ui().selection.nodeIds }).toEqual({ dialog: 'shapeByName', connectors: 2, selected: ['c'] })
  })

  it.each([
    ['nothing is selected', () => {}, []],
    ['two shapes are selected', () => select(['b', 'c']), ['b', 'c']],
  ])('where the list has no line because %s: Option+Enter goes to the shape as Enter does', (_where, arrange) => {
    arrange()
    litOn('client', 'a')
    expect(line()).toBeNull()
    key('Enter', { altKey: true })
    expect(leftOnDrawing()).toEqual(GONE_TO_CLIENT)
  })
})

describe('a shape picked in the list of commands while one shape is selected, in Basic', () => {
  beforeEach(() => useUI.setState({ appMode: 'basic' }))

  it('is said by the line as in the AI factory interface, and lands connected within the Enter that chose it', () => {
    select(['c'])
    listFor('database')
    expect(lineSays()).toEqual({ says: 'Connects from Store', canBeTakenOff: true, key: expect.stringMatching(/^(⌥⏎|AltEnter)$/) })
    key('Enter')
    expect(left()).toEqual(LANDED_CONNECTED)
  })

  it('with Option+Enter is Basic’s pick as it always was: the shape in the hand, the selected shape still selected', () => {
    select(['c'])
    listFor('database')
    key('Enter', { altKey: true })
    expect(left()).toEqual(IN_THE_HAND_AS_BASIC_PICKS)
    expect(ui().selection.nodeIds).toEqual(['c'])
  })

  it('passes over the repeats of the Enter that chose it: held a moment too long, the key does not reach the name it has just opened', () => {
    // No Enter of an earlier case is still held.
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }))
    select(['c'])
    listFor('database')
    key('Enter')
    const repeat = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })
    document.body.dispatchEvent(repeat)
    expect(repeat.defaultPrevented).toBe(true)
  })
})

describe('the list that a new connector opens when it is let go on empty space', () => {
  /** A connector pulled out of the east dot of the first shape and let go at a free place under it. */
  const pull = () => ({ sourceId: 'a', side: 'e' as const, at: { x: node('a').position.x, z: node('a').position.z + 400 }, page: { x: 300, y: 200 }, from: { x: 200, y: 100 } })
  const letGo = () => act(() => askWhichShape(pull()))
  const field = () => document.querySelector<HTMLInputElement>('.palette input')
  /** What a pick left: whether the list still stands, the count of shapes, the new shape's connectors from the first shape, whether its name is open. */
  function leftByPull() {
    const [selected] = ui().selection.nodeIds
    return { listOpen: ui().dialog === 'palette', shapes: shapes(), fromFirst: selected ? connectorsFrom('a', selected).length : 0, nameOpen: ui().editing !== null }
  }
  const LANDED_JOINED = { listOpen: false, shapes: 5, fromFirst: 1, nameOpen: true }

  it('is the list of shapes: the keyboard in its empty search, the same shape again lit, and a line that says which shape a pick connects from', () => {
    letGo()
    expect(document.activeElement).toBe(field())
    expect(field()?.value).toBe('')
    expect(field()?.getAttribute('aria-label')).toBe('Choose a shape to connect to')
    expect(litRow()?.dataset.command).toBe('pull.sameShapeAgain')
    expect(litRow()?.textContent).toContain('The same shape again')
    expect(lineSays()).toEqual({ says: `Connects from ${node('a').label}`, canBeTakenOff: false, key: null })
    expect(document.querySelector('.palette')?.classList.contains('palette--beside')).toBe(true)
  })

  it('gives the same shape again by Enter alone, where the connector was let go, joined, its name open', () => {
    letGo()
    key('Enter')
    expect(leftByPull()).toEqual(LANDED_JOINED)
    expect(node(ui().selection.nodeIds[0])).toMatchObject({ kind: node('a').kind, position: pull().at })
  })

  it('gives the shape that was typed by a few letters and Enter, there, joined, its name open', () => {
    letGo()
    listFor('database')
    expect(litRow()?.dataset.command).toBe('insert.concept.database')
    key('Enter')
    expect(leftByPull()).toEqual(LANDED_JOINED)
    expect(node(ui().selection.nodeIds[0])).toMatchObject({ concept: 'database', position: pull().at })
    expect(ui().tool).toBe('select')
  })

  it('gives a row’s shape by a press on the row, once the press is over', async () => {
    letGo()
    listFor('database')
    await act(async () => {
      litRow()?.click()
      await new Promise((resolve) => window.setTimeout(resolve, 0))
    })
    expect(leftByPull()).toEqual(LANDED_JOINED)
  })

  it('finds shapes alone: a command that is no shape is not among its rows', () => {
    letGo()
    listFor('select all')
    expect(document.querySelector('.palette [data-command="select.all"]')).toBeNull()
  })

  it('closed without a pick makes nothing and leaves the selection; the next opening is the list of commands again', () => {
    select(['b'])
    letGo()
    key('Escape')
    act(() => useUI.getState().openDialog(null))
    expect({ shapes: shapes(), selected: ui().selection.nodeIds, waits: waitingPull() }).toEqual({ shapes: 4, selected: ['b'], waits: null })
    listFor('select all')
    expect(litRow()?.dataset.command).toBe('select.all')
    expect(document.querySelector('.palette')?.classList.contains('palette--beside')).toBe(false)
  })

  it.each(['full', 'lean'] as const)('says in its foot that Enter adds the lit shape where the connector was let go, in both interfaces: %s', (shell) => {
    startShell(shell)
    letGo()
    expect(enterDoesSays()).toBe('Add it here')
    startShell('full')
  })
})

/** What the list's foot says beside the key cap of Enter. */
const enterDoesSays = () => [...document.querySelectorAll('.palette__foot .palette__legend')][1]?.lastChild?.textContent

describe('what the foot of the list says Enter does on the lit row', () => {
  afterEach(() => startShell('full'))

  it('in the simple UI: it puts a shape on the drawing, and runs a command', () => {
    startShell('lean')
    listFor('database')
    expect([litRow()?.dataset.command, enterDoesSays()]).toEqual(['insert.concept.database', 'Put it on the drawing'])
    listFor('select all')
    expect([litRow()?.dataset.command, enterDoesSays()]).toEqual(['select.all', 'Run'])
  })

  it('in the classic UI: it runs the row, a shape’s and a command’s alike', () => {
    listFor('database')
    expect([litRow()?.dataset.command, enterDoesSays()]).toEqual(['insert.concept.database', 'Run'])
    listFor('select all')
    expect([litRow()?.dataset.command, enterDoesSays()]).toEqual(['select.all', 'Run'])
  })
})
