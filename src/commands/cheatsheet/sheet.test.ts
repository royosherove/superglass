// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { PLAY_ALL_TITLE } from '../../factory/words/loadTitles'
import { useDoc } from '../../store/docStore'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import type { FactoryView } from '../../store/uiStore'
import { FROM_PATH_TITLE, WAITS_TITLE } from '../../ui/factory/shellWords'
import { registerFactoryView } from '../../ui/factory/slots'
import { FACTORY_VIEW_INFO } from '../../ui/factory/views'
import { registerViewCommands, VIEW_CHORDS, viewOfCommand } from '../defs/factory'
import type { ViewCommandDef } from '../defs/factory'
import { registerAllCommands } from '../defs/index'
import { resetApp, select } from '../defs/testkit'
import { commandMeta } from '../meta'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, canonicalChord, chordTokens, commandsForChord, formatChord, getCommand, isEnabled, setSingleKeysEnabled, shortcutLabel, shownOrder } from '../registry'
import type { Command } from '../registry'
import { liveChords } from '../singleKeys'
import { twinChords, withTwins } from '../twins'
import { ANSWERS_WHEN, filterSections, GRAMMAR_CHORDS, IN_EVERY_VIEW, shortcutSections, VIEW_CHORD_MEANINGS } from './model'
import type { SheetPlace, SheetRow, SheetSection } from './model'

/*
 * The cheat sheet over the real registry, with the four views' own commands as the views register them (the
 * lists of src/ui/factory/<view>/commands.ts): what check 30 of docs/design/ai-factory-spec.md asks of the sheet,
 * for each view and for Basic. The grammar of 2.6 once, under Factory; then the open view's commands under its
 * name; no chord listed with two meanings in one view; every chord a tooltip shows is in the sheet.
 *
 * The sheet's own rules (families, the filter, the pointer map) are held on hand-made commands in ./model.test.ts.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

/** Each view's `commands.ts`, loaded on its own: a view that does not load is named by the first test. */
const MODULES = import.meta.glob<Record<string, unknown>>('../../ui/factory/{build,story,simulate,observe,bottleneck}/commands.ts')

/**
 * The order the views register in here: not the order of the views, and not the order ../defs/views.test.ts
 * uses. In the app each view's module finishes loading when it does (src/app/factoryViews.ts), and neither the
 * sheet nor the palette may depend on it.
 */
const LOAD_ORDER: readonly FactoryView[] = ['observe', 'simulate', 'bottleneck', 'story', 'build']

const lists = new Map<FactoryView, ViewCommandDef[]>()
const failures = new Map<FactoryView, string>()

