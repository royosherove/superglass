import { afterEach, describe, expect, it, vi } from 'vitest'
import { startShell } from '../../store/shellChoice'
import { layRewording } from '../../ui/chrome/leanPlace'
import { FROM_PATH_TITLE } from '../../ui/factory/shellWords'
import { chooseGesture, resetGestures } from '../../ui/settings/choices'
import { chooseScroll, resetScroll } from '../../ui/settings/scrollChoices'
import { atEveryPlace } from '../letterPlacesTestkit'
import { splitDefs } from '../meta'
import type { CommandDef } from '../meta'
import type { Command } from '../registry'
import { ANSWERS_WHEN, familyChords, filterPointerMap, filterSections, GRAMMAR_CHORDS, IN_EVERY_VIEW, POINTER_MAP, sheetBlocks, shortcutSections, VIEW_CHORD_MEANINGS } from './model'
import type { SheetPlace } from './model'

const nudge = { id: 'edit.nudge', title: 'Nudge the selection one step' }

const COMMAND_DEFS: CommandDef[] = [
  { id: 'tool.select', title: 'Select tool', group: 'Tools', keys: ['V'], run: () => {} },
  { id: 'edit.undo', title: 'Undo', group: 'Edit', keys: ['Mod+Z'], keywords: 'back revert', run: () => {} },
  { id: 'edit.redo', title: 'Redo', group: 'Edit', keys: ['Shift+Mod+Z', 'Mod+Y'], run: () => {} },
  { id: 'edit.nudge.left', title: 'Nudge left', group: 'Edit', keys: ['ArrowLeft'], run: () => {}, meta: { family: nudge } },
  { id: 'edit.nudge.right', title: 'Nudge right', group: 'Edit', keys: ['ArrowRight'], run: () => {}, meta: { family: nudge } },
  { id: 'edit.nudge.up', title: 'Nudge up', group: 'Edit', keys: ['ArrowUp'], run: () => {}, meta: { family: nudge } },
  { id: 'edit.nudge.down', title: 'Nudge down', group: 'Edit', keys: ['ArrowDown'], run: () => {}, meta: { family: nudge } },
  { id: 'edit.unlockAll', title: 'Unlock all shapes', group: 'Edit', run: () => {} },
  { id: 'style.fill.red', title: 'Fill: Red', group: 'Style', run: () => {} },
  { id: 'help.twin', title: 'Find a command', group: 'Help', keys: ['Mod+K'], hidden: true, run: () => {} },
]
const COMMANDS: Command[] = splitDefs(COMMAND_DEFS)

/** A few more, for the filter: keys with punctuation on them, a letter key, and a switch. */
const MORE_DEFS: CommandDef[] = [
  { id: 'edit.lock', title: 'Lock', group: 'Edit', keys: ['Shift+Mod+L'], run: () => {}, meta: { sheetTitle: 'Lock or unlock the selection' } },
  { id: 'layer.addAbove', title: 'Add layer above', group: 'Layers', keys: ['L'], run: () => {} },
  { id: 'layer.up', title: 'Go to the layer above', group: 'Layers', keys: [']'], run: () => {} },
  { id: 'layer.sendUp', title: 'Move selection to the layer above', group: 'Layers', keys: ['Shift+]'], run: () => {} },
  {
    id: 'layer.toggleVisible',
    title: 'Show layer',
    group: 'Layers',
    keys: ['Shift+H'],
    keywords: 'hide visible visibility eye toggle',
    run: () => {},
    meta: { sheetTitle: 'Show or hide the layer', hint: 'Shows or hides the active layer' },
  },
  { id: 'help.shortcuts', title: 'Keyboard shortcuts', group: 'Help', keys: ['Shift+/'], run: () => {} },
]
const MORE: Command[] = splitDefs(MORE_DEFS)

describe('shortcutSections', () => {
  const sections = shortcutSections(COMMANDS)

  it('lists commands that have a shortcut, group by group in the order of the menus', () => {
    expect(sections.map((s) => s.title)).toEqual(['Tools', 'Edit'])
    expect(sections[1].rows.map((r) => r.title)).toEqual(['Undo', 'Redo', 'Nudge the selection one step'])
  })

  it('leaves out commands without a shortcut, groups that have none, and hidden commands', () => {
    const titles = sections.flatMap((s) => s.rows.map((r) => r.title))
    expect(titles).not.toContain('Unlock all shapes')
    expect(titles).not.toContain('Fill: Red')
    expect(titles).not.toContain('Find a command')
  })

  it('shows every chord of a command', () => {
    expect(sections[1].rows[1].chords).toEqual(['Shift+Mod+Z', 'Mod+Y'])
  })

  it('folds a family into one row at the place of its first member', () => {
    const row = sections[1].rows[2]
    expect(row.key).toBe('family:edit.nudge')
    expect(row.chords).toHaveLength(1)
    expect(row.chords[0]).toBe('← → ↑ ↓')
  })
})

describe('the sheet while single-key shortcuts are off (a11y-17)', () => {
  const rows = (commands: Command[], singleKeys: boolean) =>
    Object.fromEntries(shortcutSections(commands, singleKeys).flatMap((s) => s.rows.map((r) => [r.title, r.chords])))

  it('leaves out the chords that are a single character, and the commands that have no other', () => {
    expect(Object.keys(rows(COMMANDS, true))).toContain('Select tool')
    const off = rows([...COMMANDS, ...MORE], false)
    // V, L, ], Shift+], Shift+H and ? do nothing now: listing them would be a lie.
    expect(off).toEqual({
      Undo: ['Mod+Z'],
      Redo: ['Shift+Mod+Z', 'Mod+Y'],
      'Nudge the selection one step': ['← → ↑ ↓'],
      'Lock or unlock the selection': ['Shift+Mod+L'],
    })
    // A group left with nothing is not listed at all.
    expect(shortcutSections([...COMMANDS, ...MORE], false).map((s) => s.title)).toEqual(['Edit'])
  })

  it('keeps a command that has a chord left, with that chord, and finds it by that chord only', () => {
    const mixed: Command[] = splitDefs([
      { id: 'help.palette', title: 'Find a command', group: 'Help', keys: ['Mod+K', '/'], run: () => {} },
      { id: 'view.zoomIn', title: 'Zoom in', group: 'View', keys: ['=', 'Shift+=', 'Mod+=', 'Shift+Mod+='], run: () => {} },
    ])
    expect(rows(mixed, false)).toEqual({ 'Find a command': ['Mod+K'], 'Zoom in': ['Mod+=', 'Shift+Mod+='] })
    expect(rows(mixed, true)).toEqual({ 'Find a command': ['Mod+K', '/'], 'Zoom in': ['=', 'Shift+=', 'Mod+='] })
    const titles = (sections: ReturnType<typeof shortcutSections>) => sections.flatMap((s) => s.rows.map((r) => r.title))
    expect(titles(filterSections(shortcutSections(mixed, true), '/'))).toEqual(['Find a command'])
    expect(titles(filterSections(shortcutSections(mixed, false), '/'))).toEqual([])
  })

  it('lists everything by default', () => {
    expect(shortcutSections(COMMANDS)).toEqual(shortcutSections(COMMANDS, true))
  })
})

