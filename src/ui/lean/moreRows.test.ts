// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import { commandUnavailable } from '../../commands/meta'
import { getCommand, isFunctionKey, liveChord, runCommand } from '../../commands/registry'
import { CLASSIC_BARS_HERE, CLASSIC_BARS_SAYS, howItIsTold, keepHere, MORE_OF_PRESSED_SAYS, MORE_ROWS, MORE_SAYS, moreOf, SAID_EARLIER, thePanel } from '../../factory/words/leanLines'
import { PANEL_UNDER_DRAWING } from '../../factory/words/shellNames'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { BREAKPOINTS_MENU, CLEAR_ALL_TITLE, NEXT_TITLE, NO_WAY_BACK, PUT_BACK_TITLE } from '../../runDebug/words'
import { breakpointsNow, clearAllBreakpoints } from '../../store/runDebug'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { BACK_TO_BREAKPOINT, BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT } from '../breakpoints/ids'
import { BASIC_PLACE } from '../chrome/leanPlace'
import type { Place } from '../chrome/leanPlace'
import { asWhereNoFolderCame } from '../chrome/leanStands'
import { SHAPES_SHOW } from '../factory/shellWords'
import { HOW_IT_IS_TOLD } from '../factory/story/storyWords'
import { registerViewRow, viewRow } from '../factory/viewList'
import { ONE_CONNECTOR_AT_A_TIME } from '../shapeOptions/words'
import { SUGGEST_OPEN } from '../suggest/commands'
import { useOffers } from '../suggest/store'
import type { MenuItem } from '../kit'
import { startLeanCommands } from './leanCommands'
import { MORE_OF, moreList, moreRows, placeName, pressedMoreList } from './moreRows'
import type { CommandRow, MoreRow } from './moreRows'
import { PLACES } from './places'

/*
 * The one table of the rows of "More", the list that ends the simple UI's (UI-v2's) place line: the table
 * alone, as data. That every row's command is there and can run or says why is held where the app's commands
 * and the views' own are loaded (src/commands/defs/leanMore.test.ts); what the list looks like is the browser
 * cases'. And the list "More" of what is pressed, whose rows are the app's own commands and no view's: held
 * here as the list a person opens, with those commands loaded.
 */

// Why a run cannot be put back at a breakpoint is the clock's to say (src/factory/breakStop.test.ts): here the test says it.
const clock = vi.hoisted(() => ({ why: 'none' as 'none' | 'cleared' | 'otherSteps' | 'atIt' | null }))
vi.mock('../../factory/breakStop', async (original) => ({ ...(await original<typeof import('../../factory/breakStop')>()), whyNoBreakToGoBackTo: () => clock.why }))
vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** The seven places in the top line's order, and Basic. */
const EIGHT: readonly Place[] = [...PLACES.map((place) => place.view), BASIC_PLACE]
/** A view that was added while the app runs. */
const ADDED: Place = 'x-costs'

const isCommand = (row: MoreRow): row is CommandRow => 'command' in row
/** The commands of a breakpoint and of a stop, in the order of their small list: the jump to the next breakpoint, the clearing of all, the watch window and its way away, the way back. */
const OF_A_BREAKPOINT = [TO_BREAKPOINT, CLEAR_ALL, 'debug.watch', 'debug.watchAway', BACK_TO_BREAKPOINT]
/** That small list as `written` writes it: each row there only while it can run. */
const BREAKPOINTS = `${BREAKPOINTS_MENU} > ${OF_A_BREAKPOINT.map((id) => `<${id}>?`).join(', ')}`
/** A row in one line: its words, or its command where it says that command's title; `?` where it is there only while it can run; its second line; its note; a small list's rows after `>`; a list of the menus' in brackets. */
function written(row: MoreRow): string {
  if ('rows' in row) return `${row.words} > ${row.rows.map(written).join(', ')}`
  if (!isCommand(row)) return row.words === undefined ? `[${row.source}]` : `${row.words} [${row.source}]`
  return `${row.words ?? `<${row.command}>`}${row.whileItCanRun ? '?' : ''}${row.says === undefined ? '' : ` | ${row.says}`}${row.under ? ' (under the drawing)' : ''}`
}
/** Every command a place's list names, those of its small lists among them, in the list's order. */
function commandsIn(rows: readonly MoreRow[]): string[] {
  return rows.flatMap((row) => ('rows' in row ? commandsIn(row.rows) : isCommand(row) ? [row.command] : []))
}
/** “Icon set” as `written` writes it: the menus’ own list of the sets, then the step to the next one. */
const ICON_SET = `${MORE_ROWS.iconSet} > [shapeThemes], ${MORE_ROWS.nextIconSet}`
const all = (place: Place): MoreRow[] => {
  const { pages, own, breakpoints, last } = moreRows(place)
  return [...pages, ...own, ...breakpoints, ...last]
}

let takeBack: (() => void) | undefined
afterEach(() => {
  takeBack?.()
  takeBack = undefined
  clock.why = 'none'
})

