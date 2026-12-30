import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, registerShapeTheme, shapeThemes } from '../../art'
import type { ShapeTheme } from '../../art'
import { atEveryPlace } from '../../commands/letterPlacesTestkit'
import { BRAND_LOGO_COMMAND } from '../../commands/defs/brandWords'
import { MOTION_HELD_COMMAND } from '../../commands/defs/motionHeldWords'
import { setSingleKeysEnabled } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { NO_LOAD_TO_PLAY, PLAY_ALL_TITLE } from '../../factory/words/loadTitles'
import type { MenuActionItem, MenuItem } from '../kit'
import { GRID_STYLES } from '../../model/choices'
import { BACKGROUNDS, CONCEPT_GROUPS, CONCEPTS, createDocument } from '../../model/defaults'
import type { ArchDocument, CameraPose } from '../../model/types'
import { NEXT_TITLE } from '../../runDebug/words'
import { startShell } from '../../store/shellChoice'
import { FACTORY_LENSES, FACTORY_VIEWS } from '../../store/uiStore'
import { COMPARE_AS_DRAWN_TITLE, DOCK_TITLE, FOLLOW_TITLE, RUN_AGAIN_TITLE, SHAPES_SHOW, WAITS_TITLE } from '../factory/shellWords'
import { FACTORY_VIEW_INFO } from '../factory/views'
import { GRID_COLOUR_COMMAND, GRID_STYLE, GRID_STYLE_NAMES, gridStyleCommand } from '../canvas/gridStyleSaid'
import { LANES_BACK_ID, LANES_TEAM_ID } from '../lanes/ids'
import { SET_TEAM_ID } from '../teams/ids'
import { toMenuItems } from './menuItems'
import { commandIdsIn, menusOnBar, resolveMenu } from './menuModel'
import type { CommandLookup, CommandRow, FactoryPlace, MenuContext, MenuRow, SubmenuRow } from './menuModel'
import { FACTORY_MENUS, FROM_A_FILE, MENUS, menusFor, PHASES_MENU, staticCommandIds, STEPPING_MENU, VIEWS_MENU } from './menuSpec'
import type { CommandEntry, MenuEntry, MenuSpec } from './menuSpec'

const POSE: CameraPose = { position: [0, 100, 100], target: [0, 0, 0], projection: 'perspective', zoom: 1 }

function command(id: string, extra: Partial<Command> = {}): Command {
  return { id, title: `Title of ${id}`, group: 'Edit', run: () => {}, ...extra }
}

function lookupOf(commands: Command[]): CommandLookup {
  const byId = new Map(commands.map((c) => [c.id, c]))
  return { get: (id) => byId.get(id), all: () => [...byId.values()] }
}

function context(commands: Command[] = [], doc: ArchDocument = createDocument()): MenuContext {
  return { lookup: lookupOf(commands), doc, viewMode: '2d' }
}

function menu(id: string): MenuEntry[] {
  const spec = MENUS.find((m) => m.id === id)
  if (!spec) throw new Error(`No menu ${id}`)
  return spec.entries
}

function findCommand(rows: MenuRow[], id: string): CommandRow {
  for (const row of rows) {
    if (row.type === 'command' && row.id === id) return row
    if (row.type === 'submenu') {
      try {
        return findCommand(row.rows, id)
      } catch {
        /* keep looking in the other submenus */
      }
    }
  }
  throw new Error(`No row for ${id}`)
}

function findSubmenu(rows: MenuRow[], title: string): SubmenuRow {
  const row = rows.find((r): r is SubmenuRow => r.type === 'submenu' && r.title === title)
  if (!row) throw new Error(`No submenu ${title}`)
  return row
}

/** Separators may only sit between two other rows. */
function expectTidy(rows: MenuRow[]): void {
  expect(rows[0]?.type).not.toBe('separator')
  expect(rows[rows.length - 1]?.type).not.toBe('separator')
  rows.forEach((row, i) => {
    if (row.type === 'separator') expect(rows[i + 1]?.type).not.toBe('separator')
    if (row.type === 'submenu') expectTidy(row.rows)
  })
}

describe('menu spec', () => {
  it('has the nine menus in menu-bar order', () => {
    expect(MENUS.map((m) => m.label)).toEqual(['File', 'Edit', 'Insert', 'Arrange', 'Layers', 'View', 'Flow', 'Agent', 'Help'])
  })

  it('names only ids that follow the documented namespaces', () => {
    const namespaces = new Set(staticCommandIds().map((id) => id.split('.')[0]))
    for (const ns of namespaces) {
      // `factory`: the two interfaces, which View > Interface offers in Basic too (it is the way back).
      // `run`: "Open a recorded run…" in File (docs/traces.md), a row of AI factory alone: Basic never shows it.
      expect(['file', 'edit', 'select', 'tool', 'insert', 'arrange', 'style', 'edge', 'layer', 'view', 'theme', 'diagram', 'flow', 'agent', 'help', 'factory', 'run', 'extend', 'stage', 'shape', 'debug', 'visited', 'suggest', 'tabs', 'flags', 'startEnd', 'settings', 'voice', 'phase', 'notation']).toContain(ns)
    }
    expect(staticCommandIds().filter((id) => id.startsWith('run.'))).toEqual(['run.open'])
    // `extend`: "Extensions" in File, a row that waits for its command.
    expect(staticCommandIds().filter((id) => id.startsWith('extend.'))).toEqual(['extend.manage'])
    // `stage`: "Open the right-click menu" in View > Canvas, the one row that says the canvas has a menu of its own.
    expect(staticCommandIds().filter((id) => id.startsWith('stage.'))).toEqual(['stage.menu'])
    // `notation`: the four rows of View > Notation, in both interfaces.
    expect(staticCommandIds().filter((id) => id.startsWith('notation.'))).toEqual(['notation.c4', 'notation.threat', 'notation.plain', 'notation.none'])
    // `phase`: the way to a drawing’s first phases and the five rows of the phases’ window and of what stays of it, under "Phases" in Flow: a drawing has phases in both interfaces.
    expect(staticCommandIds().filter((id) => id.startsWith('phase.'))).toEqual(['phase.start', 'phase.window', 'phase.windowHide', 'phase.windowMove', 'phase.windowHome', 'phase.chipCorner'])
    // `debug`: a breakpoint’s two rows at the foot of Flow: it pauses Basic’s data flow too.
    expect(staticCommandIds().filter((id) => id.startsWith('debug.'))).toEqual(['debug.breakpoint', 'debug.breakpoints.clearAll'])
    // `startEnd`: "Set start point" and "Set end point" under one row, "Start and end points", the last of Flow: a sign in both interfaces (src/ui/startEnd).
    expect(staticCommandIds().filter((id) => id.startsWith('startEnd.'))).toEqual(['startEnd.start', 'startEnd.end'])
    // `flags`: "Go to the next flag" and "Clear flags" the last two rows of Edit > Select, in both interfaces (src/ui/flags).
    expect(staticCommandIds().filter((id) => id.startsWith('flags.'))).toEqual(['flags.next', 'flags.clear'])
    // `tabs`: "New tab" and "Close tab" in File, in both interfaces: the diagrams that are open at once (src/ui/docTabs).
    expect(staticCommandIds().filter((id) => id.startsWith('tabs.'))).toEqual(['tabs.new', 'tabs.close'])
    // `visited`: "Go back" and "Go forward" at the foot of Edit > Select, in both interfaces: the places a person visited (src/ui/visited).
    expect(staticCommandIds().filter((id) => id.startsWith('visited.'))).toEqual(['visited.back', 'visited.forward'])
    // Of that namespace the menus Basic shares with AI factory name the interfaces, "Present" and the spotlight,
    // which stand with the modes at the foot of View in both, and one row that is in AI factory alone: the
    // view's panel (see 'has a row for the view’s own panel' below).
    expect(staticCommandIds().filter((id) => id.startsWith('factory.'))).toEqual(['factory.interface.factory', 'factory.interface.basic', 'factory.panel', 'factory.present', 'factory.present.spotlight'])
  })

  it('does not list a command twice in the same menu', () => {
    for (const spec of MENUS) {
      const ids = staticCommandIds(spec.entries)
      expect(new Set(ids).size, spec.label).toBe(ids.length)
    }
  })
})

describe('resolveMenu', () => {
  it('keeps every row, disabled, when nothing is registered', () => {
    for (const spec of MENUS) {
      const rows = resolveMenu(spec.entries, context())
      expect(rows.length).toBeGreaterThan(0)
      expectTidy(rows)
      for (const id of commandIdsIn(rows)) expect(findCommand(rows, id).enabled, id).toBe(false)
    }
  })

  it('names the app’s own file by the product’s name among the formats of “Export as”', () => {
    const rows = resolveMenu(menu('file'), context([command('file.export.json')]))
    expect(findCommand(rows, 'file.export.json').title).toBe('Superglass file (JSON)')
  })

  it('takes title, chord, enabled and checked from the registry', () => {
    const rows = resolveMenu(
      menu('view'),
      context([
        command('view.grid', { title: 'Show grid', keys: ['G'], checked: () => true }),
        command('view.snap', { title: 'Snap to grid', keys: ['Shift+G'], checked: () => false, enabled: () => false }),
        command('view.fit', { title: 'Zoom to fit', keys: ['1', 'Mod+0'] }),
      ]),
    )
    expect(findCommand(rows, 'view.grid')).toEqual({
      type: 'command',
      id: 'view.grid',
      title: 'Show grid',
      chord: 'G',
      enabled: true,
      checked: true,
    })
    expect(findCommand(rows, 'view.snap')).toMatchObject({ enabled: false, checked: false, chord: 'Shift+G' })
    // Not a toggle: no checked state at all, and only the first of its chords is shown.
    expect(findCommand(rows, 'view.fit')).toEqual({
      type: 'command',
      id: 'view.fit',
      title: 'Zoom to fit',
      chord: '1',
      enabled: true,
    })
  })

  it('shows no single letter where a typed letter starts a name: the other key of the command or none; with single-key shortcuts off and in the advanced UI every row is as it was', () => {
    const lookup = context([command('view.grid', { keys: ['G'] }), command('view.snap', { keys: ['Shift+G'] }), command('view.fit', { keys: ['F', '1'] })])
    const chords = () => ['view.grid', 'view.snap', 'view.fit'].map((id) => findCommand(resolveMenu(menu('view'), lookup), id).chord)
    const firstKeys = ['G', 'Shift+G', 'F']
    startShell('lean')
    const met = atEveryPlace((letterDoes, where) => expect(chords(), where).toEqual(letterDoes === 'shortcut' ? firstKeys : [undefined, 'Shift+G', '1']))
    expect(new Set(met)).toEqual(new Set(['name', 'find', 'shortcut']))
    setSingleKeysEnabled(false)
    atEveryPlace((_, where) => expect(chords(), where).toEqual(firstKeys))
    setSingleKeysEnabled(true)
    startShell('full')
    atEveryPlace((_, where) => expect(chords(), where).toEqual(firstKeys))
  })

  it('falls back to its own wording only while a command is missing', () => {
    const missing = resolveMenu(menu('file'), context())
    expect(findCommand(missing, 'file.new').title).toBe('New diagram')
    expect(findCommand(missing, 'file.new').enabled).toBe(false)
    const present = resolveMenu(menu('file'), context([command('file.new', { title: 'Start a new diagram' })]))
    expect(findCommand(present, 'file.new').title).toBe('Start a new diagram')
  })

  it('uses the short in-context label inside a submenu even when the command is registered', () => {
    const rows = resolveMenu(
      menu('insert'),
      context([command('insert.connected.east', { title: 'Add a connected shape to the right', keys: ['Mod+ArrowRight'] })]),
    )
    expect(findCommand(findSubmenu(rows, 'Connected shape').rows, 'insert.connected.east')).toMatchObject({
      title: 'To the right',
      chord: 'Mod+ArrowRight',
      enabled: true,
    })
  })

  it('offers the Connect tool under Insert as "Connector", checked while it is the current tool', () => {
    const rows = resolveMenu(
      menu('insert'),
      context([command('tool.connect', { title: 'Connector tool', keys: ['C'], checked: () => true })]),
    )
    expect(findCommand(rows, 'tool.connect')).toEqual({
      type: 'command',
      id: 'tool.connect',
      title: 'Connector',
      chord: 'C',
      enabled: true,
      checked: true,
    })
  })

  it('offers the copy of the selected shapes under File, right under “Copy as image”, by its command’s own title', () => {
    const rows = resolveMenu(
      menu('file'),
      context([command('file.copyImage', { title: 'Copy as image' }), command('file.copyImage.selection', { title: 'Copy selection as image' })]),
    )
    const ids = rows.flatMap((row) => (row.type === 'command' ? [row.id] : []))
    expect(ids.slice(ids.indexOf('file.copyImage')).slice(0, 2)).toEqual(['file.copyImage', 'file.copyImage.selection'])
    expect(findCommand(rows, 'file.copyImage.selection')).toMatchObject({ title: 'Copy selection as image', enabled: true })
  })

  it('leaves out a command beyond the documented set until something registers it', () => {
    const without = resolveMenu(menu('view'), context())
    expect(commandIdsIn(without)).not.toContain('view.zoomReset')
    const withIt = resolveMenu(menu('view'), context([command('view.zoomReset', { title: 'Zoom to 100%', keys: ['Mod+0'] })]))
    const ids = commandIdsIn(withIt)
    expect(ids.indexOf('view.zoomReset')).toBe(ids.indexOf('view.zoomOut') + 1)
    expect(findCommand(withIt, 'view.zoomReset')).toMatchObject({ title: 'Zoom to 100%', chord: 'Mod+0', enabled: true })
  })

  it('shows a command once when the spec lists it twice at the same level', () => {
    const twice: MenuEntry[] = [
      { type: 'command', id: 'view.grid', fallback: 'Show grid' },
      { type: 'separator' },
      { type: 'command', id: 'view.grid', fallback: 'Grid' },
      { type: 'submenu', label: 'More', entries: [{ type: 'command', id: 'view.grid', fallback: 'Show grid' }] },
    ]
    const rows = resolveMenu(twice, context())
    // Once at the top level; the copy inside the submenu is a level of its own and stays.
    expect(rows.map((r) => r.type)).toEqual(['command', 'separator', 'submenu'])
    expect(commandIdsIn(rows)).toEqual(['view.grid', 'view.grid'])
  })

  it('drops a separator left dangling when the optional rows around it are absent', () => {
    for (const spec of MENUS) expectTidy(resolveMenu(spec.entries, context()))
  })

  it('treats a command whose enabled() or checked() throws as disabled and not a toggle', () => {
    const rows = resolveMenu(
      menu('edit'),
      context([
        command('edit.undo', {
          enabled: () => {
            throw new Error('boom')
          },
        }),
        command('edit.lock', {
          checked: () => {
            throw new Error('boom')
          },
        }),
      ]),
    )
    expect(findCommand(rows, 'edit.undo').enabled).toBe(false)
    expect(findCommand(rows, 'edit.lock')).not.toHaveProperty('checked')
  })

  it('marks the current view mode even when the commands do not report it', () => {
    const ctx = { ...context([command('view.2d'), command('view.3d')]), viewMode: '3d' as const }
    const rows = resolveMenu(menu('view'), ctx)
    expect(findCommand(rows, 'view.2d').checked).toBe(false)
    expect(findCommand(rows, 'view.3d').checked).toBe(true)
  })

  it('lets a command that reports its own checked state overrule the fallback', () => {
    const ctx = { ...context([command('view.3d', { checked: () => false })]), viewMode: '3d' as const }
    expect(findCommand(resolveMenu(menu('view'), ctx), 'view.3d').checked).toBe(false)
  })

  it('offers artwork from an SVG file right after Image, in the same words before and after it is registered', () => {
    const missing = resolveMenu(menu('insert'), context())
    const ids = findSubmenu(missing, FROM_A_FILE).rows.map((r) => (r.type === 'command' ? r.id : r.type))
    expect(ids.indexOf('insert.artwork')).toBe(ids.indexOf('insert.image') + 1)
    // "My shapes…" has a row of its own right under what comes from a file.
    const rows = missing.map((r) => (r.type === 'command' ? r.id : r.type === 'submenu' ? r.title : r.type))
    expect(rows.indexOf('insert.myShapes')).toBe(rows.indexOf(FROM_A_FILE) + 1)
    expect(findCommand(missing, 'insert.artwork')).toEqual({
      type: 'command',
      id: 'insert.artwork',
      title: 'Artwork from an SVG file',
      enabled: false,
    })
    const present = resolveMenu(menu('insert'), context([command('insert.artwork', { title: 'Insert artwork', keys: ['Shift+W'] })]))
    expect(findCommand(present, 'insert.artwork')).toEqual({
      type: 'command',
      id: 'insert.artwork',
      title: 'Artwork from an SVG file',
      chord: 'Shift+W',
      enabled: true,
    })
  })

  it('has the logo of the brand right under "My shapes…" only while there is one', () => {
    const idsOf = (rows: MenuRow[]): string[] => rows.map((row) => (row.type === 'command' ? row.id : row.type))
    expect(idsOf(resolveMenu(menu('insert'), context()))).not.toContain(BRAND_LOGO_COMMAND)
    const rows = resolveMenu(menu('insert'), context([command(BRAND_LOGO_COMMAND)]))
    expect(idsOf(rows).indexOf(BRAND_LOGO_COMMAND)).toBe(idsOf(rows).indexOf('insert.myShapes') + 1)
  })

  it('keeps the projection with the viewpoints, as the camera bar of the 3D view does', () => {
    const rows = findSubmenu(resolveMenu(menu('view'), context()), 'Viewpoint').rows
    expect(rows.map((r) => (r.type === 'command' ? r.id : r.type))).toEqual([
      'view.top',
      'view.front',
      'view.side',
      'view.iso',
      'separator',
      'view.projection',
      'separator',
      'submenu',
    ])
    // Moving the camera a step at a time is the keyboard's way of doing what the viewpoints do in one go.
    const steps = findSubmenu(rows, 'Move the view').rows
    expect(commandIdsIn(steps)).toEqual([
      'view.pan.left',
      'view.pan.right',
      'view.pan.up',
      'view.pan.down',
      'view.orbit.left',
      'view.orbit.right',
      'view.orbit.up',
      'view.orbit.down',
    ])
  })
})

