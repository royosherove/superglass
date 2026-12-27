import { isShapeTheme } from '../../art'
import { commandHint, commandUnavailable, keysRest } from '../../commands/meta'
import { HELD_BACK } from '../../commands/palette/model'
import { allCommands, chordStartsName, getCommand, isEnabled, isHeldBack, shownChord } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { backgroundOf } from '../../model/backgroundOf'
import { BACKGROUNDS, BASIC_KINDS, CONCEPT_GROUPS, CONCEPTS, KINDS } from '../../model/defaults'
import { shapeThemeOf } from '../../model/themes'
import type { ArchDocument } from '../../model/types'
import { NAME } from '../../name.mjs'
import { FACTORY_LENSES, FACTORY_VIEWS } from '../../store/uiStore'
import type { AnyView, AppMode, FactoryLens, FactoryView, ViewMode } from '../../store/uiStore'
import { chooserSets } from '../extend/icons/away'
import { underShapesShow } from '../factory/shellWords'
import { addedViewOfCommand } from '../factory/viewList'
import { LANES_BACK_ID, LANES_TEAM_ID } from '../lanes/ids'
import { SET_TEAM_ID } from '../teams/ids'
import type { ListSource, MenuEntry, MenuSpec } from './menuSpec'

/**
 * Turns the hand-written menu spec into the rows a menu shows right now.
 *
 * Pure: everything it needs comes in through `MenuContext`, so it can be unit-tested with a fake registry and is
 * simply called again each time a menu opens (that is what keeps enabled / checked fresh).
 */

/** The slice of the command registry the menus read. */
export interface CommandLookup {
  get: (id: string) => Command | undefined
  all: () => Command[]
  /**
   * Why a command that cannot run right now cannot, in its own words ("Select a shape first"); undefined when
   * it does not say. Asked only of a command that is greyed. Absent: no row is given a reason.
   */
  why?: (command: Command) => string | undefined
  /** What a command says of itself in a line (`meta.hint`); undefined when it says nothing. Absent: no row is given one. */
  hint?: (command: Command) => string | undefined
}

/**
 * Why a command cannot run right now, as the palette says it: while the input is held that is the reason,
 * whatever the command's own would be; else what the command says of itself (`meta.unavailable`).
 */
function whyNot(command: Command): string | undefined {
  return isHeldBack(command) ? HELD_BACK : commandUnavailable(command.id)
}

export const registryLookup: CommandLookup = { get: getCommand, all: allCommands, why: whyNot, hint: (command) => commandHint(command.id) }

/** A row of File, Recent diagrams, in the words of the one place that makes the list (persistence's `recentRows`). */
export interface RecentEntry {
  name: string
  /** Where it lives and when it was open ("Checkout.superglass.json · 07:10"): the row's second, quieter line. */
  detail: string
  /** The command `file.recent.<slot>` opens it. Null for the diagram on the stage, whose row does nothing. */
  slot: number | null
}

/**
 * Where the app is between its two interfaces (docs/design/ai-factory-core.md, section 1), for the rows that
 * are ticked by it: the interface, the AI factory view that is open, and for that view its lens and whether
 * its dock is open; and whether the stage is being presented (docs/design/ai-factory-spec.md, 2.8).
 */
export interface FactoryPlace {
  appMode: AppMode
  view: AnyView
  lens: FactoryLens
  dockOpen: boolean
  /** Absent: not presenting. */
  presenting?: boolean
}

export interface MenuContext {
  lookup: CommandLookup
  doc: ArchDocument
  viewMode: ViewMode
  /** The rows of File, Recent diagrams: the diagram on the stage, then the most recent first. Absent: none. */
  recent?: readonly RecentEntry[]
  /** Absent: nothing is ticked on its account (a command that reports its own state still is). */
  factory?: FactoryPlace
}

