import { CONNECT_TITLE, LIVE_EVENTS_TITLE } from '../../api/connect'
import { GRID_STYLES } from '../../model/choices'
import { MOTION_HELD_COMMAND } from '../../commands/defs/motionHeldWords'
import { ICON_SET, NEXT_ICON_SET } from '../../commands/defs/themeWords'
import { BRAND_LOGO, BRAND_LOGO_COMMAND } from '../../commands/defs/brandWords'
import { NOTATION_MENU, WRITE_AS, writeAsCommand } from '../../commands/defs/writeAsWords'
import type { WrittenAs } from '../../commands/defs/writeAsWords'
import { BREAKPOINTS_MENU } from '../../runDebug/words'
import type { AppMode, FactoryView } from '../../store/uiStore'
import { CLEAR_TITLE, MARK_TITLE, SOURCES_TITLE } from '../../workMark/words'
import { BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT } from '../breakpoints/ids'
import { GRID_COLOUR, GRID_COLOUR_COMMAND, GRID_STYLE, GRID_STYLE_NAMES, gridStyleCommand } from '../canvas/gridStyleSaid'
import { ALOUD_TITLE, HEARING_TITLE, LISTEN_TITLE } from '../voice/words'
import { BY_NAME_TITLE } from '../connectTo/words'
import { DOCK_TITLE, SHAPES_SHOW, WAITS_TITLE } from '../factory/shellWords'
import { FACTORY_VIEW_INFO, MORE_VIEWS } from '../factory/views'
import { reasonIsOfAGroup } from '../groups/words'
import { TITLES as PHASE_TITLES, WINDOW as PHASE_WINDOW } from '../phases/words'
import { SHOW_TITLE as ROADMAP_TITLE } from '../roadmap/words'
import { FLAGS_CLEAR, FLAGS_NEXT } from '../flags/ids'
import { POV, STEP_BACK, STEP_CARD, STEP_INTO, STEP_OUT, STEP_OVER } from '../runDebug/ids'
import { EDIT_OPTIONS } from '../shapeOptions/commands'
import { OPTIONS_TITLE } from '../shapeOptions/words'
import { END_POINT, START_POINT } from '../startEnd/ids'

/**
 * What is in the menu bar, as data.
 *
 * The menus are the browsable map of the app, so they are written out by hand in the order a person would look
 * for things. Every row names a command id; its title, shortcut, enabled and checked state come from the
 * registry when the menu opens (see `menuModel.ts`). Nothing here runs anything.
 *
 * The app has two interfaces (docs/design/ai-factory-core.md, section 1). Basic has the nine menus it always
 * had (`MENUS`); in AI factory the Factory menu stands where Flow does (`FACTORY_MENUS`). `menusFor` says which.
 */

export interface CommandEntry {
  type: 'command'
  id: string
  /** Shown, greyed out, while the command is not registered. Once it is, the registry title is used instead. */
  fallback: string
  /**
   * The menu's own wording for the row; when set it replaces the registry title. For wording that only reads
   * well where the row sits ("To the right"), and for rows the menu names itself (see `named` below).
   */
  label?: string
  /**
   * For commands beyond the documented set (ARCHITECTURE.md section 6): the row is left out, rather than
   * shown greyed, when nothing registers the id.
   */
  optional?: boolean
  /**
   * For a way out of something that is rarely the case ("Download the diagram that could not be opened"):
   * the row is there only while its command can run. Greyed out it would be a riddle.
   */
  whenAvailable?: boolean
  /**
   * The row is there though its command is kept out of the list of commands: for a command whose only door is
   * this row until it has its place in that list. It goes again when the command has that place.
   */
  thoughHidden?: boolean
  /** Greyed, this row says why its command cannot run (see `MenuSpec.saysWhy`) in a menu that does not otherwise. */
  saysWhy?: boolean
  /**
   * Greyed for a reason of which this says yes, and for no other, this row says why: for a row of a long menu
   * whose usual reason ("Select two shapes or more first") is not worth a line of the window, and some of whose
   * reasons are.
   */
  saysOnly?: (reason: string) => boolean
  /** This row says under its name what its command says of itself right now (its hint): "Agents: can connect. …". */
  saysHint?: boolean
}

export interface SeparatorEntry {
  type: 'separator'
}

export interface SubmenuEntry {
  type: 'submenu'
  label: string
  entries: MenuEntry[]
  /**
   * A greyed row of this submenu says why its command cannot run (see `MenuSpec.saysWhy`), in a menu that does
   * not otherwise: for a family of rows that all wait for one thing the menu itself never mentions, which
   * greyed and silent would be a riddle ("Tick two or more layers first").
   */
  saysWhy?: boolean
}

/**
 * Rows that depend on the model or the document rather than being written out here:
 * - concepts       `insert.concept.<id>` for every entry of CONCEPTS, one submenu per section of the library
 * - shapeKinds     `style.shape.<kind>` for every basic shape
 * - shapeThemes    `theme.<id>` for every shape theme that has a command, in the order of the theme registry
 * - backgrounds    `view.background.<id>` for every entry of BACKGROUNDS
 * - exportFormats  `file.export.<format>` for every format we know, plus any others that are registered
 * - savedViews     `view.saved.<n>` for the camera views saved in the document
 * - recentDiagrams the diagrams opened lately: the one on the stage, `file.recent.<n>` for each of the others that
 *                  has that command, `file.recent.all` where the list is longer, then `file.recent.clear`
 * - lenses         `factory.lens.<id>` for each of the lenses (what the shapes show and what is lit), then
 *                  the step to the next one
 * - lensTeams      what the lens "Teams" is set and seen by: "Set the team…" under a line of its own, the lanes by
 *                  team and the way back. A list of its own, after the lenses in the classic menu: the simple UI's
 *                  "Shapes show" names the lenses alone (src/ui/lean/moreRows.ts)
 * - addedViews     `factory.view.<id>` for every view that was added while the app runs (an id that begins `x-`),
 *                  by the view's name, the open one ticked; nothing while no view is added
 */
export type ListSource =
  | 'concepts'
  | 'shapeKinds'
  | 'shapeThemes'
  | 'backgrounds'
  | 'exportFormats'
  | 'savedViews'
  | 'recentDiagrams'
  | 'lenses'
  | 'lensTeams'
  | 'addedViews'

