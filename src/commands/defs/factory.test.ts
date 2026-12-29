// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawnAsFile, showLaterNames } from '../phaseShownTestkit'
import { factoryGraph, openScenario, RUN_SPEEDS, runBeats, runHeadline, runReader, useRun } from '../../factory'
import { doorway, emails, lineWithReviewer, ticketToPr, toldTicketSteps } from '../../factory/engine/testcases'
import type { CaseSpec } from '../../factory/engine/testcases'
import { factoryDoc } from '../../factory/engine/testkit'
import { stepsFromRun, stepsFromSelection } from '../../factory/story'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { BUILT_IN_SCENARIOS, factoryOf } from '../../model/factory'
import type { ArchDocument, ScenarioClock } from '../../model/types'
import { saveRunToFile } from '../../persistence'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { chooseTypedLetters, resetTypedLetters } from '../../store/typedLetters'
import { FACTORY_LENSES, FACTORY_VIEWS, useUI } from '../../store/uiStore'
import { PICKER_BUTTON, useShell } from '../../ui/factory/shell'
import { legendTitle } from '../../ui/factory/legendContent'
import { FROM_PATH_TITLE, FROM_SELECTION_TITLE, KEEP_PATH_TITLE, SHAPES_SHOW } from '../../ui/factory/shellWords'
import { registerFactoryView } from '../../ui/factory/slots'
import { viewHasTab } from '../../ui/factory/views'
import { shortcutSections } from '../cheatsheet/model'
import { BASIC_ONLY, FACTORY_ONLY } from '../interface'
import { commandHint, commandMeta, commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { setPointedWork } from '../pointedWork'
import { presentCommands, startPresenting } from '../present'
import {
  allCommands,
  chordConflicts,
  commandsForChord,
  getCommand,
  holdInput,
  installHotkeys,
  isEnabled,
  runCommand,
  setSingleKeysEnabled,
  shortcutLabel,
} from '../registry'
import { selectionIsTheStorys } from '../storySelection'
import { followSays, registerViewCommands, VIEW_CHORDS, viewOfCommand } from './factory'
import { registerAllCommands } from './index'
import { doc, LONG_NAME, LONG_NAME_CUT, node, press, resetApp, select, stageSelects, toasts, ui } from './testkit'
import type { FakeCamera } from './testkit'
import { waitForCard } from '../../ui/factory/viewsTestkit'

// `needsCard` has left the table of views: the fifth view is in the first paint, as the
// four are. This file holds the registry while the fifth view waits
// for its card (the four views alone), so it makes the view wait itself, before the registry is made.
waitForCard('bottleneck')

const sim = vi.hoisted(() => ({ playing: false, toggle: vi.fn(), stop: vi.fn(), burst: vi.fn() }))

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())
// The data flow is stood in for: its transport, and nothing of it that plays alone in AI factory.
vi.mock('../../sim/simStore', () => ({ useSim: { getState: () => sim }, endPlayingAlone: () => false, playAlone: () => 'none' }))
// Story's two ways from a path to steps (9.6), as they are: wrapped, so that a test can have one answer nothing.
vi.mock('../../factory/story', async (original) => {
  const real = await original<typeof import('../../factory/story')>()
  return { ...real, stepsFromRun: vi.fn(real.stepsFromRun), stepsFromSelection: vi.fn(real.stepsFromSelection) }
})

let camera: FakeCamera
let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

/** What a view puts in the dock, as far as these tests go. */
const SomeDock = () => null

afterEach(drawnAsFile)
beforeEach(() => {
  vi.clearAllMocks()
  setSingleKeysEnabled(true)
  setPointedWork(null)
  camera = resetApp()
  // As in the app: each of the four views has put something in the dock, and nothing else in its places.
  for (const view of FACTORY_VIEWS) registerFactoryView(view, { Dock: SomeDock })
  const run = useRun.getState()
  run.compare(null)
  run.setWhatIf(null)
  run.follow(null)
  run.clearExtra()
  // The part a test left behind: every test starts on everything "A working day" sends, as the store starts.
  run.setPart('load')
  run.restart()
  run.setSpeed(1)
})

const run = () => useRun.getState()

/** Four plain boxes in a row, each handing work to the next: a scenario of one piece of work has three hops there. */
function chain(): ArchDocument {
  const document = createDocument('A line of four')
  document.layers = [createLayer('Base', 0, 'base')]
  document.groundLayerId = 'base'
  const ids = ['w', 'x', 'y', 'z']
  ids.forEach((id, index) => {
    document.nodes[id] = createNode({ id, layerId: 'base', x: index * 240, z: 0, label: `Step ${index + 1}` })
  })
  for (let i = 0; i + 1 < ids.length; i++) {
    const edge = createEdge({ id: `${ids[i]}${ids[i + 1]}`, source: ids[i], target: ids[i + 1] })
    document.edges[edge.id] = edge
  }
  return document
}
const enabled = (id: string) => isEnabled(getCommand(id)!)
const checked = (id: string) => getCommand(id)!.checked?.()
const basic = () => useUI.setState({ appMode: 'basic' })
const ownScenarios = () => factoryOf(doc()).scenarios

/** Every command of the table of 7.1 that runs only in the AI factory interface. */
const FACTORY_ONLY_IDS = [
  'factory.panel',
  'factory.dock',
  'factory.lens.next',
  ...FACTORY_LENSES.map((lens) => `factory.lens.${lens}`),
  'run.toggle',
  'run.restart',
  'run.stepForward',
  'run.stepForward.page',
  'run.stepBack',
  'run.stepBack.page',
  'run.faster',
  'run.slower',
  'run.sendOne',
  'run.follow',
  'run.compare',
  'run.again',
  'run.keep',
  'run.save',
  'scenario.pick',
  'scenario.next',
  'scenario.previous',
  'scenario.new',
  'scenario.fromHere',
  'scenario.new.day',
  'scenario.new.week',
  'scenario.duplicate',
  'scenario.rename',
  'scenario.delete',
]
/** The views that are on the strip: the four. Bottleneck is offered once it has a card, which ./factory.fifth.test.ts holds. */
const ON_STRIP = FACTORY_VIEWS.filter(viewHasTab)
/** The commands that run in Basic too: the ones that go to AI factory, and "Present", which presents either interface. */
const ANYWHERE_IDS = ['factory.interface.basic', 'factory.interface.factory', ...ON_STRIP.map((view) => `factory.view.${view}`), 'factory.present']

describe('the two interfaces and the four views', () => {
  it('goes to Basic with Shift+0 and comes back to the view that was open last', () => {
    ui().setFactoryView('simulate')
    press('Shift+0')
    expect(ui().appMode).toBe('basic')
    expect(checked('factory.interface.basic')).toBe(true)
    expect(checked('factory.interface.factory')).toBe(false)
    expect(runCommand('factory.interface.factory')).toBe(true)
    expect(ui()).toMatchObject({ appMode: 'factory', factoryView: 'simulate' })
    expect(checked('factory.interface.factory')).toBe(true)
    expect(shortcutLabel('factory.interface.factory')).toBeUndefined()
  })

  it('opens the four views with Shift+1 to Shift+4, from AI factory and from Basic alike', () => {
    for (const from of ['factory', 'basic'] as const) {
      // The four on Shift and a digit: Bottleneck is on Alt+Shift+5, and Movie and Phases have no chord.
      ON_STRIP.filter((view) => view !== 'movie' && view !== 'phases').forEach((view, index) => {
        useUI.setState({ appMode: from })
        press(`Shift+${index + 1}`)
        expect(ui(), `${view} from ${from}`).toMatchObject({ appMode: 'factory', factoryView: view })
        expect(checked(`factory.view.${view}`)).toBe(true)
      })
    }
    // In Basic no view is the open one.
    basic()
    for (const view of FACTORY_VIEWS) expect(checked(`factory.view.${view}`), view).toBe(false)
  })

  it('keeps the selection, the scenario and what is playing when the view changes', () => {
    select(['a'])
    ui().setScenario('builtin:day')
    press('Shift+3')
    press('Shift+2')
    expect(ui().selection.nodeIds).toEqual(['a'])
    expect(ui().scenarioId).toBe('builtin:day')
  })

  it('leaves the plain digits to the camera', () => {
    press('1')
    expect(camera.calls.at(-1)).toEqual(['fit', 'all'])
    press('3')
    expect(ui().viewMode).toBe('3d')
    press('2')
    expect(ui().viewMode).toBe('2d')
    expect(ui()).toMatchObject({ appMode: 'factory', factoryView: 'build' })
  })

  it('runs only in AI factory, apart from the commands that go there and "Present"', () => {
    for (const id of [...FACTORY_ONLY_IDS, ...ANYWHERE_IDS]) expect(getCommand(id), id).toBeDefined()
    basic()
    for (const id of FACTORY_ONLY_IDS) {
      expect(enabled(id), id).toBe(false)
      expect(commandUnavailable(id), id).toBe(FACTORY_ONLY)
      expect(commandMeta(id)?.only, id).toBe('factory')
      expect(runCommand(id), id).toBe(false)
    }
    for (const id of ANYWHERE_IDS) {
      expect(enabled(id), id).toBe(true)
      expect(commandMeta(id)?.only, id).toBeUndefined()
    }
    // In AI factory each is enabled, or says what it is waiting for in its own words.
    useUI.setState({ appMode: 'factory' })
    const waiting = FACTORY_ONLY_IDS.filter((id) => !enabled(id))
    // With no run on the stage, a scenario that changes nothing and a built-in scenario in hand: the lenses that
    // read a run, what follows, compares, keeps and saves one, and what renames and deletes a scenario.
    expect(waiting).toEqual([
      ...['waiting', 'load', 'cost', 'time', 'outcomes'].map((lens) => `factory.lens.${lens}`),
      'run.follow',
      'run.compare',
      'run.keep',
      'run.save',
      'scenario.rename',
      'scenario.delete',
    ])
    for (const id of waiting) expect(commandUnavailable(id), id).not.toBe(FACTORY_ONLY)
  })

  it('does nothing while a name is being typed in a field', () => {
    const field = document.createElement('input')
    document.body.append(field)
    field.focus()
    for (const chord of ['Shift+0', 'Shift+2', 'Space', "'", ';', 'E', 'Y', '9', '8', '\\', "Shift+'", 'Shift+J', 'Shift+M']) {
      expect(press(chord, field).defaultPrevented, chord).toBe(false)
    }
    press('PageDown', field)
    expect(ui()).toMatchObject({ appMode: 'factory', factoryView: 'build', sidePanel: 'design' })
    expect(run()).toMatchObject({ playing: false, run: null, beat: -1 })
    expect(ui().dock.build.open).toBe(false)
    field.remove()
  })
})

describe('one key, two interfaces', () => {
  it('plays the scenario with Space in AI factory and the data flow with Space in Basic, never both', () => {
    press('Space')
    expect(run().playing).toBe(true)
    expect(checked('run.toggle')).toBe(true)
    expect(sim.toggle).not.toHaveBeenCalled()
    press('Space')
    expect(run().playing).toBe(false)
    basic()
    press('Space')
    expect(sim.toggle).toHaveBeenCalledTimes(1)
    expect(run().playing).toBe(false)
  })

  it('goes back to the start with Shift+P and sends one piece of work with E, each on its own side', () => {
    resetApp(chain())
    press("'")
    press("'")
    expect(run().beat).toBe(1)
    press('Shift+P')
    expect(run()).toMatchObject({ beat: -1, time: 0, playing: false })
    expect(sim.stop).not.toHaveBeenCalled()
    const sendOne = vi.fn()
    const real = run().sendOne
    useRun.setState({ sendOne })
    press('E')
    expect(sendOne).toHaveBeenCalledTimes(1)
    expect(sim.burst).not.toHaveBeenCalled()
    basic()
    press('Shift+P')
    press('E')
    expect(sim.stop).toHaveBeenCalledTimes(1)
    expect(sim.burst).toHaveBeenCalledTimes(1)
    expect(sendOne).toHaveBeenCalledTimes(1)
    useRun.setState({ sendOne: real })
  })

  it('changes the speed of the scenario with the full stop and the comma, and of the data flow in Basic', () => {
    press('.')
    expect(run().speed).toBe(2)
    press(',')
    press(',')
    expect(run().speed).toBe(0.5)
    expect(doc().settings.sim.speed).toBe(1)
    basic()
    press('.')
    expect(doc().settings.sim.speed).toBe(2)
    expect(run().speed).toBe(0.5)
  })

  it('stops at the ends of the speeds, and says so', () => {
    run().setSpeed(RUN_SPEEDS.at(-1)!)
    expect(enabled('run.faster')).toBe(false)
    expect(commandUnavailable('run.faster')).toBe('This is the fastest a scenario plays')
    press('.')
    expect(run().speed).toBe(16)
    run().setSpeed(RUN_SPEEDS[0])
    expect(enabled('run.slower')).toBe(false)
    expect(commandUnavailable('run.slower')).toBe('This is the slowest a scenario plays')
    expect(enabled('run.faster')).toBe(true)
  })

  it('says the speed when the playback bar is hidden with the interface', () => {
    ui().setShowUI(false)
    press('.')
    press('.')
    expect(toasts()).toEqual(['Playing at 4×'])
  })
})

describe('stepping', () => {
  beforeEach(() => void resetApp(chain()))

  it('steps forward with the apostrophe and back with the semicolon, making the run when there is none', () => {
    expect(run().run).toBeNull()
    press("'")
    expect(run().run).not.toBeNull()
    expect(run().beats).toBe(3)
    expect(run().beat).toBe(0)
    press("'")
    expect(run().beat).toBe(1)
    press(';')
    expect(run().beat).toBe(0)
  })

  it('goes on stepping while the apostrophe or the semicolon is held', () => {
    press("'")
    press("'", document.body, { repeat: true })
    press("'", document.body, { repeat: true })
    expect(run().beat).toBe(2)
    press(';', document.body, { repeat: true })
    expect(run().beat).toBe(1)
  })

  it('steps with Page Down and Page Up while nothing is selected, once for each press', () => {
    press('PageDown')
    expect(run().beat).toBe(0)
    press('PageDown', document.body, { repeat: true })
    expect(run().beat).toBe(0)
    press('PageDown')
    expect(run().beat).toBe(1)
    press('PageUp')
    expect(run().beat).toBe(0)
  })

  it('leaves Page Up and Page Down to a selected shape: they lift it and lower it, and step nothing', () => {
    select(['w'])
    expect(enabled('run.stepForward.page')).toBe(false)
    expect(enabled('run.stepBack.page')).toBe(false)
    press('PageUp')
    expect(node('w').lift).toBeGreaterThan(0)
    press('PageDown')
    expect(node('w').lift).toBe(0)
    press('PageDown')
    expect(run()).toMatchObject({ run: null, beat: -1 })
    // The apostrophe still steps: it has no other meaning.
    press("'")
    expect(run().beat).toBe(0)
  })

  it('still steps with Page Down and Page Up when single-key shortcuts are switched off', () => {
    setSingleKeysEnabled(false)
    for (const chord of ["'", ';', 'E', 'Y', '9', '8', '\\', 'Shift+1', "Shift+'", 'Shift+J']) press(chord)
    expect(run()).toMatchObject({ run: null, beat: -1, playing: false })
    expect(ui()).toMatchObject({ factoryView: 'build', sidePanel: 'design' })
    press('PageDown')
    press('PageDown')
    expect(run().beat).toBe(1)
    press('PageUp')
    expect(run().beat).toBe(0)
  })

  it('does not step in Basic, where Page Up and Page Down are only a shape’s', () => {
    basic()
    press('PageDown')
    press("'")
    expect(run()).toMatchObject({ run: null, beat: -1 })
  })
})

/**
 * A step of a story may be in the diagram inside a shape: the stage opens it and closes it again by itself, and a
 * close leaves the shape it came out of selected. The person selected nothing, so a presenter's clicker goes on
 * stepping (7.1: Page Down and Page Up step "once for each press" and lift or lower only "a selected shape").
 */
describe('a shape the story itself left selected', () => {
  beforeEach(() => {
    resetApp(chain())
    // The story goes into the diagram inside x and comes back out.
    useDoc.getState().createSubDiagram('x')
    press('PageDown')
    press('PageDown')
    expect(run().beat).toBe(1)
  })

  it('does not stop Page Down and Page Up: they go on stepping, and nothing is lifted', () => {
    stageSelects('x')
    expect(ui().selection.nodeIds).toEqual(['x'])
    expect(selectionIsTheStorys()).toBe(true)
    expect(enabled('run.stepForward.page')).toBe(true)
    expect(enabled('run.stepBack.page')).toBe(true)
    const edits = useDoc.getState().past.length
    press('PageDown')
    expect(run().beat).toBe(2)
    press('PageUp')
    press('PageUp')
    expect(run().beat).toBe(0)
    expect(node('x').lift).toBe(0)
    expect(useDoc.getState().past.length).toBe(edits)
    // The selection is still the story's: nobody has touched it.
    expect(ui().selection.nodeIds).toEqual(['x'])
  })

  it('keeps Lift up and Lower from that shape, and says what they wait for', () => {
    useDoc.getState().updateNode('x', { lift: 40 })
    stageSelects('x')
    expect(enabled('arrange.liftUp')).toBe(false)
    expect(enabled('arrange.liftDown')).toBe(false)
    expect(commandUnavailable('arrange.liftUp')).toBe('The scenario left this shape selected. Click it first')
    expect(commandUnavailable('arrange.liftDown')).toBe('The scenario left this shape selected. Click it first')
    expect(runCommand('arrange.liftUp')).toBe(false)
    expect(node('x').lift).toBe(40)
    // One key, two commands, never both: Page Up and Page Down each have exactly one that can run.
    for (const chord of ['PageUp', 'PageDown']) {
      expect(commandsForChord(chord).filter((command) => isEnabled(command)).map((command) => command.id)).toHaveLength(1)
    }
  })

  it('is the person’s own once they press on the stage: a click on a shape that is selected already selects nothing anew', () => {
    const stage = document.body.appendChild(document.createElement('canvas'))
    const bar = document.body.appendChild(document.createElement('button'))
    try {
      stageSelects('x')
      const selection = ui().selection
      // A press on a button of the playback bar is not a press on the stage: the clicker goes on stepping.
      bar.dispatchEvent(new Event('pointerdown', { bubbles: true }))
      expect(selectionIsTheStorys()).toBe(true)
      stage.dispatchEvent(new Event('pointerdown', { bubbles: true }))
      expect(ui().selection).toBe(selection)
      expect(selectionIsTheStorys()).toBe(false)
      expect(enabled('run.stepForward.page')).toBe(false)
      expect(enabled('arrange.liftUp')).toBe(true)
      press('PageUp')
      expect(node('x').lift).toBeGreaterThan(0)
      expect(run().beat).toBe(1)
    } finally {
      stage.remove()
      bar.remove()
    }
  })

  it('is the person’s own again as soon as they select it, or anything else', () => {
    stageSelects('x')
    select(['x'])
    expect(selectionIsTheStorys()).toBe(false)
    expect(enabled('run.stepForward.page')).toBe(false)
    expect(commandUnavailable('arrange.liftUp')).toBe('Select a shape first')
    press('PageUp')
    expect(node('x').lift).toBeGreaterThan(0)
    expect(run().beat).toBe(1)
    stageSelects('x')
    select(['x', 'y'])
    expect(selectionIsTheStorys()).toBe(false)
    stageSelects('x')
    ui().clearSelection()
    expect(selectionIsTheStorys()).toBe(false)
    expect(enabled('run.stepForward.page')).toBe(true)
  })

  it('is only what the stage selects by itself, at the end of a swap, while a story is being stepped through', () => {
    // A click on a steady stage is the person's.
    select(['x'])
    expect(selectionIsTheStorys()).toBe(false)
    // A shape with no diagram inside is never one the stage came out of.
    stageSelects('y')
    expect(selectionIsTheStorys()).toBe(false)
    // Added to what was selected already: not the stage's doing.
    select(['w'])
    useUI.getState().select({ nodeIds: ['x'] }, { additive: true })
    expect(selectionIsTheStorys()).toBe(false)
    // No step of a story in hand: someone who is drawing came out of the shape with Escape.
    run().restart()
    expect(run().beat).toBe(-1)
    stageSelects('x')
    expect(selectionIsTheStorys()).toBe(false)
    expect(enabled('run.stepForward.page')).toBe(false)
    expect(enabled('arrange.liftUp')).toBe(true)
  })

  it('is never there in Basic, where Page Up lifts the shape a diagram was left through as it always did', () => {
    stageSelects('x')
    basic()
    expect(selectionIsTheStorys()).toBe(false)
    expect(enabled('arrange.liftUp')).toBe(true)
    press('PageUp')
    expect(node('x').lift).toBeGreaterThan(0)
    // And one made in Basic is not the story's back in AI factory.
    stageSelects('x')
    useUI.setState({ appMode: 'factory' })
    expect(selectionIsTheStorys()).toBe(false)
  })
})

