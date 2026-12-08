// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { LOOK_HOLDS, MORE, WHAT_IT_DOES } from '../../factory/words/leanLines'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, ID, Selection } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { chooseShell, startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { setClassicBars } from '../chrome/leanPlace'
import { asWhereNoFolderCame, folderHasCome, pressedWordsFailed } from '../chrome/leanStands'
import { registerInspectorSections } from '../factory/slots'
import { PartBody } from '../inspector/PartBody'
import { PART, PART_TITLE } from '../inspector/partNames'
import { SelectionToolbar } from '../SelectionToolbar'
import { CHOOSER } from '../shapeColours/commands'
import { ToolLine } from './ToolLine'

/*
 * The words of what is pressed (./PressedTools.tsx) beside the bar over the selection, in a page without
 * layout: which of the two stands for what is pressed, when the words rest, and the door that the words lay for
 * “Background and text colours…”; and the two words that open a part of what the pressed shape has, its rows of
 * a run and its colours, in their places among the others, one panel open at the most. The stores, the app's commands, the real bar and the real tool line; the words themselves, their
 * order and what a press does are ./ToolLine.test.tsx's, the panel of a part ./PartWord.test.tsx's, and that no
 * press of a real pointer reaches a resting word is the browser cases' (e2e/lean-pressed.spec.ts).
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Two boxes and the connector between them; and a text, which has no body to fill. */
function drawing(): ArchDocument {
  const doc = createDocument('Pressed')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', label: 'Alpha' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', x: 300, label: 'Beta' })
  doc.nodes.words = createNode({ id: 'words', layerId, kind: 'text', x: 600, label: 'A title' })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  return doc
}

const ONE: Selection = { nodeIds: ['a'], edgeIds: [] }
const NOTHING: Selection = { nodeIds: [], edgeIds: [] }
let page: { host: HTMLDivElement; root: Root }
const select = (selection: Selection) => act(() => useUI.getState().select(selection))
const bar = () => page.host.querySelector<HTMLElement>('[data-testid="selection-toolbar"]')
const holder = () => page.host.querySelector<HTMLElement>('[data-testid="lean-pressed"]')
/** The words of what is pressed, as they stand in their holder; and the panel that one of them opens above the line. */
const held = () => [...(holder()?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
const panel = () => document.querySelector<HTMLElement>('.lean-part')
/** Every panel that is open above the line, by its name. */
const panels = () => [...document.querySelectorAll<HTMLElement>('.lean-part')].map((one) => one.getAttribute('aria-label'))
/** The word that opens the pressed shape's colours: on it stands the title of that part of the page Properties. */
const LOOK = PART_TITLE.colours
const look = () => held().find((word) => word.textContent === LOOK)!
/** The names of the fields under an element, as the kit's fields say them. */
const fields = (within: Element) => [...within.querySelectorAll('.k-field__label')].map((label) => label.textContent)
const press = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
/** Which of the two stands: the bar over the selection, the words on the line. */
const stands = () => [bar() !== null, holder() !== null]
const BAR = [true, false]
const WORDS = [false, true]
const draw = () =>
  act(() =>
    page.root.render(
      <>
        <SelectionToolbar />
        <ToolLine />
      </>,
    ),
  )

beforeEach(() => {
  localStorage.clear()
  resetApp(drawing())
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null, exporting: false, gesture: null, editing: null, diagramTransition: null, toasts: [] })
  startShell('lean')
  folderHasCome()
  page = placeInPage()
})

afterEach(() => {
  takeOutOfPage(page)
  startShell(null)
  asWhereNoFolderCame()
  useUI.setState({ dialog: null, gesture: null, editing: null, diagramTransition: null, tool: 'select', toasts: [] })
  vi.restoreAllMocks()
})