describe('the File menu: recent diagrams, save as, and the ways out of trouble', () => {
  const recent = [
    { name: 'Orders', detail: 'Orders.superglass.json · open now', slot: null },
    { name: 'Checkout', detail: 'not saved, this tab only · 07:10', slot: 1 },
    { name: 'Billing', detail: 'workspace · 23 Nov', slot: 2 },
    { name: '  ', detail: 'example · just now', slot: 3 },
  ]
  const commands = [...[1, 2, 3].map((n) => command(`file.recent.${n}`)), command('file.recent.clear')]
  const recentRowsOf = (ctx: MenuContext) => findSubmenu(resolveMenu(menu('file'), ctx), 'Recent diagrams').rows

  it('lists the diagram on the stage first as a row that does nothing, then each other one by name with where it lives and when, then the way to clear the list', () => {
    expect(recentRowsOf({ ...context(commands), recent })).toEqual([
      { type: 'note', title: 'Orders', detail: 'Orders.superglass.json · open now' },
      { type: 'command', id: 'file.recent.1', title: 'Checkout', enabled: true, detail: 'not saved, this tab only · 07:10' },
      { type: 'command', id: 'file.recent.2', title: 'Billing', enabled: true, detail: 'workspace · 23 Nov' },
      { type: 'command', id: 'file.recent.3', title: 'Untitled diagram', enabled: true, detail: 'example · just now' },
      { type: 'separator' },
      { type: 'command', id: 'file.recent.clear', title: 'Clear this list', enabled: true },
    ])
  })

  it('says a row’s second line under its name, for the row that does nothing too', () => {
    const items = toMenuItems(recentRowsOf({ ...context(commands), recent }), 'file', () => {})
    expect(items.slice(0, 2)).toMatchObject([
      { label: 'Orders', description: 'Orders.superglass.json · open now', disabled: true },
      { label: 'Checkout', description: 'not saved, this tab only · 07:10', disabled: false },
    ])
    expect(items[items.length - 1]).not.toHaveProperty('description')
  })

  it('says under "Clear this list" what stays on it, in the command’s own words', () => {
    const lookup: CommandLookup = { ...lookupOf(commands), hint: (c) => (c.id === 'file.recent.clear' ? 'Work that was never saved to a file stays' : undefined) }
    const rows = recentRowsOf({ ...context(commands), lookup, recent })
    expect(rows[rows.length - 1]).toEqual({ type: 'command', id: 'file.recent.clear', title: 'Clear this list', enabled: true, detail: 'Work that was never saved to a file stays' })
    expect(toMenuItems(rows, 'file', () => {}).pop()).toMatchObject({ label: 'Clear this list', description: 'Work that was never saved to a file stays' })
    // A recent diagram's own second line is where it lives, never its command's line.
    expect(rows[1]).toMatchObject({ id: 'file.recent.1', detail: 'not saved, this tab only · 07:10' })
  })

  it('draws a row only where a command opens it: with more copies than commands, one row at the foot opens the whole list', () => {
    const firstNine = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `file.recent.${n}`)
    const registered = [...firstNine, 'file.recent.all', 'file.recent.clear'].map((id) => command(id))
    const rowsWith = (copies: number) =>
      recentRowsOf({ ...context(registered), recent: [recent[0], ...Array.from({ length: copies }, (_, i) => ({ name: `Mine ${i + 1}`, detail: 'not saved · just now', slot: i + 1 }))] })
    const idsWith = (copies: number) => rowsWith(copies).flatMap((row) => (row.type === 'command' ? [row.id] : []))
    expect(idsWith(9)).toEqual([...firstNine, 'file.recent.clear'])
    expect(idsWith(10)).toEqual([...firstNine, 'file.recent.all', 'file.recent.clear'])
    const thirteen = rowsWith(13)
    expect(thirteen.filter((row) => row.type === 'command' && !row.enabled)).toEqual([])
    expect(thirteen[thirteen.length - 2]).toMatchObject({ id: 'file.recent.all', title: 'All recent diagrams… (13)', enabled: true })
  })

  it('says what will come while the list has no row', () => {
    expect(recentRowsOf(context(commands))).toEqual([{ type: 'note', title: 'No recent diagrams yet', detail: 'The ones you open appear here' }])
  })

  it('has "New tab" after "New diagram", "Open diagram in a new tab" after "Open diagram" and "Close tab" after "Reopen previous diagram", before any of them is registered', () => {
    const ids = commandIdsIn(resolveMenu(menu('file'), context([command('file.reopenPrevious')])))
    expect(ids.slice(0, 4)).toEqual(['file.new', 'tabs.new', 'file.open', 'file.openInTab'])
    expect(ids.indexOf('tabs.close')).toBe(ids.indexOf('file.reopenPrevious') + 1)
    const file = resolveMenu(menu('file'), context())
    expect(['tabs.new', 'file.openInTab', 'tabs.close'].map((id) => findCommand(file, id).title)).toEqual(['New tab', 'Open diagram in a new tab', 'Close tab'])
  })

  it('offers "Save diagram as" right under Save once the command exists', () => {
    const ids = commandIdsIn(resolveMenu(menu('file'), context([command('file.save'), command('file.saveAs', { keys: ['Shift+Mod+S'] })])))
    expect(ids.indexOf('file.saveAs')).toBe(ids.indexOf('file.save') + 1)
    expect(commandIdsIn(resolveMenu(menu('file'), context()))).not.toContain('file.saveAs')
  })

  it('shows the ways out of trouble only while there is trouble', () => {
    const idle = [command('file.downloadSetAside', { enabled: () => false }), command('file.repairs', { enabled: () => false })]
    const calm = commandIdsIn(resolveMenu(menu('file'), context(idle)))
    expect(calm).not.toContain('file.downloadSetAside')
    expect(calm).not.toContain('file.repairs')

    const trouble = [command('file.downloadSetAside', { title: 'Download the diagram that could not be opened' }), command('file.repairs', { enabled: () => false })]
    const file = resolveMenu(menu('file'), context(trouble))
    expect(findCommand(file, 'file.downloadSetAside')).toMatchObject({ title: 'Download the diagram that could not be opened', enabled: true })
    expect(commandIdsIn(file)).not.toContain('file.repairs')
    expectTidy(file)
  })

  it('holds the row of a factory folder under Browse examples while its command can run and not otherwise, though the list of commands leaves that command out', () => {
    const noServer = [command('file.examples'), command('file.openFactoryFolder', { hidden: true, enabled: () => false })]
    expect(commandIdsIn(resolveMenu(menu('file'), context(noServer)))).not.toContain('file.openFactoryFolder')
    expect(commandIdsIn(resolveMenu(menu('file'), context()))).not.toContain('file.openFactoryFolder')

    const served = [command('file.examples'), command('file.openFactoryFolder', { title: 'Open a factory folder (Open Factory Spec)…', hidden: true })]
    const file = resolveMenu(menu('file'), context(served))
    expect(findCommand(file, 'file.openFactoryFolder')).toMatchObject({ title: 'Open a factory folder (Open Factory Spec)…', enabled: true })
    const ids = commandIdsIn(file)
    expect(ids.indexOf('file.openFactoryFolder')).toBe(ids.indexOf('file.examples') + 1)
    expectTidy(file)
  })

  it('gives a row to a hidden command for one entry of all the menus, the row of a factory folder: a second one is asked for first', () => {
    const everyEntry = (entries: MenuEntry[]): CommandEntry[] => entries.flatMap((entry) => (entry.type === 'command' ? [entry] : entry.type === 'submenu' ? everyEntry(entry.entries) : []))
    const though = [...new Set([...MENUS, ...FACTORY_MENUS])].flatMap((spec) => everyEntry(spec.entries)).filter((entry) => entry.thoughHidden)
    expect(though.map((entry) => entry.id)).toEqual(['file.openFactoryFolder'])
  })
})

describe('what this wave added: show only, connector ends, the agent', () => {
  it('offers show only and its way back side by side at the top level of View, in the words of section 4.17', () => {
    const commands = [
      command('view.showOnlySelection', { title: 'Show only selection', keys: ['Alt+Q'], checked: () => true }),
      command('view.showAll', { title: 'Show all shapes', keys: ['Shift+Alt+Q'], enabled: () => false }),
    ]
    const view = resolveMenu(menu('view'), context(commands))
    const ids = view.map((r) => (r.type === 'command' ? r.id : r.type))
    expect(ids.indexOf('view.showAll')).toBe(ids.indexOf('view.showOnlySelection') + 1)
    // A group of their own, right after the zoom rows.
    expect(ids[ids.indexOf('view.showOnlySelection') - 1]).toBe('separator')
    expect(ids[ids.indexOf('view.showAll') + 1]).toBe('separator')
    expect(ids.indexOf('view.showOnlySelection')).toBeGreaterThan(ids.indexOf('view.fitSelection'))
    expect(findCommand(view, 'view.showOnlySelection')).toEqual({
      type: 'command',
      id: 'view.showOnlySelection',
      title: 'Show only the selection',
      chord: 'Alt+Q',
      enabled: true,
      checked: true,
    })
    expect(findCommand(view, 'view.showAll')).toMatchObject({ title: 'Show everything', chord: 'Shift+Alt+Q', enabled: false })
  })

  it('shows both rows greyed out until the commands exist', () => {
    const view = resolveMenu(menu('view'), context())
    expect(findCommand(view, 'view.showOnlySelection')).toMatchObject({ title: 'Show only the selection', enabled: false })
    expect(findCommand(view, 'view.showAll')).toMatchObject({ title: 'Show everything', enabled: false })
  })

  it('has "Change shape…" in Edit right above the basic outlines of "Change shape to", in the command’s own words', () => {
    const rows = resolveMenu(menu('edit'), context([command('shape.turnInto', { title: 'Change shape…', keys: ['Alt+T'] })]))
    const at = rows.findIndex((row) => row.type === 'command' && row.id === 'shape.turnInto')
    expect(rows[at]).toMatchObject({ title: 'Change shape…', enabled: true })
    expect(rows[at + 1]).toMatchObject({ type: 'submenu', title: 'Change shape to' })
    // Without the command the row is left out and the outlines stand as they did.
    expect(commandIdsIn(resolveMenu(menu('edit'), context()))).not.toContain('shape.turnInto')
    // The namespace's other row is Insert's "Put in…" (src/ui/putIn).
    expect(staticCommandIds().filter((id) => id.startsWith('shape.'))).toEqual(['shape.colours', 'shape.turnInto', 'shape.putIn'])
  })

  it('puts "Attach ends automatically" with the other connector commands under Edit', () => {
    const connector = findSubmenu(resolveMenu(menu('edit'), context([command('edge.endsAuto', { title: 'Ends: automatic' })])), 'Connector')
    const last = connector.rows[connector.rows.length - 1]
    expect(last).toEqual({ type: 'command', id: 'edge.endsAuto', title: 'Attach ends automatically', enabled: true })
  })

  it('gives the agent a menu of its own between Flow and Help: the chat first, stopping last', () => {
    const commands = [
      command('agent.chat', { keys: ['J', 'Mod+J'], checked: () => false }),
      command('agent.newChat'),
      command('agent.history'),
      command('agent.stop', { enabled: () => false }),
    ]
    const rows = resolveMenu(menu('agent'), context(commands))
    expect(rows.map((r) => (r.type === 'command' ? [r.title, r.chord, r.enabled] : r.type))).toEqual([
      ['Chat with an agent', 'J', true],
      ['Start a new chat', undefined, true],
      ['Chat history…', undefined, true],
      'separator',
      ['Stop the agent', undefined, false],
    ])
    expectTidy(rows)
    // Its fifth row: choosing the agent, its model and its effort, in the menu's own words
    // whatever the registry titles the command, after the two that start a chat. Not there until the command is.
    const five = resolveMenu(menu('agent'), context([...commands, command('agent.chooseAgent', { title: 'Agent: choose the agent' })]))
    expect(five.map((r) => (r.type === 'command' ? [r.id, r.title, r.enabled] : r.type))).toEqual([
      ['agent.chat', 'Chat with an agent', true],
      ['agent.newChat', 'Start a new chat', true],
      ['agent.history', 'Chat history…', true],
      ['agent.chooseAgent', 'Choose the agent, model and effort', true],
      'separator',
      ['agent.stop', 'Stop the agent', false],
    ])
    expectTidy(five)
  })

  it('offers "Talk to the agent", "How the app hears…" and then "Read the agent’s answers aloud" after the chat’s three rows once their commands are there, and not before', () => {
    const chat = [command('agent.chat'), command('agent.newChat'), command('agent.stop')]
    const titles = (commands: Command[]) => resolveMenu(menu('agent'), context(commands)).map((r) => (r.type === 'command' ? r.title : r.type))
    expect(titles(chat)).toEqual(['Chat with an agent', 'Start a new chat', 'Chat history…', 'separator', 'Stop the agent'])
    expect(titles([...chat, command('voice.listen', { title: 'Whatever the registry says', checked: () => true })])).toEqual(['Chat with an agent', 'Start a new chat', 'Chat history…', 'Talk to the agent', 'separator', 'Stop the agent'])
    expect(titles([...chat, command('voice.listen'), command('voice.hearing', { title: 'Whatever the registry says' })])).toEqual(['Chat with an agent', 'Start a new chat', 'Chat history…', 'Talk to the agent', 'How the app hears…', 'separator', 'Stop the agent'])
    expect(titles([...chat, command('voice.listen'), command('voice.hearing'), command('voice.aloud', { title: 'Whatever the registry says' })])).toEqual(['Chat with an agent', 'Start a new chat', 'Chat history…', 'Talk to the agent', 'How the app hears…', 'Read the agent’s answers aloud', 'separator', 'Stop the agent'])
  })

  it('keeps the move gizmo within reach, with the rest of the editor that is laid over the diagram', () => {
    const rows = findSubmenu(resolveMenu(menu('view'), context()), 'Interface').rows
    expect(commandIdsIn(rows)).toEqual(['view.panel.side', 'view.panel.layers', 'view.panel.inspector', 'view.gizmo', 'view.theme', 'view.ui'])
  })
})

