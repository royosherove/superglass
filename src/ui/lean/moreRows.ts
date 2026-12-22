import {
  AT_THE_RIGHT,
  BASIC,
  CLASSIC_BARS_HERE,
  CLASSIC_BARS_SAYS,
  helpFor,
  howItIsTold,
  keepHere,
  MORE_OF_PRESSED_SAYS,
  MORE_ROWS,
  MORE_SAYS,
  moreOf,
  PANEL_NAMES,
  SAID_EARLIER,
  scenarioIs,
  SHEET_NAMES,
  THE_CHAT,
  THE_RECORD,
  thePanel,
  UNDER_THE_DRAWING,
  viewsOwnPanel,
} from '../../factory/words/leanLines'
import { openScenario } from '../../factory'
import { whyNoBreakToGoBackTo } from '../../factory/breakStop'
import { PANEL_UNDER_DRAWING } from '../../factory/words/shellNames'
import { opensItsLink } from '../../model/linkedDiagram'
import { BREAKPOINTS_MENU } from '../../runDebug/words'
import { useDoc } from '../../store/docStore'
import { selectedEdges, selectedNodes } from '../../store/selectors'
import { sideViewTab } from '../agent/sideTabs'
import { BACK_TO_BREAKPOINT, BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT } from '../breakpoints/ids'
import { itemsOf } from '../chrome/AppMenus'
import { BASIC_PLACE, placeNow } from '../chrome/leanPlace'
import type { Place } from '../chrome/leanPlace'
import type { ListSource, MenuEntry } from '../chrome/menuSpec'
import { scenarioName } from '../factory/scenarios'
import { SHAPES_SHOW } from '../factory/shellWords'
import { HOW_IT_IS_TOLD } from '../factory/story/storyWords'
import { viewRow } from '../factory/viewList'
import { diagramInside } from '../inspector/diagramLinks'
import type { MenuItem } from '../kit'
import { ROADMAP_BUTTON } from '../roadmap/words'
import type { SheetPage } from '../sidePanel/away'
import { SUGGEST_OPEN } from '../suggest/commands'
import { titled, worded } from './nameList'
import { breakpointOnLine, goesWithInMore } from './pressed'

/*
 * THE ONE TABLE OF THE ROWS OF "MORE", the list that ends the simple UI's (UI-v2's) place line: for each place
 * what it holds deeper than the two lines. Every list has four groups in one order: the pages that can stand
 * at the right of the drawing, the same everywhere; the place's own rows; in AI factory the one row that opens
 * the small list of breakpoints; the last rows, the same everywhere.
 *
 * A row is data: a command of the classic UI by its id, under the simple UI's words or under its own title; a
 * small list of such rows; or one of the menus' own lists. A view's own command is named by its id and never
 * imported: this folder rides in one download and a view's file comes when its view does (a view's file of
 * words alone is read here: ./firstPaint.test.ts). The list is made by
 * the menus' own machinery (../chrome/menuSpec.ts): the key, the tick, the grey and the reason of a row are its
 * command's, and a row is left out until its command is registered.
 *
 * THE FILE HOLDS TWO LISTS: that of a place, and at its foot that of what is pressed, shapes, connectors or both,
 * which "More" of the tool line opens (./PressedTools.tsx). Both are rows of this one form, made by the same
 * machinery, and both end in "Classic bars here".
 */

/** A command as a row. */
export interface CommandRow {
  command: string
  /** The row's words; a row without says its command's own title. */
  words?: string
  /** The row is there only while its command can run. */
  whileItCanRun?: true
  /** A second, quieter line under the words. */
  says?: string
  /** The row opens the panel under the drawing, and says so in a quiet note. */
  under?: true
}

/** One of the menus' own lists: under its words a small list, without words its rows where it stands. */
export interface SourceRow {
  source: Extract<ListSource, 'lenses' | 'savedViews' | 'shapeThemes'>
  words?: string
}

/** A small list of rows under words of its own. */
export interface ListRow {
  words: string
  rows: readonly (CommandRow | SourceRow)[]
}

export type MoreRow = CommandRow | SourceRow | ListRow

/** What a place's list holds beyond the first two rows and the last ones. */
export interface PlaceRows {
  /** The place's own page at the right: the third row of the first group. */
  page?: CommandRow
  /** What "Properties" says under its word in this place, where it shows something of the drawing's own with nothing pressed. */
  propertiesSays?: string
  /** The first of the place's own rows, where its words are made as the list is: they name what is in hand now. */
  first?: () => CommandRow
  /** The place's own rows, in their order. */
  own: readonly MoreRow[]
}