/** Section 11, point 10: the playback commands run while the stage swaps one diagram for another. */
describe('the playback while the stage swaps diagrams', () => {
  // With a debugger's four steps (src/ui/runDebug/commands.ts): a second press made while the stage is on its way into a diagram is not lost.
  const DURING_SWAP = ['run.toggle', 'run.restart', 'run.stepForward', 'run.stepForward.page', 'run.stepBack', 'run.stepBack.page', 'run.faster', 'run.slower', 'debug.over', 'debug.into', 'debug.out', 'debug.back']
  // And "Go back" and "Go forward" (src/ui/visited/commands.ts): a press made while the stage travels moves the place asked for, and is not lost.
  DURING_SWAP.push('visited.back', 'visited.forward')
  const swapping = (on: boolean) => useUI.setState({ diagramTransition: on ? 'leaving' : null })

  beforeEach(() => void resetApp(chain()))
  // A key pressed during a swap starts a "word" that the registry drops whole: a press of the pointer ends it, so
  // that the keys of the next test are not taken for the rest of it.
  afterEach(() => void window.dispatchEvent(new Event('pointerdown')))

  it('marks the eight commands that only move the playhead, and no other command but the twins they have while presenting', () => {
    const marked = allCommands().filter((command) => command.duringSwap).map((command) => command.id)
    const twin = (id: string) => id.endsWith('.present')
    expect(marked.filter((id) => !twin(id)).sort()).toEqual([...DURING_SWAP].sort())
    // A clicker's keys while presenting (../present.ts): each is the twin of one of the eight.
    for (const id of marked.filter(twin)) expect(DURING_SWAP, id).toContain(id.replace(/\.present$/, ''))
  })

  it('goes on stepping while the apostrophe is held through a swap', () => {
    press("'")
    swapping(true)
    press("'", document.body, { repeat: true })
    press("'", document.body, { repeat: true })
    expect(run().beat).toBe(2)
    press(';', document.body, { repeat: true })
    expect(run().beat).toBe(1)
    swapping(false)
    // The keys that follow the swap without a pause are not dropped as the end of a word either.
    press(';', document.body, { repeat: true })
    expect(run().beat).toBe(0)
  })

  it('steps with Page Down and Page Up, plays, pauses, changes the speed and goes back to the start during a swap', () => {
    swapping(true)
    press('PageDown')
    press('PageDown')
    expect(run().beat).toBe(1)
    press('PageUp')
    expect(run().beat).toBe(0)
    press('Space')
    expect(run().playing).toBe(true)
    press('Space')
    expect(run().playing).toBe(false)
    press('.')
    expect(run().speed).toBe(2)
    press(',')
    expect(run().speed).toBe(1)
    press('Shift+P')
    expect(run().beat).toBe(-1)
  })

  it('still holds back what edits or changes the run: E, 8, Shift+M, 9 and Y wait for the swap to end', () => {
    press("'")
    const before = { items: run().run!.items.length, overlay: ui().lens.build, dock: ui().dock.build.open }
    swapping(true)
    for (const chord of ['E', '8', 'Shift+M', '9', 'Y']) expect(press(chord).defaultPrevented, chord).toBe(true)
    expect(run().run!.items.length).toBe(before.items)
    expect(run()).toMatchObject({ followCase: null, comparing: null })
    expect(ui().lens.build).toBe(before.overlay)
    expect(ui().dock.build.open).toBe(before.dock)
  })

  it('never runs while the stage cannot be seen', () => {
    press("'")
    const release = holdInput('test: the graphics are gone')
    try {
      press("'")
      press('PageDown')
      press('Space')
      expect(run()).toMatchObject({ beat: 0, playing: false })
    } finally {
      release()
    }
    press("'")
    expect(run().beat).toBe(1)
  })

  it('keeps the mark when the keys go and come back with the interface', () => {
    basic()
    for (const id of DURING_SWAP) expect(getCommand(id)?.duringSwap, id).toBe(true)
    useUI.setState({ appMode: 'factory' })
    for (const id of DURING_SWAP) expect(getCommand(id)?.duringSwap, id).toBe(true)
    swapping(true)
    press("'")
    expect(run().beat).toBe(0)
  })
})

describe('following, comparing and keeping a run', () => {
  it('waits for a run before it follows anything', () => {
    expect(enabled('run.follow')).toBe(false)
    expect(commandUnavailable('run.follow')).toMatch(/^There is no run yet\. Play the scenario first \(Space\)$/)
    press('8')
    expect(run().followCase).toBeNull()
  })

  it('follows the first piece of work with 8, and stops following on the second press', () => {
    press("'")
    const first = run().run!.items[0].case
    press('8')
    expect(run().followCase).toBe(first)
    expect(checked('run.follow')).toBe(true)
    press('8')
    expect(run().followCase).toBeNull()
    expect(checked('run.follow')).toBe(false)
  })

  it('follows the piece of work the pointer is over, when the stage says there is one', () => {
    ui().setScenario('builtin:day')
    press("'")
    const cases = [...new Set(run().run!.items.filter((item) => !item.call).map((item) => item.case))]
    expect(cases.length).toBeGreaterThan(1)
    setPointedWork(cases[1])
    press('8')
    expect(run().followCase).toBe(cases[1])
    // Still over the same one: the second press stops following.
    press('8')
    expect(run().followCase).toBeNull()
  })

  it('compares with the factory as drawn on Shift+M, and stops comparing on the second press', () => {
    // A scenario that changes something: there is a factory as drawn to set the run beside.
    ui().setScenario(useDoc.getState().addScenario({ name: 'A slow day', changes: [{ target: { node: 'b' }, set: { takes: 600 } }] }))
    const compare = vi.fn()
    const real = run().compare
    useRun.setState({ compare })
    press('Shift+M')
    expect(compare).toHaveBeenLastCalledWith('asDrawn')
    useRun.setState({ comparing: { what: 'asDrawn', whatIf: null, name: 'The factory as drawn', summary: {} as never, run: null } })
    expect(checked('run.compare')).toBe(true)
    press('Shift+M')
    expect(compare).toHaveBeenLastCalledWith(null)
    useRun.setState({ compare: real, comparing: null })
  })

  it('holds the camera on the piece of work Observe has in hand with 8, lets it go on the second press, and never changes what is in hand', () => {
    ui().setScenario('builtin:day')
    ui().setFactoryView('observe')
    press("'")
    const cases = [...new Set(run().run!.items.filter((item) => !item.call).map((item) => item.case))]
    expect(cases.length).toBeGreaterThan(1)
    // Observe takes a piece of work in hand without the camera (a pick in its list).
    run().follow(cases[1], { camera: false })
    expect(run()).toMatchObject({ followCase: cases[1], cameraHeld: false })
    expect(checked('run.follow')).toBe(false)
    expect(commandMeta('run.follow')?.hint).toBeTypeOf('function')
    press('8')
    expect(run()).toMatchObject({ followCase: cases[1], cameraHeld: true })
    expect(checked('run.follow')).toBe(true)
    press('8')
    expect(run()).toMatchObject({ followCase: cases[1], cameraHeld: false })
    expect(checked('run.follow')).toBe(false)
    // The pointer over another piece of work changes nothing: what is in hand is the view's to change.
    setPointedWork(cases[0])
    press('8')
    expect(run()).toMatchObject({ followCase: cases[1], cameraHeld: true })
    press('8')
    expect(run()).toMatchObject({ followCase: cases[1], cameraHeld: false })
    setPointedWork(null)
    // Taken in hand with the camera (a click on its tile on the stage): the press lets the camera go, no more.
    run().follow(cases[0])
    expect(run()).toMatchObject({ followCase: cases[0], cameraHeld: true })
    press('8')
    expect(run()).toMatchObject({ followCase: cases[0], cameraHeld: false })
    // The person took the camera back by moving it: the press holds it on the same piece of work again.
    press('8')
    expect(run()).toMatchObject({ followCase: cases[0], cameraHeld: true })
  })

  it('follows as everywhere while Observe has nothing in hand, and from then on only moves the camera', () => {
    ui().setScenario('builtin:day')
    ui().setFactoryView('observe')
    press("'")
    const first = run().run!.items.find((item) => !item.call && item.parent === null)!.case
    expect(run().followCase).toBeNull()
    expect(checked('run.follow')).toBe(false)
    press('8')
    expect(run()).toMatchObject({ followCase: first, cameraHeld: true })
    press('8')
    expect(run()).toMatchObject({ followCase: first, cameraHeld: false })
    // In the three other views the second press stops following, as the table of 7.1 says.
    for (const view of ['build', 'story', 'simulate'] as const) {
      ui().setFactoryView(view)
      run().follow(first, { camera: false })
      expect(checked('run.follow'), view).toBe(true)
      press('8')
      expect(run().followCase, view).toBeNull()
      expect(checked('run.follow'), view).toBe(false)
    }
  })

  it('says what a press of 8 does now, for the button that runs it', () => {
    ui().setScenario('builtin:day')
    press("'")
    const first = run().run!.items.find((item) => !item.call && item.parent === null)!.case
    expect(followSays()).toBe('Follow a piece of work')
    run().follow(first)
    expect(followSays()).toBe('Stop following')
    ui().setFactoryView('observe')
    expect(followSays()).toBe('Let the camera go')
    run().holdCamera(false)
    expect(followSays()).toBe('Hold the camera on this piece of work')
    run().follow(null)
    expect(followSays()).toBe('Follow a piece of work')
  })

  it('has nothing to compare with while the scenario changes nothing, and says so; a change of its own, a what-if or a comparison brings the key back', () => {
    expect(openScenario().changes).toEqual([])
    for (const view of FACTORY_VIEWS) {
      ui().setFactoryView(view)
      expect(enabled('run.compare'), view).toBe(false)
      expect(commandUnavailable('run.compare'), view).toBe('This scenario changes nothing, so there is nothing to compare with')
    }
    press('Shift+M')
    expect(run().comparing).toBeNull()
    expect(run().run).toBeNull()
    // Comparing already (with a kept run, say): the press stops it.
    useRun.setState({ comparing: { what: 'kept', whatIf: null, name: 'Run 1', summary: {} as never, run: null } })
    expect(enabled('run.compare')).toBe(true)
    press('Shift+M')
    expect(run().comparing).toBeNull()
    expect(enabled('run.compare')).toBe(false)
    // A scenario with a change of its own has the factory as drawn to be set beside.
    ui().setScenario(useDoc.getState().addScenario({ name: 'A slow day', changes: [{ target: { node: 'b' }, set: { takes: 600 } }] }))
    expect(enabled('run.compare')).toBe(true)
    expect(commandUnavailable('run.compare')).toBeUndefined()
    press('Shift+M')
    expect(run().comparing?.what).toBe('asDrawn')
    press('Shift+M')
    expect(run().comparing).toBeNull()
  })

  it('compares with “No what-if” on Shift+M while a what-if is on the stage, in every view, and with the factory as drawn while there is none', () => {
    const id = useDoc.getState().addScenario({
      name: 'With a what-if',
      changes: [{ target: { node: 'b' }, set: { takes: 600 } }],
      whatIfs: [{ id: 'w1', name: 'A second pair of hands', changes: [{ target: { node: 'b' }, set: { workers: 2 } }] }],
    })
    ui().setScenario(id)
    const compare = vi.fn()
    const real = run().compare
    try {
      for (const view of FACTORY_VIEWS) {
        ui().setFactoryView(view)
        // No what-if on the stage: the factory as drawn.
        useRun.setState({ compare })
        expect(getCommand('run.compare')!.title, view).toBe('Compare with the drawing without this scenario’s changes')
        expect(commandHint('run.compare'), view).toBe('Again: stop comparing')
        press('Shift+M')
        expect(compare, view).toHaveBeenLastCalledWith('asDrawn')
        // With one on the stage the question is what the what-if changed (5.3), and the command is called so.
        useRun.setState({ compare: real })
        run().setWhatIf('w1')
        expect(run().whatIf, view).toBe('w1')
        useRun.setState({ compare, comparing: null })
        expect(getCommand('run.compare')!.title, view).toBe('Compare with no what-if')
        expect(checked('run.compare'), view).toBe(false)
        expect(commandHint('run.compare'), view).toBe('Again: stop comparing')
        press('Shift+M')
        expect(compare, view).toHaveBeenLastCalledWith('noWhatIf')
        // The second press stops comparing, whatever it was compared with.
        useRun.setState({ comparing: { what: 'noWhatIf', whatIf: null, name: 'No what-if', summary: {} as never, run: null } })
        expect(getCommand('run.compare')!.title, view).toBe('Compare with no what-if')
        expect(checked('run.compare'), view).toBe(true)
        expect(commandHint('run.compare'), view).toBe('Again: stop comparing')
        press('Shift+M')
        expect(compare, view).toHaveBeenLastCalledWith(null)
        // Set beside the factory as drawn by other means: that is what is ticked, and what the title names.
        useRun.setState({ comparing: { what: 'asDrawn', whatIf: null, name: 'As drawn', summary: {} as never, run: null } })
        expect(getCommand('run.compare')!.title, view).toBe('Compare with the drawing without this scenario’s changes')
        // Beside anything else the title says what the key compares with, and the hint what the run is beside now.
        useRun.setState({ comparing: { what: 'kept', whatIf: null, name: 'Run 1', summary: {} as never, run: null } })
        expect(getCommand('run.compare')!.title, view).toBe('Compare with no what-if')
        expect(commandHint('run.compare'), view).toBe('Now beside “Run 1”. Again: stop comparing')
        useRun.setState({ compare: real, comparing: null })
        run().setWhatIf(null)
        expect(getCommand('run.compare')!.title, view).toBe('Compare with the drawing without this scenario’s changes')
      }
      // The title is the registry's own, as the title of key 8 is: in its place, with its key, and in Basic without it.
      run().setWhatIf('w1')
      useRun.setState({ comparing: null })
      expect(getCommand('run.compare')).toMatchObject({ title: 'Compare with no what-if', keys: ['Shift+M'] })
      expect(paletteRows(allCommands(), 'compare with no what-if')[0]).toMatchObject({ type: 'command', command: { id: 'run.compare', title: 'Compare with no what-if' }, checked: false })
      const ids = () => allCommands().map((command) => command.id)
      expect(ids().indexOf('run.compare')).toBe(ids().indexOf('run.follow') + 1)
      basic()
      expect(getCommand('run.compare')!.title).toBe('Compare with no what-if')
      expect(getCommand('run.compare')!.keys).toBeUndefined()
      ui().setAppMode('factory')
      expect(getCommand('run.compare')).toMatchObject({ title: 'Compare with no what-if', keys: ['Shift+M'] })
      run().setWhatIf(null)
      expect(getCommand('run.compare')!.title).toBe('Compare with the drawing without this scenario’s changes')
    } finally {
      useRun.setState({ compare: real, comparing: null })
    }
  })

  it.each(['Compare with the drawing without this scenario’s changes', 'Compare with no what-if'])('answers “%s” typed whole as the first row of the list, whichever of its two titles the command has', (title) => {
    const id = useDoc.getState().addScenario({
      name: 'With a what-if',
      changes: [{ target: { node: 'b' }, set: { takes: 600 } }],
      whatIfs: [{ id: 'w1', name: 'A second pair of hands', changes: [{ target: { node: 'b' }, set: { workers: 2 } }] }],
    })
    ui().setScenario(id)
    const first = (): string | undefined => paletteRows(allCommands(), title.toLowerCase()).find((row): row is PaletteItem => row.type === 'command')?.command.id
    const withNone = getCommand('run.compare')!.title
    expect(first()).toBe('run.compare')
    // With a what-if shown the command has its other title, and the one it had is still typed.
    run().setWhatIf('w1')
    expect(getCommand('run.compare')!.title).not.toBe(withNone)
    expect(first()).toBe('run.compare')
    run().setWhatIf(null)
  })

  it('turns “was” off and on with Shift+M while a what-if is on the stage, in Simulate and in Observe, though the scenario changes nothing itself', () => {
    const id = useDoc.getState().addScenario({
      name: 'With a what-if',
      whatIfs: [{ id: 'w1', name: 'A second pair of hands', changes: [{ target: { node: 'b' }, set: { workers: 2 } }] }],
    })
    ui().setScenario(id)
    for (const view of ['simulate', 'observe'] as const) {
      ui().setFactoryView(view)
      run().setWhatIf('w1')
      // Whatever the runtime compares by itself when a what-if comes onto the stage: start from none.
      run().compare(null)
      expect(enabled('run.compare'), view).toBe(true)
      press('Shift+M')
      expect(run().comparing?.what, view).toBe('noWhatIf')
      expect(checked('run.compare'), view).toBe(true)
      press('Shift+M')
      expect(run().comparing, view).toBeNull()
      press('Shift+M')
      expect(run().comparing?.what, view).toBe('noWhatIf')
      run().compare(null)
      run().setWhatIf(null)
      expect(enabled('run.compare'), view).toBe(false)
    }
  })

  it('only holds the camera with 8 where the lead is alone on the stage, in Build, Story and Simulate, and says so in its title', () => {
    const title = 'Follow the piece of work under the pointer, or the first'
    ui().setScenario('builtin:day')
    expect(getCommand('run.follow')!.title).toBe(title)
    run().setPart('lead')
    press("'")
    const real = { holdCamera: run().holdCamera, follow: run().follow }
    const hold = vi.fn()
    const follow = vi.fn()
    try {
      for (const view of ['build', 'story', 'simulate'] as const) {
        ui().setFactoryView(view)
        expect(getCommand('run.follow'), view).toMatchObject({ title: 'Hold the camera on the piece of work', keys: ['8'] })
        expect(followSays(), view).toBe('Hold the camera on the piece of work')
        expect(commandHint('run.follow'), view).toBe('The camera keeps the step it is at in view')
        expect(checked('run.follow'), view).toBe(false)
        useRun.setState({ holdCamera: hold, follow })
        // The pointer over a piece of work changes nothing: there is nothing to choose.
        setPointedWork(run().run!.items[0].case)
        press('8')
        expect(hold, view).toHaveBeenCalledTimes(1)
        expect(hold, view).toHaveBeenLastCalledWith()
        expect(follow, view).not.toHaveBeenCalled()
        setPointedWork(null)
        // Held: the command is ticked, and the next press lets the camera go.
        useRun.setState({ ...real, cameraHeld: true })
        expect(checked('run.follow'), view).toBe(true)
        expect(followSays(), view).toBe('Let the camera go')
        expect(commandHint('run.follow'), view).toBe('Again: let the camera go')
        useRun.setState({ cameraHeld: false })
        hold.mockClear()
      }
      // Observe reads a piece of work that is followed: with none in hand the key follows the lead, as it does there.
      ui().setFactoryView('observe')
      expect(getCommand('run.follow')!.title).toBe(title)
      press('8')
      expect(run().followCase).toBe(runReader()!.cases().find((one) => one.lead)!.case)
      expect(getCommand('run.follow')!.title).toBe('Hold the camera on this piece of work')
      run().follow(null)
      // With the load on the stage there is a piece of work to choose: the key follows, as the core's table has it.
      ui().setFactoryView('build')
      run().setPart('load')
      expect(getCommand('run.follow')!.title).toBe(title)
      expect(followSays()).toBe('Follow a piece of work')
      expect(commandHint('run.follow')).toBe('Again: stop following')
      // The title is the registry's own: in Basic the command has it and no key, and both come back.
      run().setPart('lead')
      expect(getCommand('run.follow')!.title).toBe('Hold the camera on the piece of work')
      basic()
      expect(getCommand('run.follow')).toMatchObject({ title })
      expect(getCommand('run.follow')!.keys).toBeUndefined()
      ui().setAppMode('factory')
      expect(getCommand('run.follow')).toMatchObject({ title: 'Hold the camera on the piece of work', keys: ['8'] })
      expect(allCommands().map((command) => command.id).indexOf('run.follow')).toBe(allCommands().map((command) => command.id).indexOf('run.sendOne') + 1)
    } finally {
      useRun.setState(real)
      setPointedWork(null)
      run().setPart('load')
    }
  })

  it('follows a piece of work as before once more work was sent into the lead’s part by hand: there is one to choose', () => {
    ui().setScenario('builtin:day')
    run().setPart('lead')
    vi.useFakeTimers()
    try {
      press("'")
      expect(getCommand('run.follow')!.title).toBe('Hold the camera on the piece of work')
      press('E')
      // The run is worked out again with it a moment after it was sent.
      vi.advanceTimersByTime(1000)
      expect(run().run!.items.filter((item) => !item.call && item.parent === null).length).toBeGreaterThan(1)
      expect(getCommand('run.follow')!.title).toBe('Follow the piece of work under the pointer, or the first')
      press('8')
      expect(run().followCase).not.toBeNull()
      press('8')
      expect(run().followCase).toBeNull()
    } finally {
      vi.useRealTimers()
      run().clearExtra()
      run().setPart('load')
    }
  })

  it('has no other luck to offer a single piece of work, and says so: the lead’s part, and a scenario with no load', () => {
    // "A working day" sends a stream: what its load does is drawn by chance.
    press("'")
    expect(enabled('run.again')).toBe(true)
    try {
      // The lead alone goes the main way everywhere (4.3).
      run().setPart('lead')
      expect(enabled('run.again')).toBe(false)
      expect(commandUnavailable('run.again')).toBe('One piece of work goes the main way: chance plays no part')
      const seed = run().run!.seed
      expect(runCommand('run.again')).toBe(false)
      expect(run().run!.seed).toBe(seed)
      run().setPart('load')
      expect(enabled('run.again')).toBe(true)
      // A scenario that sends one piece of work has no load: its lead stays on the stage, and it is the same.
      ui().setScenario(useDoc.getState().addScenario({ name: 'One ticket' }))
      press("'")
      expect(run().part).toBe('lead')
      expect(enabled('run.again')).toBe(false)
      expect(commandUnavailable('run.again')).toBe('One piece of work goes the main way: chance plays no part')
      // Forty at once is a load: chance has its part again.
      ui().setScenario(useDoc.getState().addScenario({ name: 'Forty tickets', starts: [{ at: { node: 'a' }, when: 0, count: 40 }] }))
      run().setPart('load')
      press("'")
      expect(run().part).toBe('load')
      expect(enabled('run.again')).toBe(true)
      const before = run().run!.seed
      expect(runCommand('run.again')).toBe(true)
      expect(run().run!.seed).not.toBe(before)
    } finally {
      run().clearExtra()
      run().setPart('load')
    }
  })

  it('says of a tour that nothing travels in it, not that one piece of work goes the main way; work sent into it by hand is one', () => {
    // A tour (2.3): its steps are all captions and it lists nothing, so it has no lead.
    const tour = useDoc.getState().addScenario({ name: 'Part by part', steps: [{ id: 't1', hops: [], say: 'Work comes in here.', at: { node: 'a' } }] })
    ui().setScenario(tour)
    vi.useFakeTimers()
    try {
      for (const view of ['build', 'simulate'] as const) {
        ui().setFactoryView(view)
        run().setPart(view === 'build' ? 'lead' : 'load')
        press("'")
        // With no load the lead's part stays on the stage, in Simulate too: nothing travels in it.
        expect(run().part, view).toBe('lead')
        expect(enabled('run.again'), view).toBe(false)
        expect(commandUnavailable('run.again'), view).toBe('This scenario is a tour: chance plays no part')
        // The tour's other sentence, of the same command file, begins the same way.
        expect(commandUnavailable('scenario.fromHere'), view).toBe('This scenario is a tour: nothing travels, so there is no path to keep')
      }
      // Work sent by hand does travel: one piece of work, which goes the main way.
      press('E')
      vi.advanceTimersByTime(1000)
      expect(run().run!.items.filter((item) => !item.call && item.parent === null)).toHaveLength(1)
      expect(enabled('run.again')).toBe(false)
      expect(commandUnavailable('run.again')).toBe('One piece of work goes the main way: chance plays no part')
    } finally {
      vi.useRealTimers()
      run().clearExtra()
      run().setPart('load')
    }
  })

  it('runs the scenario again with other luck', () => {
    press("'")
    const seed = run().run!.seed
    expect(runCommand('run.again')).toBe(true)
    expect(run().run!.seed).not.toBe(seed)
  })

  it('keeps a run in the diagram and says under which name; with no run there is nothing to keep', () => {
    expect(enabled('run.keep')).toBe(false)
    expect(commandUnavailable('run.keep')).toMatch(/^There is no run yet\. Play the scenario first \(Space\)$/)
    press("'")
    expect(runCommand('run.keep')).toBe(true)
    expect(factoryOf(doc()).kept.map((kept) => kept.name)).toEqual(['Run 1'])
    expect(toasts()).toEqual(['Kept as “Run 1”, to compare with later.'])
  })

  it('says a kept run of a long name by its first thirty-nine letters and the ellipsis', () => {
    press("'")
    // The command keeps a run as "Run 1": a long name is one that the store was handed.
    const keep = run().keep
    useRun.setState({ keep: () => keep(LONG_NAME) })
    try {
      expect(runCommand('run.keep')).toBe(true)
    } finally {
      useRun.setState({ keep })
    }
    expect(factoryOf(doc()).kept.at(-1)?.name).toBe(LONG_NAME)
    expect(toasts()).toEqual([`Kept as “${LONG_NAME_CUT}”, to compare with later.`])
  })

  it('saves the run through the persistence module, once there is a run', () => {
    expect(enabled('run.save')).toBe(false)
    expect(commandUnavailable('run.save')).toMatch(/^There is no run yet/)
    expect(runCommand('run.save')).toBe(false)
    expect(saveRunToFile).not.toHaveBeenCalled()
    press("'")
    expect(runCommand('run.save')).toBe(true)
    expect(saveRunToFile).toHaveBeenCalledTimes(1)
    expect(saveRunToFile).toHaveBeenCalledWith(run().run)
  })
})

