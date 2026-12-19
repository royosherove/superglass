// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../../art'
import { registerAllCommands } from '../../commands/defs'
import { connectorsFrom, doc, node, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { commandHint } from '../../commands/meta'
import { PICK_ON_ITS_OWN_CHORD } from '../../commands/palette/pickLands'
import { FIND_A_COMMAND } from '../../commands/defs/help'
import { allCommands, formatChord, getCommand, keyWord, registerCommands, runCommand, setSingleKeysEnabled, shortcutLabel } from '../../commands/registry'
import { landsConnected, landsInTheMiddle, landsWhereThePointerIs, layerTakesNone, noShapeFound, SHAPE, SHAPE_FIELD, SHAPE_SAYS, SHAPE_SAYS_TYPED, shapeListKeys, SHAPES, typingCanFind, underFind } from '../../factory/words/leanLines'
import { SHIPPED_PACKS } from '../../model/defaults'
import { standInStage } from '../../scene/overlay/testing/fakeStage'
import { pointerIsOverStage } from '../../scene/pointerOver'
import { useDoc } from '../../store/docStore'
import { chooseShapeGrouping } from '../../store/shapeGrouping'
import { startShell } from '../../store/shellChoice'
import { chooseTypedLetters, resetTypedLetters } from '../../store/typedLetters'
import { useUI } from '../../store/uiStore'
import { PACKS_OFF_THE_BAR } from '../../testing/makerPacks'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { asWhereNoFolderCame, openShapes } from '../chrome/leanStands'
import { EXTEND_GUIDE } from '../extendGuide/guideCommand'
import { AWS_SECTION, awsForLibrary, awsListed, searchAws } from '../rail/aws'
import { BASIC_SHAPES, basicEntries, GENERAL_GROUPS } from '../rail/families'
import { forgetLastUsed } from '../rail/lastUsed'
import { RECENT_SECTION } from '../rail/library'
import { OWN_SHAPES } from '../rail/OwnShapesDoor'
import { CLOUD_AREA, heardAsDoor, makerAlone, OPENS } from '../rail/packGroups'
import { forgetRecentConcepts } from '../rail/recent'
import { OPEN_SETTINGS } from '../settings/commands'
import { TYPED_LETTERS_PART } from '../settings/TypedLettersPart'
import { SETTINGS } from '../settings/words'
import { ShapeList } from './ShapeList'
import { oneLetterTakenBack } from './lettersSaid'
import { familiesOf, namesOf, stripOf, typedKinds } from './shapeRows'

/*
 * “Shape…” of the simple UI's (UI-v2's) tool line and the list of shapes it opens, in a page without layout. The
 * stores and the registry are the app's own; the document is the tests' sample: "Client", "Route" and "Store"
 * on the layer "Base", which is in hand; nothing was used before. Where the list stands in the window is the browser cases'
 * (e2e/lean-build.spec.ts).
 */

// The sentence that is said once has rows of its own (./lettersSaid.test.ts): here the list is held to when it tells.
vi.mock('./lettersSaid', () => ({ oneLetterTakenBack: vi.fn() }))
vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The registry's command of AWS's door, which stands under the list's names. */
const AWS_DOOR = 'insert.aws'
let page: { host: HTMLDivElement; root: Root }
const button = () => page.host.querySelector<HTMLButtonElement>('button')!
const list = () => document.querySelector<HTMLElement>('.lean-shapes')
const field = () => list()!.querySelector<HTMLInputElement>('input')!
const rows = () => [...(list()?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])]
const rowIds = () => rows().map((row) => row.getAttribute('data-command'))
const lit = () => rows().findIndex((row) => row.getAttribute('aria-selected') === 'true')
const lands = () => list()?.querySelector('.lean-shapes__lands')?.textContent
const press = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const key = (name: string, held: KeyboardEventInit = {}) => act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...held })))
const shapes = (): number => Object.keys(doc().nodes).length
/** Where typing is made to find a shape, as the list says it: the dialog's name and key, and the heading of its part. */
const whereTypingFinds = (): string => typingCanFind(SETTINGS, shortcutLabel(OPEN_SETTINGS), TYPED_LETTERS_PART.title)
const draw = () => act(() => page.root.render(<ShapeList />))
/** What the page hears of a pointer: its press goes down on an element, and the window hears it move and end. */
const pointer = (type: string, pointerType = 'mouse', x = 0, y = 0) => Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }), { pointerId: 1, pointerType })
const down = (on: Element, pointerType?: string) => act(() => void on.dispatchEvent(pointer('pointerdown', pointerType)))
const hears = (type: 'pointermove' | 'pointerup', x: number, y: number) => act(() => void window.dispatchEvent(pointer(type, 'mouse', x, y)))

/** Letters typed into the list's field, as a keyboard types them. */
function type(text: string): void {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setValue?.call(field(), text)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeAll(() => {
  // A press captures no pointer in a page without layout: a row that asks is told so.
  Element.prototype.hasPointerCapture = () => false
})

beforeEach(() => {
  localStorage.clear()
  // As in a browser that never chose: the list names the packs. The rows of the families choose by category themselves.
  chooseShapeGrouping('pack')
  resetApp()
  registerAllCommands()
  forgetRecentConcepts()
  forgetLastUsed()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null })
  startShell('lean')
  page = placeInPage()
})

afterEach(() => {
  vi.restoreAllMocks()
  takeOutOfPage(page)
  resetTypedLetters()
  setSingleKeysEnabled(true)
  startShell(null)
  asWhereNoFolderCame()
})