export interface CommandRow {
  type: 'command'
  id: string
  title: string
  /** The command's primary chord in registry syntax ('Mod+D'); the menu formats it for the platform. */
  chord?: string
  enabled: boolean
  /** Undefined when the command is not a toggle. */
  checked?: boolean
  /**
   * Only on a greyed row whose command says why it cannot run right now: that sentence, as the command words
   * it ("Select a shape first"). A menu that says why (`MenuSpec.saysWhy`) prints it under the row's name.
   */
  reason?: string
  /** A second, quieter line under the row's name: where a recent diagram lives and when it was open. */
  detail?: string
  /** Greyed, this row says why by itself, whatever the menu it is in does (`CommandEntry.saysWhy`). Absent: as the menu does. */
  saysWhy?: boolean
  /** Greyed for a reason of which this says yes, and for no other, this row says why by itself (`CommandEntry.saysOnly`). */
  saysOnly?: (reason: string) => boolean
}

export interface SeparatorRow {
  type: 'separator'
}

/** A greyed-out line of explanation, e.g. "No saved views yet". */
export interface NoteRow {
  type: 'note'
  title: string
  /** A second, quieter line under it (see `CommandRow.detail`). */
  detail?: string
}

export interface SubmenuRow {
  type: 'submenu'
  title: string
  rows: MenuRow[]
  /** Its greyed rows say why, whatever the menu it is in does (`SubmenuEntry.saysWhy`). Absent: as the menu does. */
  saysWhy?: boolean
}

export type MenuRow = CommandRow | SeparatorRow | NoteRow | SubmenuRow

const SEPARATOR: SeparatorRow = { type: 'separator' }

/** Saved views have shortcuts Alt+1 … Alt+9, so only the first nine can be reached by id. */
const MAX_SAVED_VIEWS = 9
/** A recent diagram's row: greyed for the diagram on the stage, else the row of the command that opens it. */
function recentRow(ctx: MenuContext, entry: RecentEntry): MenuRow {
  const said = { title: entry.name.trim() || 'Untitled diagram', detail: entry.detail }
  return entry.slot === null ? { type: 'note', ...said } : { ...commandRow(ctx, `file.recent.${entry.slot}`, said.title), detail: said.detail }
}

/** A command's row with what the command says of itself as its second line, when it says something. */
function withHint(ctx: MenuContext, row: CommandRow): CommandRow {
  const command = ctx.lookup.get(row.id)
  const hint = command && ctx.lookup.hint?.(command)
  return hint ? { ...row, detail: hint } : row
}

/**
 * Export formats in the order people reach for them: pictures, documents, motion, data.
 * `null` is a separator between those families.
 */
const EXPORT_FORMATS: Array<{ format: string; label: string } | null> = [
  { format: 'png', label: 'PNG image' },
  { format: 'jpeg', label: 'JPEG image' },
  { format: 'webp', label: 'WebP image' },
  { format: 'svg', label: 'SVG drawing' },
  null,
  { format: 'pptx', label: 'PowerPoint slides' },
  { format: 'pdf', label: 'PDF document' },
  null,
  { format: 'mp4', label: 'MP4 video' },
  { format: 'webm', label: 'WebM video' },
  { format: 'gif', label: 'Animated GIF' },
  null,
  { format: 'glb', label: '3D model (GLB)' },
  { format: 'json', label: `${NAME.display} file (JSON)` },
]

/** `factory.lens.<id>` chooses one of the lenses of docs/design/ai-factory-spec.md, 2.7. */
const LENS_PREFIX = 'factory.lens.'
/** The one id under that prefix that is not a lens: it steps to the next one (key 9), and closes the list. */
const NEXT_LENS = 'factory.lens.next'
const FACTORY_VIEW_PREFIX = 'factory.view.'
/** A view's own commands (`story.*`) beyond this many go into a submenu of their own, "More" (see `viewCommandRows`). */
const VIEW_ROWS = 15

const EXPORT_PREFIX = 'file.export.'
/** `theme.<shape theme id>` switches the diagram to that theme. */
const THEME_PREFIX = 'theme.'
/** The one id under that prefix that is not a theme: it steps to the next one, and has a row of its own. */
const NEXT_THEME = 'theme.next'

function readChecked(command: Command): boolean | undefined {
  if (!command.checked) return undefined
  try {
    return command.checked()
  } catch {
    return undefined
  }
}

/**
 * One command as a menu row. An id that is not registered (yet) still gets its row, disabled, so the menus keep
 * their shape while other parts of the app are loading or missing.
 *
 * @param checkedFallback what "on" means for commands the chrome can read from the stores itself, used only
 *   when the command does not report its own checked state
 */
