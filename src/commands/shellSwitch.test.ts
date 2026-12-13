// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IS_CLASSIC, IS_SIMPLE, NOW_CLASSIC, nowSimple, NOW_SIMPLE_AGAIN, SIMPLE_DID_NOT_LOAD, TUTORIAL_IS_CLASSIC, USE_CLASSIC, USE_CLASSIC_HINT, USE_SIMPLE, USE_SIMPLE_HINT } from '../factory/words/shellSwitch'
import { useDoc } from '../store/docStore'
import { leanInUse, startShell } from '../store/shellChoice'
import { useUI } from '../store/uiStore'
import { leanGivesDocksBack } from '../ui/factory/leanDocks'
import { leanGivesSidePanelBack } from '../ui/sidePanel/away'
import { registerAllCommands } from './defs'
import { FIND_A_COMMAND } from './defs/help'
import { resetApp, select, toasts, ui } from './defs/testkit'
import { commandHint, commandUnavailable } from './meta'
import { paletteRows } from './palette/model'
import { allCommands, getCommand, isEnabled, runCommand, setSingleKeysEnabled, shortcutLabel } from './registry'
import { layLeanRoom, leanDidNotCome, SHELL_FULL, SHELL_LEAN } from './shellSwitch'

/*
 * The switch between the classic UI and the simple one (UI-v2): two commands, each of which can run only while
 * the other interface is in use, and one deed that keeps the choice, takes the simple UI's room or gives the
 * classic UI's back, says where the person is and writes nothing but the panels. The registry and the stores
 * are the app's own; the words are read from their one file (their letters are held in
 * src/factory/words/shellSwitch.test.ts).
 */

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())
const session = vi.hoisted(() => ({ practice: false }))
vi.mock('../persistence/practice', async (original) => ({ ...(await original<typeof import('../persistence/practice')>()), inPractice: () => session.practice }))
/** Whether an agent is at work: the word the deed hands the side panel's keeper. No agent is asked anything. */
const agent = vi.hoisted(() => ({ working: false }))
vi.mock('../ui/agent/actions', async (original) => ({ ...(await original<typeof import('../ui/agent/actions')>()), agentIsWorking: () => agent.working }))

const kept = () => localStorage.getItem('superglass.shell')
/** Where this browser keeps which of the app's two interfaces the simple UI was last in (../store/leanOpensIn.ts). */
const LEAN_INTERFACE = 'superglass.lean.interface'
const can = (id: string) => isEnabled(getCommand(id)!)
/** The commands the list finds for what was typed, the first row first. */
const found = (typed: string) => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
/** The key of the list of commands, as the registry prints it now: what the deed hands the sentence first. */
const listKey = () => shortcutLabel(FIND_A_COMMAND)
/** What is said at the switch to the simple UI, with the list's key as the registry prints it now. */
const nowSimpleSaid = () => nowSimple(listKey())
const CLOSED = { layers: false, inspector: false }
/** The views whose panel under the drawing is open. */
const openDocks = () => Object.entries(ui().dock).flatMap(([view, dock]) => (dock.open ? [view] : []))
/** Y on the open view's panel under the drawing, as a person opens it. */
const openDock = (view: 'build' | 'observe') => {
  useUI.setState({ factoryView: view })
  ui().setDock({ open: true })
}

beforeEach(() => {
  session.practice = false
  agent.working = false
  localStorage.clear()
  // The person of these cases was in AI factory in the simple UI before: a switch keeps the place they are in.
  localStorage.setItem(LEAN_INTERFACE, 'factory')
  startShell(null)
  // A case may leave the simple UI in use: what it holds of the classic UI's room is given back, so that no case meets another's.
  leanGivesSidePanelBack()
  leanGivesDocksBack()
  setSingleKeysEnabled(true)
  resetApp()
  registerAllCommands()
})