describe('the words of what is pressed and the bar over the selection, in the simple UI', () => {
  it('the bar over one pressed shape is not mounted while the line holds its tools; with classic bars here, after a fault of the words, for a connector and in the classic UI it stands as it stood (a guard)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    draw()
    expect(stands()).toEqual([false, false])
    select(ONE)
    expect(stands()).toEqual(WORDS)
    // Never both: with the place's classic bars the bar is back and the words are gone; in the next place the words stand.
    act(() => setClassicBars('build', true))
    expect(stands()).toEqual(BAR)
    act(() => useUI.setState({ factoryView: 'observe' }))
    expect(stands()).toEqual(WORDS)
    act(() => useUI.setState({ factoryView: 'build' }))
    act(() => setClassicBars('build', false))
    expect(stands()).toEqual(WORDS)
    // A connector, two shapes and a shape with a connector keep the bar.
    for (const selection of [{ nodeIds: [], edgeIds: ['ab'] }, { nodeIds: ['a', 'b'], edgeIds: [] }, { nodeIds: ['a'], edgeIds: ['ab'] }]) {
      select(selection)
      expect(stands(), JSON.stringify(selection)).toEqual(BAR)
    }
    select(ONE)
    expect(stands()).toEqual(WORDS)
    // After a fault of the words the bar is back, until the interface is chosen anew.
    act(() => pressedWordsFailed())
    expect(stands()).toEqual(BAR)
    // In the classic UI the bar stands for one shape as for the rest.
    act(() => chooseShell('full'))
    expect(stands()).toEqual(BAR)
    act(() => chooseShell('lean'))
    expect(stands()).toEqual(WORDS)
  })

  it('the words rest under a dialog of the store and while a diagram is on its way: no press reaches one; through a drag, a typed name and another tool in the hand they stand and are live', () => {
    draw()
    select(ONE)
    /** The holder rests by the browser's own `inert`: no press of the pointer, no key and no screen reader reaches what is inside. */
    const rests = () => holder()?.hasAttribute('inert')
    expect(rests()).toBe(false)
    for (const dialog of ['connectTo', 'turnInto', 'palette'] as const) {
      act(() => useUI.setState({ dialog }))
      expect(rests(), dialog).toBe(true)
    }
    act(() => useUI.setState({ dialog: null }))
    expect(rests()).toBe(false)
    for (const diagramTransition of ['entering', 'leaving'] as const) {
      act(() => useUI.setState({ diagramTransition }))
      expect(rests(), diagramTransition).toBe(true)
    }
    act(() => useUI.setState({ diagramTransition: null }))
    // Where the bar over a selection leaves, the words stand, and take a press.
    const through = [{ gesture: 'move' }, { gesture: null, editing: { type: 'node', id: 'a' } }, { editing: null, tool: 'connect' }, { tool: 'hand' }] as const
    for (const state of through) {
      act(() => useUI.setState(state))
      expect([stands(), rests()], JSON.stringify(state)).toEqual([WORDS, false])
    }
  })

  it('What it does stands after Rename, before Look and Delete, for a pressed shape that has rows of a run, and says nothing more at a rest of the pointer; a press opens the rows of the pressed shape above the line; the panel closes when another thing is pressed, and under a dialog of the store the word rests with the group', () => {
    /** In place of the Build view's fields: which shapes the registry handed it, drawing by drawing. */
    const handed: Array<readonly ID[]> = []
    const takeBack = registerInspectorSections({
      Shape: ({ nodeIds }) => {
        handed.push(nodeIds)
        return <input aria-label="At once" />
      },
    })
    draw()
    select(ONE)
    const does = () => held()[1]
    expect(held().map((word) => word.textContent)).toEqual([getCommand('edit.text')!.title, WHAT_IT_DOES, LOOK, getCommand('edit.delete')!.title, MORE])
    expect([does().getAttribute('title'), does().getAttribute('aria-expanded')]).toEqual([null, 'false'])
    press(does())
    expect([panel()?.getAttribute('aria-label'), panel()?.querySelector('input') !== null, handed.at(-1)]).toEqual([WHAT_IT_DOES, true, ['a']])
    // Another shape is pressed: the panel of the first is gone, and the word stands closed for the second.
    select({ nodeIds: ['b'], edgeIds: [] })
    expect([panel(), does().getAttribute('aria-expanded')]).toEqual([null, 'false'])
    press(does())
    expect(handed.at(-1)).toEqual(['b'])
    // Under a dialog the word rests with the others: one attribute of their holder takes every press and key off them.
    act(() => useUI.setState({ dialog: 'palette' }))
    expect([holder()!.hasAttribute('inert'), holder()!.contains(does())]).toEqual([true, true])
    // On a plain diagram, and where a run is read, the line holds no such word.
    act(() => useUI.setState({ dialog: null, appMode: 'basic' }))
    expect(held().map((word) => word.textContent)).not.toContain(WHAT_IT_DOES)
    act(() => useUI.setState({ appMode: 'factory', factoryView: 'observe' }))
    expect(held().map((word) => word.textContent)).toEqual([MORE])
    takeBack()
  })

  it('the word follows the drawing: a pressed shape that is set to take no part in a run loses it, and its open panel with it; let take part again, it has the word back, closed (a guard)', () => {
    const takeBack = registerInspectorSections({ Shape: () => <input aria-label="At once" /> })
    draw()
    select(ONE)
    const said = () => held().map((word) => word.textContent)
    press(held()[1])
    expect([said().includes(WHAT_IT_DOES), panel() !== null]).toEqual([true, true])
    act(() => useDoc.getState().updateNode('a', { factory: { role: 'none' } }))
    expect([said(), panel()]).toEqual([[getCommand('edit.text')!.title, LOOK, getCommand('edit.delete')!.title, MORE], null])
    act(() => useDoc.getState().updateNode('a', { factory: { role: 'work' } }))
    expect([said().includes(WHAT_IT_DOES), panel()]).toEqual([true, null])
    takeBack()
  })

  it('Look stands before Delete for a pressed shape and says at a rest what its panel holds; a press opens the part of the shape’s colours by the house’s one way: the fields that the page Properties shows under that title and nothing beside them, the keyboard in the first; a choice takes at once and the panel stays; a text shows no Fill', () => {
    // A page without layout: a control that is in the page counts as one that the keyboard can stand in.
    countWhatIsInThePageAsOnScreen()
    draw()
    select(ONE)
    expect(held().map((word) => word.textContent)).toEqual([getCommand('edit.text')!.title, WHAT_IT_DOES, LOOK, getCommand('edit.delete')!.title, MORE])
    expect([look().title, look().getAttribute('aria-expanded'), look().classList.contains('lean-pressed__opens')]).toEqual([LOOK_HOLDS, 'false', true])
    press(look())
    expect([panel()!.getAttribute('aria-label'), look().getAttribute('aria-expanded')]).toEqual([LOOK, 'true'])
    // The part as the list of a shape's parts mounts it for a view, in the frame of a view of the parts that is not the page.
    const part = () => panel()!.querySelector<HTMLElement>(`[data-part="${PART.colours}"]`)!
    expect([panel()!.textContent, part().parentElement!.className]).toEqual([part().textContent, 'lean-part__body insp-parts'])
    expect([...panel()!.querySelectorAll('button, input, select, textarea, label, [tabindex="0"]')].filter((control) => !part().contains(control))).toEqual([])
    // Field for field what the house's one mount of that part draws for the same shape.
    const house = placeInPage()
    const shape = (id: ID) => ({ nodes: [useDoc.getState().doc.nodes[id]], ids: [id], factory: true, together: false })
    act(() => house.root.render(<PartBody part={PART.colours} selection={shape('a')} />))
    expect(fields(part())).toEqual(fields(house.host))
    expect(fields(part()).slice(0, 2)).toEqual(['Fill', 'Border'])
    // The keyboard is in the first field of the part.
    expect([part().contains(document.activeElement), document.activeElement?.closest('.k-field')?.querySelector('.k-field__label')?.textContent]).toEqual([true, 'Fill'])
    // A choice takes at once, and the panel stays for the next.
    const bold = () => useDoc.getState().doc.nodes.a.style.bold
    const was = bold()
    press(part().querySelector('button[aria-label^="Bold"]')!)
    expect([bold(), panel() !== null]).toEqual([!was, true])
    // A text has no body to fill: the part itself leaves the field out, in the panel as in the page.
    select({ nodeIds: ['words'], edgeIds: [] })
    expect(panel()).toBeNull()
    press(look())
    act(() => house.root.render(<PartBody part={PART.colours} selection={shape('words')} />))
    expect([fields(part()).includes('Fill'), fields(part())]).toEqual([false, fields(house.host)])
    takeOutOfPage(house)
  })

  it('opening one panel closes the other: What it does and Look are never open at once, opened by a press or by the command (a guard)', () => {
    const takeBack = registerInspectorSections({ Shape: () => <input aria-label="At once" /> })
    draw()
    select(ONE)
    const does = () => held()[1]
    press(does())
    expect(panels()).toEqual([WHAT_IT_DOES])
    press(look())
    expect([panels(), does().getAttribute('aria-expanded'), look().getAttribute('aria-expanded')]).toEqual([[LOOK], 'false', 'true'])
    press(does())
    expect([panels(), does().getAttribute('aria-expanded'), look().getAttribute('aria-expanded')]).toEqual([[WHAT_IT_DOES], 'true', 'false'])
    // The command opens the colours over the open rows of a run.
    act(() => void runCommand(CHOOSER))
    expect(panels()).toEqual([LOOK])
    // A press on the open word closes its own panel and opens no other.
    press(look())
    expect(panels()).toEqual([])
    takeBack()
  })

  it('while the words stand, Background and text colours... can run: it opens Look, the keyboard in the panel, where the line holds that word, and the page Properties where a run is read; it never says that a bar is hidden', () => {
    draw()
    const room = () => [useUI.getState().sidePanel, useUI.getState().panels.inspector]
    const pageAway = () => act(() => useUI.setState({ sidePanel: 'agent', panels: { ...useUI.getState().panels, inspector: false } }))
    const canRun = () => isEnabled(getCommand(CHOOSER)!)
    // A command that can run says no reason: for as long as the words stand the door of the chooser is theirs.
    const places = [
      { place: { appMode: 'factory', factoryView: 'build' }, opens: [[LOOK], ['agent', false]] },
      { place: { appMode: 'factory', factoryView: 'observe' }, opens: [[], ['design', true]] },
      { place: { appMode: 'basic', factoryView: 'build' }, opens: [[LOOK], ['agent', false]] },
    ] as const
    for (const { place, opens } of places) {
      act(() => useUI.setState(place))
      select(ONE)
      expect([stands(), canRun()], JSON.stringify(place)).toEqual([WORDS, true])
      pageAway()
      act(() => void runCommand(CHOOSER))
      expect([panels(), room()], JSON.stringify(place)).toEqual(opens)
      expect(panel() === null || panel()!.contains(document.activeElement), JSON.stringify(place)).toBe(true)
      // As the words leave, their door goes with them, and the panel that it opened.
      select(NOTHING)
      expect([stands(), canRun(), panels()], JSON.stringify(place)).toEqual([[false, false], false, []])
    }
  })
})