describe('diagrams inside shapes, diving and layer focus', () => {
  const DIAGRAM_ROWS = [
    ['diagram.open', 'Open the diagram inside'],
    ['diagram.close', 'Back to the diagram above'],
    ['diagram.goOutside', 'Go to a shape outside this diagram'],
    ['diagram.root', 'Back to the top'],
    ['diagram.create', 'Create a diagram inside'],
    ['diagram.remove', 'Remove the diagram inside'],
  ] as const
  const IN_TAB = 'diagram.openInTab'

  it('groups the diagram commands under View > Diagram inside, in the order they are reached for', () => {
    const group = findSubmenu(resolveMenu(menu('view'), context()), 'Diagram inside')
    expect(group.rows.map((r) => (r.type === 'command' ? r.title : r.type === 'submenu' ? `> ${r.title}` : r.type))).toEqual([
      'Open the diagram inside',
      // The row of the tab has no words of its own: with no registry to ask it names its command.
      IN_TAB,
      'Back to the diagram above',
      'Go to a shape outside this diagram',
      'Back to the top',
      'separator',
      'Create a diagram inside',
      'Remove the diagram inside',
      'separator',
      '> Use this diagram for',
    ])
    expect(commandIdsIn(group.rows)).toEqual([
      DIAGRAM_ROWS[0][0],
      IN_TAB,
      ...DIAGRAM_ROWS.slice(1).map(([id]) => id),
      'diagram.applySimilar.type',
      'diagram.applySimilar.shape',
      'diagram.applySimilar.text',
      'diagram.applySimilar.colour',
    ])
  })

  it('has the command that gives the diagram inside its tab directly under “Open the diagram inside”, by the title of the registry, and greyed it says why', () => {
    const why = 'Close one of the four first'
    const rows = (enabled: boolean): MenuRow[] => {
      const lookup: CommandLookup = { ...lookupOf([command('diagram.open'), command(IN_TAB, { title: 'A tab for what is inside', enabled: () => enabled })]), why: () => why }
      return findSubmenu(resolveMenu(menu('view'), { ...context(), lookup }), 'Diagram inside').rows
    }
    expect(commandIdsIn(rows(true)).slice(0, 2)).toEqual(['diagram.open', IN_TAB])
    expect(findCommand(rows(true), IN_TAB)).toEqual({ type: 'command', id: IN_TAB, title: 'A tab for what is inside', enabled: true })
    expect(findCommand(rows(false), IN_TAB)).toMatchObject({ enabled: false, reason: why })
    expect(findSubmenu(resolveMenu(menu('view'), context()), 'Diagram inside').saysWhy).toBe(true)
  })

  it('shows every diagram row greyed out until its command is registered, then live', () => {
    const missing = findSubmenu(resolveMenu(menu('view'), context()), 'Diagram inside').rows
    for (const id of commandIdsIn(missing)) expect(findCommand(missing, id).enabled, id).toBe(false)

    const commands = [
      command('diagram.open', { keys: ['Mod+Enter'] }),
      command('diagram.close', { keys: ['Shift+Mod+Enter'], enabled: () => false }),
    ]
    const present = findSubmenu(resolveMenu(menu('view'), context(commands)), 'Diagram inside').rows
    expect(findCommand(present, 'diagram.open')).toEqual({
      type: 'command',
      id: 'diagram.open',
      title: 'Open the diagram inside',
      chord: 'Mod+Enter',
      enabled: true,
    })
    // Registered but not available right now (the root diagram is open): still greyed, now with its keys.
    expect(findCommand(present, 'diagram.close')).toMatchObject({ chord: 'Shift+Mod+Enter', enabled: false })
    expect(findCommand(present, 'diagram.root').enabled).toBe(false)
  })

  it('keeps its own wording for these rows whatever the registry titles the commands', () => {
    const commands = [
      ...DIAGRAM_ROWS.map(([id]) => command(id)),
      command('view.dive', { title: 'Dive through layers', checked: () => true }),
      command('layer.focus', { title: 'Title of layer.focus', keys: ['Shift+F'], checked: () => false }),
      command('layer.focusToggle', { keys: ['Shift+Mod+F'] }),
    ]
    const view = resolveMenu(menu('view'), context(commands))
    for (const [id, title] of DIAGRAM_ROWS) expect(findCommand(view, id).title).toBe(title)
    // The dive is a setting: its row is a sentence that can be ticked, and the tick comes from the command.
    expect(findCommand(view, 'view.dive')).toEqual({
      type: 'command',
      id: 'view.dive',
      title: 'Fade layers as you zoom through them',
      enabled: true,
      checked: true,
    })
    // The focus commands go by their own titles, so the menu, the palette and a layer row's menu agree
    // (finding layers-17); the menu's wording only stands in until they are registered.
    const layers = resolveMenu(menu('layers'), context(commands))
    expect(findCommand(layers, 'layer.focus')).toMatchObject({ title: 'Title of layer.focus', chord: 'Shift+F', checked: false })
    expect(findCommand(layers, 'layer.focusToggle')).toMatchObject({ title: 'Title of layer.focusToggle', chord: 'Shift+Mod+F' })
    const before = resolveMenu(menu('layers'), context())
    expect(findCommand(before, 'layer.focus').title).toBe('layer.focus')
    expect(findCommand(before, 'layer.focusToggle').title).toBe('layer.focusToggle')
  })

  it('holds the fade and revealing the lower layers under “Layers as you zoom”, each a setting with a tick of its own', () => {
    const missing = resolveMenu(menu('view'), context())
    expect(commandIdsIn(findSubmenu(missing, 'Layers as you zoom').rows)).toEqual(['view.dive', 'view.reveal'])
    expect(findCommand(missing, 'view.reveal')).toEqual({
      type: 'command',
      id: 'view.reveal',
      title: 'Reveal lower layers as you zoom in',
      enabled: false,
    })
    // The two work side by side: either can be on without the other, and each row shows its own state.
    const commands = [
      command('view.dive', { title: 'Dive through layers', checked: () => false }),
      command('view.reveal', { title: 'Reveal layers', checked: () => true }),
    ]
    const view = resolveMenu(menu('view'), context(commands))
    expect(findCommand(view, 'view.dive')).toMatchObject({ title: 'Fade layers as you zoom through them', checked: false })
    expect(findCommand(view, 'view.reveal')).toEqual({
      type: 'command',
      id: 'view.reveal',
      title: 'Reveal lower layers as you zoom in',
      enabled: true,
      checked: true,
    })
  })

  it('finishes the sentence "Use this diagram for" with what the shapes have in common', () => {
    const commands = [command('diagram.applySimilar.colour', { title: 'Use this diagram for every shape of this colour' })]
    const group = findSubmenu(resolveMenu(menu('view'), context(commands)), 'Diagram inside')
    const rows = findSubmenu(group.rows, 'Use this diagram for').rows
    expect(rows.map((r) => (r.type === 'command' ? [r.title, r.enabled] : r.type))).toEqual([
      ['Everything of the same type', false],
      ['Everything of the same shape', false],
      ['Everything with the same text', false],
      ['Everything of the same colour', true],
    ])
  })

  it('puts the two focus commands side by side in the Layers menu, the plain one first', () => {
    const ids = commandIdsIn(resolveMenu(menu('layers'), context()))
    expect(ids.indexOf('layer.focusToggle')).toBe(ids.indexOf('layer.focus') + 1)
    expect(ids.indexOf('layer.focus')).toBeGreaterThan(ids.indexOf('layer.toggleLock'))
  })

  describe('merging layers, and the layers ticked in the panel', () => {
    const TICKED = ['layer.showOnlyTicked', 'layer.showTicked', 'layer.hideTicked', 'layer.lockTicked', 'layer.merge', 'layer.deleteTicked', 'layer.tick', 'layer.tickAll', 'layer.tickNone']
    const all = [...staticCommandIds(menu('layers')).map((id) => command(id))]

    it('offers "Merge layer down" among the rows that change the stack, between renaming a layer and deleting it', () => {
      const rows = resolveMenu(menu('layers'), context(all))
      const top = rows.map((r) => (r.type === 'command' ? r.id : r.type === 'submenu' ? r.title : r.type))
      expect(top.slice(0, 7)).toEqual(['layer.addAbove', 'layer.addBelow', 'layer.duplicate', 'layer.rename', 'layer.mergeDown', 'layer.delete', 'Ticked layers'])
    })

    it('gathers what is done with the ticked layers in one submenu, by the commands’ own titles', () => {
      const titled = TICKED.map((id) => command(id, { title: `Registry’s ${id}` }))
      const rows = resolveMenu(menu('layers'), context(titled))
      const ticked = findSubmenu(rows, 'Ticked layers')
      expect(commandIdsIn(ticked.rows)).toEqual(TICKED)
      for (const id of TICKED) expect(findCommand(ticked.rows, id).title, id).toBe(`Registry’s ${id}`)
      // Showing only the ticked layers is a state: its tick is the command's.
      const on = resolveMenu(menu('layers'), context([command('layer.showOnlyTicked', { checked: () => true })]))
      expect(findCommand(on, 'layer.showOnlyTicked').checked).toBe(true)
      expectTidy(rows)
    })

    it('leaves those rows out, and the submenu with them, in a build that has no such commands', () => {
      const rows = resolveMenu(menu('layers'), context())
      expect(rows.some((r) => r.type === 'submenu' && r.title === 'Ticked layers')).toBe(false)
      for (const id of ['layer.mergeDown', ...TICKED]) expect(commandIdsIn(rows), id).not.toContain(id)
    })

    it('says why a greyed row of that submenu cannot run, though the Layers menu itself says no reasons', () => {
      const why = (c: Command): string | undefined => (c.id === 'layer.merge' ? 'Tick two or more layers first' : c.id === 'layer.delete' ? 'A diagram keeps one layer' : undefined)
      const commands = all.map((c) => (why(c) ? { ...c, enabled: () => false } : c))
      const rows = resolveMenu(menu('layers'), { ...context(), lookup: { ...lookupOf(commands), why } })
      expect(findSubmenu(rows, 'Ticked layers').saysWhy).toBe(true)
      const items = toMenuItems(rows, 'layers', () => {})
      const described = (list: MenuItem[]): string[] =>
        list.flatMap((item) => (item.type === 'separator' || item.type === 'label' ? [] : [...(item.description ? [`${item.label}: ${item.description}`] : []), ...described(item.submenu ?? [])]))
      // "Delete layer" is greyed too and has a reason, which the menu keeps to itself as it always did.
      expect(described(items)).toEqual(['Title of layer.merge: Tick two or more layers first'])
    })
  })

  // The kit's menu metrics (styles/kit.css): 26px rows, 9px for a separator and its margins, 4px padding at
  // each end. The menu hangs below the 44px top bar and stays 8px clear of the bottom of the window.
  const ROW = 26
  const SEPARATOR = 9
  const heightOf = (rows: MenuRow[]) => rows.reduce((sum, row) => sum + (row.type === 'separator' ? SEPARATOR : ROW), 8)
  const everything = MENUS.flatMap((spec) => staticCommandIds(spec.entries)).map((id) => command(id))
  const ROOM = 720 - 44 - 8

  it('keeps every menu of the bar inside a 720px-tall window with every command registered: View with a row to spare, Edit to the pixel', () => {
    const view = resolveMenu(menu('view'), context(everything))
    expect(heightOf(view)).toBeLessThanOrEqual(ROOM)
    // The same room for every menu on the bar. Edit fills it since "Options…" stands under "Rename":
    // a row more in Edit, or two in View or Arrange, shows here.
    for (const spec of MENUS) {
      const rows = resolveMenu(spec.entries, context(everything))
      expect(heightOf(rows), spec.label).toBeLessThanOrEqual(ROOM)
    }
    expect(heightOf(resolveMenu(menu('edit'), context(everything)))).toBe(ROOM)
  })

  it('ends File with the two rows that open Settings, under one rule: the one of what is saved with the drawing right over “Settings…”, which stays last', () => {
    const rows = resolveMenu(menu('file'), context(everything))
    expect(rows.slice(-3).map((row) => (row.type === 'command' ? row.id : row.type))).toEqual(['separator', 'settings.thisDrawing', 'file.settings'])
    expect(rows.filter((row) => row.type === 'command' && row.id === 'settings.thisDrawing')).toHaveLength(1)
    expect(heightOf(rows)).toBeLessThanOrEqual(ROOM)
  })

  it('keeps Flow with its row "Phases" inside that window, and the small list of phases, which opens beside its row, with all six of its rows', () => {
    const flow = resolveMenu(menu('flow'), context(everything))
    expect(heightOf(flow)).toBe(330)
    const at = flow.findIndex((row) => row.type === 'submenu' && row.title === PHASES_MENU)
    const phases = flow[at] as SubmenuRow
    expect(heightOf(phases.rows)).toBe(164)
    // The small list begins level with its row, so it ends no lower than the rows above it and its own height.
    expect(heightOf(flow.slice(0, at)) + heightOf(phases.rows)).toBeLessThanOrEqual(ROOM)
  })
})

describe('shape themes', () => {
  // Themes of our own, so these tests do not depend on which artwork is built in. They stay in the theme
  // registry for the rest of this file (it has no way to take a theme out), which is why they are added here,
  // while the file is being read, and not half-way through the run.
  registerShapeTheme({ id: 'menu-blocks', name: 'Blocks', description: '' }, {})
  registerShapeTheme({ id: 'menu-tokens', name: 'Tokens', description: '' }, {})
  // A theme that cannot have a command: `theme.next` is taken by the step to the next theme.
  registerShapeTheme({ id: 'next', name: 'Next up', description: '' }, {})

  /** The themes that can have a command, and so a row. */
  function listable(): ShapeTheme[] {
    return shapeThemes().filter((t) => t.id !== 'next')
  }

  /** `theme.<id>` for every theme that can have one, registered back to front and titled for the palette. */
  function themeCommands(extra: (themeId: string) => Partial<Command> = () => ({})): Command[] {
    return [...listable()].reverse().map((t) => command(`theme.${t.id}`, { title: `Icon set: ${t.name}`, ...extra(t.id) }))
  }

  /** Everything in the submenu: the themes, a separator, and the step to the next theme. */
  function themeRows(ctx: MenuContext): MenuRow[] {
    return findSubmenu(resolveMenu(menu('view'), ctx), 'Icon set').rows
  }

  /** Only the rows that stand for a theme. */
  function themeList(ctx: MenuContext): CommandRow[] {
    return themeRows(ctx).filter((r): r is CommandRow => r.type === 'command' && r.id !== 'theme.next')
  }

  function docIn(themeId: string): ArchDocument {
    const doc = createDocument()
    doc.settings.shapeTheme = themeId
    return doc
  }

  function ticked(rows: MenuRow[]): string[] {
    return rows.flatMap((r) => (r.type === 'command' && r.checked ? [r.id] : []))
  }

  it('lists the themes in the order of the theme registry, each by its own name', () => {
    const list = themeList(context(themeCommands()))
    expect(list.map((r) => [r.id, r.title])).toEqual(listable().map((t) => [`theme.${t.id}`, t.name]))
    // Ours went in after whatever is built in and before the classic shapes, which always close the list.
    expect(list.slice(-3).map((r) => r.id)).toEqual(['theme.menu-blocks', 'theme.menu-tokens', `theme.${CLASSIC_THEME}`])
  })

  it('ticks the theme the diagram is drawn in, and only that one', () => {
    const list = themeList(context(themeCommands(), docIn('menu-tokens')))
    expect(ticked(list)).toEqual(['theme.menu-tokens'])
    // Every theme is a row that can be ticked, so the list reads as a choice of one.
    for (const row of list) expect(row.checked, row.id).toBeTypeOf('boolean')
    // A document that names a theme this app does not have is drawn with the classic shapes.
    expect(ticked(themeRows(context(themeCommands(), docIn('long-gone'))))).toEqual([`theme.${CLASSIC_THEME}`])
  })

  it('takes the tick from the commands when they report it themselves', () => {
    const commands = themeCommands((themeId) => ({ checked: () => themeId === 'menu-blocks' }))
    expect(ticked(themeRows(context(commands, docIn('menu-tokens'))))).toEqual(['theme.menu-blocks'])
  })

  it('takes whether a theme can be chosen, and its keys, from its command', () => {
    const commands = themeCommands((themeId) => (themeId === 'menu-blocks' ? { enabled: () => false, keys: ['Alt+Shift+B'] } : {}))
    const rows = themeRows(context(commands))
    expect(findCommand(rows, 'theme.menu-blocks')).toMatchObject({ title: 'Blocks', enabled: false, chord: 'Alt+Shift+B' })
    expect(findCommand(rows, 'theme.menu-tokens')).toMatchObject({ title: 'Tokens', enabled: true })
    expect(findCommand(rows, 'theme.menu-tokens')).not.toHaveProperty('chord')
  })

  it('leaves out a theme that has no command to switch to it', () => {
    const commands = themeCommands().filter((c) => c.id !== 'theme.menu-blocks')
    const ids = themeList(context(commands)).map((r) => r.id)
    expect(ids).not.toContain('theme.menu-blocks')
    expect(ids).toHaveLength(listable().length - 1)
  })

  it('closes the list with the step to the next theme, which is never mistaken for a theme', () => {
    const commands = [
      command('theme.next', { title: 'Cycle the shape theme', keys: ['Shift+T'] }),
      // Something else under the same prefix that is not a theme either.
      command('theme.shuffle', { title: 'Surprise me' }),
      ...themeCommands(),
    ]
    const rows = themeRows(context(commands))
    expectTidy(rows)
    expect(rows.slice(-2)).toEqual([
      { type: 'separator' },
      { type: 'command', id: 'theme.next', title: 'Next icon set', chord: 'Shift+T', enabled: true },
    ])
    const ids = commandIdsIn(rows)
    expect(ids.filter((id) => id === 'theme.next')).toHaveLength(1)
    expect(ids).not.toContain('theme.shuffle')
    expect(ids).toHaveLength(listable().length + 1)
  })

  it('does not take the step to the next theme for a theme that happens to be called "next"', () => {
    expect(shapeThemes().map((t) => t.id)).toContain('next')
    const commands = [...themeCommands(), command('theme.next', { keys: ['Shift+T'] })]
    const rows = themeRows(context(commands, docIn('next')))
    // One row for that id, the last one, in the words of the step; nothing is ticked on its account.
    expect(commandIdsIn(rows).filter((id) => id === 'theme.next')).toHaveLength(1)
    expect(rows[rows.length - 1]).toEqual({ type: 'command', id: 'theme.next', title: 'Next icon set', chord: 'Shift+T', enabled: true })
    expect(rows.some((r) => r.type === 'command' && r.title === 'Next up')).toBe(false)
  })

  it('still shows where the themes will be while no command is registered', () => {
    expect(themeRows(context())).toEqual([{ type: 'command', id: 'theme.next', title: 'Next icon set', enabled: false }])
  })

  it('stands after the canvas, which holds the colour behind the diagram: the other half of how it looks', () => {
    const titles = resolveMenu(menu('view'), context()).map((r) => (r.type === 'submenu' ? r.title : r.type))
    expect(titles.indexOf('Icon set')).toBeGreaterThan(titles.indexOf('Canvas'))
    // The colours are one level down, in Canvas: no row of their own beside it.
    expect(titles).not.toContain('Background')
  })
})