export interface ListEntry {
  type: 'list'
  source: ListSource
}

/**
 * The commands a view of the AI factory interface brings with it: whatever is registered under the view's own
 * name (`story.*`), in the order it was registered. Nobody here knows them by name.
 */
export interface ViewCommandsEntry {
  type: 'viewCommands'
  view: FactoryView
}

export type MenuEntry = CommandEntry | SeparatorEntry | SubmenuEntry | ListEntry | ViewCommandsEntry

export interface MenuSpec {
  id: string
  label: string
  entries: MenuEntry[]
  /**
   * The menu is on the bar only while it has something in it. For a menu whose every row waits for a command
   * that another part of the app registers: until one does, an empty menu would be a dead end.
   */
  whenFilled?: boolean
  /**
   * A greyed row of this menu says under its name why its command cannot run right now, in the command's own
   * words ("Select a shape first"), as the palette does. Rows greyed for one reason one after another say it
   * once. For the menu of the AI factory interface: Basic's menus are as they always were.
   */
  saysWhy?: boolean
}

const cmd = (id: string, fallback: string, label?: string): CommandEntry => ({ type: 'command', id, fallback, label })
const extra = (id: string, fallback: string, label?: string): CommandEntry => ({ ...cmd(id, fallback, label), optional: true })
/**
 * A row with no words of its own, for a command the app registers as it starts, in both interfaces: nothing is
 * ever shown in its place, so its title is written in its definition and nowhere else (a command that was
 * renamed: src/commands/oldTitles.ts). Were it missing, the row would name its id.
 */
const titled = (id: string): CommandEntry => cmd(id, id)
/**
 * A row the menu words itself: it reads the same before and after its command is registered, whatever title the
 * registry gives it. For rows whose wording was settled together with the place they have in the menu.
 */
const named = (id: string, title: string): CommandEntry => cmd(id, title, title)
/** A row that is there only while its command can run (see `whenAvailable`). */
const rescue = (id: string, fallback: string): CommandEntry => ({ ...cmd(id, fallback), optional: true, whenAvailable: true })
/**
 * A row for a command that another part of the app is still to bring, worded here: left out until the command
 * exists (never shown dead), and from then on it reads as the menu says, whatever the registry titles it.
 */
const later = (id: string, title: string): CommandEntry => ({ ...cmd(id, title, title), optional: true })
/** The submenu that holds the ways to phases: in the Factory menu, and in the Flow menu of the Basic interface. */
export const PHASES_MENU = 'Phases'
/** Its first row in both menus: the way to a drawing's first phases and, once it has them, to choosing one with the arrow keys. Titled by its command. */
const PHASE_START = extra('phase.start', PHASE_TITLES.start)
/** Its rows of the phases' window in both menus, each titled by its command: of the two that show and hide the window, the one that can run. */
const PHASE_WINDOW_ROWS = [rescue('phase.window', PHASE_WINDOW.show.title), rescue('phase.windowHide', PHASE_WINDOW.hide.title), rescue('phase.windowMove', PHASE_WINDOW.move.title), rescue('phase.windowHome', PHASE_WINDOW.home.title), rescue('phase.chipCorner', PHASE_WINDOW.corner.title)]
/** The submenu of the Factory menu that holds the steps of a piece of work: not "Steps", which the menu says of a scenario's. */
export const STEPPING_MENU = 'Step a piece of work'
/** The submenu of the Insert menu that holds what is brought in from a file. */
export const FROM_A_FILE = 'From a file'

/** The submenu at the head of the Factory menu that holds a row for each view. */
export const VIEWS_MENU = 'Views'
/**
 * A row of the AI factory interface in a menu that both interfaces have: there only while its command can
 * run, which in Basic it never can, so Basic's menu is as it always was. Titled by the registry.
 */
const inFactory = (id: string, fallback: string): CommandEntry => ({ ...cmd(id, fallback), optional: true, whenAvailable: true })
const sep: SeparatorEntry = { type: 'separator' }
const sub = (label: string, entries: MenuEntry[]): SubmenuEntry => ({ type: 'submenu', label, entries })
/**
 * A row that lines shapes up: greyed for a reason of a group it says why (one whole group is ungrouped first; a
 * group among too few counts as one shape). With too few shapes selected and no group among them it is greyed
 * without a word, so that the menu stays inside a small window.
 */
const saysWhyOverAGroup = (row: CommandEntry): CommandEntry => ({ ...row, saysOnly: reasonIsOfAGroup })

/** A submenu whose greyed rows say why (see `SubmenuEntry.saysWhy`). */
const subThatSaysWhy = (label: string, entries: MenuEntry[]): SubmenuEntry => ({ ...sub(label, entries), saysWhy: true })
/**
 * Where a run starts and ends, as a person says it of the selected shapes (src/ui/startEnd): the two commands by
 * the registry's titles, which say what a press will do ("Set start point", "Remove end point"); a greyed one
 * says why. In Basic under one row of the Flow menu; in AI factory at the foot of Factory > Build (the Factory
 * menu itself has room for no row more inside a 720px-tall window).
 */
const START_END_ROWS: MenuEntry[] = [
  { ...titled(START_POINT), optional: true, saysWhy: true },
  { ...titled(END_POINT), optional: true, saysWhy: true },
]
const START_END_POINTS = sub('Start and end points', START_END_ROWS)
/** A row that writes the drawing in another notation, by what the notation is called: the submenu says the rest. */
const writtenAs = (to: WrittenAs): CommandEntry => named(writeAsCommand(to), WRITE_AS[to].row)
const list = (source: ListSource): ListEntry => ({ type: 'list', source })
const ofView = (view: FactoryView): ViewCommandsEntry => ({ type: 'viewCommands', view })
/** A view of the AI factory interface by the word on its tab: the one table of names, never written out again here. */
const viewName = (view: FactoryView): string => FACTORY_VIEW_INFO[view].name

