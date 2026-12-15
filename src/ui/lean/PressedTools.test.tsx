// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import { commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { LINE_LOOK_HOLDS, LOOK_HOLDS, MORE, moreOf, WHAT_IT_DOES, WHAT_IT_IS } from '../../factory/words/leanLines'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, ID, Selection } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { chooseShell, startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { BREAKPOINT } from '../breakpoints/ids'
import { layRewording, setClassicBars } from '../chrome/leanPlace'
import { asWhereNoFolderCame, folderHasCome, pressedWordsFailed } from '../chrome/leanStands'
import { registerInspectorSections } from '../factory/slots'
import { ConnectorPartBody } from '../inspector/ConnectorPartBody'
import { CONNECTOR_PART } from '../inspector/connectorParts'
import { PartBody } from '../inspector/PartBody'
import { PART, PART_TITLE } from '../inspector/partNames'
import { PUT_IN } from '../putIn/commands'
import { usePutIn } from '../putIn/store'
import { SelectionToolbar } from '../SelectionToolbar'
import { CHOOSER } from '../shapeColours/commands'
import { NOTHING_WRITTEN } from '../shapeColours/words'
import { startSimpleWords } from './simpleWords'
import { ToolLine } from './ToolLine'

/*
 * The words of what is pressed (./PressedTools.tsx) beside the bar over the selection, in a page without
 * layout: where both stand for what is pressed and where the bar stands alone, when the bar is away, when the
 * words rest, and the door that the words lay for
 * “Background and text colours…”; and the two words that open a part of what the pressed shape has, its rows of
 * a run and its colours, in their places among the others, one panel open at the most; and the same of pressed
 * connectors, whose two words open a part of what a connector has. The stores, the app's commands, the real bar and the real tool line; the words themselves, their
 * order and what a press does are ./ToolLine.test.tsx's, the panel of a part ./PartWord.test.tsx's, and that no
 * press of a real pointer reaches a resting word is the browser cases' (e2e/lean-pressed.spec.ts).
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Two boxes and the connector between them; a text, which has no body to fill; a second connector, from the second box to the text; and a person, on which nothing is written. */
function drawing(): ArchDocument {
  const doc = createDocument('Pressed')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', label: 'Alpha' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', x: 300, label: 'Beta' })
  doc.nodes.words = createNode({ id: 'words', layerId, kind: 'text', x: 600, label: 'A title' })
  doc.nodes.who = createNode({ id: 'who', layerId, kind: 'person', x: 900, label: 'A person' })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  doc.edges.bw = createEdge({ id: 'bw', source: 'b', target: 'words' })
  return doc
}

const ONE: Selection = { nodeIds: ['a'], edgeIds: [] }
const NOTHING: Selection = { nodeIds: [], edgeIds: [] }
/** One connector alone, and both. */
const LINE: Selection = { nodeIds: [], edgeIds: ['ab'] }
const LINES: Selection = { nodeIds: [], edgeIds: ['ab', 'bw'] }
/** Two shapes; one shape with a connector; and two shapes with the connector between them. */
const TWO: Selection = { nodeIds: ['a', 'b'], edgeIds: [] }
const WITH_CONNECTOR: Selection = { nodeIds: ['a'], edgeIds: ['ab'] }
const MIX: Selection = { nodeIds: ['a', 'b'], edgeIds: ['ab'] }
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
/** What the words of what is pressed say, in their order. */
const said = () => held().map((word) => word.textContent)
/** The head of the list that “More” of what is pressed opens: the list is opened by a press, read, and put away by Esc. */
function headOfMore(): string | null | undefined {
  press(held().at(-1)!)
  const head = document.querySelector('.k-menu .k-menu__heading')?.textContent
  act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
  return head
}
/** The names of the fields under an element, as the kit's fields say them. */
const fields = (within: Element) => [...within.querySelectorAll('.k-field__label')].map((label) => label.textContent)
const press = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
/** Which of the two stands: the bar over the selection, the words on the line. */
const stands = () => [bar() !== null, holder() !== null]
const BAR = [true, false]
const WORDS = [false, true]
const BOTH = [true, true]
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
  // A page without layout: a list of the kit rolls its lit row into sight as it opens.
  Element.prototype.scrollIntoView = () => {}
  page = placeInPage()
})

afterEach(() => {
  takeOutOfPage(page)
  startShell(null)
  asWhereNoFolderCame()
  useUI.setState({ dialog: null, gesture: null, editing: null, diagramTransition: null, tool: 'select', toasts: [] })
  layRewording(null)
  usePutIn.setState({ menu: null })
  vi.restoreAllMocks()
})