describe('dynamic lists', () => {
  it('gives every section of the concept library its own submenu, in the library order', () => {
    const sections = findSubmenu(resolveMenu(menu('insert'), context()), 'Concepts').rows
    // Nothing but submenus, one per section that has concepts, named and ordered as the model has them.
    const used = CONCEPT_GROUPS.filter((group) => CONCEPTS.some((c) => c.group === group))
    expect(sections.map((r) => (r.type === 'submenu' ? r.title : r.type))).toEqual(used)
    // Every concept is there exactly once, under its own section, by the name the model gives it.
    for (const section of sections) {
      if (section.type !== 'submenu') continue
      const members = CONCEPTS.filter((c) => c.group === section.title)
      expect(section.rows).toEqual(
        members.map((c) => ({ type: 'command', id: `insert.concept.${c.id}`, title: c.name, enabled: false })),
      )
    }
    expect(commandIdsIn(sections)).toHaveLength(CONCEPTS.length)
  })

  it("takes a concept row's state from its command", () => {
    const concept = CONCEPTS[0]
    const id = `insert.concept.${concept.id}`
    const rows = resolveMenu(menu('insert'), context([command(id, { title: `Insert ${concept.name}`, checked: () => true })]))
    // The model's name, not the command's longer title: the submenu already says what these are.
    expect(findCommand(rows, id)).toEqual({ type: 'command', id, title: concept.name, enabled: true, checked: true })
  })

  it('checks the background the document uses', () => {
    const doc = createDocument()
    doc.settings.background = BACKGROUNDS[1].color.toUpperCase()
    const commands = BACKGROUNDS.map((b) => command(`view.background.${b.id}`))
    const rows = findSubmenu(resolveMenu(menu('view'), context(commands, doc)), 'Canvas').rows.slice(0, BACKGROUNDS.length)
    expect(rows.map((r) => (r.type === 'command' ? [r.title, r.checked] : null))).toEqual(
      BACKGROUNDS.map((b, i) => [b.name, i === 1]),
    )
  })

  it('gathers the canvas in one row of View: its colours, then its four switches, each by its own command', () => {
    const SWITCHES = ['view.grid', 'view.snap', 'view.sheets', 'view.shadows']
    const colours = BACKGROUNDS.map((b) => `view.background.${b.id}`)
    const canvas = (commands: Command[]) => findSubmenu(resolveMenu(menu('view'), context(commands)), 'Canvas').rows
    const kinds = (rows: MenuRow[]) => rows.map((r) => (r.type === 'command' ? r.id : r.type))
    // As the app is until the canvas's own three commands are there: nothing stands for them, no separator dangles.
    const today = canvas([...colours, ...SWITCHES].map((id) => command(id)))
    expect(kinds(today)).toEqual([...colours, 'separator', ...SWITCHES])
    expectTidy(today)
    // With them: "More colours…" and "A picture…" under the five, in the menu's own words, and the properties last, by the registry's.
    const whole = canvas([
      ...[...colours, ...SWITCHES].map((id) => command(id)),
      command('view.background.custom', { title: 'Choose a canvas colour…' }),
      command('view.background.picture', { title: 'Choose a canvas picture…' }),
      command('view.canvas', { title: 'More canvas properties…' }),
      command('stage.menu', { title: 'Open the right-click menu', keys: ['Shift+F10'] }),
    ])
    expect(kinds(whole)).toEqual([...colours, 'view.background.custom', 'view.background.picture', 'separator', ...SWITCHES, 'separator', 'view.canvas', 'stage.menu'])
    expect(findCommand(whole, 'view.background.custom').title).toBe('More colours…')
    expect(findCommand(whole, 'view.background.picture').title).toBe('A picture…')
    // Either of the two alone still stands under the five.
    const pictureAlone = canvas([...[...colours, ...SWITCHES].map((id) => command(id)), command('view.background.picture', { title: 'Choose a canvas picture…' })])
    expect(kinds(pictureAlone)).toEqual([...colours, 'view.background.picture', 'separator', ...SWITCHES])
    expect(findCommand(whole, 'view.canvas').title).toBe('More canvas properties…')
    // And last the way to the canvas's own menu from the keyboard, with its key.
    expect(findCommand(whole, 'stage.menu')).toMatchObject({ title: 'Open the right-click menu', chord: 'Shift+F10' })
    // The switches keep their ticks and their keys one level down.
    const ticked = canvas([command('view.grid', { keys: ['G'], checked: () => true })])
    expect(findCommand(ticked, 'view.grid')).toMatchObject({ chord: 'G', checked: true, enabled: true })
  })

  it('has the switch that holds what moves on the lines once, straight under the shadows, by the title of its command: ticked with it, and greyed it says why', () => {
    const SWITCHES = ['view.grid', 'view.snap', 'view.sheets', 'view.shadows']
    const why = 'Nothing moves on this computer'
    const colours = BACKGROUNDS.map((b) => `view.background.${b.id}`)
    const canvas = (more: Command[], says?: string) =>
      findSubmenu(resolveMenu(menu('view'), { ...context(), lookup: { ...lookupOf([...[...colours, ...SWITCHES].map((id) => command(id)), ...more]), ...(says ? { why: () => says } : {}) } }), 'Canvas').rows
    const kinds = (rows: MenuRow[]) => rows.map((r) => (r.type === 'command' ? r.id : r.type))
    // Until its command is registered: no row, and no rule that dangles.
    expect(kinds(canvas([]))).toEqual([...colours, 'separator', ...SWITCHES])
    expectTidy(canvas([]))
    const held = (extra: Partial<Command>) => command(MOTION_HELD_COMMAND, { title: 'Hold the looms', ...extra })
    const moving = canvas([held({ checked: () => false })])
    expect(kinds(moving)).toEqual([...colours, 'separator', ...SWITCHES, MOTION_HELD_COMMAND])
    expect(findCommand(moving, MOTION_HELD_COMMAND)).toEqual({ type: 'command', id: MOTION_HELD_COMMAND, title: 'Hold the looms', enabled: true, checked: false, saysWhy: true })
    expect(findCommand(canvas([held({ checked: () => true })]), MOTION_HELD_COMMAND).checked).toBe(true)
    expect(findCommand(canvas([held({ checked: () => false, enabled: () => false })], why), MOTION_HELD_COMMAND)).toMatchObject({ enabled: false, reason: why, saysWhy: true })
    // Under its name it says what its command says of itself.
    const said = findSubmenu(resolveMenu(menu('view'), { ...context(), lookup: { ...lookupOf([held({})]), hint: () => 'The looms rest' } }), 'Canvas').rows
    expect(findCommand(said, MOTION_HELD_COMMAND).detail).toBe('The looms rest')
    // It stands in no other place of the bar.
    for (const bar of [MENUS, FACTORY_MENUS]) expect(bar.flatMap((spec) => staticCommandIds(spec.entries)).filter((id) => id === MOTION_HELD_COMMAND)).toHaveLength(1)
  })

  it('lists the styles of the grid in the canvas row of View, under "Grid style" right after "Show grid", each by its own command and ticked by it', () => {
    const SWITCHES = ['view.grid', 'view.snap', 'view.sheets', 'view.shadows']
    const colours = BACKGROUNDS.map((b) => `view.background.${b.id}`)
    const canvas = (styles: readonly (typeof GRID_STYLES)[number][], drawn = 'dots') =>
      findSubmenu(
        resolveMenu(
          menu('view'),
          context([...[...colours, ...SWITCHES].map((id) => command(id)), ...styles.map((style) => command(gridStyleCommand(style), { checked: () => style === drawn }))]),
        ),
        'Canvas',
      ).rows
    const kinds = (rows: MenuRow[]) => rows.map((r) => (r.type === 'command' ? r.id : r.type))
    const said = (rows: MenuRow[]) => findSubmenu(rows, GRID_STYLE).rows.map((r) => (r.type === 'command' ? [r.id, r.title, r.checked] : r.type))
    const whole = canvas(GRID_STYLES)
    expect(kinds(whole)).toEqual([...colours, 'separator', 'view.grid', 'submenu', 'view.snap', 'view.sheets', 'view.shadows'])
    // In the order of the styles, each under its name as one choice among them, with one tick: the command's.
    expect(said(whole)).toEqual(GRID_STYLES.map((style) => [gridStyleCommand(style), GRID_STYLE_NAMES[style], style === 'dots']))
    expectTidy(whole)
    // A style whose command is not there has no row; the others keep theirs.
    const two = GRID_STYLES.filter((style) => style !== 'dots')
    expect(said(canvas(two, 'lines'))).toEqual(two.map((style) => [gridStyleCommand(style), GRID_STYLE_NAMES[style], style === 'lines']))
    // With none of them there is no row "Grid style" at all.
    expect(kinds(canvas([]))).toEqual([...colours, 'separator', ...SWITCHES])
  })

  it('ends the list “Grid style” of View, after a line, with the command of the grid’s colour under its own title, and holds that row alone while no style is registered', () => {
    const colour = command(GRID_COLOUR_COMMAND, { title: 'The colour of the grid, as its command titles it' })
    const list = (commands: Command[]) => findSubmenu(findSubmenu(resolveMenu(menu('view'), context(commands)), 'Canvas').rows, GRID_STYLE).rows
    const kinds = (rows: MenuRow[]) => rows.map((r) => (r.type === 'command' ? r.id : r.type))
    const styles = GRID_STYLES.map(gridStyleCommand)
    const whole = list([...styles.map((id) => command(id)), colour])
    expect(kinds(whole)).toEqual([...styles, 'separator', GRID_COLOUR_COMMAND])
    expect(findCommand(whole, GRID_COLOUR_COMMAND).title).toBe(colour.title)
    expect(findCommand(whole, GRID_COLOUR_COMMAND).chord).toBeUndefined()
    // With no style the list is that one row, and no line dangles before it.
    const alone = list([colour])
    expect(kinds(alone)).toEqual([GRID_COLOUR_COMMAND])
    expectTidy(alone)
  })

  it('has the modes of the window at the foot of View, at its first level: "Full screen", "Present" and the spotlight in both interfaces, "Distraction-free build" in AI factory alone', () => {
    const FOOT = ['view.fullScreen', 'factory.present', 'view.buildOnly', 'factory.present.spotlight']
    const foot = (commands: Command[]) => resolveMenu(menu('view'), context(commands)).slice(-FOOT.length - 1)
    const kinds = (rows: MenuRow[]) => rows.map((r) => (r.type === 'command' ? r.id : r.type))
    expect(kinds(foot(FOOT.map((id) => command(id))))).toEqual(['separator', ...FOOT])
    // Each by the registry's title and with its tick.
    const on = foot([command('view.fullScreen', { title: 'Full screen', keys: ['Alt+Enter'], checked: () => true }), command('factory.present')])
    expect(on[on.length - 2]).toEqual({ type: 'command', id: 'view.fullScreen', title: 'Full screen', chord: 'Alt+Enter', enabled: true, checked: true })
    // In Basic "Full screen", "Present" and the spotlight can run: they stand under one rule after "Interface", the spotlight last, and the other has no row.
    const IN_BASIC = ['view.fullScreen', 'factory.present', 'factory.present.spotlight']
    const basic = resolveMenu(menu('view'), context(FOOT.map((id) => command(id, { title: 'Present', keys: ['Shift+5'], enabled: () => IN_BASIC.includes(id) }))))
    expect(kinds(basic.slice(-4))).toEqual(['separator', ...IN_BASIC])
    expect(basic[basic.length - 2]).toMatchObject({ id: 'factory.present', title: 'Present', chord: 'Shift+5', enabled: true })
    expect(basic[basic.length - 5]).toMatchObject({ type: 'submenu', title: 'Interface' })
    // Where the spotlight cannot be turned there is no row for it: the three modes stand.
    const inTime = foot(FOOT.map((id) => command(id, { enabled: () => id !== 'factory.present.spotlight' })))
    expect(kinds(inTime.slice(-3))).toEqual(FOOT.slice(0, 3))
    // No rule stands between "Names" and "Icon set": the row more keeps the menu inside a window 720 px tall.
    const whole = resolveMenu(menu('view'), context())
    const names = whole.findIndex((row) => row.type === 'submenu' && row.title === 'Names')
    expect(whole[names + 1]).toMatchObject({ type: 'submenu', title: 'Icon set' })
    expectTidy(whole)
  })

  it('has “Notation” under “Icon set” in View: a row for each notation, the one in use ticked, a greyed one with its reason, and the way back under a line', () => {
    const NOTATIONS = ['notation.c4', 'notation.threat', 'notation.plain', 'notation.none']
    const written = NOTATIONS.map((id) => command(id, { title: `Write as ${id}`, checked: () => id === 'notation.c4', enabled: () => id !== 'notation.c4' }))
    const ctx = context(written)
    const view = resolveMenu(menu('view'), { ...ctx, lookup: { ...ctx.lookup, get: ctx.lookup.get.bind(ctx.lookup), why: () => 'The drawing is written so already' } })
    const titles = view.map((row) => ('title' in row ? row.title : row.type))
    expect(titles[titles.indexOf('Icon set') + 1]).toBe('Notation')
    const { rows, saysWhy } = findSubmenu(view, 'Notation')
    expect(saysWhy).toBe(true)
    expect(rows.map((row) => ('title' in row ? row.title : row.type))).toEqual(['C4 model', 'Threat model', 'Plain shapes', 'separator', 'As it was'])
    expect(commandIdsIn(rows)).toEqual(NOTATIONS)
    expect(rows[0]).toMatchObject({ checked: true, enabled: false, reason: 'The drawing is written so already' })
    expect(rows[1]).toMatchObject({ checked: false, enabled: true })
  })

  it('shows the known export formats in order and appends formats it has not heard of', () => {
    const rows = findSubmenu(
      resolveMenu(
        menu('file'),
        context([
          command('file.export.png', { title: 'Export as PNG', keys: ['Shift+Mod+E'] }),
          command('file.export.usdz', { title: 'Export as USDZ model' }),
          command('file.export', { title: 'Export' }),
        ]),
      ),
      'Export as',
    ).rows
    expectTidy(rows)
    const ids = commandIdsIn(rows)
    expect(ids.slice(0, 4)).toEqual(['file.export.png', 'file.export.jpeg', 'file.export.webp', 'file.export.svg'])
    // The row for several diagrams stands after the formats.
    expect(ids.slice(-2)).toEqual(['file.export.usdz', 'file.exportSeveral'])
    // The plain "Export" command is not a format and must not be swept into the list.
    expect(ids).not.toContain('file.export')
    expect(findCommand(rows, 'file.export.png')).toMatchObject({ title: 'PNG image', chord: 'Shift+Mod+E', enabled: true })
    expect(findCommand(rows, 'file.export.pptx')).toMatchObject({ title: 'PowerPoint slides', enabled: false })
    expect(findCommand(rows, 'file.export.usdz').title).toBe('USDZ model')
  })

  it('explains an empty saved-views list instead of showing nothing', () => {
    const rows = findSubmenu(resolveMenu(menu('view'), context()), 'Saved views').rows
    expect(rows.map((r) => r.type)).toEqual(['command', 'separator', 'note'])
    expect(rows[2]).toEqual({ type: 'note', title: 'No saved views yet' })
  })

  it('lists saved views by name against view.saved.<n>, the first nine only', () => {
    const doc = createDocument()
    doc.views = Array.from({ length: 11 }, (_, i) => ({ id: `v${i}`, name: `Angle ${i + 1}`, pose: POSE }))
    const commands = [command('view.saved.1', { keys: ['Alt+1'] }), command('view.saved.2', { keys: ['Alt+2'] })]
    const rows = findSubmenu(resolveMenu(menu('view'), context(commands, doc)), 'Saved views').rows
    const views = rows.filter((r): r is CommandRow => r.type === 'command' && r.id.startsWith('view.saved.'))
    expect(views).toHaveLength(9)
    expect(views[0]).toMatchObject({ id: 'view.saved.1', title: 'Angle 1', chord: 'Alt+1', enabled: true })
    expect(views[8]).toMatchObject({ id: 'view.saved.9', title: 'Angle 9', enabled: false })
  })
})