const FILE: MenuSpec = {
  id: 'file',
  label: 'File',
  entries: [
    cmd('file.new', 'New diagram'),
    // The diagrams' tabs (src/ui/docTabs): with one diagram open these rows are the only place on the screen that makes a tab.
    cmd('tabs.new', 'New tab'),
    cmd('file.open', 'Open diagram'),
    cmd('file.openInTab', 'Open diagram in a new tab'),
    cmd('file.examples', 'Browse examples'),
    // A trace file from a real system, shown in Observe (docs/traces.md): a row Basic never shows.
    inFactory('run.open', 'Open a recorded run…'),
    // The factory folders that were copied into the workspace (docs/open-factory.md): there only while a server of the app stands behind the page.
    { ...cmd('file.openFactoryFolder', 'Open a factory folder (Open Factory Spec)…'), optional: true, whenAvailable: true, thoughHidden: true },
    // Every diagram that was open lately, each with where it lives and when; whatever was open before is kept
    // and can be opened again, so nothing here ever asks "are you sure?".
    sub('Recent diagrams', [list('recentDiagrams')]),
    extra('file.reopenPrevious', 'Reopen previous diagram'),
    cmd('tabs.close', 'Close tab'),
    sep,
    cmd('file.save', 'Save diagram'),
    extra('file.saveAs', 'Save diagram as'),
    cmd('file.rename', 'Rename diagram'),
    // Only while there is something to rescue or to read: a copy that could not be opened, a list of repairs.
    rescue('file.downloadSetAside', 'Download the diagram that could not be opened'),
    rescue('file.downloadAsFound', 'Download the diagram as it was before the repairs'),
    rescue('file.repairs', 'Download the list of what was repaired'),
    sep,
    // What the app is made of and what was added: no part of the AI factory, so Basic's File menu has the row too.
    later('extend.manage', 'Extensions'),
    sep,
    cmd('file.export', 'Export'),
    sub('Export as', [list('exportFormats'), sep, named('file.exportSeveral', 'Several diagrams…')]),
    cmd('file.copyImage', 'Copy as image'),
    titled('file.copyImage.selection'),
    sep,
    // The row over the last opens the same dialog at the choices that are saved with the drawing, behind their heading.
    titled('settings.thisDrawing'),
    // A person's own choices, kept in this browser and never in the drawing (src/ui/settings): the last row, where
    // a person looks for "Settings" or "Preferences"; in both interfaces, by its command's title, with its key.
    titled('file.settings'),
  ],
}

const EDIT: MenuSpec = {
  id: 'edit',
  label: 'Edit',
  entries: [
    cmd('edit.undo', 'Undo'),
    cmd('edit.redo', 'Redo'),
    sep,
    cmd('edit.cut', 'Cut'),
    cmd('edit.copy', 'Copy'),
    cmd('edit.paste', 'Paste'),
    cmd('edit.duplicate', 'Duplicate'),
    cmd('edit.delete', 'Delete'),
    sep,
    cmd('style.copy', 'Copy style'),
    cmd('style.paste', 'Paste style'),
    sep,
    cmd('edit.text', 'Rename'),
    cmd(EDIT_OPTIONS, OPTIONS_TITLE),
    sub('Text', [
      cmd('style.bold', 'Bold'),
      cmd('style.italic', 'Italic'),
      sep,
      cmd('style.fontLarger', 'Larger text'),
      cmd('style.fontSmaller', 'Smaller text'),
      sep,
      // The chooser of a shape's two colours on the bar over the selection (src/ui/shapeColours), reached by keys. Here because Edit itself has no room for a row more in a window 720 px tall.
      { ...extra('shape.colours', 'Background and text colours…'), saysWhy: true },
    ]),
    // The list of every shape, open on what the selected shape is (src/ui/turnInto); the basic outlines stay under it.
    extra('shape.turnInto', 'Change shape…'),
    sub('Change shape to', [list('shapeKinds')]),
    subThatSaysWhy('Connector', [
      titled('style.cycleDash'),
      titled('style.cycleRouting'),
      extra('style.cycleArrows', 'Next arrowheads'),
      titled('style.reverse'),
      named('edge.clearBends', 'Remove all bend points'),
      // An end that was dragged to a point on a side (section 4.14) goes back to finding its own way.
      named('edge.endsAuto', 'Attach ends automatically'),
    ]),
    cmd('edit.lock', 'Lock'),
    extra('edit.unlockAll', 'Unlock all shapes'),
    // One colour all the way for what leaves a shape, to see where it came from (src/workMark), in both interfaces:
    // three rows, each by its command's title, the one name it has wherever it is a row.
    // Each waits for something this menu never mentions (a shape that takes part in a run, a source with no
    // mark, a mark): greyed, it says so.
    ...[extra('edit.mark', MARK_TITLE), extra('edit.mark.sources', SOURCES_TITLE), extra('edit.mark.clear', CLEAR_TITLE)].map((row) => ({ ...row, saysWhy: true })),
    sep,
    cmd('select.all', 'Select all'),
    cmd('select.none', 'Select none'),
    // A shape taken in hand by typing its name (src/ui/connectTo): AI factory's command, so Basic's Edit menu is what it was.
    extra('select.byName', BY_NAME_TITLE),
    sub('Select', [
      cmd('select.layer', 'Select everything on this layer', 'Everything on this layer'),
      extra('select.sameKind', 'Select all shapes of the same kind', 'All shapes of the same kind'),
      extra('select.connectors', 'Select the connectors of the selected shapes', 'The connectors of the selected shapes'),
      sep,
      cmd('select.next', 'Select the next shape', 'The next shape'),
      cmd('select.previous', 'Select the previous shape', 'The previous shape'),
      sep,
      cmd('select.left', 'Select the shape to the left', 'The shape to the left'),
      cmd('select.right', 'Select the shape to the right', 'The shape to the right'),
      cmd('select.up', 'Select the shape above', 'The shape above'),
      cmd('select.down', 'Select the shape below', 'The shape below'),
      sep,
      // Back and forward through the places a person visited (src/ui/visited), in both interfaces: each by its
      // command's title. Greyed, each says why ("Nowhere to go back to yet"); the submenu stays a plain one.
      { ...titled('visited.back'), saysWhy: true },
      { ...titled('visited.forward'), saysWhy: true },
      sep,
      // What somebody else changed while this page looks (src/ui/flags), in both interfaces: the walk through the
      // changes, which selects each as it gets there, and the way to take every flag off; each by its command's
      // title, and greyed it says why ("Nothing is flagged"). HERE, and not at the first level of View where the
      // commands are filed: neither View nor Edit has room for a row more inside a 720px-tall window.
      { ...titled(FLAGS_NEXT), saysWhy: true },
      { ...titled(FLAGS_CLEAR), saysWhy: true },
    ]),
  ],
}