describe('the words of what is pressed and the bar over the selection, in the simple UI', () => {
  it('in the simple UI the bar stands over what is pressed and the line holds its words beside it: one shape, two shapes, a shape with a connector, shapes with connectors and connectors alone; with advanced bars here and after a fault of the words the bar stands alone; in the advanced UI the bar stands and no word', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const EVERY = [ONE, TWO, WITH_CONNECTOR, MIX, LINE, LINES]
    /** Which of the two stands for each of them, pressed one after the other. */
    const forEach = () =>
      EVERY.map((selection) => {
        select(selection)
        return stands()
      })
    const each = (which: boolean[]) => EVERY.map(() => which)
    draw()
    expect(stands()).toEqual([false, false])
    expect(forEach()).toEqual(each(BOTH))
    // With the place's advanced bars the words are gone and the bar stands alone; in the next place the words stand beside it.
    act(() => setClassicBars('build', true))
    expect(forEach()).toEqual(each(BAR))
    act(() => useUI.setState({ factoryView: 'observe' }))
    expect(forEach()).toEqual(each(BOTH))
    act(() => useUI.setState({ factoryView: 'build' }))
    act(() => setClassicBars('build', false))
    expect(forEach()).toEqual(each(BOTH))
    // After a fault of the words the bar stands alone, until the interface is chosen anew.
    act(() => pressedWordsFailed())
    expect(forEach()).toEqual(each(BAR))
    // In the advanced UI the bar stands for each, and no word.
    act(() => chooseShell('full'))
    expect(forEach()).toEqual(each(BAR))
    act(() => chooseShell('lean'))
    expect(forEach()).toEqual(each(BOTH))
  })

  it('in the simple UI the bar is away during a drag, while a name is typed, with another tool in the hand, while a diagram opens or folds back, during an export and with the interface hidden, and stands again after each; with nothing pressed no bar is in the page', () => {
    const AT_REST = { gesture: null, editing: null, tool: 'select', diagramTransition: null, exporting: false, showUI: true } as const
    const AWAY = [{ gesture: 'move' }, { editing: { type: 'node', id: 'a' } }, { tool: 'connect' }, { tool: 'hand' }, { diagramTransition: 'entering' }, { diagramTransition: 'leaving' }, { exporting: true }, { showUI: false }] as const
    draw()
    expect(bar()).toBeNull()
    for (const pressed of [ONE, TWO, LINE, MIX]) {
      select(pressed)
      for (const state of AWAY) {
        act(() => useUI.setState(state))
        expect(bar(), JSON.stringify([pressed, state])).toBeNull()
        act(() => useUI.setState(AT_REST))
        expect(bar(), JSON.stringify([pressed, state])).not.toBeNull()
      }
    }
    select(NOTHING)
    expect(stands()).toEqual([false, false])
  })

  it('Background and text colours... opens one thing, whichever of the bar and the words was drawn last: beside the words the panel of Look, during a drag too; with advanced bars here and after a fault of the words the chooser of the chip on the bar', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    countWhatIsInThePageAsOnScreen()
    const chooser = () => document.querySelector('[role="dialog"].shapecol')
    /** What the command opens: the panels above the line, and whether the chooser of the chip on the bar is open. */
    const opens = () => {
      act(() => void runCommand(CHOOSER))
      return [panels(), chooser() !== null]
    }
    draw()
    select(ONE)
    expect([stands(), opens()]).toEqual([BOTH, [[LOOK], false]])
    press(look())
    // The bar and its chip are drawn again after the words: the door is still the words'.
    act(() => useDoc.getState().updateNode('a', { label: 'Alpha, named again' }))
    expect([stands(), opens()]).toEqual([BOTH, [[LOOK], false]])
    press(look())
    // During a drag the bar is away and the words stand.
    act(() => useUI.setState({ gesture: 'move' }))
    expect([stands(), opens()]).toEqual([WORDS, [[LOOK], false]])
    press(look())
    act(() => useUI.setState({ gesture: null }))
    // Where the line holds no words the door is the chip's.
    act(() => setClassicBars('build', true))
    expect([stands(), opens()]).toEqual([BAR, [[], true]])
    act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    act(() => setClassicBars('build', false))
    expect([stands(), chooser(), opens()]).toEqual([BOTH, null, [[LOOK], false]])
    press(look())
    act(() => pressedWordsFailed())
    expect([stands(), opens()]).toEqual([BAR, [[], true]])
  })

  it('several shapes: Put in… leads, by its command’s own title, then What it does, Look, Delete and More; no Rename and no Add next; a press on Put in… runs its command, which opens its menu; the head of More says how many are pressed; on a plain diagram, where Put in… is no command, the words begin with Look; where a run is read the button of a breakpoint, by its command’s own title for them, and More', () => {
    draw()
    select(TWO)
    const title = (id: string) => getCommand(id)!.title
    expect(said()).toEqual([title(PUT_IN), WHAT_IT_DOES, LOOK, title('edit.delete'), MORE])
    expect(held()[0].dataset.command).toBe(PUT_IN)
    // Each of the two is for one shape: a name opens for one, and what goes with a shape is added to one.
    expect(said()).not.toContain(title('edit.text'))
    expect(holder()!.querySelector('[data-command="suggest.open"]')).toBeNull()
    // The word is its command and nothing else: a press opens the menu that the command opens.
    expect(usePutIn.getState().menu).toBeNull()
    press(held()[0])
    expect(usePutIn.getState().menu).not.toBeNull()
    expect(headOfMore()).toBe(moreOf('2 shapes'))
    // The word stands exactly where its command is: Basic has no such command, and the line no such word.
    act(() => useUI.setState({ appMode: 'basic' }))
    expect([getCommand(PUT_IN), said()]).toEqual([undefined, [LOOK, title('edit.delete'), MORE]])
    act(() => useUI.setState({ appMode: 'factory', factoryView: 'observe' }))
    expect([getCommand(PUT_IN) !== undefined, said()]).toEqual([true, [title(BREAKPOINT), MORE]])
  })

  it('Look of several shapes opens the part of their colours for all of them: a choice takes for each at once and the panel stays; What it does is handed every pressed shape; one of them pressed alone closes the panel', () => {
    countWhatIsInThePageAsOnScreen()
    /** In place of the Build view's fields: which shapes the registry handed it, drawing by drawing. */
    const handed: Array<readonly ID[]> = []
    const takeBack = registerInspectorSections({
      Shape: ({ nodeIds }) => {
        handed.push(nodeIds)
        return <input aria-label="At once" />
      },
    })
    draw()
    select(TWO)
    press(look())
    expect(panels()).toEqual([LOOK])
    const bold = () => ['a', 'b'].map((id) => useDoc.getState().doc.nodes[id].style.bold)
    const was = bold()
    press(panel()!.querySelector(`[data-part="${PART.colours}"] button[aria-label^="Bold"]`)!)
    expect([bold(), panel() !== null]).toEqual([was.map((one) => !one), true])
    press(held()[1])
    expect([panels(), handed.at(-1)]).toEqual([[WHAT_IT_DOES], ['a', 'b']])
    select(ONE)
    expect(panel()).toBeNull()
    takeBack()
  })

  it('shapes with connectors: Put in… from two shapes on, Delete and More, and no word that opens a part; one shape with a connector: Delete and More; the head of More counts both; Background and text colours… opens the page Properties; on a plain diagram Delete and More', () => {
    draw()
    const title = (id: string) => getCommand(id)!.title
    select(MIX)
    expect([stands(), said()]).toEqual([BOTH, [title(PUT_IN), title('edit.delete'), MORE]])
    expect(headOfMore()).toBe(moreOf('2 shapes and 1 connector'))
    select(WITH_CONNECTOR)
    expect([stands(), said()]).toEqual([BOTH, [title('edit.delete'), MORE]])
    expect(headOfMore()).toBe(moreOf('1 shape and 1 connector'))
    expect(holder()!.querySelector('.lean-pressed__opens')).toBeNull()
    // The line holds no Look for them: the command of the colours opens the page Properties, as where a run is read.
    act(() => useUI.setState({ sidePanel: 'agent', panels: { ...useUI.getState().panels, inspector: false } }))
    act(() => void runCommand(CHOOSER))
    expect([panels(), useUI.getState().sidePanel, useUI.getState().panels.inspector]).toEqual([[], 'design', true])
    act(() => useUI.setState({ appMode: 'basic' }))
    select(MIX)
    expect(said()).toEqual([title('edit.delete'), MORE])
  })

  it('the sentence of a shape with nothing written on it names Look in the simple UI, to the letter; with classic bars here, where the bar and its chip stand, and in the classic UI it is as written (a guard)', () => {
    const WHITE = 'style.text.white'
    startSimpleWords()
    draw()
    select({ nodeIds: ['who'], edgeIds: [] })
    expect([isEnabled(getCommand(WHITE)!), said().includes(LOOK)]).toEqual([false, true])
    expect(commandUnavailable(WHITE)).toBe('Nothing is written on this shape. Its name stands under it: “Look” colours it.')
    act(() => setClassicBars('build', true))
    expect(commandUnavailable(WHITE)).toBe(NOTHING_WRITTEN)
    act(() => setClassicBars('build', false))
    act(() => chooseShell('full'))
    expect([commandUnavailable(WHITE), NOTHING_WRITTEN]).toEqual([NOTHING_WRITTEN, 'Nothing is written on this shape. Its name stands under it: the chip on the bar colours it.'])
  })

  it('the bar over connectors stands beside their words on the line: What it is, Look, Delete and More in Build, for one and for several; on a plain diagram no What it is; where a run is read More alone; with advanced bars here the words leave and the bar stands alone; no Rename stands over a connector, and Background and text colours... rests', () => {
    draw()
    const remove = getCommand('edit.delete')!.title
    for (const connectors of [LINE, LINES]) {
      select(connectors)
      expect([stands(), said()], JSON.stringify(connectors)).toEqual([BOTH, [WHAT_IT_IS, LOOK, remove, MORE]])
    }
    expect(said()).not.toContain(getCommand('edit.text')!.title)
    // The chooser of a shape's colours has no door over a connector: the command rests, as in the advanced UI, where the bar over one has no chip.
    expect(isEnabled(getCommand(CHOOSER)!)).toBe(false)
    // With the place's advanced bars the words are gone and the bar stands alone.
    act(() => setClassicBars('build', true))
    expect(stands()).toEqual(BAR)
    act(() => setClassicBars('build', false))
    expect(stands()).toEqual(BOTH)
    // A plain diagram has nothing of a run; where a run is read no word that changes the drawing stands.
    act(() => useUI.setState({ appMode: 'basic' }))
    expect([stands(), said()]).toEqual([BOTH, [LOOK, remove, MORE]])
    act(() => useUI.setState({ appMode: 'factory', factoryView: 'observe' }))
    expect([stands(), said()]).toEqual([BOTH, [MORE]])
    act(() => useUI.setState({ factoryView: 'build' }))
    // In the advanced UI the bar stands over a connector as it stood, and no word.
    act(() => chooseShell('full'))
    expect(stands()).toEqual(BAR)
    act(() => chooseShell('lean'))
    expect(stands()).toEqual(BOTH)
  })

  it('the head of More names what is pressed: a shape by its name; one connector by the two shapes it joins, or by the first line of its own words; several connectors by their number', () => {
    draw()
    select(ONE)
    expect(headOfMore()).toBe(moreOf('Alpha'))
    select(LINE)
    expect(headOfMore()).toBe(moreOf('Alpha to Beta'))
    act(() => useDoc.getState().updateEdge('ab', { label: 'hands over\nthe draft' }))
    expect(headOfMore()).toBe(moreOf('hands over'))
    select(LINES)
    expect(headOfMore()).toBe(moreOf('2 connectors'))
  })

  it('What it is says nothing more at a rest of the pointer and opens the rows of a run of the pressed connectors above the line; Look says what its panel holds and opens the part of a connector’s line by the house’s one way: the fields that the page Properties shows and nothing beside them, the keyboard in the first; a choice takes at once and the panel stays; one panel at the most; another connector pressed closes it', () => {
    countWhatIsInThePageAsOnScreen()
    /** In place of the Build view's fields of connectors: which connectors the registry handed it, drawing by drawing. */
    const handed: Array<readonly ID[]> = []
    const takeBack = registerInspectorSections({
      Connector: ({ edgeIds }) => {
        handed.push(edgeIds)
        return <input aria-label="This is" />
      },
    })
    draw()
    select(LINE)
    const is = () => held()[0]
    expect([is().textContent, is().getAttribute('title'), is().getAttribute('aria-expanded'), is().classList.contains('lean-pressed__opens')]).toEqual([WHAT_IT_IS, null, 'false', true])
    press(is())
    expect([panels(), panel()!.querySelector(`[data-part="${CONNECTOR_PART.run}"] input`) === document.activeElement, handed.at(-1)]).toEqual([[WHAT_IT_IS], true, ['ab']])
    // Look closes it and opens the connector's line, as the list of a connector's parts mounts it for a view that is not the page.
    expect([look().title, look().getAttribute('aria-expanded')]).toEqual([LINE_LOOK_HOLDS, 'false'])
    press(look())
    expect([panels(), is().getAttribute('aria-expanded'), look().getAttribute('aria-expanded')]).toEqual([[LOOK], 'false', 'true'])
    const part = () => panel()!.querySelector<HTMLElement>(`[data-part="${CONNECTOR_PART.line}"]`)!
    expect([panel()!.textContent, part().parentElement!.className]).toEqual([part().textContent, 'lean-part__body insp-parts'])
    expect([...panel()!.querySelectorAll('button, input, select, textarea, label, [tabindex="0"]')].filter((control) => !part().contains(control))).toEqual([])
    // Field for field what the house's one mount of that part draws for the same connector; the keyboard is in the first.
    const house = placeInPage()
    const connectors = (...ids: ID[]) => ({ edges: ids.map((id) => useDoc.getState().doc.edges[id]), ids, factory: true, together: false })
    act(() => house.root.render(<ConnectorPartBody part={CONNECTOR_PART.line} selection={connectors('ab')} />))
    expect(fields(part())).toEqual(fields(house.host))
    expect([fields(part())[0], document.activeElement?.closest('.k-field')?.querySelector('.k-field__label')?.textContent]).toEqual(['Path', 'Path'])
    takeOutOfPage(house)
    // A choice takes at once, and the panel stays for the next: the dashes.
    const dash = () => useDoc.getState().doc.edges.ab.style.dash
    const was = dash()
    const [, dashes] = part().querySelectorAll('[role="radiogroup"]')
    press(dashes.querySelector('[role="radio"][aria-checked="false"]')!)
    expect([dash() === was, panel() !== null]).toEqual([false, true])
    // Another connector is pressed: the panel of the first is gone, and the words stand closed for the second; several are handed together.
    select({ nodeIds: [], edgeIds: ['bw'] })
    expect([panel(), is().getAttribute('aria-expanded'), look().getAttribute('aria-expanded')]).toEqual([null, 'false', 'false'])
    select(LINES)
    press(is())
    expect([panels(), handed.at(-1)]).toEqual([[WHAT_IT_IS], ['ab', 'bw']])
    takeBack()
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
    expect(held().map((word) => word.textContent)).toEqual([getCommand(BREAKPOINT)!.title, MORE])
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

  it('What it needs stands before Look for a pressed slot, in Build and on a plain diagram, and says nothing more at a rest of the pointer; a press opens the part of that title above the line, as the house’s one way mounts it; a shape that is no slot has no such word', () => {
    countWhatIsInThePageAsOnScreen()
    draw()
    act(() => useDoc.getState().updateNodes(['a'], (node) => ({ factory: { ...node.factory, facts: { is: 'durable-store' } } })))
    select(ONE)
    const NEEDS = PART_TITLE.needs
    const needs = () => held().find((word) => word.textContent === NEEDS)!
    expect(said()).toEqual([getCommand('edit.text')!.title, WHAT_IT_DOES, NEEDS, LOOK, getCommand('edit.delete')!.title, MORE])
    expect([needs().getAttribute('title'), needs().getAttribute('aria-expanded'), needs().classList.contains('lean-pressed__opens')]).toEqual([null, 'false', true])
    press(needs())
    expect([panel()!.getAttribute('aria-label'), needs().getAttribute('aria-expanded')]).toEqual([NEEDS, 'true'])
    const part = () => panel()!.querySelector<HTMLElement>(`[data-part="${PART.needs}"]`)!
    expect([panel()!.textContent, part().parentElement!.className]).toEqual([part().textContent, 'lean-part__body insp-parts'])
    // Field for field what the house's one mount of that part draws for the same shape; the keyboard is in the part.
    const house = placeInPage()
    act(() => house.root.render(<PartBody part={PART.needs} selection={{ nodes: [useDoc.getState().doc.nodes.a], ids: ['a'], factory: true, together: false }} />))
    expect(fields(part())).toEqual(fields(house.host))
    expect(part().contains(document.activeElement)).toBe(true)
    takeOutOfPage(house)
    // On a plain diagram the word stands too; a shape that is no slot has none, there or in Build.
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(said()).toEqual([getCommand('edit.text')!.title, NEEDS, LOOK, getCommand('edit.delete')!.title, MORE])
    select({ nodeIds: ['b'], edgeIds: [] })
    expect(said()).not.toContain(NEEDS)
    act(() => useUI.setState({ appMode: 'factory' }))
    expect(said()).not.toContain(NEEDS)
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
      expect([stands(), canRun()], JSON.stringify(place)).toEqual([BOTH, true])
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