describe('“Shape…” and the list of shapes it opens', () => {
  it('is the kit’s framed button with its word and no key printed on it; at a rest it says what a press does; a press opens the kit’s panel under the list’s name with the keyboard in its field, which says what to type; the line under it says that a kind lands in the middle of what is in sight, and the list says its keys', () => {
    draw()
    expect(button().className).toMatch(/\bk-btn\b.*\bk-btn--default\b/)
    expect([button().querySelector('.k-btn__label')?.textContent, button().querySelector('kbd'), button().title, list()]).toEqual([SHAPE, null, SHAPE_SAYS_TYPED, null])
    press(button())
    expect([list()?.getAttribute('role'), list()?.getAttribute('aria-label'), button().getAttribute('aria-expanded')]).toEqual(['dialog', SHAPES, 'true'])
    expect([document.activeElement === field(), field().placeholder, field().getAttribute('aria-label')]).toEqual([true, SHAPE_FIELD, SHAPE_FIELD])
    expect([lands(), list()!.querySelector('[data-status-hint]')?.getAttribute('data-status-hint')]).toEqual([landsInTheMiddle(keyWord('Enter')), shapeListKeys(keyWord('Enter'))])
    expect(useUI.getState().dialog, 'the list of commands is not opened').toBeNull()
  })

  it('turns the line under its field when the pointer comes onto the drawing and when it leaves it, with no key pressed', () => {
    draw()
    press(button())
    expect(lands()).toBe(landsInTheMiddle(keyWord('Enter')))
    standInStage()
    act(() => pointerIsOverStage(true))
    expect(lands()).toBe(landsWhereThePointerIs(keyWord('Enter')))
    act(() => pointerIsOverStage(false))
    expect(lands()).toBe(landsInTheMiddle(keyWord('Enter')))
  })

  it('is lit while a kind of shape is in the hand, by whatever road it came there, and not while a text is in the hand or the hand is empty', () => {
    draw()
    expect(button().getAttribute('aria-pressed')).toBe('false')
    act(() => void runCommand('insert.concept.agent'))
    expect([ui().tool, button().getAttribute('aria-pressed')]).toEqual(['place', 'true'])
    act(() => void runCommand('insert.text'))
    expect([ui().tool, button().getAttribute('aria-pressed')]).toEqual(['place', 'false'])
    act(() => void runCommand('tool.select'))
    expect(button().getAttribute('aria-pressed')).toBe('false')
  })

  it('shows under typed letters the kinds that the list of commands gives for them, in its order, each keyed by its command, the first lit; the arrows move the light and stop at the first and the last row, and the field names the lit row to a screen reader', () => {
    draw()
    press(button())
    type('agent')
    const wanted = typedKinds(allCommands(), 'agent').map((row) => row.command.id)
    expect(wanted[0]).toBe('insert.concept.agent')
    expect([rowIds(), lit()]).toEqual([wanted, 0])
    expect(rows()[0].querySelector('.lean-shapes__name')?.textContent).toBe('AI agent')
    key('ArrowUp')
    expect(lit()).toBe(0)
    key('ArrowDown')
    key('ArrowDown')
    expect([lit(), field().getAttribute('aria-activedescendant')]).toEqual([2, rows()[2].id])
    for (let n = 0; n < wanted.length + 3; n++) key('ArrowDown')
    expect(lit()).toBe(wanted.length - 1)
    type('agent l')
    expect(lit(), 'new letters light the first row again').toBe(0)
    expect(document.activeElement).toBe(field())
  })

  it('lands the lit kind at Return: the list closes, the keyboard is not left on the button, and the kind stands on the drawing, selected, with its name open; a press on another row lands that row’s kind', () => {
    draw()
    press(button())
    type('agent')
    const before = shapes()
    key('Enter')
    const [added] = ui().selection.nodeIds
    expect([list(), document.activeElement === button(), shapes(), node(added).concept, ui().editing, ui().tool]).toEqual([null, false, before + 1, 'agent', { type: 'node', id: added }, 'select'])
    act(() => useUI.setState({ editing: null }))
    press(button())
    type('agent')
    const second = rows()[1]
    const kind = second.getAttribute('data-command')!.replace('insert.concept.', '')
    press(second)
    expect([list(), shapes(), node(ui().selection.nodeIds[0]).concept]).toEqual([null, before + 2, kind])
  })

  it('leaves the keys of the field to an input method while it puts a word together: Return accepts a candidate and an arrow walks the candidates, so neither is cancelled, the list stays open, the light stays, no shape lands, no name opens and nothing is in the hand; the next plain Return lands the lit kind with its name open', () => {
    draw()
    press(button())
    type('agent')
    const before = shapes()
    /** A key of an input method at the field: whether the list cancelled it. */
    const cancelled = (name: string, composing: KeyboardEventInit): boolean => {
      const pressed = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...composing })
      act(() => void field().dispatchEvent(pressed))
      return pressed.defaultPrevented
    }
    // A browser says that the key composes; Safari marks the key that ends a composition with key code 229 instead.
    for (const composing of [{ isComposing: true }, { keyCode: 229 }]) {
      expect([cancelled('Enter', composing), cancelled('ArrowDown', composing)]).toEqual([false, false])
      expect([list() !== null, lit(), shapes(), ui().editing, ui().tool]).toEqual([true, 0, before, null, 'select'])
    }
    key('Enter')
    const [added] = ui().selection.nodeIds
    expect([list(), shapes(), node(added).concept, ui().editing]).toEqual([null, before + 1, 'agent', { type: 'node', id: added }])
  })

  it('says under the field, before the press, which of the two it will be: at the right of the one selected shape, connected to it, by that shape’s name; and in the middle again once the light is on a zone', () => {
    act(() => select(['c']))
    draw()
    press(button())
    expect(lands()).toBe(landsConnected('Store', formatChord(PICK_ON_ITS_OWN_CHORD), keyWord('Enter')))
    type('zone')
    const zone = rows().findIndex((row) => row.getAttribute('data-command') === 'insert.zone')
    expect(zone).toBeGreaterThanOrEqual(0)
    act(() => void rows()[zone].dispatchEvent(new MouseEvent('mousemove', { bubbles: true })))
    expect([lit(), lands()]).toEqual([zone, landsInTheMiddle(keyWord('Enter'))])
  })

  it('lands the lit kind on its own at Return with Option held while a shape is selected: the list closes, no connector is made, the shape that was selected is let go, and the kind stands selected with its name open and nothing in the hand; Return alone connects the next one from the selected shape', () => {
    act(() => select(['c']))
    draw()
    press(button())
    type('agent')
    const before = { shapes: shapes(), connectors: Object.keys(doc().edges).length }
    key('Enter', { altKey: true })
    const [alone] = ui().selection.nodeIds
    expect([list(), ui().selection.nodeIds, shapes(), Object.keys(doc().edges).length, node(alone).concept, ui().editing, ui().tool, ui().placing]).toEqual([null, [alone], before.shapes + 1, before.connectors, 'agent', { type: 'node', id: alone }, 'select', null])
    act(() => useUI.setState({ editing: null }))
    act(() => select(['c']))
    press(button())
    type('agent')
    key('Enter')
    const [joined] = ui().selection.nodeIds
    expect([shapes(), connectorsFrom('c', joined).length, Object.keys(doc().edges).length]).toEqual([before.shapes + 2, 1, before.connectors + 1])
  })

  it('says why nothing can land while the layer in hand is hidden; Return then lands nothing, leaves nothing in the hand, and the house says its sentence', () => {
    act(() => useDoc.getState().apply((draft) => void (draft.layers.find((layer) => layer.id === ui().activeLayerId)!.visible = false)))
    draw()
    press(button())
    type('agent')
    expect(lands()).toBe(layerTakesNone('Base', 'hidden'))
    const before = shapes()
    key('Enter')
    expect([shapes(), ui().tool, ui().placing, list()]).toEqual([before, 'select', null, null])
    expect(toasts().at(-1)).toMatch(/^Base is hidden\./)
  })

  it('says that no shape is found where the letters fit none, with the letters, three words to try and AWS’s door by its name; with nothing typed and where a kind fits it says nothing; the sentence has the room of the strip, which has no lit kind to say', () => {
    draw()
    press(button())
    const none = () => list()!.querySelector('.lean-shapes__none')?.textContent
    const strips = () => list()!.querySelectorAll('.lean-shapes__strip').length
    expect([none(), strips()], 'nothing typed').toEqual([undefined, 1])
    type('agent')
    expect([rows().length > 0, none(), strips()], 'a kind fits').toEqual([true, undefined, 1])
    type('  zzqx ')
    expect(strips()).toBe(0)
    expect([rows(), none()]).toEqual([[], `${noShapeFound('zzqx', getCommand(AWS_DOOR)!.title)} ${underFind(shortcutLabel(FIND_A_COMMAND))} ${whereTypingFinds()}`])
    expect(noShapeFound('zzqx', 'AWS services')).toBe('No shape is found by “zzqx”. Try “database”, “queue” or “agent”, or look in “AWS services”.')
  })

  it('says where no kind fits, in the place of the strip and outside the rows, that a person can add their own shapes, with one button that bears the title of the command that says how; a press closes the list and runs that command; where a kind fits there is no such line', () => {
    const ran: string[] = []
    act(() => registerCommands([{ ...getCommand(EXTEND_GUIDE)!, run: () => void ran.push(EXTEND_GUIDE) }]))
    draw()
    press(button())
    const door = () => list()!.querySelector<HTMLElement>('[data-own-shapes-door]')
    type('agent')
    expect([rows().length > 0, door()], 'a kind fits').toEqual([true, null])
    type('zzqx')
    expect([door()?.firstChild?.textContent, door()?.className, door()?.closest('[role="listbox"]'), door()?.previousElementSibling?.getAttribute('role')]).toEqual([OWN_SHAPES, 'own-shapes-door lean-shapes__own', null, 'listbox'])
    const buttons = [...list()!.querySelectorAll<HTMLButtonElement>('.lean-shapes__kinds button')]
    expect(buttons.map((one) => [one.textContent, one.parentElement])).toEqual([[getCommand(EXTEND_GUIDE)!.title, door()]])
    press(buttons[0]!)
    expect([ran, list()]).toEqual([[EXTEND_GUIDE], null])
  })

  it('says in the tip of “Shape…” and after the sentence of no shape that a typed word is the name of a shape only where a typed letter starts one, with the key that the registry prints for the list of commands, and ends with where typing is made to find a shape: the dialog by its name and its key, and the part by its heading; given the letters to the shortcuts, where letters find a shape and with single-key shortcuts off each says what it said before; in a place where a run is read each says what it says where a drawing is made; and both turn at once while the list is open', () => {
    draw()
    press(button())
    type('zzqx')
    const before = noShapeFound('zzqx', getCommand(AWS_DOOR)!.title)
    const typed = [SHAPE_SAYS_TYPED, `${before} ${underFind(shortcutLabel(FIND_A_COMMAND))} ${whereTypingFinds()}`]
    const says = () => [button().title, list()!.querySelector('.lean-shapes__none')?.textContent]
    expect([shortcutLabel(FIND_A_COMMAND), shortcutLabel(OPEN_SETTINGS)].map(Boolean), 'the list of commands and Settings have a key').toEqual([true, true])
    expect(whereTypingFinds()).toBe(`To make typing find shapes on the drawing instead, open Settings (${shortcutLabel(OPEN_SETTINGS)}), “Typing on the drawing”.`)
    expect(typingCanFind('Options', undefined, 'Keys')).toBe('To make typing find shapes on the drawing instead, open Options, “Keys”.')
    expect(says(), 'a letter starts a name').toEqual(typed)
    act(() => chooseTypedLetters('shortcuts'))
    expect(says(), 'the letters run shortcuts').toEqual([SHAPE_SAYS, before])
    act(() => chooseTypedLetters('find'))
    expect(says(), 'the letters find a shape').toEqual([SHAPE_SAYS, before])
    act(() => chooseTypedLetters('shape'))
    expect(says(), 'given back to the names').toEqual(typed)
    act(() => setSingleKeysEnabled(false))
    expect(says(), 'single-key shortcuts off').toEqual([SHAPE_SAYS, before])
    act(() => setSingleKeysEnabled(true))
    expect(says(), 'on again').toEqual(typed)
    act(() => useUI.setState({ factoryView: 'simulate' }))
    expect(says(), 'a run is read').toEqual(typed)
    act(() => useUI.setState({ factoryView: 'build' }))
    expect(says(), 'back where a drawing is made').toEqual(typed)
    // Where the registry prints no key for the list of commands (the command and its twin for a field have none), the button is named without brackets.
    act(() => registerCommands(allCommands().filter((command) => command.id === FIND_A_COMMAND || command.id.startsWith(`${FIND_A_COMMAND}.`)).map((command) => ({ ...command, keys: [] }))))
    expect(says()).toEqual([SHAPE_SAYS_TYPED, `${before} ${underFind(undefined)} ${whereTypingFinds()}`])
  })

  it('tells that one letter was taken back where Esc closes the list that one typed letter opened while its field holds that letter alone; it tells nothing for a first text of two letters, a field that was changed or emptied, a list that the button opened, or an Esc that an input method takes', () => {
    draw()
    const told = () => vi.mocked(oneLetterTakenBack).mock.calls.length
    const opened = (text: string) => act(() => void openShapes(text))
    opened('v')
    expect(field().value).toBe('v')
    key('Escape')
    expect([told(), list()], 'one letter, taken back').toEqual([1, null])
    opened('va')
    key('Escape')
    opened('v')
    type('va')
    key('Escape')
    opened('v')
    type('')
    key('Escape')
    press(button())
    type('v')
    key('Escape')
    expect([told(), list()], 'two letters, a changed field, an emptied field, the button').toEqual([1, null])
    opened('v')
    act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, cancelable: true })))
    expect([told(), list() !== null], 'an input method’s Esc').toEqual([1, true])
    // The field changed and then holding the one letter again: that letter is taken back.
    type('va')
    type('v')
    key('Escape')
    expect([told(), list()]).toEqual([2, null])
  })

  it('closes at Esc and lands nothing; opened by the keyboard, the keyboard is back on “Shape…”', () => {
    draw()
    const before = shapes()
    button().focus()
    Object.defineProperty(button(), 'matches', { value: (selector: string) => (selector === ':focus-visible' ? true : HTMLElement.prototype.matches.call(button(), selector)), configurable: true })
    press(button())
    type('agent')
    key('Escape')
    expect([list(), shapes(), document.activeElement === button(), button().getAttribute('aria-expanded')]).toEqual([null, before, true, 'false'])
  })

  it('lays the door of the list of shapes for as long as the button is in the page: a card outside the folder opens the list through it, the keyboard in its field; where the button is not in the page the door answers no', () => {
    expect(openShapes()).toBe(false)
    draw()
    let opened = false
    act(() => void (opened = openShapes()))
    expect([opened, document.activeElement === field(), useUI.getState().dialog]).toEqual([true, true, null])
    act(() => page.root.render(null))
    expect([openShapes(), list()]).toEqual([false, null])
  })

  it('opens through its door with a first text, drawn before the door answers: the field is in the page, holds the text and has the keyboard, the caret after the text; the kinds are those that the text finds, the first lit, and the line under the field says where Return lands it; emptied again, the list is what it is when it opens with no text', () => {
    draw()
    const shows = () => [field().value, rowIds(), lit(), litName(), lands()]
    press(button())
    const withNoText = shows()
    type('agent')
    const withAgentTyped = shows()
    key('Escape')
    expect(list()).toBeNull()
    // Outside `act`: what the door draws, it draws before it answers.
    expect([openShapes('agent'), document.activeElement === field(), field().selectionStart, field().selectionEnd]).toEqual([true, true, 5, 5])
    expect(shows()).toEqual(withAgentTyped)
    expect(lit()).toBe(0)
    type('')
    expect(shows()).toEqual(withNoText)
    key('Escape')
    // A letter of another alphabet is a first text too; and with no text the door opens the list as the button does.
    const other = String.fromCodePoint(0x44f)
    expect([openShapes(other), field().value, document.activeElement === field()]).toEqual([true, other, true])
    key('Escape')
    act(() => void openShapes())
    expect(shows()).toEqual(withNoText)
  })

  it('lets a row be carried off the list: the press alone takes nothing; once it has left the list with the button held the list is closed and the row’s kind is in the hand, for the stage to drop where the press ends, while the selected shape stays selected; a press that then ends off the drawing lands nothing and leaves nothing in the hand', () => {
    act(() => select(['c']))
    draw()
    press(button())
    type('agent')
    const before = shapes()
    down(rows()[0])
    expect([list() !== null, ui().tool]).toEqual([true, 'select'])
    hears('pointermove', 900, 300)
    expect([list(), ui().tool, ui().placing, shapes(), ui().selection.nodeIds]).toEqual([null, 'place', { concept: 'agent' }, before, ['c']])
    hears('pointerup', 900, 680)
    expect([ui().tool, ui().placing, shapes()]).toEqual(['select', null, before])
  })

  it('with Shift held at the click on a row closes the list and leaves the kind in the hand: the drop is not run, so nothing lands, no name opens and the selected shape stays selected', () => {
    act(() => select(['c']))
    draw()
    press(button())
    type('agent')
    const before = shapes()
    act(() => void rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true })))
    expect([list(), shapes(), ui().tool, ui().placing, ui().selection.nodeIds, ui().editing]).toEqual([null, before, 'place', { concept: 'agent' }, ['c'], null])
  })

  it('lands the kind at a finger’s tap on a row as at a press: the tap arms and drops, the list closes, and the shape stands selected with its name open and nothing left in the hand', () => {
    draw()
    press(button())
    type('agent')
    const before = shapes()
    const [row] = rows()
    down(row, 'touch')
    hears('pointerup', 0, 0)
    press(row)
    const [added] = ui().selection.nodeIds
    expect([list(), shapes(), node(added).concept, ui().editing, ui().tool, ui().placing]).toEqual([null, before + 1, 'agent', { type: 'node', id: added }, 'select', null])
  })
})