const INSERT: MenuSpec = {
  id: 'insert',
  label: 'Insert',
  entries: [
    cmd('insert.roundedBox', 'Rounded box'),
    cmd('insert.box', 'Box'),
    cmd('insert.diamond', 'Diamond'),
    cmd('insert.ellipse', 'Ellipse'),
    cmd('insert.hexagon', 'Hexagon'),
    cmd('insert.parallelogram', 'Parallelogram'),
    cmd('insert.cloud', 'Cloud'),
    cmd('insert.cylinder', 'Cylinder'),
    cmd('insert.pipe', 'Pipe'),
    sep,
    cmd('insert.person', 'Person'),
    cmd('insert.actor', 'Standing figure'),
    sep,
    cmd('insert.note', 'Sticky note'),
    cmd('insert.text', 'Text'),
    cmd('insert.zone', 'Zone'),
    // What comes from a file, one level down so that the menu fits a 720px-tall window: a picture, a drawing
    // that becomes a shape of its own (section 4.13), and, for as long as an SVG that lost something on its way to
    // a shape is offered as a flat picture, that offer.
    sub(FROM_A_FILE, [cmd('insert.image', 'Image'), named('insert.artwork', 'Artwork from an SVG file'), named('insert.file', 'Any file…'), rescue('insert.asPicture', 'Add as a picture instead')]),
    // The shapes of one's own, in this diagram and kept in this browser: placed again from one list.
    cmd('insert.myShapes', 'My shapes…'),
    // There only while the brand that the drawing wears has a logo.
    extra(BRAND_LOGO_COMMAND, BRAND_LOGO),
    sep,
    // The Connect tool, offered here as one more thing to insert: this is where people look for arrows.
    cmd('tool.connect', 'Connector tool', 'Connector'),
    extra('insert.connector', 'Connect the selected shapes'),
    // Two shapes that both exist, joined by the name of the second (src/ui/connectTo). Its command is there in AI
    // factory alone, so Basic's Insert menu is what it was; in AI factory the row stays, greyed, while it cannot run.
    // Greyed, it says under its name what it waits for, as the list of commands does: silent it was a riddle.
    { ...later('insert.connectTo', 'Connect this shape to…'), saysWhy: true },
    // What usually goes with the shape in hand (src/ui/suggest): greyed with its reason.
    { ...later('suggest.open', 'Add what goes with this shape…'), saysWhy: true },
    // A sandbox, a runtime or another zone drawn round the selected shapes (src/ui/putIn): there in AI factory alone, greyed with its reason.
    { ...later('shape.putIn', 'Put in…'), saysWhy: true },
    sub('Connected shape', [
      cmd('insert.connected.east', 'Add connected shape to the right', 'To the right'),
      cmd('insert.connected.west', 'Add connected shape to the left', 'To the left'),
      cmd('insert.connected.north', 'Add connected shape above', 'Above'),
      cmd('insert.connected.south', 'Add connected shape below', 'Below'),
      sep,
      cmd('insert.connected.above', 'Add connected shape on the layer above', 'On the layer above'),
      cmd('insert.connected.below', 'Add connected shape on the layer below', 'On the layer below'),
      sep,
      { ...later('insert.block', 'Insert a block…'), saysWhy: true },
    ]),
    sep,
    sub('Concepts', [list('concepts')]),
  ],
}

const ARRANGE: MenuSpec = {
  id: 'arrange',
  label: 'Arrange',
  entries: [
    // The selected shapes become a group, or separate shapes again (src/ui/groups): by the registry's titles; a greyed one says why.
    { ...titled('arrange.group'), optional: true, saysWhy: true },
    { ...titled('arrange.ungroup'), optional: true, saysWhy: true },
    sep,
    // Lining shapes up rests on one whole group, and Space evenly on a group and one shape: a row that is greyed for that says so.
    ...[
      cmd('arrange.alignLeft', 'Align left'),
      cmd('arrange.alignCenterX', 'Align centre'),
      cmd('arrange.alignRight', 'Align right'),
      cmd('arrange.alignTop', 'Align top'),
      cmd('arrange.alignCenterZ', 'Align middle'),
      cmd('arrange.alignBottom', 'Align bottom'),
    ].map(saysWhyOverAGroup),
    sep,
    ...[cmd('arrange.distributeX', 'Space evenly left to right'), cmd('arrange.distributeZ', 'Space evenly top to bottom'), extra('arrange.matchSize', 'Make the same size')].map(saysWhyOverAGroup),
    sep,
    cmd('arrange.tidyConnectors', 'Tidy the connectors'),
    // The connectors' other act of this menu: turns the selected ones round (commands/reverseConnectors.ts).
    titled('style.reverse'),
    sub('Arrange the shapes', [
      cmd('arrange.shapes.right', 'Arrange the shapes left to right', 'Left to right'),
      cmd('arrange.shapes.down', 'Arrange the shapes top to bottom', 'Top to bottom'),
      // The layer in hand alone. Greyed, each says why: which layer is in hand is not seen in this menu.
      { ...cmd('arrange.layer.right', 'Arrange this layer left to right', 'This layer, left to right'), saysWhy: true },
      { ...cmd('arrange.layer.down', 'Arrange this layer top to bottom', 'This layer, top to bottom'), saysWhy: true },
    ]),
    sep,
    cmd('arrange.rotateCw', 'Rotate right'),
    cmd('arrange.rotateCcw', 'Rotate left'),
    extra('arrange.resetRotation', 'Straighten'),
    sep,
    // One row for the five that lift a shape off its layer and change its height: the menu fits a 720px-tall window.
    sub('Lift and height', [
      cmd('arrange.liftUp', 'Lift up'),
      cmd('arrange.liftDown', 'Lower'),
      extra('arrange.dropToLayer', 'Set down on its layer'),
      cmd('arrange.taller', 'Make taller'),
      cmd('arrange.shorter', 'Make shorter'),
    ]),
    sep,
    cmd('layer.sendUp', 'Move selection to the layer above'),
    cmd('layer.sendDown', 'Move selection to the layer below'),
    sep,
    sub('Nudge', [
      cmd('edit.nudge.left', 'Nudge left', 'Left'),
      cmd('edit.nudge.right', 'Nudge right', 'Right'),
      cmd('edit.nudge.up', 'Nudge up', 'Up'),
      cmd('edit.nudge.down', 'Nudge down', 'Down'),
      sep,
      cmd('edit.nudgeBig.left', 'Nudge left, big step', 'Left, big step'),
      cmd('edit.nudgeBig.right', 'Nudge right, big step', 'Right, big step'),
      cmd('edit.nudgeBig.up', 'Nudge up, big step', 'Up, big step'),
      cmd('edit.nudgeBig.down', 'Nudge down, big step', 'Down, big step'),
    ]),
  ],
}

