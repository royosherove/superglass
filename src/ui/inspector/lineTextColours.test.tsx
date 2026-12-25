// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { edgeTextColors, inkFor, NO_TEXT_PLATE } from '../../model/colors'
import { LINE_COLORS, PALETTE } from '../../model/defaults'
import type { ArchDocument, EdgeItem, ID } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { ConnectorRunSections } from '../factory/build/panel/ConnectorRunSections'
import { click, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { registerInspectorSections } from '../factory/slots'
import { Inspector } from '../Inspector'
import { ShapeOptionsDialog } from '../shapeOptions/ShapeOptionsDialog'
import { forgetShapeOptions, openShapeOptions } from '../shapeOptions/store'
import { TEXT_BACKGROUND, TEXT_COLOUR, TEXT_COLOURS } from './connectorBodies'
import { forgetFolds } from './folds'
import { layTextColour } from './lineTextColours'
import { TEXT_SIZE } from './TextSizeField'

/**
 * The row "Text colours" of a connector: the colour of its text and of the background behind that text, in the
 * right bar and in the dialog of a connector's options: the two views of one list of fields, on the real stores.
 */

let stopSync: () => void
let takeBack: () => void

type Field = typeof TEXT_COLOUR | typeof TEXT_BACKGROUND

const doc = (): ArchDocument => useDoc.getState().doc
const lines = (): ID[] => Object.keys(doc().edges).slice(0, 2)
const line = (id: ID): EdgeItem => doc().edges[id]
/** What each of these connectors says as the colour of its text and of the background behind it. */
const own = (ids: readonly ID[]): Array<[string | undefined, string | undefined]> => ids.map((id) => [line(id).style.textColor, line(id).style.textBackground])
const saysOne = (ids: readonly ID[]): boolean[] => ids.map((id) => 'textColor' in line(id).style || 'textBackground' in line(id).style)
/** A swatch of each field: one of the line colours for the text, one of the palette for the background. */
const RED = LINE_COLORS.find((swatch) => swatch.id === 'red')!
const SMOKE = PALETTE.find((swatch) => swatch.id === 'smoke')!
const AUTO = 'Auto'
/** A swatch of the background that is not the one kept under the word in the rows of the plate. */
const OTHER = PALETTE.find((swatch) => swatch.id !== SMOKE.id)!

const VIEWS = [
  {
    name: 'the right bar',
    /** The right bar shows the fields of several selected connectors. */
    selected: (): ID[] => lines(),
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
    /** The dialog of the selected connector's options, on its tab "Look". */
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

const labels = (root: HTMLElement): Array<string | null> => [...root.querySelectorAll('.k-field__label')].map((label) => label.textContent)
/** The button of a field: it says the field's name and what it holds. */
const button = (root: HTMLElement, field: Field): HTMLButtonElement | null => root.querySelector<HTMLButtonElement>(`button[aria-label^="${field}: "]`)
const holds = (root: HTMLElement, field: Field): string | undefined => button(root, field)?.getAttribute('aria-label')?.slice(field.length + 2)
const palette = (field: Field): HTMLElement | null => document.querySelector<HTMLElement>(`[role="radiogroup"][aria-label="${field}"]`)
/** The cell of a field's palette with that name, the palette opened first where it is shut. */
function cell(root: HTMLElement, field: Field, name: string): HTMLElement {
  if (!palette(field)) click(button(root, field)!)
  return palette(field)!.querySelector<HTMLElement>(name === AUTO ? '.k-colorpop__auto' : `[role="radio"][aria-label="${name}"]`)!
}
const pick = (root: HTMLElement, field: Field, name: string): void => click(cell(root, field, name))
/** The colour in which the palette of a field draws its cell "Auto". */
const autoShows = (root: HTMLElement, field: Field): string | undefined => cell(root, field, AUTO).querySelector<HTMLElement>('.k-chip')?.style.getPropertyValue('--k-swatch')

describe.each(VIEWS)('the row "Text colours" of a connector, in $name', ({ open, selected }) => {
  it('stands between "Text size" and "Opacity" with its two fields, for a connector with a text and for one with none', () => {
    const ids = selected()
    act(() => useDoc.getState().updateEdge(ids[0], { label: 'loads' }))
    const root = open(ids)
    const at = labels(root).indexOf(TEXT_SIZE)
    expect(labels(root).slice(at, at + 3)).toEqual([TEXT_SIZE, TEXT_COLOURS, 'Opacity'])
    expect([holds(root, TEXT_COLOUR), holds(root, TEXT_BACKGROUND)]).toEqual([AUTO, AUTO])
    act(() => useDoc.getState().updateEdges(ids, { label: '' }))
    expect(labels(root).slice(at, at + 3)).toEqual([TEXT_SIZE, TEXT_COLOURS, 'Opacity'])
  })

  it('a swatch of each field is the colour of every selected connector, each in one step of Undo', () => {
    const ids = selected()
    const root = open(ids)
    const steps = undoSteps()
    pick(root, TEXT_COLOUR, RED.name)
    expect(own(ids)).toEqual(ids.map(() => [RED.color, undefined]))
    expect(undoSteps()).toBe(steps + 1)
    pick(root, TEXT_BACKGROUND, SMOKE.name)
    expect(own(ids)).toEqual(ids.map(() => [RED.color, SMOKE.color]))
    expect(undoSteps()).toBe(steps + 2)
    expect([holds(root, TEXT_COLOUR), holds(root, TEXT_BACKGROUND)]).toEqual([RED.name, SMOKE.name])
  })

  it('Auto takes a colour away in one step of Undo and leaves no property behind; Undo brings the colour back', () => {
    const ids = selected()
    act(() => useDoc.getState().updateEdges(ids, { style: { textColor: RED.color, textBackground: SMOKE.color } }))
    const root = open(ids)
    const steps = undoSteps()
    pick(root, TEXT_COLOUR, AUTO)
    pick(root, TEXT_BACKGROUND, AUTO)
    expect(saysOne(ids)).toEqual(ids.map(() => false))
    expect(undoSteps()).toBe(steps + 2)
    expect([holds(root, TEXT_COLOUR), holds(root, TEXT_BACKGROUND)]).toEqual([AUTO, AUTO])
    act(() => useDoc.getState().undo())
    expect(own(ids)).toEqual(ids.map(() => [undefined, SMOKE.color]))
  })
})

describe('the row "Text colours" in the right bar', () => {
  const [bar] = VIEWS

  it('is not among the fields of connectors that are selected together with a shape', () => {
    const root = mount(<Inspector />)
    act(() => useUI.getState().select({ nodeIds: [line(lines()[0]).source.nodeId], edgeIds: lines() }))
    expect(labels(root)).toContain(TEXT_SIZE)
    expect(labels(root)).not.toContain(TEXT_COLOURS)
  })

  it('reads "Mixed" where the selected connectors differ, one that says no colour counting as Auto, and a pick then is the colour of each', () => {
    act(() => useDoc.getState().updateEdge(lines()[0], { style: { textColor: RED.color } }))
    const root = bar.open(lines())
    expect([holds(root, TEXT_COLOUR), holds(root, TEXT_BACKGROUND)]).toEqual(['Mixed', AUTO])
    pick(root, TEXT_COLOUR, 'Ink')
    const ink = LINE_COLORS.find((swatch) => swatch.name === 'Ink')!.color
    expect(own(lines())).toEqual([[ink, undefined], [ink, undefined]])
  })

  it('shows a colour of three digits, as a file may say it, as that colour', () => {
    act(() => useDoc.getState().updateEdges(lines(), { style: { textColor: '#FFF' } }))
    const root = bar.open(lines())
    expect(holds(root, TEXT_COLOUR)).toBe(LINE_COLORS.find((swatch) => swatch.id === 'white')!.name)
  })

  it('draws "Auto" in the colour that the text and its background take once the field is given back', () => {
    const [id] = lines()
    const { background } = doc().settings
    const root = bar.open([id])
    // Nothing set: the text in the colour of its line, the background in the colour of the page.
    const plain = edgeTextColors(line(id), background)
    expect([autoShows(root, TEXT_COLOUR), autoShows(root, TEXT_BACKGROUND)]).toEqual([plain.text, background])
    // A background of its own on which the colour of the line would not read, and no text colour: the ink that reads on it.
    const plate = PALETTE.map((swatch) => swatch.color).find((color) => inkFor(color) !== plain.text)!
    act(() => useDoc.getState().updateEdge(id, { style: { textBackground: plate } }))
    expect(autoShows(root, TEXT_COLOUR)).toBe(inkFor(plate))
    // A text colour set as well: "Auto" still shows what it would give, not the colour that is set.
    act(() => useDoc.getState().updateEdge(id, { style: { textColor: RED.color } }))
    expect(autoShows(root, TEXT_COLOUR)).toBe(inkFor(plate))
    expect(autoShows(root, TEXT_BACKGROUND)).toBe(background)
  })
})

describe('what a field of "Text colours" lays on its connectors', () => {
  it('for Auto: nothing stays, in one step of Undo', () => {
    const ids = lines()
    act(() => useDoc.getState().updateEdges(ids, { style: { textColor: RED.color } }))
    const steps = undoSteps()
    act(() => layTextColour(ids, 'textColor', 'auto'))
    expect(saysOne(ids)).toEqual([false, false])
    expect(undoSteps()).toBe(steps + 1)
  })

  it('for a text that is no colour, or a colour with a blank beside it: nothing, and no step of Undo', () => {
    const ids = lines()
    const steps = undoSteps()
    // A text that closes a style and opens a tag, the word of a colour, a colour with a blank, a code with no hash, four digits, a mark of direction.
    const closing = String.fromCodePoint(0x23, 0x66, 0x66, 0x66, 0x3b, 0x7d, 0x3c, 0x73, 0x76, 0x67, 0x3e)
    const marked = `#ffffff${String.fromCodePoint(0x202e)}`
    for (const text of [closing, 'red', 'Auto', '', ' #ffffff', '#ffffff ', 'ffffff', '#ffff', marked, 'url(#a)']) {
      act(() => layTextColour(ids, 'textColor', text))
      act(() => layTextColour(ids, 'textBackground', text))
    }
    expect(saysOne(ids)).toEqual([false, false])
    expect(undoSteps()).toBe(steps)
  })
})

describe.each(VIEWS)('the field of the background for connectors that say that no plate is drawn, in $name', ({ selected, open }) => {
  const plates = (ids: readonly ID[]): Array<[string | undefined, string | undefined]> => ids.map((id) => [line(id).style.textPlate, line(id).style.textBackground])
  /** The selected connectors, each saying the word, with a colour of the plate kept under it. */
  function bare(): ID[] {
    const ids = selected()
    act(() => useDoc.getState().updateEdges(ids, { style: { textPlate: NO_TEXT_PLATE, textBackground: SMOKE.color } }))
    return ids
  }

  it('reads none, never the colour that is kept under the word', () => {
    const root = open(bare())
    expect([holds(root, TEXT_COLOUR), holds(root, TEXT_BACKGROUND)]).toEqual([AUTO, NO_TEXT_PLATE])
  })

  it.each([
    ['a colour', OTHER.name, OTHER.color],
    ['Auto', AUTO, undefined],
  ])('a pick of %s lays it and takes the word off in one step of Undo, and Undo brings both back', (_, name, colour) => {
    const ids = bare()
    const root = open(ids)
    const steps = undoSteps()
    pick(root, TEXT_BACKGROUND, name)
    expect(plates(ids)).toEqual(ids.map(() => [undefined, colour]))
    expect(ids.map((id) => 'textPlate' in line(id).style)).toEqual(ids.map(() => false))
    expect(undoSteps()).toBe(steps + 1)
    act(() => useDoc.getState().undo())
    expect(plates(ids)).toEqual(ids.map(() => [NO_TEXT_PLATE, SMOKE.color]))
  })

  it('a pick in the field of the colour of the text leaves the word and the colour under it', () => {
    const ids = bare()
    const root = open(ids)
    pick(root, TEXT_COLOUR, RED.name)
    expect(plates(ids)).toEqual(ids.map(() => [NO_TEXT_PLATE, SMOKE.color]))
    expect(holds(root, TEXT_BACKGROUND)).toBe(NO_TEXT_PLATE)
  })
})