/** The names at the list's left, each with its count: those of the roll, then the cloud makers' under AWS's door, which is no name; the lit one; and the names of the kinds at its right. */
const names = () => [...(list()?.querySelectorAll<HTMLElement>('.lean-shapes__names .lean-shapes__group:not(.lean-shapes__door)') ?? [])]
const countOf = (name: Element) => name.querySelector('.lean-shapes__count')?.textContent ?? ''
/** A name as it is heard: the words that it draws, or for a name that says more than it draws (a cloud maker's pack) what it says, less its count. */
const heard = (name: Element | undefined) => name?.getAttribute('aria-label')?.slice(0, -countOf(name).length).trimEnd() ?? name?.querySelector('.lean-shapes__group-name')?.textContent
const nameWords = () => names().map((name) => [heard(name), Number(countOf(name))])
const litName = () => heard(names().find((name) => name.getAttribute('aria-current') === 'true'))
const titles = () => rows().map((row) => row.querySelector('.lean-shapes__name')?.textContent)

describe('the families in the list of shapes', () => {
  const door = () => list()!.querySelector<HTMLButtonElement>('.lean-shapes__door')!
  const doorWords = () => [door().querySelector('.lean-shapes__group-name')?.textContent, Number(door().querySelector('.lean-shapes__count')?.textContent)]
  const strip = () => [...(list()?.querySelectorAll('.lean-shapes__strip > *') ?? [])].map((part) => part.textContent)
  const FACTORY = namesOf('category', false, CLASSIC_THEME)

  beforeEach(() => chooseShapeGrouping('category'))

  it('with nothing typed shows the families’ names at the left with their counts, the first lit and its kinds at the right, each with what it is and no family at its end; AWS’s door stands under the names’ roll, out of it, the registry’s command under its own title with the count of AWS’s services; a press on another name shows that family’s kinds and lights the name, the keyboard stays in the field, and the names stand as they stood', () => {
    draw()
    press(button())
    expect(nameWords()).toEqual(FACTORY.map((family) => [family.name, family.kinds.length]))
    expect([litName(), titles(), lit()]).toEqual([FACTORY[0].name, FACTORY[0].kinds.map((entry) => entry.name), 0])
    expect([rows()[0].querySelector('.lean-shapes__is')?.textContent, rows()[0].querySelector('.lean-shapes__family')]).toEqual([FACTORY[0].kinds[0].hint, null])
    expect([...doorWords(), door().getAttribute('data-command'), door().closest('.lean-shapes__groups')]).toEqual([getCommand(AWS_DOOR)!.title, awsListed().length, AWS_DOOR, null])
    const before = nameWords()
    press(names()[3])
    expect([litName(), titles(), lit(), nameWords(), document.activeElement === field()]).toEqual([FACTORY[3].name, FACTORY[3].kinds.map((entry) => entry.name), 0, before, true])
  })

  it('on a plain diagram leads with the basic shapes and the two general sets, and what opens is the basic shapes’ own kinds', () => {
    act(() => useUI.setState({ appMode: 'basic' }))
    draw()
    press(button())
    expect(nameWords().slice(0, 3).map(([name]) => name)).toEqual([BASIC_SHAPES, ...GENERAL_GROUPS])
    expect([litName(), titles()]).toEqual([BASIC_SHAPES, basicEntries().map((entry) => entry.name)])
    expect(nameWords().length).toBe(FACTORY.length)
  })

  it('shows “Recently used” as the first name once something was used, and its kinds are what opens; a kind used while the list is open moves no name', () => {
    act(() => {
      runCommand('insert.concept.database')
      runCommand('tool.select')
    })
    draw()
    press(button())
    expect([nameWords()[0], litName(), titles()]).toEqual([[RECENT_SECTION, 1], RECENT_SECTION, ['Database']])
    const before = nameWords()
    act(() => {
      runCommand('insert.concept.queue')
      runCommand('tool.select')
    })
    expect(nameWords()).toEqual(before)
  })

  it('keeps the names as they stand while letters are typed, none of them lit, and counts at the door what AWS’s own search finds for the letters; a press on a name empties the field and shows that family', () => {
    draw()
    press(button())
    const before = nameWords()
    type('lambda')
    expect([nameWords(), litName(), doorWords()[1]]).toEqual([before, undefined, searchAws(awsForLibrary(CLASSIC_THEME), 'lambda').entries.length])
    expect(rows()[0].querySelector('.lean-shapes__family')?.textContent, 'under typed letters a row says its family').toBe(AWS_SECTION)
    press(names()[1])
    expect([field().value, litName(), titles(), doorWords()[1]]).toEqual(['', FACTORY[1].name, FACTORY[1].kinds.map((entry) => entry.name), awsListed().length])
  })

  it('steps from name to name by Right and Left while the field is empty, and stops at the first and the last; with letters typed the two keys are the field’s own', () => {
    draw()
    press(button())
    key('ArrowRight')
    key('ArrowRight')
    expect([litName(), titles()[0]]).toEqual([FACTORY[2].name, FACTORY[2].kinds[0].name])
    for (let n = 0; n < 4; n++) key('ArrowLeft')
    expect(litName()).toBe(FACTORY[0].name)
    for (let n = 0; n < FACTORY.length + 2; n++) key('ArrowRight')
    expect(litName()).toBe(FACTORY.at(-1)!.name)
    type('a')
    const right = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
    act(() => void field().dispatchEvent(right))
    expect([right.defaultPrevented, field().value, litName()]).toEqual([false, 'a', undefined])
  })

  it('says in a strip under the rows what the lit kind is called, what it is and what it goes with, as the arrows and the pointer move the light; no card stands on a row', () => {
    draw()
    press(button())
    const says = (row: number) => Object.values(stripOf(typedKinds(allCommands(), titles()[row]!).find((one) => one.command.title === titles()[row])!)).filter((part) => part !== undefined)
    expect(strip()).toEqual(says(0))
    expect(strip()[0]).toBe(titles()[0])
    key('ArrowDown')
    expect([lit(), strip()]).toEqual([1, says(1)])
    act(() => void rows()[3].dispatchEvent(new MouseEvent('mousemove', { bubbles: true })))
    expect([lit(), strip()]).toEqual([3, says(3)])
    expect([rows()[3].getAttribute('aria-describedby'), document.querySelector('[role="tooltip"]')]).toEqual([list()!.querySelector('.lean-shapes__strip')!.id, null])
  })

  it('gives each line of the strip its whole sentence as its title, for where a larger text cuts the line', () => {
    draw()
    press(button())
    const said = [...list()!.querySelectorAll('.lean-shapes__strip > *')].map((line) => line.getAttribute('title'))
    expect(said.length).toBeGreaterThan(1)
    expect(said).toEqual(strip())
  })

  it('opens AWS’s door from its row: the registry’s own command runs, and the list closes', () => {
    const ran: string[] = []
    act(() => registerCommands([{ ...getCommand(AWS_DOOR)!, run: () => void ran.push(AWS_DOOR) }]))
    draw()
    press(button())
    press(door())
    expect([ran, list()]).toEqual([[AWS_DOOR], null])
  })

  it('puts a character typed while the keyboard is on a name or on AWS’s door into the field, once, after what stood there: the press is cancelled, the keyboard is in the field with the caret after the character and the first kind that the word finds is lit; Space, a correction, a chord and a key of an input method stay the button’s, and a key typed in the field is the field’s', () => {
    draw()
    press(button())
    /** A key pressed with the keyboard on an element of the list: whether the list cancelled it. */
    const typedOn = (on: HTMLElement, name: string, held: KeyboardEventInit = {}): boolean => {
      act(() => on.focus())
      const pressed = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...held })
      act(() => void on.dispatchEvent(pressed))
      return pressed.defaultPrevented
    }
    const caret = () => [field().selectionStart, field().selectionEnd]
    const begun = litName()
    for (const [name, held] of [[' ', {}], ['Backspace', {}], ['Enter', {}], ['ArrowDown', {}], ['s', { metaKey: true }], ['s', { ctrlKey: true }], ['s', { altKey: true }], ['s', { isComposing: true }], ['s', { keyCode: 229 }]] as const) {
      expect([name, held, typedOn(names()[1], name, held), field().value, document.activeElement === names()[1], litName()]).toEqual([name, held, false, '', true, begun])
    }
    expect([typedOn(names()[1], 's'), field().value, document.activeElement === field(), caret(), lit(), litName()]).toEqual([true, 's', true, [1, 1], 0, undefined])
    expect(rowIds()).toEqual(typedKinds(allCommands(), 's').map((row) => row.command.id))
    expect([typedOn(door(), '3'), field().value, document.activeElement === field(), caret(), lit()]).toEqual([true, 's3', true, [2, 2], 0])
    // A capital, a letter of another alphabet and a sign are characters of a word too.
    const other = String.fromCodePoint(0x44f)
    expect([typedOn(names()[0], 'A', { shiftKey: true }), typedOn(door(), other), typedOn(names()[0], '-'), field().value, caret()]).toEqual([true, true, true, `s3A${other}-`, [5, 5]])
    expect([typedOn(field(), 'x'), field().value]).toEqual([false, `s3A${other}-`])
  })
})