describe('the rows of phases under "Phases", in the menu of each interface', () => {
  const WINDOW = ['phase.window', 'phase.windowHide', 'phase.windowMove', 'phase.windowHome', 'phase.chipCorner']
  const phasesOf = (specs: MenuSpec[], id: string): MenuEntry[] => {
    const entry = specs.find((spec) => spec.id === id)!.entries.find((one) => one.type === 'submenu' && one.label === PHASES_MENU)
    return entry?.type === 'submenu' ? entry.entries : []
  }
  /** The rows under "Phases" in Basic's Flow as a person meets them, by their commands; null: no row "Phases". */
  const met = (commands: Command[]): string[] | null => {
    const row = resolveMenu(menu('flow'), context(commands)).find((one) => one.type === 'submenu' && one.title === PHASES_MENU)
    return row?.type === 'submenu' ? row.rows.map((one) => (one.type === 'command' ? one.id : one.type)) : null
  }
  const resting = { enabled: () => false }

  it('in the Factory menu: the way to the first phases, the roadmap, then the five rows of the phases’ window and of what stays of it', () => {
    expect(staticCommandIds(phasesOf(FACTORY_MENUS, 'factory'))).toEqual(['phase.start', 'roadmap.show', ...WINDOW])
  })

  it('in Basic’s Flow: the same rows but the roadmap’s, each the very row of the Factory menu; one row of Flow under a line of its own, after the live feed and above the breakpoints', () => {
    const inFlow = phasesOf(MENUS, 'flow')
    expect(staticCommandIds(inFlow)).toEqual(['phase.start', ...WINDOW])
    const inFactory = phasesOf(FACTORY_MENUS, 'factory')
    for (const row of inFlow) expect(inFactory.some((one) => one === row), row.type === 'command' ? row.id : row.type).toBe(true)
    const rows = menu('flow').map((entry) => (entry.type === 'command' ? entry.id : entry.type === 'submenu' ? entry.label : entry.type))
    const at = rows.indexOf(PHASES_MENU)
    expect(rows.slice(at - 2, at + 3)).toEqual(['flow.liveFeed', 'separator', PHASES_MENU, 'separator', 'debug.breakpoint'])
    // One level down only: no menu of Basic has a row of phases among its own rows.
    for (const spec of MENUS) expect(spec.entries.filter((entry) => entry.type === 'command' && entry.id.startsWith('phase.')), spec.label).toEqual([])
  })

  it('in Basic’s Flow: "Phases" is a row only while a row under it is, and under it stand the rows that can run now, never a grey one', () => {
    expect(met([])).toBeNull()
    // A drawing with no phases has no window to show, hide or move.
    expect(met([command('phase.start'), ...WINDOW.map((id) => command(id, resting))])).toEqual(['phase.start'])
    // With phases and the window in sight where it stands: the row that hides it, never the row that shows it beside.
    expect(met([command('phase.start'), command('phase.window', resting), command('phase.windowHide'), command('phase.windowMove'), command('phase.windowHome', resting)])).toEqual(['phase.start', 'phase.windowHide', 'phase.windowMove'])
    // Put away after it was moved: the row that shows it and the row that returns it to its place.
    expect(met([command('phase.start'), command('phase.window'), command('phase.windowHide', resting), command('phase.windowMove'), command('phase.windowHome')])).toEqual(['phase.start', 'phase.window', 'phase.windowMove', 'phase.windowHome'])
  })
})

describe('a breakpoint’s two rows of Basic’s Flow menu', () => {
  it('close the menu after a line of their own, each by its command’s own title as it stands, with the key it shows (a Mac reaches it without fn)', () => {
    const two = [
      command('debug.breakpoint', { title: 'Clear the breakpoint', group: 'Flow', keys: ['F9', 'Alt+P'] }),
      command('debug.breakpoints.clearAll', { title: 'Clear all breakpoints', group: 'Flow', keys: ['Shift+Mod+F9'] }),
    ]
    const rows = resolveMenu(menu('flow'), context(two))
    expect(rows.slice(-3).map((row) => (row.type === 'command' ? [row.id, row.title, row.chord] : row.type))).toEqual([
      'separator',
      ['debug.breakpoint', 'Clear the breakpoint', 'Alt+P'],
      ['debug.breakpoints.clearAll', 'Clear all breakpoints', 'Shift+Mod+F9'],
    ])
  })

  it('are no rows of the AI factory bar’s menus but under "Breakpoints": Flow is not on that bar', () => {
    expect(FACTORY_MENUS.some((spec) => spec.id === 'flow')).toBe(false)
  })
})

