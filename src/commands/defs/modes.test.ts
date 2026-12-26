// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { openScenario } from '../../factory'
import * as takeSession from '../../record/takeSession'
import { useUI } from '../../store/uiStore'
import { useShell } from '../../ui/factory/shell'
import { BUILD_ONLY_WHILE_PRESENTING, MODES, RECORD_IN_BASIC, RECORD_TAKE, RECORD_TAKE_IN_HAND, RECORD_TAKE_SHOWN, RECORD_TAKE_WITH_RECORD } from '../../ui/modes/words'
import { FACTORY_ONLY } from '../interface'
import { commandMeta, commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import { endPresenting, startPresenting } from '../present'
import { allCommands, commandsForChord, getCommand, installHotkeys, isEnabled, runCommand, shortcutLabel } from '../registry'
import { installScreenStandIn } from '../screenStandIn'
import { SHAPES_SHOW } from '../../ui/factory/shellWords'
import { registerAllCommands } from './index'
import { press, resetApp, toasts, ui } from './testkit'

/*
 * "Full screen": the app on the whole screen with everything where it is. The stores
 * and the registry are the app's own and the key is pressed as a keyboard presses it; the browser's whole
 * screen and its lock on keys are stand-ins.
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const FULL_SCREEN = MODES.fullScreen.command

const screen = installScreenStandIn()

/** Lets the browser's answers arrive: to the request, and to the lock. */
const answered = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

beforeEach(() => {
  endPresenting()
  screen.reset()
  resetApp()
})
afterEach(() => {
  endPresenting()
  screen.hasLock(false)
})

describe('Full screen', () => {
  it('is a command of View with the owner’s name, found by the words a person types, on Alt+Enter', () => {
    expect(getCommand(FULL_SCREEN)).toMatchObject({ title: 'Full screen', group: 'View', keys: ['Alt+Enter'] })
    expect(getCommand(FULL_SCREEN)!.keywords).toContain('fullscreen')
    expect(getCommand(FULL_SCREEN)!.keywords).toContain('whole screen')
    expect(commandMeta(FULL_SCREEN)).toMatchObject({ hint: 'The app on the whole screen, with everything where it is' })
    // A command of both interfaces: its button stands in the stage's bar in each.
    expect(commandMeta(FULL_SCREEN)?.only).toBeUndefined()
    expect(commandsForChord('Alt+Enter').map((command) => command.id)).toEqual([FULL_SCREEN])
  })

  it('asks the browser, says how to leave, and is ticked for as long as the page has the whole screen', async () => {
    expect(getCommand(FULL_SCREEN)!.checked?.()).toBe(false)
    expect(press('Alt+Enter').defaultPrevented).toBe(true)
    await answered()
    expect(screen.asked).toHaveBeenCalledTimes(1)
    expect(document.fullscreenElement).toBe(document.documentElement)
    expect(getCommand(FULL_SCREEN)!.checked?.()).toBe(true)
    // No lock on keys in this browser: Esc is the browser's, and leaves at once. The key is said as the app prints keys.
    expect(shortcutLabel(FULL_SCREEN)).toBe('Alt+Enter')
    expect(toasts()).toEqual(['Full screen. Alt+Enter or Esc leaves it.'])
    // Nothing of the window went: the interface is where it was.
    expect(ui()).toMatchObject({ showUI: true, presenting: false })
  })

  it('leaves the whole screen when run again, and follows the browser’s own way out', async () => {
    runCommand(FULL_SCREEN)
    await answered()
    runCommand(FULL_SCREEN)
    expect(screen.left).toHaveBeenCalledTimes(1)
    expect(getCommand(FULL_SCREEN)!.checked?.()).toBe(false)
    runCommand(FULL_SCREEN)
    await answered()
    // The browser's own Esc or button: nothing is asked of the page, and the tick goes.
    screen.change(null)
    expect(getCommand(FULL_SCREEN)!.checked?.()).toBe(false)
    expect(screen.left).toHaveBeenCalledTimes(1)
  })

  it('keeps Escape for the page where the browser can, and then says that holding it leaves', async () => {
    screen.hasLock(true)
    runCommand(FULL_SCREEN)
    await answered()
    expect(screen.lock.lock).toHaveBeenCalledWith(['Escape'])
    expect(toasts()).toEqual(['Full screen. Alt+Enter leaves it. Hold Esc to leave too.'])
    runCommand(FULL_SCREEN)
    expect(screen.lock.unlock).toHaveBeenCalledTimes(1)
  })

  it('says how to ask again when the browser refuses, and stays in the window', async () => {
    screen.answer = 'refuse'
    runCommand(FULL_SCREEN)
    await answered()
    expect(document.fullscreenElement).toBeNull()
    expect(toasts()).toEqual(['The browser did not give the whole screen: press the button or the key.'])
    expect(screen.lock.lock).not.toHaveBeenCalled()
  })

  it('is greyed while presenting, which has the whole screen itself, and says so', async () => {
    startPresenting()
    await answered()
    expect(isEnabled(getCommand(FULL_SCREEN)!)).toBe(false)
    expect(commandUnavailable(FULL_SCREEN)).toBe('Presenting has the whole screen: Esc ends it')
    expect(runCommand(FULL_SCREEN)).toBe(false)
    expect(ui().presenting).toBe(true)
  })

  it('is still ticked after presenting ends on a whole screen it found: full screen first, then Present', async () => {
    runCommand(FULL_SCREEN)
    await answered()
    startPresenting()
    // Presenting found the whole screen and asked for none of its own.
    expect(screen.asked).toHaveBeenCalledTimes(1)
    press('Escape')
    expect(ui()).toMatchObject({ presenting: false, showUI: true })
    expect(screen.left).not.toHaveBeenCalled()
    expect(getCommand(FULL_SCREEN)!.checked?.()).toBe(true)
    expect(isEnabled(getCommand(FULL_SCREEN)!)).toBe(true)
  })

  it('runs in Basic too, by its button: it has no key there, so Basic keeps its keyboard, and gets its key back in AI factory', async () => {
    useUI.setState({ appMode: 'basic' })
    expect(getCommand(FULL_SCREEN)!.keys).toBeUndefined()
    expect(commandsForChord('Alt+Enter')).toEqual([])
    // Basic keeps its keyboard: the chord is the browser's there, as it was.
    expect(press('Alt+Enter').defaultPrevented).toBe(false)
    expect(screen.asked).not.toHaveBeenCalled()
    expect(isEnabled(getCommand(FULL_SCREEN)!)).toBe(true)
    runCommand(FULL_SCREEN)
    await answered()
    expect(getCommand(FULL_SCREEN)!.checked?.()).toBe(true)
    useUI.setState({ appMode: 'factory' })
    expect(getCommand(FULL_SCREEN)!.keys).toEqual(['Alt+Enter'])
  })

  it('stays when AI factory is left for Basic and back: a change of interface changes what the window shows, not whether it fills the screen', async () => {
    runCommand(FULL_SCREEN)
    await answered()
    useUI.setState({ appMode: 'basic' })
    expect(screen.left).not.toHaveBeenCalled()
    expect(document.fullscreenElement).toBe(document.documentElement)
    expect(getCommand(FULL_SCREEN)!.checked?.()).toBe(true)
    useUI.setState({ appMode: 'factory' })
    expect(document.fullscreenElement).toBe(document.documentElement)
    // In Basic the command, run again by its lit button, is what leaves it.
    useUI.setState({ appMode: 'basic' })
    runCommand(FULL_SCREEN)
    expect(screen.left).toHaveBeenCalledTimes(1)
    expect(document.fullscreenElement).toBeNull()
  })
})

describe('Distraction-free build', () => {
  const BUILD_ONLY = MODES.buildOnly.command
  const KEY = 'Shift+Mod+\\'
  const ENDED = 'Distraction-free build has ended: the windows are back.'

  beforeEach(() => useUI.setState({ buildOnly: false }))
  afterEach(() => useUI.setState({ buildOnly: false }))

  it('is a command of View with the owner’s name, on Shift+Mod+\\, ticked while on, and says what stays', () => {
    expect(getCommand(BUILD_ONLY)).toMatchObject({ title: 'Distraction-free build', group: 'View', keys: [KEY] })
    expect(commandMeta(BUILD_ONLY)).toMatchObject({ only: 'factory', hint: 'Only the stage, the shapes on the left and the status bar stay' })
    expect(commandsForChord(KEY).map((command) => command.id)).toEqual([BUILD_ONLY])
    expect(getCommand(BUILD_ONLY)!.checked?.()).toBe(false)
    expect(press(KEY).defaultPrevented).toBe(true)
    expect(ui().buildOnly).toBe(true)
    expect(getCommand(BUILD_ONLY)!.checked?.()).toBe(true)
  })

  it('closes the panels as it begins and gives them back by its key and by the command: nothing else is changed', () => {
    useUI.setState({ panels: { layers: true, inspector: false }, sidePanel: 'agent' })
    press(KEY)
    expect(ui()).toMatchObject({ buildOnly: true, showUI: true, panels: { layers: false, inspector: false }, sidePanel: 'design' })
    press(KEY)
    expect(ui()).toMatchObject({ buildOnly: false, panels: { layers: true, inspector: false }, sidePanel: 'agent' })
    runCommand(BUILD_ONLY)
    runCommand(BUILD_ONLY)
    expect(ui()).toMatchObject({ buildOnly: false, panels: { layers: true, inspector: false }, sidePanel: 'agent' })
  })

  it('goes to Build first when it is turned on in another view, and ends when another view opens: it is Build’s', () => {
    ui().setFactoryView('simulate')
    runCommand(BUILD_ONLY)
    expect(ui()).toMatchObject({ buildOnly: true, factoryView: 'build' })
    ui().setFactoryView('story')
    expect(ui()).toMatchObject({ buildOnly: false, factoryView: 'story' })
  })

  it.each(['story', 'simulate', 'observe', 'bottleneck'] as const)('turned on in %s, is left by its own way out for that view again, with the panels as they were', (view) => {
    useUI.setState({ panels: { layers: true, inspector: false } })
    ui().setFactoryView(view)
    press(KEY)
    expect(ui()).toMatchObject({ buildOnly: true, factoryView: 'build' })
    press(KEY)
    expect(ui()).toMatchObject({ buildOnly: false, factoryView: view, panels: { layers: true, inspector: false } })
  })

  it('is left for Build where it was turned on in Build, and for the view of its last turning on, not of one before', () => {
    ui().setFactoryView('observe')
    runCommand(BUILD_ONLY)
    // Another hand ends it: the person stays in the view they opened.
    ui().setFactoryView('story')
    ui().setFactoryView('build')
    runCommand(BUILD_ONLY)
    runCommand(BUILD_ONLY)
    expect(ui()).toMatchObject({ buildOnly: false, factoryView: 'build' })
  })

  /** Each hand that ends the mode but its own way out: what a person does, and what the store shows then. */
  const OTHER_HANDS: Array<[way: string, end: () => unknown, now: Partial<ReturnType<typeof ui>>]> = [
    ['Story is opened (Shift+2)', () => press('Shift+2'), { factoryView: 'story' }],
    ['Simulate is opened (Shift+3)', () => press('Shift+3'), { factoryView: 'simulate' }],
    ['Observe is opened (Shift+4)', () => press('Shift+4'), { factoryView: 'observe' }],
    ['Bottleneck is opened (Alt+Shift+5)', () => press('Alt+Shift+5'), { factoryView: 'bottleneck' }],
    ['Basic is opened (Shift+0)', () => press('Shift+0'), { appMode: 'basic' }],
    ['the drawing’s name is asked for, in the top bar', () => runCommand('file.rename'), { renamingDocument: true }],
    ['the name of the diagram inside a shape is asked for, in the top bar', () => ui().setRenamingDiagram(true), { renamingDiagram: true }],
  ]

  it.each(OTHER_HANDS)('says that it has ended when %s: the windows came back unasked', (_way, end, now) => {
    press(KEY)
    end()
    const then = ui()
    // Tidied before anything is expected: the reset between two tests leaves a diagram’s name asked for.
    then.setRenamingDiagram(false)
    expect(then).toMatchObject({ buildOnly: false, ...now })
    expect(toasts()).toContain(ENDED)
  })

  it('says nothing of its end when it is left by its own way out, by its key or by the command: that end was asked for', () => {
    press(KEY)
    press(KEY)
    ui().setFactoryView('simulate')
    runCommand(BUILD_ONLY)
    runCommand(BUILD_ONLY)
    expect(toasts()).not.toContain(ENDED)
  })

  it('says nothing of its end where another view ends it while presenting: the stage is shown alone, no window is back', () => {
    press(KEY)
    startPresenting()
    // By the list of commands: in front of a room a view's key is silent (src/commands/presentKeys.ts).
    runCommand('factory.view.simulate')
    expect(ui()).toMatchObject({ buildOnly: false, presenting: true, factoryView: 'simulate' })
    expect(toasts()).not.toContain(ENDED)
  })

  it('ends when AI factory is left, and in Basic it is greyed with the app’s sentence and has no key', () => {
    runCommand(BUILD_ONLY)
    ui().setAppMode('basic')
    expect(ui().buildOnly).toBe(false)
    expect(isEnabled(getCommand(BUILD_ONLY)!)).toBe(false)
    expect(commandUnavailable(BUILD_ONLY)).toBe(FACTORY_ONLY)
    expect(commandsForChord(KEY)).toEqual([])
    press(KEY)
    expect(ui().buildOnly).toBe(false)
    ui().setAppMode('factory')
    expect(commandsForChord(KEY).map((command) => command.id)).toEqual([BUILD_ONLY])
  })

  it('greys the commands whose control stands in the strip, with the mode’s one sentence: the picker and the name’s field are not on the screen', () => {
    const sentence = `${shortcutLabel(BUILD_ONLY)} leaves the distraction-free build first`
    expect(isEnabled(getCommand('scenario.pick')!)).toBe(true)
    runCommand(BUILD_ONLY)
    expect(isEnabled(getCommand('scenario.pick')!)).toBe(false)
    expect(commandUnavailable('scenario.pick')).toBe(sentence)
    // A scenario of the drawing's own can be renamed, in the strip: not in the mode.
    runCommand('scenario.duplicate')
    expect(isEnabled(getCommand('scenario.rename')!)).toBe(false)
    expect(commandUnavailable('scenario.rename')).toBe(sentence)
    // The commands that need no control of the strip go on working: the next scenario, by its key.
    expect(isEnabled(getCommand('scenario.next')!)).toBe(true)
    runCommand(BUILD_ONLY)
    expect(isEnabled(getCommand('scenario.pick')!)).toBe(true)
    expect(isEnabled(getCommand('scenario.rename')!)).toBe(true)
  })

  it('asks for no scenario’s name while the strip is away: “New scenario” opens no field, a name that was open goes with the strip, and none waits for the keyboard when the windows come back', () => {
    runCommand(BUILD_ONLY)
    expect(runCommand('scenario.new')).toBe(true)
    // The scenario is made and in hand. Its name is typed in the strip, which is not on the screen.
    expect(openScenario().name).toBe('Scenario 1')
    expect(useShell.getState().renamingScenario).toBeNull()
    runCommand(BUILD_ONLY)
    // The strip is back with the picker’s button: no field takes the keyboard from the stage.
    expect(useShell.getState().renamingScenario).toBeNull()
    // Out of the mode the name is asked for as always, and the mode then takes the strip, and the field with it.
    runCommand('scenario.rename')
    expect(useShell.getState().renamingScenario).toBe(openScenario().id)
    runCommand(BUILD_ONLY)
    expect(useShell.getState().renamingScenario).toBeNull()
  })

  it('ends when a name’s field of the top bar is asked for: the field must be there to type in', () => {
    runCommand(BUILD_ONLY)
    runCommand('file.rename')
    expect(ui()).toMatchObject({ buildOnly: false, renamingDocument: true })
    ui().setRenamingDocument(false)
    runCommand(BUILD_ONLY)
    ui().setRenamingDiagram(true)
    expect(ui().buildOnly).toBe(false)
    ui().setRenamingDiagram(false)
  })

  it('says what the parts that are away would have shown: the scenario that is in hand now, the speed, the lens', () => {
    // With every part on the screen nothing is said: the strip names the scenario.
    runCommand('scenario.next')
    expect(toasts().filter((said) => said.startsWith('Scenario: '))).toEqual([])
    runCommand(BUILD_ONLY)
    runCommand('scenario.next')
    expect(toasts().at(-1)).toMatch(/^Scenario: ./)
    runCommand('factory.lens.next')
    expect(toasts().at(-1)).toMatch(new RegExp(`^${SHAPES_SHOW}: .`))
    runCommand('run.faster')
    expect(toasts().at(-1)).toMatch(/^Playing at .+×$/)
  })

  it('is not left by Escape, which is the builder’s key: it puts a tool down and the mode stays', () => {
    runCommand(BUILD_ONLY)
    ui().setTool('connect')
    press('Escape')
    expect(ui()).toMatchObject({ buildOnly: true, tool: 'select' })
    press('Escape')
    expect(ui().buildOnly).toBe(true)
  })

  it('stays under a hidden interface and comes back with it; asked for while everything is hidden, it shows the interface', () => {
    runCommand(BUILD_ONLY)
    runCommand('view.ui')
    expect(ui()).toMatchObject({ buildOnly: true, showUI: false })
    runCommand('view.ui')
    expect(ui()).toMatchObject({ buildOnly: true, showUI: true })
    // Out of the mode with everything hidden: asking for it ends with it on the screen.
    runCommand(BUILD_ONLY)
    runCommand('view.ui')
    runCommand(BUILD_ONLY)
    expect(ui()).toMatchObject({ buildOnly: true, showUI: true })
    // And the way out brings every window back, the hidden interface too.
    runCommand('view.ui')
    runCommand(BUILD_ONLY)
    expect(ui()).toMatchObject({ buildOnly: false, showUI: true })
  })

  it('is greyed while presenting, with its sentence, and presenting from the mode comes back to the mode', () => {
    runCommand(BUILD_ONLY)
    startPresenting()
    expect(isEnabled(getCommand(BUILD_ONLY)!)).toBe(false)
    expect(commandUnavailable(BUILD_ONLY)).toBe('Presenting shows the stage alone: Esc ends it')
    press(KEY)
    expect(ui()).toMatchObject({ buildOnly: true, presenting: true })
    endPresenting()
    expect(ui()).toMatchObject({ buildOnly: true, presenting: false, showUI: true })
  })

  it('is what the list of commands answers first for the words a person types for a window with less in it', () => {
    const first = (query: string) => paletteRows(allCommands(), query).find((row) => row.type === 'command')
    for (const query of ['distraction', 'distraction free', 'zen', 'focus mode', 'hide windows', 'brainstorm', 'bring the windows back']) {
      expect(first(query), query).toMatchObject({ command: { id: BUILD_ONLY } })
    }
  })

  it('is the first row that has the one word “focus” in its search words, after the commands that are or were titled by it: a layer’s commands stay first', () => {
    const ids = paletteRows(allCommands(), 'focus').flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
    expect(ids.slice(0, 2)).toEqual(['layer.solo', 'layer.focus'])
    // Two more commands are found by the word since 25 November (hiding the other layers is titled by it, for one layer and for the ticked ones): the seventh row.
    expect(ids.indexOf(BUILD_ONLY)).toBeLessThan(7)
  })
})

describe('the list of commands, asked by the words the owner typed', () => {
  /** The titles the palette answers with, best first. */
  const found = (typed: string): string[] => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row.command.title] : []))

  it('answers "Full screen" first for "full screen", and "Present" after it: a title’s word goes before a keyword', () => {
    expect(found('full screen').slice(0, 2)).toEqual(['Full screen', 'Present'])
    expect(found('fullscreen')[0]).toBe('Full screen')
    expect(found('whole screen')[0]).toBe('Full screen')
  })

  it('answers "Present" first for "presentation mode", and for "present" and "presentation" as it did', () => {
    expect(found('presentation mode')[0]).toBe('Present')
    expect(found('present')[0]).toBe('Present')
    expect(found('presentation')[0]).toBe('Present')
  })

  it('answers the words on the modes’ own buttons: how to leave is found as the screen says it', () => {
    expect(found('leave full screen')[0]).toBe('Full screen')
    expect(found('exit full screen')[0]).toBe('Full screen')
    expect(found('end presenting')[0]).toBe('Present')
    expect(found('stop presenting')[0]).toBe('Present')
  })
})