describe('the packs in the list of shapes', () => {
  const FAMILIES = familiesOf(false, CLASSIC_THEME)
  const PACKS = namesOf('pack', false, CLASSIC_THEME)
  const counted = (those: typeof PACKS) => those.map((one) => [one.name, one.kinds.length])
  /** A pack that is no category of the library, and the pack that is named as the category of its shapes. */
  const GUEST = PACKS.find((pack) => !FAMILIES.some((family) => family.name === pack.name) && FAMILIES.some((family) => family.name === pack.kinds[0].group && !GENERAL_GROUPS.includes(family.name)))!
  const HOME = PACKS.find((pack) => pack.name === GUEST.kinds[0].group)!
  const use = (id: string) =>
    act(() => {
      runCommand(`insert.concept.${id}`)
      runCommand('tool.select')
    })

  const column = () => list()?.querySelector<HTMLElement>('.lean-shapes__groups') ?? null
  /** Which edges of the names' column say that it goes on: [its head, its foot]. */
  const goesOn = () => [column()?.hasAttribute('data-more-above'), column()?.hasAttribute('data-more-below')]
  /** The names' column as a page with layout measures it: `content` px of names in `shown` px of room, rolled as far as `rollTo` says. */
  function columnMeasures(content: number, shown: number): { rollTo: (scrolled: number) => void } {
    let rolled = 0
    const ofColumn = (el: Element, size: number) => (el.matches('.lean-shapes__groups') ? size : 0)
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
      return ofColumn(this, content)
    })
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return ofColumn(this, shown)
    })
    vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(function (this: Element) {
      return ofColumn(this, rolled)
    })
    return {
      rollTo(scrolled) {
        rolled = scrolled
        act(() => void column()?.dispatchEvent(new Event('scroll')))
      },
    }
  }

  it('with nothing typed shows the library’s packs by their names with their counts and the basic shapes after them; the list has no control for the grouping: its buttons are the names and AWS’s door', () => {
    draw()
    press(button())
    expect(nameWords()).toEqual(counted(PACKS))
    expect([list()!.querySelectorAll('button').length, list()!.querySelectorAll('input, select, [role="radio"], [role="checkbox"], [role="switch"]').length]).toEqual([PACKS.length + 1, 1])
  })

  it('begins with the light on the pack of the kind that leads by category, before anything was used: the names keep the library’s order, that pack’s shapes stand at the right with that kind lit, and Return adds it', () => {
    const lead = FAMILIES[0].kinds[0]
    const holder = PACKS.find((pack) => pack.name !== BASIC_SHAPES && pack.kinds.some((entry) => entry.id === lead.id))!
    expect(PACKS.indexOf(holder), 'the pack is not the first of the names').toBeGreaterThan(0)
    draw()
    const before = shapes()
    press(button())
    expect([nameWords(), litName(), titles(), titles()[lit()]]).toEqual([counted(PACKS), holder.name, holder.kinds.map((entry) => entry.name), lead.name])
    key('Enter')
    expect([list(), shapes(), node(ui().selection.nodeIds[0]).concept]).toEqual([null, before + 1, lead.id])
  })

  it('follows the browser’s choice each time it opens: the families once shapes are grouped by category, the packs again once they are grouped by pack', () => {
    draw()
    act(() => chooseShapeGrouping('category'))
    press(button())
    expect(nameWords()).toEqual(counted(namesOf('category', false, CLASSIC_THEME)))
    key('Escape')
    act(() => chooseShapeGrouping('pack'))
    press(button())
    expect(nameWords()).toEqual(counted(PACKS))
  })

  it('on a plain diagram leads with the basic shapes, then Flow and Architecture, then the other packs, and what opens is the basic shapes’ own kinds', () => {
    act(() => useUI.setState({ appMode: 'basic' }))
    draw()
    press(button())
    expect(nameWords()).toEqual(counted(namesOf('pack', true, CLASSIC_THEME)))
    expect(nameWords().slice(0, 3).map(([name]) => name)).toEqual([BASIC_SHAPES, ...GENERAL_GROUPS])
    expect([litName(), titles()]).toEqual([BASIC_SHAPES, basicEntries().map((entry) => entry.name)])
  })

  it('shows the shapes of a pack that is no category under the pack’s own name, each with its own small picture', () => {
    draw()
    press(button())
    press(names()[PACKS.indexOf(GUEST)])
    expect([litName(), titles()]).toEqual([GUEST.name, GUEST.kinds.map((entry) => entry.name)])
    expect(rows().map((row) => row.querySelector('.lean-shapes__lead > svg.shape-icon') !== null)).toEqual(GUEST.kinds.map(() => true))
  })

  it('shows under “Recently used” the shape last used from each pack: after a shape of a pack that is no category and then one of the pack named as their category, both; by category the one family of the two remembers the later', () => {
    use(GUEST.kinds[0].id)
    use(HOME.kinds[0].id)
    act(() => forgetRecentConcepts())
    draw()
    press(button())
    expect([nameWords()[0], titles()]).toEqual([[RECENT_SECTION, 2], [HOME, GUEST].sort((a, b) => PACKS.indexOf(a) - PACKS.indexOf(b)).map((pack) => pack.kinds[0].name)])
    key('Escape')
    act(() => chooseShapeGrouping('category'))
    press(button())
    expect([nameWords()[0], titles()]).toEqual([[RECENT_SECTION, 1], [HOME.kinds[0].name]])
  })

  it('shows where the names go on, by pack and by category: a soft edge at the column’s foot while names follow under its fold, at its head while names stand above it', () => {
    const names = columnMeasures(461, 412)
    draw()
    for (const grouping of ['pack', 'category'] as const) {
      act(() => chooseShapeGrouping(grouping))
      names.rollTo(0)
      press(button())
      expect(goesOn(), grouping).toEqual([false, true])
      names.rollTo(20)
      expect(goesOn(), grouping).toEqual([true, true])
      names.rollTo(49)
      expect(goesOn(), grouping).toEqual([true, false])
      key('Escape')
    }
  })

  it('shows no soft edge where the column holds every name, by pack and by category', () => {
    columnMeasures(412, 412)
    draw()
    for (const grouping of ['pack', 'category'] as const) {
      act(() => chooseShapeGrouping(grouping))
      press(button())
      expect(goesOn(), grouping).toEqual([false, false])
      key('Escape')
    }
  })
})

