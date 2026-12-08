// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { press, toasts, ui } from '../../commands/defs/testkit'
import { commandMeta, commandUnavailable } from '../../commands/meta'
import { allCommands, getCommand, installHotkeys, isEnabled, onCommandRan, runCommand } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useTutorial } from '../../tutorials/store'
import { TITLE } from '../../visited/words'
import { commandIdsIn, resolveMenu } from '../chrome/menuModel'
import { menusFor } from '../chrome/menuSpec'
import { VISITED } from './commands'
import { freshPage, places, visitByHand } from './testkit'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

const back = () => getCommand(VISITED.back)!
const forward = () => getCommand(VISITED.forward)!
const selected = () => ui().selection.nodeIds
/** The chord of a command as the registry has it: no key is typed here. */
const chord = (id: string) => getCommand(id)!.keys![0]

let uninstall = () => {}

beforeAll(() => registerAllCommands())
beforeEach(() => {
  freshPage()
  uninstall = installHotkeys()
})
afterEach(() => {
  uninstall()
  document.body.replaceChildren()
})

/** Two places visited, the second in hand: “Go back” can run. */
async function twoPlaces(): Promise<void> {
  await visitByHand(['a'])
  await visitByHand(['b'])
}

describe('“Go back” and “Go forward”: the two commands', () => {
  it.each(['factory', 'basic'] as const)('are registered in %s, in the group Select, each with one key and one word it is asked for by', (mode) => {
    useUI.getState().setAppMode(mode)
    expect([back().title, back().group, back().keys, commandMeta(VISITED.back)?.names]).toEqual([TITLE.back, 'Select', ['Mod+['], ['Back']])
    expect([forward().title, forward().group, forward().keys, commandMeta(VISITED.forward)?.names]).toEqual([TITLE.forward, 'Select', ['Mod+]'], ['Forward']])
  })

  it('are one family: the sheet of keys gets one row', () => {
    expect(commandMeta(VISITED.back)?.family).toEqual(commandMeta(VISITED.forward)?.family)
    expect(commandMeta(VISITED.back)?.family?.title).toBe('Go back or forward between the places you visited')
  })

  it('share their keys with no other command', () => {
    const others = allCommands().filter((command) => command.id !== VISITED.back && command.id !== VISITED.forward)
    expect(others.filter((command) => command.keys?.some((key) => key === chord(VISITED.back) || key === chord(VISITED.forward))).map((command) => command.id)).toEqual([])
  })

  it.each(['factory', 'basic'] as const)('stand in Edit, Select of %s', (mode) => {
    useUI.getState().setAppMode(mode)
    const edit = menusFor(mode).find((menu) => menu.id === 'edit')!
    const ids = commandIdsIn(resolveMenu(edit.entries, { lookup: { get: getCommand, all: allCommands }, doc: useDoc.getState().doc, viewMode: ui().viewMode }))
    expect(ids).toEqual(expect.arrayContaining([VISITED.back, VISITED.forward]))
  })
})

describe('greyed, each says why in its own words', () => {
  it('on a page loaded anew', () => {
    expect([isEnabled(back()), commandUnavailable(VISITED.back)]).toEqual([false, 'Nowhere to go back to yet'])
    expect([isEnabled(forward()), commandUnavailable(VISITED.forward)]).toEqual([false, 'Nothing to go forward to until you go back'])
  })

  it('at the first place visited, and at the last', async () => {
    await twoPlaces()
    expect([isEnabled(back()), isEnabled(forward()), commandUnavailable(VISITED.forward)]).toEqual([true, false, 'Nothing to go forward to until you go back'])
    runCommand(VISITED.back)
    expect([isEnabled(back()), commandUnavailable(VISITED.back), isEnabled(forward())]).toEqual([false, 'This is the first place you visited', true])
  })

  it('during a tutorial', async () => {
    await twoPlaces()
    useTutorial.setState({ phase: 'task' })
    expect([isEnabled(back()), commandUnavailable(VISITED.back)]).toEqual([false, 'Go back and Go forward rest during a tutorial'])
  })

  it('never by where the keyboard is: with a name being typed the command is as lit as it was', async () => {
    await twoPlaces()
    const field = document.body.appendChild(document.createElement('input'))
    field.focus()
    expect(isEnabled(back())).toBe(true)
  })
})