/**
 * The Factory group as the AI factory interface has it, cut down: commands all four views share, the two that
 * are a chord of the grammar, the hidden twins and the keys of presenting, and the own commands of two views as
 * `registerViewCommands` files them (`only` and `view`). Build has two on a chord and one without; Story has none
 * on a chord.
 */
const own = (view: 'build' | 'story' | 'observe') => ({ only: 'factory' as const, view })
const FACTORY: Command[] = splitDefs([
  { id: 'tool.select', title: 'Select tool', group: 'Tools', keys: ['V'], run: () => {} },
  { id: 'flow.toggle', title: 'Play data flow', group: 'Flow', keys: ['P'], run: () => {}, meta: { only: 'basic' } },
  { id: 'factory.view.build', title: 'Go to Build', group: 'Factory', keys: ['Shift+1'], run: () => {} },
  { id: 'factory.panel', title: 'Show this view’s panel', group: 'Factory', keys: ['Shift+J'], run: () => {}, meta: { only: 'factory' } },
  { id: 'factory.present', title: 'Present', group: 'Factory', keys: ['Shift+5'], run: () => {}, meta: { only: 'factory' } },
  { id: 'run.toggle', title: 'Play or pause the scenario', group: 'Factory', keys: ['P'], run: () => {}, meta: { only: 'factory' } },
  { id: 'run.restart', title: 'Back to the start', group: 'Factory', keys: ['Shift+P'], run: () => {}, meta: { only: 'factory' } },
  { id: 'run.stepForward', title: 'Next step', group: 'Factory', keys: ["'"], run: () => {}, meta: { only: 'factory' } },
  { id: 'run.stepForward.page', title: 'Next step', group: 'Factory', keys: ['PageDown'], hidden: true, run: () => {}, meta: { only: 'factory' } },
  // The keys of presenting (2.8): hidden commands with titles of their own, so no row prints them.
  {
    id: 'run.stepForward.present',
    title: 'Next step while presenting',
    group: 'Factory',
    keys: ['ArrowRight', 'ArrowDown', 'Enter'],
    hidden: true,
    run: () => {},
    meta: { only: 'factory' },
  },
  { id: 'run.restart.present', title: 'Back to the start while presenting', group: 'Factory', keys: ['Home'], hidden: true, run: () => {}, meta: { only: 'factory' } },
  { id: 'factory.present.end', title: 'Stop presenting', group: 'Factory', keys: ['Escape'], hidden: true, run: () => {}, meta: { only: 'factory' } },
  { id: 'scenario.fromHere', title: FROM_PATH_TITLE, group: 'Factory', keys: ['Shift+7'], run: () => {}, meta: { only: 'factory' } },
  { id: 'scenario.new', title: 'New scenario', group: 'Factory', run: () => {}, meta: { only: 'factory' } },
  { id: 'build.edit', title: 'Edit what it does in a run', group: 'Factory', keys: ['Shift+Q'], run: () => {}, meta: own('build') },
  { id: 'build.finding.next', title: 'Go to the next thing to fix', group: 'Factory', keys: ['Shift+Y', 'Shift+9'], run: () => {}, meta: own('build') },
  { id: 'build.copy', title: 'Copy the factory as text', group: 'Factory', run: () => {}, meta: own('build') },
  { id: 'story.copy', title: 'Copy the story as text', group: 'Factory', run: () => {}, meta: own('story') },
  { id: 'observe.trace', title: 'Go to the list', group: 'Factory', keys: ['Shift+Q'], run: () => {}, meta: own('observe') },
  { id: 'help.shortcuts', title: 'Keyboard shortcuts', group: 'Help', keys: ['Shift+/'], run: () => {} },
])