describe('Record', () => {
  const RECORD = MODES.record.command
  const record = () => getCommand(RECORD)!

  it('is a command of View in Basic alone, with no key in either interface, found by the words a person types; in AI factory it is greyed and says where it belongs', () => {
    expect([record().title, record().group, record().keys, shortcutLabel(RECORD), commandMeta(RECORD)?.only]).toEqual(['Record', 'View', undefined, undefined, 'basic'])
    expect([isEnabled(record()), commandUnavailable(RECORD)]).toEqual([false, 'Record belongs to the Basic interface'])
    useUI.getState().setAppMode('basic')
    expect([isEnabled(record()), shortcutLabel(RECORD)]).toEqual([true, undefined])
    const found = (typed: string): string[] => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row.command.title] : []))
    expect([found('record')[0], found('film')[0]]).toEqual(['Record', 'Record'])
  })

  it('turns the tab on and, run again, off, and is ticked while it is on; the tab is off when Basic is left, and is kept by no page', () => {
    useUI.getState().setAppMode('basic')
    expect([runCommand(RECORD), ui().record, record().checked?.()]).toEqual([true, true, true])
    expect([runCommand(RECORD), ui().record, record().checked?.()]).toEqual([true, false, false])
    runCommand(RECORD)
    useUI.getState().setAppMode('factory')
    expect([ui().record, runCommand(RECORD), ui().record]).toEqual([false, false, false])
    expect(Object.keys(localStorage).filter((key) => /record/i.test(`${key}${localStorage.getItem(key)}`))).toEqual([])
  })

  it('is greyed while presenting, and says so', () => {
    useUI.getState().setAppMode('basic')
    useUI.setState({ presenting: true })
    expect([isEnabled(record()), commandUnavailable(RECORD)]).toEqual([false, 'Presenting shows the stage alone: Esc ends it'])
    useUI.setState({ presenting: false })
  })
})