describe('the lens, the panel and the dock', () => {
  it('steps through the lenses with 9, in the open view only: one that needs a run is passed over while there is none', () => {
    expect(ui().lens.build).toBe('none')
    expect(run().run).toBeNull()
    // Waiting, how busy, cost, time and outcomes have nothing to show yet (2.7).
    const withoutRun = FACTORY_LENSES.filter((lens) => !['waiting', 'load', 'cost', 'time', 'outcomes'].includes(lens))
    const seen: string[] = []
    for (let i = 0; i < withoutRun.length; i++) {
      press('9')
      seen.push(ui().lens.build)
    }
    expect(seen).toEqual([...withoutRun.slice(1), 'none'])
    expect(ui().lens.story).toBe('none')
    // The legend names the lens in use (2.7): with the interface showing, a step says nothing more.
    expect(toasts()).toEqual([])
    expect(commandHint('factory.lens.next')).toBe('Now nothing. Next: numbers')
  })

  it('says the lens in a toast only while neither the legend nor its plate in the scene is on screen', () => {
    ui().setShowUI(false)
    press('9')
    expect(toasts()).toEqual([`${SHAPES_SHOW}: Numbers`])
    // As the legend writes it, by the legend's own writer: the two never differ by a capital.
    expect(toasts()).toEqual([legendTitle('setup')])
    // Each message takes the place of the one before.
    press('9')
    expect(toasts()).toEqual([`${SHAPES_SHOW}: Who does the work`])
    // While presenting, and while a picture or a video is captured, the legend is a plate in the scene.
    useUI.setState({ presenting: true })
    expect(runCommand('factory.lens.next')).toBe(true)
    expect(ui().lens.build).toBe('memory')
    expect(toasts()).toEqual([`${SHAPES_SHOW}: Who does the work`])
    useUI.setState({ presenting: false, exporting: true })
    expect(runCommand('factory.lens.next')).toBe(true)
    expect(ui().lens.build).toBe('unattended')
    expect(toasts()).toEqual([`${SHAPES_SHOW}: Who does the work`])
    useUI.setState({ exporting: false })
  })

  it('steps through every lens with 9 while a run is on the stage', () => {
    press("'")
    expect(run().run).not.toBeNull()
    expect(ui().lens.build).toBe('none')
    const seen: string[] = []
    for (let i = 0; i < FACTORY_LENSES.length; i++) {
      press('9')
      seen.push(ui().lens.build)
    }
    expect(seen).toEqual([...FACTORY_LENSES.slice(1), 'none'])
    ui().setLens('people')
    expect(commandHint('factory.lens.next')).toBe('Now people. Next: waiting')
    press('9')
    expect(ui().lens.build).toBe('waiting')
    expect(toasts()).toEqual([])
  })

  it('greys a lens that reads a run while none is on the stage, and says what it waits for', () => {
    const waits = FACTORY_LENSES.filter((lens) => !enabled(`factory.lens.${lens}`))
    expect(waits).toEqual(['waiting', 'load', 'cost', 'time', 'outcomes'])
    for (const lens of waits) expect(commandUnavailable(`factory.lens.${lens}`), lens).toBe('This is read from a run. Play the scenario first (Space)')
    expect(runCommand('factory.lens.cost')).toBe(false)
    expect(ui().lens.build).toBe('none')
    // The lens a view starts on stays ticked while it waits: Observe opens on time.
    ui().setFactoryView('observe')
    expect(checked('factory.lens.time')).toBe(true)
    expect(enabled('factory.lens.time')).toBe(false)
    // With a run on the stage every lens can be chosen, and none says anything.
    press("'")
    expect(FACTORY_LENSES.filter((lens) => !enabled(`factory.lens.${lens}`))).toEqual([])
    expect(commandUnavailable('factory.lens.cost')).toBeUndefined()
    expect(runCommand('factory.lens.cost')).toBe(true)
    expect(ui().lens.observe).toBe('cost')
  })

  it('says “on shapes” in no title and no description: only as words a lens is found by', () => {
    for (const id of ['factory.lens.next', ...FACTORY_LENSES.map((lens) => `factory.lens.${lens}`)]) {
      expect(getCommand(id)!.title, id).not.toMatch(/on shapes/i)
      expect(commandHint(id) ?? '', id).not.toMatch(/on shapes/i)
      expect(getCommand(id)!.keywords, id).toMatch(/\bon shapes\b/)
    }
  })

  it('has a command for each lens, ticked when it is the one in use', () => {
    press("'")
    expect(runCommand('factory.lens.cost')).toBe(true)
    expect(ui().lens.build).toBe('cost')
    expect(FACTORY_LENSES.filter((lens) => checked(`factory.lens.${lens}`))).toEqual(['cost'])
    ui().setFactoryView('observe')
    expect(FACTORY_LENSES.filter((lens) => checked(`factory.lens.${lens}`))).toEqual(['time'])
    expect(runCommand('factory.lens.memory')).toBe(true)
    expect(ui().lens).toMatchObject({ build: 'cost', observe: 'memory' })
    expect(getCommand('factory.lens.memory')?.title).toBe(`${SHAPES_SHOW}: memory and context`)
    expect(getCommand('factory.lens.by')?.title).toBe(`${SHAPES_SHOW}: who does the work`)
  })

  it('shows the view’s own panel with Shift+J, and Design again on the second press', () => {
    const takeBack = registerFactoryView('story', { Panel: () => null, Dock: SomeDock })
    try {
      ui().setFactoryView('story')
      press('Shift+J')
      expect(ui().sidePanel).toBe('view')
      expect(checked('factory.panel')).toBe(true)
      press('Shift+J')
      expect(ui().sidePanel).toBe('design')
      expect(checked('factory.panel')).toBe(false)
      // Asked for with the interface hidden, the panel brings the interface back.
      ui().setSidePanel('view')
      ui().setShowUI(false)
      expect(checked('factory.panel')).toBe(false)
      press('Shift+J')
      expect(ui()).toMatchObject({ showUI: true, sidePanel: 'view' })
      expect(toasts()).toEqual([])
    } finally {
      takeBack()
    }
  })

  it('goes to Design where the view has no panel of its own, and says so when Design is in front already', () => {
    // Build: Design is its panel. From the chat with an agent the key goes there.
    ui().setSidePanel('agent')
    press('Shift+J')
    expect(ui().sidePanel).toBe('view')
    expect(checked('factory.panel')).toBe(false)
    expect(toasts()).toEqual([])
    // With Design showing there is nothing to change: the key answers in words, and is never ticked.
    press('Shift+J')
    expect(ui().sidePanel).toBe('view')
    expect(toasts()).toEqual(['Design is the Build view’s panel.'])
    ui().setSidePanel('design')
    ui().setFactoryView('observe')
    press('Shift+J')
    expect(toasts().at(-1)).toBe('Design is the Observe view’s panel.')
    expect(checked('factory.panel')).toBe(false)
  })

  it('counts the layers and the properties as showing while the view’s tab is asked for and Design is what shows', () => {
    ui().setSidePanel('view')
    expect(getCommand('view.panel.layers')!.checked?.()).toBe(true)
    expect(runCommand('view.panel.layers')).toBe(true)
    expect(ui().panels.layers).toBe(false)
    expect(ui().sidePanel).toBe('view')
  })

  it('opens and closes the dock of the open view with Y', () => {
    ui().setDock({ open: false })
    press('Y')
    expect(ui().dock.build.open).toBe(true)
    expect(checked('factory.dock')).toBe(true)
    expect(ui().dock.story.open).toBe(false)
    press('Y')
    expect(ui().dock.build.open).toBe(false)
  })

  it('prints the key of the dock only where it works: in the simple UI, where a typed letter starts the name of a shape, nothing prints it; with the letters given to the shortcuts it is printed again, with single-key shortcuts off it is not printed, and the advanced UI prints it as before', () => {
    const printed = () => shortcutLabel('factory.dock')
    expect(printed()).toBe('Y')
    startShell('lean')
    try {
      expect(printed()).toBeUndefined()
      chooseTypedLetters('shortcuts')
      expect(printed()).toBe('Y')
      chooseTypedLetters('find')
      expect(printed()).toBeUndefined()
      resetTypedLetters()
      setSingleKeysEnabled(false)
      expect(printed()).toBeUndefined()
    } finally {
      setSingleKeysEnabled(true)
      resetTypedLetters()
      startShell('full')
    }
    expect(printed()).toBe('Y')
  })

  it('has no dock to show for a view that put nothing there, and says so', () => {
    // Simulate has registered a panel and no dock: "Absent = the view has no dock" (src/ui/factory/slots.ts).
    const takeBack = registerFactoryView('simulate', { Panel: () => null })
    try {
      ui().setFactoryView('simulate')
      // What is remembered for the view says "open" (it had a dock once): there is still none to show.
      ui().setDock({ open: true })
      expect(enabled('factory.dock')).toBe(false)
      expect(checked('factory.dock')).toBe(false)
      expect(commandUnavailable('factory.dock')).toBe('Simulate has no panel under the drawing')
      expect(press('Y').defaultPrevented).toBe(true)
      expect(runCommand('factory.dock')).toBe(false)
      expect(ui().dock.simulate.open).toBe(true)
      ui().setDock({ open: false })
      press('Y')
      expect(ui().dock.simulate.open).toBe(false)
      const row = paletteRows(allCommands(), getCommand('factory.dock')!.title.toLowerCase()).find((item) => item.type === 'command' && item.command.id === 'factory.dock')
      expect(row).toMatchObject({ enabled: false, blocked: true, hint: 'Simulate has no panel under the drawing' })
      // The other views keep theirs, and the command is itself again the moment the view has a dock.
      ui().setFactoryView('build')
      expect(enabled('factory.dock')).toBe(true)
      ui().setFactoryView('simulate')
      registerFactoryView('simulate', { Dock: SomeDock })
      expect(enabled('factory.dock')).toBe(true)
      press('Y')
      expect(ui().dock.simulate.open).toBe(true)
      expect(checked('factory.dock')).toBe(true)
    } finally {
      takeBack()
    }
    // In Basic it says whose it is, as before.
    basic()
    expect(commandUnavailable('factory.dock')).toBe(FACTORY_ONLY)
  })
})