describe('the two commands of the switch between the classic UI and the simple one', () => {
  it('are among the app’s own commands, in the group View, with no key, each with its title and its second line', () => {
    for (const [id, title, hint] of [[SHELL_LEAN, USE_SIMPLE, USE_SIMPLE_HINT], [SHELL_FULL, USE_CLASSIC, USE_CLASSIC_HINT]]) {
      const command = allCommands().find((one) => one.id === id)
      expect([command?.title, command?.group, command?.keys ?? [], commandHint(id)], id).toEqual([title, 'View', [], hint])
    }
  })

  it('each run only while the other interface is in use, keep the choice and say where the person is; what was said of the interface that is left goes', () => {
    expect([can(SHELL_LEAN), can(SHELL_FULL), commandUnavailable(SHELL_FULL)]).toEqual([true, false, IS_CLASSIC])
    expect(runCommand(SHELL_LEAN)).toBe(true)
    expect([leanInUse(), kept(), toasts()]).toEqual([true, 'lean', [nowSimpleSaid()]])
    expect([can(SHELL_LEAN), can(SHELL_FULL), commandUnavailable(SHELL_LEAN)]).toEqual([false, true, IS_SIMPLE])
    expect(runCommand(SHELL_LEAN)).toBe(false)
    expect(runCommand(SHELL_FULL)).toBe(true)
    expect([leanInUse(), kept(), toasts()]).toEqual([false, 'full', [NOW_CLASSIC]])
  })

  it('are greyed in a tutorial’s practice tab, whichever interface is in use, and say that a tutorial runs in the classic UI', () => {
    session.practice = true
    for (const id of [SHELL_LEAN, SHELL_FULL]) {
      expect([can(id), commandUnavailable(id), runCommand(id)], id).toEqual([false, TUTORIAL_IS_CLASSIC, false])
    }
    expect([leanInUse(), kept()]).toEqual([false, null])
  })

  it('are found in the list by the words a person would type; each leads it for the one word of the interface it goes to while it can run, and stands behind what led before it came while it cannot', () => {
    for (const typed of ['simple ui', 'ui-v2', 'v2', 'streamlined', 'switch', 'use the simple ui']) expect(found(typed), typed).toContain(SHELL_LEAN)
    expect(found('simple')[0]).toBe(SHELL_LEAN)
    // Greyed, the way back stands behind what its word led with before it came: Enter still lays the shape theme.
    expect(found('classic').slice(0, 3)).toEqual(['theme.classic', 'factory.interface.basic', SHELL_FULL])
    // So it is for its name of today: the shape that led “advanced” leads it still.
    expect(found('advanced').slice(0, 2)).toEqual(['insert.concept.aws-res-shield-aws-shield-advanced', SHELL_FULL])
    runCommand(SHELL_LEAN)
    for (const typed of ['classic ui', 'advanced ui', 'use the classic ui', 'switch']) expect(found(typed), typed).toContain(SHELL_FULL)
    for (const name of ['classic', 'advanced']) expect(found(name)[0], name).toBe(SHELL_FULL)
    expect(found('simple')[0]).not.toBe(SHELL_LEAN)
  })

  it('switch while someone presents without a word, and presenting does not end', () => {
    useUI.setState({ presenting: true, showUI: false })
    expect(runCommand(SHELL_LEAN)).toBe(true)
    expect([leanInUse(), toasts(), ui().presenting, ui().showUI]).toEqual([true, [], true, false])
  })

  it('write nothing but the panels: in the simple UI the drawing, its undo steps, the selection, the scenario and the view are the very same; back in the classic UI so are the side panel’s tab, its parts and every view’s dock', () => {
    useDoc.getState().updateNode('a', { label: 'Renamed' })
    select(['a'])
    expect(useDoc.getState().past.length).toBeGreaterThan(0)
    const work = () => [useDoc.getState().doc, useDoc.getState().past, ui().selection, ui().scenarioId, ui().factoryView]
    const room = () => [ui().sidePanel, ui().panels, ...Object.values(ui().dock)]
    const before = { work: work(), room: room() }
    runCommand(SHELL_LEAN)
    work().forEach((now, at) => expect(now, `in UI-v2, thing ${at}`).toBe(before.work[at]))
    runCommand(SHELL_FULL)
    work().forEach((now, at) => expect(now, `back in the classic UI, thing ${at}`).toBe(before.work[at]))
    room().forEach((now, at) => expect(now, `back in the classic UI, the room’s thing ${at}`).toBe(before.room[at]))
  })

  it('never pass a run over: the two run one directly after the other end in the classic UI', () => {
    expect([runCommand(SHELL_LEAN), runCommand(SHELL_FULL)]).toEqual([true, true])
    expect([leanInUse(), kept()]).toEqual([false, 'full'])
  })
})