/** "Show this view’s panel" (src/commands/defs/factory.ts): the page of the open view, where that view has one. */
const VIEW_PAGE = 'factory.panel'
/** "Show or hide the panel under the drawing" (src/commands/defs/factory.ts). */
export const PANEL_UNDER = 'factory.dock'
/** That command as a row, under the place's word for its panel or under its own title: there only while the open view has brought such a panel. */
const under = (words?: string): CommandRow => ({ command: PANEL_UNDER, words, whileItCanRun: true, under: true })

const keepThisRun: ListRow = { words: MORE_ROWS.keepRun, rows: [{ command: 'run.keep' }, { command: 'run.save' }] }
const fromThisPath: CommandRow = { command: 'scenario.fromHere', words: MORE_ROWS.fromPath }
/** What the shapes show: the menus' own list of the lenses, which holds the lenses and the step to the next one and nothing of teams, under the menus' own words. */
const shapesShow: SourceRow = { source: 'lenses', words: SHAPES_SHOW }
/** The set of pictures the shapes are drawn in, under the owner's word for it: the menus' own list of the sets, the drawing's own ticked, and the step to the next one, which wears its key. */
const iconSet: ListRow = { words: MORE_ROWS.iconSet, rows: [{ source: 'shapeThemes' }, { command: 'theme.next', words: MORE_ROWS.nextIconSet }] }
/** Phases, by the six commands that make, name, move and remove them: each under its own title, and a greyed one says why. In Phases and in Basic. */
const phasesChanged: ListRow = { words: MORE_ROWS.phases, rows: [{ command: 'phase.start' }, { command: 'phase.add' }, { command: 'phase.rename' }, { command: 'phase.earlier' }, { command: 'phase.later' }, { command: 'phase.remove' }] }
/** The phases' window, by the rows of it that can run now: the list is there only while one can. In Phases and in Basic. */
const phasesWindow: ListRow = {
  words: MORE_ROWS.phasesWindow,
  rows: [
    { command: 'phase.window', whileItCanRun: true },
    { command: 'phase.windowHide', whileItCanRun: true },
    { command: 'phase.windowMove', whileItCanRun: true },
    { command: 'phase.windowHome', whileItCanRun: true },
    { command: 'phase.chipCorner', whileItCanRun: true },
  ],
}

/**
 * The rows of a breakpoint and of a stop, as one small list under the word that the Run menu has for its own: the jump to the next breakpoint, the
 * clearing of all, the watch window and its way away (a view's commands, by their ids), the way back for a run that left the stop of a breakpoint.
 * Each stands under its command's own title and only while it can run, and a small list with no row is no row of "More": so the list of a place
 * has none before a breakpoint is set, and after a clearing the one row is the command that puts them back, under the title that it has then.
 * The way back stands in one state though it cannot run, grey under its reason: a story whose steps are other steps since the stop, where a
 * person looks for it here and the reason says what to do. Made as the list is: the clock says which state it is.
 */
const breakpoints = (): ListRow => ({
  words: BREAKPOINTS_MENU,
  rows: [
    { command: TO_BREAKPOINT, whileItCanRun: true },
    { command: CLEAR_ALL, whileItCanRun: true },
    { command: 'debug.watch', whileItCanRun: true },
    { command: 'debug.watchAway', whileItCanRun: true },
    whyNoBreakToGoBackTo() === 'otherSteps' ? { command: BACK_TO_BREAKPOINT } : { command: BACK_TO_BREAKPOINT, whileItCanRun: true },
  ],
})

/**
 * The scenario in hand, by the name its picker lists it by, over the command that chooses one. Build's place
 * line draws no picker: asked for by this row, by that command or by its key, the picker stands in the line of
 * tools until Build is left (./scenarioAsked.ts).
 */
const scenarioInHand = (): CommandRow => ({ command: 'scenario.pick', words: scenarioIs(scenarioName(openScenario())) })

