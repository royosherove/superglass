// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { registerAllCommands } from '../../commands/defs'
import { layDrawing } from '../../commands/layDrawing'
import { doc, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { commandMeta } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { buildContextMenu } from '../../scene/overlay/contextMenu'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { click, key, mount, prepare, type, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { DiagramInside } from '../inspector/DiagramInside'
import { bakery, insideOf, noServer, serveWorkspace, town, until } from './insideCopyTestkit'
import type { Workspace } from './insideCopyTestkit'
import { PUT_COPY, PUT_TITLE } from './insideCopyWords'
import { PutCopyDialog } from './PutCopyDialog'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

let held: Workspace

beforeAll(() => {
  prepare()
  registerAllCommands()
})

beforeEach(() => {
  held = { town: town(), bakery: bakery(), dairy: { ...bakery(), name: 'Dairy' }, torn: null }
  serveWorkspace(held)
  const opened = applyOps(town(), [
    { op: 'linkSubDiagram', shape: 'cream', to: 'In the milk' },
    { op: 'addShape', kind: 'box', id: 'jug', label: 'Jug', diagram: 'In the milk' },
  ]).doc
  resetApp(opened)
})

afterEach(() => {
  unmountAll()
  noServer()
})

const why = (): string | undefined => {
  const said = commandMeta(PUT_COPY)?.unavailable
  return typeof said === 'function' ? said() : said
}
const rowsOfMenu = (id: string): string[] => {
  const words: string[] = []
  const walk = (rows: ReturnType<typeof buildContextMenu>): void => {
    for (const row of rows) {
      if (row.type === 'separator' || !('label' in row)) continue
      words.push(String(row.label))
      if ('submenu' in row && Array.isArray(row.submenu)) walk(row.submenu)
    }
  }
  walk(buildContextMenu({ type: 'node', id }, { x: 0, y: 0 }))
  return words
}
const window_ = (): HTMLElement => document.querySelector<HTMLElement>('[role="dialog"]')!
const field = (): HTMLInputElement => window_().querySelector('input')!
const rows = (): string[] => [...window_().querySelectorAll('[role="option"]')].map((row) => `${row.querySelector('.pick__name')?.textContent} | ${row.querySelector('.pick__hint')?.textContent}`)
const button = (words: string): HTMLButtonElement => [...window_().querySelectorAll('button')].find((one) => one.textContent === words)!

/** Opens the window for a shape and waits for the list. */
async function openFor(shape: string): Promise<void> {
  select([shape])
  mount(<PutCopyDialog />)
  act(() => void runCommand(PUT_COPY))
  await until(() => document.querySelector('[role="dialog"] [role="option"]'))
}

describe('where a person finds it', () => {
  it('is a row of the menu of a shape with nothing inside, under the row that opens a new diagram', () => {
    select(['bread'])
    const menu = rowsOfMenu('bread')
    expect(menu[menu.indexOf('Open a new diagram inside') + 1]).toBe(PUT_TITLE)
  })

  it('is a row further down in the menu of a shape that has a diagram inside', () => {
    select(['milk'])
    const menu = rowsOfMenu('milk')
    expect(menu.indexOf(PUT_TITLE)).toBeGreaterThan(menu.indexOf('Open the diagram inside'))
  })

  it('is a button of the options of the shape, under the diagrams of this drawing', () => {
    select(['bread'])
    const panel = mount(<DiagramInside node={doc().nodes.bread} />)
    click([...panel.querySelectorAll('button')].find((one) => one.textContent === PUT_TITLE)!)
    expect(ui().dialog).toBe('putCopy')
  })

  it('is in no menu on a page with no workspace, and the list of commands says why', () => {
    noServer()
    select(['bread'])
    expect(rowsOfMenu('bread')).not.toContain(PUT_TITLE)
    expect(mount(<DiagramInside node={doc().nodes.bread} />).textContent).not.toContain(PUT_TITLE)
    expect([isEnabled(getCommand(PUT_COPY)!), why()]).toEqual([false, 'Needs a workspace: this page has no local server behind it'])
  })

  it('asks for one shape where none or two are selected', () => {
    for (const shapes of [[], ['bread', 'milk']]) {
      select(shapes)
      expect([isEnabled(getCommand(PUT_COPY)!), why()]).toEqual([false, 'Select one shape first'])
    }
  })
})

describe('the list', () => {
  it('has every other diagram of the workspace by name, with what it holds; one that cannot be read is last', async () => {
    await openFor('bread')
    expect(rows()).toEqual(['Bakery | bakery · 2 shapes, 1 diagram inside', 'Dairy | dairy · 2 shapes, 1 diagram inside', 'torn | Its file cannot be read'])
    expect(document.activeElement).toBe(field())
  })

  it('is narrowed by typing a name or an id, and says so where nothing is called that', async () => {
    held.shop = { ...bakery(), name: 'Corner' }
    await openFor('bread')
    type(field(), 'shop')
    expect(rows().map((row) => row.split(' | ')[0])).toEqual(['Corner'])
    type(field(), 'harbour')
    expect(window_().textContent).toContain('No diagram of your workspace is called “harbour”.')
  })

  it('says so where the workspace has no other diagram, and where the server does not answer', async () => {
    for (const [answers, says] of [[{ town: town() }, 'Your workspace has no other diagram yet.'], [null, 'The local server does not answer. Nothing was changed.']] as const) {
      if (answers) serveWorkspace(answers)
      else vi.stubGlobal('fetch', async () => Promise.reject(new Error('gone')))
      select(['bread'])
      mount(<PutCopyDialog />)
      act(() => void runCommand(PUT_COPY))
      await until(() => document.querySelector('[role="dialog"]')?.textContent?.includes(says))
      act(() => useUI.getState().openDialog(null))
      unmountAll()
    }
  })
})

describe('a copy put in', () => {
  it('is the one that Enter chooses, in one step of Undo, and is said with what stayed behind', async () => {
    await openFor('bread')
    const before = doc()
    key(field(), 'Enter')
    await until(() => ui().dialog === null)
    expect(insideOf('bread')).toMatchObject({ name: 'Bakery', copyOf: 'bakery' })
    expect(Object.keys(insideOf('bread')!.nodes).sort()).toEqual(['counter', 'oven'])
    expect(undoSteps()).toBe(1)
    expect(toasts().at(-1)).toMatch(/^Put a copy of “Bakery” inside “Bread”: 2 shapes, 1 connector and 1 diagram further in\. Not copied: 1 decision\. It stays in the original\. .+ takes it out again\.$/)
    act(() => useDoc.getState().undo())
    expect(doc()).toEqual(before)
  })

  it('is the one that the arrows or a press choose', async () => {
    await openFor('bread')
    key(field(), 'ArrowDown')
    key(field(), 'Enter')
    await until(() => ui().dialog === null)
    expect(insideOf('bread')?.name).toBe('Dairy')
    unmountAll()
    await openFor('bread')
    click(window_().querySelector('[data-pick="bakery"]')!)
    await until(() => button('Replace it'))
  })

  it('goes inside a shape of the diagram that is open, however deep it is', async () => {
    const jug = doc().nodes.milk.explodesTo
    act(() => useDoc.getState().enterDiagram('milk'))
    await openFor('jug')
    key(field(), 'Enter')
    await until(() => ui().dialog === null)
    expect(doc().openDiagramId).toBe(jug)
    expect(insideOf('jug')?.name).toBe('Bakery')
  })

  it('is not taken from a diagram that is gone or cannot be read any more: the window stays and says so', async () => {
    await openFor('bread')
    const before = doc()
    delete held.bakery
    held.dairy = null
    key(field(), 'Enter')
    await until(() => window_().textContent?.includes('Your workspace no longer has “Bakery”. Nothing was changed.'))
    key(field(), 'ArrowDown')
    key(field(), 'Enter')
    await until(() => window_().textContent?.includes('“Dairy” could not be read. Nothing was changed.'))
    expect(doc()).toBe(before)
  })

  it('is not put in after the window was closed', async () => {
    await openFor('bread')
    const before = doc()
    key(field(), 'Enter')
    act(() => useUI.getState().openDialog(null))
    await act(async () => new Promise((done) => setTimeout(done, 50)))
    expect(doc()).toBe(before)
    expect(toasts()).toEqual([])
  })
})

describe('a shape that has a diagram inside', () => {
  it('is asked about before it is replaced, and "Keep it" has the focus and changes nothing', async () => {
    await openFor('milk')
    const before = doc()
    key(field(), 'Enter')
    await until(() => button('Replace it'))
    expect(window_().textContent).toContain('Replace what is inside “Milk”?')
    expect(window_().textContent).toContain('“In the milk” is inside now, with 1 shape. Here the copy of “Bakery” takes its place. 1 other shape still opens it.')
    expect(document.activeElement).toBe(button('Keep it'))
    click(button('Keep it'))
    expect([ui().dialog, doc()]).toEqual([null, before])
  })

  it('is replaced at the word, in one step of Undo, and another shape keeps what it opens', async () => {
    await openFor('milk')
    const stood = doc().nodes.milk.explodesTo
    key(field(), 'Enter')
    await until(() => button('Replace it'))
    click(button('Replace it'))
    await until(() => ui().dialog === null)
    expect([insideOf('milk')?.name, doc().nodes.cream.explodesTo, undoSteps()]).toEqual(['Bakery', stood, 1])
  })

  it('is counted with all that goes, further in too', async () => {
    resetApp(applyOps(doc(), [{ op: 'removeShape', shape: 'cream' }, { op: 'createSubDiagram', shape: 'jug', name: 'In the jug', diagram: 'In the milk' }, { op: 'addShape', kind: 'box', id: 'lid', label: 'Lid', diagram: 'In the jug' }, { op: 'addShape', kind: 'box', id: 'ice', label: 'Ice', diagram: 'In the jug' }]).doc)
    await openFor('milk')
    key(field(), 'Enter')
    await until(() => button('Replace it'))
    expect(window_().textContent).toContain('“In the milk” is inside now, with 3 shapes. The copy of “Bakery” takes its place.')
  })

  it('is asked about anew where something else is inside when the button is pressed', async () => {
    resetApp(applyOps(doc(), [{ op: 'removeShape', shape: 'cream' }]).doc)
    await openFor('milk')
    key(field(), 'Enter')
    await until(() => button('Replace it'))
    act(() => void layDrawing(applyOps(doc(), [{ op: 'addShape', kind: 'box', id: 'spoon', label: 'Spoon', diagram: 'In the milk' }]).doc))
    const before = doc()
    click(button('Replace it'))
    await until(() => window_().textContent?.includes('is inside now, with 2 shapes.'))
    expect(doc()).toBe(before)
    // As many shapes as the question said, and another one among them.
    act(() => void layDrawing(applyOps(doc(), [{ op: 'removeShape', shape: 'spoon', diagram: 'In the milk' }, { op: 'addShape', kind: 'box', id: 'cup', label: 'Cup', diagram: 'In the milk' }]).doc))
    const swapped = doc()
    click(button('Replace it'))
    await act(async () => new Promise((done) => setTimeout(done, 50)))
    expect([doc(), ui().dialog]).toEqual([swapped, 'putCopy'])
    click(button('Replace it'))
    await until(() => ui().dialog === null)
    expect(insideOf('milk')?.name).toBe('Bakery')
  })

  it('that holds no shape is replaced with no question', async () => {
    act(() => void useDoc.getState().createSubDiagram('bread'))
    await openFor('bread')
    key(field(), 'Enter')
    await until(() => ui().dialog === null)
    expect(insideOf('bread')?.name).toBe('Bakery')
  })
})