describe('the area of cloud makers at the foot of the names of the list of shapes', () => {
  const MAKERS = PACKS_OFF_THE_BAR.map((pack) => pack.name)
  const roll = () => list()!.querySelector<HTMLElement>('.lean-shapes__groups')!
  const area = () => list()!.querySelector<HTMLElement>('.lean-shapes__cloud')
  const door = () => list()!.querySelector<HTMLButtonElement>('.lean-shapes__door')!
  const words = () => [...list()!.querySelectorAll<HTMLElement>('.lean-shapes__area')]
  const LISTINGS = ['pack', 'category'] as const

  it('says the quiet words once, over AWS’s door and then each cloud maker’s pack, in one area at the foot of the names’ column, under their roll and out of it, by pack and by category and while letters are typed; the roll holds every other name and no row of the area; the words are no button and no stop, and the door is drawn as it stands where no maker’s pack comes: a name under a line of its own, with its title', () => {
    draw()
    for (const grouping of LISTINGS) {
      act(() => chooseShapeGrouping(grouping))
      press(button())
      for (const typed of ['', 'queue']) {
        const said = `${grouping} “${typed}”`
        type(typed)
        // The area is the last thing of the names' column, right under the roll, and no part of what rolls.
        expect([area()?.parentElement?.matches('.lean-shapes__names'), area()?.previousElementSibling === roll(), area()?.nextElementSibling ?? null, roll().contains(area())], said).toEqual([true, true, null, false])
        const [mark, ...more] = words()
        expect([more.length, mark?.textContent, mark?.parentElement === area(), area()?.firstElementChild === mark], said).toEqual([0, CLOUD_AREA, true, true])
        expect([mark?.getAttribute('tabindex'), mark?.querySelector('button, [tabindex]'), mark?.matches('button, [role="button"]')], said).toEqual([null, null, false])
        // The area's buttons: the door right under the words, then each maker's name; the roll's buttons: every other name.
        expect([...area()!.querySelectorAll('button')], said).toEqual([door(), ...names().slice(-MAKERS.length)])
        expect([...roll().querySelectorAll('button')], said).toEqual(names().slice(0, -MAKERS.length))
        expect(mark?.nextElementSibling === door(), said).toBe(true)
        expect(nameWords().slice(-MAKERS.length).map(([name]) => name), said).toEqual(MAKERS)
        expect(nameWords().slice(0, -MAKERS.length).filter(([name]) => MAKERS.includes(String(name))), said).toEqual([])
        expect([door().querySelector('.lean-shapes__group-name')?.textContent, door().getAttribute('data-command'), door().className.split(' ').filter((one) => one.startsWith('lean-')), door().title, names().includes(door())], said).toEqual([getCommand(AWS_DOOR)!.title, AWS_DOOR, ['lean-shapes__group', 'lean-shapes__door'], commandHint(AWS_DOOR), false])
      }
      key('Escape')
    }
  })

  it('draws on each cloud maker’s name its maker alone, with the count of its shapes; a screen reader hears the pack’s whole name with the count, and every other name is drawn whole and says no more than it draws', () => {
    draw()
    for (const grouping of LISTINGS) {
      act(() => chooseShapeGrouping(grouping))
      press(button())
      const all = namesOf(grouping, false, CLASSIC_THEME)
      expect(names().length, grouping).toBe(all.length)
      names().forEach((name, at) => {
        const maker = MAKERS.includes(all[at].name)
        const drawn = name.querySelector('.lean-shapes__group-name')?.textContent
        expect([drawn, name.getAttribute('aria-label')], `${grouping}: ${all[at].name}`).toEqual(maker ? [makerAlone(all[at].name), `${all[at].name} ${all[at].kinds.length}`] : [all[at].name, null])
        if (maker) expect([drawn === all[at].name, all[at].name.startsWith(drawn ?? all[at].name)], `${grouping}: ${all[at].name}`).toEqual([false, true])
      })
      key('Escape')
    }
  })

  it('steps by Right through the cloud makers’ names to the last, where it stops, each showing its pack’s shapes with the first lit, and by Left back to the name before the area; AWS’s door is no stop', () => {
    draw()
    for (const grouping of LISTINGS) {
      act(() => chooseShapeGrouping(grouping))
      press(button())
      const all = namesOf(grouping, false, CLASSIC_THEME)
      for (let n = 0; n < all.length + 2; n++) key('ArrowRight')
      for (const pack of [...all.slice(-MAKERS.length)].reverse()) {
        expect([litName(), titles(), lit()], `${grouping}: ${pack.name}`).toEqual([pack.name, pack.kinds.map((entry) => entry.name), 0])
        key('ArrowLeft')
      }
      expect([litName(), MAKERS.includes(litName() ?? '')], grouping).toEqual([all.at(-1 - MAKERS.length)!.name, false])
      key('Escape')
    }
  })

  /** What AWS's door draws, part by part, and what a screen reader hears of it. */
  const doorTold = () => ({
    parts: [...door().querySelector('.lean-shapes__group-parts')!.children].map((part) => part.className),
    name: door().querySelector('.lean-shapes__group-name')?.textContent,
    mark: door().querySelector('.lean-shapes__opens')?.textContent,
    count: door().querySelector('.lean-shapes__count')?.textContent ?? '',
    heard: door().getAttribute('aria-label'),
    popup: door().getAttribute('aria-haspopup'),
  })
  /** The door as it is told with this title and this count: the name, the dots that “Shape…” ends with, the count; heard with its count and that it opens. */
  const toldAsDoor = (title: string, count: string) => ({ parts: ['lean-shapes__group-name', 'lean-shapes__opens', 'lean-shapes__count'], name: title, mark: SHAPE.slice(-1), count, heard: heardAsDoor(title, Number(count)), popup: null })

  it('tells AWS’s door as a row that opens a list of its own, by pack and by category and while letters are typed: after its name, which is the command’s title as it was, the three dots that “Shape…” ends with, and then its count; a screen reader hears the title, the count that the row draws and that it opens its own list; no other row of the column is marked, and a cloud maker’s row is heard as before', () => {
    draw()
    const title = getCommand(AWS_DOOR)!.title
    expect([OPENS, title.includes(OPENS)]).toEqual([SHAPE.slice(-1), false])
    for (const grouping of LISTINGS) {
      act(() => chooseShapeGrouping(grouping))
      press(button())
      for (const typed of ['', 'queue']) {
        const said = `${grouping} “${typed}”`
        type(typed)
        const count = typed === '' ? awsListed().length : searchAws(awsForLibrary(), typed).entries.length
        expect([count > 0, doorTold()], said).toEqual([true, toldAsDoor(title, String(count))])
        expect(doorTold().heard, said).toBe(`${title} ${count}, opens its own list`)
        expect([...list()!.querySelectorAll('.lean-shapes__opens')].map((mark) => mark.closest('button')), said).toEqual([door()])
        expect(names().slice(-MAKERS.length).map((name) => name.getAttribute('aria-label')), said).toEqual(namesOf(grouping, false, CLASSIC_THEME).slice(-MAKERS.length).map((pack) => `${pack.name} ${pack.kinds.length}`))
      }
      key('Escape')
    }
  })

  it('tells AWS’s door in the same way where it stands alone under the names, with no pack of a cloud maker', () => {
    const off = SHIPPED_PACKS.filter((pack) => pack.bar === false)
    for (const pack of off) delete pack.bar
    try {
      draw()
      press(button())
      expect([area(), doorTold()]).toEqual([null, toldAsDoor(getCommand(AWS_DOOR)!.title, String(awsListed().length))])
    } finally {
      for (const pack of off) pack.bar = false
    }
  })

  it('ends the names as before where no pack of a cloud maker comes with the app: no words and no area, and AWS’s door under the names’ roll, outside it, drawn as it is in the area', () => {
    const off = SHIPPED_PACKS.filter((pack) => pack.bar === false)
    for (const pack of off) delete pack.bar
    try {
      draw()
      press(button())
      expect([words().length, area(), door().closest('.lean-shapes__groups'), door().parentElement?.matches('.lean-shapes__names'), door().className.split(' ').filter((one) => one.startsWith('lean-'))]).toEqual([0, null, null, true, ['lean-shapes__group', 'lean-shapes__door']])
    } finally {
      for (const pack of off) pack.bar = false
    }
  })
})