describe('scenarios', () => {
  it('goes to the next scenario with Shift+apostrophe and to the previous with Shift+semicolon, going round', () => {
    const a = useDoc.getState().addScenario({ name: 'Ticket to merge' })
    const b = useDoc.getState().addScenario({ name: 'A model outage' })
    const order = [a, b, ...BUILT_IN_SCENARIOS.map((scenario) => scenario.id)]
    expect(openScenario().id).toBe(a)
    const seen: string[] = []
    for (let i = 0; i < order.length; i++) {
      press("Shift+'")
      seen.push(openScenario().id)
    }
    expect(seen).toEqual([...order.slice(1), a])
    press('Shift+;')
    expect(openScenario().id).toBe(order.at(-1))
    press('Shift+;')
    expect(openScenario().id).toBe(order.at(-2))
    expect(toasts()).toEqual([])
  })

  it('goes round the scenarios that the picker lists: the built-in one is passed over while a scenario of the drawing bears its name, and is left from when it is the one in hand', () => {
    const a = useDoc.getState().addScenario({ name: 'Ticket to merge' })
    const copy = useDoc.getState().addScenario({ name: BUILT_IN_SCENARIOS[0].name })
    expect(openScenario().id).toBe(a)
    const seen: string[] = []
    for (const key of ["Shift+'", "Shift+'", 'Shift+;']) {
      press(key)
      seen.push(openScenario().id)
    }
    expect(seen).toEqual([copy, a, copy])
    ui().setScenario(BUILT_IN_SCENARIOS[0].id)
    press('Shift+;')
    expect(openScenario().id).toBe(copy)
    press("Shift+'")
    expect(openScenario().id).toBe(a)
  })

  it('names the scenario it went to when the strip is hidden with the interface', () => {
    ui().setShowUI(false)
    press("Shift+'")
    expect(toasts()).toEqual(['Scenario: A working day'])
  })

  it('opens the picker in the strip with the backslash, and not while the interface is hidden', async () => {
    const button = document.createElement('button')
    button.className = PICKER_BUTTON
    const clicked = vi.fn()
    button.addEventListener('click', clicked)
    document.body.append(button)
    press('\\')
    await vi.waitFor(() => expect(clicked).toHaveBeenCalledTimes(1))
    ui().setShowUI(false)
    expect(enabled('scenario.pick')).toBe(false)
    expect(commandUnavailable('scenario.pick')).toMatch(/^Show the interface first \(.+\)$/)
    press('\\')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(clicked).toHaveBeenCalledTimes(1)
    button.remove()
  })

  it('makes a new scenario, takes it in hand and opens its name for typing, as one undo step', () => {
    expect(runCommand('scenario.new')).toBe(true)
    expect(ownScenarios().map((scenario) => scenario.name)).toEqual(['Scenario 1'])
    expect(openScenario().id).toBe(ownScenarios()[0].id)
    expect(useShell.getState().renamingScenario).toBe(ownScenarios()[0].id)
    runCommand('scenario.new')
    expect(ownScenarios().map((scenario) => scenario.name)).toEqual(['Scenario 1', 'Scenario 2'])
    expect(openScenario().name).toBe('Scenario 2')
    useDoc.getState().undo()
    expect(ownScenarios().map((scenario) => scenario.name)).toEqual(['Scenario 1'])
  })

  it('duplicates the scenario in hand, a built-in one too, and takes the copy in hand', () => {
    ui().setScenario('builtin:day')
    expect(runCommand('scenario.duplicate')).toBe(true)
    expect(ownScenarios()).toHaveLength(1)
    expect(openScenario()).toMatchObject({ id: ownScenarios()[0].id, load: 'stream' })
    runCommand('scenario.duplicate')
    expect(ownScenarios()).toHaveLength(2)
    expect(openScenario().id).toBe(ownScenarios()[1].id)
  })

  it('does not rename or delete a built-in scenario, and says why', () => {
    expect(openScenario().id).toBe('builtin:day')
    expect(enabled('scenario.rename')).toBe(false)
    expect(commandUnavailable('scenario.rename')).toBe('A built-in scenario cannot be renamed. Duplicate it first')
    expect(enabled('scenario.delete')).toBe(false)
    expect(commandUnavailable('scenario.delete')).toBe('A built-in scenario cannot be deleted')
    expect(runCommand('scenario.delete')).toBe(false)
    expect(runCommand('scenario.rename')).toBe(false)
    expect(useShell.getState().renamingScenario).toBeNull()
  })

  it('renames a scenario of the diagram’s own where its name stands in the strip', () => {
    const id = useDoc.getState().addScenario({ name: 'Ticket to merge' })
    expect(enabled('scenario.rename')).toBe(true)
    expect(runCommand('scenario.rename')).toBe(true)
    expect(useShell.getState().renamingScenario).toBe(id)
    useShell.setState({ renamingScenario: null })
    ui().setShowUI(false)
    expect(enabled('scenario.rename')).toBe(false)
    expect(commandUnavailable('scenario.rename')).toMatch(/^Show the interface first \(.+\)$/)
  })

  it('says a deleted scenario of a long name by its first thirty-nine letters and the ellipsis', () => {
    ui().setScenario(useDoc.getState().addScenario({ name: LONG_NAME }))
    expect(openScenario().name).toBe(LONG_NAME)
    expect(runCommand('scenario.delete')).toBe(true)
    expect(toasts().at(-1)).toMatch(new RegExp(`^Deleted the scenario “${LONG_NAME_CUT}”\\. Undo \\(.+\\) brings it back\\.$`))
  })

  it('deletes the scenario in hand, takes its neighbour in hand, and undo brings it back', () => {
    const a = useDoc.getState().addScenario({ name: 'First' })
    const b = useDoc.getState().addScenario({ name: 'Second' })
    const c = useDoc.getState().addScenario({ name: 'Third' })
    ui().setScenario(b)
    expect(runCommand('scenario.delete')).toBe(true)
    expect(ownScenarios().map((scenario) => scenario.id)).toEqual([a, c])
    expect(openScenario().id).toBe(c)
    expect(toasts().at(-1)).toMatch(/^Deleted the scenario “Second”\. Undo \(.+\) brings it back\.$/)
    runCommand('scenario.delete')
    expect(openScenario().id).toBe(a)
    runCommand('scenario.delete')
    expect(ownScenarios()).toEqual([])
    expect(openScenario().id).toBe('builtin:day')
    useDoc.getState().undo()
    expect(ownScenarios().map((scenario) => scenario.id)).toEqual([a])
  })

  it('makes a copy of the scenario in hand with a load, for a working day and for a working week, and takes it in hand', () => {
    const a = useDoc.getState().addScenario({ name: 'Ticket to merge', about: 'One ticket', clock: { day: 2, hour: 10, lasts: 0, seed: 7 } })
    useDoc.getState().addScenario({ name: 'A model outage' })
    ui().setScenario(a)
    expect(runCommand('scenario.new.day')).toBe(true)
    // It comes after the one it was copied from.
    expect(ownScenarios().map((scenario) => scenario.name)).toEqual(['Ticket to merge', 'Ticket to merge, a working day', 'A model outage'])
    expect(openScenario()).toMatchObject({ id: ownScenarios()[1].id, about: 'One ticket', load: 'stream', clock: { day: 2, hour: 10, lasts: 8 * 3600, seed: 7 } })
    // The one it was copied from is as it was.
    expect(ownScenarios()[0]).toMatchObject({ id: a, load: 'one', clock: { lasts: 0 } })
    // One undo step.
    useDoc.getState().undo()
    expect(ownScenarios().map((scenario) => scenario.name)).toEqual(['Ticket to merge', 'A model outage'])
    ui().setScenario(a)
    runCommand('scenario.new.week')
    expect(openScenario()).toMatchObject({ name: 'Ticket to merge, a working week', load: 'stream', clock: { lasts: 5 * 86_400 } })
    // A name that is taken gets a number.
    ui().setScenario(a)
    runCommand('scenario.new.week')
    expect(openScenario().name).toBe('Ticket to merge, a working week 2')
    expect([commandHint('scenario.new.day'), commandHint('scenario.new.week')]).toEqual(['A copy that sends work for 8 hours', 'A copy that sends work for 5 days'])
  })

  it('makes it from a built-in scenario too: the copy is the diagram’s own, the last of its scenarios', () => {
    const builtIn = openScenario()
    expect(ownScenarios()).toEqual([])
    runCommand('scenario.new.week')
    expect(ownScenarios()).toHaveLength(1)
    expect(openScenario()).toMatchObject({ id: ownScenarios()[0].id, name: `${builtIn.name}, a working week`, load: 'stream', clock: { lasts: 5 * 86_400 } })
    expect(openScenario().id).not.toBe(builtIn.id)
  })

  it('does not say a length twice: a scenario called by that length keeps its name, with a number when the name is taken', () => {
    const day = useDoc.getState().addScenario({ name: 'A working day' })
    ui().setScenario(day)
    runCommand('scenario.new.day')
    expect(ownScenarios().map((scenario) => scenario.name)).toEqual(['A working day', 'A working day 2'])
    expect(openScenario()).toMatchObject({ name: 'A working day 2', load: 'stream', clock: { lasts: 8 * 3600 } })
  })

  it('puts the person back on the scenario a new one, a duplicate or a copy with a load was made from, when an undo takes it away', () => {
    useDoc.getState().addScenario({ name: 'First' })
    const second = useDoc.getState().addScenario({ name: 'Second' })
    for (const id of ['scenario.new', 'scenario.duplicate', 'scenario.new.day', 'scenario.new.week']) {
      ui().setScenario(second)
      expect(runCommand(id), id).toBe(true)
      expect(ownScenarios(), id).toHaveLength(3)
      const made = openScenario().id
      expect(made, id).not.toBe(second)
      // Not the diagram's first scenario, which is what is in hand when the one in hand is gone: the one they had.
      useDoc.getState().undo()
      expect(ownScenarios(), id).toHaveLength(2)
      expect(openScenario().id, id).toBe(second)
      // And a redo has the new one in hand again.
      useDoc.getState().redo()
      expect(openScenario().id, id).toBe(made)
      useDoc.getState().undo()
      expect(openScenario().id, id).toBe(second)
    }
  })

  it('has the new scenario in hand when “New scenario” returns, so that a view can go on from it', () => {
    expect(runCommand('scenario.new')).toBe(true)
    expect(openScenario().id).toBe(ownScenarios()[0].id)
    expect(ui().scenarioId).toBe(ownScenarios()[0].id)
  })
})