const LAYERS: MenuSpec = {
  id: 'layers',
  label: 'Layers',
  entries: [
    cmd('layer.addAbove', 'Add layer above'),
    cmd('layer.addBelow', 'Add layer below'),
    cmd('layer.duplicate', 'Duplicate layer'),
    cmd('layer.rename', 'Rename layer'),
    // Two layers become one: the active layer goes into the one below it, which keeps its name.
    extra('layer.mergeDown', 'Merge layer down'),
    cmd('layer.delete', 'Delete layer'),
    // What is done with several layers at once: the ones ticked in the Layers panel, as in a picture editor.
    // One row, to keep this menu inside a 720px-tall window; the names are the commands' own, so the menu, the
    // palette and the panel call each thing the same. Until a layer is ticked most of these are greyed, and
    // nothing else in the menu says what ticking is: each says what it waits for.
    subThatSaysWhy('Ticked layers', [
      { ...titled('layer.showOnlyTicked'), optional: true },
      extra('layer.showTicked', 'Show the ticked layers'),
      extra('layer.hideTicked', 'Hide the ticked layers'),
      extra('layer.lockTicked', 'Lock the ticked layers'),
      sep,
      extra('layer.merge', 'Merge the ticked layers'),
      extra('layer.deleteTicked', 'Delete the ticked layers'),
      sep,
      extra('layer.tick', 'Tick this layer'),
      extra('layer.tickAll', 'Tick all layers'),
      extra('layer.tickNone', 'Untick all layers'),
    ]),
    sep,
    cmd('layer.up', 'Go to the layer above'),
    cmd('layer.down', 'Go to the layer below'),
    cmd('layer.reorderUp', 'Move layer up'),
    cmd('layer.reorderDown', 'Move layer down'),
    sep,
    cmd('layer.toggleVisible', 'Show layer'),
    titled('layer.solo'),
    // The cut (scene/stage/sheets/layerCut.ts): the active layer and those beneath it, and nothing above.
    cmd('layer.cut', 'Show this layer and those beneath'),
    cmd('layer.showAll', 'Show all layers'),
    cmd('layer.toggleLock', 'Lock layer'),
    sep,
    // Dimming: the layers being worked on stay as they are, the rest are dimmed and out of the pointer's reach.
    // The names are the commands' own, so the menu, the palette and a layer row's menu call it the same thing.
    titled('layer.focus'),
    titled('layer.focusToggle'),
    sep,
    cmd('layer.sendUp', 'Move selection to the layer above'),
    cmd('layer.sendDown', 'Move selection to the layer below'),
    cmd('select.layer', 'Select everything on this layer'),
    sep,
    // How the stack looks in the 3D view, under the layers pane's own heading: how far apart the layers stand,
    // and how solid their sheets are (ui/layers/sheetSolid.ts). One row: this menu has no room for more in a
    // 720px-tall window.
    sub('In the 3D view', [
      cmd('layer.spreadMore', 'Spread layers apart'),
      cmd('layer.spreadLess', 'Bring layers closer'),
      sep,
      extra('layer.sheetSolid', 'Make this layer’s sheet solid'),
      extra('layer.sheetOutline', 'Show only the outline of this layer’s sheet'),
      extra('layer.sheetsSeeThrough', 'Make every sheet see-through'),
    ]),
  ],
}