function commandRow(ctx: MenuContext, id: string, title: string, checkedFallback?: () => boolean): CommandRow {
  const command = ctx.lookup.get(id)
  if (!command) return { type: 'command', id, title, enabled: false }
  const row: CommandRow = { type: 'command', id, title, enabled: isEnabled(command) }
  // No letter where typing it starts the name of a shape: a row shows a key that runs its command.
  const chord = keysRest(id) ? undefined : shownChord(command.keys?.filter((key) => !chordStartsName(key)))
  if (chord) row.chord = chord
  const checked = readChecked(command) ?? checkedFallback?.()
  if (checked !== undefined) row.checked = checked
  if (!row.enabled) {
    const reason = readReason(ctx, command)
    if (reason) row.reason = reason
  }
  return row
}

/** Why a greyed command cannot run, on one line; undefined when it does not say (or saying it fails). */
function readReason(ctx: MenuContext, command: Command): string | undefined {
  try {
    const reason = ctx.lookup.why?.(command)?.replace(/\s+/g, ' ').trim()
    return reason || undefined
  } catch {
    return undefined
  }
}

/** State the chrome can see for itself, for the few toggles where a missing check mark would be confusing. */
function knownChecked(ctx: MenuContext, id: string): (() => boolean) | undefined {
  if (id === 'view.2d') return () => ctx.viewMode === '2d'
  if (id === 'view.3d') return () => ctx.viewMode === '3d'
  const place = ctx.factory
  if (!place) return undefined
  // The interface in use, the view that is open in it, and whether that view's dock is.
  if (id === 'factory.interface.factory') return () => place.appMode === 'factory'
  if (id === 'factory.interface.basic') return () => place.appMode === 'basic'
  if (id === 'factory.dock') return () => place.dockOpen
  if (id === 'factory.present') return () => place.presenting === true
  if (id.startsWith(FACTORY_VIEW_PREFIX)) {
    const view = FACTORY_VIEWS.find((v) => FACTORY_VIEW_PREFIX + v === id)
    if (view) return () => place.appMode === 'factory' && place.view === view
  }
  return undefined
}

/**
 * A view's own commands (`story.*`): whatever is registered under its name, in the order it was registered, by
 * the titles the view gave them. A twin that is kept out of the palette is kept out of the menu too.
 *
 * A view may bring thirty of them, more than a 720px-tall window holds in one list. So the list stops after
 * the first `VIEW_ROWS` and the rest go into a last row of their own, "More", in the same order; except a
 * command that has a key, which stays in the list wherever it was registered, since the menu is where a key is
 * learnt. Which rows are where depends on what is registered alone, never on what can run right now.
 */
function viewCommandRows(ctx: MenuContext, view: FactoryView): MenuRow[] {
  const prefix = `${view}.`
  const commands = ctx.lookup.all().filter((command) => command.id.startsWith(prefix) && !command.hidden)
  const row = (command: Command): CommandRow => commandRow(ctx, command.id, command.title)
  // One row more than the list holds is not worth a submenu: it takes the row "More" would.
  if (commands.length <= VIEW_ROWS + 1) return commands.map(row)
  const listed = commands.filter((command, index) => index < VIEW_ROWS || (command.keys?.length ?? 0) > 0)
  const more = commands.filter((command) => !listed.includes(command))
  if (more.length <= 1) return commands.map(row)
  return [...listed.map(row), SEPARATOR, { type: 'submenu', title: 'More', rows: more.map(row) }]
}

/** "Export as PNG" inside the "Export as" submenu reads better as "PNG". */
function withoutExportPrefix(title: string): string {
  const stripped = title.replace(/^export\s+(as\s+|to\s+)?/i, '').trim()
  if (!stripped) return title
  return stripped[0].toUpperCase() + stripped.slice(1)
}

