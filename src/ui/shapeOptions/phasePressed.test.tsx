// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { forgetNewFacts } from '../factory/build/panel/newFacts'
import { ShapeRunSections } from '../factory/build/panel/ShapeRunSections'
import { click, mount, prepare, type, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { registerInspectorSections } from '../factory/slots'
import { PhaseBar } from '../phases/PhaseBar'
import { usePhaseBar } from '../phases/store'
import { TITLES } from '../phases/words'
import { ShapeOptionsDialog } from './ShapeOptionsDialog'
import { forgetShapeOptions, openShapeOptions } from './store'
import { NOT_ADDED } from './words'

/*
 * The options of a shape beside the real window of the phases, on the real stores: a press that turns the phase
 * leaves the options standing, with the place of the phase pressed in X and Y, what was typed kept for the phase
 * that was shown, and the keyboard where it stood. Every other press beside closes them.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

const PHASES = { draft: 'p_draft', trial: 'p_trial', wide: 'p_wide' } as const
/** Where "Sorter" stands in the file, and where it stands from "Trial" on. */
const HOME = { x: 240, z: 0 }
const LATER = { x: 360, z: 120 }
const SORTER = 'n_sorter'
/** Gone from "Wide". */
const OLD_DESK = 'n_old_desk'
const LINE = 'e_intake_sorter'

/** A drawing in three phases: "Sorter" stands elsewhere from the second on, and "Old desk" is gone from the third. */
function drawing(): ArchDocument {
  const doc = createDocument('A sorter that moves')
  const floor = createLayer('Floor', 0, 'l_floor')
  doc.layers = [floor]
  doc.groundLayerId = floor.id
  const shape = (id: ID, label: string, x: number): NodeItem => createNode({ id, concept: 'database', label, layerId: floor.id, x, z: 0 })
  doc.nodes.n_intake = shape('n_intake', 'Intake', 0)
  doc.nodes[SORTER] = { ...shape(SORTER, 'Sorter', HOME.x), later: [{ from: PHASES.trial, position: { ...LATER } }] }
  doc.nodes[OLD_DESK] = { ...shape(OLD_DESK, 'Old desk', 480), until: PHASES.wide }
  doc.edges[LINE] = createEdge({ id: LINE, source: 'n_intake', target: SORTER, sourceSide: 'e', targetSide: 'w' })
  doc.phases = [
    { id: PHASES.draft, name: 'Draft' },
    { id: PHASES.trial, name: 'Trial' },
    { id: PHASES.wide, name: 'Wide' },
  ]
  return doc
}

const ui = () => useUI.getState()
const node = (id: ID): NodeItem => useDoc.getState().doc.nodes[id]
const dialogs = () => document.querySelectorAll('[role="dialog"]').length
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!
const title = () => dialog().querySelector('h2')?.textContent
const tabs = () => [...document.querySelectorAll<HTMLElement>('[role="tab"]')]
const tab = (words: string) => tabs().find((each) => each.textContent === words)!
const shown = () => tabs().find((each) => each.getAttribute('aria-selected') === 'true')?.textContent
const xField = () => dialog().querySelector<HTMLInputElement>('input[aria-label="X position"]')!
const yField = () => dialog().querySelector<HTMLInputElement>('input[aria-label="Y position"]')!
const place = () => ({ x: Number(xField().value), z: Number(yField().value) })
/** The window of the phases, and its controls. */
const bar = () => document.querySelector<HTMLElement>('[data-testid="phase-bar"]')!
const named = (name: string) => [...bar().querySelectorAll<HTMLElement>('[role="radio"]')].find((each) => each.textContent === name)!
const arrow = (way: 'back' | 'next') => bar().querySelector<HTMLElement>(`[aria-label="${TITLES[way]}"]`)!
const allAtOnce = () => bar().querySelector<HTMLElement>('[data-testid="phase-all"]')!
/** How often the page heard a pointer go down, from now on. */
function pressesHeard(): () => number {
  let heard = 0
  document.body.addEventListener('pointerdown', () => heard++)
  return () => heard
}
/** One event of a press, as the pointer sends it. */
function send(el: Element, kind: string): void {
  act(() => void el.dispatchEvent(new MouseEvent(kind, { bubbles: true, cancelable: true })))
}
/** A whole press with the pointer, from down to the click. */
function press(el: Element): void {
  for (const kind of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) send(el, kind)
}
/** Lets what a press decided after a field was left be drawn. */
const settle = () => act(async () => {})

/** Opens the options of what is selected, on the tab "Place" where there is one. */
function open(selection: { nodeIds?: ID[]; edgeIds?: ID[] }, phase: ID = PHASES.draft): void {
  act(() => {
    ui().showPhase(phase)
    ui().select({ nodeIds: [], edgeIds: [], ...selection })
    openShapeOptions()
  })
  if (tab('Place')) click(tab('Place'))
}

beforeAll(() => registerAllCommands())

const laidOut = HTMLElement.prototype.getClientRects
let stopSync: () => void
let takeBack: () => void

beforeEach(() => {
  prepare()
  // A DOM without layout gives nothing a box: every control is one the Tab key reaches, as in a window.
  HTMLElement.prototype.getClientRects = () => [new DOMRect()] as unknown as DOMRectList
  forgetNewFacts()
  forgetShapeOptions()
  useDoc.getState().setDocument(drawing())
  useUI.setState({ appMode: 'factory', factoryView: 'phases', phaseAt: null, showUI: true, selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null, toasts: [] })
  usePhaseBar.setState({ card: null, renaming: null, fresh: null, removing: null, keyboard: null })
  stopSync = startStoreSync()
  takeBack = registerInspectorSections({ Shape: ShapeRunSections })
  mount(
    <StrictMode>
      <PhaseBar />
      <ShapeOptionsDialog />
    </StrictMode>,
  )
})
afterEach(() => {
  vi.useRealTimers()
  HTMLElement.prototype.getClientRects = laidOut
  unmountAll()
  takeBack()
  stopSync()
})

describe('a press that turns the phase while the options are open', () => {
  it('leaves the options of a shape standing on the tab they showed, with the same selection, and reaches the page once', () => {
    open({ nodeIds: [SORTER] })
    const heard = pressesHeard()
    press(named('Trial'))
    expect(dialogs()).toBe(1)
    expect(ui().selection).toEqual({ nodeIds: [SORTER], edgeIds: [] })
    expect(shown()).toBe('Place')
    expect(ui().phaseAt).toBe(PHASES.trial)
    expect(heard()).toBe(1)
  })

  it('shows in X and Y the place of the phase pressed, and the first place again after a press back', async () => {
    open({ nodeIds: [SORTER] })
    press(named('Trial'))
    await settle()
    expect(place()).toEqual(LATER)
    press(named('Draft'))
    await settle()
    expect(place()).toEqual(HOME)
  })

  it('titles the options of a shape with the name that the phase shown draws, as their Name field says it, and with the first name after a press back', async () => {
    act(() => useDoc.getState().apply((draft) => void (draft.nodes[SORTER].later = [{ from: PHASES.trial, label: 'Sifter' }])))
    const nameField = () => dialog().querySelector<HTMLTextAreaElement>('[data-part~="name"] textarea')!
    open({ nodeIds: [SORTER] })
    expect([title(), nameField().value]).toEqual(['Sorter: options', 'Sorter'])
    press(named('Trial'))
    await settle()
    expect([title(), nameField().value]).toEqual(['Sifter: options', 'Sifter'])
    press(named('Wide'))
    await settle()
    expect(title()).toBe('Sifter: options')
    press(named('Draft'))
    await settle()
    expect(title()).toBe('Sorter: options')
  })

  it('titles the options of several shapes by their number whatever the phase names them', async () => {
    act(() => useDoc.getState().apply((draft) => void (draft.nodes[SORTER].later = [{ from: PHASES.trial, label: 'Sifter' }])))
    open({ nodeIds: [SORTER, 'n_intake'] }, PHASES.trial)
    expect(title()).toBe('2 shapes: options')
  })

  it('keeps a number typed and not left for the phase that was shown, as one step of Undo, and then shows the place of the phase pressed', async () => {
    open({ nodeIds: [SORTER] }, PHASES.trial)
    type(xField(), '777')
    press(named('Draft'))
    await settle()
    expect(node(SORTER).later).toEqual([{ from: PHASES.trial, position: { x: 777, z: LATER.z } }])
    expect(node(SORTER).position).toEqual(expect.objectContaining(HOME))
    expect(undoSteps()).toBe(1)
    expect(place()).toEqual(HOME)
  })

  it.each([
    ['the arrow back', () => arrow('back'), PHASES.draft],
    ['the arrow on', () => arrow('next'), PHASES.wide],
    ['All phases at once', allAtOnce, null],
  ])('leaves them standing at a press on %s', (_, control, phase) => {
    open({ nodeIds: [SORTER] }, PHASES.trial)
    const heard = pressesHeard()
    press(control())
    expect(dialogs()).toBe(1)
    expect(ui().selection).toEqual({ nodeIds: [SORTER], edgeIds: [] })
    expect(shown()).toBe('Place')
    expect(ui().phaseAt).toBe(phase)
    expect(heard()).toBe(1)
  })

  it('leaves the options of one connector standing on the tab they showed', () => {
    open({ edgeIds: [LINE] })
    const tabShown = shown()
    const heard = pressesHeard()
    press(named('Trial'))
    expect(dialogs()).toBe(1)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [LINE] })
    expect(shown()).toBe(tabShown)
    expect(ui().phaseAt).toBe(PHASES.trial)
    expect(heard()).toBe(1)
  })

  it.each([
    ['the plus of the window of the phases', () => bar().querySelector('[data-testid="phase-add"]')!],
    ['the head of that window', () => bar().querySelector('header')!],
    ['a place of the page', () => document.body.appendChild(document.createElement('div'))],
  ])('closes them at a press on %s, which turns no phase', async (_, beside) => {
    open({ nodeIds: [SORTER] })
    send(beside(), 'pointerdown')
    await settle()
    expect(dialogs()).toBe(0)
  })

  it('is kept from the page while the options ask about words that would go: the phase stays', async () => {
    open({ nodeIds: [SORTER] })
    click(tab('About it'))
    click([...dialog().querySelectorAll('button')].find((each) => each.textContent?.startsWith('Add a fact'))!)
    type(dialog().querySelector<HTMLInputElement>('[aria-label="Name of the fact"]')!, 'Shift')
    send(document.body.appendChild(document.createElement('div')), 'pointerdown')
    await settle()
    expect(dialog().querySelector('[data-shape-options="asks"]')?.textContent).toContain(NOT_ADDED)
    const heard = pressesHeard()
    press(named('Trial'))
    expect(dialogs()).toBe(1)
    expect(ui().phaseAt).toBe(PHASES.draft)
    expect(heard()).toBe(0)
  })

  it('closes them where the phase pressed does not draw the shape, with the number typed kept', async () => {
    open({ nodeIds: [OLD_DESK] })
    type(xField(), '555')
    press(named('Wide'))
    await settle()
    expect(dialogs()).toBe(0)
    expect(ui().phaseAt).toBe(PHASES.wide)
    expect(node(OLD_DESK).position.x).toBe(555)
  })

  it('leaves the keyboard in the field it stood in, its number selected whole, also after an arrow that asks the keyboard onto the phases', () => {
    open({ nodeIds: [SORTER] })
    vi.useFakeTimers()
    type(xField(), '300')
    press(named('Trial'))
    act(() => void vi.runAllTimers())
    expect(document.activeElement).toBe(xField())
    expect([xField().selectionStart, xField().selectionEnd]).toEqual([0, xField().value.length])
    press(arrow('next'))
    act(() => void vi.runAllTimers())
    expect(ui().phaseAt).toBe(PHASES.wide)
    expect(document.activeElement).toBe(xField())
  })

  it('leaves the keyboard on the control of the options that had it where no field had it', () => {
    open({ nodeIds: [SORTER] })
    vi.useFakeTimers()
    act(() => tab('Place').focus())
    press(allAtOnce())
    act(() => void vi.runAllTimers())
    expect(document.activeElement).toBe(tab('Place'))
  })

  it('counts a double press on a name as two presses on the phase: no name is opened to type in', () => {
    open({ nodeIds: [SORTER] })
    // A name's field that opened would be left at once, the keyboard being the dialog's: every opening is counted.
    let opened = 0
    const stop = usePhaseBar.subscribe((state) => void (opened += state.renaming ? 1 : 0))
    press(named('Trial'))
    press(named('Trial'))
    send(named('Trial'), 'dblclick')
    stop()
    expect(dialogs()).toBe(1)
    expect(ui().phaseAt).toBe(PHASES.trial)
    expect(opened).toBe(0)
  })
})