describe('Start or stop recording', () => {
  const TAKE = RECORD_TAKE.command
  const command = () => getCommand(TAKE)!
  const phase = (phase: takeSession.TakePhase): void => takeSession.useTake.setState({ phase })
  /** How often the command began a take and ended one. */
  const pressed = { start: 0, stop: 0 }
  let spies: Array<{ mockRestore: () => void }> = []

  // Basic with the tab Record on and no take in hand; a take that begins is one that is recorded, and one that ends rests in hand.
  beforeEach(() => {
    Object.assign(pressed, { start: 0, stop: 0 })
    spies = [
      vi.spyOn(takeSession, 'startTake').mockImplementation(() => void ((pressed.start += 1), phase('recording'))),
      vi.spyOn(takeSession, 'stopTake').mockImplementation(() => void ((pressed.stop += 1), phase('taken'))),
    ]
    useUI.getState().setAppMode('basic')
    useUI.getState().setRecord(true)
  })

  afterEach(() => {
    for (const spy of spies) spy.mockRestore()
    phase('idle')
    useUI.setState({ presenting: false })
    useUI.getState().setRecord(false)
  })

  it('is a command of View in Basic alone, with no key and no tick, found by the words a person types; the word record still finds Record first', () => {
    expect([command().title, command().group, command().keys, shortcutLabel(TAKE), commandMeta(TAKE)?.only, command().checked]).toEqual(['Start or stop recording', 'View', undefined, undefined, 'basic', undefined])
    const found = (typed: string): string[] => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row.command.title] : []))
    expect(['start recording', 'stop recording', 'begin recording', 'end recording'].map((typed) => found(typed)[0])).toEqual(Array(4).fill(RECORD_TAKE.title))
    expect([found('record')[0], found('film')[0]]).toEqual([MODES.record.title, MODES.record.title])
  })

  it('starts a take where Record is on and none is in hand, and run again stops the one that is recorded', () => {
    expect([isEnabled(command()), runCommand(TAKE), pressed]).toEqual([true, true, { start: 1, stop: 0 }])
    expect([isEnabled(command()), runCommand(TAKE), pressed]).toEqual([true, true, { start: 1, stop: 1 }])
  })

  it.each([
    ['in AI factory', () => useUI.getState().setAppMode('factory'), RECORD_IN_BASIC],
    ['while presenting', () => useUI.setState({ presenting: true }), BUILD_ONLY_WHILE_PRESENTING],
    ['with the tab Record off', () => useUI.getState().setRecord(false), RECORD_TAKE_WITH_RECORD],
    ['with a take at rest in hand', () => phase('taken'), RECORD_TAKE_IN_HAND],
    ['while the take is played', () => phase('playing'), RECORD_TAKE_SHOWN],
    ['while a video of the take is made', () => phase('saving'), RECORD_TAKE_SHOWN],
  ])('is greyed %s, says why, and a run of it does nothing', (_where, lay, reason) => {
    lay()
    expect([isEnabled(command()), commandUnavailable(TAKE), runCommand(TAKE), pressed]).toEqual([false, reason, false, { start: 0, stop: 0 }])
  })

  it('says its three reasons to the letter, and each of the five within the room of its row: 69 letters beside its title of 23', () => {
    // The reckoning of the rows of the list (./rowsAndPlacing.test.ts): 492 px for a title at 6.1 px a letter and a line at 5.05 px a letter.
    const room = Math.floor((492 - RECORD_TAKE.title.length * 6.1) / 5.05)
    expect([RECORD_TAKE.title.length, room]).toEqual([23, 69])
    expect([RECORD_TAKE_WITH_RECORD, RECORD_TAKE_IN_HAND, RECORD_TAKE_SHOWN]).toEqual([
      'Turn Record on to start a recording',
      'Discard or close the recording you have first',
      'The recording is playing or being saved: end that first',
    ])
    for (const reason of [RECORD_IN_BASIC, BUILD_ONLY_WHILE_PRESENTING, RECORD_TAKE_WITH_RECORD, RECORD_TAKE_IN_HAND, RECORD_TAKE_SHOWN]) expect(reason.length, reason).toBeLessThanOrEqual(room)
  })
})