describe('the sheet in AI factory: the grammar of the keys and the open view’s commands (specification 2.6)', () => {
  const inView = (factoryView: SheetPlace['factoryView']): SheetPlace => ({ appMode: 'factory', factoryView })
  const outline = (place?: SheetPlace, singleKeys = true) =>
    shortcutSections(FACTORY, singleKeys, place).map((section) => [section.title, section.rows.map((row) => `${row.title}: ${row.chords.join(' ')}`)])

  it('ends Factory with the eight chords in the table’s order, then lists the open view’s commands under its name', () => {
    expect(outline(inView('build'))).toEqual([
      [
        'Factory',
        [
          'Go to Build: Shift+1',
          'Show this view’s panel: Shift+J',
          'Play or pause the scenario: P',
          'Back to the start: Shift+P',
          "Next step: ' PageDown",
          // The two shared commands of the grammar stand here, not where the registry lists them.
          'Present: Shift+5',
          'Add one of what this view makes: Shift+6',
          `${FROM_PATH_TITLE}: Shift+7`,
          'Previous in this view’s list: Shift+8',
          'Next in this view’s list: Shift+9',
          'Go to the next thing that needs a look: Shift+Y',
          'Do what is offered here: Shift+Z',
          'Edit what is here: Shift+Q',
        ],
      ],
      ['Build', ['Edit what it does in a run: Shift+Q', 'Go to the next thing to fix: Shift+Y Shift+9']],
      ['Tools', ['Select tool: V']],
      ['Help', ['Keyboard shortcuts: Shift+/']],
    ])
  })

  it('says each of the six chords of the views in the words of the table, and keeps the eight under one caption', () => {
    const factory = shortcutSections(FACTORY, true, inView('build'))[0].rows
    const grammar = factory.filter((row) => row.under !== undefined)
    expect(grammar.map((row) => row.under)).toEqual(Array(8).fill(IN_EVERY_VIEW))
    expect(grammar.map((row) => row.chords)).toEqual(GRAMMAR_CHORDS.map((chord) => [chord]))
    expect(grammar.map((row) => row.key)).toEqual(['factory.present', 'grammar:Shift+6', 'scenario.fromHere', 'grammar:Shift+8', 'grammar:Shift+9', 'grammar:Shift+Y', 'grammar:Shift+Z', 'grammar:Shift+Q'])
    expect(VIEW_CHORD_MEANINGS).toEqual({
      'Shift+6': 'Add one of what this view makes',
      'Shift+8': 'Previous in this view’s list',
      'Shift+9': 'Next in this view’s list',
      'Shift+Y': 'Go to the next thing that needs a look',
      'Shift+Z': 'Do what is offered here',
      'Shift+Q': 'Edit what is here',
    })
    // The sheet draws them as one block after the shared commands, which stand under no caption.
    expect(sheetBlocks(factory).map((block) => [block.under, block.rows.length])).toEqual([
      [undefined, 5],
      [IN_EVERY_VIEW, 8],
    ])
  })

  it('lists another view’s commands when that view is open, and no section for a view with no command on a chord', () => {
    expect(outline(inView('observe'))[1]).toEqual(['Observe', ['Go to the list: Shift+Q']])
    // Story's one command has no chord: it is in the palette, and the sheet has no Story section.
    expect(outline(inView('story')).map(([title]) => title)).toEqual(['Factory', 'Tools', 'Help'])
    expect(outline(inView('simulate')).map(([title]) => title)).toEqual(['Factory', 'Tools', 'Help'])
    // The grammar is the same in every view.
    for (const view of ['story', 'simulate', 'observe'] as const) expect(outline(inView(view))[0]).toEqual(outline(inView('build'))[0])
  })

  it('prints a chord of the views once among the eight and once more at most, on the open view’s own command', () => {
    for (const view of ['build', 'story', 'simulate', 'observe'] as const) {
      const rows = shortcutSections(FACTORY, true, inView(view)).flatMap((section) => section.rows)
      for (const chord of GRAMMAR_CHORDS) {
        const on = rows.filter((row) => row.chords.includes(chord))
        expect(on.filter((row) => row.under === IN_EVERY_VIEW), `${chord} in ${view}`).toHaveLength(1)
        expect(on.length, `${chord} in ${view}`).toBeLessThanOrEqual(2)
      }
    }
  })

  it('never prints the keys of presenting: a hidden command with a title of its own is no twin', () => {
    const printed = shortcutSections(FACTORY, true, inView('build')).flatMap((section) => section.rows.flatMap((row) => row.chords))
    for (const key of ['ArrowRight', 'ArrowDown', 'Enter', 'Home', 'Escape']) expect(printed, key).not.toContain(key)
    // Had it kept the title of its command it would be a twin, and Next step would list the arrows.
    const mistaken = FACTORY.map((command) => (command.id === 'run.stepForward.present' ? { ...command, title: 'Next step' } : command))
    const row = shortcutSections(mistaken, true, inView('build'))[0].rows.find((one) => one.key === 'run.stepForward')
    expect(row?.chords).toEqual(["'", 'PageDown', 'ArrowRight'])
  })

  it('leaves the grammar and the view’s section out while single-key shortcuts are off: the Page key stays', () => {
    expect(outline(inView('build'), false)).toEqual([['Factory', ['Next step: PageDown']]])
  })

  it('marks Factory and the open view’s section as the band at the top of the sheet, and no other section', () => {
    const band = (place?: SheetPlace, singleKeys = true) =>
      shortcutSections(FACTORY, singleKeys, place)
        .filter((section) => section.band)
        .map((section) => section.title)
    expect(band(inView('build'))).toEqual(['Factory', 'Build'])
    expect(band(inView('observe'))).toEqual(['Factory', 'Observe'])
    // A view with no command on a chord has no section: Factory alone is the band.
    expect(band(inView('story'))).toEqual(['Factory'])
    // The band is the first sections of the sheet, in the order they are read.
    expect(shortcutSections(FACTORY, true, inView('build')).map((section) => section.band === true)).toEqual([true, true, false, false])
    // No grammar on the sheet, no band: single keys off, Basic, and a sheet that is not told where it is read.
    expect(band(inView('build'), false)).toEqual([])
    expect(band({ appMode: 'basic', factoryView: 'build' })).toEqual([])
    expect(band()).toEqual([])
  })

  it('keeps the band through an empty filter only: what a filter finds is one run of sections', () => {
    const sections = shortcutSections(FACTORY, true, inView('build'))
    expect(filterSections(sections, ' ').map((section) => section.band === true)).toEqual([true, true, false, false])
    const found = filterSections(sections, 'go to')
    expect(found.map((section) => section.title)).toEqual(expect.arrayContaining(['Factory', 'Build']))
    expect(found.some((section) => section.band)).toBe(false)
    // A key typed: the rows on that key lead in a section of their own, which is no band either.
    expect(filterSections(sections, 'q').some((section) => section.band)).toBe(false)
  })

  it('has no grammar and no command of a view in Basic, where Factory stands between Flow and Agent', () => {
    expect(outline({ appMode: 'basic', factoryView: 'build' })).toEqual([
      ['Tools', ['Select tool: V']],
      ['Flow', ['Play data flow: P']],
      ['Factory', ['Go to Build: Shift+1']],
      ['Help', ['Keyboard shortcuts: Shift+/']],
    ])
  })

  it('lists every command as the registry has it when it is not told where it is read', () => {
    const sections = shortcutSections(FACTORY)
    expect(sections.map((section) => section.title)).toEqual(['Tools', 'Flow', 'Factory', 'Help'])
    expect(sections[2].rows.map((row) => row.key)).toEqual([
      'factory.view.build',
      'factory.panel',
      'factory.present',
      'run.toggle',
      'run.restart',
      'run.stepForward',
      'scenario.fromHere',
      'build.edit',
      'build.finding.next',
      'observe.trace',
    ])
    expect(sections.flatMap((section) => section.rows).filter((row) => row.under !== undefined)).toEqual([])
  })

  it('finds the rows of the grammar by name, by key and by what they are, like any other row', () => {
    const sections = shortcutSections(FACTORY, true, inView('build'))
    const keys = (query: string) => filterSections(sections, query).flatMap((section) => section.rows.map((row) => row.key))
    expect(keys('offered')).toEqual(['grammar:Shift+Z'])
    expect(keys('list')).toEqual(['grammar:Shift+8', 'grammar:Shift+9'])
    expect(keys('every view')).toEqual(['factory.present', 'grammar:Shift+6', 'scenario.fromHere', 'grammar:Shift+8', 'grammar:Shift+9', 'grammar:Shift+Y', 'grammar:Shift+Z', 'grammar:Shift+Q'])
    // By key: the plainest chord first, so the grammar's row and Build's own command on it stand together.
    const onQ = filterSections(sections, 'q')
    expect(onQ[0].title).toBe('The Q key')
    expect(onQ[0].rows.map((row) => row.key)).toEqual(['grammar:Shift+Q', 'build.edit'])
    // A row found by its key keeps its caption, so it still reads as the rule it is.
    expect(sheetBlocks(onQ[0].rows).map((block) => block.under)).toEqual([IN_EVERY_VIEW, undefined])
    // The open view's rows are found by the view's name, as a group's are by the group's.
    expect(keys('build')).toEqual(['factory.view.build', 'build.edit', 'build.finding.next'])
  })

  it('takes the apostrophe a keyboard types for the one a title is written with', () => {
    const sections = shortcutSections(FACTORY, true, inView('build'))
    const keys = (query: string) => filterSections(sections, query).flatMap((section) => section.rows.map((row) => row.key))
    // "Show this view’s panel" is written with the typographic apostrophe; people type the plain one.
    expect(keys("view's")).toEqual(['factory.panel', 'grammar:Shift+8', 'grammar:Shift+9'])
    expect(keys("view's panel")).toEqual(['factory.panel'])
    expect(keys('view’s panel')).toEqual(['factory.panel'])
  })
})