describe('which of the app’s two interfaces a switch into the simple UI (UI-v2) comes to', () => {
  const interfaces = () => [ui().appMode, localStorage.getItem(LEAN_INTERFACE), localStorage.getItem('superglass.interface')]

  it('comes to Basic, a plain diagram, in a browser that never was in the simple UI, and keeps that for the simple UI alone; from then on a switch either way keeps the place a person is in', () => {
    localStorage.removeItem(LEAN_INTERFACE)
    runCommand(SHELL_LEAN)
    expect(interfaces()).toEqual(['basic', 'basic', null])
    runCommand(SHELL_FULL)
    expect(ui().appMode).toBe('basic')
    ui().setAppMode('factory')
    runCommand(SHELL_LEAN)
    expect(interfaces()).toEqual(['factory', 'factory', 'factory'])
  })

  it('takes the room of the place it comes to: in Basic the side panel and the panels are closed as in AI factory', () => {
    localStorage.removeItem(LEAN_INTERFACE)
    runCommand(SHELL_LEAN)
    expect([ui().appMode, ui().panels]).toEqual(['basic', CLOSED])
  })
})

describe('the room of the simple UI (UI-v2), taken and given back by the switch', () => {
  // The store's docks are not the test kit's to lay: every case of these starts in Build with each panel under the drawing closed.
  beforeEach(() => useUI.setState({ factoryView: 'build', dock: Object.fromEntries(Object.entries(ui().dock).map(([view, dock]) => [view, { ...dock, open: false }])) as ReturnType<typeof ui>['dock'] }))

  it('the switch to the simple UI closes the side panel and every panel under the drawing, and says where everything still is, with the list’s key as the registry prints it', () => {
    openDock('observe')
    openDock('build')
    runCommand(SHELL_LEAN)
    expect([ui().panels, ui().sidePanel, openDocks()]).toEqual([CLOSED, 'design', []])
    expect(listKey()).toBeDefined()
    expect(toasts()).toEqual([nowSimple(listKey())])
    expect(toasts()[0]).toContain(`or ${listKey()}.`)
  })

  it('says the same where no single key runs and in Basic: the sentence names no key of a panel', () => {
    setSingleKeysEnabled(false)
    runCommand(SHELL_LEAN)
    expect(toasts()).toEqual([nowSimple(listKey())])
    runCommand(SHELL_FULL)
    // The whole sentence is said at a page's first switch: a page of its own, its commands made anew.
    registerAllCommands()
    useUI.setState({ appMode: 'basic' })
    runCommand(SHELL_LEAN)
    expect(toasts()).toEqual([nowSimple(listKey())])
  })

  it('the way back gives the room back exactly, takes back the very sentence that was said, and says where the person is', () => {
    openDock('observe')
    useUI.setState({ panels: { layers: true, inspector: false }, sidePanel: 'agent' })
    const [parts, record] = [ui().panels, ui().dock.observe]
    runCommand(SHELL_LEAN)
    expect(toasts()).toEqual([nowSimpleSaid()])
    runCommand(SHELL_FULL)
    expect([ui().sidePanel, ui().panels, openDocks()]).toEqual(['agent', { layers: true, inspector: false }, ['observe']])
    expect([ui().panels, ui().dock.observe]).toEqual([parts, record])
    expect(ui().panels).toBe(parts)
    expect(ui().dock.observe).toBe(record)
    expect(toasts()).toEqual([NOW_CLASSIC])
  })

  it('a page that starts in the simple UI has the room laid as it rests, and nothing is said; one that starts in the classic UI is left as it is', () => {
    openDock('build')
    layLeanRoom()
    expect([ui().panels, openDocks(), toasts()]).toEqual([{ layers: true, inspector: true }, ['build'], []])
    startShell('lean')
    layLeanRoom()
    expect([ui().panels, ui().sidePanel, openDocks(), toasts()]).toEqual([CLOSED, 'design', [], []])
  })

  it('leaves the chat in front, alone, where an agent is at work with the chat in front, and closes the panels under the drawing', () => {
    agent.working = true
    openDock('build')
    useUI.setState({ sidePanel: 'agent' })
    runCommand(SHELL_LEAN)
    expect([ui().sidePanel, ui().panels, openDocks()]).toEqual(['agent', CLOSED, []])
  })

  it('is taken while someone presents, without a word: presenting does not end and the interface stays hidden (a guard)', () => {
    openDock('build')
    useUI.setState({ presenting: true, showUI: false })
    runCommand(SHELL_LEAN)
    expect([ui().panels, openDocks(), toasts(), ui().presenting, ui().showUI]).toEqual([CLOSED, [], [], true, false])
  })

  it('is not left behind for the next case: after this file’s own start the classic UI is in use and a giving back lays nothing (a guard)', () => {
    runCommand(SHELL_LEAN)
    localStorage.clear()
    startShell(null)
    leanGivesSidePanelBack()
    leanGivesDocksBack()
    const heard = vi.fn()
    const stop = useUI.subscribe(heard)
    leanGivesSidePanelBack()
    leanGivesDocksBack()
    stop()
    expect([leanInUse(), heard.mock.calls.length]).toEqual([false, 0])
  })
})