describe('the AI factory interface: the Factory menu where Flow is', () => {
  /**
   * The commands of docs/design/ai-factory-core.md, 7.1, with the titles and chords of its table; the lens in
   * place of "what the shapes show", with the lenses of docs/design/ai-factory-spec.md, 2.7.
   */
  const SHARED: Array<[id: string, title: string, keys?: string[]]> = [
    ['factory.interface.basic', 'Use the Basic interface', ['Shift+0']],
    ['factory.interface.factory', 'Use the AI factory interface (the view that was open last)'],
    ['factory.view.build', 'Go to Build', ['Shift+1']],
    ['factory.view.story', 'Go to Story', ['Shift+2']],
    ['factory.view.simulate', 'Go to Simulate', ['Shift+3']],
    ['factory.view.observe', 'Go to Observe', ['Shift+4']],
    ['factory.panel', "Show this view's panel (again: back to Design)", ['Shift+J']],
    ['factory.dock', DOCK_TITLE, ['Y']],
    ['factory.present', 'Present', ['Shift+5']],
    ['factory.lens.next', `${SHAPES_SHOW}: the next one`, ['9']],
    ['factory.lens.none', `${SHAPES_SHOW}: nothing`],
    ['factory.lens.setup', `${SHAPES_SHOW}: numbers`],
    ['factory.lens.by', `${SHAPES_SHOW}: who does the work`],
    ['factory.lens.memory', `${SHAPES_SHOW}: memory and context`],
    ['factory.lens.unattended', `${SHAPES_SHOW}: what runs by itself`],
    ['factory.lens.record', `${SHAPES_SHOW}: what leaves a record`],
    ['factory.lens.people', `${SHAPES_SHOW}: people`],
    ['factory.lens.waiting', `${SHAPES_SHOW}: waiting`],
    ['factory.lens.load', `${SHAPES_SHOW}: how busy`],
    ['factory.lens.cost', `${SHAPES_SHOW}: cost`],
    ['factory.lens.time', `${SHAPES_SHOW}: time`],
    ['factory.lens.outcomes', `${SHAPES_SHOW}: outcomes`],
    ['factory.lens.teams', `${SHAPES_SHOW}: teams`],
    ['run.toggle', 'Play or pause the scenario', ['P']],
    ['run.restart', 'Back to the start', ['Shift+P']],
    ['run.stepForward', 'Next step', ["'"]],
    ['run.stepBack', 'Previous step', [';']],
    ['run.faster', 'Faster', ['.']],
    ['run.slower', 'Slower', [',']],
    ['run.sendOne', 'Send one piece of work now', ['E']],
    ['run.follow', `${FOLLOW_TITLE} (again: stop following)`, ['8']],
    ['run.compare', COMPARE_AS_DRAWN_TITLE, ['Shift+M']],
    ['run.again', RUN_AGAIN_TITLE],
    ['run.keep', 'Keep this run to compare with later'],
    ['run.save', 'Save this run as a file'],
    ['scenario.pick', 'Choose a scenario', ['\\']],
    ['scenario.next', 'Next scenario', ["Shift+'"]],
    ['scenario.previous', 'Previous scenario', ['Shift+;']],
    ['scenario.new', 'New scenario'],
    ['scenario.duplicate', 'Duplicate the scenario'],
    ['scenario.rename', 'Rename the scenario'],
    ['scenario.delete', 'Delete the scenario'],
  ]

  function shared(extra: (id: string) => Partial<Command> = () => ({})): Command[] {
    return SHARED.map(([id, title, keys]) => command(id, { title, group: 'Factory', keys, ...extra(id) }))
  }

  /** The hidden twins that take PageDown and PageUp: commands, and never rows. */
  const TWINS = [
    command('run.stepForward.page', { title: 'Next step', keys: ['PageDown'], hidden: true }),
    command('run.stepBack.page', { title: 'Previous step', keys: ['PageUp'], hidden: true }),
  ]

  const VIEW_COMMANDS = [
    command('story.record', { title: 'Record steps by clicking', keys: ['Shift+6'] }),
    command('build.problems', { title: 'Show what to fix', keys: ['Shift+6'] }),
    command('story.present', { title: 'Present the story', keys: ['Shift+9'], enabled: () => false }),
    command('story.present.twin', { title: 'Present the story', hidden: true }),
    command('simulate.double', { title: 'Double the arrivals' }),
    command('observe.failures', { title: 'Failures first', checked: () => true }),
    // Not a view's: the name only begins the same way.
    command('storyboard.open', { title: 'Open the storyboard' }),
  ]

  function factoryMenu(): MenuEntry[] {
    const spec = FACTORY_MENUS.find((m) => m.id === 'factory')
    if (!spec) throw new Error('No Factory menu')
    return spec.entries
  }

  function place(over: Partial<FactoryPlace> = {}): FactoryPlace {
    return { appMode: 'factory', view: 'build', lens: 'setup', dockOpen: false, ...over }
  }

  /** One line for each row: a command by its id, a submenu by its name and what is in it. */
  function outline(rows: MenuRow[]): unknown[] {
    return rows.map((row) =>
      row.type === 'command' ? row.id : row.type === 'submenu' ? [row.title, outline(row.rows)] : row.type,
    )
  }

  it('is the bar of Basic with one menu changed: Factory where Flow is', () => {
    expect(FACTORY_MENUS.map((m) => m.label)).toEqual(['File', 'Edit', 'Insert', 'Arrange', 'Layers', 'View', 'Factory', 'Agent', 'Help'])
    FACTORY_MENUS.forEach((spec, i) => {
      if (spec.id === 'factory') expect(MENUS[i].id).toBe('flow')
      else expect(spec, spec.label).toBe(MENUS[i])
    })
    expect(menusFor('basic')).toBe(MENUS)
    expect(menusFor('factory')).toBe(FACTORY_MENUS)
    // Basic's bar has no Factory menu, and the AI factory's no Flow menu.
    expect(MENUS.map((m) => m.id)).not.toContain('factory')
    expect(FACTORY_MENUS.map((m) => m.id)).not.toContain('flow')
  })

  it('names only commands of the factory, the run, its breakpoints and the scenario, none of them twice', () => {
    const ids = staticCommandIds(factoryMenu())
    for (const id of ids) expect(['factory', 'run', 'debug', 'scenario', 'startEnd', 'phase', 'roadmap'], id).toContain(id.split('.')[0])
    expect(new Set(ids).size).toBe(ids.length)
    // And nothing of Basic's data flow.
    expect(ids.some((id) => id.startsWith('flow.'))).toBe(false)
  })

  it('has no row for a command that does not exist yet, and is off the bar until one does', () => {
    expect(resolveMenu(factoryMenu(), context())).toEqual([])
    // The only menu that waits like this: every other one keeps its shape, greyed out.
    expect(FACTORY_MENUS.filter((m) => m.whenFilled).map((m) => m.id)).toEqual(['factory'])
    expect(MENUS.some((m) => m.whenFilled)).toBe(false)

    // The rows that have their command are there, in their places, and nothing else is.
    const some = [command('run.toggle', { keys: ['P'] }), command('scenario.new'), command('factory.lens.cost'), command('factory.view.story')]
    const rows = resolveMenu(factoryMenu(), { ...context(some), factory: place() })
    expect(outline(rows)).toEqual([
      [VIEWS_MENU, ['factory.view.story']],
      'separator',
      ['Scenario', ['scenario.new']],
      'separator',
      'run.toggle',
      'separator',
      [SHAPES_SHOW, ['factory.lens.cost']],
    ])
    expectTidy(rows)
    for (const id of commandIdsIn(rows)) expect(findCommand(rows, id).enabled, id).toBe(true)
  })

  it('is on the bar from the moment one of its commands exists; every other menu always is', () => {
    const ids = (specs: MenuSpec[], commands: Command[]) => menusOnBar(specs, context(commands)).map((m) => m.id)
    expect(ids(FACTORY_MENUS, [])).toEqual(['file', 'edit', 'insert', 'arrange', 'layers', 'view', 'agent', 'help'])
    expect(ids(FACTORY_MENUS, [command('run.toggle')])).toEqual(['file', 'edit', 'insert', 'arrange', 'layers', 'view', 'factory', 'agent', 'help'])
    // A view's own command is enough, and so is one thing the shapes can show.
    expect(ids(FACTORY_MENUS, [command('observe.failures')])).toContain('factory')
    expect(ids(FACTORY_MENUS, [command('factory.lens.load')])).toContain('factory')
    // The interface commands have their rows in the View menu: they do not fill this one.
    expect(ids(FACTORY_MENUS, [command('factory.interface.basic'), command('factory.interface.factory')])).not.toContain('factory')
    // Basic's nine are there whatever is registered, as they always were.
    expect(ids(MENUS, [])).toEqual(MENUS.map((m) => m.id))
    expect(ids(MENUS, shared())).toEqual(MENUS.map((m) => m.id))
  })

  it('is in the order of the design: views, scenario, playback and presenting, the run, the lens, the dock, then each view', () => {
    const rows = resolveMenu(factoryMenu(), { ...context([...shared(), ...TWINS, ...VIEW_COMMANDS]), factory: place() })
    expect(outline(rows)).toEqual([
      [VIEWS_MENU, ['factory.view.build', 'factory.view.story', 'factory.view.simulate', 'factory.view.observe']],
      'separator',
      [
        'Scenario',
        ['scenario.pick', 'scenario.next', 'scenario.previous', 'separator', 'scenario.new', 'scenario.duplicate', 'scenario.rename', 'scenario.delete'],
      ],
      'separator',
      'run.toggle',
      'run.restart',
      'run.stepForward',
      'run.stepBack',
      'run.faster',
      'run.slower',
      'run.sendOne',
      'factory.present',
      'separator',
      ['This run', ['run.follow', 'run.compare', 'run.again', 'run.keep', 'run.save']],
      [
        SHAPES_SHOW,
        [
          'factory.lens.none',
          'factory.lens.setup',
          'factory.lens.by',
          'factory.lens.memory',
          'factory.lens.unattended',
          'factory.lens.record',
          'factory.lens.people',
          'factory.lens.waiting',
          'factory.lens.load',
          'factory.lens.cost',
          'factory.lens.time',
          'factory.lens.outcomes',
          'factory.lens.teams',
          'separator',
          'factory.lens.next',
        ],
      ],
      'factory.dock',
      'separator',
      ['Build', ['build.problems']],
      ['Story', ['story.record', 'story.present']],
      ['Simulate', ['simulate.double']],
      ['Observe', ['observe.failures']],
    ])
    expectTidy(rows)
  })

  describe('what work waits for, and the fifth view (ai-factory-toc.md, T2.6, T3.1 and T7)', () => {
    /** The three shared commands that have a row, as the registry has them once the fifth view is on the strip. */
    const WAITS = [
      command('factory.waits', { title: WAITS_TITLE, keys: ['Alt+W'], checked: () => true }),
      command('factory.waits.next', { title: 'Go to what holds work up now', keys: ['Alt+G'], enabled: () => false }),
      command('factory.waits.previous', { title: 'Go to what holds work up now: the one before' }),
      command('factory.stream', { title: PLAY_ALL_TITLE }),
    ]
    const FIFTH = [
      command('factory.view.bottleneck', { title: 'Go to Bottleneck', keys: ['Alt+Shift+5'] }),
      command('bottleneck.go', { title: 'Go to the bottleneck', keys: ['Shift+Y'] }),
      command('bottleneck.prove', { title: 'Prove it' }),
    ]

    it('has its rows under "This run", after the run’s own: the switch ticked, the way there with its chord, the whole stream', () => {
      const rows = resolveMenu(factoryMenu(), { ...context([...shared(), ...WAITS]), factory: place() })
      expect(outline(findSubmenu(rows, 'This run').rows)).toEqual([
        'run.follow',
        'run.compare',
        'run.again',
        'run.keep',
        'run.save',
        'separator',
        'factory.waits',
        'factory.waits.next',
        'factory.stream',
      ])
      // The row says its command's title (T2.6), ticked by its command while the signs are on.
      expect(findCommand(rows, 'factory.waits')).toEqual({ type: 'command', id: 'factory.waits', title: WAITS_TITLE, chord: 'Alt+W', enabled: true, checked: true })
      expect(findCommand(rows, 'factory.waits.next')).toEqual({ type: 'command', id: 'factory.waits.next', title: 'Go to what holds work up now', chord: 'Alt+G', enabled: false })
      expect(findCommand(rows, 'factory.stream')).toEqual({ type: 'command', id: 'factory.stream', title: PLAY_ALL_TITLE, enabled: true })
      // The way back has no chord and no row: the menu teaches the key, and the palette has both.
      expect(commandIdsIn(rows)).not.toContain('factory.waits.previous')
      // The menu itself is as it was: nothing of it stands beside the views, the playback or the lens.
      expect(outline(rows).filter((row) => typeof row === 'string' && row.startsWith('factory.waits'))).toEqual([])
      expectTidy(rows)
    })

    it('says why the way there is greyed, in the command’s words, as the rest of the menu does', () => {
      const why = (c: Command): string | undefined => (c.id === 'factory.waits.next' ? 'Play a scenario first (P)' : undefined)
      const lookup: CommandLookup = { ...lookupOf([...shared(), ...WAITS]), why }
      const rows = resolveMenu(factoryMenu(), { ...context(), lookup, factory: place() })
      expect(findCommand(rows, 'factory.waits.next')).toMatchObject({ enabled: false, reason: 'Play a scenario first (P)' })
    })

    it('has no row for a command that is kept out of the palette: the stream before the fifth view has its tab', () => {
      const hidden = WAITS.map((c) => (c.id === 'factory.stream' ? { ...c, hidden: true, enabled: () => false } : c))
      const rows = resolveMenu(factoryMenu(), { ...context([...shared(), ...hidden]), factory: place() })
      expect(outline(findSubmenu(rows, 'This run').rows).slice(-3)).toEqual(['separator', 'factory.waits', 'factory.waits.next'])
      // Any row of any menu: a command that is nobody's yet is not offered, greyed or otherwise.
      const view = resolveMenu(menu('view'), context([command('view.grid', { hidden: true })]))
      expect(commandIdsIn(view)).not.toContain('view.grid')
      expectTidy(view)
    })

    it('with no run to speak of the three are alone under "This run", with no separator left over', () => {
      const rows = resolveMenu(factoryMenu(), { ...context(WAITS), factory: place() })
      expect(outline(rows)).toEqual([['This run', ['factory.waits', 'factory.waits.next', 'factory.stream']]])
      expectTidy(rows)
    })

    it('offers the fifth view after the four once its command can run, ticked while it is open, and its commands in a submenu under its name', () => {
      const rows = resolveMenu(factoryMenu(), { ...context([...shared(), ...FIFTH]), factory: place({ view: 'bottleneck' }) })
      expect(outline(rows).slice(0, 2)).toEqual([[VIEWS_MENU, ['factory.view.build', 'factory.view.story', 'factory.view.simulate', 'factory.view.observe', 'factory.view.bottleneck']], 'separator'])
      expect(findCommand(rows, 'factory.view.bottleneck')).toEqual({ type: 'command', id: 'factory.view.bottleneck', title: 'Bottleneck view', chord: 'Alt+Shift+5', enabled: true, checked: true })
      expect(findCommand(rows, 'factory.view.build').checked).toBe(false)
      expect(outline(rows).at(-1)).toEqual(['Bottleneck', ['bottleneck.go', 'bottleneck.prove']])
      expect(findCommand(rows, 'bottleneck.go')).toMatchObject({ title: 'Go to the bottleneck', chord: 'Shift+Y' })
      // Until the view has its tab its command cannot run and is hidden: no row, and no submenu for commands that are hidden with it.
      const waiting = FIFTH.map((c) => ({ ...c, hidden: true, enabled: () => false }))
      const before = resolveMenu(factoryMenu(), { ...context([...shared(), ...waiting]), factory: place() })
      expect(commandIdsIn(before).filter((id) => id.includes('bottleneck'))).toEqual([])
      expect(before.filter((row) => row.type === 'submenu').map((row) => row.title)).not.toContain('Bottleneck')
    })

    it('names every view by the word on its tab: the row "… view" and the submenu', () => {
      const all = [...shared(), ...FIFTH, ...VIEW_COMMANDS]
      const rows = resolveMenu(factoryMenu(), { ...context(all), factory: place() })
      // Movie has its row in "Views"; its commands, and so its submenu, come with its second sitting. Phases has its row there too and no commands of its own.
      for (const view of FACTORY_VIEWS.filter((one) => one !== 'movie' && one !== 'phases')) {
        const name = FACTORY_VIEW_INFO[view].name
        expect(findCommand(rows, `factory.view.${view}`).title, view).toBe(`${name} view`)
        expect(findSubmenu(rows, name).rows.length, view).toBeGreaterThan(0)
      }
    })
  })

  it('shows every row with the chord of its command', () => {
    const rows = resolveMenu(factoryMenu(), { ...context([...shared(), ...VIEW_COMMANDS]), factory: place() })
    const listed = commandIdsIn(rows)
    for (const [id, , keys] of SHARED) {
      if (!listed.includes(id)) continue
      const row = findCommand(rows, id)
      if (keys) expect(row.chord, id).toBe(keys[0])
      else expect(row, id).not.toHaveProperty('chord')
    }
    // Every shared command has its row here, but for the three that have theirs in View > Interface: the two
    // interfaces (also the switch of the top bar) and the view's panel (a tab of the side panel).
    const absent = SHARED.map(([id]) => id).filter((id) => !listed.includes(id))
    expect(absent).toEqual(['factory.interface.basic', 'factory.interface.factory', 'factory.panel'])
    expect(findCommand(rows, 'story.record')).toMatchObject({ title: 'Record steps by clicking', chord: 'Shift+6', enabled: true })
    expect(findCommand(rows, 'story.present')).toMatchObject({ chord: 'Shift+9', enabled: false })
  })

  it('names the comparison as the registry does: with a what-if on the stage it is with no what-if', () => {
    const titled = (title: string): string =>
      findCommand(resolveMenu(factoryMenu(), { ...context(shared((id) => (id === 'run.compare' ? { title } : {}))), factory: place() }), 'run.compare').title
    expect(titled(COMPARE_AS_DRAWN_TITLE)).toBe(COMPARE_AS_DRAWN_TITLE)
    expect(titled('Compare with no what-if')).toBe('Compare with no what-if')
  })

  it('words its rows for a menu: short where the command says more than a row can hold', () => {
    const rows = resolveMenu(factoryMenu(), { ...context(shared()), factory: place() })
    const titles = Object.fromEntries(commandIdsIn(rows).map((id) => [id, findCommand(rows, id).title]))
    expect(titles).toMatchObject({
      'factory.view.build': 'Build view',
      'factory.view.story': 'Story view',
      'factory.view.simulate': 'Simulate view',
      'factory.view.observe': 'Observe view',
      'run.toggle': 'Play or pause',
      'run.sendOne': 'Send one piece of work',
      'run.follow': 'Follow a piece of work',
      'run.compare': COMPARE_AS_DRAWN_TITLE,
      'run.again': 'Run it again',
      'run.keep': 'Keep this run',
      'run.save': 'Save this run',
      'factory.dock': DOCK_TITLE,
      'factory.present': 'Present',
      // The lenses by the registry's titles after the stem: they read as the names of the specification's 2.7.
      'factory.lens.next': 'The next one',
      'factory.lens.none': 'Nothing',
      'factory.lens.setup': 'Numbers',
      'factory.lens.by': 'Who does the work',
      'factory.lens.memory': 'Memory and context',
      'factory.lens.unattended': 'What runs by itself',
      'factory.lens.record': 'What leaves a record',
      'factory.lens.people': 'People',
      'factory.lens.waiting': 'Waiting',
      'factory.lens.load': 'How busy',
      'factory.lens.cost': 'Cost',
      'factory.lens.time': 'Time',
      'factory.lens.outcomes': 'Outcomes',
      'factory.lens.teams': 'Teams',
      // The rest go by the registry, so the menu, the palette and the cheat sheet call them the same thing.
      'run.restart': 'Back to the start',
      'run.stepForward': 'Next step',
      'run.stepBack': 'Previous step',
      'run.faster': 'Faster',
      'run.slower': 'Slower',
      'scenario.pick': 'Choose a scenario',
      'scenario.next': 'Next scenario',
      'scenario.previous': 'Previous scenario',
      'scenario.new': 'New scenario',
      'scenario.duplicate': 'Duplicate the scenario',
      'scenario.rename': 'Rename the scenario',
      'scenario.delete': 'Delete the scenario',
    })
    const renamed = resolveMenu(factoryMenu(), { ...context(shared((id) => (id === 'run.restart' ? { title: 'Rewind' } : {}))), factory: place() })
    expect(findCommand(renamed, 'run.restart').title).toBe('Rewind')
    // No row says "station", "link" or "queue", and none says "mode".
    for (const title of Object.values(titles)) expect(title).not.toMatch(/station|link|queue|mode/i)
  })

  it('ticks the open view, its lens and its dock, also when the commands do not report', () => {
    const ctx = { ...context(shared()), factory: place({ view: 'simulate', lens: 'waiting', dockOpen: true }) }
    const rows = resolveMenu(factoryMenu(), ctx)
    const ticked = commandIdsIn(rows).filter((id) => findCommand(rows, id).checked === true)
    expect(ticked).toEqual(['factory.view.simulate', 'factory.lens.waiting', 'factory.dock'])
    // Each of the two groups reads as a choice of one: every row of it can be ticked.
    for (const view of ['build', 'story', 'simulate', 'observe']) expect(findCommand(rows, `factory.view.${view}`).checked).toBeTypeOf('boolean')
    const lenses = findSubmenu(rows, SHAPES_SHOW).rows.filter((r): r is CommandRow => r.type === 'command' && r.id !== 'factory.lens.next')
    expect(lenses).toHaveLength(FACTORY_LENSES.length)
    for (const row of lenses) expect(row.checked, row.id).toBeTypeOf('boolean')
    // Stepping to the next one is not a state, and neither is a command of the playback.
    expect(findCommand(rows, 'factory.lens.next')).not.toHaveProperty('checked')
    expect(findCommand(rows, 'run.restart')).not.toHaveProperty('checked')

    const closed = resolveMenu(factoryMenu(), { ...ctx, factory: place({ view: 'observe', lens: 'none' }) })
    expect(commandIdsIn(closed).filter((id) => findCommand(closed, id).checked === true)).toEqual(['factory.view.observe', 'factory.lens.none'])
    expect(findCommand(closed, 'factory.dock').checked).toBe(false)
    // Present is a state too: ticked while the stage is being presented, and plainly not otherwise.
    expect(findCommand(closed, 'factory.present').checked).toBe(false)
    const presenting = resolveMenu(factoryMenu(), { ...ctx, factory: place({ presenting: true }) })
    expect(findCommand(presenting, 'factory.present').checked).toBe(true)
  })

  it('takes a tick from the command when the command reports one', () => {
    const reporting = shared((id) => {
      if (id === 'factory.view.story') return { checked: () => true }
      if (id === 'factory.view.build') return { checked: () => false }
      if (id === 'factory.lens.cost') return { checked: () => true }
      if (id === 'factory.lens.setup') return { checked: () => false }
      if (id === 'run.toggle') return { checked: () => true }
      if (id === 'run.follow') return { checked: () => false }
      return {}
    })
    const rows = resolveMenu(factoryMenu(), { ...context(reporting), factory: place() })
    expect(commandIdsIn(rows).filter((id) => findCommand(rows, id).checked === true)).toEqual(['factory.view.story', 'run.toggle', 'factory.lens.cost'])
    expect(findCommand(rows, 'run.follow').checked).toBe(false)
  })

  it('ticks nothing on its own account without knowing where the app is', () => {
    const rows = resolveMenu(factoryMenu(), context(shared()))
    for (const id of commandIdsIn(rows)) expect(findCommand(rows, id), id).not.toHaveProperty('checked')
  })

  it("gives each view a submenu of its own commands, in the order they were registered, and none to a view that has none", () => {
    const some = [command('factory.dock'), ...TWINS, ...VIEW_COMMANDS.filter((c) => !c.id.startsWith('simulate.') && !c.id.startsWith('build.'))]
    const rows = resolveMenu(factoryMenu(), { ...context(some), factory: place() })
    expect(outline(rows)).toEqual(['factory.dock', 'separator', ['Story', ['story.record', 'story.present']], ['Observe', ['observe.failures']]])
    // A twin that is kept out of the palette has no row, and neither has a command whose name only starts alike.
    const ids = commandIdsIn(rows)
    expect(ids).not.toContain('story.present.twin')
    expect(ids).not.toContain('storyboard.open')
    expect(ids).not.toContain('run.stepForward.page')
    expect(findCommand(rows, 'observe.failures')).toEqual({ type: 'command', id: 'observe.failures', title: 'Failures first', enabled: true, checked: true })
  })

  it('offers the two interfaces at the head of View > Interface, the one in use ticked', () => {
    // In Basic the registry lets only the interfaces and the views run, of all that is shared (7.1).
    const heldBackInBasic = (id: string): Partial<Command> => (/^factory\.(interface|view)\./.test(id) ? {} : { enabled: () => false })
    const basic = { ...context(shared(heldBackInBasic)), factory: place({ appMode: 'basic' }) }
    const rows = findSubmenu(resolveMenu(menu('view'), basic), 'Interface').rows
    expect(rows.map((r) => (r.type === 'command' ? [r.id, r.title, r.chord, r.checked] : r.type))).toEqual([
      ['factory.interface.factory', 'AI factory', undefined, false],
      ['factory.interface.basic', 'Basic', 'Shift+0', true],
      'separator',
      // The side panel's row has no words of its own either: they are its command's (src/ui/sidePanel/words.ts).
      ['view.panel.side', 'view.panel.side', undefined, undefined],
      ['view.panel.layers', 'Show layers panel', undefined, undefined],
      ['view.panel.inspector', 'Show properties panel', undefined, undefined],
      ['view.gizmo', 'view.gizmo', undefined, undefined],
      'separator',
      ['view.theme', 'Switch theme', undefined, undefined],
      'separator',
      // No command stands behind this row here, and the row has no words of its own: they are the command's.
      ['view.ui', 'view.ui', undefined, undefined],
    ])
    const factory = findSubmenu(resolveMenu(menu('view'), { ...context(shared()), factory: place() }), 'Interface').rows
    expect(findCommand(factory, 'factory.interface.factory').checked).toBe(true)
    expect(findCommand(factory, 'factory.interface.basic').checked).toBe(false)
    // The same View menu in both interfaces: it is one spec.
    expect(FACTORY_MENUS.find((m) => m.id === 'view')).toBe(MENUS.find((m) => m.id === 'view'))
  })

  it('has a row for the view’s own panel in View > Interface, beside the other panels, in AI factory alone', () => {
    // As the registry has it: the command can run in AI factory and never in Basic.
    let appMode: FactoryPlace['appMode'] = 'factory'
    let open = false
    const commands = shared((id) => (id === 'factory.panel' ? { title: 'Show this view’s panel', enabled: () => appMode === 'factory', checked: () => open } : {}))
    const rowsIn = (mode: FactoryPlace['appMode']) => {
      appMode = mode
      return findSubmenu(resolveMenu(menu('view'), { ...context(commands), factory: place({ appMode: mode }) }), 'Interface').rows
    }
    const factory = rowsIn('factory')
    expect(commandIdsIn(factory)).toEqual(['factory.interface.factory', 'factory.interface.basic', 'view.panel.side', 'view.panel.layers', 'view.panel.inspector', 'factory.panel', 'view.gizmo', 'view.theme', 'view.ui'])
    expect(findCommand(factory, 'factory.panel')).toEqual({ type: 'command', id: 'factory.panel', title: 'Show this view’s panel', chord: 'Shift+J', enabled: true, checked: false })
    // Ticked while the view's own tab is the one in front, as its command reports.
    open = true
    expect(findCommand(rowsIn('factory'), 'factory.panel').checked).toBe(true)
    expectTidy(factory)

    // Basic has no views: no row, greyed or otherwise, and the submenu is the one it had.
    const basic = rowsIn('basic')
    expect(commandIdsIn(basic)).toEqual(['factory.interface.factory', 'factory.interface.basic', 'view.panel.side', 'view.panel.layers', 'view.panel.inspector', 'view.gizmo', 'view.theme', 'view.ui'])
    expectTidy(basic)
    // Nor before the command exists.
    expect(commandIdsIn(findSubmenu(resolveMenu(menu('view'), context()), 'Interface').rows)).not.toContain('factory.panel')
  })

  it('ends View > Interface with "Put the window back as it opens" in AI factory alone: Basic’s menu is as it was', () => {
    // As the registry has it: the command can run in AI factory and never in Basic.
    let appMode: FactoryPlace['appMode'] = 'factory'
    const commands = [...shared(), command('view.windowBack', { title: 'Put the window back as it opens', enabled: () => appMode === 'factory' })]
    const rowsIn = (mode: FactoryPlace['appMode']) => {
      appMode = mode
      return findSubmenu(resolveMenu(menu('view'), { ...context(commands), factory: place({ appMode: mode }) }), 'Interface').rows
    }
    const factory = rowsIn('factory')
    expect(factory.slice(-3).map((row) => (row.type === 'command' ? row.id : row.type))).toEqual(['view.ui', 'separator', 'view.windowBack'])
    expect(findCommand(factory, 'view.windowBack')).toMatchObject({ title: 'Put the window back as it opens', enabled: true })
    expectTidy(factory)
    const basic = rowsIn('basic')
    expect(commandIdsIn(basic).slice(-2)).toEqual(['view.theme', 'view.ui'])
    expectTidy(basic)
  })

  describe('the submenu of the lenses (the specification, 2.7)', () => {
    const lensRows = (commands: Command[], over: Partial<FactoryPlace> = {}) =>
      findSubmenu(resolveMenu(factoryMenu(), { ...context(commands), factory: place(over) }), SHAPES_SHOW).rows

    it('lists the lenses in the order of 2.7, each by the registry’s title after the stem, then the step to the next one with its key', () => {
      const rows = lensRows(shared())
      expect(rows.map((r) => (r.type === 'command' ? `${r.title}${r.chord ? ` (${r.chord})` : ''}` : r.type))).toEqual([
        'Nothing',
        'Numbers',
        'Who does the work',
        'Memory and context',
        'What runs by itself',
        'What leaves a record',
        'People',
        'Waiting',
        'How busy',
        'Cost',
        'Time',
        'Outcomes',
        'Teams',
        'separator',
        'The next one (9)',
      ])
      // No submenu is called "On shapes" any more, and no row says "overlay".
      const all = resolveMenu(factoryMenu(), { ...context(shared()), factory: place() })
      expect(all.some((r) => r.type === 'submenu' && r.title === 'On shapes')).toBe(false)
      for (const id of commandIdsIn(all)) expect(findCommand(all, id).title, id).not.toMatch(/overlay|on shapes/i)
    })

    it('holds after the lenses, as it always did, what the lens “Teams” is set and seen by: “Set the team…” under a line of its own, the lanes by team and the way back; those three are a list of their own, and the list of the lenses alone ends in the step to the next one', () => {
      const teams = [command(SET_TEAM_ID, { title: 'Set the team…' }), command(LANES_TEAM_ID, { title: 'Arrange in lanes by team' }), command(LANES_BACK_ID, { title: 'Put the shapes back as before the lanes' })]
      const said = (rows: MenuRow[]) => rows.map((r) => (r.type === 'command' ? r.title : r.type))
      const whole = said(lensRows([...shared(), ...teams]))
      expect(whole).toHaveLength(FACTORY_LENSES.length + 6)
      expect(whole.slice(-6)).toEqual(['separator', 'The next one', 'separator', 'Set the team…', 'Arrange in lanes by team', 'Put the shapes back as before the lanes'])
      const ctx = { ...context([...shared(), ...teams]), factory: place() }
      expect(said(resolveMenu([{ type: 'list', source: 'lenses' }], ctx))).toEqual(whole.slice(0, -4))
      // Alone, the three stand without the line that parts them from the lenses.
      expect(said(resolveMenu([{ type: 'list', source: 'lensTeams' }], ctx))).toEqual(whole.slice(-3))
    })

    it('says a lens as the registry does: a new name there is the name here, and a title of another form is kept whole', () => {
      const renamed = shared((id) => (id === 'factory.lens.load' ? { title: `${SHAPES_SHOW}: how full` } : id === 'factory.lens.cost' ? { title: 'What it costs' } : {}))
      const rows = lensRows(renamed)
      expect(findCommand(rows, 'factory.lens.load').title).toBe('How full')
      expect(findCommand(rows, 'factory.lens.cost').title).toBe('What it costs')
    })

    it('ticks the lens in use: the command’s own answer first, else the open view’s lens', () => {
      const ticked = (rows: MenuRow[]) => commandIdsIn(rows).filter((id) => findCommand(rows, id).checked === true)
      expect(ticked(lensRows(shared(), { lens: 'memory' }))).toEqual(['factory.lens.memory'])
      // The tick follows key 9: the store's lens for the open view is all it reads.
      expect(ticked(lensRows(shared(), { lens: 'unattended' }))).toEqual(['factory.lens.unattended'])
      const reporting = shared((id) => (id === 'factory.lens.time' ? { checked: () => true } : id === 'factory.lens.memory' ? { checked: () => false } : {}))
      expect(ticked(lensRows(reporting, { lens: 'memory' }))).toEqual(['factory.lens.time'])
    })

    it('greys a lens that cannot run and says why, in the command’s words', () => {
      const needsRun = new Set(['waiting', 'load', 'cost', 'time', 'outcomes'].map((lens) => `factory.lens.${lens}`))
      const commands = shared((id) => (needsRun.has(id) ? { enabled: () => false } : {}))
      const lookup: CommandLookup = { ...lookupOf(commands), why: (c) => (needsRun.has(c.id) ? 'Play the scenario first (P)' : undefined) }
      const rows = findSubmenu(resolveMenu(factoryMenu(), { ...context(), lookup, factory: place() }), SHAPES_SHOW).rows
      const greyed = rows.filter((r): r is CommandRow => r.type === 'command' && !r.enabled)
      expect(greyed.map((r) => r.id)).toEqual([...needsRun])
      for (const row of greyed) expect(row.reason, row.id).toBe('Play the scenario first (P)')
      // A row that can run has no reason, whatever the lookup would say.
      expect(findCommand(rows, 'factory.lens.memory')).not.toHaveProperty('reason')
    })

    it('has no row for a lens nothing can switch to yet, and no step to the next one before its command exists', () => {
      const rows = lensRows([command('factory.lens.cost', { title: `${SHAPES_SHOW}: cost` }), command('factory.lens.by', { title: `${SHAPES_SHOW}: who does the work` })])
      expect(rows.map((r) => (r.type === 'command' ? r.title : r.type))).toEqual(['Who does the work', 'Cost'])
    })
  })

  describe('a breakpoint’s three commands (src/ui/breakpoints)', () => {
    const three = (): Command[] => [
      command('debug.breakpoint', { title: 'Clear the breakpoint', group: 'Factory', keys: ['F9', 'Alt+P'] }),
      command('debug.breakpoints.clearAll', { title: 'Clear all breakpoints', group: 'Factory', keys: ['Shift+Mod+F9'] }),
      command('debug.toBreakpoint', { title: NEXT_TITLE, group: 'Factory', keys: ['Shift+F9', 'Alt+J'] }),
    ]

    it('stand under one row, "Breakpoints", after "This run": each says its command’s own title, as it stands, and the key it shows (a Mac reaches it without fn)', () => {
      const rows = resolveMenu(factoryMenu(), { ...context([...shared(), ...three()]), factory: place() })
      const submenus = rows.filter((r) => r.type === 'submenu').map((r) => r.title)
      expect(submenus[submenus.indexOf('This run') + 1]).toBe('Breakpoints')
      expect(findSubmenu(rows, 'Breakpoints').rows.map((r) => (r.type === 'command' ? [r.title, r.chord] : r.type))).toEqual([
        ['Clear the breakpoint', 'Alt+P'],
        ['Clear all breakpoints', 'Shift+Mod+F9'],
        [NEXT_TITLE, 'Alt+J'],
      ])
    })

    it('are no row of the menu until the commands are there', () => {
      const rows = resolveMenu(factoryMenu(), { ...context(shared()), factory: place() })
      expect(rows.filter((r) => r.type === 'submenu').map((r) => r.title)).not.toContain('Breakpoints')
    })
  })

  describe('the six commands that step a piece of work (src/ui/runDebug)', () => {
    const six = (): Command[] => [
      command('debug.card', { title: 'Step through a piece of work', group: 'Factory', keys: ['Alt+L'] }),
      command('debug.over', { title: 'Step over', group: 'Factory', keys: ['Alt+.', 'F8'] }),
      command('debug.into', { title: 'Step into', group: 'Factory', keys: ['Alt+Shift+.', 'F7'] }),
      command('debug.out', { title: 'Step out', group: 'Factory', keys: ['Alt+Shift+,', 'Shift+F8'] }),
      command('debug.back', { title: 'Step back', group: 'Factory', keys: ['Alt+,', 'Shift+F7'] }),
      command('debug.pov', { title: 'Follow its point of view', group: 'Factory', keys: ['Alt+V'] }),
    ]

    it('stand under one row of their own, the card first: each says its command’s own title and the key it shows (a Mac reaches it without fn)', () => {
      const rows = resolveMenu(factoryMenu(), { ...context([...shared(), ...six()]), factory: place() })
      const submenus = rows.filter((r) => r.type === 'submenu').map((r) => r.title)
      expect(submenus[submenus.indexOf('This run') + 1]).toBe(STEPPING_MENU)
      expect(findSubmenu(rows, STEPPING_MENU).rows.map((r) => (r.type === 'command' ? [r.title, r.chord] : r.type))).toEqual([
        ['Step through a piece of work', 'Alt+L'],
        ['Step over', 'Alt+.'],
        ['Step into', 'Alt+Shift+.'],
        ['Step out', 'Alt+Shift+,'],
        ['Step back', 'Alt+,'],
        ['Follow its point of view', 'Alt+V'],
      ])
    })

    it('are no row of the menu until the commands are there, and no row of any menu of Basic', () => {
      const rows = resolveMenu(factoryMenu(), { ...context(shared()), factory: place() })
      expect(rows.filter((r) => r.type === 'submenu').map((r) => r.title)).not.toContain(STEPPING_MENU)
      expect(MENUS.flatMap((spec) => staticCommandIds(spec.entries)).filter((id) => six().some((one) => one.id === id))).toEqual([])
    })
  })

  describe('Present (the specification, 2.8)', () => {
    it('closes the playback group, after "Send one piece of work", with Shift+5', () => {
      const rows = resolveMenu(factoryMenu(), { ...context(shared()), factory: place() })
      const ids = rows.map((r) => (r.type === 'command' ? r.id : r.type))
      const at = ids.indexOf('factory.present')
      expect(ids[at - 1]).toBe('run.sendOne')
      expect(ids[at + 1]).toBe('separator')
      expect(findCommand(rows, 'factory.present')).toEqual({ type: 'command', id: 'factory.present', title: 'Present', chord: 'Shift+5', enabled: true, checked: false })
    })

    it('is ticked while presenting, by its command or by where the app is', () => {
      let presenting = false
      const reporting = shared((id) => (id === 'factory.present' ? { checked: () => presenting } : {}))
      const read = () => findCommand(resolveMenu(factoryMenu(), { ...context(reporting), factory: place() }), 'factory.present').checked
      expect(read()).toBe(false)
      presenting = true
      expect(read()).toBe(true)
    })

    it('waits for its command, as every row of this menu does', () => {
      const without = shared().filter((c) => c.id !== 'factory.present')
      expect(commandIdsIn(resolveMenu(factoryMenu(), { ...context(without), factory: place() }))).not.toContain('factory.present')
    })
  })

  describe('a greyed row says why', () => {
    /** The registry's answer for the made-up commands below. */
    const WHY: Record<string, string> = {
      'run.follow': 'There is no run yet. Play the scenario first (P)',
      'run.keep': 'There is no run yet. Play the scenario first (P)',
      'run.save': 'There is no run yet. Play the scenario first (P)',
      'run.faster': 'This is the fastest a scenario plays',
      'story.record': 'Go to Story first (⇧2)',
      'story.present': 'Go to Story first (⇧2)',
    }

    function saying(commands: Command[]): MenuContext {
      const lookup: CommandLookup = { ...lookupOf(commands), why: (c) => WHY[c.id] }
      return { ...context(), lookup, factory: place() }
    }

    const greyed = (id: string): Partial<Command> => (id in WHY ? { enabled: () => false } : {})

    function item(items: MenuItem[], label: string): Extract<MenuItem, { label: string; id: string }> {
      for (const one of items) {
        if (one.type === 'separator' || one.type === 'label') continue
        if (one.label === label) return one
        if (one.submenu) {
          try {
            return item(one.submenu, label)
          } catch {
            /* keep looking in the other submenus */
          }
        }
      }
      throw new Error(`No item ${label}`)
    }

    it('carries the reason of every greyed row whose command gives one, and of no other row', () => {
      const rows = resolveMenu(factoryMenu(), saying([...shared(greyed), ...VIEW_COMMANDS.map((c) => ({ ...c, ...greyed(c.id) }))]))
      for (const id of commandIdsIn(rows)) {
        const row = findCommand(rows, id)
        if (id in WHY) expect(row, id).toMatchObject({ enabled: false, reason: WHY[id] })
        else expect(row, id).not.toHaveProperty('reason')
      }
    })

    it('has no reason for a greyed row whose command gives none, nor without a registry to ask', () => {
      const silent = shared((id) => (id === 'run.restart' ? { enabled: () => false } : {}))
      expect(findCommand(resolveMenu(factoryMenu(), saying(silent)), 'run.restart')).toEqual({ type: 'command', id: 'run.restart', title: 'Back to the start', chord: 'Shift+P', enabled: false })
      const unasked = resolveMenu(factoryMenu(), { ...context(shared(greyed)), factory: place() })
      expect(findCommand(unasked, 'run.follow')).not.toHaveProperty('reason')
    })

    it('survives a registry whose answer throws, is empty, or runs over several lines', () => {
      const commands = shared((id) => (['run.follow', 'run.keep', 'run.save'].includes(id) ? { enabled: () => false } : {}))
      const lookup: CommandLookup = {
        ...lookupOf(commands),
        why: (c) => {
          if (c.id === 'run.follow') throw new Error('no')
          return c.id === 'run.keep' ? '   ' : 'Play it\n  first'
        },
      }
      const rows = resolveMenu(factoryMenu(), { ...context(), lookup, factory: place() })
      expect(findCommand(rows, 'run.follow')).not.toHaveProperty('reason')
      expect(findCommand(rows, 'run.keep')).not.toHaveProperty('reason')
      expect(findCommand(rows, 'run.save').reason).toBe('Play it first')
    })

    it('is said in the Factory menu and in no menu of Basic', () => {
      expect(FACTORY_MENUS.filter((m) => m.saysWhy).map((m) => m.id)).toEqual(['factory'])
      expect(MENUS.some((m) => m.saysWhy)).toBe(false)
    })

    it('is said by one row that says why by itself, in a menu whose other greyed rows keep their reason to themselves', () => {
      const why = (c: Command): string | undefined => (c.id === 'insert.connectTo' ? 'Select one shape first' : c.id === 'insert.connector' ? 'Select two shapes or more first' : undefined)
      const commands = ['insert.connectTo', 'insert.connector'].map((id) => command(id, { enabled: () => false }))
      const rows = resolveMenu(menu('insert'), { ...context(), lookup: { ...lookupOf(commands), why } })
      expect(findCommand(rows, 'insert.connectTo')).toMatchObject({ enabled: false, reason: 'Select one shape first', saysWhy: true })
      expect(findCommand(rows, 'insert.connector')).not.toHaveProperty('saysWhy')
      const said = toMenuItems(rows, 'insert', () => {}).flatMap((one) => (one.type === 'separator' || one.type === 'label' || !one.description ? [] : [`${one.label}: ${one.description}`]))
      expect(said).toEqual(['Connect this shape to…: Select one shape first'])
    })

    it('prints the reason under the row’s name, once for rows greyed for it one after another', () => {
      const rows = resolveMenu(factoryMenu(), saying([...shared(greyed), ...VIEW_COMMANDS.map((c) => ({ ...c, ...greyed(c.id) }))]))
      const items = toMenuItems(rows, 'factory', () => {}, { reasons: true })
      expect(item(items, 'Follow a piece of work')).toMatchObject({ disabled: true, description: WHY['run.follow'] })
      expect(item(items, 'Faster')).toMatchObject({ disabled: true, description: WHY['run.faster'] })
      // "Keep this run" and "Save this run" wait for the same thing: said under the first of the two.
      expect(item(items, 'Keep this run')).toMatchObject({ disabled: true, description: WHY['run.keep'] })
      expect(item(items, 'Save this run')).toMatchObject({ disabled: true })
      expect(item(items, 'Save this run')).not.toHaveProperty('description')
      // A view that is not open: every one of its commands waits for the view, which is said once.
      expect(item(items, 'Record steps by clicking')).toMatchObject({ disabled: true, description: 'Go to Story first (⇧2)' })
      expect(item(items, 'Present the story')).not.toHaveProperty('description')
      // A row that can run says nothing under its name.
      expect(item(items, 'Play or pause')).not.toHaveProperty('description')
    })

    it('gives every greyed row its reason: the ones that do not print it carry it as their title', () => {
      const rows = resolveMenu(factoryMenu(), saying([...shared(greyed), ...VIEW_COMMANDS.map((c) => ({ ...c, ...greyed(c.id) }))]))
      const items = toMenuItems(rows, 'factory', () => {}, { reasons: true })
      // In print under the first of the two, as the title of the second: never both on one row.
      expect(item(items, 'Keep this run')).not.toHaveProperty('title')
      expect(item(items, 'Save this run')).toMatchObject({ disabled: true, title: WHY['run.save'] })
      expect(item(items, 'Present the story')).toMatchObject({ disabled: true, title: 'Go to Story first (⇧2)' })
      // A row that can run has neither.
      expect(item(items, 'Play or pause')).not.toHaveProperty('title')
      // Every greyed row of the whole menu whose command gives a reason, to any depth.
      const silent: string[] = []
      const walk = (rowsOf: MenuRow[], itemsOf: MenuItem[]): void =>
        rowsOf.forEach((row, index) => {
          const one = itemsOf[index]
          if (row.type === 'submenu' && one.type !== 'separator' && one.type !== 'label') walk(row.rows, one.submenu ?? [])
          if (row.type !== 'command' || row.enabled || row.reason === undefined) return
          const says = one as { description?: string; title?: string }
          if ((says.description ?? says.title) !== row.reason || (says.description !== undefined && says.title !== undefined)) silent.push(row.title)
        })
      walk(rows, items)
      expect(silent).toEqual([])
    })

    it('with no run on the stage the five lenses that need one each say why, in one printed line', () => {
      const noRun = 'This is read from a run. Play the scenario first (P)'
      const needsRun = (id: string): boolean => /^factory\.lens\.(waiting|load|cost|time|outcomes)$/.test(id)
      const commands = shared((id) => (needsRun(id) ? { enabled: () => false } : {}))
      const lookup: CommandLookup = { ...lookupOf(commands), why: (c) => (needsRun(c.id) ? noRun : undefined) }
      const rows = resolveMenu(factoryMenu(), { ...context(), lookup, factory: place() })
      const lens = toMenuItems(rows, 'factory', () => {}, { reasons: true }).find((i) => i.type !== 'separator' && i.type !== 'label' && i.label === SHAPES_SHOW)
      const said = ((lens as MenuActionItem).submenu ?? []).flatMap((i) => (i.type === 'separator' || i.type === 'label' || !i.disabled ? [] : [i as { description?: string; title?: string }]))
      expect(said.map((i) => i.description ?? i.title)).toEqual([noRun, noRun, noRun, noRun, noRun])
      // One line in print, so the submenu is no taller for the other four.
      expect(said.map((i) => i.description)).toEqual([noRun, undefined, undefined, undefined, undefined])
    })

    it('says it again after a row that can run, and after a separator', () => {
      const WAIT = 'Select a shape first'
      const off = (id: string): CommandRow => ({ type: 'command', id, title: id, enabled: false, reason: WAIT })
      const rows: MenuRow[] = [off('a'), off('b'), { type: 'command', id: 'c', title: 'c', enabled: true }, off('d'), { type: 'separator' }, off('e'), off('f')]
      const said = toMenuItems(rows, 'm', () => {}, { reasons: true }).map((i) => ('description' in i ? i.description : undefined))
      expect(said).toEqual([WAIT, undefined, undefined, WAIT, undefined, WAIT, undefined])
    })

    it('prints no reason in a menu that does not say why, and gives no row a title there', () => {
      const rows = resolveMenu(factoryMenu(), saying(shared(greyed)))
      for (const one of toMenuItems(rows, 'factory', () => {})) {
        expect(one).not.toHaveProperty('description')
        expect(one).not.toHaveProperty('title')
      }
    })
  })

  describe('a view that brings many commands', () => {
    /** Thirty-one commands, as Simulate registers; five of them have a key, three of those late in the list. */
    function many(view: string, count: number, keyed: Record<number, string> = {}): Command[] {
      return Array.from({ length: count }, (_, i) => command(`${view}.c${i + 1}`, { title: `${view} ${i + 1}`, keys: keyed[i + 1] ? [keyed[i + 1]] : undefined }))
    }

    const viewRows = (commands: Command[], view: string) => findSubmenu(resolveMenu(factoryMenu(), { ...context(commands), factory: place() }), view).rows

    it('lists the first fifteen and every one that has a key, and puts the rest under "More", all in the order they were registered', () => {
      const rows = viewRows(many('simulate', 31, { 1: 'Shift+Q', 3: 'Shift+Y', 18: 'Shift+6', 20: 'Shift+8', 21: 'Shift+9' }), 'Simulate')
      const first = rows.filter((r): r is CommandRow => r.type === 'command').map((r) => r.id)
      expect(first).toEqual([...Array.from({ length: 15 }, (_, i) => `simulate.c${i + 1}`), 'simulate.c18', 'simulate.c20', 'simulate.c21'])
      expect(rows[rows.length - 2]).toEqual({ type: 'separator' })
      const more = findSubmenu(rows, 'More').rows
      expect(more.map((r) => (r.type === 'command' ? r.id : r.type))).toEqual(
        [16, 17, 19, ...Array.from({ length: 10 }, (_, i) => 22 + i)].map((n) => `simulate.c${n}`),
      )
      // Every command is in the menu once, with its key where it has one.
      expect(commandIdsIn(rows).sort()).toEqual(many('simulate', 31).map((c) => c.id).sort())
      expect(findCommand(rows, 'simulate.c20').chord).toBe('Shift+8')
    })

    it('keeps a list of sixteen or fewer whole, and has no "More" for one row', () => {
      expect(viewRows(many('observe', 16), 'Observe').map((r) => r.type)).toEqual(Array(16).fill('command'))
      // Seventeen, the last two with a key: one row alone would be left over, so the list stays whole.
      const rows = viewRows(many('build', 17, { 16: 'Shift+Y' }), 'Build')
      expect(rows.map((r) => r.type)).toEqual(Array(17).fill('command'))
    })

    it('puts the same rows in the same places whatever can run right now', () => {
      const places = (commands: Command[]) => JSON.stringify(viewRows(commands, 'Build').map((r) => (r.type === 'submenu' ? commandIdsIn(r.rows) : r.type === 'command' ? r.id : r.type)))
      const all = many('build', 29, { 1: 'Shift+Q', 16: 'Shift+Y' })
      expect(places(all.map((c, i) => (i % 2 ? { ...c, enabled: () => false } : c)))).toBe(places(all))
    })
  })

  describe('inside a 720px-tall window', () => {
    const ROW = 26
    /**
     * A row that says why under its name is the kit's two-line row, 40 px; a reason too long for the menu's
     * width (340 px at most: some forty letters beside a key) runs onto a second line of its own, 54 px, which
     * is how the app measures.
     */
    const WITH_REASON = 40
    const WITH_LONG_REASON = 54
    const SEPARATOR = 9
    const BUDGET = 720 - 44 - 8
    const heightOf = (rows: MenuRow[]) => rows.reduce((sum, row) => sum + (row.type === 'separator' ? SEPARATOR : ROW), 8)
    /** The same for the items the kit is given: a row with a second line is taller. */
    const heightOfItems = (items: MenuItem[]) =>
      items.reduce((sum, item) => {
        if (item.type === 'separator') return sum + SEPARATOR
        if (item.type === 'label' || !item.description) return sum + ROW
        return sum + (item.description.length > 40 ? WITH_LONG_REASON : WITH_REASON)
      }, 8)

    /**
     * The five views with as many commands as they register in the app (29, 25, 31 and 23, and the 26 of
     * ai-factory-toc.md, T7.2, for Bottleneck), a few of them with keys.
     */
    const VIEWS = [
      ...['build', 'story', 'simulate', 'observe', 'bottleneck'].flatMap((view, v) =>
        Array.from({ length: [29, 25, 31, 23, 26][v] }, (_, i) =>
          command(`${view}.c${i + 1}`, { title: `${view} ${i + 1}`, keys: [1, 4, 16, 18, 19, 20].includes(i + 1) ? [`Shift+${i}`] : undefined }),
        ),
      ),
    ]

    it('keeps every menu of the AI factory bar, with every lens and every command and every view registered', () => {
      const everything = [...FACTORY_MENUS.flatMap((spec) => staticCommandIds(spec.entries)).map((id) => command(id)), ...shared(), ...VIEW_COMMANDS, ...VIEWS]
      const ctx = { ...context(everything), factory: place() }
      const check = (rows: MenuRow[], name: string): void => {
        expect(heightOf(rows), name).toBeLessThanOrEqual(BUDGET)
        // And each submenu of the Factory menu, which opens beside it, to any depth.
        for (const row of rows) if (row.type === 'submenu') check(row.rows, `${name} > ${row.title}`)
      }
      for (const spec of FACTORY_MENUS) {
        const rows = resolveMenu(spec.entries, ctx)
        if (spec.id === 'factory') check(rows, spec.label)
        else expect(heightOf(rows), spec.label).toBeLessThanOrEqual(BUDGET)
      }
      expect(findSubmenu(resolveMenu(factoryMenu(), ctx), SHAPES_SHOW).rows.filter((r) => r.type === 'command')).toHaveLength(FACTORY_LENSES.length + 1)
      // All five views are there, each with its row and its submenu, and what work waits for under "This run".
      const factory = resolveMenu(factoryMenu(), ctx)
      expect(factory.filter((r) => r.type === 'submenu').map((r) => r.title)).toEqual([VIEWS_MENU, 'Phases', 'Scenario', 'This run', 'Breakpoints', STEPPING_MENU, SHAPES_SHOW, 'Build', 'Story', 'Simulate', 'Observe', 'Bottleneck'])
      expect(commandIdsIn(factory)).toEqual(expect.arrayContaining(['factory.view.bottleneck', 'factory.waits', 'factory.waits.next', 'factory.stream']))
    })

    it('keeps the Factory menu and its submenus there while rows are greyed and say why, as they are before the first run', () => {
      // As the app has it in Build before a run: no run to follow, keep or save; the speed at its limit; five
      // lenses that need a run; and the three views that are not open, every command of theirs greyed for one
      // reason. In the open view, families of commands that wait for a selection.
      const noRun = 'There is no run yet. Play the scenario first (P)'
      const why = (c: Command): string | undefined => {
        if (['run.follow', 'run.keep', 'run.save'].includes(c.id)) return noRun
        if (c.id === 'run.compare') return 'This scenario changes nothing, so there is nothing to compare with'
        if (c.id === 'run.again') return 'One piece of work goes the main way: chance plays no part'
        if (c.id === 'run.slower') return 'This is the slowest a scenario plays'
        if (c.id === 'factory.dock') return 'Story has no dock'
        if (/^factory\.lens\.(waiting|load|cost|time|outcomes)$/.test(c.id)) return noRun
        // What work waits for: the way there waits for a run; the stream for a scenario that has a load.
        if (c.id === 'factory.waits.next') return 'Play a scenario first (P)'
        if (c.id === 'factory.stream') return NO_LOAD_TO_PLAY
        const [view, name] = c.id.split('.')
        if (['story', 'simulate', 'observe', 'bottleneck'].includes(view)) return `Go to ${view} first`
        // Build is open: its commands wait for one of seven things, in families of two or three.
        if (view === 'build') return `Select thing ${Math.floor(Number(name.slice(1)) / 3)} first`
        return undefined
      }
      // With the fifth view on the strip, and the three rows of what work waits for.
      const more = ['factory.view.bottleneck', 'factory.waits', 'factory.waits.next', 'factory.stream'].map((id) => command(id))
      const commands = [...shared(), ...more, ...VIEWS].map((c) => (why(c) ? { ...c, enabled: () => false } : c))
      const lookup: CommandLookup = { ...lookupOf(commands), why }
      const rows = resolveMenu(factoryMenu(), { ...context(), lookup, factory: place() })
      expect(findSubmenu(rows, VIEWS_MENU).rows.filter((r) => r.type === 'command' && r.id.startsWith('factory.view.'))).toHaveLength(5)
      expect(findSubmenu(rows, 'Bottleneck').rows.length).toBeGreaterThan(0)
      const check = (items: MenuItem[], name: string): void => {
        expect(heightOfItems(items), name).toBeLessThanOrEqual(BUDGET)
        for (const item of items) if (item.type !== 'separator' && item.type !== 'label' && item.submenu) check(item.submenu, `${name} > ${item.label}`)
      }
      const items = toMenuItems(rows, 'factory', () => {}, { reasons: true })
      check(items, 'Factory')
      // Before the first run the menu itself is as short as with everything able to run, but for the speed at
      // its limit and a view with no dock: what waits for a run says so one level down, under "This run".
      expect(heightOfItems(items)).toBe(heightOf(rows) + 2 * (WITH_REASON - ROW))
    })

    it('shows the interface text’s four rows in View > Interface between the theme and the bars, in both interfaces, and keeps every submenu of View inside the window', () => {
      const TEXT = ['settings.textLarger', 'settings.textSmaller', 'settings.textUsual', 'settings.textSize']
      // AI factory's own two rows of Interface are there only while their commands can run: in Basic they cannot.
      const OF_FACTORY = ['factory.panel', 'view.windowBack']
      const view = (inFactory: boolean) =>
        resolveMenu(menu('view'), context(staticCommandIds(menu('view')).map((id) => command(id, { enabled: () => inFactory || !OF_FACTORY.includes(id) }))))
      const inBoth = ['factory.interface.factory', 'factory.interface.basic', 'view.panel.side', 'view.panel.layers', 'view.panel.inspector']
      expect(commandIdsIn(findSubmenu(view(true), 'Interface').rows)).toEqual([...inBoth, 'factory.panel', 'view.gizmo', 'view.theme', ...TEXT, 'view.ui', 'view.windowBack', 'view.shell.lean', 'view.shell.full'])
      expect(commandIdsIn(findSubmenu(view(false), 'Interface').rows)).toEqual([...inBoth, 'view.gizmo', 'view.theme', ...TEXT, 'view.ui', 'view.shell.lean', 'view.shell.full'])
      // A rule on either side of the four: they are one group, under the window's own look.
      const rows = findSubmenu(view(true), 'Interface').rows.map((row) => (row.type === 'command' ? row.id : row.type))
      expect(rows.slice(rows.indexOf('view.theme'), rows.indexOf('view.ui') + 1)).toEqual(['view.theme', 'separator', ...TEXT, 'separator', 'view.ui'])

      const check = (inside: MenuRow[], name: string): void => {
        for (const row of inside) {
          if (row.type !== 'submenu') continue
          expect(heightOf(row.rows), `${name} > ${row.title}`).toBeLessThanOrEqual(BUDGET)
          check(row.rows, `${name} > ${row.title}`)
        }
      }
      check(view(true), 'View')
      check(view(false), 'View')
    })

    it('ends View > Interface with the way to the other of the classic UI and the simple one, directly after “Put the window back as it opens”: one row while its command can run, none where neither can', () => {
      const SWITCH = ['view.shell.lean', 'view.shell.full']
      /** The last two rows of the submenu with every command of the View menu registered and able, but those of the switch that are not named. */
      const ends = (able: readonly string[]) =>
        findSubmenu(resolveMenu(menu('view'), context(staticCommandIds(menu('view')).map((id) => command(id, { enabled: () => !SWITCH.includes(id) || able.includes(id) })))), 'Interface')
          .rows.slice(-2)
          .map((row) => (row.type === 'command' ? [row.id, row.title] : row.type))
      const WINDOW_BACK = ['view.windowBack', 'Title of view.windowBack']
      expect(ends(['view.shell.lean'])).toEqual([WINDOW_BACK, ['view.shell.lean', 'Title of view.shell.lean']])
      expect(ends(['view.shell.full'])).toEqual([WINDOW_BACK, ['view.shell.full', 'Title of view.shell.full']])
      expect(ends([])).toEqual(['separator', WINDOW_BACK])
    })
  })
})