describe('a scenario from what is here (the specification’s 2.4 and 9.6)', () => {
  /** One of the engine's fixtures on the stage (15.3), in Build, with the part a view asked for. */
  function open(spec: CaseSpec, part: 'lead' | 'load' = 'lead'): void {
    resetApp(factoryDoc(spec.shapes, spec.connectors, spec.inner))
    run().setPart(part)
  }
  /** The connectors a scenario's steps travel, in order: of each step, its first hop. */
  const hops = (steps: ReadonlyArray<{ hops: ReadonlyArray<{ edge: string }> }>) => steps.map((step) => step.hops[0]?.edge)
  /** Of those, the hand-offs: the way the work itself went. */
  const handOffs = (steps: ReadonlyArray<{ hops: ReadonlyArray<{ edge: string }> }>) => hops(steps).filter((edge) => factoryGraph().links.get(edge ?? '')?.role === 'flow')
  const undoSteps = () => useDoc.getState().past.length

  afterEach(() => {
    vi.mocked(stepsFromRun).mockClear()
    vi.mocked(stepsFromSelection).mockClear()
    run().follow(null)
    run().setPart('load')
  })

  it('keeps the path the lead took as the story of the scenario in hand: in Build the press makes the run first, and a built-in scenario is copied', () => {
    open(ticketToPr())
    expect(openScenario().id).toBe('builtin:day')
    expect(run().run).toBeNull()
    expect(enabled('scenario.fromHere')).toBe(true)
    expect(commandHint('scenario.fromHere')).toBe('Kept in a copy of this scenario')
    const before = undoSteps()
    press('Shift+7')
    // A path needs a run (5.3): it was made, of the lead alone.
    expect(run().run).toMatchObject({ part: 'lead' })
    const own = ownScenarios()
    expect(own).toHaveLength(1)
    // The copy of "A working day" is the scenario in hand, and the steps are in it.
    expect(own[0]).toMatchObject({ name: 'A working day', load: 'stream' })
    expect(openScenario().id).toBe(own[0].id)
    expect(BUILT_IN_SCENARIOS[0].steps).toEqual([])
    const { steps } = own[0]
    // The main way: every hand-off the lead took, in order, and between them the calls its visits made.
    expect(handOffs(steps)).toEqual(['e1', 'e7', 'e8', 'e9', 'e11', 'e13', 'e15'])
    expect(steps.length).toBeGreaterThan(7)
    for (const step of steps) expect(step.say.trim(), step.id).not.toBe('')
    expect(toasts()).toEqual([`This path is now a story of ${steps.length} steps. Empty a caption to tell that step with the one before it.`])
    expect(ui().factoryView).toBe('build')
    // The run on the stage is the told one now, of the same piece of work.
    expect(run().run!.scenario.steps).toHaveLength(steps.length)
    // One undo step for the copy and its steps together.
    expect(undoSteps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(ownScenarios()).toEqual([])
    expect(openScenario().id).toBe('builtin:day')
  })

  it('says a scenario told “as it went” of work of a long name by its first thirty-nine letters and the ellipsis', () => {
    open(ticketToPr())
    ui().setScenario(useDoc.getState().addScenario({ name: 'One ticket', starts: [{ at: { node: 'ticket' }, when: 0, label: LONG_NAME }] }))
    press('Shift+7')
    press('Shift+7')
    const again = ownScenarios()[1]
    expect(again.name.startsWith(LONG_NAME.slice(0, 60))).toBe(true)
    expect(toasts().at(-1)).toBe(`Made the scenario “${LONG_NAME_CUT}”, told in ${again.steps.length} steps.`)
  })

  it('writes the steps into a scenario of the diagram’s own that has none; one that has steps is left as it is, and the lead is told as a scenario of its own', () => {
    open(ticketToPr())
    const mine = useDoc.getState().addScenario({ name: 'One ticket' })
    ui().setScenario(mine)
    const before = undoSteps()
    press('Shift+7')
    expect(ownScenarios()).toHaveLength(1)
    const told = ownScenarios()[0]
    expect(told.id).toBe(mine)
    expect(handOffs(told.steps)).toEqual(['e1', 'e7', 'e8', 'e9', 'e11', 'e13', 'e15'])
    expect(undoSteps()).toBe(before + 1)
    expect(toasts().at(-1)).toMatch(/^This path is now a story of \d+ steps\. Empty a caption to tell that step with the one before it\.$/)
    // The scenario has a story now: the same key makes another scenario and leaves this one alone.
    const lead = runReader()!.cases().find((one) => one.lead)!
    expect(commandHint('scenario.fromHere')).toBe('As a story of its own')
    press('Shift+7')
    expect(ownScenarios()).toHaveLength(2)
    expect(ownScenarios()[0]).toBe(told)
    const again = ownScenarios()[1]
    expect(again.name).toBe(`${lead.name}, as it went`)
    expect(again).toMatchObject({ load: 'one', starts: [{ at: { node: 'ticket' }, when: 0, label: lead.name }], clock: { lasts: 0 } })
    expect(handOffs(again.steps)).toEqual(['e1', 'e7', 'e8', 'e9', 'e11', 'e13', 'e15'])
    expect(openScenario().id).toBe(again.id)
    expect(toasts().at(-1)).toBe(`Made the scenario “${again.name}”, told in ${again.steps.length} steps.`)
    expect(undoSteps()).toBe(before + 2)
    useDoc.getState().undo()
    expect(ownScenarios()).toEqual([told])
  })

  it('says before there is a run what the press will make of a scenario that has steps: they stay, and the lead’s path is a story of its own', () => {
    open(ticketToPr())
    const told = useDoc.getState().addScenario({ name: 'CI goes red once', steps: toldTicketSteps })
    ui().setScenario(told)
    expect(run().run).toBeNull()
    expect(enabled('scenario.fromHere')).toBe(true)
    expect(commandHint('scenario.fromHere')).toBe('As a story of its own')
    const before = undoSteps()
    press('Shift+7')
    // The run was made, of the told lead: its path is the story's, back to the agent once.
    const lead = runReader()!.cases().find((one) => one.lead)!
    const own = ownScenarios()
    expect(own.map((scenario) => scenario.name)).toEqual(['CI goes red once', `${lead.name}, as it went`])
    expect(own[0].steps).toEqual(toldTicketSteps)
    expect(handOffs(own[1].steps)).toEqual(['e1', 'e7', 'e8', 'e10', 'e7', 'e8', 'e9', 'e11', 'e13', 'e15'])
    expect(openScenario().id).toBe(own[1].id)
    expect(toasts().at(-1)).toBe(`Made the scenario “${own[1].name}”, told in ${own[1].steps.length} steps.`)
    expect(undoSteps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(ownScenarios().map((scenario) => scenario.id)).toEqual([told])
    expect(openScenario().id).toBe(told)
  })

  it('tells a piece of work that is followed as a story of its own: its lead starts where that work entered, when it did, and carries its name', () => {
    open(lineWithReviewer(), 'load')
    ui().setFactoryView('observe')
    press("'")
    expect(run().status).toBe('ready')
    const work = runReader()!.cases().find((one) => !one.lead && one.fate === 'done' && one.born > 0)!
    expect(work).toBeDefined()
    run().follow(work.case, { camera: false })
    expect(enabled('scenario.fromHere')).toBe(true)
    const before = undoSteps()
    press('Shift+7')
    const own = ownScenarios()
    expect(own).toHaveLength(1)
    const made = own[0]
    expect(made.name).toBe(`${work.name}, as it went`)
    expect(made.starts).toEqual([{ at: { node: 'tickets' }, when: 0, label: work.name }])
    expect(made.load).toBe('one')
    expect(handOffs(made.steps)).toEqual(['toAgent', 'toReviewer', 'toMerged'])
    // "A working day" starts on a Monday at nine: the story starts that much later, when the work entered.
    const entered = 9 * 3600 + work.born
    expect(made.clock).toMatchObject({ day: Math.floor(entered / 86_400) % 7, lasts: 0 })
    expect(made.clock.hour).toBeCloseTo((entered % 86_400) / 3600, 1)
    expect(openScenario().id).toBe(made.id)
    expect(ui().factoryView).toBe('observe')
    expect(toasts().at(-1)).toBe(`Made the scenario “${made.name}”, told in ${made.steps.length} steps.`)
    // It was done, and told again it is done: the story needs no change, and its "about" says only whose path it is.
    expect(made.changes).toEqual([])
    expect(made.about).toBe(`The path ${work.name} took in “A working day”.`)
    expect(undoSteps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(ownScenarios()).toEqual([])
  })

  // A clock that names no hour is a Monday, 09:00, everywhere, as the engine reads it.
  it('starts a story “as it went” from a Monday at nine where the scenario’s clock names no day and no hour', () => {
    open(lineWithReviewer(), 'load')
    expect(runCommand('scenario.duplicate')).toBe(true)
    const copy = ownScenarios()[0]
    // No document the app makes lacks them (the validator and `createScenario` fill both): one written by another hand may.
    const bare = { lasts: copy.clock.lasts, seed: copy.clock.seed } as ScenarioClock
    useDoc.setState((state) => ({ doc: { ...state.doc, factory: { ...factoryOf(state.doc), scenarios: [{ ...copy, clock: bare }] } } }))
    expect(openScenario()).toMatchObject({ id: copy.id })
    expect(openScenario().clock.hour).toBeUndefined()
    ui().setFactoryView('observe')
    press("'")
    expect(run().status).toBe('ready')
    const work = runReader()!.cases().find((one) => !one.lead && one.fate === 'done' && one.born > 0)!
    expect(work).toBeDefined()
    run().follow(work.case, { camera: false })
    press('Shift+7')
    const made = ownScenarios().find((scenario) => scenario.name === `${work.name}, as it went`)!
    expect(made).toBeDefined()
    const entered = 9 * 3600 + work.born
    expect(made.clock).toMatchObject({ day: Math.floor(entered / 86_400) % 7, lasts: 0 })
    expect(made.clock.hour).toBeCloseTo((entered % 86_400) / 3600, 1)
  })

  /** The run of the scenario in hand, whole, and its lead. */
  async function toldLead() {
    run().ensure()
    await vi.waitFor(() => expect(run().status).toBe('ready'), { timeout: 20_000, interval: 10 })
    return runReader()!.cases().find((one) => one.lead)!
  }

  it('ends a story “as it went” as its piece of work ended: dropped where no connector leads on, by one change of the scenario’s own', async () => {
    // A filter keeps three mails in ten and drops the rest, which no connector takes on.
    open(emails(), 'load')
    ui().setFactoryView('observe')
    press("'")
    await vi.waitFor(() => expect(run().status).toBe('ready'), { timeout: 20_000, interval: 10 })
    const work = runReader()!.cases().find((one) => !one.lead && one.fate === 'dropped')!
    expect(work).toMatchObject({ at: 'filter', outcome: 'dropped' })
    run().follow(work.case, { camera: false })
    const before = undoSteps()
    press('Shift+7')
    const own = ownScenarios()
    expect(own).toHaveLength(1)
    const made = own[0]
    expect(made.name).toBe(`${work.name}, as it went`)
    expect(handOffs(made.steps)).toEqual(['m1', 'm2'])
    // Told again the lead would take the filter's first outcome, "kept", and end as done there (4.6). One change
    // makes the outcome the work ended with the only one the filter has, in this scenario.
    expect(made.changes).toEqual([{ target: { node: 'filter' }, set: { outcomes: { dropped: 1 } }, say: `Ends as dropped, as ${work.name} did` }])
    expect(made.about).toBe(`The path ${work.name} took in “A working day”: dropped at filter.`)
    expect(toasts().at(-1)).toBe(`Made the scenario “${made.name}”, told in 2 steps. It ends as it did: dropped at filter.`)
    expect(openScenario().id).toBe(made.id)
    // The story on the stage ends as the work did, and the strip says so.
    const lead = await toldLead()
    expect(lead).toMatchObject({ name: work.name, fate: 'dropped', at: 'filter', outcome: 'dropped' })
    expect(runHeadline(run().run!, factoryGraph())).toMatch(/^Dropped at filter after /)
    // The scenario and its change are one undo step.
    expect(undoSteps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(ownScenarios()).toEqual([])
    expect(openScenario().id).toBe('builtin:day')
  })

  it('ends a story “as it went” as failed where its work failed, and leaves work that was done as it is told', async () => {
    // Half of what the reviewer reads is rejected, and nothing takes rejected work on: it fails there.
    const spec = lineWithReviewer()
    spec.shapes.find((shape) => shape.id === 'reviewer')!.outcomes = { approved: 0.5, rejected: 0.5 }
    open(spec, 'load')
    ui().setFactoryView('observe')
    press("'")
    await vi.waitFor(() => expect(run().status).toBe('ready'), { timeout: 20_000, interval: 10 })
    const failed = runReader()!.cases().find((one) => !one.lead && one.fate === 'failed')!
    expect(failed).toMatchObject({ at: 'reviewer', outcome: 'rejected' })
    const done = runReader()!.cases().find((one) => !one.lead && one.fate === 'done')!
    expect(done).toMatchObject({ at: 'merged' })
    run().follow(failed.case, { camera: false })
    press('Shift+7')
    const made = ownScenarios()[0]
    expect(made.name).toBe(`${failed.name}, as it went`)
    expect(handOffs(made.steps)).toEqual(['toAgent', 'toReviewer'])
    expect(made.changes).toEqual([{ target: { node: 'reviewer' }, set: { outcomes: { rejected: 1 } }, say: `Ends as rejected, as ${failed.name} did` }])
    expect(made.about).toBe(`The path ${failed.name} took in “A working day”: rejected at Reviewer.`)
    expect(toasts().at(-1)).toBe(`Made the scenario “${made.name}”, told in ${made.steps.length} steps. It ends as it did: rejected at Reviewer.`)
    const lead = await toldLead()
    expect(lead).toMatchObject({ fate: 'failed', at: 'reviewer', outcome: 'rejected' })
    expect(runHeadline(run().run!, factoryGraph())).toMatch(/^Failed at Reviewer after /)
    // The scenario has a change of its own now, so it can be set beside the factory as drawn (5.3).
    expect(enabled('run.compare')).toBe(true)
    useDoc.getState().undo()
    expect(ownScenarios()).toEqual([])
    // Work of the same run that was approved and merged: told to its end with no change.
    ui().setScenario('builtin:day')
    run().setPart('load')
    await toldLead()
    run().follow(done.case, { camera: false })
    press('Shift+7')
    const merged = ownScenarios()[0]
    expect(merged.name).toBe(`${done.name}, as it went`)
    expect(handOffs(merged.steps)).toEqual(['toAgent', 'toReviewer', 'toMerged'])
    expect(merged.changes).toEqual([])
    expect(toasts().at(-1)).toBe(`Made the scenario “${merged.name}”, told in ${merged.steps.length} steps.`)
    expect(await toldLead()).toMatchObject({ fate: 'done', at: 'merged' })
  })

  it('names the shape as the stage draws it in that message, and as the file has it in what the scenario says of itself', async () => {
    const spec = lineWithReviewer()
    spec.shapes.find((shape) => shape.id === 'reviewer')!.outcomes = { approved: 0.5, rejected: 0.5 }
    open(spec, 'load')
    showLaterNames({ reviewer: 'Second look' })
    ui().setFactoryView('observe')
    press("'")
    await vi.waitFor(() => expect(run().status).toBe('ready'), { timeout: 20_000, interval: 10 })
    const failed = runReader()!.cases().find((one) => !one.lead && one.fate === 'failed')!
    run().follow(failed.case, { camera: false })
    press('Shift+7')
    expect(ownScenarios()[0].about).toContain(': rejected at Reviewer.')
    expect(toasts().at(-1)).toContain(' It ends as it did: rejected at Second look.')
  })

  it('says so where a story cannot end as its work did: work a full shape turned away is told to that shape, with no change', async () => {
    // The reviewer holds two pull requests and turns the rest away: that is none of the reviewer's own outcomes.
    const spec = lineWithReviewer()
    spec.shapes.find((shape) => shape.id === 'reviewer')!.holds = 2
    open(spec, 'load')
    ui().setFactoryView('observe')
    press("'")
    await vi.waitFor(() => expect(run().status).toBe('ready'), { timeout: 20_000, interval: 10 })
    const work = runReader()!.cases().find((one) => !one.lead && one.at === 'reviewer' && one.outcome === 'turnedAway')!
    expect(work).toBeDefined()
    run().follow(work.case, { camera: false })
    press('Shift+7')
    const made = ownScenarios()[0]
    expect(made.name).toBe(`${work.name}, as it went`)
    expect(handOffs(made.steps)).toEqual(['toAgent', 'toReviewer'])
    // Alone, the lead finds the reviewer free: no change of one shape's outcomes makes it be turned away.
    expect(made.changes).toEqual([])
    expect(toasts().at(-1)).toBe(`Made the scenario “${made.name}”, told in ${made.steps.length} steps. Told again it does not end as it did: turned away at Reviewer.`)
    expect(await toldLead()).toMatchObject({ at: 'reviewer', outcome: 'approved' })
  })

  it('keeps the lead’s path from a load as from the lead’s part: it is the same piece of work in both, and the view and the part stay', () => {
    // The lead alone, in Build: the steps it gives.
    open(lineWithReviewer())
    press('Shift+7')
    const alone = openScenario().steps
    expect(handOffs(alone)).toEqual(['toAgent', 'toReviewer', 'toMerged'])
    // Everything the scenario sends, in Simulate, with nothing followed: the lead is the piece of work the reader marks.
    open(lineWithReviewer(), 'load')
    ui().setFactoryView('simulate')
    press("'")
    expect(run().run).toMatchObject({ part: 'load' })
    expect(runReader()!.cases().length).toBeGreaterThan(1)
    const before = undoSteps()
    press('Shift+7')
    const own = ownScenarios()
    expect(own).toHaveLength(1)
    expect(own[0]).toMatchObject({ name: 'A working day', load: 'stream' })
    expect(openScenario().id).toBe(own[0].id)
    expect(hops(own[0].steps)).toEqual(hops(alone))
    expect(own[0].steps.map((step) => step.say)).toEqual(alone.map((step) => step.say))
    expect(toasts().at(-1)).toBe(`This path is now a story of ${alone.length} steps. Empty a caption to tell that step with the one before it.`)
    expect(ui().factoryView).toBe('simulate')
    // The run on the stage is still of the load, told this time.
    expect(run().run).toMatchObject({ part: 'load' })
    expect(run().run!.scenario.steps).toHaveLength(alone.length)
    expect(undoSteps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(ownScenarios()).toEqual([])
    expect(openScenario().id).toBe('builtin:day')
  })

  it('puts the person back on the scenario they came from, at their step, when an undo takes the new scenario away', () => {
    open(ticketToPr())
    // The diagram has a scenario of its own, which is not the one in hand.
    const other = useDoc.getState().addScenario({ name: 'Another one' })
    ui().setScenario('builtin:day')
    for (let i = 0; i < 3; i++) press("'")
    expect(run().beat).toBe(2)
    press('Shift+7')
    expect(openScenario()).toMatchObject({ name: 'A working day' })
    expect(openScenario().id).not.toBe('builtin:day')
    useDoc.getState().undo()
    expect(ownScenarios().map((scenario) => scenario.id)).toEqual([other])
    expect(openScenario().id).toBe('builtin:day')
    expect(run().beat).toBe(2)
    // A redo makes it again, and it is in hand again as when it was made; one more undo goes back.
    useDoc.getState().redo()
    expect(ownScenarios()).toHaveLength(2)
    expect(openScenario()).toMatchObject({ name: 'A working day' })
    expect(openScenario().id).not.toBe('builtin:day')
    expect(openScenario().steps.length).toBeGreaterThan(0)
    useDoc.getState().undo()
    expect(ownScenarios().map((scenario) => scenario.id)).toEqual([other])
    expect(openScenario().id).toBe('builtin:day')
    // The same for a scenario told along a selection.
    select(['ticket', 'agent', 'pr'])
    press('Shift+7')
    expect(openScenario().name).toBe(`${node('ticket').label} to ${node('pr').label}`)
    useDoc.getState().undo()
    expect(openScenario().id).toBe('builtin:day')
    // A person who chose another scenario in between stays with their choice, at the undo and at the redo.
    press('Shift+7')
    ui().setScenario(other)
    useDoc.getState().undo()
    expect(openScenario().id).toBe(other)
    useDoc.getState().redo()
    expect(ownScenarios()).toHaveLength(2)
    expect(openScenario().id).toBe(other)
  })

  it('puts a view that reads whichever part was on the stage back on the part that was read, when an undo takes the new scenario away', () => {
    open(lineWithReviewer(), 'load')
    // Observe keeps the part that was on the stage last (2.3); Simulate plays the load, and says so itself.
    registerFactoryView('observe', { Dock: SomeDock, part: 'keep' })
    ui().setFactoryView('observe')
    press("'")
    expect(run().run).toMatchObject({ part: 'load' })
    const work = runReader()!.cases().find((one) => !one.lead && one.fate === 'done' && one.born > 0)!
    run().follow(work.case, { camera: false })
    press('Shift+7')
    // The story of one piece of work has no load: the lead is what there is to read.
    expect(openScenario()).toMatchObject({ name: `${work.name}, as it went`, load: 'one' })
    expect(run().part).toBe('lead')
    useDoc.getState().undo()
    expect(openScenario().id).toBe('builtin:day')
    expect(run().part).toBe('load')
    // A view that says which part it plays is left to say so: nothing is set for it.
    registerFactoryView('build', { Dock: SomeDock, part: 'lead' })
    run().follow(work.case, { camera: false })
    press('Shift+7')
    ui().setFactoryView('build')
    const setPart = vi.spyOn(run(), 'setPart')
    useDoc.getState().undo()
    expect(openScenario().id).toBe('builtin:day')
    expect(setPart).not.toHaveBeenCalled()
    setPart.mockRestore()
  })

  it('keeps the playhead with the work: the step on the stage after the path is kept makes the hop that was on the stage', () => {
    open(ticketToPr())
    for (let i = 0; i < 6; i++) press("'")
    const was = runBeats()[run().beat]
    expect(was.edges.length).toBeGreaterThan(0)
    press('Shift+7')
    expect(openScenario().steps.length).toBeGreaterThan(0)
    const now = runBeats()[run().beat]
    expect(now.edges[0]).toBe(was.edges[0])
    expect(now.steps.length).toBeGreaterThan(0)
    // At the start it stays at the start.
    useDoc.getState().undo()
    run().restart()
    press('Shift+7')
    expect(openScenario().steps.length).toBeGreaterThan(0)
    expect(run().beat).toBe(-1)
  })

  it('keeps a path that went inside a shape from the outside: no step is in the diagram inside, and the story’s time and sums are the path’s', () => {
    open(doorway())
    press("'")
    const path = run().run!
    // The lead went through both doorways, and inside each of them.
    expect(path.spans.some((span) => span.kind === 'move' && span.at.includes('/'))).toBe(true)
    const before = undoSteps()
    press('Shift+7')
    const { steps } = openScenario()
    expect(hops(steps)).toEqual(['d1', 'd2', 'd3'])
    for (const step of steps) for (const hop of step.hops) expect(hop.diagram, step.id).toBeUndefined()
    expect(toasts().at(-1)).toBe('This path is now a story of 3 steps. Empty a caption to tell that step with the one before it.')
    expect(undoSteps()).toBe(before + 1)
    // Told, the work runs the inside by itself (T7): it ends as it did, after as long and for as much.
    const told = run().run!
    expect(told).not.toBe(path)
    expect(told.scenario.steps).toHaveLength(3)
    expect(told.totals).toMatchObject({ done: path.totals.done, failed: path.totals.failed, cost: path.totals.cost, leadTime: path.totals.leadTime })
    expect(told.spans.some((span) => span.kind === 'move' && span.at.includes('/'))).toBe(true)
  })

  it('cannot keep a path where nothing travels or the work goes nowhere, and says which', () => {
    open(ticketToPr())
    // A tour: captions only, nothing listed (2.3).
    ui().setScenario(useDoc.getState().addScenario({ name: 'Part by part', steps: [{ id: 'c1', hops: [], say: 'Here is the agent.', at: { node: 'agent' } }] }))
    expect(enabled('scenario.fromHere')).toBe(false)
    expect(commandUnavailable('scenario.fromHere')).toBe('This scenario is a tour: nothing travels, so there is no path to keep')
    const tour = openScenario()
    press('Shift+7')
    expect(openScenario()).toBe(tour)
    expect(run().run).toBeNull()
    // The key says the reason the palette greys the command with.
    expect(toasts()).toEqual(['This scenario is a tour: nothing travels, so there is no path to keep.'])
    // Work that is sent to the last shape of the line is worked on there and goes nowhere.
    ui().setScenario(useDoc.getState().addScenario({ name: 'Straight to production', starts: [{ at: { node: 'production' }, when: 0 }] }))
    // Before there is a run nobody knows: the press makes it, and then says why nothing was kept.
    expect(enabled('scenario.fromHere')).toBe(true)
    press('Shift+7')
    expect(toasts().at(-1)).toBe('This piece of work goes nowhere, so there is no path to keep.')
    expect(openScenario().steps).toEqual([])
    expect(enabled('scenario.fromHere')).toBe(false)
    expect(commandUnavailable('scenario.fromHere')).toBe('This piece of work goes nowhere, so there is no path to keep')
    // A diagram in which nothing takes part.
    resetApp(createDocument('Empty'))
    run().setPart('lead')
    press('Shift+7')
    expect(ownScenarios()).toEqual([])
    if (run().run !== null) {
      expect(toasts().at(-1)).toBe('Nothing travels in this scenario, so there is no path to keep.')
      expect(commandUnavailable('scenario.fromHere')).toBe('Nothing travels in this scenario, so there is no path to keep')
    }
  })

  it('says “There is no path to keep yet” and writes nothing while Story’s way from a run to steps answers nothing, or throws', () => {
    open(ticketToPr())
    press("'")
    vi.mocked(stepsFromRun).mockReturnValueOnce([])
    expect(enabled('scenario.fromHere')).toBe(false)
    expect(commandUnavailable('scenario.fromHere')).toBe('There is no path to keep yet')
    expect(press('Shift+7').defaultPrevented).toBe(true)
    expect(ownScenarios()).toEqual([])
    // Asked once for the same document, run and piece of work.
    expect(stepsFromRun).toHaveBeenCalledTimes(1)
    // Another run is asked anew.
    run().restart()
    run().rerun()
    vi.mocked(stepsFromRun).mockImplementationOnce(() => {
      throw new Error('not written yet')
    })
    expect(enabled('scenario.fromHere')).toBe(false)
    expect(commandUnavailable('scenario.fromHere')).toBe('There is no path to keep yet')
    expect(ownScenarios()).toEqual([])
  })

  it('keeps no path of a run of the open inner diagram alone, nor one longer than a story may be, and says which', () => {
    // A shape with a diagram inside that no work reaches: opened, its diagram is run alone (I7).
    const spec = doorway()
    resetApp(
      factoryDoc([...spec.shapes, { id: 'aside', label: 'Aside', by: 'code', workers: 1, inside: 'other' }], spec.connectors, {
        ...spec.inner,
        other: {
          shapes: [
            { id: 'p', label: 'Arrives', role: 'source', by: 'system', every: 5, makes: 'task' },
            { id: 'q', label: 'Checked', by: 'code', takes: 5 },
          ],
          connectors: [{ id: 'pq', from: 'p', to: 'q' }],
        },
      }),
    )
    run().setPart('lead')
    useDoc.getState().enterDiagram('aside')
    press("'")
    expect(run().alone).toBe(true)
    expect(enabled('scenario.fromHere')).toBe(false)
    expect(commandUnavailable('scenario.fromHere')).toBe('A path inside a shape cannot be kept. Leave this diagram first')
    press('Shift+7')
    expect(toasts().at(-1)).toBe('A path inside a shape cannot be kept. Leave this diagram first.')
    expect(ownScenarios()).toEqual([])
    // Out of it, the whole factory runs and its lead's path is kept.
    useDoc.getState().exitDiagram()
    press("'")
    expect(run().alone).toBe(false)
    expect(enabled('scenario.fromHere')).toBe(true)
    // A path of more steps than a story holds (400) is not kept.
    run().restart()
    run().rerun()
    vi.mocked(stepsFromRun).mockReturnValueOnce(Array.from({ length: 401 }, (_, index) => ({ id: `long${index}`, hops: [{ edge: 'd1' }], say: 'On.' })))
    expect(enabled('scenario.fromHere')).toBe(false)
    expect(commandUnavailable('scenario.fromHere')).toBe('This path has 401 steps. A story holds 400 at most')
    expect(ownScenarios()).toEqual([])
  })

  it('keeps the path from the outside also while the diagram inside a shape is open, when work comes into it from outside; shapes selected there are told by Story', () => {
    open(doorway())
    useDoc.getState().enterDiagram('first')
    press("'")
    // Work reaches this diagram through its shape: the run is of the whole factory, not of this diagram alone.
    expect(run().alone).toBe(false)
    expect(enabled('scenario.fromHere')).toBe(true)
    press('Shift+7')
    expect(hops(openScenario().steps)).toEqual(['d1', 'd2', 'd3'])
    for (const step of openScenario().steps) for (const hop of step.hops) expect(hop.diagram, step.id).toBeUndefined()
    // The diagram that was open stays open.
    expect(doc().openDiagramId).toBe('in')
    useDoc.getState().undo()
    expect(ownScenarios()).toEqual([])
    // Shapes of the open diagram selected: the scenario is whatever Story tells along them, taken in hand.
    select(['build', 'test'])
    expect(enabled('scenario.fromHere')).toBe(true)
    press('Shift+7')
    expect(ownScenarios()).toHaveLength(1)
    expect(openScenario().id).toBe(ownScenarios()[0].id)
    expect(toasts().at(-1)).toBe(`Made the scenario “${openScenario().name}”, told in 1 step.`)
  })

  it('waits for a run that takes more than a moment to work out, and keeps the path once it is whole', () => {
    open(ticketToPr())
    press("'")
    run().restart()
    const record = run().run!
    const { ensure } = run()
    // While the run on the stage is still being worked out there is nothing to keep yet, and the command says so.
    useRun.setState({ status: 'working' })
    expect(enabled('scenario.fromHere')).toBe(false)
    expect(commandUnavailable('scenario.fromHere')).toBe('The run is still being worked out')
    // No run yet, and the one the press asks for is not whole at once: the press waits for it.
    useRun.setState({ run: null, status: 'none', ensure: () => useRun.setState({ run: record, status: 'working' }) })
    try {
      expect(enabled('scenario.fromHere')).toBe(true)
      press('Shift+7')
      expect(ownScenarios()).toEqual([])
      expect(toasts()).toEqual([])
      // Whole: the path is kept, as if the press had found the run there.
      useRun.setState({ status: 'ready' })
      expect(ownScenarios()).toHaveLength(1)
      expect(handOffs(openScenario().steps)).toEqual(['e1', 'e7', 'e8', 'e9', 'e11', 'e13', 'e15'])
      expect(toasts().at(-1)).toMatch(/^This path is now a story of \d+ steps\./)
      // A person who selected something while it was worked out is not given a story they no longer asked for.
      useDoc.getState().undo()
      useRun.setState({ run: null, status: 'none', ensure: () => useRun.setState({ run: record, status: 'working' }) })
      press('Shift+7')
      select(['agent'])
      useRun.setState({ status: 'ready' })
      expect(ownScenarios()).toEqual([])
    } finally {
      useRun.setState({ ensure })
    }
  })

  it('makes a scenario told along the selected shapes, takes it in hand and counts its steps, as one undo step', () => {
    open(ticketToPr())
    select(['ticket', 'agent', 'pr'])
    expect(enabled('scenario.fromHere')).toBe(true)
    expect(commandHint('scenario.fromHere')).toBe('Told along the selected shapes')
    const before = undoSteps()
    press('Shift+7')
    const own = ownScenarios()
    expect(own).toHaveLength(1)
    const made = own[0]
    expect(made.name).toBe(`${node('ticket').label} to ${node('pr').label}`)
    expect(handOffs(made.steps)).toEqual(['e1', 'e7'])
    expect(openScenario().id).toBe(made.id)
    expect(toasts()).toEqual([`Made the scenario “${made.name}”, told in ${made.steps.length} steps.`])
    // No run was needed for it, and the view stays open.
    expect(run().run).toBeNull()
    expect(ui().factoryView).toBe('build')
    expect(undoSteps()).toBe(before + 1)
    // The same selection again: another scenario, under a name of its own, and one undo step each.
    press('Shift+7')
    expect(ownScenarios().map((scenario) => scenario.name)).toEqual([made.name, `${made.name} 2`])
    expect(ownScenarios()[1].steps.map((step) => step.id)).not.toEqual(made.steps.map((step) => step.id))
    expect(undoSteps()).toBe(before + 2)
    useDoc.getState().undo()
    expect(ownScenarios()).toEqual([made])
    useDoc.getState().undo()
    expect(ownScenarios()).toEqual([])
  })

  it('asks Story once for a selection: a control that shows the command asks at every change, and a drag of what is selected costs no walk', () => {
    open(ticketToPr())
    select(['ticket', 'agent', 'pr'])
    vi.mocked(stepsFromSelection).mockClear()
    expect(enabled('scenario.fromHere')).toBe(true)
    // A drag: the shape moves, and what a run depends on stays as it was.
    useDoc.getState().updateNode('agent', { position: { x: 500, z: 80 } })
    useDoc.getState().updateNode('agent', { position: { x: 520, z: 90 } })
    expect(enabled('scenario.fromHere')).toBe(true)
    expect(commandUnavailable('scenario.fromHere')).toBeUndefined()
    expect(stepsFromSelection).toHaveBeenCalledTimes(1)
    // Another selection is another question.
    select(['ticket', 'agent'])
    expect(enabled('scenario.fromHere')).toBe(true)
    expect(stepsFromSelection).toHaveBeenCalledTimes(2)
    // An edit that changes what a run depends on is one too: the walk may go another way.
    useDoc.getState().removeEdges(['e16'])
    expect(enabled('scenario.fromHere')).toBe(true)
    expect(stepsFromSelection).toHaveBeenCalledTimes(3)
    // The press asks anew, for sentences of the drawing as it is.
    press('Shift+7')
    expect(stepsFromSelection).toHaveBeenCalledTimes(4)
    expect(ownScenarios()).toHaveLength(1)
  })

  /** What the selection of the agent and the pull request is told as, under a long name and with `more` steps beside its own. */
  const toldLong = (more: boolean) => {
    open(ticketToPr())
    select(['agent', 'pr'])
    const real = stepsFromSelection(doc(), factoryGraph(), { nodes: ['agent', 'pr'], edges: [] })!
    const told = { ...real.scenario, name: LONG_NAME, steps: more ? [...real.scenario.steps, { id: 'x1', hops: [{ edge: 'e13' }], say: 'Approved.' }] : [] }
    vi.mocked(stepsFromSelection).mockReturnValue({ scenario: told, cannotHappen: 0 })
    press('Shift+7')
    vi.mocked(stepsFromSelection).mockReset()
    expect(openScenario().name).toBe(LONG_NAME)
    return told
  }

  it('says a scenario of a long name that was made from the selection by its first thirty-nine letters and the ellipsis', () => {
    const told = toldLong(true)
    expect(toasts().at(-1)).toBe(`Made the scenario “${LONG_NAME_CUT}”, told in ${told.steps.length} steps.`)
  })

  it('says a scenario of a long name that was made with no steps by its first thirty-nine letters and the ellipsis', () => {
    toldLong(false)
    expect(toasts().at(-1)).toBe(`Made the scenario “${LONG_NAME_CUT}”. It has no steps: the work finds its own way.`)
  })

  it('counts the steps that cannot happen as drawn, and says of one shape that the work finds its own way', () => {
    open(ticketToPr())
    select(['agent', 'pr'])
    const real = stepsFromSelection(doc(), factoryGraph(), { nodes: ['agent', 'pr'], edges: [] })!
    const three = { ...real.scenario, steps: [...real.scenario.steps, { id: 'x1', hops: [{ edge: 'e13' }], say: 'Approved.' }, { id: 'x2', hops: [{ edge: 'e15' }], say: 'Shipped.' }] }
    // The key asks whether it can run, and the press asks anew: both get this answer.
    vi.mocked(stepsFromSelection).mockReturnValue({ scenario: three, cannotHappen: 2 })
    press('Shift+7')
    vi.mocked(stepsFromSelection).mockReset()
    expect(toasts().at(-1)).toBe(`Made the scenario “${three.name}”, told in ${three.steps.length} steps. 2 of them cannot happen as drawn.`)
    expect(openScenario().steps.map((step) => step.id)).toEqual(three.steps.map((step) => step.id))
    // One shape: a scenario that starts there, with no steps.
    select(['agent'])
    press('Shift+7')
    const one = openScenario()
    expect(one.steps).toEqual([])
    expect(one.starts).toMatchObject([{ at: { node: 'agent' } }])
    expect(toasts().at(-1)).toBe(`Made the scenario “${one.name}”. It has no steps: the work finds its own way.`)
  })

  it('makes nothing of a selection that takes no part in a run, or that Story tells nothing along, and says which', () => {
    open(ticketToPr())
    useDoc.getState().addNode({ id: 'note', layerId: doc().groundLayerId, kind: 'text', x: 0, z: 300 })
    select(['note'])
    expect(enabled('scenario.fromHere')).toBe(false)
    expect(commandUnavailable('scenario.fromHere')).toBe('Nothing that is selected takes part in a run')
    expect(press('Shift+7').defaultPrevented).toBe(true)
    expect(ownScenarios()).toEqual([])
    expect(toasts()).toEqual(['Nothing that is selected takes part in a run.'])
    // Shapes that do take part, while Story's function answers nothing.
    vi.mocked(stepsFromSelection).mockReturnValueOnce(null)
    select(['ticket', 'agent'])
    expect(enabled('scenario.fromHere')).toBe(false)
    expect(commandUnavailable('scenario.fromHere')).toBe('No scenario can be told along this selection yet')
    expect(ownScenarios()).toEqual([])
  })

  it('reads the shape a story left selected as nothing selected: the key keeps the path', () => {
    open(ticketToPr())
    press("'")
    useDoc.getState().updateNode('agent', { explodesTo: 'inner' })
    stageSelects('agent')
    expect(selectionIsTheStorys()).toBe(true)
    expect(commandHint('scenario.fromHere')).toBe('Kept in a copy of this scenario')
    // The person's own selection of the same shape is a selection.
    select([])
    select(['agent'])
    expect(commandHint('scenario.fromHere')).toBe('Told along the selected shapes')
  })

  it('is titled for the path while the only thing selected is the shape a story left selected, and for the selection once it is the person’s', () => {
    open(ticketToPr())
    press("'")
    useDoc.getState().updateNode('agent', { explodesTo: 'inner' })
    stageSelects('agent')
    expect(getCommand('scenario.fromHere')?.title).toBe(FROM_PATH_TITLE)
    select([])
    select(['agent'])
    expect(getCommand('scenario.fromHere')?.title).toBe(FROM_SELECTION_TITLE)
  })

  it('turns to the selection’s title at a press on the very shape the story left selected: nothing is selected anew, and the second line follows too', () => {
    open(ticketToPr())
    press("'")
    useDoc.getState().updateNode('agent', { explodesTo: 'inner' })
    stageSelects('agent')
    const stage = document.body.appendChild(document.createElement('canvas'))
    try {
      expect(getCommand('scenario.fromHere')?.title).toBe(FROM_PATH_TITLE)
      stage.dispatchEvent(new Event('pointerdown', { bubbles: true }))
      expect(selectionIsTheStorys()).toBe(false)
      expect([getCommand('scenario.fromHere')?.title, commandHint('scenario.fromHere')]).toEqual([FROM_SELECTION_TITLE, 'Told along the selected shapes'])
    } finally {
      stage.remove()
    }
  })

  /** The title and the second line of `scenario.fromHere` as the list of commands shows them now. */
  const fromHereSays = (): Array<string | undefined> => [getCommand('scenario.fromHere')?.title, commandHint('scenario.fromHere')]
  /** A scenario of the document's own that has no steps, taken in hand. */
  const takeOwnWithNoSteps = (): void => ui().setScenario(useDoc.getState().addScenario({ name: 'No steps yet' }))

  it('is titled as Story’s own buttons for it are where the scenario in hand is the document’s own and has no steps: the press writes the path into it and makes no scenario', () => {
    open(ticketToPr())
    takeOwnWithNoSteps()
    expect(fromHereSays()).toEqual([KEEP_PATH_TITLE, 'Kept as this scenario’s steps'])
    const scenarios = ownScenarios().length
    press('Shift+7')
    expect(ownScenarios().length).toBe(scenarios)
    expect(openScenario().steps.length).toBeGreaterThan(0)
  })

  it('keeps the approved title where the scenario in hand is a built-in one with no steps, as on every new drawing: the press copies it into the document first, so a scenario is made', () => {
    open(ticketToPr())
    expect(openScenario().id).toBe(BUILT_IN_SCENARIOS[0].id)
    expect(fromHereSays()).toEqual([FROM_PATH_TITLE, 'Kept in a copy of this scenario'])
    press('Shift+7')
    expect(ownScenarios().length).toBe(1)
    expect(ownScenarios()[0].steps.length).toBeGreaterThan(0)
  })

  it('keeps the approved title where the path becomes a scenario of its own, and says the selection’s where the press tells along it', () => {
    open(ticketToPr())
    ui().setScenario(useDoc.getState().addScenario({ name: 'CI goes red once', steps: toldTicketSteps }))
    expect(fromHereSays()).toEqual([FROM_PATH_TITLE, 'As a story of its own'])
    select(['ticket', 'agent'])
    expect(fromHereSays()).toEqual([FROM_SELECTION_TITLE, 'Told along the selected shapes'])
  })

  it('follows the steps the document holds for the scenario in hand, and the scenario that is taken in hand', () => {
    open(ticketToPr())
    takeOwnWithNoSteps()
    press('Shift+7')
    // The document holds steps for it now: the same key would make a scenario of the path, and says so.
    expect(fromHereSays()).toEqual([FROM_PATH_TITLE, 'As a story of its own'])
    // An undo takes the steps out again; a built-in scenario in hand is read anew.
    useDoc.getState().undo()
    expect(getCommand('scenario.fromHere')?.title).toBe(KEEP_PATH_TITLE)
    ui().setScenario(BUILT_IN_SCENARIOS[0].id)
    expect(getCommand('scenario.fromHere')?.title).toBe(FROM_PATH_TITLE)
  })

  it('says in Basic, where the row is greyed and the press makes nothing, the row of the approved title whole: no sentence is kept apart for Basic', () => {
    open(ticketToPr())
    const onBuiltIn = fromHereSays()
    expect(onBuiltIn[0]).toBe(FROM_PATH_TITLE)
    useUI.setState({ appMode: 'basic' })
    expect(fromHereSays()).toEqual(onBuiltIn)
    // With a scenario of the document's own in hand Basic says the same row; AI factory, where the press writes into it, Story's title.
    takeOwnWithNoSteps()
    expect(fromHereSays()).toEqual(onBuiltIn)
    useUI.setState({ appMode: 'factory' })
    expect(getCommand('scenario.fromHere')?.title).toBe(KEEP_PATH_TITLE)
  })

  it.each([FROM_PATH_TITLE, FROM_SELECTION_TITLE, KEEP_PATH_TITLE])('answers “%s” typed whole as the first row of the list, whichever of its three titles the command has', (title) => {
    open(ticketToPr())
    const first = (): string | undefined => paletteRows(allCommands(), title.toLowerCase()).find((row): row is PaletteItem => row.type === 'command')?.command.id
    expect(first()).toBe('scenario.fromHere')
    select(['ticket', 'agent'])
    expect(getCommand('scenario.fromHere')?.title).toBe(FROM_SELECTION_TITLE)
    expect(first()).toBe('scenario.fromHere')
    select([])
    takeOwnWithNoSteps()
    expect(getCommand('scenario.fromHere')?.title).toBe(KEEP_PATH_TITLE)
    expect(first()).toBe('scenario.fromHere')
  })

  it('adds no scenario to a diagram that holds a hundred, and says so', () => {
    open(ticketToPr())
    useDoc.getState().apply((draft) => {
      draft.factory = { scenarios: [], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
      for (let n = 1; n <= 100; n++) draft.factory.scenarios.push({ ...structuredClone(BUILT_IN_SCENARIOS[0]), id: `s${n}`, name: `Scenario ${n}`, load: 'one' })
    })
    select(['ticket', 'agent'])
    expect(enabled('scenario.fromHere')).toBe(false)
    expect(commandUnavailable('scenario.fromHere')).toBe('A diagram holds 100 scenarios at most. Delete one first')
    // The lead's path still goes into a scenario of the diagram's own: that adds none.
    select([])
    press("'")
    expect(enabled('scenario.fromHere')).toBe(true)
    press('Shift+7')
    expect(ownScenarios()).toHaveLength(100)
    expect(openScenario().steps.length).toBeGreaterThan(0)
  })
})

describe('presenting (the specification’s 2.8): the shared command', () => {
  /** What presenting says of its keys as it starts: the sentence is ../present.ts's, and its own tests hold it. */
  const KEYS = [expect.stringMatching(/^Presenting/)]

  it('starts with Shift+5 in every view: the selection is cleared, the interface hidden, the keys said; again ends it and the interface is back', () => {
    for (const view of FACTORY_VIEWS) {
      ui().setFactoryView(view)
      select([Object.keys(doc().nodes)[0]])
      expect(checked('factory.present'), view).toBe(false)
      expect(press('Shift+5').defaultPrevented, view).toBe(true)
      expect(ui(), view).toMatchObject({ presenting: true, showUI: false, selection: { nodeIds: [], edgeIds: [] } })
      expect(checked('factory.present'), view).toBe(true)
      expect(toasts(), view).toEqual(KEYS)
      press('Shift+5')
      expect(ui(), view).toMatchObject({ presenting: false, showUI: true })
      expect(checked('factory.present'), view).toBe(false)
      expect(toasts(), view).toEqual([])
    }
  })

  it('pauses what plays', () => {
    press('Space')
    expect(run().playing).toBe(true)
    expect(runCommand('factory.present')).toBe(true)
    expect(run().playing).toBe(false)
    expect(ui().presenting).toBe(true)
  })

  it('takes the keys back after three seconds: on a bare stage a message would stay', () => {
    vi.useFakeTimers()
    try {
      runCommand('factory.present')
      expect(toasts()).toEqual(KEYS)
      vi.advanceTimersByTime(3000)
      expect(toasts()).toEqual([])
      expect(ui()).toMatchObject({ presenting: true, showUI: false })
    } finally {
      vi.useRealTimers()
    }
  })

  it('has one way out: whatever turns `presenting` false brings the interface back, and starting twice starts once', () => {
    startPresenting()
    startPresenting()
    expect(ui()).toMatchObject({ presenting: true, showUI: false })
    expect(toasts()).toEqual(KEYS)
    ui().setPresenting(false)
    expect(ui().showUI).toBe(true)
    expect(toasts()).toEqual([])
  })

  it('runs in Basic as in AI factory: there it has its key, presents the drawing, and its key again ends it', () => {
    basic()
    expect(enabled('factory.present')).toBe(true)
    expect(getCommand('factory.present')?.keys).toEqual(['Shift+5'])
    expect(press('Shift+5').defaultPrevented).toBe(true)
    expect(ui()).toMatchObject({ appMode: 'basic', presenting: true, showUI: false })
    expect(checked('factory.present')).toBe(true)
    press('Shift+5')
    expect(ui()).toMatchObject({ appMode: 'basic', presenting: false, showUI: true })
  })
})

describe('the keyboard in Basic', () => {
  const FACTORY_CHORDS = ["'", ';', "Shift+'", 'Shift+;', '\\', 'Y', '8', '9', 'Shift+J', 'Shift+M']

  it('has no key that it did not have before there was an AI factory, apart from the five that go there and those of presenting', () => {
    for (const chord of FACTORY_CHORDS) expect(commandsForChord(chord).length, chord).toBe(1)
    basic()
    for (const chord of FACTORY_CHORDS) {
      expect(commandsForChord(chord), chord).toEqual([])
      // Not ours: the key press is left alone, as it always was.
      expect(press(chord).defaultPrevented, chord).toBe(false)
    }
    for (const id of FACTORY_ONLY_IDS) expect(getCommand(id)?.keys, id).toBeUndefined()
    // Of the two shared chords of the grammar (2.6) Shift+7 is the AI factory's alone, like the rest; Shift+5
    // presents in Basic too.
    expect(commandsForChord('Shift+7')).toEqual([])
    expect(commandsForChord('Shift+5').map((command) => command.id)).toEqual(['factory.present'])
    expect(commandsForChord('Space').map((command) => command.id)).toEqual(['flow.toggle'])
    // The clicker's keys of presenting stand first on their chords and cannot run at rest: the keyboard
    // passes over them, and each key does what it did.
    expect(commandsForChord('PageDown').map((command) => command.id)).toEqual(['run.stepForward.present', 'arrange.liftDown'])
    const ofTheRun = (id: string) => id.startsWith('run.') && !id.endsWith('.present')
    expect(chordConflicts().filter((conflict) => conflict.ids.some(ofTheRun))).toEqual([])
    for (const id of presentCommands().map((command) => command.id)) expect(enabled(id), id).toBe(false)
    for (const chord of ['Shift+0', 'Shift+1', 'Shift+2', 'Shift+3', 'Shift+4']) expect(commandsForChord(chord).length, chord).toBe(1)
  })

  it('gets every key back in AI factory, each command in the place it had', () => {
    const order = allCommands().map((command) => command.id)
    basic()
    useUI.setState({ appMode: 'factory' })
    expect(allCommands().map((command) => command.id)).toEqual(order)
    expect(getCommand('run.stepForward')?.keys).toEqual(["'"])
    expect(commandsForChord('Space').map((command) => command.id)).toEqual(['flow.toggle', 'run.toggle'])
    expect(commandsForChord('PageDown').map((command) => command.id)).toEqual(['run.stepForward.present', 'arrange.liftDown', 'run.stepForward.page'])
    press("'")
    expect(run().beat).toBe(0)
  })

  it('still goes to the 3D view and the top view with the 3 and 4 keys of a French keyboard, which type " and \'', () => {
    press('A', document.createElement('input'))
    basic()
    press('3', document.body, { key: '"' })
    expect(ui().viewMode).toBe('3d')
    press('4', document.body, { key: "'" })
    expect(camera.calls.at(-1)).toEqual(['setView', 'top'])
    expect(ui().scenarioId).toBeNull()
    expect(run().run).toBeNull()
  })
})

describe('keyboards that keep their digits behind Shift', () => {
  /** A key of the digit row as a French keyboard sends it: the digit with Shift, a symbol or an accent without. */
  const french = (digit: number, typed: string, shiftKey: boolean) => press(`${shiftKey ? 'Shift+' : ''}${digit}`, document.body, { key: typed })

  beforeEach(() => {
    // The registry learns the layout from a Latin letter.
    press('A', document.createElement('input'))
  })

  it('reach Basic and the four views with Shift and the digit, as a US keyboard does', () => {
    french(3, '3', true)
    expect(ui().factoryView).toBe('simulate')
    french(4, '4', true)
    expect(ui().factoryView).toBe('observe')
    french(2, '2', true)
    expect(ui().factoryView).toBe('story')
    french(0, '0', true)
    expect(ui().appMode).toBe('basic')
    french(1, '1', true)
    expect(ui()).toMatchObject({ appMode: 'factory', factoryView: 'build' })
    // A US keyboard types a symbol there.
    press('Shift+3', document.body, { key: '#' })
    expect(ui().factoryView).toBe('simulate')
    press('Shift+0', document.body, { key: ')' })
    expect(ui().appMode).toBe('basic')
  })

  it('keep the keys that type an accent or a bracket without Shift for the camera', () => {
    french(1, '&', false)
    expect(camera.calls.at(-1)).toEqual(['fit', 'all'])
    ui().setViewMode('3d')
    french(2, 'é', false)
    expect(ui().viewMode).toBe('2d')
    french(5, '(', false)
    expect(camera.calls.at(-1)).toEqual(['setView', 'front'])
    french(7, 'è', false)
    expect(camera.calls.at(-1)).toEqual(['setView', 'iso'])
    expect(ui()).toMatchObject({ appMode: 'factory', factoryView: 'build' })
  })
})

describe('a view’s own commands', () => {
  const ran: string[] = []
  const note = (what: string) => () => void ran.push(what)
  /** Whether Story's two commands on the digit row can run: there is another way to take, a place for a step. */
  let canGo = true

  beforeAll(() => {
    registerViewCommands('story', [
      { id: 'story.record', title: 'Record steps by clicking shapes', keys: ['Shift+8'], run: note('story.record') },
      { id: 'story.caption', title: 'Edit the caption of this step', keys: ['Shift+Y'], run: note('story.caption'), enabled: () => ran.length < 100 },
      { id: 'story.addStep', title: 'Add the next step', keys: ['Shift+6'], run: note('story.addStep'), enabled: () => canGo },
      { id: 'story.otherWay', title: 'Another way from here', keys: ['Shift+9'], run: note('story.otherWay'), enabled: () => canGo },
    ])
    registerViewCommands('simulate', [{ id: 'simulate.addChange', title: 'Add a change', keys: ['Shift+8'], run: note('simulate.addChange') }])
  })
  beforeEach(() => {
    ran.length = 0
    canGo = true
  })

  it('are registered in the Factory group, after the shared commands', () => {
    const ids = allCommands().map((command) => command.id)
    for (const id of ['story.record', 'story.caption', 'simulate.addChange']) {
      expect(getCommand(id)?.group, id).toBe('Factory')
      expect(ids.indexOf(id)).toBeGreaterThan(ids.indexOf('scenario.delete'))
    }
    expect(viewOfCommand('story.record')).toBe('story')
    expect(viewOfCommand('run.toggle')).toBeNull()
    expect(commandMeta('story.record')).toMatchObject({ only: 'factory', view: 'story' })
  })

  it('run only while their view is open in AI factory, and say where to go otherwise', () => {
    expect(enabled('story.record')).toBe(false)
    expect(commandUnavailable('story.record')).toMatch(/^Go to Story first \(.+\)$/)
    press('Shift+8')
    expect(ran).toEqual([])
    ui().setFactoryView('story')
    expect(enabled('story.record')).toBe(true)
    expect(commandUnavailable('simulate.addChange')).toMatch(/^Go to Simulate first \(.+\)$/)
    press('Shift+8')
    press('Shift+Y')
    expect(ran).toEqual(['story.record', 'story.caption'])
    // The same chord is another view's command in that view.
    ui().setFactoryView('simulate')
    press('Shift+8')
    expect(ran).toEqual(['story.record', 'story.caption', 'simulate.addChange'])
    // In Basic none of them runs, though Story is still the view that was open last.
    ui().setFactoryView('story')
    basic()
    expect(enabled('story.record')).toBe(false)
    expect(commandUnavailable('story.record')).toBe(FACTORY_ONLY)
    press('Shift+8')
    expect(ran).toHaveLength(3)
  })

  it('keep their own condition and their own reason while their view is open', () => {
    ui().setFactoryView('story')
    ran.length = 100
    expect(enabled('story.caption')).toBe(false)
    ran.length = 0
    expect(enabled('story.caption')).toBe(true)
  })

  it('share a chord only with another view’s command', () => {
    const shared = chordConflicts().find((conflict) => conflict.chord === 'Shift+8')
    expect(shared?.ids).toEqual(['story.record', 'simulate.addChange'])
    expect(commandsForChord('Shift+Y').map((command) => command.id)).toEqual(['story.caption'])
  })

  it('keeps a chord of the digit row for the open view while its command cannot run: the key is not read as the plain digit', () => {
    ui().setFactoryView('story')
    canGo = false
    const shown = ui().lens.story
    camera.calls.length = 0
    // A keyboard that types the digit itself with Shift held (a French one): the key can be read as 9 and as 6,
    // which are the step to the next lens and the side view.
    expect(press('Shift+9').defaultPrevented).toBe(true)
    expect(press('Shift+6').defaultPrevented).toBe(true)
    expect(ui().lens.story).toBe(shown)
    expect(camera.calls).toEqual([])
    expect(toasts()).toEqual([])
    // A keyboard that types a slash there: the palette stays shut.
    expect(press('Shift+6', document.body, { key: '/' }).defaultPrevented).toBe(true)
    expect(ui().dialog).toBeNull()
    // A US keyboard types ( and ^: the key is read one way, and is the view's as it always was.
    expect(press('Shift+9', document.body, { key: '(' }).defaultPrevented).toBe(true)
    expect(press('Shift+6', document.body, { key: '^' }).defaultPrevented).toBe(true)
    expect(ui().lens.story).toBe(shown)
    expect(camera.calls).toEqual([])
    expect(ran).toEqual([])
    // The moment the commands can run, the same keys run them.
    canGo = true
    press('Shift+9')
    press('Shift+6')
    expect(ran).toEqual(['story.otherWay', 'story.addStep'])
    expect(ui().lens.story).toBe(shown)
  })

  it('keeps Shift+7 for the shared command of the grammar while it cannot run, in every view: the key is not the 7 of the camera nor the slash of the palette', () => {
    // Greyed here: what is selected takes no part in a run, so there is nothing to make a scenario from.
    useDoc.getState().addNode({ id: 't', layerId: 'base', kind: 'text', x: 0, z: 300 })
    select(['t'])
    expect(enabled('scenario.fromHere')).toBe(false)
    camera.calls.length = 0
    for (const view of FACTORY_VIEWS) {
      ui().setFactoryView(view)
      expect(enabled('scenario.fromHere'), view).toBe(false)
      // A French keyboard types 7, a German one a slash, a US one &.
      expect(press('Shift+7').defaultPrevented, view).toBe(true)
      expect(press('Shift+7', document.body, { key: '/' }).defaultPrevented, view).toBe(true)
      expect(press('Shift+7', document.body, { key: '&' }).defaultPrevented, view).toBe(true)
    }
    expect(camera.calls).toEqual([])
    expect(ui().dialog).toBeNull()
    expect(ran).toEqual([])
    expect(ownScenarios()).toEqual([])
    // Without Shift the 7 is the camera's, as it was.
    press('7')
    expect(camera.calls).toEqual([['setView', 'iso']])
  })

  it('keeps the top row with Shift for the views where the open view has nothing on the chord: a digit typed with Shift is not the plain digit', () => {
    canGo = false
    // Simulate has no command on Shift+6 or Shift+9 here; Story has. On a keyboard that types the digit itself
    // with Shift held (a French one) the key is Shift+6 all the same, as on a US keyboard, where it does nothing
    // in Simulate: it is not the 6 that turns the camera, nor the 9 that goes to the next lens.
    ui().setFactoryView('simulate')
    const shown = ui().lens.simulate
    camera.calls.length = 0
    expect(press('Shift+6').defaultPrevented).toBe(true)
    expect(press('Shift+9').defaultPrevented).toBe(true)
    expect(press('Shift+6', document.body, { key: '^' }).defaultPrevented).toBe(true)
    expect(press('Shift+9', document.body, { key: '(' }).defaultPrevented).toBe(true)
    expect(camera.calls).toEqual([])
    expect(ui().lens.simulate).toBe(shown)
    expect(toasts()).toEqual([])
    expect(ran).toEqual([])
    // Without Shift the same keys are the camera and the lens, as they were.
    press('6')
    expect(camera.calls).toEqual([['setView', 'side']])
    press('9')
    expect(ui().lens.simulate).not.toBe(shown)
  })

  it('leaves a character off the digit row to the registry where the open view has nothing on the chord, and a key in a field or with single keys off', () => {
    canGo = false
    // Simulate has no command on Shift+6 here. Where that key types a slash it opens the palette, as in every
    // view that has no command of its own there…
    ui().setFactoryView('simulate')
    press('Shift+6', document.body, { key: '/' })
    expect(ui().dialog).toBe('palette')
    ui().openDialog(null)
    // …and where Shift+9 types a question mark, the list of shortcuts.
    press('Shift+9', document.body, { key: '?' })
    expect(ui().dialog).toBe('shortcuts')
    ui().openDialog(null)
    expect(ran).toEqual([])
    // While a name is being typed the key types, in Story too.
    ui().setFactoryView('story')
    const field = document.createElement('input')
    document.body.append(field)
    field.focus()
    expect(press('Shift+9', field).defaultPrevented).toBe(false)
    field.remove()
    // With single-key shortcuts off, Shift with a digit is no shortcut at all.
    setSingleKeysEnabled(false)
    expect(press('Shift+9').defaultPrevented).toBe(false)
    setSingleKeysEnabled(true)
    // In Basic a view's command has no key: the 9 key of a French keyboard does what it does there (nothing).
    basic()
    const shown = ui().lens.story
    press('Shift+9')
    expect(ui().lens.story).toBe(shown)
    expect(ran).toEqual([])
  })

  it('says why on the key: a chord of the grammar whose command cannot run says that command’s own reason, once for a press', () => {
    registerViewCommands('observe', [
      { id: 'observe.fix', title: 'Do the first fix', keys: ['Shift+Z'], run: note('observe.fix'), enabled: () => false, meta: { unavailable: 'Nothing here offers a fix' } },
      { id: 'observe.nextWork', title: 'Next piece of work', keys: ['Shift+9'], run: note('observe.nextWork'), enabled: () => false, meta: { unavailable: () => 'This run has one piece of work' } },
      { id: 'observe.rows', title: 'Go to the list', keys: ['Shift+Q'], run: note('observe.rows'), enabled: () => false },
    ])
    ui().setFactoryView('observe')
    // A letter is read one way: the registry keeps the key, and the press says why nothing happened.
    expect(press('Shift+Z').defaultPrevented).toBe(true)
    expect(toasts()).toEqual(['Nothing here offers a fix.'])
    // Held, it says nothing more; pressed again, the sentence takes the place of the one before.
    press('Shift+Z', document.body, { repeat: true })
    press('Shift+Z')
    expect(toasts()).toEqual(['Nothing here offers a fix.'])
    // A key of the digit row, read two ways (a French keyboard) or one (a US one).
    expect(press('Shift+9').defaultPrevented).toBe(true)
    expect(toasts()).toEqual(['This run has one piece of work.'])
    press('Shift+9', document.body, { key: '(' })
    expect(toasts()).toEqual(['This run has one piece of work.'])
    // A command that gives no reason says nothing.
    press('Shift+Q')
    expect(toasts()).toEqual(['This run has one piece of work.'])
    ui().dismissToast(useUI.getState().toasts[0].id)
    // Not while presenting, where the stage is the audience's.
    useUI.setState({ presenting: true })
    press('Shift+Z')
    useUI.setState({ presenting: false })
    // Not while the keyboard is held back, not in a field, not with a dialog open, not with single keys off.
    const release = holdInput('a test')
    press('Shift+Z')
    release()
    const field = document.createElement('input')
    document.body.append(field)
    field.focus()
    press('Shift+Z', field)
    field.remove()
    ui().openDialog('shortcuts')
    press('Shift+Z')
    ui().openDialog(null)
    setSingleKeysEnabled(false)
    press('Shift+Z')
    setSingleKeysEnabled(true)
    // A chord that is another view's alone says nothing here, and Basic has no such key.
    ui().setFactoryView('build')
    press('Shift+Z')
    ui().setFactoryView('observe')
    basic()
    press('Shift+Z')
    expect(toasts()).toEqual([])
    expect(ran).toEqual([])
    // The moment the command can run the key runs it, and says nothing.
    useUI.setState({ appMode: 'factory' })
    registerViewCommands('observe', [{ id: 'observe.fix', title: 'Do the first fix', keys: ['Shift+Z'], run: note('observe.fix'), meta: { unavailable: 'Nothing here offers a fix' } }])
    press('Shift+Z')
    expect(ran).toEqual(['observe.fix'])
    expect(toasts()).toEqual([])
    registerViewCommands('observe', [])
  })

  it('refuses a chord that is not one of the six a view may use, and registers nothing of that list', () => {
    expect(VIEW_CHORDS).toEqual(['Shift+6', 'Shift+8', 'Shift+9', 'Shift+Y', 'Shift+Z', 'Shift+Q'])
    // Shift+5 and Shift+7 are shared commands in every view (2.6): no view may take them.
    for (const chord of ['Shift+5', 'Shift+7', 'Space', 'Shift+1', 'Shift+J', 'Mod+5', 'Y', '5', 'Alt+Shift+5', 'Escape', 'PageDown']) {
      expect(
        () =>
          registerViewCommands('observe', [
            { id: 'observe.fine', title: 'A fine one', keys: ['Shift+Q'], run: () => {} },
            { id: 'observe.wrong', title: 'A wrong one', keys: [chord], run: () => {} },
          ]),
        chord,
      ).toThrow(`observe.wrong: ${chord} is not a chord a view may use`)
    }
    expect(getCommand('observe.fine')).toBeUndefined()
    expect(getCommand('observe.wrong')).toBeUndefined()
    // Written in another case or order it is still the same chord.
    expect(() => registerViewCommands('observe', [{ id: 'observe.zoomTimeline', title: 'Zoom the timeline', keys: ['shift+z'], run: () => {} }])).not.toThrow()
    expect(getCommand('observe.zoomTimeline')?.keys).toEqual(['shift+z'])
  })

  it('refuses a command that is not named after its view, two commands on one chord, and a chord that types while typing', () => {
    const one = (def: Parameters<typeof registerViewCommands>[1][number]) => () => registerViewCommands('build', [def])
    expect(one({ id: 'story.fix', title: 'Fix', run: () => {} })).toThrow('a command of the Build view is named build.<verb>')
    expect(one({ id: 'build.', title: 'Fix', run: () => {} })).toThrow('named build.<verb>')
    expect(one({ id: 'run.toggle', title: 'Play', run: () => {} })).toThrow('named build.<verb>')
    expect(one({ id: 'build.fix', title: 'Fix', keys: ['Shift+6'], allowInInputs: true, run: () => {} })).toThrow('cannot run while typing')
    expect(one({ id: 'build.fix', title: 'Fix', keys: ['Shift+6'], passthrough: true, run: () => {} })).toThrow('cannot leave its chords to the browser')
    expect(() =>
      registerViewCommands('build', [
        { id: 'build.fix', title: 'Fix', keys: ['Shift+6'], run: () => {} },
        { id: 'build.next', title: 'Next thing to fix', keys: ['Shift+6'], run: () => {} },
      ]),
    ).toThrow('build.next: Shift+6 is the chord of build.fix already')
    expect(() =>
      registerViewCommands('build', [
        { id: 'build.fix', title: 'Fix', run: () => {} },
        { id: 'build.fix', title: 'Fix again', run: () => {} },
      ]),
    ).toThrow('build.fix is given twice')
    expect(getCommand('build.fix')).toBeUndefined()
    expect(getCommand('run.toggle')?.title).toBe('Play or pause the scenario')
  })

  it('replaces the commands a view had when the view registers again: a dropped one frees its chord and is found nowhere', () => {
    const sheet = () => shortcutSections(allCommands(), true, { appMode: 'factory', factoryView: 'build' })
    // The open view's commands are a section of their own in the sheet, under the view's name.
    const titles = () => sheet().flatMap((section) => section.rows).map((row) => row.title)
    registerViewCommands('build', [
      { id: 'build.old', title: 'An old command', keys: ['Shift+9'], run: note('build.old') },
      { id: 'build.stays', title: 'One that stays', keys: ['Shift+Z'], run: note('build.stays') },
    ])
    registerViewCommands('build', [
      { id: 'build.fresh', title: 'A fresh command', keys: ['Shift+9'], run: note('build.fresh') },
      { id: 'build.stays', title: 'One that stays', keys: ['Shift+Z'], run: note('build.stays, the new one') },
    ])
    // Build is the open view. The chord has one command, the new one, and the press runs it.
    expect(commandsForChord('Shift+9').map((command) => command.id).filter((id) => viewOfCommand(id) === 'build')).toEqual(['build.fresh'])
    press('Shift+9')
    press('Shift+Z')
    expect(ran).toEqual(['build.fresh', 'build.stays, the new one'])
    // The registry has forgotten the old one: it is no command any more, by a key, by its id or in a list.
    expect(getCommand('build.old')).toBeUndefined()
    expect(commandMeta('build.old')).toBeUndefined()
    expect(allCommands().map((command) => command.id)).not.toContain('build.old')
    expect(runCommand('build.old')).toBe(false)
    expect(ran).toHaveLength(2)
    expect(titles()).toEqual(expect.arrayContaining(['A fresh command', 'One that stays']))
    expect(titles()).not.toContain('An old command')
    expect(paletteRows(allCommands(), 'old command').some((row) => row.type === 'command' && row.command.id === 'build.old')).toBe(false)
    // The one that stays kept its place in the registry, before the one that came new.
    const ids = allCommands().map((command) => command.id)
    expect(ids.indexOf('build.stays')).toBeLessThan(ids.indexOf('build.fresh'))
    // It stays forgotten when the keys go and come back with the interface…
    basic()
    expect(getCommand('build.old')).toBeUndefined()
    expect(getCommand('build.fresh')?.keys).toBeUndefined()
    useUI.setState({ appMode: 'factory' })
    expect(getCommand('build.old')).toBeUndefined()
    expect(getCommand('build.fresh')?.keys).toEqual(['Shift+9'])
    // …and is a command again when the view registers it again.
    registerViewCommands('build', [{ id: 'build.old', title: 'An old command', keys: ['Shift+9'], run: note('build.old') }])
    expect(getCommand('build.old')).toMatchObject({ keys: ['Shift+9'] })
    expect(getCommand('build.old')?.hidden).toBeUndefined()
    expect(commandMeta('build.old')).toMatchObject({ only: 'factory', view: 'build' })
    expect(enabled('build.old')).toBe(true)
    expect(getCommand('build.fresh')).toBeUndefined()
    expect(getCommand('build.stays')).toBeUndefined()
    press('Shift+9')
    expect(ran).toEqual(['build.fresh', 'build.stays, the new one', 'build.old'])
    // A list that is refused changes nothing: the view keeps what it had.
    expect(() => registerViewCommands('build', [{ id: 'build.wrong', title: 'Wrong', keys: ['Space'], run: () => {} }])).toThrow()
    expect(enabled('build.old')).toBe(true)
    // Another view's commands are never touched by it.
    expect(getCommand('story.record')).toBeDefined()
    // Left as the other tests expect it: Build with no command of its own.
    registerViewCommands('build', [])
    for (const id of ['build.old', 'build.fresh', 'build.stays']) expect(getCommand(id), id).toBeUndefined()
    expect(commandsForChord('Shift+9').filter((command) => viewOfCommand(command.id) === 'build')).toEqual([])
    expect(allCommands().filter((command) => viewOfCommand(command.id) === 'build')).toEqual([])
  })

  it('stands in the order of the views in the registry, whichever view registered first', () => {
    const viewsInOrder = () => {
      const seen: string[] = []
      for (const command of allCommands()) {
        const view = viewOfCommand(command.id)
        if (view && !seen.includes(view)) seen.push(view)
      }
      return seen
    }
    const story = allCommands().filter((command) => viewOfCommand(command.id) === 'story').map((command) => command.id)
    // Story and Simulate registered first (the `beforeAll` above); Observe comes next and Build last, as the
    // views' modules may finish loading in any order.
    registerViewCommands('observe', [{ id: 'observe.nextWork', title: 'Next piece of work', keys: ['Shift+9'], run: note('observe.nextWork') }])
    registerViewCommands('build', [
      { id: 'build.lens.next', title: 'Colour by: the next one', keys: ['Shift+9'], run: note('build.lens.next') },
      { id: 'build.fix', title: 'Fix it', keys: ['Shift+8'], run: note('build.fix') },
    ])
    expect(viewsInOrder()).toEqual(['build', 'story', 'simulate', 'observe'])
    expect(commandsForChord('Shift+9').map((command) => command.id)).toEqual(['build.lens.next', 'story.otherWay', 'observe.nextWork'])
    // Every command is still there, each view's in its own order, after the shared ones, with its key and its view.
    const ids = allCommands().map((command) => command.id)
    expect(ids.filter((id) => viewOfCommand(id) === 'story')).toEqual(story)
    expect(ids.filter((id) => viewOfCommand(id) === 'build')).toEqual(['build.lens.next', 'build.fix'])
    expect(ids.indexOf('build.lens.next')).toBeGreaterThan(ids.indexOf('scenario.delete'))
    expect(new Set(ids).size).toBe(ids.length)
    expect(getCommand('story.otherWay')?.keys).toEqual(['Shift+9'])
    expect(commandMeta('story.otherWay')).toMatchObject({ only: 'factory', view: 'story' })
    // A view in the middle that registers again, with one command more, keeps its place: the new one is Story's last.
    registerViewCommands('story', [
      { id: 'story.record', title: 'Record steps by clicking shapes', keys: ['Shift+8'], run: note('story.record') },
      { id: 'story.caption', title: 'Edit the caption of this step', keys: ['Shift+Y'], run: note('story.caption'), enabled: () => ran.length < 100 },
      { id: 'story.addStep', title: 'Add the next step', keys: ['Shift+6'], run: note('story.addStep'), enabled: () => canGo },
      { id: 'story.otherWay', title: 'Another way from here', keys: ['Shift+9'], run: note('story.otherWay'), enabled: () => canGo },
      { id: 'story.route', title: 'Show the route so far', keys: ['Shift+Z'], run: note('story.route') },
    ])
    expect(viewsInOrder()).toEqual(['build', 'story', 'simulate', 'observe'])
    const after = allCommands().map((command) => command.id)
    expect(after.filter((id) => viewOfCommand(id) === 'story')).toEqual([...story, 'story.route'])
    expect(after.indexOf('story.route')).toBeLessThan(after.indexOf('simulate.addChange'))
    // The keys still run the open view's command, and only that one.
    press('Shift+9')
    ui().setFactoryView('observe')
    press('Shift+9')
    expect(ran).toEqual(['build.lens.next', 'observe.nextWork'])
    // In Basic the views that moved have no keys, as the one that registered.
    basic()
    for (const id of ['build.lens.next', 'story.route', 'simulate.addChange', 'observe.nextWork']) expect(getCommand(id)?.keys, id).toBeUndefined()
    useUI.setState({ appMode: 'factory' })
    // Left as the other tests expect it: Story as it was, Build and Observe with no command of their own.
    registerViewCommands('story', [
      { id: 'story.record', title: 'Record steps by clicking shapes', keys: ['Shift+8'], run: note('story.record') },
      { id: 'story.caption', title: 'Edit the caption of this step', keys: ['Shift+Y'], run: note('story.caption'), enabled: () => ran.length < 100 },
      { id: 'story.addStep', title: 'Add the next step', keys: ['Shift+6'], run: note('story.addStep'), enabled: () => canGo },
      { id: 'story.otherWay', title: 'Another way from here', keys: ['Shift+9'], run: note('story.otherWay'), enabled: () => canGo },
    ])
    registerViewCommands('build', [])
    registerViewCommands('observe', [])
    expect(viewsInOrder()).toEqual(['story', 'simulate'])
  })

  it('forgets nothing but the view’s own: a view that registers before the app’s commands, or gives an empty list twice', () => {
    registerViewCommands('observe', [])
    registerViewCommands('observe', [])
    expect(getCommand('run.toggle')?.title).toBe('Play or pause the scenario')
    expect(getCommand('story.record')).toBeDefined()
    expect(getCommand('simulate.addChange')).toBeDefined()
  })
})

describe('the palette', () => {
  const found = (query: string) => paletteRows(allCommands(), query).filter((row): row is PaletteItem => row.type === 'command')

  it('finds play, scenario and interface', () => {
    expect(found('play')[0].command.id).toBe('run.toggle')
    const scenario = found('scenario').map((row) => row.command.id)
    for (const id of ['scenario.pick', 'scenario.next', 'scenario.previous', 'scenario.new', 'scenario.duplicate', 'scenario.rename', 'scenario.delete', 'run.toggle']) {
      expect(scenario, id).toContain(id)
    }
    // "Hide or show the panels and bars" is the third thing the word finds, by the title it had: "Show interface".
    expect(found('interface').slice(0, 3).map((row) => row.command.id).sort()).toEqual(['factory.interface.basic', 'factory.interface.factory', 'view.ui'])
    expect(found('basic')[0].command.id).toBe('factory.interface.basic')
    expect(found('story')[0].command.id).toBe('factory.view.story')
    expect(found('dock')[0].command.id).toBe('factory.dock')
  })

  it('finds “Use the Basic interface” by each of its keywords and by its name, and the row bears no second line', () => {
    const basic = getCommand('factory.interface.basic')!
    expect([basic.title, basic.keys, commandMeta(basic.id), found('basic')[0].hint]).toEqual(['Use the Basic interface', ['Shift+0'], { names: ['Basic'] }, undefined])
    expect(basic.keywords).toBe('switch plain diagramming data flow packets simple classic leave ai factory')
    const finds = (typed: string) => found(typed).some((row) => row.command.id === basic.id)
    expect([...basic.keywords!.split(' '), 'Basic'].filter((typed) => !finds(typed))).toEqual([])
  })

  it('lists the Factory group between Flow and Agent', () => {
    const headings = paletteRows(allCommands(), '')
      .filter((row) => row.type === 'heading')
      .map((row) => row.title)
    expect(headings.slice(headings.indexOf('Flow'), headings.indexOf('Flow') + 3)).toEqual(['Flow', 'Factory', 'Agent'])
    const twins = paletteRows(allCommands(), '').filter((row) => row.type === 'command' && row.command.id.endsWith('.page'))
    expect(twins).toEqual([])
  })

  it('says why a command is greyed: whose interface it belongs to, or what it waits for', () => {
    const row = (query: string, id: string) => found(query).find((item) => item.command.id === id)!
    expect(row('play data flow', 'flow.toggle')).toMatchObject({ enabled: false, blocked: true, hint: BASIC_ONLY })
    expect(row('rename the scenario', 'scenario.rename')).toMatchObject({ enabled: false, blocked: true, hint: 'A built-in scenario cannot be renamed. Duplicate it first' })
    expect(row('follow', 'run.follow')).toMatchObject({ enabled: false, blocked: true })
    basic()
    expect(found('play')[0].command.id).toBe('flow.toggle')
    expect(row('play or pause the scenario', 'run.toggle')).toMatchObject({ enabled: false, blocked: true, hint: FACTORY_ONLY })
    expect(row('go to story', 'factory.view.story')).toMatchObject({ enabled: true })
  })
})

describe('the cheat sheet', () => {
  const sheet = (appMode: 'factory' | 'basic', singleKeys = true, factoryView: (typeof FACTORY_VIEWS)[number] = 'build') =>
    shortcutSections(allCommands(), singleKeys, { appMode, factoryView })
  const rowsOf = (sections: ReturnType<typeof sheet>, title: string) => sections.find((section) => section.title === title)?.rows ?? []

  it('leads with the Factory group in AI factory and leaves Basic’s data flow out', () => {
    const sections = sheet('factory')
    expect(sections[0].title).toBe('Factory')
    expect(sections.map((section) => section.title)).not.toContain('Flow')
    expect(sections.map((section) => section.title).slice(1)).toEqual(['Tools', 'Insert', 'Edit', 'Select', 'Arrange', 'Style', 'Layers', 'View', 'Agent', 'File', 'Help'])
    const factory = rowsOf(sections, 'Factory')
    expect(factory.map((row) => [row.key, row.chords])).toEqual([
      ['factory.interface.basic', ['Shift+0']],
      ['factory.view.build', ['Shift+1']],
      ['factory.view.story', ['Shift+2']],
      ['factory.view.simulate', ['Shift+3']],
      ['factory.view.observe', ['Shift+4']],
      ['factory.panel', ['Shift+J']],
      ['factory.dock', ['Y']],
      ['factory.lens.next', ['9']],
      // What work waits for (ai-factory-toc.md, T7.1): the switch of the signs, and the way to what holds work up now.
      ['factory.waits', ['Alt+W']],
      ['factory.waits.next', ['Alt+G']],
      ['run.toggle', ['Space']],
      ['run.restart', ['Shift+P']],
      ['run.stepForward', ["'", 'PageDown']],
      ['run.stepBack', [';', 'PageUp']],
      ['run.faster', ['.']],
      ['run.slower', [',']],
      ['run.sendOne', ['E']],
      ['run.follow', ['8']],
      ['run.compare', ['Shift+M']],
      ['scenario.pick', ['\\']],
      ['scenario.next', ["Shift+'"]],
      ['scenario.previous', ['Shift+;']],
      // A breakpoint's three (src/ui/breakpoints/commands.ts), after the run's and the scenario's own: the chord a Mac reaches without fn first.
      ['debug.breakpoint', ['Alt+P', 'F9']],
      ['debug.breakpoints.clearAll', ['Alt+Shift+P', 'Shift+Mod+F9']],
      ['debug.toBreakpoint', ['Alt+J', 'Shift+F9']],
      // A debugger's steps for the piece of work in hand, its card and its camera (src/ui/runDebug/commands.ts).
      ['debug.over', ['Alt+.', 'F8']],
      ['debug.into', ['Alt+Shift+.', 'F7']],
      ['debug.out', ['Alt+Shift+,', 'Shift+F8']],
      ['debug.back', ['Alt+,', 'Shift+F7']],
      ['debug.card', ['Alt+L']],
      ['debug.pov', ['Alt+V']],
      // The eight chords of the grammar (2.6) end the section: the two shared commands among them, in their places.
      ['factory.present', ['Shift+5']],
      ['grammar:Shift+6', ['Shift+6']],
      ['scenario.fromHere', ['Shift+7']],
      ['grammar:Shift+8', ['Shift+8']],
      ['grammar:Shift+9', ['Shift+9']],
      ['grammar:Shift+Y', ['Shift+Y']],
      ['grammar:Shift+Z', ['Shift+Z']],
      ['grammar:Shift+Q', ['Shift+Q']],
    ])
    // No key is listed twice with two meanings.
    const all = sections.flatMap((section) => section.rows)
    expect(all.filter((row) => row.chords.includes('Space')).map((row) => row.key)).toEqual(['run.toggle'])
  })

  it('lists a view’s own commands only while that view is open', () => {
    const keys = (sections: ReturnType<typeof sheet>) => sections.flatMap((section) => section.rows).map((row) => row.key)
    expect(keys(sheet('factory', true, 'story'))).toContain('story.record')
    expect(keys(sheet('factory', true, 'build'))).not.toContain('story.record')
    expect(keys(sheet('basic', true, 'story'))).not.toContain('story.record')
  })

  it('keeps the Factory group between Flow and Agent in Basic, with only the keys that work there, and files "Present" under View there', () => {
    // As the dialog reads it there: the store is in Basic first, which files "Present" anew.
    useUI.setState({ appMode: 'basic' })
    const sections = sheet('basic')
    const titles = sections.map((section) => section.title)
    expect(titles.slice(titles.indexOf('Flow'), titles.indexOf('Flow') + 3)).toEqual(['Flow', 'Factory', 'Agent'])
    // The ways into the other interface. "Present" runs here: it stands under View, as in the View menu.
    expect(rowsOf(sections, 'Factory').map((row) => row.key)).toEqual([
      'factory.interface.basic',
      'factory.view.build',
      'factory.view.story',
      'factory.view.simulate',
      'factory.view.observe',
    ])
    expect(rowsOf(sections, 'View').map((row) => row.key)).toContain('factory.present')
    expect(getCommand('factory.present')).toMatchObject({ group: 'View', keys: ['Shift+5'] })
    // Back in AI factory it is one of the factory's own again.
    useUI.setState({ appMode: 'factory' })
    expect(getCommand('factory.present')).toMatchObject({ group: 'Factory', keys: ['Shift+5'] })
    // A breakpoint pauses Basic's data flow too (src/ui/breakpoints/commands.ts): its two that run there are filed with the flow's.
    expect(rowsOf(sections, 'Flow').map((row) => row.key)).toEqual(['flow.toggle', 'flow.stop', 'flow.burst', 'flow.faster', 'flow.slower', 'flow.counters', 'debug.breakpoint', 'debug.breakpoints.clearAll'])
  })

  it('shows Page Down and Page Up for the steps when single-key shortcuts are off', () => {
    const factory = rowsOf(sheet('factory', false), 'Factory')
    expect(factory.map((row) => [row.key, row.chords])).toEqual([
      // Two chords of "What work waits for" have Alt in them: they are no single keys, and stay.
      ['factory.waits', ['Alt+W']],
      ['factory.waits.next', ['Alt+G']],
      // Space is a named key, and no single letter: Play keeps it.
      ['run.toggle', ['Space']],
      ['run.stepForward', ['PageDown']],
      ['run.stepBack', ['PageUp']],
      // A breakpoint's keys are no single keys either: the chords with Alt and Mod stay, and after them F9.
      ['debug.breakpoint', ['Alt+P', 'F9']],
      ['debug.breakpoints.clearAll', ['Alt+Shift+P', 'Shift+Mod+F9']],
      ['debug.toBreakpoint', ['Alt+J', 'Shift+F9']],
      // And so are a debugger's steps: chords with Alt, and function keys after them.
      ['debug.over', ['Alt+.', 'F8']],
      ['debug.into', ['Alt+Shift+.', 'F7']],
      ['debug.out', ['Alt+Shift+,', 'Shift+F8']],
      ['debug.back', ['Alt+,', 'Shift+F7']],
      ['debug.card', ['Alt+L']],
      ['debug.pov', ['Alt+V']],
    ])
  })

  it('lists every command as before when it is not told where it is read', () => {
    const titles = shortcutSections(allCommands()).map((section) => section.title)
    expect(titles.slice(titles.indexOf('Flow'), titles.indexOf('Flow') + 3)).toEqual(['Flow', 'Factory', 'Agent'])
  })
})