/** The seven places and Basic, each with its own rows. A row whose words end in "…" asks before it does anything. */
export const MORE_OF: Readonly<Partial<Record<Place, PlaceRows>>> = {
  build: {
    propertiesSays: MORE_SAYS.propertiesInBuild,
    first: scenarioInHand,
    own: [
      // With the way back from the lanes, there once shapes stand in lanes: the list of what the shapes show holds the lenses alone.
      { words: MORE_ROWS.teams, rows: [{ command: 'teams.set' }, { command: 'arrange.lanes.team' }, { command: 'arrange.lanes.back', whileItCanRun: true }, { command: 'diagram.open', whileItCanRun: true }, { command: 'diagram.create', whileItCanRun: true }] },
      { words: MORE_ROWS.notes, rows: [{ command: 'insert.note' }, { command: 'insert.image' }, { command: 'insert.artwork' }, { command: 'insert.file' }, { command: 'insert.myShapes' }] },
      { words: MORE_ROWS.grid, rows: [{ command: 'view.grid' }, { command: 'view.snap' }, { command: 'view.names' }] },
      { command: 'build.findings', words: MORE_ROWS.check, under: true },
      { command: 'factory.interface.basic', words: MORE_ROWS.basic },
    ],
  },
  observe: {
    page: { command: VIEW_PAGE, words: MORE_ROWS.worthALook, says: MORE_SAYS.worthALook },
    own: [
      under(THE_RECORD),
      { command: 'run.open', words: MORE_ROWS.openRun },
      keepThisRun,
      fromThisPath,
      { command: 'agent.liveEvents', words: MORE_ROWS.live },
    ],
  },
  story: {
    // The row names the fold of Story's page by that page's own word: a file of words, which brings no line of the view with it.
    page: { command: VIEW_PAGE, words: howItIsTold(HOW_IT_IS_TOLD), says: MORE_SAYS.howItIsTold },
    own: [
      { command: 'story.addStep', words: MORE_ROWS.firstStep },
      { command: 'story.branch', words: MORE_ROWS.anotherEnding },
      { command: 'story.problem.next', words: MORE_ROWS.problems },
      under(MORE_ROWS.storyboard),
    ],
  },
  simulate: {
    page: { command: VIEW_PAGE, words: MORE_ROWS.load, says: MORE_SAYS.load },
    own: [{ command: 'simulate.compare.with', words: MORE_ROWS.compare }, under(MORE_ROWS.charts), fromThisPath, keepThisRun],
  },
  bottleneck: {
    // It opens the page and never closes it: the row wears no tick.
    page: { command: 'bottleneck.find', words: MORE_ROWS.beLed },
    own: [{ command: 'bottleneck.prove' }, { command: 'bottleneck.tried', words: MORE_ROWS.tried, under: true }, { command: 'bottleneck.copy', words: MORE_ROWS.asText }, { command: 'bottleneck.play.new' }],
  },
  phases: {
    own: [
      // The roadmap, by the classic UI's word for it.
      under(ROADMAP_BUTTON),
      phasesChanged,
      { command: 'view.showOnlySelection', words: MORE_ROWS.phaseShows, whileItCanRun: true },
      { command: 'deliver.case', words: MORE_ROWS.businessCase },
      phasesWindow,
    ],
  },
  movie: { own: [{ command: 'factory.present.spotlight', words: MORE_ROWS.spotlight }] },
  [BASIC_PLACE]: {
    propertiesSays: MORE_SAYS.propertiesInBasic,
    own: [
      { command: 'flow.counters', words: MORE_ROWS.counters },
      { words: MORE_ROWS.savedViews, rows: [{ command: 'view.saveView' }, { source: 'savedViews' }] },
      // A drawing has phases in Basic too: the two small lists of the place Phases.
      phasesChanged,
      phasesWindow,
      // The kept recordings, while Record is on and a folder keeps them: the row says the command's own title.
      { command: 'view.recordings', whileItCanRun: true },
    ],
  },
}

/** The last row of both lists: the classic bars of the open place, on and off, and under the words what they bring back. */
const classicBars: CommandRow = { command: 'view.shell.bars', words: CLASSIC_BARS_HERE, says: CLASSIC_BARS_SAYS }

/** A place that a view added: its own page and its panel under the drawing, each under its classic title and where the view registered it. */
const ADDED: PlaceRows = { page: { command: VIEW_PAGE }, own: [under()] }

/** The four groups of a place's list, as data: the pages at the right, the place's own rows, the small list of breakpoints, the last rows. */
export interface MoreGroups {
  pages: readonly CommandRow[]
  own: readonly MoreRow[]
  /** The one small list of the rows of a breakpoint and of a stop, in every place of AI factory; Basic has none. */
  breakpoints: readonly ListRow[]
  last: readonly MoreRow[]
}

/** The place's own name, as its tab and the top line say it. */
export function placeName(place: Place): string {
  return place === BASIC_PLACE ? BASIC : (viewRow(place)?.name ?? place)
}