describe('the one table of the rows of “More”', () => {
  it('begins every list with the pages that can stand at the right, the same everywhere: “Layers, all of them”, “Properties”, and third the place’s own page where it has one; and ends it in the last rows, in their order: “Shapes show” in every place of AI factory, Build among them, “Icon set” in every place, “Said earlier”, and the place’s lesson under the place’s own name', () => {
    expect(EIGHT).toEqual(['build', 'observe', 'story', 'simulate', 'bottleneck', 'phases', 'movie', 'basic'])
    expect(Object.keys(MORE_OF).sort()).toEqual([...EIGHT].sort())
    const PAGE: Partial<Record<Place, string>> = { observe: MORE_ROWS.worthALook, story: howItIsTold(HOW_IT_IS_TOLD), simulate: MORE_ROWS.load, bottleneck: MORE_ROWS.beLed }
    for (const place of EIGHT) {
      const { pages, last } = moreRows(place)
      expect(pages.map((row) => [row.words, row.command]), place).toEqual([
        ['Layers, all of them', 'view.panel.layers'],
        ['Properties', 'view.panel.inspector'],
        ...(PAGE[place] === undefined ? [] : [[PAGE[place], place === 'bottleneck' ? 'bottleneck.find' : 'factory.panel']]),
      ])
      const lesson = `Help for ${placeName(place)}`
      const lens = place === BASIC_PLACE ? [] : [`${SHAPES_SHOW} [lenses]`]
      expect(last.map(written), place).toEqual([...lens, ICON_SET, `${SAID_EARLIER}?`, `${lesson} | A lesson, in the advanced UI`, `${CLASSIC_BARS_HERE} | ${CLASSIC_BARS_SAYS}`])
      // Basic has no lens.
      expect(commandsIn(last), place).toEqual(['theme.next', 'help.messages', place === BASIC_PLACE ? 'help.tutorials' : 'help.learnView', 'view.shell.bars'])
    }
    expect(EIGHT.map(placeName)).toEqual(['Build', 'Observe', 'Story', 'Simulate', 'Bottleneck', 'Phases', 'Movie', 'Basic'])
    // What the shapes show is one press deep in Build as in the six other places: its small list of the grid holds it no longer.
    expect(written(moreRows('build').own[3])).toBe('Grid and names > <view.grid>, <view.snap>, <view.names>')
  })

  it('says each row’s words, its second line and its note to the letter, place by place; “…” ends the four worded rows that ask before they do anything, and no other', () => {
    const own = (place: Place): string[] => moreRows(place).own.map(written)
    expect(moreRows('build').pages.map(written)).toEqual(['Layers, all of them', 'Properties | With nothing pressed: the drawing’s own'])
    expect(own('build')).toEqual([
      'Scenario: A working day',
      'Teams, lanes, a diagram inside > <teams.set>, <arrange.lanes.team>, <arrange.lanes.back>?, <diagram.open>?, <diagram.create>?',
      'Notes, pictures and files > <insert.note>, <insert.image>, <insert.artwork>, <insert.file>, <insert.myShapes>',
      'Grid and names > <view.grid>, <view.snap>, <view.names>',
      'Check it for what would not run (under the drawing)',
      'Keep “To fix” open here?',
      'Basic',
    ])
    expect(written(moreRows('observe').pages[2])).toBe('Observe: worth a look | With the run and what happened at a shape')
    expect(own('observe')).toEqual(['The record? (under the drawing)', 'Keep the record open here?', 'Open a recorded run…', 'Keep this run > <run.keep>, <run.save>', 'A scenario from this path', 'Live events and AWS…'])
    // Story's row says the heading of its page's fold, read from the Story view's own words.
    // (The heading's own words are spelled by the Story tab's test file alone: here they are read, by the rule of one test file a word.)
    expect(written(moreRows('story').pages[2]).toLowerCase()).toContain(HOW_IT_IS_TOLD.toLowerCase())
    expect(written(moreRows('story').pages[2])).toBe('Story: how it is told, what the room sees at each step | With the steps and their words, problems, other ways')
    expect(own('story')).toEqual(['Start with the first step, by hand', 'Another ending from this step', 'Problems: steps that can no longer happen', 'The storyboard? (under the drawing)', 'Keep the storyboard open here?'])
    expect(written(moreRows('simulate').pages[2])).toBe('Simulate: the load, how much work arrives and for how long | With how sure, what it should reach, where the numbers come from')
    expect(own('simulate')).toEqual(['Compare two runs…', 'The charts and the table? (under the drawing)', 'Keep the charts and the table open here?', 'A scenario from this path', 'Keep this run > <run.keep>, <run.save>'])
    expect(written(moreRows('bottleneck').pages[2])).toBe('Bottleneck: be led through it, five steps')
    // One name for a place's own page: its row begins with the name its head says, which is the place's.
    for (const place of ['observe', 'story', 'simulate', 'bottleneck'] as const) expect(moreRows(place).pages[2].words, place).toMatch(new RegExp(`^${placeName(place)}: [a-z]`))
    expect(own('bottleneck')).toEqual(['<bottleneck.prove>', 'Tried: everything so far (under the drawing)', 'Keep “Tried” open here?', 'The bottleneck as text', '<bottleneck.play.new>'])
    expect(own('phases')).toEqual([
      'Roadmap? (under the drawing)',
      'Keep the roadmap open here?',
      'Rename, add, move and remove phases > <phase.start>, <phase.add>, <phase.rename>, <phase.earlier>, <phase.later>, <phase.remove>',
      'What a phase shows only?',
      'The business case…',
      'The phases’ window, movable > <phase.window>?, <phase.windowHide>?, <phase.windowMove>?, <phase.windowHome>?, <phase.chipCorner>?',
    ])
    expect(own('movie')).toEqual(['Spotlight while presenting'])
    expect(moreRows(BASIC_PLACE).pages.map(written)).toEqual(['Layers, all of them', 'Properties | With nothing pressed: speed and packet limit'])
    // Basic has the two small lists of phases that the place Phases has, to the letter, after its own two rows.
    // Its last row is the list of the kept recordings, there while its command can run.
    expect(own(BASIC_PLACE)).toEqual(['Packet counters', 'Saved views as slides > <view.saveView>, [savedViews]', own('phases')[2], own('phases')[5], '<view.recordings>?'])
    // Each of the two stands once, and both places read it.
    expect(MORE_OF[BASIC_PLACE]!.own.slice(2, 4).map((row) => MORE_OF.phases!.own.indexOf(row))).toEqual([1, 4])
    // The six second lines stand once each in the words' file; "Properties" has one in Build and in Basic alone.
    expect(Object.values(MORE_SAYS)).toHaveLength(6)
    expect(EIGHT.filter((place) => moreRows(place).pages[1].says !== undefined)).toEqual(['build', BASIC_PLACE])
    const asking = Object.values(MORE_ROWS).filter((words) => words.endsWith('…'))
    expect(asking).toEqual(['Open a recorded run…', 'Live events and AWS…', 'Compare two runs…', 'The business case…'])
    for (const words of Object.values(MORE_ROWS)) expect(words.replace(/…$/, ''), words).not.toMatch(/…|\.\.\./)
  })

  it('makes the first of Build’s own rows as the list is made: “Scenario: ” and the name of the scenario in hand, as its picker lists it, over the command that chooses one; no other place has such a row', () => {
    const first = (): MoreRow => moreRows('build').own[0]
    expect([written(first()), commandsIn([first()])]).toEqual(['Scenario: A working day', ['scenario.pick']])
    const before = { doc: useDoc.getState().doc, scenarioId: useUI.getState().scenarioId }
    try {
      useUI.setState({ scenarioId: useDoc.getState().addScenario({ name: 'A chat message becomes a release' }) })
      expect(written(first())).toBe('Scenario: A chat message becomes a release')
      useUI.setState({ scenarioId: useDoc.getState().addScenario({ name: ' ' }) })
      expect(written(first())).toBe('Scenario: Untitled scenario')
    } finally {
      useDoc.getState().setDocument(before.doc)
      useUI.setState({ scenarioId: before.scenarioId })
    }
    for (const place of EIGHT.filter((one) => one !== 'build')) expect(commandsIn(all(place)), place).not.toContain('scenario.pick')
    expect(MORE_OF.build?.own.map(written)).not.toContain(written(first()))
  })

  it('names nothing twice in one place’s list: no command stands twice, its small lists among them, and no words (a guard)', () => {
    for (const place of [...EIGHT, ADDED]) {
      const commands = commandsIn(all(place))
      expect(commands.filter((id, at) => commands.indexOf(id) !== at), place).toEqual([])
      const words = all(place).flatMap((row) => (row.words === undefined ? [] : [row.words]))
      expect(words.filter((one, at) => words.indexOf(one) !== at), place).toEqual([])
    }
  })

  it('puts the row that keeps the place’s panel under the drawing directly under the row that opens that panel, there only while the panel stands and under the panel’s own name; a place with no such panel has no such row; and every list ends in “Advanced bars here”, which says under its words what it brings back', () => {
    const KEEPS: Partial<Record<Place, string>> = {
      build: 'Keep “To fix” open here',
      observe: 'Keep the record open here',
      story: 'Keep the storyboard open here',
      simulate: 'Keep the charts and the table open here',
      bottleneck: 'Keep “Tried” open here',
      phases: 'Keep the roadmap open here',
    }
    const OPENS: Partial<Record<Place, string>> = { build: 'build.findings', observe: 'factory.dock', story: 'factory.dock', simulate: 'factory.dock', bottleneck: 'bottleneck.tried', phases: 'factory.dock', [ADDED]: 'factory.dock' }
    for (const place of [...EIGHT, ADDED]) {
      const { own, last } = moreRows(place)
      const at = own.findIndex((row) => isCommand(row) && row.command === 'view.shell.keepUnder')
      if (OPENS[place] === undefined) expect(at, place).toBe(-1)
      else {
        expect(own[at], place).toEqual({ command: 'view.shell.keepUnder', words: KEEPS[place] ?? keepHere(thePanel(PANEL_UNDER_DRAWING)), whileItCanRun: true })
        expect(own[at - 1], place).toMatchObject({ command: OPENS[place], under: true })
      }
      expect(commandsIn(all(place)).filter((id) => id === 'view.shell.keepUnder').length, place).toBe(OPENS[place] === undefined ? 0 : 1)
      expect(last.at(-1), place).toEqual({ command: 'view.shell.bars', words: 'Advanced bars here', says: 'The tools and shapes at the left, the zoom buttons, the legend' })
    }
  })

  it('lets no list have more than fourteen rows at its top beside the one row of breakpoints, nor eleven as its place opens, but Observe’s and Build’s, which are known at twelve; the small list of breakpoints has five rows; and no small list more than seven rows of its own beside a list of the menus’ (a guard)', () => {
    /** The rows that are there only once something was said, or while the place's panel stands: not as a place opens. */
    const LATER = new Set(['help.messages', 'view.shell.keepUnder'])
    /** Observe's list with the row that keeps the record under the record's, and Build's with the row of the scenario, which left Build's place line and stands here: each a row longer as it opens. */
    const OPENS: Partial<Record<Place, number>> = { observe: 12, build: 12 }
    for (const place of [...EIGHT, ADDED]) {
      const { pages, own, breakpoints, last } = moreRows(place)
      const top = [...pages, ...own, ...last]
      expect(top.length, place).toBeLessThanOrEqual(14)
      expect(top.filter((row) => !(isCommand(row) && LATER.has(row.command))).length, place).toBeLessThanOrEqual(OPENS[place] ?? 11)
      expect(breakpoints.map((list) => list.rows.length), place).toEqual(place === BASIC_PLACE ? [] : [5])
      for (const row of all(place)) if ('rows' in row) expect(row.rows.filter(isCommand).length, row.words).toBeLessThanOrEqual(7)
    }
  })

  it('gives a place that a view added the two pages, then that view’s own page and its panel under the drawing, each under its classic title and there only where the view brought it, and the last rows under the view’s name', () => {
    takeBack = registerViewRow({ ...viewRow('observe')!, view: 'x-costs', name: 'Costs', command: 'factory.view.x-costs' })
    const { pages, own, last } = moreRows(ADDED)
    expect(pages.map(written)).toEqual(['Layers, all of them', 'Properties', '<factory.panel>'])
    expect(own.map(written)).toEqual(['<factory.dock>? (under the drawing)', `${keepHere(thePanel(PANEL_UNDER_DRAWING))}?`])
    expect(last.map(written)).toEqual([
      'Shapes show [lenses]',
      ICON_SET,
      'Said earlier?',
      'Help for Costs | A lesson, in the advanced UI',
      'Advanced bars here | The tools and shapes at the left, the zoom buttons, the legend',
    ])
  })

  it('keeps the way back to a breakpoint in the small list of breakpoints where it cannot run in one state alone, a story whose steps are other steps since the stop: there a person looks for it; in every other state the row is there only while it can run, and Basic has no such list', () => {
    const factory = EIGHT.filter((place) => place !== BASIC_PLACE)
    const wayBack = (place: Place): string => written(moreRows(place).breakpoints[0].rows.at(-1)!)
    for (const why of ['none', 'cleared', 'atIt', null] as const) {
      clock.why = why
      for (const place of [...factory, ADDED]) expect(wayBack(place), `${place}, ${why}`).toBe(`<${BACK_TO_BREAKPOINT}>?`)
    }
    clock.why = 'otherSteps'
    for (const place of [...factory, ADDED]) expect(wayBack(place), place).toBe(`<${BACK_TO_BREAKPOINT}>`)
    expect(moreRows(BASIC_PLACE).breakpoints).toEqual([])
  })

  it('gives every place of AI factory, and a place that a view added, one small list of the rows of a breakpoint under one word: the jump to the next one, the clearing of all, the watch window, its way away and the way back, in that order, each under its command’s own title and there only while it can run; no other row of any place names one of the five, and Basic has no such list', () => {
    for (const place of [...EIGHT, ADDED]) {
      const { pages, own, breakpoints, last } = moreRows(place)
      expect(breakpoints.map(written), place).toEqual(place === BASIC_PLACE ? [] : [BREAKPOINTS])
      expect(commandsIn([...pages, ...own, ...last]).filter((id) => OF_A_BREAKPOINT.includes(id)), place).toEqual([])
    }
  })

  it('names no command whose button stands in sight on the classic run bar: those rows wait for the step that takes the bar’s buttons (a guard)', () => {
    const ON_THE_RUN_BAR = /^(run\.(follow|compare|sendOne|restart)|observe\.look\..+|aws\.playRecorded|story\.(record|export)|simulate\.whatIf\.new)$/
    for (const place of [...EIGHT, ADDED]) expect(commandsIn(all(place)).filter((id) => ON_THE_RUN_BAR.test(id)), place).toEqual([])
  })
})

