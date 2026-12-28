// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import architecture from '../../../docs/ARCHITECTURE.md?raw'
import { shapesPastFirstSets } from '../../model/arrivals'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import type { FactoryView } from '../../store/uiStore'
import { registerFactoryView } from '../../ui/factory/slots'
import { FACTORY_ONLY } from '../interface'
import { commandMeta, commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, canonicalChord, chordConflicts, commandsForChord, getCommand, installHotkeys, isEnabled } from '../registry'
import type { Command } from '../registry'
import { registerViewCommands, VIEW_CHORDS, viewOfCommand } from './factory'
import type { ViewCommandDef } from './factory'
import { registerAllCommands } from './index'
import { resetApp } from './testkit'

/*
 * The views' own commands as the views register them (docs/design/ai-factory-core.md, 7.1, and the grammar
 * of docs/design/ai-factory-spec.md, 2.6): the lists of src/ui/factory/<view>/commands.ts, held to the rules that
 * only the registry can check, because they are about all of them at once: who may have which chord, which command
 * the grammar puts on it, what the palette makes of them, and what a key does in each view. What each command
 * does is its own view's test; what the cheat sheet makes of them is the sheet's (../cheatsheet).
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const VIEW_NAMES: Record<FactoryView, string> = { build: 'Build', story: 'Story', simulate: 'Simulate', observe: 'Observe', bottleneck: 'Bottleneck', movie: 'Movie', phases: 'Phases' }

/** Each view's `commands.ts`, loaded on its own: a view that is not there yet, or does not load, is named by the first test. */
const MODULES = import.meta.glob<Record<string, unknown>>('../../ui/factory/{build,story,simulate,observe,bottleneck}/commands.ts')

/**
 * The order the views register in here. In the app each view's module is loaded on its own and they finish in no
 * fixed order (src/app/factoryViews.ts), so this is not the order of the views, on purpose.
 */
const LOAD_ORDER: readonly FactoryView[] = ['story', 'bottleneck', 'observe', 'build', 'simulate']

const lists = new Map<FactoryView, ViewCommandDef[]>()
const failures = new Map<FactoryView, string>()
/** The chords that more than one command had before any view registered: the app's own deliberate pairs. */
let sharedBefore: string[] = []
let uninstall = () => {}

beforeAll(async () => {
  registerAllCommands()
  // Bottleneck is offered from the moment it has registered a card (src/ui/factory/views.ts, `viewHasTab`): here it
  // has one, as it will once its card is built, and after the app's own commands, as in the app. What it is
  // without one is held in ./factory.fifth.test.ts.
  registerFactoryView('bottleneck', { Card: () => null })
  uninstall = installHotkeys(window)
  sharedBefore = chordConflicts()
    .filter((conflict) => conflict.ids.every((id) => viewOfCommand(id) === null))
    .map((conflict) => `${conflict.chord}: ${conflict.ids.join(', ')}`)
  for (const view of LOAD_ORDER) {
    const path = Object.keys(MODULES).find((key) => key.includes(`/${view}/commands.ts`))
    if (!path) {
      failures.set(view, 'has no commands.ts')
      continue
    }
    try {
      const module = await MODULES[path]()
      const make = module[`${view}Commands`]
      if (typeof make !== 'function') throw new Error(`commands.ts does not export ${view}Commands()`)
      const list = (make as () => ViewCommandDef[])()
      registerViewCommands(view, list)
      lists.set(view, list)
    } catch (error) {
      failures.set(view, error instanceof Error ? error.message : String(error))
    }
  }
}, 120_000)
afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
})

const loaded = () => FACTORY_VIEWS.filter((view) => lists.has(view))
const ownCommands = (view: FactoryView): Command[] => allCommands().filter((command) => viewOfCommand(command.id) === view)
const open = (view: FactoryView) => useUI.setState({ appMode: 'factory', factoryView: view })