/** The panel under the drawing of `place`, as a sentence names it. */
export function panelName(place: Place): string {
  const names: Partial<Record<Place, string>> = PANEL_NAMES
  return names[place] ?? thePanel(PANEL_UNDER_DRAWING)
}

/** The page at the right, as a sentence names it. */
export function pageName(page: SheetPage, place: Place): string {
  if (page === 'agent') return THE_CHAT
  return page === 'view' ? viewsOwnPanel(placeName(place)) : SHEET_NAMES[page]
}

const isList = (row: MoreRow): row is ListRow => 'rows' in row
const isSource = (row: MoreRow): row is SourceRow => 'source' in row
/** Whether a row opens the place's panel under the drawing. */
const opensPanel = (row: MoreRow): boolean => !isList(row) && !isSource(row) && row.under === true

/**
 * The rows of a place's list, in their order. First "Layers, all of them" and "Properties", and third the place's
 * own page; then the place's own rows, before them the one whose words are made as the list is (Build's
 * scenario), and directly under the one that opens its panel under the drawing the row
 * that keeps that panel, there while the panel stands: a person looks for it beside the panel's row; after them
 * in every place of AI factory the small list of breakpoints (`breakpoints`); last "Shapes
 * show" in every place of AI factory, a row of the list itself (a person changes what the shapes show often),
 * then "Icon set" in every place (the icon set can be chosen in AI factory as well as in Basic),
 * "Said earlier", there once something was said, the place's lesson and "Classic bars here".
 */
export function moreRows(place: Place): MoreGroups {
  const { page, propertiesSays, first, own } = MORE_OF[place] ?? ADDED
  const help: CommandRow = { command: place === BASIC_PLACE ? 'help.tutorials' : 'help.learnView', words: helpFor(placeName(place)), says: MORE_SAYS.help }
  const keep: CommandRow = { command: 'view.shell.keepUnder', words: keepHere(panelName(place)), whileItCanRun: true }
  return {
    pages: [{ command: 'view.panel.layers', words: MORE_ROWS.layers }, { command: 'view.panel.inspector', words: MORE_ROWS.properties, says: propertiesSays }, ...(page ? [page] : [])],
    own: [...(first ? [first()] : []), ...own.flatMap((row) => (opensPanel(row) ? [row, keep] : [row]))],
    breakpoints: place === BASIC_PLACE ? [] : [breakpoints()],
    last: [
      ...(place === BASIC_PLACE ? [] : [shapesShow]),
      iconSet,
      { command: 'help.messages', words: SAID_EARLIER, whileItCanRun: true },
      help,
      classicBars,
    ],
  }
}

/** A row as the menus write one: left out until its command is registered. */
function entryOf(row: MoreRow): MenuEntry {
  if (isList(row)) return { type: 'submenu', label: row.words, entries: row.rows.map(entryOf) }
  if (isSource(row)) return row.words === undefined ? { type: 'list', source: row.source } : { type: 'submenu', label: row.words, entries: [{ type: 'list', source: row.source }] }
  return row.words === undefined ? titled(row.command, row.whileItCanRun) : worded(row.command, row.words, { whenAvailable: row.whileItCanRun === true })
}

/** The commands a group's rows name at the list's top, each with its row: a small list's rows are the menus' to draw. */
const commandsOf = (rows: readonly MoreRow[]): Map<string, CommandRow> => new Map(rows.flatMap((row) => (isList(row) || isSource(row) ? [] : [[row.command, row] as const])))

/**
 * One group as the kit's rows, made by the menus' own machinery, and what the menus have no word for laid on
 * each: the note of a row that opens the panel under the drawing, and a row's second line, in whose place a
 * greyed row says why it cannot run.
 */
function group(id: string, rows: readonly MoreRow[]): MenuItem[] {
  const data = commandsOf(rows)
  return itemsOf({ id: `lean-more-${id}`, label: '', saysWhy: true, entries: rows.map(entryOf) }).map((item) => {
    if (item.type === 'separator' || item.type === 'label' || item.command === undefined) return item
    const row = data.get(item.command)
    if (!row) return item
    return { ...item, ...(row.under && { note: UNDER_THE_DRAWING }), ...(row.says !== undefined && !item.disabled && { description: row.says }) }
  })
}

/**
 * The list that "More" opens for a place: its name, the pages at the right under their heading, the place's own
 * rows with the row of breakpoints as their last, and the last rows, parted by hairlines; the last rows stay in
 * sight where the list is taller than its room. The page of a view is a row only where that view has brought
 * one: before, the command would show another page.
 */
