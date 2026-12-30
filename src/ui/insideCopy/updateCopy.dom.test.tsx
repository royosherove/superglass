// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { registerAllCommands } from '../../commands/defs'
import { layDrawing } from '../../commands/layDrawing'
import { doc, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { commandMeta } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import type { ID } from '../../model/types'
import { buildContextMenu } from '../../scene/overlay/contextMenu'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { click, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { DiagramInside } from '../inspector/DiagramInside'
import { useWorkspaceNames } from '../linkedDiagram/workspaceNames'
import { InsideCopyPlace } from './InsideCopyPlace'
import { bakery, insideOf, noServer, serveWorkspace, town, until } from './insideCopyTestkit'
import type { Workspace } from './insideCopyTestkit'
import { UPDATE_COPY, UPDATE_TITLE } from './insideCopyWords'
import { UpdateCopyDialog } from './UpdateCopyDialog'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

let held: Workspace

beforeAll(() => {
  prepare()
  registerAllCommands()
})

beforeEach(() => {
  held = { town: town(), bakery: bakery() }
  useWorkspaceNames.setState({ names: undefined })
  serveWorkspace(held)
  const { doc: opened } = applyOps(town(), [{ op: 'insertDiagram', from: 'bakery', shape: 'bread' }], { originals: { itself: 'town', read: new Map([['bakery', { doc: bakery() }]]), there: [] } })
  resetApp(opened)
})

afterEach(() => {
  unmountAll()
  noServer()
})

/** Changes the original in the workspace. */
const originalNow = (...more: unknown[]): void => void (held.bakery = bakery(more))
/** Changes the copy inside Bread, as a step of its own. */
const here = (...ops: Array<Record<string, unknown>>): void => {
  const diagram = doc().nodes.bread.explodesTo as ID
  resetApp(applyOps(doc(), ops.map((op) => ({ ...op, diagram }))).doc)
}
const panel = (): HTMLElement => document.querySelector<HTMLElement>('[role="dialog"]')!
const button = (words: string, within: Element = panel()): HTMLButtonElement => [...within.querySelectorAll('button, [role="radio"]')].find((one) => one.textContent === words) as HTMLButtonElement
const why = (): string | undefined => {
  const said = commandMeta(UPDATE_COPY)?.unavailable
  return typeof said === 'function' ? said() : said
}

/** Opens the window for what is in hand and waits until it says what it has read. */
async function look(): Promise<string> {
  mount(<UpdateCopyDialog />)
  act(() => void runCommand(UPDATE_COPY))
  await until(() => panel() && !panel().textContent?.includes('Reading the original…'))
  return panel().textContent ?? ''
}

describe('the place that names the diagram inside', () => {
  it('says of which diagram it is a copy, and how much was changed here', async () => {
    const shown = mount(<DiagramInside node={doc().nodes.bread} />)
    await until(() => shown.textContent?.includes('A copy of “Bakery”.'))
    expect(shown.textContent).not.toContain('changed here')
    unmountAll()
    here({ op: 'updateShape', shape: 'oven', label: 'Old oven' }, { op: 'addShape', kind: 'box', id: 'sofa', label: 'Sofa' })
    const again = mount(<DiagramInside node={doc().nodes.bread} />)
    await until(() => again.textContent?.includes('A copy of “Bakery”. 2 shapes changed here.'))
    select(['bread'])
    click(button('Bring up to date…', again))
    expect(ui().dialog).toBe('updateCopy')
  })

  it('stands in the panel while a person stands in the copy, or further in, with nothing selected', async () => {
    act(() => useDoc.getState().enterDiagram('bread'))
    const shown = mount(<InsideCopyPlace />)
    await until(() => shown.textContent?.includes('A copy of “Bakery”.'))
    act(() => useDoc.getState().enterDiagram('oven'))
    await until(() => shown.textContent?.includes('Part of a copy of “Bakery”.'))
  })

  it('follows a change of the copy once the drawing stands still', async () => {
    act(() => useDoc.getState().enterDiagram('bread'))
    const shown = mount(<InsideCopyPlace />)
    await until(() => shown.textContent?.includes('A copy of “Bakery”.'))
    act(() => useDoc.getState().updateNode('oven', { label: 'Old oven' }))
    await until(() => shown.textContent?.includes('1 shape changed here.'))
  })

  it('says nothing of a diagram that is no copy, and has no button on a page with no workspace', async () => {
    expect(mount(<DiagramInside node={doc().nodes.milk} />).textContent).not.toContain('copy of')
    noServer()
    const shown = mount(<DiagramInside node={doc().nodes.bread} />)
    await until(() => shown.textContent?.includes('A copy of “bakery”.'))
    expect(button('Bring up to date…', shown)).toBeUndefined()
  })
})

describe('the command', () => {
  const menu = (id: ID): string => JSON.stringify(buildContextMenu({ type: 'node', id }, { x: 0, y: 0 }))

  it('is a row of the menu of a shape with a copy inside, and of no other', () => {
    select(['bread'])
    expect(menu('bread')).toContain(UPDATE_TITLE)
    select(['milk'])
    expect(menu('milk')).not.toContain(UPDATE_TITLE)
    noServer()
    select(['bread'])
    expect(menu('bread')).not.toContain(UPDATE_TITLE)
  })

  it('runs with the shape in hand or inside the copy, and says what it needs elsewhere', () => {
    expect([isEnabled(getCommand(UPDATE_COPY)!), why()]).toEqual([false, 'Select a shape with a copy inside, or open the copy'])
    select(['bread'])
    expect([isEnabled(getCommand(UPDATE_COPY)!), why()]).toEqual([true, undefined])
    act(() => useDoc.getState().enterDiagram('bread'))
    select([])
    expect(isEnabled(getCommand(UPDATE_COPY)!)).toBe(true)
    noServer()
    expect(why()).toBe('Needs a workspace: this page has no local server behind it')
  })
})

describe('the look before anything is written', () => {
  it('says that nothing is new, and has no button that writes', async () => {
    select(['bread'])
    expect(await look()).toContain('The copy is as “Bakery” is now.')
    expect(button('Bring up to date')).toBeUndefined()
    click(button('Close'))
    expect([ui().dialog, undoSteps()]).toEqual([null, 0])
  })

  it('names what comes, goes and changes, and what was changed here alone; it is written in one step of Undo', async () => {
    here({ op: 'updateShape', shape: 'counter', label: 'Long counter' })
    originalNow({ op: 'addShape', kind: 'box', id: 'till', label: 'Till' }, { op: 'updateShape', shape: 'oven', label: 'Stone oven' }, { op: 'removeConnector', connector: 'e1' })
    select(['bread'])
    const before = doc()
    const said = await look()
    expect(said).toContain('Bring the copy of “Bakery” up to date')
    expect(said).toMatch(/New1 shapeTill/)
    expect(said).toMatch(/Changed1 shapeStone oven/)
    expect(said).toContain('Changed here alone, and stays: 1 shape. Places and colours given here stay.')
    expect(said).not.toContain('Changed here and in')
    expect(doc()).toBe(before)

    click(button('Bring up to date'))
    await until(() => ui().dialog === null)
    expect(Object.values(insideOf('bread')!.nodes).map(({ label }) => label).sort()).toEqual(['Long counter', 'Stone oven', 'Till'])
    expect(undoSteps()).toBe(1)
    expect(toasts().at(-1)).toMatch(/^Brought the copy of “Bakery” up to date: 1 shape new, .*1 shape changed\. .+ brings it back as it was\.$/)
    act(() => useDoc.getState().undo())
    expect(doc()).toEqual(before)
  })

  it('lists what was changed in both, keeps it unless the original is chosen, and says what that loses', async () => {
    here({ op: 'updateShape', shape: 'oven', label: 'Old oven' }, { op: 'updateShape', shape: 'counter', label: 'Long counter' })
    originalNow({ op: 'updateShape', shape: 'oven', label: 'Stone oven' })
    select(['bread'])
    expect(await look()).toContain('Changed here and in “Bakery”“Old oven”: changed in both')
    click(button('Take the original'))
    expect(panel().textContent).toContain('This also undoes what was changed here alone: 1 shape.')
    click(button('Bring up to date'))
    await until(() => ui().dialog === null)
    expect(Object.values(insideOf('bread')!.nodes).map(({ label }) => label).sort()).toEqual(['Counter', 'Stone oven'])
  })

  it('names a connector of this drawing that goes with a shape of the original', async () => {
    here({ op: 'connect', from: 'counter', to: 'oven', label: 'asks for more' })
    originalNow({ op: 'removeShape', shape: 'counter' })
    select(['bread'])
    const said = await look()
    expect(said).toMatch(/Gone1 shape/)
    expect(said).toContain('Drawn or changed here, and goes too: 1 connector (asks for more).')
    click(button('Bring up to date'))
    await until(() => ui().dialog === null)
    expect(toasts().at(-1)).toContain('1 shape and 1 connector gone. Drawn or changed here, and gone too: 1 connector (asks for more).')
  })

  it('names a diagram of this drawing that goes where the original is taken', async () => {
    here({ op: 'createSubDiagram', shape: 'counter', name: 'Under the counter' })
    const cellar = insideOf('bread')!.nodes.counter.explodesTo
    resetApp(applyOps(doc(), [{ op: 'addShape', kind: 'box', id: 'shelf', label: 'Shelf', diagram: cellar }, { op: 'addShape', kind: 'box', id: 'crate', label: 'Crate', diagram: cellar }]).doc)
    originalNow({ op: 'removeShape', shape: 'counter' })
    select(['bread'])
    await look()
    click(button('Take the original'))
    expect(panel().textContent).toContain('Drawn or changed here, and goes too: 1 diagram with 2 shapes (Under the counter).')
  })

  it('writes nothing once the window is closed, and a key that is still held presses no button', async () => {
    originalNow({ op: 'addShape', kind: 'box', id: 'till', label: 'Till' })
    select(['bread'])
    const before = doc()
    await look()
    const held = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })
    act(() => void button('Bring up to date').dispatchEvent(held))
    expect(held.defaultPrevented).toBe(true)
    click(button('Bring up to date'))
    act(() => useUI.getState().openDialog(null))
    await act(async () => new Promise((done) => setTimeout(done, 50)))
    expect([doc(), toasts()]).toEqual([before, []])
  })

  it('leaves what was changed in both as it is here where nobody chose otherwise', async () => {
    here({ op: 'updateShape', shape: 'oven', label: 'Old oven' })
    originalNow({ op: 'updateShape', shape: 'oven', label: 'Stone oven' })
    select(['bread'])
    await look()
    click(button('Bring up to date'))
    await until(() => ui().dialog === null)
    expect(insideOf('bread')!.nodes.oven.label).toBe('Old oven')
    expect(toasts().at(-1)).toContain('The copy of “Bakery” stays as it is here.')
  })

  it('writes nothing where the drawing or the choice changed after the press, and says anew what would come', async () => {
    here({ op: 'updateShape', shape: 'oven', label: 'Old oven' })
    originalNow({ op: 'updateShape', shape: 'oven', label: 'Stone oven' })
    select(['bread'])
    await look()
    click(button('Take the original'))
    click(button('Bring up to date'))
    click(button('Keep what is here'))
    await act(async () => new Promise((done) => setTimeout(done, 50)))
    expect([ui().dialog, insideOf('bread')!.nodes.oven.label, toasts()]).toEqual(['updateCopy', 'Old oven', []])
    click(button('Bring up to date'))
    act(() => void layDrawing(applyOps(doc(), [{ op: 'updateShape', shape: 'milk', label: 'Fresh milk' }]).doc))
    await act(async () => new Promise((done) => setTimeout(done, 50)))
    expect([ui().dialog, toasts()]).toEqual(['updateCopy', []])
  })

  it('leaves the diagram on the stage where the original has it no more, and one Undo brings it back', async () => {
    originalNow({ op: 'removeShape', shape: 'oven' })
    act(() => useDoc.getState().enterDiagram('bread'))
    act(() => useDoc.getState().enterDiagram('oven'))
    select([])
    await look()
    click(button('Bring up to date'))
    await until(() => ui().dialog === null)
    expect([doc().openDiagramId, Object.keys(doc().nodes)]).toEqual([doc().trail![0].nodes.bread.explodesTo, ['counter']])
    act(() => useDoc.getState().undo())
    expect(Object.keys(doc().nodes).sort()).toEqual(['counter', 'oven'])
  })

  it('works from inside the copy, and the person stays there', async () => {
    originalNow({ op: 'addShape', kind: 'box', id: 'till', label: 'Till' })
    act(() => useDoc.getState().enterDiagram('bread'))
    select([])
    await look()
    click(button('Bring up to date'))
    await until(() => ui().dialog === null)
    expect(Object.keys(doc().nodes)).toContain('till')
    expect(doc().openDiagramId).toBe(doc().trail![0].nodes.bread.explodesTo)
  })
})

describe('an original that is not there', () => {
  it('leaves the copy as it is and says why', async () => {
    select(['bread'])
    held.bakery = null
    expect(await look()).toContain('could not be read. The copy stays as it is.')
    act(() => useUI.getState().openDialog(null))
    unmountAll()
    delete held.bakery
    expect(await look()).toContain('Your workspace has no diagram “bakery” any more. The copy stays as it is.')
    expect(button('Bring up to date')).toBeUndefined()
  })
})