describe('the one table of the modes’ names', () => {
  it('names each mode as its command is titled: the button, the menu’s row and the palette say one word', () => {
    for (const mode of Object.values(MODES)) expect(getCommand(mode.command)?.title, mode.command).toBe(mode.title)
  })
})

describe('what Full screen said about leaving', () => {
  const SAID = 'Full screen. Alt+Enter or Esc leaves it.'

  it('goes with the mode when the key leaves it: a sentence about a mode that is over does not stay on the page', async () => {
    runCommand(FULL_SCREEN)
    await answered()
    expect(toasts()).toEqual([SAID])
    press('Alt+Enter')
    expect(document.fullscreenElement).toBeNull()
    expect(toasts()).toEqual([])
  })

  it('goes when the browser leaves by its own way, and when AI factory is left', async () => {
    runCommand(FULL_SCREEN)
    await answered()
    screen.change(null)
    expect(toasts()).toEqual([])
    runCommand(FULL_SCREEN)
    await answered()
    expect(toasts()).toEqual([SAID])
    useUI.setState({ appMode: 'basic' })
    expect(toasts()).toEqual([])
  })

  it('is not said of a whole screen that was left before the browser had answered about Escape', async () => {
    runCommand(FULL_SCREEN)
    screen.change(null)
    await answered()
    expect(toasts()).toEqual([])
  })

  it('leaves every other message where it is: what the browser refused keeps its time', async () => {
    screen.answer = 'refuse'
    runCommand(FULL_SCREEN)
    await answered()
    screen.answer = 'give'
    runCommand(FULL_SCREEN)
    await answered()
    runCommand(FULL_SCREEN)
    expect(toasts()).toEqual(['The browser did not give the whole screen: press the button or the key.'])
  })
})
