// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { factoryGraph, openScenario, pickScenario, playhead, runBeats, runReader, stageLeast, stageMoment, useRun } from '../../factory'
import { lineWithReviewer } from '../../factory/engine/testcases'
import { factoryDoc } from '../../factory/engine/testkit'
import { waitingAt } from '../../factory/waits'
import type { Constraint, Stop, Waiting } from '../../factory/waits'
import { NO_LOAD_TO_PLAY } from '../../factory/words/loadTitles'
import { createDocument } from '../../model/defaults'
import { BUILT_IN_SCENARIOS, scenariosOf } from '../../model/factory'
import type { StationId } from '../../model/types'
import { loadSample } from '../../samples/index'
import { useDoc } from '../../store/docStore'
import { FACTORY_LENSES, useUI } from '../../store/uiStore'
import { registryLookup, resolveMenu } from '../../ui/chrome/menuModel'
import type { MenuRow } from '../../ui/chrome/menuModel'
import { menusFor } from '../../ui/chrome/menuSpec'
import type { MenuSpec } from '../../ui/chrome/menuSpec'
import { registerFactoryView } from '../../ui/factory/slots'
import { registerWhatIfActions, whatIfActions } from '../../ui/factory/whatIfActions'
import type { WhatIfActions } from '../../ui/factory/whatIfActions'
import { shortcutSections } from '../cheatsheet/model'
import { FACTORY_ONLY } from '../interface'
import { commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import { allCommands, chordConflicts, commandsForChord, getCommand, installHotkeys, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { press, resetApp, toasts, ui } from './testkit'
import { waitForCard } from '../../ui/factory/viewsTestkit'

// `needsCard` has left the table of views: the fifth view is in the first paint, as the
// four are. This file holds "Play all the work from the start" coming and going
// with the fifth view's tab, so it makes the view wait for its card itself, before the registry is made.
waitForCard('bottleneck')

/** The command of the last lens of the list: the shared commands are registered after the lenses. */
const LAST_LENS = `factory.lens.${FACTORY_LENSES[FACTORY_LENSES.length - 1]}`

/*
 * The shared commands of "What work waits for" (ai-factory-toc.md, T7.1 and T9.8, item 8): `factory.waits` on
 * Alt+W, `factory.waits.next` on Alt+G, `factory.waits.previous` and `factory.stream` with no chord. The first
 * three are in the palette, the first two on the cheat sheet and in the Factory menu (under "This run"), in AI
 * factory alone. `factory.stream` plays in the fifth view: it is hidden, as that view's own command is, until
 * the view has its tab, and from then on it is in the palette and the menu too. A press of Alt+G on which nothing
 * can run says why, once a press. Alt+G asks the one reader as the stage asks it for the signs it draws: with the
 * stage's bar and at the moment the signs are of, which in steps is not the
 * playhead's time.
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())
// The one reader of what work waits for, as it is: wrapped, so that a test can have it name shapes that hold work up.
vi.mock('../../factory/waits', async (original) => {
  const real = await original<typeof import('../../factory/waits')>()
  return { ...real, waitingAt: vi.fn(real.waitingAt) }
})

const IDS = ['factory.waits', 'factory.waits.next', 'factory.waits.previous', 'factory.stream'] as const

let uninstall = () => {}
const takeBack: Array<() => void> = []

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

beforeEach(() => {
  const spec = lineWithReviewer()
  resetApp(factoryDoc(spec.shapes, spec.connectors))
})
afterEach(() => {
  for (const undo of takeBack.splice(0)) undo()
  vi.mocked(waitingAt).mockClear()
  vi.mocked(waitingAt).mockImplementation((...args) => REAL.waitingAt(...args))
  useRun.getState().pause()
  useRun.getState().setMotion('beats')
})

const REAL = await vi.importActual<typeof import('../../factory/waits')>('../../factory/waits')

const run = () => useRun.getState()
const enabled = (id: string): boolean => isEnabled(getCommand(id)!)

/**
 * The load of the scenario in hand on the stage, worked out whole, in time, as the views that play a load play
 * it: at its start, which is a moment of the run (in steps the stage has no moment until a step has come to
 * rest: the last tests of this file).
 */
async function stageTheLoad(): Promise<void> {
  run().setPart('load')
  run().ensure()
  await vi.waitFor(() => expect(run().status).toBe('ready'), { timeout: 20_000, interval: 10 })
  run().setMotion('time')
}

/** A shape that holds work up, as the reader will name it. */
const stop = (at: StationId): Stop => ({ at, cause: 'full', cases: 3, from: [], has: [], ends: 'open', until: null, free: null })
/** Has the reader answer that these shapes hold work up, whatever the moment. */
function heldUp(...at: StationId[]): void {
  vi.mocked(waitingAt).mockImplementation((_run, _graph, _reader, time): Waiting => ({ time, waits: [], stops: at.map(stop) }))
}
/** Stands in for Simulate's session: selects the shape, as the session does, and writes down which shapes were gone to. */
function recordSelections(): StationId[] {
  const went: StationId[] = []
  const actions: WhatIfActions = {
    ...whatIfActions(),
    selectStation: (id) => {
      went.push(id)
      ui().select({ nodeIds: [id.slice(id.lastIndexOf('/') + 1)], edgeIds: [] })
      return true
    },
  }
  takeBack.push(registerWhatIfActions(actions))
  return went
}
/** The command of every row of a menu bar, the submenus' rows included. */
function menuCommands(menus: readonly MenuSpec[]): string[] {
  const ids = (rows: MenuRow[]): string[] => rows.flatMap((row) => (row.type === 'command' ? [row.id] : row.type === 'submenu' ? ids(row.rows) : []))
  return menus.flatMap((menu) => ids(resolveMenu(menu.entries, { lookup: registryLookup, doc: createDocument(), viewMode: '2d' })))
}

describe('the four shared commands, as they are registered', () => {
  it('have the ids, titles and chords of T7.1, in the group Factory, after the lenses and before the playback', () => {
    expect(IDS.map((id) => [id, getCommand(id)?.title, getCommand(id)?.group, getCommand(id)?.keys ?? []])).toEqual([
      ['factory.waits', 'Show or hide the signs for waiting work', 'Factory', ['Alt+W']],
      ['factory.waits.next', 'Go to what holds work up now', 'Factory', ['Alt+G']],
      ['factory.waits.previous', 'Go to what holds work up now: the one before', 'Factory', []],
      ['factory.stream', 'Play all the work from the start', 'Factory', []],
    ])
    const ids = allCommands().map((command) => command.id)
    expect(ids.slice(ids.indexOf(LAST_LENS) + 1, ids.indexOf('run.toggle'))).toEqual([...IDS])
  })

  it('have their chords to themselves: Alt+W and Alt+G each run one command, and no other command stands on them', () => {
    expect(commandsForChord('Alt+W').map((command) => command.id)).toEqual(['factory.waits'])
    expect(commandsForChord('Alt+G').map((command) => command.id)).toEqual(['factory.waits.next'])
    expect(chordConflicts().filter((clash) => clash.ids.some((id) => (IDS as readonly string[]).includes(id)))).toEqual([])
  })

  it('are AI factory’s alone: in Basic they have no chord and cannot run, and say why', () => {
    ui().setAppMode('basic')
    for (const id of IDS) {
      expect(getCommand(id)?.keys ?? [], id).toEqual([])
      expect(enabled(id), id).toBe(false)
      expect(commandUnavailable(id), id).toBe(FACTORY_ONLY)
    }
    expect(commandsForChord('Alt+W')).toEqual([])
    expect(commandsForChord('Alt+G')).toEqual([])
    const was = ui().waits
    press('Alt+W')
    press('Alt+G')
    expect(ui().waits).toBe(was)
    expect(toasts()).toEqual([])
    // And back in AI factory the chords are theirs again.
    ui().setAppMode('factory')
    expect(IDS.map((id) => getCommand(id)?.keys ?? [])).toEqual([['Alt+W'], ['Alt+G'], [], []])
  })
})

/** The ids of the four that the palette lists for what was typed, in its order. */
function foundInPalette(query: string): string[] {
  return paletteRows(allCommands(), query)
    .flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
    .filter((id) => (IDS as readonly string[]).includes(id))
}
/** The palette's row of one of them, for its title typed whole. */
function paletteRow(id: string) {
  const row = paletteRows(allCommands(), getCommand(id)!.title).find((one) => one.type === 'command' && one.command.id === id)
  if (!row || row.type !== 'command') throw new Error(`${id} is not in the palette`)
  return row
}
/** The rows of the Factory menu's submenu "This run", as the menu resolves them now. */
function thisRun(): MenuRow[] {
  const factory = menusFor('factory').find((menu) => menu.id === 'factory')!
  const rows = resolveMenu(factory.entries, { lookup: registryLookup, doc: createDocument(), viewMode: '2d' })
  const sub = rows.find((row) => row.type === 'submenu' && row.title === 'This run')
  return sub?.type === 'submenu' ? sub.rows : []
}
const menuRow = (id: string) => thisRun().find((row) => row.type === 'command' && row.id === id)

describe('where a person finds them: the palette, the cheat sheet and the Factory menu', () => {
  it('the switch and the two ways to what holds work up are in the palette; the stream waits for the fifth view’s tab', () => {
    expect(IDS.map((id) => getCommand(id)?.hidden === true)).toEqual([false, false, false, true])
    expect(foundInPalette('')).toEqual(['factory.waits', 'factory.waits.next', 'factory.waits.previous'])
    expect(foundInPalette('what work waits for')[0]).toBe('factory.waits')
    expect(foundInPalette('holds work up').slice(0, 2)).toEqual(['factory.waits.next', 'factory.waits.previous'])
    // The owner's words find them (T1: "blocked", "blocking" are search words of the palette).
    for (const query of ['blocked', 'blocking']) expect(foundInPalette(query).sort(), query).toEqual(['factory.waits', 'factory.waits.next', 'factory.waits.previous'])
    expect(foundInPalette('stream')).toEqual([])
    expect(foundInPalette('play the whole stream')).toEqual([])
    // The switch is ticked while the signs are on, and says what it switches.
    expect(paletteRow('factory.waits')).toMatchObject({ enabled: true, checked: true, hint: 'On what waits and what holds it up, in every view', groupName: 'Factory' })
    runCommand('factory.waits')
    expect(paletteRow('factory.waits')).toMatchObject({ enabled: true, checked: false })
    runCommand('factory.waits')
    // With no run on the stage the way there is greyed and says what it waits for.
    expect(paletteRow('factory.waits.next')).toMatchObject({ enabled: false, blocked: true, hint: 'Play a scenario first (Space)' })
    expect(paletteRow('factory.waits.previous')).toMatchObject({ enabled: false, blocked: true, hint: 'Play a scenario first (Space)' })
  })

  it('in Basic the palette finds them greyed, saying whose they are; the sheet and the menus there have none of them', () => {
    ui().setAppMode('basic')
    expect(foundInPalette('what work waits for')).toContain('factory.waits')
    expect(paletteRow('factory.waits')).toMatchObject({ enabled: false, blocked: true, hint: FACTORY_ONLY })
    expect(paletteRow('factory.waits.next')).toMatchObject({ enabled: false, blocked: true, hint: FACTORY_ONLY })
    for (const singleKeys of [true, false]) {
      const rows = shortcutSections(allCommands(), singleKeys, { appMode: 'basic', factoryView: 'build' }).flatMap((section) => section.rows)
      expect(rows.filter((row) => (IDS as readonly string[]).includes(row.key))).toEqual([])
      expect(rows.filter((row) => row.chords.some((chord) => chord === 'Alt+W' || chord === 'Alt+G'))).toEqual([])
    }
    const rows = menuCommands(menusFor('basic'))
    expect(rows.length).toBeGreaterThan(100)
    expect(rows).toContain('flow.toggle')
    expect(rows.filter((id) => (IDS as readonly string[]).includes(id))).toEqual([])
  })

  it('the cheat sheet has the two chords under Factory, with single keys on and off; the two with no chord have no row', () => {
    for (const singleKeys of [true, false]) {
      const sections = shortcutSections(allCommands(), singleKeys, { appMode: 'factory', factoryView: 'build' })
      const factory = sections.find((section) => section.title === 'Factory')!.rows
      expect(factory.filter((row) => (IDS as readonly string[]).includes(row.key)).map((row) => [row.key, row.title, row.chords])).toEqual([
        ['factory.waits', 'Show or hide the signs for waiting work', ['Alt+W']],
        ['factory.waits.next', 'Go to what holds work up now', ['Alt+G']],
      ])
      // Each of the two chords stands on one row of the whole sheet: no chord has two meanings.
      const all = sections.flatMap((section) => section.rows)
      for (const chord of ['Alt+W', 'Alt+G']) expect(all.filter((row) => row.chords.includes(chord)), chord).toHaveLength(1)
    }
  })

  it('the Factory menu has them under "This run": the switch ticked, the way there with its chord and its reason; no row for the stream yet', () => {
    expect(thisRun().map((row) => (row.type === 'command' ? row.id : row.type))).toEqual([
      'run.follow',
      'run.compare',
      'run.again',
      'run.keep',
      'run.save',
      'run.open',
      'separator',
      'factory.waits',
      'factory.waits.next',
    ])
    expect(menuRow('factory.waits')).toEqual({ type: 'command', id: 'factory.waits', title: 'Show or hide the signs for waiting work', chord: 'Alt+W', enabled: true, checked: true })
    runCommand('factory.waits')
    expect(menuRow('factory.waits')).toMatchObject({ checked: false })
    runCommand('factory.waits')
    expect(menuRow('factory.waits.next')).toEqual({
      type: 'command',
      id: 'factory.waits.next',
      title: 'Go to what holds work up now',
      chord: 'Alt+G',
      enabled: false,
      reason: 'Play a scenario first (Space)',
    })
    // Nowhere else in the bar, and each once.
    const all = menuCommands(menusFor('factory'))
    expect(all.filter((id) => (IDS as readonly string[]).includes(id))).toEqual(['factory.waits', 'factory.waits.next'])
  })
})

describe('factory.waits: the switch the signs read', () => {
  it('Alt+W turns it off and on again, is ticked while on, and says nothing', () => {
    expect(ui().waits).toBe(true)
    expect(getCommand('factory.waits')!.checked!()).toBe(true)
    press('Alt+W')
    expect(ui().waits).toBe(false)
    expect(getCommand('factory.waits')!.checked!()).toBe(false)
    press('Alt+W')
    expect(ui().waits).toBe(true)
    runCommand('factory.waits')
    expect(ui().waits).toBe(false)
    runCommand('factory.waits')
    expect(ui().waits).toBe(true)
    expect(toasts()).toEqual([])
  })

  it('changes nothing else: the document, the selection, the view, the lens and the run stay as they were', () => {
    const before = { doc: useDoc.getState().doc, selection: ui().selection, view: ui().factoryView, lens: ui().lens, run: run().run, playing: run().playing }
    press('Alt+W')
    press('Alt+W')
    expect({ doc: useDoc.getState().doc, selection: ui().selection, view: ui().factoryView, lens: ui().lens, run: run().run, playing: run().playing }).toEqual(before)
    expect(useDoc.getState().doc).toBe(before.doc)
  })
})

describe('factory.waits.next and factory.waits.previous: to what holds work up now', () => {
  it('with no run on the stage neither can run, and each says to play a scenario first', () => {
    expect(run().run).toBeNull()
    for (const id of ['factory.waits.next', 'factory.waits.previous']) {
      expect(enabled(id), id).toBe(false)
      expect(commandUnavailable(id), id).toBe('Play a scenario first (Space)')
    }
    const selection = ui().selection
    runCommand('factory.waits.next')
    runCommand('factory.waits.previous')
    expect(ui().selection).toBe(selection)
    expect(toasts()).toEqual([])
    expect(waitingAt).not.toHaveBeenCalled()
  })

  it('a press of Alt+G that can run nothing says why, once a press: first to play a scenario, then that nothing waits', async () => {
    const selection = ui().selection
    const pressed = press('Alt+G')
    // The chord is the app's: the browser does not get it, and nothing is selected.
    expect(pressed.defaultPrevented).toBe(true)
    expect(ui().selection).toBe(selection)
    expect(toasts()).toEqual(['Play a scenario first (Space).'])
    // Held down, the key says it once; pressed again, the sentence takes the place of itself.
    press('Alt+G', document.body, { repeat: true })
    press('Alt+G')
    expect(toasts()).toEqual(['Play a scenario first (Space).'])
    await stageTheLoad()
    press('Alt+G')
    expect(toasts()).toEqual(['Nothing waits at this moment.'])
    expect(ui().selection).toBe(selection)
  })

  it('says nothing where the key is not a hotkey, nor while presenting, nor when it can run', async () => {
    const field = document.createElement('input')
    document.body.append(field)
    try {
      press('Alt+G', field)
      expect(toasts()).toEqual([])
    } finally {
      field.remove()
    }
    ui().openDialog('shortcuts')
    press('Alt+G')
    ui().openDialog(null)
    expect(toasts()).toEqual([])
    useUI.setState({ presenting: true })
    press('Alt+G')
    useUI.setState({ presenting: false })
    expect(toasts()).toEqual([])
    // In Basic the chord is nobody's: nothing is said and the browser keeps the key.
    ui().setAppMode('basic')
    expect(press('Alt+G').defaultPrevented).toBe(false)
    expect(toasts()).toEqual([])
    ui().setAppMode('factory')
    await stageTheLoad()
    heldUp('reviewer')
    const went = recordSelections()
    press('Alt+G')
    expect(went).toEqual(['reviewer'])
    expect(toasts()).toEqual([])
  })

  it('with a run on the stage at a moment when nothing waits (its start), neither can run and each says that nothing waits', async () => {
    await stageTheLoad()
    // The reviewer falls behind in this run: work does wait, later. At its start nothing stands still yet.
    expect(Math.max(...Object.values(run().run!.stations).map((totals) => totals.longestLine))).toBeGreaterThanOrEqual(10)
    expect(run().time).toBe(0)
    for (const id of ['factory.waits.next', 'factory.waits.previous']) {
      expect(enabled(id), id).toBe(false)
      expect(commandUnavailable(id), id).toBe('Nothing waits at this moment')
    }
    const went = recordSelections()
    const selection = ui().selection
    runCommand('factory.waits.next')
    runCommand('factory.waits.previous')
    expect(went).toEqual([])
    expect(ui().selection).toBe(selection)
    expect(toasts()).toEqual([])
    // It asked the one reader for the diagram on the stage, as the stage asks it for its signs: at the moment
    // they are of (in time the playhead's) and with the stage's own bar.
    const [asked, , , time, opts] = vi.mocked(waitingAt).mock.calls.at(-1)!
    expect(asked).toBe(run().run)
    expect(run().motion).toBe('time')
    expect(time).toBe(stageMoment())
    expect(time).toBe(run().time)
    expect(opts).toEqual({ scope: '', least: stageLeast(), orVisit: false })
  })

  it('with the reader as it is, on a record of the engine: where the reviewer has fallen behind, Alt+G goes to the reviewer', async () => {
    await stageTheLoad()
    run().seek(run().run!.ended)
    expect(stageMoment()).toBe(run().run!.ended)
    // What the one reader says of that moment, for the diagram on the stage, asked as the stage asks it: the reviewer holds work up.
    const named = REAL.waitingAt(run().run!, factoryGraph(), runReader()!, stageMoment()!, { scope: '', least: stageLeast(), orVisit: false }).stops.map((one) => one.at)
    expect(named).toContain('reviewer')
    expect(enabled('factory.waits.next')).toBe(true)
    expect(commandUnavailable('factory.waits.next')).toBeUndefined()
    const went = recordSelections()
    for (const _ of named) press('Alt+G')
    // Each of them once, in the reader's order, and round to the first again.
    expect(went).toEqual(named)
    press('Alt+G')
    expect(went.at(-1)).toBe(named[0])
    expect(toasts()).toEqual([])
  })

  it('asks with the bar the stage draws its signs with: in time one beat of a sign on screen, and the followed piece of work whatever the bar', async () => {
    await stageTheLoad()
    // A view that plays in time: the bar is the stage's, more than the minute for a run of hours.
    expect(run().motion).toBe('time')
    heldUp('reviewer')
    recordSelections()
    try {
      expect(stageLeast()).toBeGreaterThan(60)
      runCommand('factory.waits.next')
      expect(vi.mocked(waitingAt).mock.calls.at(-1)![4]).toEqual({ scope: '', least: stageLeast(), orVisit: false })
      // A piece of work that is followed is told whatever the bar, as on the stage.
      useRun.setState({ followCase: 7 })
      runCommand('factory.waits.next')
      expect(vi.mocked(waitingAt).mock.calls.at(-1)![4]).toEqual({ scope: '', least: stageLeast(), orVisit: false, follow: 7 })
      // With the signs turned off the key keeps the same bar.
      ui().setWaits(false)
      runCommand('factory.waits.next')
      expect(vi.mocked(waitingAt).mock.calls.at(-1)![4]).toEqual({ scope: '', least: stageLeast(), orVisit: false, follow: 7 })
    } finally {
      ui().setWaits(true)
      useRun.setState({ followCase: null })
    }
  })

  it('once the reader names shapes that hold work up: Alt+G goes to each in turn and round, the one before goes back', async () => {
    await stageTheLoad()
    heldUp('agent', 'reviewer', 'model')
    const went = recordSelections()
    expect(enabled('factory.waits.next')).toBe(true)
    expect(enabled('factory.waits.previous')).toBe(true)
    expect(commandUnavailable('factory.waits.next')).toBeUndefined()
    press('Alt+G')
    press('Alt+G')
    press('Alt+G')
    press('Alt+G')
    expect(went).toEqual(['agent', 'reviewer', 'model', 'agent'])
    runCommand('factory.waits.previous')
    runCommand('factory.waits.previous')
    expect(went.slice(4)).toEqual(['model', 'reviewer'])
    // The shape it went to last holds work up no longer: it begins again, from the first; backwards, from the last.
    heldUp('agent', 'model')
    press('Alt+G')
    expect(went.at(-1)).toBe('agent')
    heldUp('reviewer', 'merged')
    runCommand('factory.waits.previous')
    expect(went.at(-1)).toBe('merged')
    expect(toasts()).toEqual([])
  })

  it('goes to the bottleneck of the load first, when it is among what holds work up now', async () => {
    await stageTheLoad()
    heldUp('agent', 'reviewer', 'model')
    const went = recordSelections()
    const named: Constraint = { none: null, at: 'reviewer', seenAt: null, kind: 'tooFew', rule: false, limits: 'done', share: 0.5, closedShare: 0, also: null, second: null, room: [], moment: 0, usual: false }
    useRun.setState({ constraint: named })
    try {
      runCommand('factory.waits.next')
      runCommand('factory.waits.next')
      runCommand('factory.waits.next')
      // The reader's order with the bottleneck taken to the front.
      expect(went).toEqual(['reviewer', 'agent', 'model'])
      // A bottleneck that holds nothing up at this moment changes nothing of the order.
      heldUp('model', 'agent')
      useRun.setState({ constraint: { ...named, at: 'merged' } })
      runCommand('factory.waits.next')
      runCommand('factory.waits.next')
      expect(went.slice(3)).toEqual(['agent', 'model'])
    } finally {
      useRun.setState({ constraint: null })
    }
  })

  /** What the store holds for the scenario's load: a bottleneck named at `at`, or with `none` the reason why none is. */
  const constraintAt = (at: StationId, none: Constraint['none'] = null): Constraint => ({
    none,
    at,
    seenAt: null,
    kind: none === null ? 'tooFew' : 'onPurpose',
    rule: false,
    limits: none === null ? 'done' : 'leadTime',
    share: 0.5,
    closedShare: 0,
    also: null,
    second: null,
    room: [],
    moment: 0,
    usual: false,
  })

  it('where no bottleneck is named the reader’s order stands: the shape most of the waiting is for is never taken to the front', async () => {
    await stageTheLoad()
    heldUp('agent', 'reviewer', 'model')
    const went = recordSelections()
    const three = (): StationId[] => {
      // Somewhere else since the last press: it begins with the first again.
      ui().select({ nodeIds: [], edgeIds: [] })
      runCommand('factory.waits.next')
      runCommand('factory.waits.next')
      runCommand('factory.waits.next')
      return went.splice(0)
    }
    try {
      // A run that keeps up (T9.1: with 'keepsUp', `at` is "the shape most of the waiting is for, never called the
      // bottleneck"), and every other reason why none is said: the stage gives no sign `pace` there, and the key
      // goes first where the signs say most work is held up, as the reader orders them.
      for (const none of ['keepsUp', 'nothing', 'unknown', 'lead'] as const) {
        useRun.setState({ constraint: constraintAt('reviewer', none) })
        expect(three(), none).toEqual(['agent', 'reviewer', 'model'])
        runCommand('factory.waits.previous')
        expect(went.splice(0), none).toEqual(['reviewer'])
      }
      // The same shape once it IS named: first.
      useRun.setState({ constraint: constraintAt('reviewer') })
      expect(three()).toEqual(['reviewer', 'agent', 'model'])
    } finally {
      useRun.setState({ constraint: null })
    }
  })

  it('goes first where the sign says the greatest number: all that stand still for the shape, not only those whose wait is told', async () => {
    await stageTheLoad()
    // The reader lists the shapes by the waits that are told (`Stop.cases`); the number beside a sign and in the
    // legend's sentence is all that stand still for the shape (`Stop.standing`), where the reader hands it on.
    const stops: Stop[] = [
      { ...stop('agent'), cases: 3, standing: 3 },
      { ...stop('reviewer'), cases: 2, standing: 5 },
      { ...stop('model'), cases: 1, standing: 5 },
      { ...stop('merged'), cases: 1 },
    ]
    vi.mocked(waitingAt).mockImplementation((_run, _graph, _reader, time): Waiting => ({ time, waits: [], stops }))
    const went = recordSelections()
    const round = (): StationId[] => {
      // Somewhere else since the last press: it begins with the first again.
      ui().select({ nodeIds: [], edgeIds: [] })
      for (let press = 0; press < 4; press++) runCommand('factory.waits.next')
      return went.splice(0)
    }
    try {
      // Reviewer and Model both say 5: of equals the one the reader lists first, which is the one the legend names.
      expect(round()).toEqual(['reviewer', 'model', 'agent', 'merged'])
      // The one before, from nowhere: the last of that order.
      ui().select({ nodeIds: [], edgeIds: [] })
      runCommand('factory.waits.previous')
      expect(went.splice(0)).toEqual(['merged'])
      // The reader's own answer is left in the order it came in.
      expect(stops.map((one) => one.at)).toEqual(['agent', 'reviewer', 'model', 'merged'])
      // A bottleneck that is named and holds work up now still goes before the greatest number.
      useRun.setState({ constraint: constraintAt('agent') })
      expect(round()).toEqual(['agent', 'reviewer', 'model', 'merged'])
      // The same shape where none is named (the run keeps up): the numbers alone decide.
      useRun.setState({ constraint: constraintAt('agent', 'keepsUp') })
      expect(round()).toEqual(['reviewer', 'model', 'agent', 'merged'])
      expect(toasts()).toEqual([])
    } finally {
      useRun.setState({ constraint: null })
    }
  })

  it('with the lead on the stage the bottleneck of the scenario’s load is not taken to the front: it is the load’s, and the stage gives the lead’s signs no pace', async () => {
    run().setPart('lead')
    run().ensure()
    await vi.waitFor(() => expect(run().status).toBe('ready'), { timeout: 20_000, interval: 10 })
    expect(run().run?.part).toBe('lead')
    // A step that moves has come to rest: the stage has a moment.
    run().seekBeat(runBeats().findIndex((beat) => beat.moves.length > 0))
    expect(stageMoment()).not.toBeNull()
    heldUp('agent', 'reviewer', 'model')
    const went = recordSelections()
    // The store goes on holding what was read of the load while the lead plays (`useRun.constraint` is the load's).
    useRun.setState({ constraint: constraintAt('reviewer') })
    try {
      expect(run().run?.part).toBe('lead')
      press('Alt+G')
      press('Alt+G')
      press('Alt+G')
      expect(went).toEqual(['agent', 'reviewer', 'model'])
      expect(toasts()).toEqual([])
    } finally {
      useRun.setState({ constraint: null })
    }
  })

  it('begins with the first again once the person has selected something else, and goes on from a shape that could not be selected', async () => {
    await stageTheLoad()
    heldUp('agent', 'reviewer', 'model')
    const went = recordSelections()
    press('Alt+G')
    press('Alt+G')
    expect(went).toEqual(['agent', 'reviewer'])
    // Somewhere else since: another shape, nothing, or that shape with another beside it.
    ui().select({ nodeIds: ['merged'], edgeIds: [] })
    press('Alt+G')
    expect(went.at(-1)).toBe('agent')
    ui().select({ nodeIds: [], edgeIds: [] })
    runCommand('factory.waits.previous')
    expect(went.at(-1)).toBe('model')
    ui().select({ nodeIds: ['model', 'agent'], edgeIds: [] })
    press('Alt+G')
    expect(went.at(-1)).toBe('agent')
    // A shape the session could not select (it answers false): the next press goes on from it, not round to it.
    const stuck: StationId[] = []
    takeBack.push(registerWhatIfActions({ ...whatIfActions(), selectStation: (id) => stuck.push(id) < 0 }))
    ui().select({ nodeIds: [], edgeIds: [] })
    press('Alt+G')
    press('Alt+G')
    press('Alt+G')
    expect(stuck).toEqual(['agent', 'reviewer', 'model'])
  })

  it('walks on while presenting, where the shape it went to does not stay selected: each press goes to the next', async () => {
    await stageTheLoad()
    heldUp('agent', 'reviewer', 'model')
    const went = recordSelections()
    useUI.setState({ presenting: true })
    for (let asked = 0; asked < 3; asked++) {
      press('Alt+G')
      // In front of a room the editor is at rest: what going there selected is taken back.
      ui().clearSelection()
    }
    expect(went).toEqual(['agent', 'reviewer', 'model'])
  })
})

describe('in steps the moment that is asked about is the one the signs are of, not the playhead’s', () => {
  /** The reference with one of its scenarios in hand: its lead in steps in Build, as Space plays it there. */
  async function stageTheLead(name: string): Promise<void> {
    const doc = loadSample('agent-platform-2027', CLASSIC_THEME)
    if (!doc) throw new Error('the reference ships with the app')
    resetApp(doc)
    const scenario = scenariosOf(doc).find((one) => one.name === name)
    if (!scenario) throw new Error(`the reference ships with "${name}"`)
    pickScenario(scenario.id)
    run().setPart('lead')
    run().ensure()
    await vi.waitFor(() => expect(run().status).toBe('ready'), { timeout: 20_000, interval: 10 })
    expect(run().run?.part).toBe('lead')
    expect(run().motion).toBe('beats')
  }
  /** The owner's case: the lead agent's ask waits for a reviewer who is closed until Monday. */
  const stageTheOwnersCase = (): Promise<void> => stageTheLead('An approval that waits over a weekend')
  /** The step of the scenario in hand with this title, as a beat of the run. */
  const stepTitled = (title: string): number => {
    const index = runBeats().findIndex((beat) => beat.title === title)
    if (index < 0) throw new Error(`the scenario has a step "${title}"`)
    return index
  }
  const shapeNamed = (label: string): StationId => {
    const found = Object.values(useDoc.getState().doc.nodes).find((node) => node.label === label)
    if (!found) throw new Error(`the reference has a shape "${label}"`)
    return found.id
  }

  it('before the first step has come to rest the stage has no moment: as with no run, neither can run, each says to play the scenario first, and the reader is not asked', async () => {
    await stageTheOwnersCase()
    expect(run().beat).toBe(-1)
    expect(stageMoment()).toBeNull()
    for (const id of ['factory.waits.next', 'factory.waits.previous']) {
      expect(enabled(id), id).toBe(false)
      expect(commandUnavailable(id), id).toBe('Play a scenario first (Space)')
    }
    const selection = ui().selection
    press('Alt+G')
    expect(toasts()).toEqual(['Play a scenario first (Space).'])
    expect(ui().selection).toBe(selection)
    expect(waitingAt).not.toHaveBeenCalled()
  })

  it('at "Works out what to do" the playhead stands at 131 s and the step’s last move arrives at 393 s: the reader is asked at 393 s, with the minute’s bar and Story’s second clause', async () => {
    await stageTheOwnersCase()
    run().seekBeat(stepTitled('Works out what to do'))
    expect(playhead().time).toBe(131)
    expect(stageMoment()).toBeCloseTo(393.25, 6)
    // Nothing holds work up at that step, at either moment: the key says so, having asked at the signs' moment.
    expect(commandUnavailable('factory.waits.next')).toBe('Nothing waits at this moment')
    const [asked, , , time, opts] = vi.mocked(waitingAt).mock.calls.at(-1)!
    expect(asked).toBe(run().run)
    expect(time).toBe(stageMoment())
    expect(opts).toEqual({ scope: '', least: 60, orVisit: true })
    expect(stageLeast()).toBe(60)
    // Work that stands still only once that last move has arrived: asked at the playhead's time the reader names
    // nothing, and "Nothing waits at this moment" would stand beside the sign. The key goes to the shape.
    const reviewer = shapeNamed('Reviewer')
    vi.mocked(waitingAt).mockImplementation((_run, _graph, _reader, at): Waiting => ({ time: at, waits: [], stops: at > 131 ? [stop(reviewer)] : [] }))
    expect(enabled('factory.waits.next')).toBe(true)
    expect(commandUnavailable('factory.waits.next')).toBeUndefined()
    const went = recordSelections()
    press('Alt+G')
    expect(went).toEqual([reviewer])
    expect(toasts()).toEqual([])
  })

  it('at "Into the inbox", with the reader as it is: Alt+G goes to Reviewer, which holds the ask up; at "Monday, 09:00" the wait is over and nothing waits', async () => {
    await stageTheOwnersCase()
    const went = recordSelections()
    run().seekBeat(stepTitled('Into the inbox'))
    // This hop takes no time: the two moments are one.
    expect(stageMoment()).toBeCloseTo(playhead().time, 6)
    press('Alt+G')
    expect(went).toEqual([shapeNamed('Reviewer')])
    expect(toasts()).toEqual([])
    run().seekBeat(stepTitled('Monday, 09:00'))
    expect(stageMoment()).toBeGreaterThan(playhead().time)
    press('Alt+G')
    expect(went).toEqual([shapeNamed('Reviewer')])
    expect(toasts()).toEqual(['Nothing waits at this moment.'])
  })

  it('a step in hand at which nothing has arrived anywhere yet has no moment either, and there the scenario IS playing: the key says that nothing waits, not to play it first', async () => {
    // A first step that only tells: work first moves at the second step.
    await stageTheLead('A thousand agents on a hundred computers')
    expect(runBeats()[0].moves).toEqual([])
    run().seekBeat(0)
    expect(run().beat).toBe(0)
    expect(stageMoment()).toBeNull()
    for (const id of ['factory.waits.next', 'factory.waits.previous']) {
      expect(enabled(id), id).toBe(false)
      expect(commandUnavailable(id), id).toBe('Nothing waits at this moment')
    }
    press('Alt+G')
    expect(toasts()).toEqual(['Nothing waits at this moment.'])
    run().seekBeat(1)
    expect(stageMoment()).not.toBeNull()
    // A tour, in which nothing travels: so at every one of its steps.
    await stageTheLead('The platform, part by part')
    expect(commandUnavailable('factory.waits.next')).toBe('Play a scenario first (Space)')
    for (let step = 0; step < runBeats().length; step++) {
      run().seekBeat(step)
      expect(stageMoment(), `step ${step + 1}`).toBeNull()
      expect(commandUnavailable('factory.waits.next'), `step ${step + 1}`).toBe('Nothing waits at this moment')
    }
    expect(runBeats().length).toBeGreaterThan(1)
    // Where the stage has no moment there is nothing to ask the reader about.
    expect(waitingAt).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.anything(), null, expect.anything())
  })
})

describe('factory.stream: the whole stream, in the fifth view', () => {
  it('cannot run while Bottleneck has no tab, and gives no reason: there is nowhere to play it, and nothing offers it', () => {
    expect(getCommand('factory.stream')?.hidden).toBe(true)
    expect(enabled('factory.stream')).toBe(false)
    expect(commandUnavailable('factory.stream')).toBeUndefined()
    runCommand('factory.stream')
    expect(ui().factoryView).toBe('build')
    expect(run().playing).toBe(false)
    expect(toasts()).toEqual([])
  })

  it('is offered from the moment the view has its card, in the palette and under "This run", and no longer once the card is taken back', () => {
    const undo = registerFactoryView('bottleneck', { part: 'load', needsRun: true, Card: () => null })
    try {
      expect(getCommand('factory.stream')?.hidden).not.toBe(true)
      expect(foundInPalette('play the whole stream')[0]).toBe('factory.stream')
      expect(paletteRow('factory.stream')).toMatchObject({ enabled: true, hint: 'Opens Bottleneck with all the work at its start', groupName: 'Factory' })
      expect(thisRun().map((row) => (row.type === 'command' ? row.id : row.type)).slice(-3)).toEqual(['factory.waits', 'factory.waits.next', 'factory.stream'])
      expect(menuRow('factory.stream')).toEqual({ type: 'command', id: 'factory.stream', title: 'Play all the work from the start', enabled: true })
      // It has no chord: no row on the cheat sheet.
      const sheet = shortcutSections(allCommands(), true, { appMode: 'factory', factoryView: 'build' }).flatMap((section) => section.rows)
      expect(sheet.filter((row) => row.key === 'factory.stream')).toEqual([])
      // Its place in the registry is the one it had: after the two ways to what holds work up, before the playback.
      const ids = allCommands().map((command) => command.id)
      expect(ids.slice(ids.indexOf(LAST_LENS) + 1, ids.indexOf('run.toggle'))).toEqual([...IDS])
      // The interface going and coming does not bring the hidden one back: in Basic it is greyed and says whose it is.
      ui().setAppMode('basic')
      expect(getCommand('factory.stream')?.hidden).not.toBe(true)
      expect(paletteRow('factory.stream')).toMatchObject({ enabled: false, blocked: true, hint: FACTORY_ONLY })
      ui().setAppMode('factory')
      expect(getCommand('factory.stream')?.hidden).not.toBe(true)
      expect(enabled('factory.stream')).toBe(true)
    } finally {
      undo()
    }
    expect(getCommand('factory.stream')?.hidden).toBe(true)
    expect(foundInPalette('play the whole stream')).toEqual([])
    expect(menuRow('factory.stream')).toBeUndefined()
    ui().setAppMode('basic')
    ui().setAppMode('factory')
    expect(getCommand('factory.stream')?.hidden).toBe(true)
    expect(enabled('factory.stream')).toBe(false)
  })

  it('once the view has its card: opens Bottleneck with the load at its start, playing', async () => {
    takeBack.push(registerFactoryView('bottleneck', { part: 'load', needsRun: true, Card: () => null }))
    expect(BUILT_IN_SCENARIOS[0].load).toBe('stream')
    expect(enabled('factory.stream')).toBe(true)
    await stageTheLoad()
    run().seek(run().run!.ended / 2)
    expect(run().time).toBeGreaterThan(0)
    runCommand('factory.stream')
    expect(ui().appMode).toBe('factory')
    expect(ui().factoryView).toBe('bottleneck')
    expect(run().part).toBe('load')
    expect(run().time).toBe(0)
    expect(run().playing).toBe(true)
  })

  it('with a card and a scenario that has no load it cannot run and says why', () => {
    takeBack.push(registerFactoryView('bottleneck', { part: 'load', needsRun: true, Card: () => null }))
    useDoc.getState().apply((draft) => {
      draft.factory = { scenarios: [], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
      draft.factory.scenarios.push({ ...structuredClone(BUILT_IN_SCENARIOS[0]), id: 'alone', name: 'One ticket', load: 'one', starts: [{ at: { node: 'tickets' }, when: 0 }] })
    })
    pickScenario('alone')
    expect(openScenario()).toMatchObject({ id: 'alone', load: 'one' })
    expect(enabled('factory.stream')).toBe(false)
    expect(commandUnavailable('factory.stream')).toBe(NO_LOAD_TO_PLAY)
    // Greyed, with its reason, in the palette and in the menu: what to do first is said where it is looked for.
    expect(paletteRow('factory.stream')).toMatchObject({ enabled: false, blocked: true, hint: NO_LOAD_TO_PLAY })
    expect(menuRow('factory.stream')).toMatchObject({ enabled: false, reason: NO_LOAD_TO_PLAY })
    runCommand('factory.stream')
    expect(ui().factoryView).toBe('build')
    expect(run().playing).toBe(false)
  })
})