const VIEW: MenuSpec = {
  id: 'view',
  label: 'View',
  entries: [
    cmd('view.2d', '2D view'),
    cmd('view.3d', '3D view'),
    cmd('view.toggleMode', 'Switch between 2D and 3D'),
    sep,
    cmd('view.zoomIn', 'Zoom in'),
    cmd('view.zoomOut', 'Zoom out'),
    extra('view.zoomReset', 'Zoom to 100%'),
    cmd('view.fit', 'Zoom to fit'),
    cmd('view.fitSelection', 'Zoom to selection'),
    sep,
    // Show only (section 4.17): the selected shapes and the connectors between them stay, the rest steps out
    // of sight until everything is shown again. A way of looking, so it is here and not under Edit.
    named('view.showOnlySelection', 'Show only the selection'),
    named('view.showAll', 'Show everything'),
    sep,
    // Where the camera looks from and how it draws what it sees: the same five controls as the camera bar of
    // the 3D view, then moving it a step at a time from the keyboard. The projection and the steps sit in
    // here, not beside it, to keep this menu on the screen (see Interface).
    sub('Viewpoint', [
      cmd('view.top', 'Top view'),
      cmd('view.front', 'Front view'),
      cmd('view.side', 'Side view'),
      cmd('view.iso', 'Isometric view'),
      sep,
      titled('view.projection'),
      sep,
      sub('Move the view', [
        cmd('view.pan.left', 'Pan left'),
        cmd('view.pan.right', 'Pan right'),
        cmd('view.pan.up', 'Pan up'),
        cmd('view.pan.down', 'Pan down'),
        sep,
        cmd('view.orbit.left', 'Orbit left'),
        cmd('view.orbit.right', 'Orbit right'),
        cmd('view.orbit.up', 'Orbit up'),
        cmd('view.orbit.down', 'Orbit down'),
      ]),
    ]),
    // What zooming in from above does to the stack of layers (section 4.9). Two settings that work side by
    // side: the layer you pass through fades to a ghost, and the layers further down wait out of sight.
    // Both are switches of the layers panel too: one row here, to keep this menu on the screen (see Interface).
    sub('Layers as you zoom', [
      named('view.dive', 'Fade layers as you zoom through them'),
      named('view.reveal', 'Reveal lower layers as you zoom in'),
    ]),
    // The view a drawing opens in is one of its own (src/scene/overlay: the canvas's rows): set here, and taken back.
    sub('Saved views', [
      cmd('view.saveView', 'Save this view'),
      extra('view.startView', 'Set this view as the start view'),
      extra('view.startView.clear', 'Remove the start view'),
      sep,
      list('savedViews'),
    ]),
    sep,
    // A shape can hold a diagram of its own (ARCHITECTURE.md section 4.10). Moving between a diagram and the
    // ones inside its shapes is a change of view, so it lives here; one row, to keep this menu on the screen.
    subThatSaysWhy('Diagram inside', [
      named('diagram.open', 'Open the diagram inside'),
      // The same diagram with a tab of its own on the strip of open diagrams (src/ui/docTabs/placeTabs.ts).
      titled('diagram.openInTab'),
      named('diagram.close', 'Back to the diagram above'),
      // Out of the diagram inside, to a shape a connector leads to (src/ui/inside/outsideCommand.ts).
      named('diagram.goOutside', 'Go to a shape outside this diagram'),
      named('diagram.root', 'Back to the top'),
      // Renames the diagram that is open, where the breadcrumb shows it (finding exploding-9).
      extra('diagram.rename', 'Rename this diagram'),
      sep,
      // Several selected shapes become the diagram inside one new shape (src/ui/wrap); greyed with fewer than two.
      extra('diagram.wrap', 'Wrap the selection in a new shape'),
      extra('diagram.unwrap', 'Unwrap this shape'),
      // The selected shapes go into the diagram inside another shape, chosen by its name (src/ui/moveInto): what a
      // drag onto a shape does, for the keyboard. Greyed with nothing selected, and says so.
      extra('diagram.moveInto', 'Move into the diagram inside…'),
      named('diagram.create', 'Create a diagram inside'),
      named('diagram.remove', 'Remove the diagram inside'),
      sep,
      // Gives the selected shape's diagram to every shape like it; the rows finish the sentence.
      sub('Use this diagram for', [
        cmd('diagram.applySimilar.type', 'Use this diagram for everything of the same type', 'Everything of the same type'),
        cmd('diagram.applySimilar.shape', 'Use this diagram for everything of the same shape', 'Everything of the same shape'),
        cmd('diagram.applySimilar.text', 'Use this diagram for everything with the same text', 'Everything with the same text'),
        cmd('diagram.applySimilar.colour', 'Use this diagram for everything of the same colour', 'Everything of the same colour'),
      ]),
    ]),
    sep,
    // What the diagram stands on: the colour behind it, then its grid, its layers' sheets and its shadows. One
    // row for all of it, which is also what a right click on the canvas offers; it makes the room the three
    // modes at the foot of this menu take (see Interface). "More colours…" and "A picture…" are worded here, under the five.
    sub('Canvas', [
      list('backgrounds'),
      later('view.background.custom', 'More colours…'),
      later('view.background.picture', 'A picture…'),
      sep,
      cmd('view.grid', 'Show grid'),
      // How the grid is drawn, as the canvas's right-click menu lists it: one row for the styles, each ticked by its
      // command, and after a line the way to the colour of the grid, titled by its command.
      sub(GRID_STYLE, [...GRID_STYLES.map((style) => later(gridStyleCommand(style), GRID_STYLE_NAMES[style])), sep, extra(GRID_COLOUR_COMMAND, GRID_COLOUR)]),
      cmd('view.snap', 'Snap to grid'),
      cmd('view.sheets', 'Show layer sheets'),
      cmd('view.shadows', 'Show shadows'),
      // Whether the dashes that travel and the glows that pulse hold still on this page: by the title of its command,
      // with its second line under it; greyed it says why there.
      { ...titled(MOTION_HELD_COMMAND), optional: true, saysWhy: true, saysHint: true },
      sep,
      extra('view.canvas', 'More canvas properties…'),
      // The one row on the screen that says the canvas has a menu of its own, with the key that opens it.
      extra('stage.menu', 'Open the right-click menu'),
    ]),
    // The shapes' names: whether they face the camera, and whether one too small to read is drawn once more at a
    // size that can be (src/scene/names). One row for the two, to keep this menu on the screen (see Interface).
    sub('Names', [cmd('view.labels', 'Labels face the camera'), cmd('view.names', 'Readable names')]),
    // No rule under it: the foot of this menu has a row more, and the menu stays inside a window 720 px tall.
    // How the diagram is drawn: the set of pictures its concept shapes are made of (section 4.13). Stepping to
    // the next theme has a key, so the row that teaches it closes the list.
    sub(ICON_SET, [list('shapeThemes'), sep, named('theme.next', NEXT_ICON_SET)]),
    // Which shapes it is written with: the notation in use is ticked, and a greyed row says why nothing would turn.
    // Under a line the way back.
    subThatSaysWhy(NOTATION_MENU, [writtenAs('c4'), writtenAs('threat'), writtenAs('plain'), sep, writtenAs('none')]),
    // Folded away to keep this, the longest menu, inside a 720px-tall window. (The dark or light theme of the
    // interface has a button of its own in the top bar; the diagram's own look, just above, is what people
    // look for in a View menu.) The move gizmo is here too: like the panels, it is part of the editor that is
    // laid over the diagram, not part of how the diagram is drawn.
    sub('Interface', [
      // Which of the app's two interfaces is in use (docs/design/ai-factory-core.md, section 1), the one that
      // is ticked: the same choice as the switch in the top bar, and the way back from either.
      later('factory.interface.factory', 'AI factory'),
      later('factory.interface.basic', 'Basic'),
      sep,
      // The whole side panel, then its two parts.
      titled('view.panel.side'),
      cmd('view.panel.layers', 'Show layers panel'),
      cmd('view.panel.inspector', 'Show properties panel'),
      // The open view's own tab of the side panel (the core's section 11). A row of AI factory
      // alone: Basic has no views, so there its command cannot run and the row is not shown.
      inFactory('factory.panel', 'Show this view’s panel'),
      titled('view.gizmo'),
      sep,
      cmd('view.theme', 'Switch theme'),
      // The size of the window's own words (src/ui/settings/textSizeCommands.ts), under the window's own look: a step
      // larger, a step smaller, the usual size, and the part of Settings. Each row is there once its command is, so
      // a list of rows that is pinned without them stays as it is.
      sep,
      { ...titled('settings.textLarger'), optional: true },
      { ...titled('settings.textSmaller'), optional: true },
      { ...titled('settings.textUsual'), optional: true },
      { ...titled('settings.textSize'), optional: true },
      sep,
      titled('view.ui'),
      sep,
      // The way home when the window is in a state nobody remembers how to leave: everything above, and the
      // view, the run and the camera, as a fresh start has them (src/commands/windowBack.ts). A row of AI
      // factory alone, as its command is.
      inFactory('view.windowBack', 'Put the window back as it opens'),
      // The switch between the classic UI and the simple one, UI-v2 (src/commands/shellSwitch.ts), with the
      // window's other large deed and under no rule of its own. Each of the two is there only while its command
      // can run: so one row stands, the way to the interface that is not in use, and none in a tutorial.
      { ...titled('view.shell.lean'), optional: true, whenAvailable: true },
      { ...titled('view.shell.full'), optional: true, whenAvailable: true },
    ]),
    sep,
    // The modes of the window, at the first level and by their names (a person who looks for one must find it
    // here): the app on the whole screen, the stage alone for an audience, and building with most windows gone.
    // "Full screen" and "Present" are rows of both interfaces; "Distraction-free build" is AI factory's alone,
    // left out until its command is there. Under them the look of what is active while presenting, a switch
    // with its tick: there while it can be turned (in both interfaces), as the line while presenting has it.
    cmd('view.fullScreen', 'Full screen'),
    cmd('factory.present', 'Present'),
    inFactory('view.buildOnly', 'Distraction-free build'),
    inFactory('factory.present.spotlight', 'Spotlight while presenting'),
  ],
}