describe('what is said at a switch into the simple UI (UI-v2), whole once in a page', () => {
  // Every case ends with the classic UI in use and the room's holders empty: no later case of this file meets the simple UI.
  afterEach(() => {
    localStorage.clear()
    startShell(null)
    leanGivesSidePanelBack()
    leanGivesDocksBack()
  })

  it('says the whole sentence at the first switch into the simple UI in a page and, at every later one in that page, its first and last sentences alone; a load of the page, which makes its commands anew, starts it anew', () => {
    runCommand(SHELL_LEAN)
    expect(toasts()).toEqual([nowSimpleSaid()])
    runCommand(SHELL_FULL)
    runCommand(SHELL_LEAN)
    expect(toasts()).toEqual([NOW_SIMPLE_AGAIN])
    runCommand(SHELL_FULL)
    runCommand(SHELL_LEAN)
    expect(toasts()).toEqual([NOW_SIMPLE_AGAIN])
    runCommand(SHELL_FULL)
    registerAllCommands()
    runCommand(SHELL_LEAN)
    expect(toasts()).toEqual([nowSimpleSaid()])
  })

  it('does not take a switch made while someone presents, which says nothing, for the first', () => {
    useUI.setState({ presenting: true })
    runCommand(SHELL_LEAN)
    expect(toasts()).toEqual([])
    useUI.setState({ presenting: false })
    runCommand(SHELL_FULL)
    runCommand(SHELL_LEAN)
    expect(toasts()).toEqual([nowSimpleSaid()])
  })
})

describe('where the two lines of the simple UI (UI-v2) cannot be fetched', () => {
  beforeEach(() => useUI.setState({ factoryView: 'build', dock: Object.fromEntries(Object.entries(ui().dock).map(([view, dock]) => [view, { ...dock, open: false }])) as ReturnType<typeof ui>['dock'] }))
  // Every case ends with the classic UI in use and the room's holders empty, a red one too: no later case of this file meets the simple UI.
  afterEach(() => {
    localStorage.clear()
    startShell(null)
    leanGivesSidePanelBack()
    leanGivesDocksBack()
  })

  it('`leanDidNotCome` in the simple UI puts the classic UI in use for this page and keeps what the browser kept, gives the room back exactly, takes back what was said of the simple UI and says that it could not be loaded; while someone presents it says nothing', () => {
    openDock('observe')
    useUI.setState({ panels: { layers: true, inspector: false }, sidePanel: 'agent' })
    const [parts, record] = [ui().panels, ui().dock.observe]
    runCommand(SHELL_LEAN)
    expect([leanInUse(), kept(), toasts()]).toEqual([true, 'lean', [nowSimpleSaid()]])
    leanDidNotCome()
    expect([leanInUse(), kept(), ui().sidePanel, openDocks()]).toEqual([false, 'lean', 'agent', ['observe']])
    expect(ui().panels).toBe(parts)
    expect(ui().dock.observe).toBe(record)
    expect(toasts()).toEqual([SIMPLE_DID_NOT_LOAD])
    runCommand(SHELL_LEAN)
    useUI.setState({ presenting: true })
    leanDidNotCome()
    expect([leanInUse(), toasts(), ui().presenting]).toEqual([false, [], true])
  })

  it('`leanDidNotCome` in the classic UI does nothing and says nothing (a guard)', () => {
    const heard = vi.fn()
    const stop = useUI.subscribe(heard)
    leanDidNotCome()
    stop()
    expect([leanInUse(), kept(), toasts(), heard.mock.calls.length]).toEqual([false, null, [], 0])
  })
})