describe('a key that stands on two rows says on each row when it answers', () => {
  /*
   * Two commands share a key and the one that can run answers it: Page Down steps or lowers, F2 edits a text or
   * renames the layer, the arrows nudge or pan. Each row says when the key is its own, in a few words after
   * the cap, unless its own words say it.
   */
  const pan = { id: 'view.pan', title: 'Pan the view (with no shape selected)' }
  const arrows = [
    ['left', 'ArrowLeft'],
    ['right', 'ArrowRight'],
    ['up', 'ArrowUp'],
    ['down', 'ArrowDown'],
  ] as const
  const SHARED_DEFS: CommandDef[] = [
    { id: 'run.stepForward', title: 'Next step', group: 'Factory', keys: ["'"], run: () => {}, meta: { only: 'factory' } },
    { id: 'run.stepForward.page', title: 'Next step', group: 'Factory', keys: ['PageDown'], hidden: true, run: () => {}, meta: { only: 'factory' } },
    { id: 'edit.text', title: 'Rename', group: 'Edit', keys: ['Shift+Enter', 'F2'], run: () => {} },
    ...COMMAND_DEFS.filter((def) => def.id.startsWith('edit.nudge.')),
    { id: 'arrange.liftDown', title: 'Lower', group: 'Arrange', keys: ['PageDown'], run: () => {} },
    { id: 'layer.rename', title: 'Rename layer', group: 'Layers', keys: ['Shift+Enter', 'F2'], run: () => {} },
    ...arrows.map(([way, key]): CommandDef => ({ id: `view.pan.${way}`, title: `Pan ${way}`, group: 'View', keys: [key], run: () => {}, meta: { family: pan } })),
  ]
  const SHARED: Command[] = splitDefs(SHARED_DEFS)
  const BUILD: SheetPlace = { appMode: 'factory', factoryView: 'build' }
  /** Every row of the sheet that says when, by its key: the words after each of its chords. */
  const said = (commands: readonly Command[], place?: SheetPlace, singleKeys = true) =>
    Object.fromEntries(
      shortcutSections(commands, singleKeys, place)
        .flatMap((section) => section.rows)
        .filter((row) => row.when !== undefined)
        .map((row) => [row.key, row.when]),
    )

  it('says it in AI factory for each key that is on two rows, in the words of the command’s own condition', () => {
    expect(said(SHARED, BUILD)).toEqual({
      'run.stepForward': { PageDown: 'with nothing selected' },
      'arrange.liftDown': { PageDown: 'with a selected shape' },
      'edit.text': { 'Shift+Enter': 'with one thing selected', F2: 'with one thing selected' },
      'layer.rename': { 'Shift+Enter': 'with nothing selected', F2: 'with nothing selected' },
      'family:edit.nudge': { '← → ↑ ↓': 'with a selected shape' },
    })
    // Only for the key that is shared: Next step's own key has no words after it; both chords of the rename have.
    const rows = shortcutSections(SHARED, true, BUILD).flatMap((section) => section.rows)
    expect(rows.find((row) => row.key === 'run.stepForward')?.chords).toEqual(["'", 'PageDown'])
    expect(rows.find((row) => row.key === 'edit.text')?.chords).toEqual(['Shift+Enter', 'F2'])
    // The row whose own words say it has none: its title is the one that pans "(with no shape selected)".
    expect(rows.find((row) => row.key === 'family:view.pan')).toMatchObject({ title: 'Pan the view (with no shape selected)', chords: ['← → ↑ ↓'] })
    expect(rows.find((row) => row.key === 'family:view.pan')?.when).toBeUndefined()
    expect(ANSWERS_WHEN['family:view.pan']).toBeUndefined()
  })

  it('says it only where the key does stand on another row', () => {
    // Without "Lower" the Page Down of Next step is nobody else's.
    const alone = SHARED.filter((command) => command.id !== 'arrange.liftDown')
    expect(said(alone, BUILD)['run.stepForward']).toBeUndefined()
    expect(Object.keys(said(alone, BUILD)).sort()).toEqual(['edit.text', 'family:edit.nudge', 'layer.rename'])
    // Without the pan, the arrows are the nudge's alone.
    expect(said(SHARED.filter((command) => !command.id.startsWith('view.pan.')), BUILD)['family:edit.nudge']).toBeUndefined()
  })

  it('keeps the words while single-key shortcuts are off: these are named keys, which still work', () => {
    expect(said(SHARED, BUILD, false)).toEqual(said(SHARED, BUILD))
    const rows = shortcutSections(SHARED, false, BUILD).flatMap((section) => section.rows)
    expect(rows.find((row) => row.key === 'run.stepForward')).toMatchObject({ chords: ['PageDown'], when: { PageDown: 'with nothing selected' } })
  })

  it('says nothing of the kind in Basic, whose sheet is as it was, nor when it is not told where it is read', () => {
    expect(said(SHARED, { appMode: 'basic', factoryView: 'build' })).toEqual({})
    expect(said(SHARED)).toEqual({})
    // In Basic "Lower" has Page Down to itself: the step's twin does not run there.
    const basic = shortcutSections(SHARED, true, { appMode: 'basic', factoryView: 'build' }).flatMap((section) => section.rows)
    expect(basic.filter((row) => row.chords.includes('PageDown')).map((row) => row.key)).toEqual(['arrange.liftDown'])
  })

  it('has words that read on after a key: a few, in lower case, with no full stop', () => {
    for (const [row, entry] of Object.entries(ANSWERS_WHEN)) {
      for (const [chord, words] of Object.entries(entry)) {
        expect(words, `${row} ${chord}`).toMatch(/^with [a-z ]+[a-z]$/)
        expect(words.split(' ').length, `${row} ${chord}`).toBeLessThanOrEqual(6)
      }
    }
  })

  it('finds such a row by those words', () => {
    const sections = shortcutSections(SHARED, true, BUILD)
    const keys = (query: string) => filterSections(sections, query).flatMap((section) => section.rows.map((row) => row.key))
    expect(keys('nothing selected').sort()).toEqual(['layer.rename', 'run.stepForward'])
    expect(keys('one thing selected')).toEqual(['edit.text'])
    // A row found by its key keeps its words.
    const onF2 = filterSections(sections, 'f2')[0]
    expect(onF2.title).toBe('The F2 key')
    expect(onF2.rows.map((row) => [row.key, row.when?.F2])).toEqual([
      ['edit.text', 'with one thing selected'],
      ['layer.rename', 'with nothing selected'],
    ])
  })
})

describe('sheetBlocks', () => {
  const row = (key: string, under?: string) => ({ key, title: key, chords: ['V'], search: '', caps: [['v']], ...(under ? { under } : {}) })

  it('keeps rows that follow each other under one caption together, and the rest as they come', () => {
    const blocks = sheetBlocks([row('a'), row('b'), row('c', 'One'), row('d', 'One'), row('e'), row('f', 'Two'), row('g', 'One')])
    expect(blocks.map((block) => [block.under, block.rows.map((one) => one.key)])).toEqual([
      [undefined, ['a', 'b']],
      ['One', ['c', 'd']],
      [undefined, ['e']],
      ['Two', ['f']],
      ['One', ['g']],
    ])
    expect(sheetBlocks([])).toEqual([])
  })
})

describe('familyChords', () => {
  it('lists the keys behind shared modifiers', () => {
    expect(familyChords(['Shift+Mod+ArrowLeft', 'Shift+Mod+ArrowRight'])).toEqual(['Shift+Mod+← →'])
    expect(familyChords(['Alt+Mod+ArrowUp', 'Alt+Mod+ArrowDown'])).toEqual(['Alt+Mod+↑ ↓'])
    expect(familyChords(['Alt+=', 'Alt+-'])).toEqual(['Alt+= -'])
  })

  it('writes a run of digits as a range', () => {
    expect(familyChords(['Alt+1', 'Alt+2', 'Alt+3', 'Alt+4'])).toEqual(['Alt+1 – 4'])
  })

  it('keeps the chords apart when the modifiers differ', () => {
    expect(familyChords(['Mod+ArrowUp', 'Alt+ArrowDown'])).toEqual(['Mod+ArrowUp', 'Alt+ArrowDown'])
    expect(familyChords(['V'])).toEqual(['V'])
  })
})