describe('the list “More” of what is pressed', () => {
  /** Three shapes: a box, a box that gets a diagram inside, and a Diagram shape, which links to another drawing; and two connectors, from the first to the second and on to the third. */
  function drawing(): ArchDocument {
    const doc = createDocument('Pressed')
    const layerId = doc.layers[0].id
    doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', label: 'Alpha' })
    doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', x: 300, label: 'Beta' })
    doc.nodes.d = createNode({ id: 'd', layerId, kind: 'box', x: 600, concept: LINKED_DIAGRAM_CONCEPT, label: 'Other drawing' })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
    doc.edges.bd = createEdge({ id: 'bd', source: 'b', target: 'd' })
    return doc
  }
  const press = (id: string) => useUI.getState().select({ nodeIds: [id], edgeIds: [] })
  const title = (id: string): string => getCommand(id)!.title
  /** The list in one line a row: its head between brackets, a hairline as a dash, a row by its words, "(grey)" where it cannot run, and after a bar its second line, which is a grey row's reason. */
  const read = (items: readonly MenuItem[]): string[] =>
    items.map((item) => (item.type === 'label' ? `[${item.label}]` : item.type === 'separator' ? '-' : `${item.label}${item.disabled ? ' (grey)' : ''}${item.description === undefined ? '' : ` | ${item.description}`}`))
  const pressable = (items: readonly MenuItem[]) => items.flatMap((item) => (item.type === 'separator' || item.type === 'label' ? [] : [item]))
  /** The small list of breakpoints as the list of a place holds it: its rows, and none where the list has no such row. */
  const ofBreakpoints = (place: Place) => pressable(pressable(moreList(place)).find((item) => item.label === BREAKPOINTS_MENU)?.submenu ?? [])
  const OPEN = 'diagram.open'
  const LOWER = 'arrange.liftDown'
  /** The row that sets or clears a breakpoint, by its command's title at this moment, where a drawing is made; where a run is read the tool line holds its button and the list no such row. */
  const breakpointRow = (drawn: boolean): string[] => (drawn ? [title(BREAKPOINT)] : [])
  /** The list as it is ordered: under `says` Properties' quiet line, `inside` the row of the diagram inside where the shape has one, and last of the shape's rows that of a breakpoint where a drawing is made (`drawn`). */
  const rows = (name: string, says: string, inside: readonly string[] = [], drawn = true): string[] => [
    `[${moreOf(name)}]`,
    `${MORE_ROWS.properties} | ${says}`,
    title('edit.options'),
    ...inside,
    title('edit.lock'),
    title('shape.turnInto'),
    title('arrange.liftUp'),
    // A shape that stands on its layer cannot be lowered: the row is grey and says its command's own reason.
    `${title(LOWER)} (grey) | ${commandUnavailable(LOWER)}`,
    title('file.copyImage.selection'),
    ...breakpointRow(drawn),
    '-',
    `${CLASSIC_BARS_HERE} | ${CLASSIC_BARS_SAYS}`,
  ]

  beforeEach(() => {
    localStorage.clear()
    resetApp(drawing())
    registerAllCommands()
    useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null })
    // The list is the simple UI's, and its last row is that interface's own command: registered as its folder's file registers it.
    startShell('lean')
    startLeanCommands()
  })

  afterEach(() => {
    startShell(null)
    asWhereNoFolderCame()
  })

  it('More of a pressed shape: under its head by the shape’s name, Properties with its quiet line, Options..., Lock, Change shape..., Lift up, Lower, Copy selection as image, in Build and on a plain diagram Set a breakpoint, and last Advanced bars here; Open the diagram inside only where the shape has one; no dead row, in Build, in Observe and on a plain diagram', () => {
    const IN_FACTORY = MORE_OF_PRESSED_SAYS.properties
    press('a')
    expect(read(pressedMoreList('Alpha'))).toEqual(rows('Alpha', IN_FACTORY))
    // Only where the bar's own "Open" stands: a shape with a diagram inside, and a Diagram shape; the command itself could run for any shape, and would make a diagram.
    expect(getCommand(OPEN)!.enabled?.()).toBe(true)
    useDoc.getState().createSubDiagram('b')
    press('b')
    expect(read(pressedMoreList('Beta'))).toEqual(rows('Beta', IN_FACTORY, [title(OPEN)]))
    press('d')
    expect(read(pressedMoreList('Other drawing'))).toEqual(rows('Other drawing', IN_FACTORY, [title(OPEN)]))
    // "Lock" is ticked while the pressed shape is locked, by its command's own answer.
    const lock = () => pressable(pressedMoreList('Alpha')).find((item) => item.command === 'edit.lock')?.checked
    press('a')
    expect(lock()).toBe(false)
    useDoc.getState().updateNodes(['a'], { locked: true })
    expect(lock()).toBe(true)
    useDoc.getState().updateNodes(['a'], { locked: false })
    // In a place where a run is read the rows are the same but that of a breakpoint, whose button stands on the tool line there; on a plain diagram Properties says what its page holds there.
    const places = [
      { state: { appMode: 'factory', factoryView: 'build' }, says: IN_FACTORY, drawn: true },
      { state: { appMode: 'factory', factoryView: 'observe' }, says: IN_FACTORY, drawn: false },
      { state: { appMode: 'basic', factoryView: 'build' }, says: MORE_OF_PRESSED_SAYS.propertiesInBasic, drawn: true },
    ] as const
    for (const { state, says, drawn } of places) {
      useUI.setState(state)
      for (const [id, name, inside] of [['a', 'Alpha', []], ['b', 'Beta', [title(OPEN)]]] as const) {
        press(id)
        const list = pressedMoreList(name)
        expect(read(list), JSON.stringify(state)).toEqual(rows(name, says, inside, drawn))
        // No dead row: each is a registered command, and runs or says why.
        for (const item of pressable(list)) {
          expect(getCommand(item.command ?? ''), item.label).toBeDefined()
          expect(!item.disabled || /\w/.test(item.description ?? (item as { title?: string }).title ?? ''), `${item.label} in ${JSON.stringify(state)}`).toBe(true)
        }
      }
    }
  })

  it('More of pressed connectors: under its head, Properties with its quiet line, Options..., and last Advanced bars here; for several connectors Options... rests and says why; no dead row, in Build, in Observe and on a plain diagram', () => {
    const OPTIONS = 'edit.options'
    const lines = (...ids: string[]) => useUI.getState().select({ nodeIds: [], edgeIds: ids })
    /** The list as it is ordered: under `says` Properties' quiet line, and `options` the row of the options as it stands. */
    const ofConnectors = (name: string, says: string, options: string): string[] => [`[${moreOf(name)}]`, `${MORE_ROWS.properties} | ${says}`, options, '-', `${CLASSIC_BARS_HERE} | ${CLASSIC_BARS_SAYS}`]
    const places = [
      { state: { appMode: 'factory', factoryView: 'build' }, says: MORE_OF_PRESSED_SAYS.connectors },
      { state: { appMode: 'factory', factoryView: 'observe' }, says: MORE_OF_PRESSED_SAYS.connectors },
      { state: { appMode: 'basic', factoryView: 'build' }, says: MORE_OF_PRESSED_SAYS.connectorsInBasic },
    ] as const
    for (const { state, says } of places) {
      useUI.setState(state)
      lines('ab')
      const ofOne = pressedMoreList('Alpha to Beta')
      expect(read(ofOne), JSON.stringify(state)).toEqual(ofConnectors('Alpha to Beta', says, title(OPTIONS)))
      // The options open for one connector at a time: for several the row is grey and says its command's own reason.
      lines('ab', 'bd')
      const ofTwo = pressedMoreList('2 connectors')
      expect(read(ofTwo), JSON.stringify(state)).toEqual(ofConnectors('2 connectors', says, `${title(OPTIONS)} (grey) | ${ONE_CONNECTOR_AT_A_TIME}`))
      // No dead row: each is a registered command, and runs or says why.
      for (const item of [...pressable(ofOne), ...pressable(ofTwo)]) {
        expect(getCommand(item.command ?? ''), item.label).toBeDefined()
        expect(!item.disabled || /\w/.test(item.description ?? ''), `${item.label} in ${JSON.stringify(state)}`).toBe(true)
      }
    }
  })
  it('More of several shapes, and of shapes with connectors: the rows of one shape without Open the diagram inside, though a pressed shape has a diagram; Properties says what its page holds for several shapes, and has no second line for shapes with connectors; the row of a breakpoint by its command’s title for them, in Build and on a plain diagram; no dead row, in Build, in Observe and on a plain diagram', () => {
    const select = (nodeIds: string[], edgeIds: string[] = []) => useUI.getState().select({ nodeIds, edgeIds })
    /** The list as it is ordered; `says`: Properties' quiet line, where it has one; `group`: whether Group can run, which is its row; `drawn`: whether a drawing is made in the place, where the row of a breakpoint stands. */
    const ofSeveral = (name: string, drawn: boolean, says?: string, group = true): string[] => [
      `[${moreOf(name)}]`,
      says === undefined ? MORE_ROWS.properties : `${MORE_ROWS.properties} | ${says}`,
      title('edit.options'),
      title('edit.lock'),
      title('shape.turnInto'),
      ...(group ? [title('arrange.group')] : []),
      title('arrange.liftUp'),
      `${title(LOWER)} (grey) | ${commandUnavailable(LOWER)}`,
      title('file.copyImage.selection'),
      ...breakpointRow(drawn),
      '-',
      `${CLASSIC_BARS_HERE} | ${CLASSIC_BARS_SAYS}`,
    ]
    // The first pressed shape has a diagram inside, and one is a Diagram shape: the row of the diagram inside is for one shape alone.
    useDoc.getState().createSubDiagram('b')
    const places = [
      { state: { appMode: 'factory', factoryView: 'build' }, says: MORE_OF_PRESSED_SAYS.shapes, drawn: true },
      { state: { appMode: 'factory', factoryView: 'observe' }, says: MORE_OF_PRESSED_SAYS.shapes, drawn: false },
      { state: { appMode: 'basic', factoryView: 'build' }, says: MORE_OF_PRESSED_SAYS.shapesInBasic, drawn: true },
    ] as const
    for (const { state, says, drawn } of places) {
      useUI.setState(state)
      select(['b', 'a', 'd'])
      const ofShapes = pressedMoreList('3 shapes')
      expect(read(ofShapes), JSON.stringify(state)).toEqual(ofSeveral('3 shapes', drawn, says))
      select(['b', 'a'], ['ab'])
      const ofMix = pressedMoreList('2 shapes and 1 connector')
      expect(read(ofMix), JSON.stringify(state)).toEqual(ofSeveral('2 shapes and 1 connector', drawn))
      // One shape with a connector is no shape alone: it has no row of the diagram inside either.
      select(['b'], ['ab'])
      expect(read(pressedMoreList('1 shape and 1 connector')), JSON.stringify(state)).toEqual(ofSeveral('1 shape and 1 connector', drawn, undefined, false))
      // No dead row: each is a registered command, and runs or says why.
      for (const item of [...pressable(ofShapes), ...pressable(ofMix)]) {
        expect(getCommand(item.command ?? ''), item.label).toBeDefined()
        expect(!item.disabled || /\w/.test(item.description ?? (item as { title?: string }).title ?? ''), `${item.label} in ${JSON.stringify(state)}`).toBe(true)
      }
    }
  })
  it('in Build and on a plain diagram the last row of a pressed shape sets or clears a breakpoint: its command’s own title, which turns once the breakpoint is set, and the key that the registry shows, on no function key; over a text it is grey and says the command’s own reason; where a run is read, and for connectors alone, no such row', () => {
    const row = () => pressable(pressedMoreList('Alpha')).find((item) => item.command === BREAKPOINT)
    const lastOfTheShape = () => read(pressedMoreList('Alpha')).at(-3)
    const set = () => [...breakpointsNow(useDoc.getState().doc)]
    useDoc.getState().addNode({ id: 'words', layerId: useDoc.getState().doc.layers[0].id, kind: 'text', x: 900, label: 'A title' })
    for (const state of [{ appMode: 'factory', factoryView: 'build' }, { appMode: 'basic', factoryView: 'build' }] as const) {
      useUI.setState(state)
      press('a')
      const toSet = title(BREAKPOINT)
      expect([lastOfTheShape(), row()?.disabled ?? false, row()?.shortcut, isFunctionKey(row()?.shortcut ?? 'F1')], JSON.stringify(state)).toEqual([toSet, false, liveChord(BREAKPOINT), false])
      // The row is the command: run, the breakpoint stands and the row says what the next press does.
      void runCommand(BREAKPOINT)
      expect([set(), title(BREAKPOINT) === toSet, lastOfTheShape()], JSON.stringify(state)).toEqual([['a'], false, title(BREAKPOINT)])
      void runCommand(BREAKPOINT)
      expect([set(), lastOfTheShape()], JSON.stringify(state)).toEqual([[], toSet])
      // A text takes none: grey, under the reason of the command.
      press('words')
      expect(lastOfTheShape(), JSON.stringify(state)).toBe(`${title(BREAKPOINT)} (grey) | ${commandUnavailable(BREAKPOINT)}`)
    }
    // Where a run is read the button stands on the tool line, and the list holds no second way to the same press; connectors have no such row anywhere.
    useUI.setState({ appMode: 'factory', factoryView: 'observe' })
    press('a')
    expect(row()).toBeUndefined()
    for (const state of [{ appMode: 'factory', factoryView: 'build' }, { appMode: 'factory', factoryView: 'observe' }, { appMode: 'basic', factoryView: 'build' }] as const) {
      useUI.setState(state)
      useUI.getState().select({ nodeIds: [], edgeIds: ['ab'] })
      expect(row(), JSON.stringify(state)).toBeUndefined()
    }
    clearAllBreakpoints(useDoc.getState().doc)
  })

  it('More of one pressed shape that something usually goes with holds, directly under Options..., the command that adds what goes with it: under the command’s own title, with the key that the registry shows, and it can run; a press opens the command’s menu for that shape; in Build, on a plain diagram and inside an open diagram; no such row for a shape made from no concept, for several shapes, with a connector beside the shape, or where a run is read', () => {
    const row = () => pressable(pressedMoreList('Helper')).find((item) => item.command === SUGGEST_OPEN)
    const underOptions = () => read(pressedMoreList('Helper'))[3]
    const layerId = useDoc.getState().doc.layers[0].id
    useDoc.getState().addNode({ id: 'helper', layerId, concept: 'agent', x: 900, label: 'Helper' })
    useDoc.getState().addNode({ id: 'gateway', layerId, concept: 'llm-gateway', x: 1300, label: 'Gateway' })
    for (const state of [{ appMode: 'factory', factoryView: 'build' }, { appMode: 'basic', factoryView: 'build' }] as const) {
      useUI.setState(state)
      for (const id of ['helper', 'gateway']) {
        press(id)
        expect([underOptions(), row()?.disabled ?? false, row()?.shortcut, isFunctionKey(row()?.shortcut ?? 'F1')], `${id} in ${JSON.stringify(state)}`).toEqual([title(SUGGEST_OPEN), false, liveChord(SUGGEST_OPEN), false])
      }
      // The row is the command: a press opens its menu for the pressed shape.
      row()?.onSelect?.()
      expect(useOffers.getState().menu?.nodeId, JSON.stringify(state)).toBe('gateway')
      useOffers.setState({ menu: null })
      // A box made from no concept has nothing that goes with it; several shapes and a shape with a connector have no one shape to add to.
      for (const selection of [{ nodeIds: ['a'], edgeIds: [] }, { nodeIds: ['helper', 'gateway'], edgeIds: [] }, { nodeIds: ['helper'], edgeIds: ['ab'] }]) {
        useUI.getState().select(selection)
        expect(row(), `${JSON.stringify(selection)} in ${JSON.stringify(state)}`).toBeUndefined()
      }
    }
    // Where a run is read the list holds no row that changes the drawing.
    useUI.setState({ appMode: 'factory', factoryView: 'observe' })
    press('helper')
    expect(row()).toBeUndefined()
    // Inside an open diagram the row and its command find the same shape: the row is there and can run.
    useUI.setState({ appMode: 'factory', factoryView: 'build' })
    useDoc.getState().createSubDiagram('b')
    expect(useDoc.getState().enterDiagram('b')).toBe(true)
    useDoc.getState().addNode({ id: 'inner', layerId: useDoc.getState().doc.layers[0].id, concept: 'agent', label: 'Inner' })
    press('inner')
    expect([underOptions(), row()?.disabled ?? false]).toEqual([title(SUGGEST_OPEN), false])
    press('helper')
    expect(row()).toBeUndefined()
  })

  it('the small list of breakpoints in Story has the way back grey, under its reason, where the steps are other steps since the stop; no such row where the run stands at the stop or has not stopped; and the row that can run where a stop was left', () => {
    const row = () => ofBreakpoints('story').find((item) => item.command === BACK_TO_BREAKPOINT)
    clock.why = 'otherSteps'
    expect(row()).toMatchObject({ label: title(BACK_TO_BREAKPOINT), disabled: true, description: NO_WAY_BACK.otherSteps })
    for (const why of ['none', 'atIt', 'cleared'] as const) {
      clock.why = why
      expect(row(), why).toBeUndefined()
    }
    clock.why = null
    expect(row()).toMatchObject({ label: title(BACK_TO_BREAKPOINT) })
    expect(row()?.disabled ?? false).toBe(false)
    expect(row()?.description).toBeUndefined()
  })

  it.each(['observe', 'build'] as const)(
    'the list of %s has one row for breakpoints, the last before the hairline of the last rows, only while a row of its small list can run: none with no breakpoint set; once one is set the small list holds the jump to the next breakpoint and the clearing of all, each under its command’s title with a key that is no function key; after the clearing the one row says that it puts them back, and run again it does; the way back stands under its title with no key, grey under its reason where the steps are other steps since the stop; four rows at the most, and the list keeps its two hairlines',
    (place) => {
      const list = () => read(moreList(place))
      /** The rows of the small list that stand, in their order: each by its command and its words, "(grey)" where it cannot run and then its reason. */
      const said = () => ofBreakpoints(place).map((item) => `${item.command}: ${item.label}${item.disabled ? ` (grey) | ${item.description}` : ''}`)
      const BOTH = [`${TO_BREAKPOINT}: ${NEXT_TITLE}`, `${CLEAR_ALL}: ${CLEAR_ALL_TITLE}`]
      const WAY_BACK = `${BACK_TO_BREAKPOINT}: ${title(BACK_TO_BREAKPOINT)}`
      const set = () => [...breakpointsNow(useDoc.getState().doc)]
      useUI.setState({ appMode: 'factory', factoryView: place })
      press('a')
      // No breakpoint and no stop: the list of the place has no such row, and two hairlines.
      const without = list()
      expect([without.includes(BREAKPOINTS_MENU), said(), without.filter((row) => row === '-').length]).toEqual([false, [], 2])
      // One set: the one row, directly before the hairline of the last rows, and no other row of the list moved; its small list holds both rows, each with the key that the registry shows.
      void runCommand(BREAKPOINT)
      expect([set(), said()]).toEqual([['a'], BOTH])
      const at = list().indexOf(BREAKPOINTS_MENU)
      expect([list()[at + 1], list().filter((_, index) => index !== at)]).toEqual(['-', without])
      for (const item of ofBreakpoints(place)) expect([item.label, item.shortcut, isFunctionKey(item.shortcut ?? 'F1')], item.command).toEqual([title(item.command!), liveChord(item.command!), false])
      // The row is the command: every breakpoint is cleared, the jump has nothing to go to and the one row says what the next press does.
      ofBreakpoints(place)[1].onSelect?.()
      expect([set(), said()]).toEqual([[], [`${CLEAR_ALL}: ${PUT_BACK_TITLE}`]])
      expect(ofBreakpoints(place)[0].shortcut).toBe(liveChord(CLEAR_ALL))
      ofBreakpoints(place)[0].onSelect?.()
      expect([set(), said()]).toEqual([['a'], BOTH])
      // The way back: grey under its reason in its one state, able to run once a stop was left, and with no key.
      clock.why = 'otherSteps'
      expect(said()).toEqual([...BOTH, `${WAY_BACK} (grey) | ${NO_WAY_BACK.otherSteps}`])
      clock.why = null
      expect([said(), ofBreakpoints(place).at(-1)?.shortcut, liveChord(BACK_TO_BREAKPOINT)]).toEqual([[...BOTH, WAY_BACK], undefined, undefined])
      expect(ofBreakpoints(place).length).toBeLessThanOrEqual(4)
      // Cleared by the shape's own command, none stands and none can be put back: the list is the list without the row.
      clock.why = 'none'
      void runCommand(BREAKPOINT)
      expect([set(), said(), list()]).toEqual([[], [], without])
    },
  )

  it('More of several shapes has Group only while it can run, and Ungroup only while a pressed shape is in a group', () => {
    const select = (nodeIds: string[]) => useUI.getState().select({ nodeIds, edgeIds: [] })
    const rowOf = (name: string, command: string) => pressable(pressedMoreList(name)).find((item) => item.command === command)
    /** Whether the list has the row of Group, and that of Ungroup. */
    const has = (name: string): boolean[] => ['arrange.group', 'arrange.ungroup'].map((command) => rowOf(name, command) !== undefined)
    select(['a', 'b'])
    expect(has('2 shapes')).toEqual([true, false])
    expect(rowOf('2 shapes', 'arrange.group')).toMatchObject({ label: title('arrange.group'), disabled: false })
    runCommand('arrange.group')
    // One whole group: Ungroup alone. With a loose shape beside it: both. One shape of the group alone: Ungroup.
    expect(has('2 shapes')).toEqual([false, true])
    select(['a', 'b', 'd'])
    expect(has('3 shapes')).toEqual([true, true])
    select(['a'])
    expect(has('Alpha')).toEqual([false, true])
    // The row runs its command: the shapes are separate again, and the list of the two is as it was.
    rowOf('Alpha', 'arrange.ungroup')?.onSelect?.()
    select(['a', 'b'])
    expect(has('2 shapes')).toEqual([true, false])
  })
})