const FLOW: MenuSpec = {
  id: 'flow',
  label: 'Flow',
  entries: [
    cmd('flow.toggle', 'Play data flow'),
    cmd('flow.stop', 'Stop and reset data flow'),
    cmd('flow.burst', 'Send a burst of packets'),
    sep,
    cmd('flow.faster', 'Faster data flow'),
    cmd('flow.slower', 'Slower data flow'),
    sep,
    cmd('flow.counters', 'Show packet counters'),
    cmd('flow.liveFeed', 'Connect a live feed'),
    sep,
    // Phases, one level down: the rows of the Factory menu but the roadmap's, which is a sheet of the AI factory interface.
    sub(PHASES_MENU, [PHASE_START, ...PHASE_WINDOW_ROWS]),
    sep,
    // A breakpoint pauses the data flow as a packet arrives at its shape (src/ui/breakpoints): on the selected
    // shapes, by the registry's title, which says what a press will do, and the way to clear them all. A
    // greyed one says why: a person who opens this menu with nothing selected is told what to do first.
    { ...titled(BREAKPOINT), saysWhy: true },
    { ...titled(CLEAR_ALL), saysWhy: true },
    START_END_POINTS,
  ],
}

/**
 * The AI factory interface's own menu, where Basic has Flow (docs/design/ai-factory-core.md, 1.5, and the last
 * note of 7.1, which sets this order): the views (the fifth once it has its tab); the scenario in hand; playing
 * it, and presenting it; the run, and with it what work waits for; the lens and the dock; then whatever each view
 * brings of its own, in a submenu named after the view.
 *
 * Every row waits for its command (`commands/defs/factory.ts`, and each view's own commands): until the command
 * exists the row is not there, and until any does neither is the menu. A greyed row says why (`saysWhy`).
 */