describe('filtering', () => {
  const sections = shortcutSections([...COMMANDS, ...MORE])
  const titles = (query: string) => filterSections(sections, query).flatMap((s) => s.rows.map((r) => r.title))

  it('keeps everything for an empty filter', () => {
    expect(filterSections(sections, '  ')).toEqual(sections)
  })

  it('finds rows by title, by group and by the titles of the commands in a family', () => {
    expect(titles('undo')).toEqual(['Undo'])
    expect(titles('tools')).toEqual(['Select tool'])
    expect(titles('nudge left')).toEqual(['Nudge the selection one step'])
  })

  it('finds rows by the words the palette knows them by: keywords and hints', () => {
    expect(titles('revert')).toEqual(['Undo'])
    expect(titles('hide')).toEqual(['Show or hide the layer'])
    expect(titles('eye')).toEqual(['Show or hide the layer'])
    // Only where a word starts: letters inside a keyword are a coincidence.
    expect(titles('ever')).toEqual([])
  })

  it('names a switch for both of its ways', () => {
    expect(titles('show')).toEqual(['Show or hide the layer'])
    expect(titles('show layer')).toEqual(['Show or hide the layer'])
  })

  it('finds a key by the character on its cap, punctuation included, in a section of its own that leads', () => {
    const found = filterSections(sections, ']')
    expect(found.map((s) => s.title)).toEqual(['The ] key'])
    // The plainest chord first.
    expect(found[0].rows.map((r) => r.title)).toEqual(['Go to the layer above', 'Move selection to the layer above'])
    expect(titles('/')).toEqual(['Keyboard shortcuts'])
    // "?" is how Shift and / is typed, and the row's keys are not found by letters at all.
    expect(titles('zzz ]')).toEqual([])
  })

  it('puts the shortcuts on a letter key ahead of the rows that only have a word starting with it', () => {
    const found = filterSections(sections, 'l')
    expect(found[0]).toMatchObject({ title: 'The L key' })
    expect(found[0].rows.map((r) => r.title)).toEqual(['Add layer above', 'Lock or unlock the selection'])
    // No row is listed twice: the ones on the key are not repeated under their group.
    const all = found.flatMap((s) => s.rows.map((r) => r.key))
    expect(new Set(all).size).toBe(all.length)
    expect(titles('l')).toContain('Go to the layer above')
    expect(titles('l').slice(0, 2)).toEqual(['Add layer above', 'Lock or unlock the selection'])
  })

  it('finds the members of a family by their own keys', () => {
    expect(filterSections(sections, '←')[0].rows.map((r) => r.title)).toEqual(['Nudge the selection one step'])
  })

  it('finds rows by their keys', () => {
    // The same five on every keyboard; the order they come in is the keyboard's (see the last tests of this file).
    expect(titles('shift').sort()).toEqual(['Keyboard shortcuts', 'Lock or unlock the selection', 'Move selection to the layer above', 'Redo', 'Show or hide the layer'])
    expect(titles('arrow')).toEqual(['Nudge the selection one step'])
    expect(titles('cmd z')).toEqual(['Undo', 'Redo'])
  })

  it('drops sections that have no match', () => {
    expect(filterSections(sections, 'undo').map((s) => s.title)).toEqual(['Edit'])
    expect(filterSections(sections, 'zzzz')).toEqual([])
  })
})

