// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { CARD_SHAPE, loadMap } from '../../definition/map'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { chooseShell, startShell } from '../../store/shellChoice'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen } from '../agent/testing/panelDom'
import { asWhereNoFolderCame, folderHasCome } from '../chrome/leanStands'
import { click, mount, prepare, unmountAll } from '../factory/build/panel/testkit'
import { Inspector } from '../Inspector'
import { forgetFolds } from '../inspector/folds'
import { PART, PART_TITLE } from '../inspector/partNames'
import { ToolLine } from '../lean/ToolLine'
import { ShapeOptionsDialog } from '../shapeOptions/ShapeOptionsDialog'
import { forgetShapeOptions, openShapeOptions } from '../shapeOptions/store'
import { forgetMap } from './useMap'
import { HOW_MANY, IT_IS, MORE, REMOVE_IT_IS } from './words'

/*
 * Where the keyboard goes when the cross of the row "It is" takes the whole part "What it needs" away
 * (./afterPart.ts), in each view that draws the part, on the real stores: the page Properties in both
 * interfaces, the dialog of a shape's options, and the panel above the simple UI's tool line.
 */

/** A pottery with the card of a definition: a shelf and a rack that are slots by what they say alone, and a plain Slot of the pack. */
function pottery(): ArchDocument {
  const doc = createDocument('Pottery')
  const layerId = doc.layers[0].id
  for (const [id, label] of [['shelf', 'Drying shelf'], ['rack', 'Rack']]) doc.nodes[id] = { ...createNode({ id, layerId, label }), factory: { facts: { is: 'durable-store' } } }
  doc.nodes.wheel = { ...createNode({ id: 'wheel', layerId, label: 'Wheel', concept: 'abstract-slot' }), factory: { facts: { is: 'durable-store' } } }
  doc.nodes.card = createNode({ id: 'card', layerId, label: 'Pottery', concept: CARD_SHAPE })
  return doc
}

let stopSync: () => void
const start = (factory: boolean) => useUI.setState({ appMode: factory ? 'factory' : 'basic', factoryView: 'build', showUI: true, buildOnly: false, dialog: null, exporting: false, gesture: null, editing: null, diagramTransition: null, selection: { nodeIds: [], edgeIds: [] } })
const select = (...nodeIds: ID[]) => act(() => useUI.getState().select({ nodeIds, edgeIds: [] }))
const part = () => document.querySelector(`[data-part="${PART.needs}"]`)
/** The row "It is" stands behind the word of the rarer rows: the word is pressed, and its cross is given back. */
function cross(): HTMLButtonElement {
  const word = [...part()!.querySelectorAll('button')].find((each) => each.textContent === MORE)
  if (word) click(word)
  return part()!.querySelector<HTMLButtonElement>(`button[aria-label="${REMOVE_IT_IS}"]`)!
}
/** Presses the cross with the keyboard on it. */
function pressByKeyboard(): void {
  const on = cross()
  act(() => on.focus())
  click(on)
}
/** What has the keyboard: the page, or a control by its words. */
const keyboard = () => (document.activeElement === document.body ? 'the page' : document.activeElement?.textContent)
/** The titles of the page Properties that are on the screen, in their order. */
const titles = () => [...document.querySelectorAll('.k-section')].filter((each) => each.closest('.insp-off') === null).map((each) => each.querySelector('.k-section__name')?.textContent)

beforeEach(async () => {
  prepare()
  registerAllCommands()
  forgetFolds()
  forgetMap()
  forgetShapeOptions()
  useDoc.getState().setDocument(pottery())
  start(true)
  stopSync = startStoreSync()
  await loadMap()
})
afterEach(() => {
  unmountAll()
  stopSync()
  startShell(null)
  asWhereNoFolderCame()
  start(true)
  vi.restoreAllMocks()
})

describe('the cross of "It is" that takes "What it needs" away', () => {
  it('in the page Properties of AI factory: the keyboard goes to the title of the part that follows, for one shape and for two', () => {
    for (const ids of [['shelf'], ['shelf', 'rack']]) {
      act(() => useDoc.getState().setDocument(pottery()))
      mount(<Inspector />)
      select(...ids)
      const next = titles()[titles().indexOf(PART_TITLE.needs) + 1]
      pressByKeyboard()
      expect([part(), document.activeElement?.className, keyboard()]).toEqual([null, 'k-section__toggle', next])
      expect(next).toBe(PART_TITLE.run)
      unmountAll()
    }
  })

  it('in the page Properties of Basic: the name follows with no title over it, and takes the keyboard', () => {
    start(false)
    mount(<Inspector />)
    select('shelf')
    pressByKeyboard()
    expect(part()).toBeNull()
    expect(document.activeElement).toBe(document.querySelector('[data-part~="name"] textarea'))
    expect((document.activeElement as HTMLTextAreaElement).value).toBe('Drying shelf')
  })

  it('in the dialog of the options: the keyboard goes to the tab that is shown then', () => {
    mount(<ShapeOptionsDialog />)
    select('shelf')
    act(() => openShapeOptions({ tab: 'needs' }))
    pressByKeyboard()
    expect(part()).toBeNull()
    expect([document.activeElement?.getAttribute('role'), document.activeElement?.getAttribute('aria-selected'), keyboard()]).toEqual(['tab', 'true', PART_TITLE.run])
  })

  it('in the panel above the tool line of the simple UI: the keyboard goes to the word that follows on the line', () => {
    countWhatIsInThePageAsOnScreen()
    startShell('lean')
    act(() => chooseShell('lean'))
    folderHasCome()
    mount(<ToolLine />)
    select('shelf')
    click([...document.querySelectorAll('.lean-pressed__opens')].find((each) => each.textContent === PART_TITLE.needs)!)
    pressByKeyboard()
    expect(part()).toBeNull()
    expect([document.activeElement?.classList.contains('lean-pressed__opens'), keyboard()]).toEqual([true, PART_TITLE.colours])
  })

  it('pressed with the keyboard elsewhere, it moves no keyboard', () => {
    mount(<Inspector />)
    select('shelf')
    click(cross())
    expect([part(), keyboard()]).toEqual([null, 'the page'])
  })

  it('where the part stays, the keyboard stays in the row, wherever the row then stands (a guard)', () => {
    mount(<Inspector />)
    select('wheel')
    pressByKeyboard()
    const labels = [...part()!.querySelectorAll('.k-field__label')].map((each) => each.textContent)
    expect(labels.slice(0, 2)).toEqual([IT_IS, HOW_MANY])
    expect(document.activeElement).toBe(part()!.querySelector('.k-select'))
  })
})