describe('the keys never reach the browser, and go somewhere only on the stage', () => {
  it('on the stage the key goes back and is swallowed', async () => {
    await twoPlaces()
    expect(press(chord(VISITED.back)).defaultPrevented).toBe(true)
    expect(selected()).toEqual(['a'])
    expect(press(chord(VISITED.forward)).defaultPrevented).toBe(true)
    expect(selected()).toEqual(['b'])
  })

  it('greyed on a page loaded anew both keys are swallowed and say nothing', () => {
    expect([press(chord(VISITED.back)).defaultPrevented, press(chord(VISITED.forward)).defaultPrevented]).toEqual([true, true])
    expect(toasts()).toEqual([])
  })

  it('while a name is typed the key is swallowed and the stage stays where it is', async () => {
    await twoPlaces()
    const field = document.body.appendChild(document.createElement('input'))
    field.focus()
    expect(press(chord(VISITED.back), field).defaultPrevented).toBe(true)
    expect([selected(), places().at]).toEqual([['b'], 1])
  })

  it('while a name is typed the key stops before the field and runs no command: the field would write the text so far as an Undo step for a command that runs', async () => {
    await twoPlaces()
    const field = document.body.appendChild(document.createElement('input'))
    field.focus()
    const heard: string[] = []
    field.addEventListener('keydown', () => heard.push('the field'))
    const stop = onCommandRan((id) => heard.push(id))
    expect([press(chord(VISITED.back), field).defaultPrevented, press(chord(VISITED.forward), field).defaultPrevented]).toEqual([true, true])
    stop()
    expect(heard).toEqual([])
  })

  it.each(['shortcuts', 'palette'] as const)('with the dialog “%s” open the key is swallowed and the stage stays where it is', async (dialog) => {
    await twoPlaces()
    useUI.getState().openDialog(dialog)
    expect(press(chord(VISITED.back)).defaultPrevented).toBe(true)
    expect([selected(), places().at]).toEqual([['b'], 1])
  })

  it('while presenting the key is swallowed and silent before the room', async () => {
    await twoPlaces()
    useUI.setState({ presenting: true })
    const before = selected()
    expect(press(chord(VISITED.back)).defaultPrevented).toBe(true)
    expect([selected(), places().at]).toEqual([before, 1])
  })

  it('in a tutorial the key is swallowed and goes nowhere', async () => {
    await twoPlaces()
    useTutorial.setState({ phase: 'task' })
    expect(press(chord(VISITED.back)).defaultPrevented).toBe(true)
    expect([selected(), places().at]).toEqual([['b'], 1])
  })

  it('chosen in the list of commands it goes: the list is gone before the command runs', async () => {
    await twoPlaces()
    useUI.getState().openDialog('palette')
    useUI.getState().openDialog(null)
    expect(runCommand(VISITED.back)).toBe(true)
    expect(selected()).toEqual(['a'])
  })
})

describe("the mouse's own back and forward buttons run the pair, and never leave the app", () => {
  /** A side button of the mouse let go over the page; answers whether the page stopped the browser's own doing. */
  function letGo(button: 3 | 4): boolean {
    const event = new MouseEvent('mouseup', { button, bubbles: true, cancelable: true })
    document.body.dispatchEvent(event)
    return event.defaultPrevented
  }

  it('the back button goes back and the forward button forward, as the keys do', async () => {
    await twoPlaces()
    expect([letGo(3), selected()]).toEqual([true, ['a']])
    expect([letGo(4), selected()]).toEqual([true, ['b']])
  })

  it('with nowhere to go the button is stopped all the same, and the app says why, once', () => {
    expect(letGo(3)).toBe(true)
    expect(toasts()).toEqual(['Nowhere to go back to yet.'])
  })

  it('while presenting both buttons are stopped and silent before the room: afterwards the list is what it was', async () => {
    await twoPlaces()
    runCommand(VISITED.back)
    useUI.setState({ presenting: true })
    expect([letGo(4), letGo(3), places().at, toasts()]).toEqual([true, true, 0, []])
  })

  it('while a name is typed the stage stays where it is', async () => {
    await twoPlaces()
    document.body.appendChild(document.createElement('input')).focus()
    expect([letGo(3), selected(), places().at]).toEqual([true, ['b'], 1])
  })

  it('a press on the stage that ends the typing of a name goes nowhere: the name had the keyboard as the button went down', async () => {
    await twoPlaces()
    const field = document.body.appendChild(document.createElement('input'))
    field.focus()
    document.body.dispatchEvent(new MouseEvent('pointerdown', { button: 3, bubbles: true }))
    field.blur()
    expect([letGo(3), selected(), places().at, toasts()]).toEqual([true, ['b'], 1, []])
  })
})