describe('the pointer map', () => {
  it('says what a double press on a shape or connector opens in the words of the interface in use: as it is written in the classic UI, and in the simple UI as its rewording in use says it, read each time the row is drawn', () => {
    const opens = (): string => POINTER_MAP.find((row) => row.input === 'Double-click a shape or connector')!.result
    try {
      expect(opens()).toBe('Opens its options.')
      layRewording((sentence) => sentence.replace('options', 'name in place'))
      expect(opens(), 'the classic UI, a rewording laid').toBe('Opens its options.')
      startShell('lean')
      expect(opens(), 'the simple UI').toBe('Opens its name in place.')
    } finally {
      startShell('full')
      layRewording(null)
    }
  })

  it('covers the pointer gestures of ARCHITECTURE.md section 4.4', () => {
    expect(POINTER_MAP.length).toBeGreaterThanOrEqual(17)
    for (const row of POINTER_MAP) {
      expect(row.input).not.toMatch(/\.$/)
      expect(row.result).toMatch(/\.$/)
    }
  })

  it('says the drag that makes a loop right after the row of the dots, with the key as this keyboard has it, and is found by the word loop and by the key', () => {
    const inputs = POINTER_MAP.map((row) => row.input)
    const made = POINTER_MAP[inputs.indexOf('Hover a shape, then drag one of its dots') + 1]
    expect(made.input).toMatch(/^(Cmd|Ctrl) \+ drag one of a shape’s dots$/)
    expect(made.result).toMatch(
      /^Makes a loop from the first shape out to the shape you drop on and back\. Dropped on empty space, adds a shape like the first there with the loop to it\. In the 2D view, rest on the shape and the shapes under the new loop move aside; hold (Alt|Option) as you let go to keep them where they are\.$/,
    )
    const found = (query: string) => filterPointerMap(POINTER_MAP, query).map((row) => row.input)
    for (const words of ['loop', 'out back', 'Cmd', 'Ctrl', 'Alt', 'Option', 'aside']) expect(found(words), words).toContain(made.input)
  })

  it('says on the row of the Connector tool that with the key held the drag makes a loop, and finds the row by that word and by either name of the key', () => {
    const tool = POINTER_MAP.find((row) => row.input === 'Connector tool')
    expect(tool?.result).toMatch(/^Drag from one shape to another, or click one and then the other\. With (Cmd|Ctrl) held, the drag makes a loop\.$/)
    const found = (query: string) => filterPointerMap(POINTER_MAP, query).map((row) => row.input)
    for (const words of ['loop', 'Cmd', 'Ctrl', 'command', 'control']) expect(found(words), words).toContain('Connector tool')
  })

  it('names the gestures that select with a box, pan and orbit by the person’s table: with the defaults, Mod + drag, a plain drag and a right drag', () => {
    const rows = Object.fromEntries(POINTER_MAP.map((row) => [row.result, row.input]))
    expect(rows['Selects everything the box touches. Shift adds to the selection.']).toMatch(/^(Cmd|Ctrl)-drag on empty space$/)
    expect(rows['Pans the view.']).toBe('Drag on empty space')
    expect(rows['Orbits the 3D view. Pans the 2D view.']).toBe('Right-drag, Alt-drag, middle-drag, or Shift and right-drag')
  })

  it('says that the mouse’s own back and forward buttons go between the places visited, right after the wheel, and is found by the words a person has for them', () => {
    const back = 'The mouse’s back button'
    const forward = 'The mouse’s forward button'
    const rows = Object.fromEntries(POINTER_MAP.map((row) => [row.input, row.result]))
    expect(rows[back]).toBe('Goes back to the place you visited before this one, and stays in the app.')
    expect(rows[forward]).toBe('Goes forward again to the place you went back from.')
    const inputs = POINTER_MAP.map((row) => row.input)
    expect(inputs.slice(inputs.indexOf('Scroll or pinch') + 1, inputs.indexOf('Scroll or pinch') + 3)).toEqual([back, forward])
    const found = (query: string) => filterPointerMap(POINTER_MAP, query).map((row) => row.input)
    for (const words of ['back button', 'side button', 'visited', 'history']) expect(found(words), words).toContain(back)
    expect(found('forward button')).toContain(forward)
  })

  it('says how to explode a shape, tick several layers and pick a layer on the stage', () => {
    const inputs = POINTER_MAP.map((row) => row.input)
    expect(inputs.filter((input) => /^(Cmd|Ctrl) \+ double-click a shape$/.test(input))).toHaveLength(1)
    expect(inputs.filter((input) => /^(Cmd|Ctrl) \+ click a layer in the layers panel$/.test(input))).toHaveLength(1)
    expect(inputs).toContain('Click the name tab of a layer on the stage')
    // No two rows may read the same: the sheet keys its rows by what the hand does.
    expect(new Set(inputs).size).toBe(inputs.length)
  })

  it('finds those rows by either name of the key, and by what they are for', () => {
    const found = (query: string) => filterPointerMap(POINTER_MAP, query).map((row) => row.result.split('.')[0])
    // The box's own row names the key in what the hand does (the person's table of gestures), as this platform says it.
    const theBox = 'Selects everything the box touches'
    for (const key of ['cmd', 'ctrl', 'command', 'control']) {
      expect(found(key).filter((row) => row !== theBox), key).toEqual(['Opens the diagram inside it, starting an empty one the first time', 'Makes a loop from the first shape out to the shape you drop on and back', 'Drag from one shape to another, or click one and then the other', 'Ticks it, or unticks it'])
    }
    expect([...found('cmd'), ...found('ctrl')]).toContain(theBox)
    // The words of the menus ("Open the diagram inside"), and the owner's word for it.
    expect(found('diagram inside')).toEqual(['Opens the diagram inside it, starting an empty one the first time'])
    expect(found('explode')).toEqual(['Opens the diagram inside it, starting an empty one the first time'])
    // Ticking layers in the layers panel, by the words people look for it with.
    for (const words of ['tick', 'checkbox', 'several layers', 'merge']) expect(found(words), words).toEqual(['Ticks it, or unticks it'])
    // "Show only" is said of the ticked layers and of a layer that is held; a name tab is clicked and is held.
    const held = 'Shows only that layer and the layers beneath it for as long as it is held'
    expect(found('show only')).toEqual(['Ticks it, or unticks it', held])
    expect(found('name tab')).toEqual(['Makes it the active layer', held])
    expect(found('active layer')).toContain('Makes it the active layer')
  })

  it('says how the pointer carries a shape to another layer in the 3D view, after the plain drag of a shape', () => {
    const carry = 'Shift + drag a shape up or down, in the 3D view'
    const rows = Object.fromEntries(POINTER_MAP.map((row) => [row.input, row.result]))
    expect(rows[carry]).toBe('Moves it to the layer above or below. Past the top or the bottom layer a new layer is made when you let go.')
    const inputs = POINTER_MAP.map((row) => row.input)
    expect(inputs[inputs.indexOf('Drag a shape') + 1]).toBe(carry)
    // Found by the words a person has for it, the layer first.
    const found = (query: string) => filterPointerMap(POINTER_MAP, query).map((row) => row.input)
    for (const words of ['layer', 'another layer', 'new layer', 'shift drag', 'storey']) expect(found(words), words).toContain(carry)
  })

  it('says what the mouse’s two buttons do while presenting, right after the plain right click, and is found by “present” and “right click”; Space, which plays there as everywhere, has no row of its own', () => {
    const next = 'Right-click, while presenting'
    const nothing = 'Click or drag, while presenting'
    const rows = Object.fromEntries(POINTER_MAP.map((row) => [row.input, row.result]))
    expect(rows[next]).toBe('Goes to the next slide. The menu comes back when presenting ends.')
    expect(rows[nothing]).toBe('Changes nothing in the drawing.')
    const inputs = POINTER_MAP.map((row) => row.input)
    expect(inputs.slice(inputs.indexOf('Right-click') + 1, inputs.indexOf('Right-click') + 3)).toEqual([next, nothing])
    expect(inputs.filter((input) => input.startsWith('Space'))).toEqual([])
    const found = (query: string) => filterPointerMap(POINTER_MAP, query).map((row) => row.input)
    for (const words of ['present', 'presenting', 'slideshow']) expect(found(words), words).toEqual([next, nothing])
    for (const words of ['right click', 'right-click', 'next slide']) expect(found(words), words).toContain(next)
  })

  it('says what a click with the key held does on a layer since the layers panel has ticks: it ticks, and no longer adds to the focus', () => {
    const row = POINTER_MAP.find((one) => /click a layer in the layers panel$/.test(one.input))
    expect(row?.result).toBe('Ticks it, or unticks it. Shift-click ticks every layer from the one ticked last to this one. The ticked layers can be focused on, hidden, locked or merged.')
    // No row of the map still says that a click puts a layer in focus; "focus" finds the one row that says what the ticked layers are for.
    expect(POINTER_MAP.filter((one) => /in focus|not in focus/.test(one.result))).toEqual([])
    expect(filterPointerMap(POINTER_MAP, 'focus')).toEqual([row])
  })

  it('says what pressing and holding a layer does, and how that view is kept', () => {
    const row = POINTER_MAP.find((one) => /^Press and hold a layer/.test(one.input))
    expect(row?.input).toBe('Press and hold a layer’s name tab, or its row in the layers panel')
    expect(row?.result).toBe('Shows only that layer and the layers beneath it for as long as it is held. Let go on the pin to keep it; Esc shows every layer again.')
    const found = (query: string) => filterPointerMap(POINTER_MAP, query).map((one) => one.input)
    for (const words of ['hold', 'press and hold', 'pin', 'beneath', 'peek', 'long press', 'layers beneath']) expect(found(words), words).toContain(row?.input)
    expect(found('press and hold')).toEqual([row?.input])
    expect(found('peek')).toEqual([row?.input])
  })

  it('says what zooming down through the layers does, with the reveal and without', () => {
    const found = (query: string) => filterPointerMap(POINTER_MAP, query).map((row) => row.input)
    const row = 'Zoom in from above, in the 3D view'
    for (const words of ['dive', 'ghost', 'fog of war', 'lower layers', 'appears']) expect(found(words), words).toContain(row)
    expect(found('reveal')).toEqual([row])
    // It names the switch by the words the layers panel and the palette use for it.
    expect(POINTER_MAP.find((r) => r.input === row)?.result).toContain('“Reveal lower layers as you zoom in”')
  })

  it('says that an SVG picture becomes a shape, apart from other pictures', () => {
    const found = (query: string) => filterPointerMap(POINTER_MAP, query).map((row) => row.input)
    expect(found('svg')).toEqual(['Drop or paste an SVG picture'])
    expect(found('artwork')).toEqual(['Drop or paste an SVG picture'])
    expect(found('paste')).toEqual(['Drop or paste an image', 'Drop or paste an SVG picture'])
  })

  it('says which handle of a selected shape changes its height in 3D, apart from the arrow that lifts, and is found by “height” and “taller”', () => {
    const handles = 'Drag a handle of the selected shape'
    const rows = Object.fromEntries(POINTER_MAP.map((row) => [row.input, row.result]))
    expect(rows[handles]).toBe(
      'Corners and sides resize it, the round knob at its corner rotates it, and in 3D the handle with the two arrowheads makes it taller or shorter and the upright arrow lifts it off its layer.',
    )
    const found = (query: string) => filterPointerMap(POINTER_MAP, query).map((row) => row.input)
    for (const words of ['height', 'taller', 'shorter', 'tall', 'lift', 'rotate', 'resize']) expect(found(words), words).toContain(handles)
  })

  it('says what the pointer does with a connector in hand: its line, its end, a bend point', () => {
    const rows = Object.fromEntries(POINTER_MAP.map((row) => [row.input, row.result]))
    expect(rows['Drag a connector’s line']).toBe('Bends it there. A right-angled connector’s leg slides.')
    expect(rows['Drag the end of a connector']).toBe('Moves it to another shape, or along the side it is on.')
    expect(rows['Double-click a bend point']).toBe('Removes it. So does Delete while it is in hand.')
    // They stand together, after the two ways of drawing a connector.
    const inputs = POINTER_MAP.map((row) => row.input)
    const at = inputs.indexOf('Connector tool')
    expect(inputs.slice(at + 1, at + 4)).toEqual(['Drag a connector’s line', 'Drag the end of a connector', 'Double-click a bend point'])
    // Found by the words people have for a bend point, and by the apostrophe a keyboard types.
    const found = (query: string) => filterPointerMap(POINTER_MAP, query).map((row) => row.input)
    expect(found('bend')).toEqual(['Drag a connector’s line', 'Double-click a bend point'])
    expect(found('waypoint')).toEqual(['Drag a connector’s line', 'Double-click a bend point'])
    expect(found("connector's")).toContain('Drag a connector’s line')
    expect(found('reconnect')).toEqual(['Drag the end of a connector'])
  })

  it('says what the pointer does with a plate at the rim of a diagram inside a shape', () => {
    const rows = Object.fromEntries(POINTER_MAP.map((row) => [row.input, row.result]))
    expect(rows['Inside a shape, drag a plate at the rim']).toBe('Says which shape its connector goes in at, or comes out of. A click on the plate opens the list.')
    // It follows the connectors' three rows, and is found by "rim" and by what it says.
    const inputs = POINTER_MAP.map((row) => row.input)
    expect(inputs[inputs.indexOf('Double-click a bend point') + 1]).toBe('Inside a shape, drag a plate at the rim')
    const found = (query: string) => filterPointerMap(POINTER_MAP, query).map((row) => row.input)
    expect(found('rim')).toContain('Inside a shape, drag a plate at the rim')
    expect(found('goes in at')).toEqual(['Inside a shape, drag a plate at the rim'])
  })

  it('the mouse part of the sheet says Option-drag on a Mac and Alt-drag elsewhere, and is found by either name on both', async () => {
    try {
      for (const [platform, alt, mod] of [['MacIntel', 'Option', 'Cmd'], ['Linux x86_64', 'Alt', 'Ctrl']] as const) {
        vi.resetModules()
        vi.stubGlobal('navigator', { platform, userAgent: '' })
        const model = await import('./model')
        const said = (rows: readonly { input: string; result: string }[]) => rows.map((row) => `${row.input}: ${row.result}`)
        const held = said(model.POINTER_MAP).filter((row) => /\b(?:Alt|Option)\b/.test(row))
        expect(held, platform).toEqual([
          `Drag a shape: Moves it with the rest of the selection, snapping to the grid and to other shapes. ${alt}-drag duplicates, Shift keeps to one axis. A zone carries the shapes inside it.`,
          `${mod} + drag one of a shape’s dots: Makes a loop from the first shape out to the shape you drop on and back. Dropped on empty space, adds a shape like the first there with the loop to it. In the 2D view, rest on the shape and the shapes under the new loop move aside; hold ${alt} as you let go to keep them where they are.`,
          `Right-drag, ${alt}-drag, middle-drag, or Shift and right-drag: Orbits the 3D view. Pans the 2D view.`,
          `Drop or paste an SVG picture: Makes a shape of the picture, which stands up as a layered relief in 3D. Hold ${alt} as you drop it to keep it a flat picture.`,
        ])
        for (const name of ['alt', 'option']) expect(said(model.filterPointerMap(model.POINTER_MAP, name)), `${platform}, ${name}`).toEqual(expect.arrayContaining(held))
      }
    } finally {
      vi.unstubAllGlobals()
      vi.resetModules()
    }
  })

  it('filters by what the hand does and by what happens', () => {
    // A shape, empty space, a shape with Mod held, a bend point.
    expect(filterPointerMap(POINTER_MAP, 'double-click')).toHaveLength(4)
    expect(filterPointerMap(POINTER_MAP, 'orbit').map((r) => r.input)).toEqual(['Right-drag, Alt-drag, middle-drag, or Shift and right-drag'])
    expect(filterPointerMap(POINTER_MAP, '')).toHaveLength(POINTER_MAP.length)
  })

  it('finds the gesture that turns the 3D view by the words a person has for it, whichever gesture it is', () => {
    const found = (query: string) => filterPointerMap(POINTER_MAP, query).map((row) => row.input)
    const turnsByDefault = 'Right-drag, Alt-drag, middle-drag, or Shift and right-drag'
    for (const word of ['rotate', 'Rotate', 'turn', 'spin', 'orbit']) expect(found(word), word).toContain(turnsByDefault)
    // "rotate" is a shape's knob too, and that row stays found; "turn" and "spin" are this row's alone.
    expect(found('rotate')).toContain('Drag a handle of the selected shape')
    expect(found('turn')).toEqual([turnsByDefault])
    expect(found('spin')).toEqual([turnsByDefault])
    chooseGesture('orbit', 'drag')
    try {
      const [row] = found('turn')
      expect(found('rotate')).toContain(row)
      expect(row).not.toBe(turnsByDefault)
      expect(row).toMatch(/^Drag on empty space, /)
    } finally {
      resetGestures()
    }
  })

  it('says the person’s table as it stands when the sheet is drawn: a choice made in Settings shows with no reload', () => {
    const pans = () => POINTER_MAP.find((row) => row.result === 'Pans the view.')?.input
    expect(pans()).toBe('Drag on empty space')
    chooseGesture('box', 'drag')
    try {
      expect(pans()).toBe('Ctrl-drag on empty space')
      // A row that the filter found before the choice says the new gesture too: it is read as it is drawn.
      expect(filterPointerMap(POINTER_MAP, 'pans the view').map((row) => row.input)).toContain('Ctrl-drag on empty space')
    } finally {
      resetGestures()
    }
    expect(pans()).toBe('Drag on empty space')
  })

  it('says how the view zooms by the choice of scrolling as it stands when the sheet is drawn', () => {
    const zoomRow = () => POINTER_MAP.filter((row) => row.result.startsWith('Zooms about the pointer.')).map((row) => [row.input, row.result])
    expect(zoomRow()).toEqual([['Scroll or pinch', 'Zooms about the pointer.']])
    try {
      chooseScroll('pan')
      expect(zoomRow()).toEqual([[expect.stringMatching(/^Pinch or (Cmd|Ctrl) \+ scroll$/), 'Zooms about the pointer. Scrolling alone pans.']])
      chooseScroll('byDevice')
      expect(zoomRow()).toEqual([['Mouse wheel or pinch', 'Zooms about the pointer. Two fingers on a track pad pan.']])
    } finally {
      resetScroll()
    }
    expect(zoomRow()).toEqual([['Scroll or pinch', 'Zooms about the pointer.']])
  })

  it('finds the row that zooms by the words a person has for a wheel and for two fingers', () => {
    const found = (query: string) => filterPointerMap(POINTER_MAP, query).map((row) => row.input)
    for (const words of ['scroll', 'wheel', 'two fingers', 'magic mouse']) expect(found(words), words).toContain('Scroll or pinch')
  })

  it('says that Shift and a scroll pan under every choice, among the rows that pan', () => {
    const rows = POINTER_MAP.map((row) => [row.input, row.result])
    const at = rows.findIndex(([input]) => input === 'Shift + scroll')
    expect(rows[at]).toEqual(['Shift + scroll', 'Pans the view; a mouse wheel pans sideways.'])
    // After the drag that pans: a person who filters the sheet by "pans the view" meets the drag first.
    expect(rows[at - 1]?.[1]).toBe('Pans the view.')
  })
})