export function moreList(place: Place = placeNow()): MenuItem[] {
  const { pages, own, breakpoints, last } = moreRows(place)
  const hasPage = (row: CommandRow): boolean => row.command !== VIEW_PAGE || sideViewTab() !== null
  const ownRows = group('own', [...own, ...breakpoints])
  const hairline: MenuItem[] = ownRows.length > 0 ? [{ type: 'separator' }] : []
  return [{ type: 'label', label: moreOf(placeName(place)) }, { type: 'label', label: AT_THE_RIGHT }, ...group('pages', pages.filter(hasPage)), ...hairline, ...ownRows, { type: 'separator', pin: true }, ...group('last', last)]
}

/* --------------------------------------------------------------- what is pressed */

/**
 * Whether the bar over a selection would hold its button "Open" for what is pressed: one shape and nothing
 * else, which has a diagram inside or is a Diagram shape, which opens the drawing it links to. The bar's own
 * questions (../inspector/toolbar/parts.tsx), asked again here and of nothing else: the command can run for any
 * one shape, and starts a diagram inside a shape that has none.
 */
function pressedOpensADiagram(): boolean {
  const [shape, ...others] = selectedNodes()
  if (shape === undefined || others.length > 0 || selectedEdges().length > 0) return false
  return diagramInside(useDoc.getState().doc, shape) !== undefined || opensItsLink(shape)
}

/**
 * What the page Properties holds for the pressed shapes, as its row says under its word: for one shape and for
 * several, in AI factory and on a plain diagram. With connectors beside the shapes the row has no second line:
 * the page then shows neither their look nor their size.
 */
function propertiesHoldsForShapes(): string | undefined {
  if (selectedEdges().length > 0) return undefined
  const basic = placeNow() === BASIC_PLACE
  if (selectedNodes().length === 1) return basic ? MORE_OF_PRESSED_SAYS.propertiesInBasic : MORE_OF_PRESSED_SAYS.properties
  return basic ? MORE_OF_PRESSED_SAYS.shapesInBasic : MORE_OF_PRESSED_SAYS.shapes
}

/** The rows of pressed connectors, in their order: the page Properties, which says under its word what it holds for them, and “Options…” under its own title, which rests for several connectors and says why. */
function connectorRows(): CommandRow[] {
  return [{ command: 'view.panel.inspector', words: MORE_ROWS.properties, says: placeNow() === BASIC_PLACE ? MORE_OF_PRESSED_SAYS.connectorsInBasic : MORE_OF_PRESSED_SAYS.connectors }, { command: 'edit.options' }]
}

/** The rows of pressed shapes, in their order: the page Properties, which says under its word what it holds for them, and the commands under their own titles; the command that adds what goes with a shape only where the one pressed shape has such rows (./pressed.ts); the way into a diagram only for one shape that has one; Group and Ungroup each only while it can run; and last, where a drawing is made, the command that sets or clears a breakpoint: where a run is read its button stands on the tool line (./pressed.ts). */
function shapeRows(): CommandRow[] {
  const pressed = { nodeIds: selectedNodes().map((shape) => shape.id), edgeIds: selectedEdges().map((connector) => connector.id) }
  return [
    { command: 'view.panel.inspector', words: MORE_ROWS.properties, says: propertiesHoldsForShapes() },
    { command: 'edit.options' },
    ...(goesWithInMore(placeNow(), pressed) ? [{ command: SUGGEST_OPEN }] : []),
    ...(pressedOpensADiagram() ? [{ command: 'diagram.open' }] : []),
    { command: 'edit.lock' },
    { command: 'shape.turnInto' },
    { command: 'arrange.group', whileItCanRun: true },
    { command: 'arrange.ungroup', whileItCanRun: true },
    { command: 'arrange.liftUp' },
    { command: 'arrange.liftDown' },
    { command: 'file.copyImage.selection' },
    ...(breakpointOnLine(placeNow(), pressed) ? [] : [{ command: BREAKPOINT }]),
  ]
}

/**
 * The list that "More" of the tool line opens for what is pressed, shapes, connectors or both: under its
 * head, which names what is pressed by `name`, its rows, a hairline, and "Classic bars here", which takes the
 * words of what is pressed off the line in this place. Every tool of the bar over what is pressed keeps its
 * other roads too: a right click, the page Properties, its key.
 */
export function pressedMoreList(name: string): MenuItem[] {
  const rows = selectedNodes().length > 0 ? shapeRows() : connectorRows()
  return [{ type: 'label', label: moreOf(name) }, ...group('pressed', rows), { type: 'separator' }, ...group('pressed-last', [classicBars])]
}