function sameColor(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

function listRows(ctx: MenuContext, source: ListSource): MenuRow[] {
  switch (source) {
    case 'concepts':
      // One submenu per section of the concept library, in the library's own order. The library holds far
      // more concepts than one menu can show without scrolling.
      return CONCEPT_GROUPS.map(
        (group): SubmenuRow => ({
          type: 'submenu',
          title: group,
          rows: CONCEPTS.filter((c) => c.group === group).map((c) => commandRow(ctx, `insert.concept.${c.id}`, c.name)),
        }),
      ).filter((section) => section.rows.length > 0)
    case 'shapeKinds':
      return BASIC_KINDS.map((kind) => commandRow(ctx, `style.shape.${kind}`, KINDS[kind].name))
    case 'shapeThemes': {
      // Themes can be added while the app runs, so the list is whatever the command registry offers under the
      // prefix right now: a theme nothing can switch to yet has no row. The order and the names are the theme
      // registry's (commands are kept in the order they happened to be registered, and are titled for the
      // palette: "Shape theme: Pictograms").
      const current = shapeThemeOf(ctx.doc)
      return chooserSets(current).flatMap((theme): MenuRow[] => {
        const id = THEME_PREFIX + theme.id
        // The drawing's own set while that set is away: named and ticked, and no command chooses it.
        if (!isShapeTheme(theme.id)) return [{ type: 'command', id, title: theme.name, enabled: false, checked: true }]
        return id !== NEXT_THEME && ctx.lookup.get(id) !== undefined ? [commandRow(ctx, id, theme.name, () => theme.id === current)] : []
      })
    }
    case 'backgrounds':
      return BACKGROUNDS.map((preset) =>
        commandRow(ctx, `view.background.${preset.id}`, preset.name, () =>
          sameColor(backgroundOf(ctx.doc), preset.color),
        ),
      )
    case 'exportFormats': {
      const known = new Set<string>()
      const rows: MenuRow[] = EXPORT_FORMATS.map((entry) => {
        if (!entry) return SEPARATOR
        const id = EXPORT_PREFIX + entry.format
        known.add(id)
        return commandRow(ctx, id, entry.label)
      })
      const extras = ctx.lookup.all().filter((c) => c.id.startsWith(EXPORT_PREFIX) && !known.has(c.id))
      if (extras.length > 0) {
        rows.push(SEPARATOR, ...extras.map((c) => commandRow(ctx, c.id, withoutExportPrefix(c.title))))
      }
      return rows
    }
    case 'recentDiagrams': {
      const recent = ctx.recent ?? []
      if (recent.length === 0) return [{ type: 'note', title: 'No recent diagrams yet', detail: 'The ones you open appear here' }]
      // No row is grey for want of a command: a row is drawn where a command opens it, and where the list is
      // longer than that, one row at the foot opens the whole list.
      const drawn = recent.filter((entry) => entry.slot === null || ctx.lookup.get(`file.recent.${entry.slot}`) !== undefined)
      const opening = recent.filter((entry) => entry.slot !== null).length
      const all = drawn.length < recent.length ? [commandRow(ctx, 'file.recent.all', `All recent diagrams… (${opening})`)] : []
      // Last, the way to take the list out of an audience's sight. What stays on it is the command's own line,
      // said under the row's name before it is chosen.
      return [...drawn.map((entry) => recentRow(ctx, entry)), SEPARATOR, ...all, withHint(ctx, commandRow(ctx, 'file.recent.clear', 'Clear this list'))]
    }
    case 'savedViews': {
      const views = ctx.doc.views.slice(0, MAX_SAVED_VIEWS)
      if (views.length === 0) return [{ type: 'note', title: 'No saved views yet' }]
      return views.map((view, i) => commandRow(ctx, `view.saved.${i + 1}`, view.name))
    }
    case 'lenses': {
      // The lenses in the order of the specification's 2.7, each by the registry's own title after its stem, so
      // the menu, the palette, the legend and the toast of key 9 have one list of names. A choice of one, so
      // every row can be ticked: by its command when that reports, else by the open view's lens. A lens nothing
      // can switch to yet has no row. Stepping to the next one has a key, so the row that teaches it closes the
      // list (as "Next shape theme" does in View).
      const place = ctx.factory
      const rows: MenuRow[] = []
      for (const lens of FACTORY_LENSES) {
        const command = ctx.lookup.get(LENS_PREFIX + lens)
        if (command) rows.push(commandRow(ctx, command.id, underShapesShow(command.title), place ? () => place.lens === lens : undefined))
      }
      const next = ctx.lookup.get(NEXT_LENS)
      if (next) rows.push(SEPARATOR, commandRow(ctx, next.id, underShapesShow(next.title)))
      return rows
    }
    case 'lensTeams': {
      const rows: MenuRow[] = []
      // What the lens "Teams" shows is set from here (src/ui/teams).
      const setTeam = ctx.lookup.get(SET_TEAM_ID)
      if (setTeam) rows.push(SEPARATOR, commandRow(ctx, setTeam.id, setTeam.title))
      // The drawing seen by team: the lanes, and the way back (src/ui/lanes).
      for (const id of [LANES_TEAM_ID, LANES_BACK_ID]) {
        const lanes = ctx.lookup.get(id)
        if (lanes) rows.push(commandRow(ctx, lanes.id, lanes.title))
      }
      return rows
    }
    case 'addedViews': {
      // The commands that open a view which is not one of the five, in the order the views were added: each by
      // the view's name (the registry titles it "Go to Costs"; the submenu says "More views" already), the open
      // one ticked. A view that is off the strip has a hidden command and no row.
      const place = ctx.factory
      return ctx.lookup.all().flatMap((command): MenuRow[] => {
        const view = addedViewOfCommand(command.id)
        if (view === undefined || command.hidden) return []
        return [commandRow(ctx, command.id, command.title.replace(/^Go to /, ''), place ? () => place.appMode === 'factory' && place.view === view : undefined)]
      })
    }
  }
}

/** Drops separators that have nothing to separate: at either end, or doubled up. */
function tidy(rows: MenuRow[]): MenuRow[] {
  const out: MenuRow[] = []
  for (const row of rows) {
    if (row.type === 'separator' && (out.length === 0 || out[out.length - 1].type === 'separator')) continue
    out.push(row)
  }
  while (out.length > 0 && out[out.length - 1].type === 'separator') out.pop()
  return out
}

/** The rows of one menu (or submenu) as they should appear at this moment. */
export function resolveMenu(entries: MenuEntry[], ctx: MenuContext): MenuRow[] {
  const rows: MenuRow[] = []
  /** A command listed twice at the same level shows once: the spec is edited by more than one hand. */
  const listed = new Set<string>()
  for (const entry of entries) {
    switch (entry.type) {
      case 'separator':
        rows.push(SEPARATOR)
        break
      case 'command': {
        const command = ctx.lookup.get(entry.id)
        if ((!command && entry.optional) || listed.has(entry.id)) break
        // A command that is kept out of the palette is kept out of the menu too: it is nobody's yet ("Play the
        // whole stream" before the view it plays in has its tab), as a view's own hidden command has no row.
        // The one row that says otherwise of itself is that command's only door (`thoughHidden`).
        if (command?.hidden && !entry.thoughHidden) break
        if (entry.whenAvailable && !(command && isEnabled(command))) break
        listed.add(entry.id)
        const title = entry.label ?? command?.title ?? entry.fallback
        const row = { ...commandRow(ctx, entry.id, title, knownChecked(ctx, entry.id)), ...(entry.saysWhy ? { saysWhy: true } : {}), ...(entry.saysOnly ? { saysOnly: entry.saysOnly } : {}) }
        rows.push(entry.saysHint ? withHint(ctx, row) : row)
        break
      }
      case 'submenu': {
        const inner = resolveMenu(entry.entries, ctx)
        if (inner.length > 0) rows.push({ type: 'submenu', title: entry.label, rows: inner, ...(entry.saysWhy ? { saysWhy: true } : {}) })
        break
      }
      case 'list':
        rows.push(...listRows(ctx, entry.source))
        break
      case 'viewCommands':
        rows.push(...viewCommandRows(ctx, entry.view))
        break
    }
  }
  return tidy(rows)
}

/**
 * The menus that are on the bar right now, of those an interface has: all of them, less a menu that waits for
 * its commands and has none yet (`MenuSpec.whenFilled`).
 */
export function menusOnBar(specs: readonly MenuSpec[], ctx: MenuContext): MenuSpec[] {
  return specs.filter((spec) => !spec.whenFilled || resolveMenu(spec.entries, ctx).length > 0)
}

/** Ids of every command row, including those inside submenus (handy for tests and diagnostics). */
export function commandIdsIn(rows: MenuRow[]): string[] {
  return rows.flatMap((row) =>
    row.type === 'command' ? [row.id] : row.type === 'submenu' ? commandIdsIn(row.rows) : [],
  )
}