beforeAll(async () => {
  registerAllCommands()
  // Bottleneck is offered from the moment it has registered a card (src/ui/factory/views.ts, `viewHasTab`): here it
  // has one, as it will once its card is built. What it is without one is held in ../defs/factory.fifth.test.ts.
  registerFactoryView('bottleneck', { Card: () => null })
  for (const view of LOAD_ORDER) {
    const path = Object.keys(MODULES).find((key) => key.includes(`/${view}/commands.ts`))
    try {
      if (!path) throw new Error('has no commands.ts')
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
}, 240_000)

beforeEach(() => {
  resetApp()
})
afterAll(() => setSingleKeysEnabled(true))

const BASIC: SheetPlace = { appMode: 'basic', factoryView: 'build' }
const inView = (factoryView: FactoryView): SheetPlace => ({ appMode: 'factory', factoryView })
const loaded = () => FACTORY_VIEWS.filter((view) => lists.has(view))
/** Every place the sheet can be read in: the four views (those that loaded) and Basic. */
const places = (): Array<{ name: string; place: SheetPlace }> => [
  ...loaded().map((view) => ({ name: view, place: inView(view) })),
  { name: 'Basic', place: BASIC },
]

/** The sheet as the dialog makes it there. The registry gives the Factory group its keys only in AI factory, so the store goes there first. */
function sheet(place: SheetPlace, singleKeys = true): SheetSection[] {
  useUI.setState({ appMode: place.appMode, factoryView: place.factoryView })
  return shortcutSections(allCommands(), singleKeys, place)
}
const section = (sections: readonly SheetSection[], title: string): SheetRow[] => sections.find((one) => one.title === title)?.rows ?? []
const allRows = (sections: readonly SheetSection[]): SheetRow[] => sections.flatMap((one) => one.rows)

/** A chord as the sheet compares chords: its caps as printed, lower-cased. */
const capsOf = (chord: string): string => chordTokens(chord).map((cap) => cap.toLowerCase()).join(' ')
/** Every chord behind a row, printed or folded into a family's one chord. */
const chordsOf = (row: SheetRow): string[] => row.caps.map((caps) => caps.join(' '))
const isGrammarRow = (row: SheetRow): boolean => row.under === IN_EVERY_VIEW

/** True for a command the sheet lists in that place: not hidden, of this interface, and no other view's. */
function listedThere(command: Command, place: SheetPlace): boolean {
  const meta = commandMeta(command.id)
  if (command.hidden || (meta?.only && meta.only !== place.appMode)) return false
  return !meta?.view || meta.view === place.factoryView
}

/** The row a command is printed on: its own, or its family's. */
function rowOf(sections: readonly SheetSection[], command: Command): SheetRow | undefined {
  const family = commandMeta(command.id)?.family
  return allRows(sections).find((row) => row.key === (family ? `family:${family.id}` : command.id))
}

const GRAMMAR_TITLES = [
  'Present',
  'Add one of what this view makes',
  FROM_PATH_TITLE,
  'Previous in this view’s list',
  'Next in this view’s list',
  'Go to the next thing that needs a look',
  'Do what is offered here',
  'Edit what is here',
]
const GRAMMAR_KEYS = ['factory.present', 'grammar:Shift+6', 'scenario.fromHere', 'grammar:Shift+8', 'grammar:Shift+9', 'grammar:Shift+Y', 'grammar:Shift+Z', 'grammar:Shift+Q']

describe('the words of the grammar (2.6)', () => {
  it('has a sentence for every chord a view may use, and for no other chord', () => {
    expect(Object.keys(VIEW_CHORD_MEANINGS).map(canonicalChord).sort()).toEqual(VIEW_CHORDS.map(canonicalChord).sort())
    for (const sentence of Object.values(VIEW_CHORD_MEANINGS)) {
      expect(sentence.trim()).not.toBe('')
      // As a command's title is written: a capital first, no full stop.
      expect(sentence).toMatch(/^[A-Z].*[^.!]$/)
    }
  })

  it('is the eight chords of the table, in its order: the six of the views and the two that are shared commands', () => {
    expect(GRAMMAR_CHORDS).toEqual(['Shift+5', 'Shift+6', 'Shift+7', 'Shift+8', 'Shift+9', 'Shift+Y', 'Shift+Z', 'Shift+Q'])
    expect(GRAMMAR_CHORDS.filter((chord) => !VIEW_CHORDS.includes(chord))).toEqual(['Shift+5', 'Shift+7'])
    expect(VIEW_CHORDS.filter((chord) => !GRAMMAR_CHORDS.includes(chord))).toEqual([])
    // The two are the chords of those shared commands in the registry, and their titles are the table's words.
    useUI.setState({ appMode: 'factory' })
    expect(getCommand('factory.present')).toMatchObject({ title: 'Present', keys: ['Shift+5'], group: 'Factory' })
    expect(getCommand('scenario.fromHere')).toMatchObject({ title: FROM_PATH_TITLE, keys: ['Shift+7'], group: 'Factory' })
  })
})

describe('the sheet in AI factory: the grammar once, under Factory (check 30)', () => {
  it('loads the views’ own commands, Bottleneck’s among them', () => {
    expect(Object.fromEntries(failures)).toEqual({})
    // Movie brings its commands with its second sitting; Phases has none of its own (the `phase.*` commands are the phases', in Build too).
    expect(loaded()).toEqual(FACTORY_VIEWS.filter((view) => view !== 'movie' && view !== 'phases'))
  })

  it('leads with Factory, whose last eight rows are the grammar: in the table’s order, in its words, under one caption', () => {
    for (const view of loaded()) {
      const sections = sheet(inView(view))
      expect(sections[0].title, view).toBe('Factory')
      const grammar = sections[0].rows.slice(-8)
      expect(grammar.map((row) => row.key), view).toEqual(GRAMMAR_KEYS)
      expect(grammar.map((row) => row.title), view).toEqual(GRAMMAR_TITLES)
      expect(grammar.map((row) => row.chords), view).toEqual(GRAMMAR_CHORDS.map((chord) => [chord]))
      expect(grammar.every(isGrammarRow), view).toBe(true)
      // Once: no other row of the sheet is a row of the grammar, and none of the eight stands anywhere else.
      expect(allRows(sections).filter(isGrammarRow), view).toHaveLength(8)
      expect(allRows(sections).filter((row) => GRAMMAR_KEYS.includes(row.key)), view).toHaveLength(8)
    }
  })

  it('lists the shared commands before the grammar as the registry has them, without the two that moved', () => {
    for (const view of loaded()) {
      const sections = sheet(inView(view))
      const twins = twinChords(allCommands())
      const shared = allCommands().filter(
        (command) =>
          command.group === 'Factory' &&
          !command.hidden &&
          viewOfCommand(command.id) === null &&
          liveChords(withTwins(command, twins), true).length > 0 &&
          !GRAMMAR_KEYS.includes(command.id),
      )
      expect(sections[0].rows.slice(0, -8).map((row) => row.key), view).toEqual(shared.map((command) => command.id))
      // What a person looks for first is still at the head of the section.
      expect(sections[0].rows.slice(0, 5).map((row) => row.key), view).toEqual([
        'factory.interface.basic',
        'factory.view.build',
        'factory.view.story',
        'factory.view.simulate',
        'factory.view.observe',
      ])
    }
  })

  it('then lists the open view’s own commands that have a chord, under the view’s name, in the view’s order', () => {
    for (const view of loaded()) {
      const sections = sheet(inView(view))
      const mine = allCommands().filter((command) => viewOfCommand(command.id) === view && !command.hidden && (command.keys ?? []).length > 0)
      if (mine.length === 0) {
        // A view with no command on a chord has no section.
        expect(sections.map((one) => one.title), view).not.toContain(FACTORY_VIEW_INFO[view].name)
        continue
      }
      expect(sections[1].title, view).toBe(FACTORY_VIEW_INFO[view].name)
      expect(sections[1].rows.map((row) => row.key), view).toEqual(mine.map((command) => command.id))
      expect(sections[1].rows.map((row) => row.title), view).toEqual(mine.map((command) => commandMeta(command.id)?.sheetTitle ?? command.title))
      expect(sections[1].rows.map((row) => row.chords), view).toEqual(mine.map((command) => command.keys))
      // Under its name and nowhere else: no row of a view is left in Factory, and no other view has a section or a row.
      expect(sections[0].rows.filter((row) => viewOfCommand(row.key) !== null), view).toEqual([])
      const others = FACTORY_VIEWS.filter((other) => other !== view)
      expect(sections.map((one) => one.title).filter((title) => others.some((other) => FACTORY_VIEW_INFO[other].name === title)), view).toEqual([])
      expect(allRows(sections).filter((row) => others.includes(viewOfCommand(row.key) as FactoryView)), view).toEqual([])
      // The rest of the sheet follows in the order of the menus, Basic's data flow left out.
      expect(sections.slice(2).map((one) => one.title), view).toEqual(['Tools', 'Insert', 'Edit', 'Select', 'Arrange', 'Style', 'Layers', 'View', 'Agent', 'File', 'Help'])
    }
  })

  it('leaves a view’s command that has no chord to the palette', () => {
    for (const view of loaded()) {
      const keys = allRows(sheet(inView(view))).map((row) => row.key)
      const noChord = allCommands().filter((command) => viewOfCommand(command.id) === view && (command.keys ?? []).length === 0)
      for (const command of noChord) expect(keys, command.id).not.toContain(command.id)
      // And the palette has every one of them, with the view's name on its row.
      useUI.setState({ appMode: 'factory', factoryView: view })
      const browsed = new Map(
        paletteRows(allCommands(), '')
          .filter((row): row is PaletteItem => row.type === 'command')
          .map((row) => [row.command.id, row]),
      )
      for (const command of noChord.filter((one) => !one.hidden)) expect(browsed.get(command.id), command.id).toMatchObject({ groupName: FACTORY_VIEW_INFO[view].name })
    }
  })
})

describe('no chord with two meanings in one view (check 30)', () => {
  /**
   * The app's own pairs: one key for two commands that never both answer it, because the first that can run
   * wins (../defs/index.ts). They were printed on two rows before there was an AI factory, in Basic too, and a
   * row says when it is the one ("Pan the view (with no shape selected)"). Anything else on two rows is a fault.
   */
  const EDITING_PAIRS: Record<string, string[]> = {
    // Renames the one selected shape or connector; with nothing selected, the active layer.
    'Shift+Enter': ['edit.text', 'layer.rename'],
    F2: ['edit.text', 'layer.rename'],
    // Nudges the selection; pans the view while nothing is selected.
    ArrowLeft: ['family:edit.nudge', 'family:view.pan'],
    ArrowRight: ['family:edit.nudge', 'family:view.pan'],
    ArrowUp: ['family:edit.nudge', 'family:view.pan'],
    ArrowDown: ['family:edit.nudge', 'family:view.pan'],
  }
  /** In AI factory the Page keys step through a scenario while nothing is selected, and lift or lower a selected shape. */
  const FACTORY_PAIRS: Record<string, string[]> = {
    ...EDITING_PAIRS,
    PageDown: ['run.stepForward', 'arrange.liftDown'],
    PageUp: ['run.stepBack', 'arrange.liftUp'],
  }

  /** Every chord that is behind more than one row, with the rows it is on in the order of the sheet. */
  function onTwoRows(rows: readonly SheetRow[]): Record<string, string[]> {
    const where = new Map<string, string[]>()
    for (const row of rows) for (const chord of chordsOf(row)) where.set(chord, [...(where.get(chord) ?? []), row.key])
    return Object.fromEntries([...where].filter(([, keys]) => keys.length > 1))
  }
  const byCaps = (pairs: Record<string, string[]>) => Object.fromEntries(Object.entries(pairs).map(([chord, keys]) => [capsOf(chord), keys]))

  it('prints no chord on two rows outside the rows of the grammar, but for the app’s own pairs', () => {
    for (const { name, place } of places()) {
      const rows = allRows(sheet(place)).filter((row) => !isGrammarRow(row))
      expect(onTwoRows(rows), name).toEqual(byCaps(place.appMode === 'factory' ? FACTORY_PAIRS : EDITING_PAIRS))
    }
  })

  /** Every row that says when a key of its answers, by its key: the words after each chord (`ANSWERS_WHEN`). */
  const said = (rows: readonly SheetRow[]) => Object.fromEntries(rows.filter((row) => row.when !== undefined).map((row) => [row.key, row.when]))

  it('says on each row of those pairs when its key answers: after the key, or in the row’s own words', () => {
    for (const view of loaded()) {
      for (const singleKeys of [true, false]) {
        const rows = allRows(sheet(inView(view), singleKeys))
        const where = `${view}${singleKeys ? '' : ', single keys off'}`
        // Every entry of the table is said on this sheet, and nothing else is: the table has no stale row.
        expect(said(rows), where).toEqual(ANSWERS_WHEN)
        for (const [chord, keys] of Object.entries(FACTORY_PAIRS)) {
          for (const key of keys) {
            const row = rows.find((one) => one.key === key)
            expect(row, `${key} in ${where}`).toBeDefined()
            // A family prints the four arrows as one chord; the others print the key itself.
            const printed = key.startsWith('family:') ? row!.chords[0] : chord
            expect(row!.chords, `${key} in ${where}`).toContain(printed)
            const words = row!.when?.[printed]
            if (words === undefined) expect(row!.title, `${key} in ${where}`).toMatch(/\(with [a-z ]+\)$/)
            else expect(words, `${key} in ${where}`).toMatch(/^with [a-z ]+$/)
          }
        }
        // The two halves of a pair never say the same thing: one of them answers, never both.
        for (const [chord, keys] of Object.entries(FACTORY_PAIRS)) {
          const both = keys.map((key) => {
            const row = rows.find((one) => one.key === key)!
            return row.when?.[key.startsWith('family:') ? row.chords[0] : chord] ?? row.title
          })
          expect(new Set(both).size, `${chord} in ${where}: ${both.join(' / ')}`).toBe(2)
        }
      }
    }
    // The one row with no words after its key says it in its title.
    expect(allRows(sheet(inView('build'))).find((row) => row.key === 'family:view.pan')?.title).toBe('Pan the view (with no shape selected)')
  })

  it('says what is so: in each state the key runs the command of the row whose words name that state', () => {
    /** The row a command's key is printed on: its own, its family's, or for a hidden twin the command's it is a twin of. */
    const rowOfCommand = (id: string): string => {
      const family = commandMeta(id)?.family
      if (family) return `family:${family.id}`
      return getCommand(id)?.hidden ? id.slice(0, id.lastIndexOf('.')) : id
    }
    /** The row whose command answers a key right now: the first on the key that can run, as the keyboard picks. */
    const answering = (chord: string): string | undefined => {
      const command = commandsForChord(chord).find((one) => isEnabled(one))
      return command ? rowOfCommand(command.id) : undefined
    }
    /** The two chords that rename: the one that is taught, and the function key for the keyboards that have it. */
    const RENAMES = ['Shift+Enter', 'F2']
    /** What a row says of a key: the words after it, or the words in brackets at the end of its title. */
    const wordsOf = (rows: readonly SheetRow[], key: string, chord: string): string | undefined => {
      const row = rows.find((one) => one.key === key)
      return row?.when?.[key.startsWith('family:') ? row.chords[0] : chord] ?? /\((with [a-z ]+)\)$/.exec(row?.title ?? '')?.[1]
    }
    for (const view of loaded()) {
      const rows = allRows(sheet(inView(view)))

      select([])
      expect(answering('PageDown'), view).toBe('run.stepForward')
      expect(answering('PageUp'), view).toBe('run.stepBack')
      expect(wordsOf(rows, 'run.stepForward', 'PageDown')).toBe('with nothing selected')
      expect(wordsOf(rows, 'run.stepBack', 'PageUp')).toBe('with nothing selected')
      for (const chord of RENAMES) {
        expect(answering(chord), `${chord} in ${view}`).toBe('layer.rename')
        expect(wordsOf(rows, 'layer.rename', chord)).toBe('with nothing selected')
      }
      for (const arrow of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) expect(answering(arrow), `${arrow} in ${view}`).toBe('family:view.pan')
      expect(wordsOf(rows, 'family:view.pan', 'ArrowLeft')).toBe('with no shape selected')

      // One shape, lifted off its layer so that it can be lowered as well.
      useDoc.getState().updateNodes(['a'], { lift: 40 })
      select(['a'])
      expect(answering('PageDown'), view).toBe('arrange.liftDown')
      expect(answering('PageUp'), view).toBe('arrange.liftUp')
      expect(wordsOf(rows, 'arrange.liftDown', 'PageDown')).toBe('with a selected shape')
      expect(wordsOf(rows, 'arrange.liftUp', 'PageUp')).toBe('with a selected shape')
      for (const chord of RENAMES) {
        expect(answering(chord), `${chord} in ${view}`).toBe('edit.text')
        expect(wordsOf(rows, 'edit.text', chord)).toBe('with one selected shape or connector')
      }
      for (const arrow of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) expect(answering(arrow), `${arrow} in ${view}`).toBe('family:edit.nudge')
      expect(wordsOf(rows, 'family:edit.nudge', 'ArrowLeft')).toBe('with a selected shape')

      // One connector has a label to rename as well. Two shapes do not: the rename's hidden twin answers and says
      // why, so that no layer's name opens under a selection.
      select([], ['ab'])
      for (const chord of RENAMES) expect(answering(chord), `${chord} in ${view}`).toBe('edit.text')
      select(['a', 'b'])
      for (const chord of RENAMES) expect(commandsForChord(chord).find((one) => isEnabled(one))?.id, chord).toBe('edit.text.several')
      expect(answering('PageUp'), view).toBe('arrange.liftUp')
      expect(answering('ArrowLeft'), view).toBe('family:edit.nudge')
      select([])
      useDoc.getState().updateNodes(['a'], { lift: 0 })
    }
  })

  it('says nothing after a key in Basic, whose sheet is as it was', () => {
    for (const view of FACTORY_VIEWS) {
      for (const singleKeys of [true, false]) expect(said(allRows(sheet({ appMode: 'basic', factoryView: view }, singleKeys))), view).toEqual({})
    }
  })

  it('prints each chord of the grammar once among the eight and at most once more, under the open view’s name', () => {
    for (const view of loaded()) {
      const sections = sheet(inView(view))
      const own = section(sections, FACTORY_VIEW_INFO[view].name)
      for (const chord of GRAMMAR_CHORDS) {
        const on = allRows(sections).filter((row) => chordsOf(row).includes(capsOf(chord)))
        expect(on.filter(isGrammarRow), `${chord} in ${view}`).toHaveLength(1)
        const elsewhere = on.filter((row) => !isGrammarRow(row))
        expect(elsewhere.length, `${chord} in ${view}: ${elsewhere.map((row) => row.key).join(', ')}`).toBeLessThanOrEqual(1)
        // That one more row is the open view's own command on the chord: a shared chord has none.
        for (const row of elsewhere) {
          expect(own, `${chord} in ${view}`).toContain(row)
          expect(VIEW_CHORDS, `${chord} in ${view}: ${row.key}`).toContain(chord)
        }
      }
    }
  })
})

describe('every chord a tooltip shows is in the sheet (check 30)', () => {
  /** How many chords the sheet prints for one command (`MAX_CHORDS` in ./model.ts). */
  const PRINTED = 3

  it('prints each live chord of every command that is listed there on that command’s row', () => {
    const more = new Set<string>()
    for (const { name, place } of places()) {
      for (const singleKeys of [true, false]) {
        const sections = sheet(place, singleKeys)
        const twins = twinChords(allCommands())
        for (const command of allCommands().filter((one) => listedThere(one, place))) {
          const live = shownOrder(liveChords(withTwins(command, twins), singleKeys))
          const row = rowOf(sections, command)
          const where = `${command.id} in ${name}${singleKeys ? '' : ', single keys off'}`
          if (live.length === 0) {
            // Nothing to press: not on the sheet (a family's row may stand for its other members).
            if (!commandMeta(command.id)?.family) expect(row, where).toBeUndefined()
            continue
          }
          expect(row, where).toBeDefined()
          // Each of its chords is behind the row: the filter finds the row by any of them.
          for (const chord of live) expect(chordsOf(row!), `${chord} of ${where}`).toContain(capsOf(chord))
          if (commandMeta(command.id)?.family) {
            // A family's members are folded into one chord that names every one of their keys.
            expect(row!.chords, where).toHaveLength(1)
            continue
          }
          expect(row!.chords, where).toEqual(live.slice(0, PRINTED))
          if (live.length > PRINTED) more.add(command.id)
        }
      }
    }
    // The one command with more chords than a row prints: Shift+Mod+= also zooms in, and is not on the sheet.
    expect([...more]).toEqual(['view.zoomIn'])
  })

  it('prints the chord a menu or a tooltip shows for a command (`shortcutLabel`), with single-key shortcuts on and off', () => {
    for (const { name, place } of places()) {
      for (const singleKeys of [true, false]) {
        setSingleKeysEnabled(singleKeys)
        const sections = sheet(place, singleKeys)
        for (const command of allCommands().filter((one) => listedThere(one, place))) {
          const label = shortcutLabel(command.id)
          if (label === undefined) continue
          const row = rowOf(sections, command)
          const where = `${label} of ${command.id} in ${name}${singleKeys ? '' : ', single keys off'}`
          expect(row, where).toBeDefined()
          if (commandMeta(command.id)?.family) continue
          expect(row!.chords.map((chord) => formatChord(chord)), where).toContain(label)
        }
        setSingleKeysEnabled(true)
      }
    }
  })

  it('never prints a clicker’s key for the playback or for Present: the toast of presenting teaches those (2.8)', () => {
    const CLICKER = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Backspace', 'Home', 'Escape'].map(capsOf)
    for (const view of loaded()) {
      for (const singleKeys of [true, false]) {
        const rows = allRows(sheet(inView(view), singleKeys))
        for (const key of ['run.stepForward', 'run.stepBack', 'run.restart', 'factory.present']) {
          const row = rows.find((one) => one.key === key)
          if (singleKeys) expect(row, `${key} in ${view}`).toBeDefined()
          expect((row ? chordsOf(row) : []).filter((chord) => CLICKER.includes(chord)), `${key} in ${view}`).toEqual([])
        }
      }
    }
    // The steps keep the keys of their Page twins, the only hidden commands that share their titles.
    const rows = allRows(sheet(inView('build')))
    expect(rows.find((row) => row.key === 'run.stepForward')?.chords).toEqual(["'", 'PageDown'])
    expect(rows.find((row) => row.key === 'run.stepBack')?.chords).toEqual([';', 'PageUp'])
    expect(rows.find((row) => row.key === 'run.restart')?.chords).toEqual(['Shift+P'])
  })
})

describe('the band at the top of the sheet (check 30, done at 1280 x 720)', () => {
  const band = (sections: readonly SheetSection[]): string[] => sections.filter((one) => one.band).map((one) => one.title)

  it('is Factory, with the grammar in it, and the open view’s section: the first two sections, and no other', () => {
    for (const view of loaded()) {
      const sections = sheet(inView(view))
      expect(band(sections), view).toEqual(['Factory', FACTORY_VIEW_INFO[view].name])
      expect(sections.slice(0, 2).map((one) => one.title), view).toEqual(band(sections))
      // All eight rows of the grammar are in the band, and every row of the view's own commands.
      const inBand = sections.filter((one) => one.band).flatMap((one) => one.rows)
      expect(inBand.filter(isGrammarRow).map((row) => row.key), view).toEqual(GRAMMAR_KEYS)
      expect(inBand.filter((row) => viewOfCommand(row.key) !== null).length, view).toBe(section(sections, FACTORY_VIEW_INFO[view].name).length)
    }
  })

  it('is not there in a filtered sheet, in Basic, or while single-key shortcuts are off', () => {
    for (const view of loaded()) {
      const sections = sheet(inView(view))
      expect(band(filterSections(sections, '')), view).toEqual(band(sections))
      for (const typed of ['shift', 'y', 'step', FACTORY_VIEW_INFO[view].name]) expect(band(filterSections(sections, typed)), `${view}: ${typed}`).toEqual([])
      expect(band(sheet(inView(view), false)), view).toEqual([])
      expect(band(sheet({ appMode: 'basic', factoryView: view })), view).toEqual([])
    }
  })
})

describe('what work waits for, and the fifth view, on the sheet (ai-factory-toc.md, T12, check 7)', () => {
  it('has the three chords under Factory in every view: the view, the switch of the signs, the way to what holds work up', () => {
    for (const view of loaded()) {
      const factory = section(sheet(inView(view)), 'Factory')
      const three = factory.filter((row) => ['factory.view.bottleneck', 'factory.waits', 'factory.waits.next'].includes(row.key))
      expect(three.map((row) => [row.title, row.chords]), view).toEqual([
        ['Go to Bottleneck', ['Alt+Shift+5']],
        [WAITS_TITLE, ['Alt+W']],
        ['Go to what holds work up now', ['Alt+G']],
      ])
      // Each of the three chords stands on one row of the whole sheet: none has two meanings.
      for (const chord of ['Alt+Shift+5', 'Alt+W', 'Alt+G']) {
        expect(allRows(sheet(inView(view))).filter((row) => row.chords.includes(chord)).map((row) => row.key), `${view}: ${chord}`).toHaveLength(1)
      }
    }
  })

  it('heads Bottleneck’s own commands with the view’s name, its six chords of the grammar in the grammar’s order', () => {
    if (!lists.has('bottleneck')) return
    const own = section(sheet(inView('bottleneck')), FACTORY_VIEW_INFO.bottleneck.name)
    expect(FACTORY_VIEW_INFO.bottleneck.name).toBe('Bottleneck')
    expect(own.length).toBeGreaterThan(0)
    // Every row is a command of the view on one of the six chords a view may use (2.6's fifth column).
    for (const row of own) {
      expect(viewOfCommand(row.key), row.key).toBe('bottleneck')
      for (const chord of row.chords) expect(VIEW_CHORDS, `${row.key}: ${chord}`).toContain(chord)
    }
    // The grammar itself is there once, under Factory, with the meaning of each chord in every view.
    expect(allRows(sheet(inView('bottleneck'))).filter(isGrammarRow)).toHaveLength(8)
  })

  it('never says "play" for a thing to try: to play is the playback’s (T11)', () => {
    if (!lists.has('bottleneck')) return
    const titles = allCommands()
      .filter((command) => viewOfCommand(command.id) === 'bottleneck' && !command.hidden)
      .map((command) => command.title)
    expect(titles.length).toBeGreaterThan(0)
    for (const title of titles) expect(title).not.toMatch(/\bplays?\b/i)
    // The word stays where it is the playback's: playing the scenario, and the whole stream.
    const playback = section(sheet(inView('bottleneck')), 'Factory').filter((row) => /\bplay\b/i.test(row.title)).map((row) => row.key)
    expect(playback).toEqual(['run.toggle'])
    expect(getCommand('factory.stream')?.title).toBe(PLAY_ALL_TITLE)
  })
})

describe('the sheet while single-key shortcuts are off', () => {
  it('has no row of the grammar and no section of the view: Space and the Page keys stay, and the three chords that have Alt in them', () => {
    for (const view of loaded()) {
      const sections = sheet(inView(view), false)
      expect(allRows(sections).filter(isGrammarRow), view).toEqual([])
      expect(sections.map((one) => one.title), view).not.toContain(FACTORY_VIEW_INFO[view].name)
      expect(section(sections, 'Factory').map((row) => [row.key, row.chords]), view).toEqual([
        ['factory.view.bottleneck', ['Alt+Shift+5']],
        // What work waits for (ai-factory-toc.md, T7.1): the switch of the signs, and the way to what holds work up now.
        ['factory.waits', ['Alt+W']],
        ['factory.waits.next', ['Alt+G']],
        // The key of Play is a named key, and no single letter any more.
        ['run.toggle', ['Space']],
        ['run.stepForward', ['PageDown']],
        ['run.stepBack', ['PageUp']],
        // A breakpoint's keys (src/ui/breakpoints/commands.ts) are no single keys either: they stay, the chord a Mac reaches without fn first.
        ['debug.breakpoint', ['Alt+P', 'F9']],
        ['debug.breakpoints.clearAll', ['Alt+Shift+P', 'Shift+Mod+F9']],
        ['debug.toBreakpoint', ['Alt+J', 'Shift+F9']],
        // And so are a debugger's steps (src/ui/runDebug/commands.ts): function keys, and chords with Alt.
        ['debug.over', ['Alt+.', 'F8']],
        ['debug.into', ['Alt+Shift+.', 'F7']],
        ['debug.out', ['Alt+Shift+,', 'Shift+F8']],
        ['debug.back', ['Alt+,', 'Shift+F7']],
        ['debug.card', ['Alt+L']],
        ['debug.pov', ['Alt+V']],
      ])
    }
  })
})

describe('the sheet in Basic', () => {
  it('has no grammar, no section of a view and no command of a view: Factory holds the six that go to AI factory, and "Present" stands under View', () => {
    for (const view of FACTORY_VIEWS) {
      const sections = sheet({ appMode: 'basic', factoryView: view })
      const rows = allRows(sections)
      expect(rows.filter((row) => row.under !== undefined), view).toEqual([])
      expect(rows.filter((row) => row.key.startsWith('grammar:') || viewOfCommand(row.key) !== null), view).toEqual([])
      expect(sections.map((one) => one.title), view).toEqual(['Tools', 'Insert', 'Edit', 'Select', 'Arrange', 'Style', 'Layers', 'View', 'Flow', 'Factory', 'Agent', 'File', 'Help'])
      expect(section(sections, 'Factory').map((row) => row.key), view).toEqual([
        'factory.interface.basic',
        'factory.view.build',
        'factory.view.story',
        'factory.view.simulate',
        'factory.view.observe',
        'factory.view.bottleneck',
      ])
      // "Present" runs in Basic: it is filed where the View menu has it.
      expect(section(sections, 'View').map((row) => row.key), view).toContain('factory.present')
      // Of the eight chords only Shift+5 is printed there, which presents in Basic too: Basic's keyboard has
      // no command on the others.
      const printed = rows.flatMap(chordsOf)
      for (const chord of GRAMMAR_CHORDS) expect(printed.includes(capsOf(chord)), `${chord} in Basic`).toBe(chord === 'Shift+5')
    }
  })
})

describe('the filter, on the real sheet', () => {
  const found = (view: FactoryView, query: string) => filterSections(sheet(inView(view)), query)

  it('finds the rows of the grammar by the word Shift and by a key, like any other row', () => {
    for (const view of loaded()) {
      const byShift = allRows(found(view, 'shift')).filter(isGrammarRow)
      expect(byShift.map((row) => row.key), view).toEqual(GRAMMAR_KEYS)
      const onY = found(view, 'y')
      expect(onY[0].title, view).toBe('The Y key')
      expect(onY[0].rows.map((row) => row.key), view).toContain('grammar:Shift+Y')
      // The dock is on Y alone, so it leads.
      expect(onY[0].rows[0].key, view).toBe('factory.dock')
      expect(allRows(found(view, '6')).map((row) => row.key), view).toContain('grammar:Shift+6')
    }
  })

  it('finds them by their words, and all eight by what they are', () => {
    expect(allRows(found('build', 'offered')).map((row) => row.key)).toContain('grammar:Shift+Z')
    expect(allRows(found('build', 'needs a look')).map((row) => row.key)).toEqual(['grammar:Shift+Y'])
    expect(allRows(found('build', 'present')).map((row) => row.key)).toContain('factory.present')
    expect(allRows(found('build', 'every view')).filter(isGrammarRow).map((row) => row.key)).toEqual(GRAMMAR_KEYS)
  })

  it('finds the open view’s rows by the view’s name', () => {
    for (const view of loaded()) {
      const own = section(sheet(inView(view)), FACTORY_VIEW_INFO[view].name)
      if (own.length === 0) continue
      const byName = found(view, FACTORY_VIEW_INFO[view].name).find((one) => one.title === FACTORY_VIEW_INFO[view].name)
      expect(byName?.rows.map((row) => row.key), view).toEqual(own.map((row) => row.key))
    }
  })

  it('takes the apostrophe a keyboard types for the one a title is written with', () => {
    // "Show this view’s panel" is written with the typographic apostrophe; people type the plain one.
    const typed = allRows(found('story', "view's")).map((row) => row.key)
    expect(typed).toEqual(expect.arrayContaining(['factory.panel', 'grammar:Shift+8', 'grammar:Shift+9']))
    // "Show side panel" answers too: the line under its name speaks of "the view’s own panel".
    expect(allRows(found('story', "this view's panel")).map((row) => row.key)).toEqual(['factory.panel', 'view.panel.side'])
    expect(allRows(found('story', 'this view’s panel')).map((row) => row.key)).toEqual(['factory.panel', 'view.panel.side'])
  })
})

describe('the palette, with the views registered in another order', () => {
  it('browses the four views’ commands under Factory in the order of the views, the open view’s first, whichever loaded first', () => {
    for (const view of loaded()) {
      useUI.setState({ appMode: 'factory', factoryView: view })
      const rows = paletteRows(allCommands(), '')
      const start = rows.findIndex((row) => row.type === 'heading' && row.title === 'Factory')
      const end = rows.findIndex((row, index) => index > start && row.type === 'heading')
      const order = rows
        .slice(start + 1, end)
        .filter((row): row is PaletteItem => row.type === 'command')
        .map((row) => viewOfCommand(row.command.id))
        .filter((of, index, all) => index === 0 || of !== all[index - 1])
      expect(order, view).toEqual([null, view, ...loaded().filter((other) => other !== view)])
    }
  })

  it('finds “Show this view’s panel” by the apostrophe a keyboard types', () => {
    useUI.setState({ appMode: 'factory', factoryView: 'story' })
    const typed = paletteRows(allCommands(), "view's panel").filter((row): row is PaletteItem => row.type === 'command')
    expect(typed[0].command.id).toBe('factory.panel')
    expect(typed[0].command.title).toBe('Show this view’s panel')
  })
})