const FACTORY: MenuSpec = {
  id: 'factory',
  label: 'Factory',
  whenFilled: true,
  saysWhy: true,
  entries: [
    // The views, one level down (with a row each, this menu was as tall as a window of
    // 720 px lets it be). The open one is ticked. "Build view", as the View menu says "2D view": the bare names
    // are the submenus at the foot of this menu. Both are the word on the view's tab (`viewName`).
    sub(VIEWS_MENU, [
      later('factory.view.build', `${viewName('build')} view`),
      later('factory.view.story', `${viewName('story')} view`),
      later('factory.view.simulate', `${viewName('simulate')} view`),
      later('factory.view.observe', `${viewName('observe')} view`),
      { ...later('factory.view.bottleneck', `${viewName('bottleneck')} view`), whenAvailable: true }, // there once the view has its tab
      later('factory.view.movie', `${viewName('movie')} view`),
      later('factory.view.phases', `${viewName('phases')} view`),
      // The views a person added, one level further down: forty of them cannot each have a row here. The row is
      // there only while a view is added (a submenu with nothing in it is no row).
      sub(MORE_VIEWS, [list('addedViews')]),
    ]),
    // The phases' window stands where a phase holds the stage (src/ui/phases/hold.ts): from every view these rows
    // are the way to a drawing's first phases, to the roadmap's sheet and to the phases' window. Basic's Flow menu
    // has the same rows, declared once above, but the roadmap's.
    sub(PHASES_MENU, [PHASE_START, extra('roadmap.show', ROADMAP_TITLE), ...PHASE_WINDOW_ROWS]),
    sep,
    sub('Scenario', [
      extra('scenario.pick', 'Choose a scenario'),
      extra('scenario.next', 'Next scenario'),
      extra('scenario.previous', 'Previous scenario'),
      sep,
      extra('scenario.new', 'New scenario'),
      extra('scenario.duplicate', 'Duplicate the scenario'),
      extra('scenario.rename', 'Rename the scenario'),
      extra('scenario.delete', 'Delete the scenario'),
    ]),
    sep,
    // Playback. The commands' own titles say what they do when pressed again and what they act on, which the
    // palette has room for; a row here is the few words that find it.
    later('run.toggle', 'Play or pause'),
    extra('run.restart', 'Back to the start'),
    extra('run.stepForward', 'Next step'),
    extra('run.stepBack', 'Previous step'),
    extra('run.faster', 'Faster'),
    extra('run.slower', 'Slower'),
    later('run.sendOne', 'Send one piece of work'),
    // Telling it on a bare stage (docs/design/ai-factory-spec.md, 2.8) closes the playback: ticked while presenting.
    later('factory.present', 'Present'),
    sep,
    // What is done with the run on the stage. One row: before the first run every one of these is greyed and
    // says why, each in a line or two, which this menu has no room for inside a 720px-tall window.
    sub('This run', [
      later('run.follow', 'Follow a piece of work'),
      // By the registry's title, which says what the run is set beside: "Compare with no what-if" while a
      // what-if is on the stage (docs/design/ai-factory-spec.md, 5.3).
      { ...titled('run.compare'), optional: true },
      later('run.again', 'Run it again'),
      later('run.keep', 'Keep this run'),
      later('run.save', 'Save this run'),
      // A trace file from a real system, or a recorded run that was saved as a file, shown in Observe (docs/traces.md).
      later('run.open', 'Open a recorded run…'),
      sep,
      // What work waits for (docs/design/ai-factory-toc.md, T2.6 and T7.1): the signs a run draws, ticked
      // while they are on; the way to what holds work up at this moment; and the whole stream, which plays in
      // Bottleneck and has its row once that view has its tab. Here, one level down, because the menu itself has
      // no room for a row inside a 720px-tall window once the fifth view is on the strip.
      extra('factory.waits', WAITS_TITLE),
      later('factory.waits.next', 'Go to what holds work up now'),
      { ...titled('factory.stream'), optional: true },
    ]),
    // A breakpoint on the selected shapes, the way to clear them all and the way on to the next one
    // (src/ui/breakpoints). One row here, for the menu has room for no more inside a 720px-tall window; each
    // row under it by the registry's title, which says what a press will do ("Set a breakpoint", "Clear the
    // breakpoint"), and a greyed one says why.
    subThatSaysWhy(BREAKPOINTS_MENU, [
      { ...titled(BREAKPOINT), optional: true },
      { ...titled(CLEAR_ALL), optional: true },
      { ...titled(TO_BREAKPOINT), optional: true },
    ]),
    // The card that steps a piece of work, a debugger's four steps and the camera that goes with the piece
    // (src/ui/runDebug): the way to them before a run is played, when the card is not on the stage yet. One row
    // here, as for the breakpoints; each row under it by the registry's title, and a greyed one says why.
    subThatSaysWhy(STEPPING_MENU, [
      { ...titled(STEP_CARD), optional: true },
      { ...titled(STEP_OVER), optional: true },
      { ...titled(STEP_INTO), optional: true },
      { ...titled(STEP_OUT), optional: true },
      { ...titled(STEP_BACK), optional: true },
      { ...titled(POV), optional: true },
    ]),
    // The lens (2.7): what the shapes show and what is lit, the one in use ticked; stepping through them has a
    // key, so the row that teaches it closes the list (as "Next icon set" does in View).
    sub(SHAPES_SHOW, [list('lenses'), list('lensTeams')]),
    extra('factory.dock', DOCK_TITLE),
    sep,
    sub(viewName('build'), [ofView('build'), sep, ...START_END_ROWS]),
    sub(viewName('story'), [ofView('story')]),
    sub(viewName('simulate'), [ofView('simulate')]),
    sub(viewName('observe'), [ofView('observe')]),
    sub(viewName('bottleneck'), [ofView('bottleneck')]),
  ],
}

/**
 * Building with an agent (ARCHITECTURE.md section 4.16). The chat itself lives in the side panel; this is its
 * place on the map, next to the button in the top bar.
 */
const AGENT: MenuSpec = {
  id: 'agent',
  label: 'Agent',
  entries: [
    named('agent.chat', 'Chat with an agent'),
    named('agent.newChat', 'Start a new chat'),
    named('agent.history', 'Chat history…'),
    // The microphone of the chat, after the chat's own three rows, on a plain diagram as in AI factory: not there until its command is.
    later('voice.listen', LISTEN_TITLE),
    later('voice.hearing', HEARING_TITLE),
    later('voice.aloud', ALOUD_TITLE),
    later('agent.chooseAgent', 'Choose the agent, model and effort'),
    // An agent the person runs themselves, outside the app: the row says whether one can connect.
    { ...later('agent.connect', CONNECT_TITLE), saysHint: true },
    later('agent.liveEvents', LIVE_EVENTS_TITLE),
    sep,
    named('agent.stop', 'Stop the agent'),
  ],
}

const HELP: MenuSpec = {
  id: 'help',
  label: 'Help',
  entries: [
    // The tutorials first: Help is where someone who is new looks. "Learn this view" is AI factory's.
    extra('help.tutorials', 'Tutorials'),
    inFactory('help.learnView', 'Learn this view'),
    sep,
    // The way to an agent of the person's own, with whether one can connect: in Help, where a person looks for it.
    { ...later('agent.connect', CONNECT_TITLE), saysHint: true },
    later('agent.liveEvents', LIVE_EVENTS_TITLE),
    cmd('help.palette', 'Find a command'),
    cmd('help.shortcuts', 'Keyboard shortcuts'),
    // A message that went by too fast can be read again (registered by the toasts themselves).
    extra('help.messages', 'Show recent messages'),
    // Shortcuts of one letter get in the way of speech input and of a hand resting on the keyboard: they can
    // be switched off here, where someone looking for a way to do that would look (finding a11y-17).
    extra('help.singleKeys', 'Use single-key shortcuts'),
    sep,
    cmd('file.examples', 'Browse examples'),
    // What a person can add of their own, and where: the last row, titled by its command.
    titled('help.extend'),
  ],
}

/** The menu bar of the Basic interface, left to right. */
export const MENUS: MenuSpec[] = [FILE, EDIT, INSERT, ARRANGE, LAYERS, VIEW, FLOW, AGENT, HELP]

/** The menu bar of the AI factory interface: the same, with the Factory menu where Flow is. */
export const FACTORY_MENUS: MenuSpec[] = MENUS.map((spec) => (spec === FLOW ? FACTORY : spec))

/** The menu bar of an interface, left to right. */
export function menusFor(appMode: AppMode): MenuSpec[] {
  return appMode === 'factory' ? FACTORY_MENUS : MENUS
}

/** Every command id the menus name directly (not the dynamic lists). Used by tests and for reporting gaps. */
export function staticCommandIds(entries: MenuEntry[] = MENUS.flatMap((m) => m.entries)): string[] {
  const ids: string[] = []
  for (const entry of entries) {
    if (entry.type === 'command') ids.push(entry.id)
    else if (entry.type === 'submenu') ids.push(...staticCommandIds(entry.entries))
  }
  return ids
}