describe('the filter, by the name of a key that is held, on either keyboard', () => {
  /*
   * A key that is held is printed as the platform has it (`chordTokens`): ⇧ and ⌘ on a Mac, Shift and Ctrl
   * elsewhere. So "shift" is a key as printed on the one and only a word on the other. The same rows are found
   * on both; where it is a key they lead the sheet in a section of their own, the plainest chord first, and
   * where it is a word they stay under their groups. The registry reads the platform once, when it loads, so
   * each keyboard gets the modules afresh: this file's other tests run on the keyboard of the machine.
   */
  async function sheetOn(platform: string): Promise<(query: string) => Array<[string, string[]]>> {
    vi.resetModules()
    vi.stubGlobal('navigator', { platform, userAgent: '' })
    const [meta, model] = await Promise.all([import('../meta'), import('./model')])
    const sections = model.shortcutSections(meta.splitDefs([...COMMAND_DEFS, ...MORE_DEFS]))
    return (query) => model.filterSections(sections, query).map((section) => [section.title, section.rows.map((row) => row.title)])
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  const HELD = ['Move selection to the layer above', 'Show or hide the layer', 'Keyboard shortcuts', 'Redo', 'Lock or unlock the selection']

  it('on a Mac "shift" is a word: the rows with ⇧ stay under their groups, and ⇧ itself is the key', async () => {
    const found = await sheetOn('MacIntel')
    expect(found('shift')).toEqual([
      ['Edit', ['Redo', 'Lock or unlock the selection']],
      ['Layers', ['Move selection to the layer above', 'Show or hide the layer']],
      ['Help', ['Keyboard shortcuts']],
    ])
    // The plainest chord first: ⇧ and one key before ⇧ ⌘ and one key.
    expect(found('⇧')).toEqual([['The ⇧ key', HELD]])
    expect(found('⌘')).toEqual([['The ⌘ key', ['Undo', 'Redo', 'Lock or unlock the selection']]])
    // Its names are words there, whichever is typed.
    for (const name of ['cmd', 'command', 'ctrl']) expect(found(name), name).toEqual([['Edit', ['Undo', 'Redo', 'Lock or unlock the selection']]])
  })

  it('elsewhere "shift" and "ctrl" are what the caps say: those rows lead, the plainest chord first', async () => {
    const found = await sheetOn('Linux x86_64')
    expect(found('shift')).toEqual([['The Shift key', HELD]])
    expect(found('Shift')).toEqual([['The Shift key', HELD]])
    // Redo is on Ctrl and one key too (Ctrl Y), so it stands before Lock, which needs Shift as well.
    expect(found('ctrl')).toEqual([['The Ctrl key', ['Undo', 'Redo', 'Lock or unlock the selection']]])
    // The Mac's name for the key is a word here, and finds the same rows under their group.
    for (const name of ['cmd', 'command']) expect(found(name), name).toEqual([['Edit', ['Undo', 'Redo', 'Lock or unlock the selection']]])
    expect(found('⇧')).toEqual([])
  })

  it('finds the same rows by a held key’s name with a letter, and by a key that is the same on every keyboard', async () => {
    for (const platform of ['MacIntel', 'Linux x86_64', 'Win32']) {
      const found = await sheetOn(platform)
      expect(found('cmd z'), platform).toEqual([['Edit', ['Undo', 'Redo']]])
      expect(found('control z'), platform).toEqual([['Edit', ['Undo', 'Redo']]])
      expect(found(']'), platform).toEqual([['The ] key', ['Go to the layer above', 'Move selection to the layer above']]])
    }
  })
})

describe('the sheet where a typed letter starts the name of a shape', () => {
  const run = () => {}
  const commands: Command[] = splitDefs([
    { id: 't.sheet.chat', title: 'Chat', group: 'Help', keys: ['J', 'Mod+J'], run },
    { id: 't.sheet.select', title: 'Select tool', group: 'Help', keys: ['V'], run },
    { id: 't.sheet.three', title: 'Three dimensions', group: 'Help', keys: ['3'], run },
    { id: 't.sheet.lock', title: 'Lock', group: 'Help', keys: ['Shift+L'], run },
  ])
  const rows = (singleKeys = true) => Object.fromEntries(shortcutSections(commands, singleKeys).flatMap((s) => s.rows.map((r) => [r.title, r.chords])))
  const EVERY_KEY = { Chat: ['J', 'Mod+J'], 'Select tool': ['V'], 'Three dimensions': ['3'], Lock: ['Shift+L'] }
  const NO_LETTER = { Chat: ['Mod+J'], 'Three dimensions': ['3'], Lock: ['Shift+L'] }

  it('lists no single letter there: a command keeps its other keys, one with no other key has no row, a digit and Shift with a letter stay; where a letter runs its command, and in the advanced UI, every key is listed', () => {
    try {
      startShell('lean')
      const met = atEveryPlace((letterDoes, where) => {
        expect(rows(), where).toEqual(letterDoes === 'shortcut' ? EVERY_KEY : NO_LETTER)
        expect(rows(false), `handed single keys off: ${where}`).toEqual({ Chat: ['Mod+J'] })
      })
      expect(new Set(met)).toEqual(new Set(['name', 'find', 'shortcut']))
      startShell('full')
      atEveryPlace((_, where) => expect(rows(), where).toEqual(EVERY_KEY))
    } finally {
      startShell('full')
    }
  })
})
