// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { connectorTextSize } from '../../model/textSize'
import type { ArchDocument, ID } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { ConnectorRunSections } from '../factory/build/panel/ConnectorRunSections'
import { click, enter, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { registerInspectorSections } from '../factory/slots'
import { Inspector } from '../Inspector'
import { ShapeOptionsDialog } from '../shapeOptions/ShapeOptionsDialog'
import { forgetShapeOptions, openShapeOptions } from '../shapeOptions/store'
import { DRAWINGS_TEXT_SIZE } from './connectorBodies'
import { forgetFolds } from './folds'
import { TEXT_SIZE } from './TextSizeField'

/**
 * The field "Text size" of a connector, in the right bar and in the dialog of a connector's options: the two
 * views of one list of fields, on the real stores.
 */

let stopSync: () => void
let takeBack: () => void

const doc = (): ArchDocument => useDoc.getState().doc
const lines = (): ID[] => Object.keys(doc().edges).slice(0, 2)
/** What each of these connectors says as the size of its text. */
const own = (ids: readonly ID[]): Array<number | undefined> => ids.map((id) => doc().edges[id].style.fontSize)
const saysOne = (ids: readonly ID[]): boolean[] => ids.map((id) => 'fontSize' in doc().edges[id].style)
/** The size of the text on a connector while neither it nor its drawing says one. */
const USUAL = connectorTextSize(undefined, {})

const VIEWS = [
  {
    name: 'the right bar',
    /** The right bar shows the fields of several selected connectors. */
    selected: (): ID[] => lines(),
    /** The selected connectors' fields in the right bar. */
    open: (ids: ID[]): HTMLElement => {
      const bar = mount(<Inspector />)
      act(() => useUI.getState().select({ nodeIds: [], edgeIds: ids }))
      return bar
    },
  },
  {
    name: 'the options of a connector',
    /** The dialog is of one connector. */
    selected: (): ID[] => lines().slice(0, 1),
    /** The dialog of the selected connectors' options, on its tab "Look". */
    open: (ids: ID[]): HTMLElement => {
      mount(<ShapeOptionsDialog />)
      act(() => useUI.getState().select({ nodeIds: [], edgeIds: ids }))
      act(() => openShapeOptions())
      const dialog = document.querySelector<HTMLElement>('[data-testid="shape-options"]')!
      click([...dialog.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === 'Look')!)
      return dialog
    },
  },
]

beforeEach(() => {
  prepare()
  forgetFolds()
  forgetShapeOptions()
  useDoc.getState().setDocument(loadSample('ai-software-factory')!)
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null })
  stopSync = startStoreSync()
  takeBack = registerInspectorSections({ Connector: ConnectorRunSections })
})
afterEach(() => {
  unmountAll()
  takeBack()
  stopSync()
})

const field = (root: HTMLElement): HTMLInputElement => root.querySelector<HTMLInputElement>(`input[aria-label="${TEXT_SIZE}"]`)!
const wayBack = (root: HTMLElement): HTMLButtonElement | undefined => [...root.querySelectorAll('button')].find((button) => button.textContent === DRAWINGS_TEXT_SIZE)

describe.each(VIEWS)('the field "Text size" of a connector, in $name', ({ open, selected }) => {
  it('shows the size at which the text is drawn where the connector only follows: the usual one, then the one its drawing says', () => {
    const root = open(lines().slice(0, 1))
    expect(Number(field(root).value)).toBe(USUAL)
    act(() => useDoc.getState().updateSettings({ connectorFontSize: 20 }))
    expect(Number(field(root).value)).toBe(20)
    expect(saysOne(lines())).toEqual([false, false])
  })

  it('a number typed is the own size of every selected connector, in one step of Undo', () => {
    const ids = selected()
    const root = open(ids)
    const steps = undoSteps()
    enter(field(root), '26')
    expect(own(ids)).toEqual(ids.map(() => 26))
    expect(undoSteps()).toBe(steps + 1)
    act(() => useDoc.getState().undo())
    expect(saysOne(ids)).toEqual(ids.map(() => false))
  })

  it('has its way back to the size of the drawing only while a selected connector says its own; the way back takes the size away in one step of Undo and leaves no property behind', () => {
    const ids = selected()
    const root = open(ids)
    expect(wayBack(root)).toBeUndefined()
    enter(field(root), '26')
    const steps = undoSteps()
    click(wayBack(root)!)
    expect(saysOne(ids)).toEqual(ids.map(() => false))
    expect(undoSteps()).toBe(steps + 1)
    expect([Number(field(root).value), wayBack(root)]).toEqual([USUAL, undefined])
    act(() => useDoc.getState().undo())
    expect(own(ids)).toEqual(ids.map(() => 26))
  })
})

describe('the field "Text size" of several selected connectors, in the right bar', () => {
  const [bar] = VIEWS

  it('reads "Mixed" where they are drawn at different sizes, and a number typed then is the size of each', () => {
    act(() => useDoc.getState().updateEdge(lines()[0], { style: { fontSize: 26 } }))
    const root = bar.open(lines())
    expect([field(root).value, field(root).placeholder]).toEqual(['', 'Mixed'])
    enter(field(root), '18')
    expect(own(lines())).toEqual([18, 18])
  })

  it('has the way back while one of them says its own size, and the way back leaves each without one', () => {
    act(() => useDoc.getState().updateEdge(lines()[0], { style: { fontSize: 26 } }))
    const root = bar.open(lines())
    click(wayBack(root)!)
    expect(saysOne(lines())).toEqual([false, false])
  })
})