describe('the four views’ own commands, as the views register them', () => {
  it('are there for every view, and the registry took each list whole', () => {
    expect(Object.fromEntries(failures)).toEqual({})
    // Movie brings its commands with its second sitting; Phases has none of its own (the `phase.*` commands are the phases', in Build too).
    for (const view of FACTORY_VIEWS.filter((one) => one !== 'movie' && one !== 'phases')) {
      const list = lists.get(view) ?? []
      expect(list.length, view).toBeGreaterThan(0)
      expect(ownCommands(view).map((command) => command.id), view).toEqual(list.map((def) => def.id))
    }
  })

  it('stand in the registry in the order of the views, whichever registered first', () => {
    const order: FactoryView[] = []
    for (const command of allCommands()) {
      const view = viewOfCommand(command.id)
      if (view && order.at(-1) !== view) order.push(view)
    }
    // One block for each view, and the blocks in the order of the views: Build, Story, Simulate, Observe, Bottleneck.
    expect(order).toEqual(loaded())
    for (const chord of VIEW_CHORDS) {
      const views = commandsForChord(chord).map((command) => viewOfCommand(command.id))
      expect(views, chord).toEqual(FACTORY_VIEWS.filter((view) => views.includes(view)))
    }
  })

  it('are named after their view, in the Factory group, after the shared commands', () => {
    const ids = allCommands().map((command) => command.id)
    const lastShared = ids.indexOf('scenario.delete')
    for (const view of loaded()) {
      for (const command of ownCommands(view)) {
        expect(command.id, command.id).toMatch(new RegExp(`^${view}\\.[A-Za-z][A-Za-z0-9.]*$`))
        expect(command.group, command.id).toBe('Factory')
        expect(commandMeta(command.id), command.id).toMatchObject({ only: 'factory', view })
        expect(ids.indexOf(command.id), command.id).toBeGreaterThan(lastShared)
        expect(command.passthrough, command.id).toBeFalsy()
        expect(command.title.trim(), command.id).not.toBe('')
        expect(command.title, command.id).not.toMatch(/[.!]$/)
        expect(command.title[0], `${command.id}: ${command.title}`).toMatch(/[A-Z0-9]/)
      }
    }
  })

  it('use only the six chords a view may use, and no view has two commands on one', () => {
    for (const view of loaded()) {
      const seen = new Map<string, string>()
      for (const command of ownCommands(view)) {
        for (const key of command.keys ?? []) {
          const chord = canonicalChord(key)
          expect(VIEW_CHORDS, `${command.id}: ${key}`).toContain(chord)
          expect(seen.get(chord), `${chord}: ${seen.get(chord)} and ${command.id}`).toBeUndefined()
          seen.set(chord, command.id)
        }
      }
    }
  })

  it('share a chord only with another view’s command: the app’s own pairs are what they were', () => {
    const now = chordConflicts()
    const own = now.filter((conflict) => conflict.ids.every((id) => viewOfCommand(id) === null)).map((conflict) => `${conflict.chord}: ${conflict.ids.join(', ')}`)
    expect(own).toEqual(sharedBefore)
    for (const conflict of now.filter((c) => c.ids.some((id) => viewOfCommand(id) !== null))) {
      const views = conflict.ids.map(viewOfCommand)
      expect(VIEW_CHORDS, conflict.chord).toContain(conflict.chord)
      // No shared command and no editing command on a view's chord, and one command a view.
      expect(views.every((view) => view !== null), `${conflict.chord}: ${conflict.ids.join(', ')}`).toBe(true)
      expect(new Set(views).size, `${conflict.chord}: ${conflict.ids.join(', ')}`).toBe(views.length)
    }
    // And no view command took a chord of the shared commands or of editing.
    for (const view of loaded()) {
      for (const command of ownCommands(view)) {
        for (const key of command.keys ?? []) {
          const others = commandsForChord(key).filter((other) => viewOfCommand(other.id) === null)
          expect(others.map((other) => other.id), `${command.id} on ${key}`).toEqual([])
        }
      }
    }
  })

  it('run only in their own view: in another view they say where to go, in Basic whose they are', () => {
    for (const view of loaded()) {
      for (const other of FACTORY_VIEWS.filter((v) => v !== view)) {
        open(other)
        for (const command of ownCommands(view)) {
          expect(isEnabled(command), `${command.id} in ${other}`).toBe(false)
          expect(commandUnavailable(command.id), `${command.id} in ${other}`).toMatch(new RegExp(`^Go to ${VIEW_NAMES[view]} first \\(.+\\)$`))
        }
      }
      useUI.setState({ appMode: 'basic', factoryView: view })
      for (const command of ownCommands(view)) {
        expect(isEnabled(command), `${command.id} in Basic`).toBe(false)
        expect(commandUnavailable(command.id), `${command.id} in Basic`).toBe(FACTORY_ONLY)
        // In Basic a view's command has no key at all: Basic's keyboard is what it was.
        expect(getCommand(command.id)?.keys, `${command.id} in Basic`).toBeUndefined()
      }
      useUI.setState({ appMode: 'factory' })
      for (const def of lists.get(view) ?? []) expect(getCommand(def.id)?.keys, def.id).toEqual(def.keys)
    }
  })

  it('give each of the six chords to the open view alone: no key of one view can run another view’s command', () => {
    for (const view of loaded()) {
      open(view)
      for (const chord of VIEW_CHORDS) {
        const canRun = commandsForChord(chord).filter(isEnabled).map((command) => command.id)
        expect(canRun.filter((id) => viewOfCommand(id) !== view), `${chord} in ${view}`).toEqual([])
        expect(canRun.length, `${chord} in ${view}: ${canRun.join(', ')}`).toBeLessThanOrEqual(1)
      }
    }
  })

  it('says why, in its own words, when a command of the open view cannot run: every one gives a sentence', () => {
    const silent: string[] = []
    for (const view of loaded()) {
      for (const state of STATES) {
        open(view)
        state.set()
        for (const command of ownCommands(view)) {
          if (isEnabled(command)) continue
          const why = commandUnavailable(command.id)
          if (why === undefined || why.trim() === '') {
            silent.push(`${command.id} (${state.name})`)
            continue
          }
          // Never the gate's sentence: the view is open.
          expect(why, `${command.id} (${state.name})`).not.toMatch(/^Go to (Build|Story|Simulate|Observe|Bottleneck) first \(|^This belongs to/)
          // A sentence, as the palette prints it on the greyed row: it starts with a capital or a quotation mark.
          expect(why, `${command.id} (${state.name})`).toMatch(/^[A-Z0-9“"]/)
        }
      }
    }
    // A command that is greyed and says nothing is the view's to mend (the specification's 8.8: "Each has a
    // reason for when it is unavailable").
    expect([...new Set(silent)]).toEqual([])
  })
})

/** One chord of the views' grammar: what stands on it in each view. */
interface GrammarRow {
  chord: string
  /** The shared command that has the chord in every view, or null for a chord that is the views'. */
  shared: string | null
  /** The command each view puts on it, by id; null where the rows name none. */
  names: Record<FactoryView, string | null>
}

const GRAMMAR_ROWS: readonly GrammarRow[] = [
  { chord: 'Shift+5', shared: 'factory.present', names: { build: null, story: null, simulate: null, observe: null, bottleneck: null, movie: null, phases: null } },
  { chord: 'Shift+6', shared: null, names: { build: null, story: 'story.addStep', simulate: 'simulate.whatIf.new', observe: null, bottleneck: 'bottleneck.play.new', movie: null, phases: null } },
  { chord: 'Shift+7', shared: 'scenario.fromHere', names: { build: null, story: null, simulate: null, observe: null, bottleneck: null, movie: null, phases: null } },
  { chord: 'Shift+8', shared: null, names: { build: 'build.finding.previous', story: null, simulate: 'simulate.whatIf.previous', observe: 'observe.work.previous', bottleneck: 'bottleneck.play.previous', movie: null, phases: null } },
  { chord: 'Shift+9', shared: null, names: { build: 'build.finding.next', story: null, simulate: 'simulate.whatIf.next', observe: 'observe.work.next', bottleneck: 'bottleneck.play.next', movie: null, phases: null } },
  { chord: 'Shift+Y', shared: null, names: { build: 'build.finding.next', story: 'story.problem.next', simulate: 'simulate.bottleneck', observe: 'observe.problem.next', bottleneck: 'bottleneck.go', movie: null, phases: null } },
  { chord: 'Shift+Z', shared: null, names: { build: 'build.fix', story: 'story.wayOn.first', simulate: 'simulate.try', observe: 'observe.fix', bottleneck: 'bottleneck.try', movie: null, phases: null } },
  { chord: 'Shift+Q', shared: null, names: { build: 'build.edit', story: 'story.caption', simulate: 'simulate.here', observe: 'observe.trace', bottleneck: 'bottleneck.play.edit', movie: null, phases: null } },
]

/** The states a chord is tried in: what is selected, and whether someone presents. */
const STATES: ReadonlyArray<{ name: string; presenting: boolean; set: () => void }> = [
  { name: 'nothing selected', presenting: false, set: () => useUI.setState({ presenting: false, selection: { nodeIds: [], edgeIds: [] } }) },
  { name: 'a shape selected', presenting: false, set: () => useUI.setState({ presenting: false, selection: { nodeIds: ['a'], edgeIds: [] } }) },
  { name: 'a connector selected', presenting: false, set: () => useUI.setState({ presenting: false, selection: { nodeIds: [], edgeIds: ['ab'] } }) },
  { name: 'presenting, nothing selected', presenting: true, set: () => useUI.setState({ presenting: true, showUI: false, selection: { nodeIds: [], edgeIds: [] } }) },
  { name: 'presenting, a shape selected', presenting: true, set: () => useUI.setState({ presenting: true, showUI: false, selection: { nodeIds: ['a'], edgeIds: [] } }) },
]

/**
 * The chords on which two commands may be able to run at once, because the first is meant to win (the first
 * enabled command on a chord is the one that runs). Each is written out: any other pair is a clash.
 */
const FIRST_WINS: Record<string, readonly string[]> = {
  // A twin that also answers while typing in a field: outside a field the command itself is heard.
  'Mod+K': ['help.palette', 'help.palette.fromField'],
  'Mod+J': ['agent.chat', 'agent.chat.fromField'],
  // Shift+Enter renames the one thing that is selected, and F2 with it; the layer's command behind them can always run.
  'Shift+Enter': ['edit.text', 'layer.rename'],
  F2: ['edit.text', 'layer.rename'],
}

/**
 * The same, while presenting only: the command that is heard first then, whatever is selected and whatever can
 * run behind it (the specification's 2.8; the clicker's keys are always the slides').
 */
const FIRST_WINS_PRESENTING: Record<string, string> = {
  Escape: 'factory.present.end',
  ...Object.fromEntries(['ArrowLeft', 'ArrowUp', 'Backspace', 'PageUp'].map((chord) => [chord, 'run.stepBack.present'])),
  ...Object.fromEntries(['ArrowRight', 'ArrowDown', 'Enter', 'PageDown'].map((chord) => [chord, 'run.stepForward.present'])),
}

describe('one grammar for the keys, with the views’ commands in the registry', () => {
  it('has the six chords of the views in the table, beside the two that are shared commands in every view', () => {
    const rows = GRAMMAR_ROWS
    expect(rows.map((row) => row.chord)).toEqual(['Shift+5', 'Shift+6', 'Shift+7', 'Shift+8', 'Shift+9', 'Shift+Y', 'Shift+Z', 'Shift+Q'])
    expect(rows.filter((row) => row.shared !== null).map((row) => [row.chord, row.shared])).toEqual([
      ['Shift+5', 'factory.present'],
      ['Shift+7', 'scenario.fromHere'],
    ])
    expect(VIEW_CHORDS).toEqual(rows.filter((row) => row.shared === null).map((row) => row.chord))
    expect(VIEW_CHORDS).toEqual(['Shift+6', 'Shift+8', 'Shift+9', 'Shift+Y', 'Shift+Z', 'Shift+Q'])
    // The two shared chords have their one command, with the views' lists in the registry too.
    for (const row of rows.filter((r) => r.shared !== null)) {
      expect(commandsForChord(row.chord).map((command) => command.id), row.chord).toEqual([row.shared])
      for (const view of FACTORY_VIEWS) expect(row.names[view], `${row.chord} in ${view}`).toBeNull()
    }
    // The rows name a command of a view in twenty-six places, and none in the other four of the four older views.
    const named = rows.flatMap((row) => FACTORY_VIEWS.map((view) => row.names[view])).filter((id) => id !== null)
    expect(named).toHaveLength(26)
    expect(named).toContain('build.finding.next')
    expect(named).toContain('observe.trace')
    expect(named).toContain('bottleneck.go')
    expect(rows.map((row) => row.names.bottleneck)).toEqual([null, 'bottleneck.play.new', null, 'bottleneck.play.previous', 'bottleneck.play.next', 'bottleneck.go', 'bottleneck.try', 'bottleneck.play.edit'])
  })

  it('has on each of the six, in each view, the command the table names, told by id', async ({ annotate }) => {
    const notYet: string[] = []
    for (const row of GRAMMAR_ROWS.filter((r) => r.shared === null)) {
      for (const view of loaded()) {
        const named = row.names[view]
        const here = ownCommands(view).filter((command) => (command.keys ?? []).map(canonicalChord).includes(row.chord))
        // Where the rows name none a command the view keeps may stand (Story's "other way" on Shift+9): it
        // sits on no chord the specification gives to something else.
        if (named === null) continue
        if (here.length === 1 && here[0].id === named) continue
        // A view that has the command the table names has it on the table's chord, and nothing else there.
        expect(getCommand(named), `${named} is registered, and ${row.chord} in ${view} runs ${here.map((c) => c.id).join(', ') || 'nothing'}`).toBeUndefined()
        // A view whose seat has not built that command yet is told of, not failed.
        notYet.push(`${view}: ${row.chord} is ${here.map((c) => c.id).join(', ') || 'free'}, and is to be ${named}`)
      }
    }
    for (const line of notYet) await annotate(`Not yet on the grammar. ${line}`)
  })

  it('lets one command run on a chord, in every view, with and without a selection, presenting and not: where two can, the first is meant to win', () => {
    for (const view of loaded()) {
      for (const state of STATES) {
        open(view)
        state.set()
        const where = `${view}, ${state.name}`
        for (const { chord, ids } of chordConflicts()) {
          const canRun = ids.filter((id) => isEnabled(getCommand(id)!))
          if (canRun.length <= 1) continue
          const heardFirst = state.presenting && canRun[0] === FIRST_WINS_PRESENTING[chord]
          const meant = heardFirst ? canRun : FIRST_WINS[chord]
          expect(meant, `${chord} in ${where}: ${canRun.join(', ')} can all run`).toBeDefined()
          expect(canRun, `${chord} in ${where}`).toEqual(meant)
          // The one that is heard is the first on the chord.
          expect(commandsForChord(chord).find((command) => isEnabled(command))?.id, `${chord} in ${where}`).toBe(meant![0])
        }
        // The eight chords of the grammar never have two, by any rule.
        for (const row of GRAMMAR_ROWS) {
          const canRun = commandsForChord(row.chord).filter(isEnabled).map((command) => command.id)
          expect(canRun.length, `${row.chord} in ${where}: ${canRun.join(', ')}`).toBeLessThanOrEqual(1)
          expect(canRun.filter((id) => (viewOfCommand(id) ?? view) !== view), `${row.chord} in ${where}`).toEqual([])
        }
      }
    }
  })
})


describe('the palette, with the views’ commands in it', () => {
  const found = (query: string) => paletteRows(allCommands(), query).filter((row): row is PaletteItem => row.type === 'command')

  it('finds a command of the open view by its title, first, and says its view', () => {
    for (const view of loaded()) {
      open(view)
      for (const command of ownCommands(view)) {
        const rows = found(command.title)
        const at = rows.findIndex((row) => row.command.id === command.id)
        expect(at, `${command.id}: “${command.title}” in ${view}`).toBeGreaterThanOrEqual(0)
        expect(rows[at]).toMatchObject({ showGroup: true, groupName: VIEW_NAMES[view] })
        expect(rows[at].otherView, command.id).toBeUndefined()
        // Nothing of another view stands above it.
        expect(rows.slice(0, at).filter((row) => (viewOfCommand(row.command.id) ?? view) !== view).map((row) => row.command.id), command.id).toEqual([])
      }
    }
  })

  it('finds a command of a view that is not open too, greyed, after everything that can run here, saying where to go', () => {
    for (const view of loaded()) {
      const other = FACTORY_VIEWS.find((v) => v !== view)!
      open(other)
      for (const command of ownCommands(view)) {
        const rows = found(command.title)
        const at = rows.findIndex((row) => row.command.id === command.id)
        expect(at, `${command.id} from ${other}`).toBeGreaterThanOrEqual(0)
        // Its chord is another command's key in the open view, or nobody's: the row prints none.
        expect(rows[at], command.id).toMatchObject({ enabled: false, blocked: true, groupName: VIEW_NAMES[view], otherView: true })
        expect(rows[at].hint, command.id).toMatch(new RegExp(`^Go to ${VIEW_NAMES[view]} first`))
        // A shape that came to a growing pack later stands under what led before it came, also under a greyed row.
        const below = rows.slice(at).filter((row) => row.enabled && !shapesPastFirstSets().has(row.command.id.replace('insert.concept.', '')))
        expect(below.map((row) => row.command.id), `${command.id}: these can run and stand below it`).toEqual([])
      }
    }
  })

  it('lists them under Factory while browsing, after the shared commands: the open view’s own first', () => {
    for (const view of loaded()) {
      open(view)
      const rows = paletteRows(allCommands(), '')
      const headings = rows.filter((row) => row.type === 'heading').map((row) => row.title)
      // One heading, where it was: Factory between Flow and Agent.
      expect(headings.slice(headings.indexOf('Flow'), headings.indexOf('Flow') + 3)).toEqual(['Flow', 'Factory', 'Agent'])
      const start = rows.findIndex((row) => row.type === 'heading' && row.title === 'Factory')
      const end = rows.findIndex((row, index) => index > start && row.type === 'heading')
      const factory = rows.slice(start + 1, end).filter((row): row is PaletteItem => row.type === 'command')
      const order = factory.map((row) => viewOfCommand(row.command.id))
      const firstOfAView = order.findIndex((v) => v !== null)
      expect(order.slice(0, firstOfAView).every((v) => v === null)).toBe(true)
      expect(order.slice(firstOfAView).every((v) => v !== null), 'no shared command after a view’s').toBe(true)
      const blocks = order.slice(firstOfAView).filter((v, index, all) => index === 0 || v !== all[index - 1])
      expect(blocks, view).toEqual([view, ...FACTORY_VIEWS.filter((v) => v !== view && lists.has(v))])
      // Each row of a view says whose it is.
      for (const row of factory.slice(firstOfAView)) expect(row, row.command.id).toMatchObject({ showGroup: true, groupName: VIEW_NAMES[viewOfCommand(row.command.id)!] })
      expect(factory[0]).toMatchObject({ showGroup: false, groupName: 'Factory' })
    }
  })

  it('lists none of them in Basic, by any word or while browsing: the shared commands only, as the registry has them', () => {
    useUI.setState({ appMode: 'basic' })
    const factory = paletteRows(allCommands(), '').filter((row): row is PaletteItem => row.type === 'command' && row.command.group === 'Factory')
    const shared = allCommands().filter((command) => command.group === 'Factory' && !command.hidden && viewOfCommand(command.id) === null)
    expect(factory.map((row) => row.command.id)).toEqual(shared.map((command) => command.id))
    // Those that go to AI factory can run (the two interfaces and every view that is on the strip), and so can the
    // command that gives a drawing its first phases, which is Basic's too; the rest say whose they are, and the
    // commands of the phases why they wait. "Present", which presents Basic's drawing too, is filed under View there.
    expect(factory.filter((row) => row.enabled).map((row) => row.command.id)).toEqual([
      'phase.start',
      'factory.interface.basic',
      'factory.interface.factory',
      ...FACTORY_VIEWS.map((view) => `factory.view.${view}`),
    ])
    expect(paletteRows(allCommands(), '').find((row) => row.type === 'command' && row.command.id === 'factory.present')).toMatchObject({ enabled: true, groupName: 'View' })
    for (const row of factory.filter((r) => !r.enabled && !r.command.id.startsWith('phase.'))) expect(row, row.command.id).toMatchObject({ blocked: true, hint: FACTORY_ONLY })
    for (const view of loaded()) {
      for (const command of ownCommands(view)) {
        expect(found(command.title).map((row) => row.command.id), `“${command.title}” in Basic`).not.toContain(command.id)
      }
    }
    // Nor under Recent, when one was run in AI factory a moment ago.
    const one = ownCommands(loaded()[0])[0]
    expect(paletteRows(allCommands(), '', [one.id]).some((row) => row.type === 'command' && row.command.id === one.id)).toBe(false)
    // Back in AI factory they are all there again.
    open('build')
    const again = paletteRows(allCommands(), '').filter((row): row is PaletteItem => row.type === 'command' && viewOfCommand(row.command.id) !== null)
    expect(again).toHaveLength(loaded().flatMap((view) => ownCommands(view).filter((command) => !command.hidden)).length)
  })

  // The word is the key P's command, as before the fifth view came with a title that begins with it.
  it('leads with the run’s play and pause for “play” typed whole, in every view: no view’s own command and not the stream’s stands above it', () => {
    for (const view of FACTORY_VIEWS) {
      open(view)
      const rows = found('play')
      expect(rows[0], view).toMatchObject({ command: { id: 'run.toggle', title: 'Play or pause the scenario' }, enabled: true })
      expect(rows.findIndex((row) => row.command.id === 'factory.stream'), view).toBeGreaterThan(0)
    }
    useUI.setState({ appMode: 'basic' })
    expect(found('play')[0].command.id).toBe('flow.toggle')
  })
})

/**
 * The ids of the views' own commands that section 6 of ARCHITECTURE.md names, should it name any (today it
 * says that they come in through `registerViewCommands` and are not in its list). `a.b.x|y|z` is three ids.
 */
function promisedViewIds(): string[] {
  const start = architecture.indexOf('## 6. Commands and keyboard map')
  const end = architecture.indexOf('\n## 7.', start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  const ids: string[] = []
  for (const [, code] of architecture.slice(start, end).matchAll(/`([^`]+)`/g)) {
    if (!/^(build|story|simulate|observe|bottleneck)(\.[A-Za-z0-9|]+)+$/.test(code)) continue
    const dot = code.lastIndexOf('.')
    for (const last of code.slice(dot + 1).split('|')) ids.push(code.slice(0, dot + 1) + last)
  }
  return ids
}

describe('ARCHITECTURE.md section 6 and the views', () => {
  it('names no command of a view that the view does not register', () => {
    const missing = promisedViewIds().filter((id) => lists.has(viewOfCommand(id)!) && !getCommand(id))
    expect(missing).toEqual([])
  })
})