describe('the room of the names’ column of the list of shapes', () => {
  const column = () => list()!.querySelector<HTMLElement>('.lean-shapes__names')!
  const roll = () => column().querySelector<HTMLElement>('.lean-shapes__groups')!
  const area = () => column().querySelector<HTMLElement>('.lean-shapes__cloud')
  const areaRolls = () => column().hasAttribute('data-area-rolls')
  const soft = (box: Element) => [box.hasAttribute('data-more-above'), box.hasAttribute('data-more-below')]
  /** What tells the list that a box of the page changed its size. */
  let sizeChanged: (() => void)[] = []
  /**
   * The page as a layout measures it, in px: the column `shown` high, what stands under the names `under` high
   * after a margin of 4, the floor that the sheet gives the names, and the names and the area `content` high
   * together. `rollTo` rolls the column, and `lower` makes it another height while the list stands open.
   */
  function pageMeasures({ shown, under, floor, content = 0 }: { shown: number; under: number; floor: number; content?: number }) {
    let rolled = 0
    const ofColumn = (el: Element, size: number) => (el.matches('.lean-shapes__names') ? size : 0)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return ofColumn(this, shown)
    })
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
      return ofColumn(this, content)
    })
    vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(function (this: Element) {
      return ofColumn(this, rolled)
    })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.previousElementSibling?.matches('.lean-shapes__groups') ? under : 0
    })
    const sheet = document.head.appendChild(document.createElement('style'))
    sheet.textContent = `.lean-shapes__groups { min-height: ${floor}px } .lean-shapes__groups + * { margin-top: 4px }`
    return {
      rollTo(scrolled: number) {
        rolled = scrolled
        act(() => void list()?.querySelector('.lean-shapes__names')?.dispatchEvent(new Event('scroll')))
      },
      lower(to: number) {
        shown = to
        act(() => sizeChanged.forEach((tell) => tell()))
      },
    }
  }

  beforeEach(() => {
    sizeChanged = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(tell: () => void) {
          sizeChanged.push(tell)
        }
        observe() {}
        disconnect() {}
      },
    )
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    for (const sheet of document.head.querySelectorAll('style')) sheet.remove()
  })

  it('leaves the area under the names that roll where the column holds three names and the area to the pixel, by pack and by category: the column is not marked and shows no soft edge of its own', () => {
    pageMeasures({ shown: 58 + 4 + 101, under: 101, floor: 58, content: 600 })
    draw()
    for (const grouping of ['pack', 'category'] as const) {
      act(() => chooseShapeGrouping(grouping))
      press(button())
      expect([areaRolls(), soft(column()), area()?.previousElementSibling === roll()], grouping).toEqual([false, [false, false], true])
      key('Escape')
    }
  })

  it('lets the area roll with the names where the column is one pixel short of three names and the area, by pack and by category: the column is marked as what rolls, the names and the area stand in it as they stood, and the soft edge is the column’s alone: at its foot as the list opens, at both edges on the way, at its head at the end', () => {
    const page = pageMeasures({ shown: 58 + 4 + 101 - 1, under: 101, floor: 58, content: 600 })
    draw()
    for (const grouping of ['pack', 'category'] as const) {
      act(() => chooseShapeGrouping(grouping))
      page.rollTo(0)
      press(button())
      expect([areaRolls(), area()?.parentElement === column(), area()?.previousElementSibling === roll(), roll().contains(area())], grouping).toEqual([true, true, true, false])
      expect([soft(column()), soft(roll())], grouping).toEqual([[false, true], [false, false]])
      page.rollTo(20)
      expect([soft(column()), soft(roll())], grouping).toEqual([[true, true], [false, false]])
      page.rollTo(600 - 162)
      expect([soft(column()), soft(roll())], grouping).toEqual([[true, false], [false, false]])
      key('Escape')
    }
  })

  it('counts the door that stands alone under the names as what must have room: where no pack of a cloud maker comes with the app, the door rolls with the names in a column that is short of three names and the door', () => {
    const off = SHIPPED_PACKS.filter((pack) => pack.bar === false)
    for (const pack of off) delete pack.bar
    try {
      pageMeasures({ shown: 58 + 4 + 23 - 1, under: 23, floor: 58, content: 600 })
      draw()
      press(button())
      expect([area(), areaRolls(), column().querySelector('.lean-shapes__door')?.previousElementSibling === roll()]).toEqual([null, true, true])
    } finally {
      for (const pack of off) pack.bar = false
    }
  })

  it('follows a window that is made lower and higher while the list stands open: the area gives way as the column loses the room, and stands under the names again as the room comes back', () => {
    const page = pageMeasures({ shown: 400, under: 101, floor: 58, content: 600 })
    draw()
    press(button())
    expect(areaRolls()).toBe(false)
    page.lower(120)
    expect([areaRolls(), soft(column())]).toEqual([true, [false, true]])
    page.lower(400)
    expect([areaRolls(), soft(column())]).toEqual([false, [false, false]])
  })

  it('brings the lit name into sight wherever it stands in the column, a cloud maker’s too: at each step of Right the name that is lit is the one asked to come into sight, to the last maker', () => {
    const asked: Element[] = []
    Element.prototype.scrollIntoView = function (this: Element) {
      asked.push(this)
    }
    try {
      pageMeasures({ shown: 120, under: 101, floor: 58, content: 600 })
      draw()
      press(button())
      const lit = () => names().find((name) => name.getAttribute('aria-current') === 'true')
      expect(asked.filter((one) => one.matches('.lean-shapes__group')).at(-1)).toBe(lit())
      for (let n = 0; n < names().length; n++) {
        key('ArrowRight')
        expect(asked.filter((one) => one.matches('.lean-shapes__group')).at(-1), String(n)).toBe(lit())
      }
      expect([lit(), lit()?.closest('.lean-shapes__cloud') === area()]).toEqual([names().at(-1), true])
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
    }
  })
})
