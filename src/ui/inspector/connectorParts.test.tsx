// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createEdge } from '../../model/defaults'
import { LOOP_LOGICS, LOOP_WORD, NOTHING_SAID } from '../../model/loopLogic'
import { budget } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { sayLoop } from '../factory/build/loopRuns'
import { ConnectorRunSections } from '../factory/build/panel/ConnectorRunSections'
import { choose, click, entries, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { registerInspectorSections } from '../factory/slots'
import { Inspector } from '../Inspector'
import { ShapeOptionsDialog } from '../shapeOptions/ShapeOptionsDialog'
import { forgetShapeOptions, openShapeOptions } from '../shapeOptions/store'
import { CONNECTOR_PART, connectorPartsShown, connectorPartTitle } from './connectorParts'
import type { ConnectorPartId, ConnectorSelection } from './connectorParts'
import { forgetFolds } from './folds'

/**
 * THE TEST THAT KEEPS TWO VIEWS ONE, FOR A CONNECTOR. What a connector has is one list of parts
 * (connectorParts.tsx), and the right bar and the dialog of a connector's options are two views of it. On the real
 * stores, with the Build view's real fields, in both interfaces: the right bar draws the parts it frames itself
 * exactly where the list says they are there; the dialog draws every part the list says is there, and no other,
 * under the list's titles. A part that is added to the list and drawn by neither view, or by one, turns it red.
 */

/** The parts the right bar draws through the list: the explanation, the decisions and the run stand in frames that serve shapes too (src/ui/Inspector.tsx). */
const FRAMED_BY_THE_BAR: readonly ConnectorPartId[] = [CONNECTOR_PART.label, CONNECTOR_PART.line, CONNECTOR_PART.ends, CONNECTOR_PART.flow]

/** The `data-part` names under an element, each once, sorted. */
function partsDrawn(root: Element): string[] {
  const names = [...root.querySelectorAll<HTMLElement>('[data-part]')].flatMap((el) => (el.dataset.part ?? '').split(' '))
  return [...new Set(names)].sort()
}

let stopSync: () => void
let takeBack: () => void

const doc = (): ArchDocument => useDoc.getState().doc
const lines = (): ID[] => Object.keys(doc().edges)
const selectionOf = (edgeIds: readonly ID[], factory: boolean, together = false): ConnectorSelection => ({ edges: edgeIds.map((id) => doc().edges[id]), ids: [...edgeIds], factory, together })

function select(nodeIds: ID[], edgeIds: ID[]): void {
  act(() => useUI.getState().select({ nodeIds, edgeIds }))
}

beforeEach(() => {
  prepare()
  forgetFolds()
  forgetShapeOptions()
  useDoc.getState().setDocument(loadSample('ai-software-factory')!)
  useUI.setState({ factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null })
  stopSync = startStoreSync()
  takeBack = registerInspectorSections({ Connector: ConnectorRunSections })
})
afterEach(() => {
  unmountAll()
  takeBack()
  stopSync()
})

describe.each([
  { name: 'AI factory', factory: true },
  { name: 'Basic', factory: false },
])('what a connector has, in $name', ({ factory }) => {
  beforeEach(() => act(() => useUI.setState({ appMode: factory ? 'factory' : 'basic' })))

  it.each([
    { name: 'one connector', pick: () => ({ nodeIds: [], edgeIds: lines().slice(0, 1) }) },
    { name: 'two connectors', pick: () => ({ nodeIds: [], edgeIds: lines().slice(0, 2) }) },
    { name: 'a shape and a connector together', pick: () => ({ nodeIds: Object.keys(doc().nodes).slice(0, 1), edgeIds: lines().slice(0, 1) }) },
  ])('the right bar frames, for $name, exactly the parts the list says are there', ({ pick }) => {
    const bar = mount(<Inspector />)
    const { nodeIds, edgeIds } = pick()
    select(nodeIds, edgeIds)
    const there = connectorPartsShown(selectionOf(edgeIds, factory, nodeIds.length > 0), doc())
    expect(partsDrawn(bar).filter((part) => (FRAMED_BY_THE_BAR as readonly string[]).includes(part))).toEqual(there.filter((part) => FRAMED_BY_THE_BAR.includes(part)).sort())
  })

  it('the dialog draws, over the name and all its tabs, exactly the parts the list says are there, each tab under the list\'s title', () => {
    mount(<ShapeOptionsDialog />)
    const [line] = lines()
    select([], [line])
    act(() => openShapeOptions())
    const selection = selectionOf([line], factory)
    const there = connectorPartsShown(selection, doc())
    const dialog = document.querySelector<HTMLElement>('[data-testid="shape-options"]')!
    const drawn = new Set(partsDrawn(dialog))
    const titles: string[] = []
    for (const tab of [...dialog.querySelectorAll<HTMLElement>('[role="tab"]')]) {
      act(() => tab.click())
      titles.push(tab.textContent ?? '')
      partsDrawn(dialog).forEach((part) => drawn.add(part))
    }
    expect([...drawn].sort()).toEqual([...there].sort())
    // (The tabs stand in the dialog's order, the list in the right bar's.)
    expect([...titles].sort()).toEqual(there.filter((part) => part !== CONNECTOR_PART.label).map((part) => connectorPartTitle(part, selection, doc())).sort())
  })
})

describe('the text of a band of a Sankey', () => {
  it('is no part of bands in either view: a band draws no text; every other connector has it as before', () => {
    const drawing = budget()
    const bands = (...ids: ID[]): ConnectorSelection => ({ edges: ids.map((id) => drawing.edges[id]), ids, factory: false, together: false })
    const plain = selectionOf(lines().slice(0, 1), false)
    for (const view of ['bar', 'dialog'] as const) {
      expect(connectorPartsShown(bands('e-Salary-Budget'), drawing, view)).not.toContain(CONNECTOR_PART.label)
      expect(connectorPartsShown(bands('e-Salary-Budget', 'e-Other-Budget'), drawing, view)).not.toContain(CONNECTOR_PART.label)
      expect(connectorPartsShown(plain, doc(), view)).toContain(CONNECTOR_PART.label)
    }
  })
})

describe('the head of the right bar over bands of a Sankey', () => {
  it('says what they are, where a connector is headed "Connector"', () => {
    const head = (bar: Element) => bar.querySelector('.insp__title')?.textContent
    select([], lines().slice(0, 1))
    const bar = mount(<Inspector />)
    expect(head(bar)).toBe('Connector')
    act(() => useDoc.getState().setDocument(budget()))
    select([], ['e-Salary-Budget'])
    expect(head(bar)).toBe('Sankey band')
    select([], ['e-Salary-Budget', 'e-Other-Budget'])
    expect(head(bar)).toBe('2 Sankey bands')
    select(['Rent'], ['e-Salary-Budget'])
    expect(head(bar)).toBe('1 shape, 1 connector')
  })
})

describe('the amount of a band of a Sankey', () => {
  it('is a part that the list has for the dialog alone, of one band: the right bar is told what it was told of a band', () => {
    const drawing = budget()
    const bands = (...ids: ID[]): ConnectorSelection => ({ edges: ids.map((id) => drawing.edges[id]), ids, factory: false, together: false })
    const one = bands('e-Salary-Budget')
    expect(connectorPartsShown(one, drawing, 'dialog')).toEqual([...connectorPartsShown(one, drawing), CONNECTOR_PART.amounts])
    expect(connectorPartsShown(one, drawing)).not.toContain(CONNECTOR_PART.amounts)
    expect(connectorPartsShown(bands('e-Salary-Budget', 'e-Other-Budget'), drawing, 'dialog')).not.toContain(CONNECTOR_PART.amounts)
    expect(connectorPartsShown(selectionOf(lines().slice(0, 1), false), doc(), 'dialog')).toEqual(connectorPartsShown(selectionOf(lines().slice(0, 1), false), doc()))
  })
})

/** The example with a loop on each of its first two shapes: a loop is a connector from a shape back to itself. */
function withTwoLoops(): ArchDocument {
  const drawing = loadSample('ai-software-factory')!
  const [first, second] = Object.keys(drawing.nodes)
  drawing.edges.loop = createEdge({ id: 'loop', source: first, target: first })
  drawing.edges.again = createEdge({ id: 'again', source: second, target: second })
  return drawing
}

describe.each([
  { name: 'AI factory', factory: true },
  { name: 'Basic', factory: false },
])('the row "Loop" of a connector\'s look, in $name', ({ factory }) => {
  const LOOPS: ID[] = ['loop', 'again']
  let bar: HTMLElement

  /** The field "Loop" of the right bar, or nothing where it is not drawn. */
  const row = (): HTMLElement | undefined => [...bar.querySelectorAll<HTMLElement>('.k-field')].find((field) => field.querySelector('.k-field__label')?.textContent === LOOP_WORD)
  const list = (): HTMLElement => row()!.querySelector('button')!
  const reads = (): string => list().textContent?.trim() ?? ''
  const say = (): Array<string | undefined> => LOOPS.map((id) => doc().edges[id].logic)

  beforeEach(() => {
    act(() => {
      useUI.setState({ appMode: factory ? 'factory' : 'basic' })
      useDoc.getState().setDocument(withTwoLoops())
    })
    bar = mount(<Inspector />)
  })

  it('stands after "Opacity" on a selected loop, offers the three choices and reads what the loop says', () => {
    select([], ['loop'])
    expect(row()!.previousElementSibling?.querySelector('.k-field__label')?.textContent).toBe('Opacity')
    expect(entries(list())).toEqual([LOOP_LOGICS.while.words, LOOP_LOGICS.recursive.words, NOTHING_SAID])
    expect(reads()).toBe(NOTHING_SAID)
    act(() => useDoc.getState().updateEdge('loop', { logic: 'recursive' }))
    expect(reads()).toBe(LOOP_LOGICS.recursive.words)
  })

  it('shows each kind with the picture its loop wears and "Nothing said" with none, in the open list and on the closed row', () => {
    select([], ['loop'])
    /** The drawing of the picture that stands beside a part's words; null where none does. */
    const picture = (part: Element): string | null => part.querySelector(':scope > .k-icon .line-sign')?.getAttribute('data-drawing') ?? null
    click(list())
    expect([...document.querySelectorAll('[role="option"]')].map(picture)).toEqual([LOOP_LOGICS.while.drawing, LOOP_LOGICS.recursive.drawing, null])
    click(list())
    expect(picture(list())).toBeNull()
    act(() => useDoc.getState().updateEdge('loop', { logic: 'recursive' }))
    expect(picture(list())).toBe(LOOP_LOGICS.recursive.drawing)
  })

  it('a pick lays on every selected loop what the choice "Loop" lays everywhere, in one step of Undo', () => {
    select([], LOOPS)
    const steps = undoSteps()
    choose(list(), LOOP_LOGICS.while.words)
    expect(say()).toEqual(['while', 'while'])
    expect(undoSteps()).toBe(steps + 1)
    const laid = doc()
    act(() => useDoc.getState().undo())
    expect(say()).toEqual([undefined, undefined])
    // The bar's button and the commands lay by `sayLoop`: the row lays the same drawing, to the letter.
    act(() => sayLoop(LOOPS, 'while'))
    expect(doc()).toEqual(laid)
  })

  it('reads "Mixed" where two selected loops say different things, and a pick then lays one thing on both', () => {
    act(() => useDoc.getState().updateEdge('loop', { logic: 'recursive' }))
    select([], LOOPS)
    expect(reads()).toBe('Mixed')
    choose(list(), NOTHING_SAID)
    expect(say()).toEqual([undefined, undefined])
  })

  it('is not there for a connector that is no loop, nor for a loop selected beside one', () => {
    const [line] = lines()
    select([], [line])
    expect(row()).toBeUndefined()
    select([], ['loop', line])
    expect(row()).toBeUndefined()
  })

  it('stands in the section "Connectors" too, while a shape is selected with loops alone', () => {
    select(Object.keys(doc().nodes).slice(0, 1), ['loop'])
    expect(reads()).toBe(NOTHING_SAID)
  })
})
