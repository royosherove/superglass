// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { NO_GAIN_YET } from '../factory/bottleneck/plays/again'
import { PUSH_NAME } from '../factory/bottleneck/plays/find'
import { ALREADY_DRAWN, ALREADY_IN_SCENARIO, ALREADY_IN_WHAT_IF } from '../factory/bottleneck/plays/reads'
import { CANNOT_TELL } from '../factory/bottleneck/text'
import * as loadTitles from '../factory/words/loadTitles'
import * as shellNames from '../factory/words/shellNames'
import { AWS_FOLDER } from '../model/awsRowsRead'
import { EARLIER } from '../name.mjs'
import { shippedTable } from '../packs/shipped'
import { CANVAS_COLOUR } from '../scene/overlay/showProperties'
import { useUI } from '../store/uiStore'
import * as bottleneckWords from '../ui/factory/bottleneck/bottleneckWords'
import { ASK_TO_DRAW } from '../ui/factory/build/buildWords'
import * as lookWords from '../ui/factory/observe/lookWords'
import * as shellWords from '../ui/factory/shellWords'
import * as simulateWords from '../ui/factory/simulate/simulateWords'
import * as storyWords from '../ui/factory/story/storyWords'
import { FACTORY_VIEW_INFO } from '../ui/factory/views'
import * as whatIfWords from '../ui/factory/whatIfWords'
import * as focusWords from '../ui/layers/focusWords'
import { registerEveryCommand } from './defs/everyCommand'
import { resetApp } from './defs/testkit'
import { commandHint, commandMeta, commandUnavailable } from './meta'
import { OLD_TITLES, oldTitlesOf } from './oldTitles'
import { paletteRows } from './palette/model'
import type { PaletteItem } from './palette/model'
import { allCommands, getCommand } from './registry'

/*
 * The table of old titles over the real registry (every command of the app and of the five views): a person who
 * learned a title before it was renamed types it whole into the list of commands and gets the command. One test
 * for the whole table, so a rename is a row there and nothing else: no old title in a command's keywords.
 */

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

beforeEach(() => {
  resetApp()
})

/**
 * Every source file of the app as text: no test, and not the table itself. The names of AWS's services are the
 * app's words too, and they are written in the table of rows that the app reads them from.
 */
const SOURCES: Record<string, () => Promise<string>> = {
  ...import.meta.glob<string>(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}', '!./oldTitles.ts'], { query: '?raw', import: 'default' }),
  [`builtin/${AWS_FOLDER}`]: async () => shippedTable(AWS_FOLDER) ?? '',
}

/** Every test file of the app as text. */
const TESTS = import.meta.glob<string>('../**/*.test.{ts,tsx}', { query: '?raw', import: 'default' })

/** The files as they are written, without their comments, which may quote a title. */
async function written(files: Record<string, () => Promise<string>>): Promise<string[]> {
  const texts = await Promise.all(Object.values(files).map((load) => load()))
  return texts.map((text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1'))
}

/** The app's code and its tests as they are written, each read once, by the first case that counts in it. */
let appCode: Promise<string[]> | undefined
let testCode: Promise<string[]> | undefined

/** How often a text spells some words, or holds what a pattern finds. */
const timesIn = (text: string, words: string | RegExp): number => (typeof words === 'string' ? text.split(words).length - 1 : (text.match(words) ?? []).length)

/** Says how often the app's code spells some words. */
async function timesInApp(): Promise<(words: string | RegExp) => number> {
  const code = await (appCode ??= written(SOURCES))
  return (words) => code.reduce((sum, text) => sum + timesIn(text, words), 0)
}

/** Says how many test files spell some words. */
async function testFilesSpelling(): Promise<(words: string) => number> {
  const tests = await (testCode ??= written(TESTS))
  return (words) => tests.filter((text) => text.includes(words)).length
}

/**
 * The words of Bottleneck that stand in its pure half (src/factory/bottleneck), which the tab shows and the text
 * for the agent says: the fold at the foot of the tab, why a thing to try is not offered (the owner's rows 57 and
 * 67), and the name of the thing to try that sends more work (row 59).
 */
const FROM_THE_PURE_HALF: readonly string[] = [CANNOT_TELL, ALREADY_DRAWN, ALREADY_IN_SCENARIO, ALREADY_IN_WHAT_IF, NO_GAIN_YET, PUSH_NAME]

/**
 * The words of the window that are no command's (the row of a what-if's own menu, a second line, a sentence, a
 * heading of a view's tab): every text a words file holds that is not a command's title today (the
 * table's two guards count those), and the words of Bottleneck's pure half. They stand once as a title does, so
 * two guards of their own count them.
 */
function windowWords(): string[] {
  const titles = new Set(allCommands().map((command) => command.title))
  const filed = [whatIfWords, shellNames, shellWords, loadTitles, bottleneckWords, lookWords, storyWords, simulateWords, focusWords].flatMap((file) => Object.values(file).filter((words): words is string => typeof words === 'string' && !titles.has(words)))
  return [...filed, ...FROM_THE_PURE_HALF]
}

/**
 * The words that other sentences of the window are put together from (“panel under the drawing” in a title, a
 * button’s name, a second line, a reason, F6 and a sample’s card). Such a sentence is spelled by no file of the app:
 * its first spelled copy is a second writing of the words inside it. A test spells them inside the sentence it pins.
 */
const STEMS: readonly string[] = [shellNames.PANEL_UNDER_DRAWING, shellNames.SIGNS_FOR_WAITING, whatIfWords.WHAT_IF_SHOWN, loadTitles.KEEP_ARRIVING_TITLE, shellWords.SHAPES_SHOW, shellWords.WORK_KEEPS_ARRIVING, shellWords.RUN_AGAIN_SHORT]

/** True for a sentence that holds one of those words and is more than it. */
const putTogether = (words: string): boolean => STEMS.some((stem) => words !== stem && words.includes(stem))

/**
 * The old words of renamed titles that no command says any more, in its title, its second line or its reason
 * (rows 13 and 14 of the renamed titles): “dock”, and “What work waits for:” as the name of the signs, which stood
 * before a colon (a tutorial’s title still says what Bottleneck is about); and “lens” (row 54), which the
 * thirteen titles, what key 9 says and the reason of a greyed one said; and “luck” (rows 61 to 64), which five
 * titles, their second lines and their reasons said for one run of a scenario and for what sets two runs apart. A
 * command’s keywords keep them: a person who types “dock”, “lens” or “luck” still finds it.
 */
const OLD_WORDS = /\bdock\b|what work waits for:|\blens\b|\blucks?\b|\bclassic (ui|interface|bars)\b/i

/**
 * “Stream” is the model’s word for work that keeps arriving, and a script’s (`loadWords` of src/model/factory.ts:
 * “a stream for 5 days” in the API’s text, the CLI’s and the agent’s). The owner’s rows 10, 50 and 52 took it out
 * of what a person reads: no words file of the window says it, no command
 * in its title, second line or reason, and no view in the tooltip of its tab. What a scenario sends is said by
 * `loadSaid` of src/ui/factory/scenarios.ts, whose test holds the same of its sentence. A command’s keywords keep
 * the word: a person who types “stream” still finds it. And a shape may BE a stream of events or of data (“Event
 * stream”, “AWS Kinesis Data Streams”, a pipe): the commands that insert a shape name a thing in a drawing.
 */
const STREAM = /\bstream\b/i

/**
 * What the stage shows of a scenario “is shown” (row 4): a what-if,
 * the scenario without one, the run it is compared with, a luck. No sentence a person reads says that one of them
 * is, goes or is put “on the stage”. “The stage” stays the name of the place: a run, a shape and a diagram are
 * still said to be on it. Between the thing and the verb stands nothing that ends a sentence or a text.
 */
const SHOWN_SAID_ON_STAGE = /what-if”? on the stage|\b(what-if|scenario|luck|compared with)\b[^.!?:;|"`(){}\n]*?\b(is|goes|put),? on the stage/i

/**
 * What a connector's path and its dashes were called on the bar over it, in its two pickers and in the Design tab
 * (row 43), beside commands that said “connector path” and “connector
 * dashes”. No file of the app spells them as a control says them: the table keeps “Next kind of line” and “Next
 * line style” findable, and the words of a diff for a script are in lower case.
 */
const CONNECTOR_OLD_NAMES = /Kind of line|Line style/

/**
 * What the canvas's colour is called (the owner's row 45): the Design tab's field, the row of the stage's menu,
 * the colour panel and the five commands' titles read one constant. Counted in the app's code alone: the kit's
 * tests say the same two words for a sample field of their own. With it the third button of Build's card on an
 * empty drawing (row 58), whose test reads the constant.
 */
const IN_THE_APP_ALONE: readonly string[] = [CANVAS_COLOUR, ASK_TO_DRAW]

/**
 * The two names of row 60, which are plain English too: “One piece of work goes the main way…” begins
 * a sentence of the app, and two dozen test files call a scenario of their own drawing by the first. So they are
 * looked for as whole texts (`whole`), and among the tests only in those that read the words file and so have the
 * constants (`READS_SHELL_WORDS`): Observe's tab test holds their letter.
 */
const PLAIN_ENGLISH_TOO: readonly string[] = [shellWords.ONE_PIECE, shellWords.ALL_THE_WORK]

/**
 * Some words as a whole text: between quotation marks of any kind, or as the text of a tag (a heading written out
 * in JSX); and at the head of a text before a colon, as the copied story and its slides begin (“One piece of work:
 * Dark mode for the dashboard.”): there too the app reads the name from its constant.
 */
const whole = (words: string): RegExp => new RegExp(`['"\`>]\\s*${words}(\\s*['"\`<]|:)`, 'g')

/** The words among some that more than one of some test files spells as a whole text. */
const wholeInSeveral = (some: readonly string[], tests: readonly string[]): string[] => some.filter((words) => tests.filter((text) => timesIn(text, whole(words)) > 0).length > 1)

/**
 * The stems that the window also shows by themselves: “Run again” is the whole text of the button at the foot of
 * both cards, beside “Run again with different chances” in the tabs. As a whole text such a stem is a word of the
 * window like any other, so one test file at the most spells it so; inside the longer sentence a test spells it as
 * it spells any stem.
 */
const SHOWN_WHOLE_TOO: readonly string[] = [shellWords.RUN_AGAIN_SHORT]

/** How some words are looked for in the app's code: those two as whole texts, everything else as it is written. */
const sought = (words: string): string | RegExp => (PLAIN_ENGLISH_TOO.includes(words) ? whole(words) : words)

/** A test file that reads the shell's words file. */
const READS_SHELL_WORDS = /from '[^']*\/shellWords'/

/**
 * The commands whose title a function puts together from a word (`doerTitle` of Build, `lookTitle` of Observe,
 * `backgroundCommand` of the view's commands for the canvas's five colours, `nextOf` of the style commands for a
 * connector's path and its dashes and for the dashes of a zone, `newScenarioTitle` of the shell's words for the two scenarios that keep work
 * arriving, whose rows of the scenario picker hold the words), makes of the product's name as its declaration
 * gives it (the export of the drawing's own file), or makes of the name of the tab of Settings that it opens:
 * no file spells such a title whole, so its first spelled copy is already a second writing.
 */
const PUT_TOGETHER: readonly string[] = ['build.by.agent', 'build.by.code', 'build.by.person', 'observe.look.memory', 'observe.look.people', 'observe.look.blind', 'view.background.blueprint', 'view.background.paper', 'view.background.graphite', 'view.background.white', 'view.background.black', 'style.cycleRouting', 'style.cycleDash', 'style.zoneDash', 'scenario.new.day', 'scenario.new.week', 'file.export.json', 'view.shell.lean', 'view.shell.full', 'settings.iconPacks']

/**
 * The commands whose title of today is one plain word that the window says of other things too: "Rename" is the
 * command of a shape and of a connector's label, and a layer's, a scenario's, a what-if's and a team's menus each
 * have a row of that name for their own thing. Such a title cannot be counted as a text of the app or of its
 * tests; what shows the shape's reads the command (`titled` of the right click's menu, the Edit menu's row).
 */
const ONE_PLAIN_WORD: readonly string[] = ['edit.text']

/**
 * The one command of the table that is registered only while the simple UI is in use, which this file's registry
 * is not (src/ui/lean/leanCommands.ts). Its own rows type its old title into the list and read what it says
 * (src/ui/lean/leanCommands.test.ts).
 */
const IN_THE_SIMPLE_UI_ALONE: readonly string[] = ['view.shell.bars']

/** The commands of the table whose title of today is theirs alone, and so can be counted. */
const countable = (): string[] => Object.keys(OLD_TITLES).filter((id) => !ONE_PLAIN_WORD.includes(id) && !IN_THE_SIMPLE_UI_ALONE.includes(id))

/** The title a command of the table has today. */
const titleOf = (id: string): string => getCommand(id)?.title ?? ''

/** What a command says to a person: its title, its second line and why it cannot run now, kept apart. */
const said = (id: string): string => `${titleOf(id)} | ${commandHint(id) ?? ''} | ${commandUnavailable(id) ?? ''}`

/** The commands that say something a pattern finds. */
const sayers = (pattern: RegExp): string[] =>
  allCommands()
    .map((command) => command.id)
    .filter((id) => pattern.test(said(id)))

/**
 * The table to the letter: what each command was called until 24 November 2026. A
 * row that is taken out, and an old title that loses or changes a word, are both missed here: a person can no
 * longer type what they learned.
 */
const LEARNED: ReadonlyArray<readonly [id: string, title: string]> = [
  ['simulate.whatIf.adopt', 'Make the factory so'],
  ['bottleneck.adopt', 'Make the factory so'],
  ['bottleneck.back', 'Take back what was kept last'],
  ['simulate.here.reset', 'Back to as drawn here'],
  ['simulate.try', 'Try the first thing offered'],
  ['simulate.here.more', 'One more at once here'],
  ['simulate.here.fewer', 'One fewer at once here'],
  ['simulate.whatIf.keep', 'Make the what-if part of the scenario'],
  ['bottleneck.join', 'Add to the what-if on the stage'],
  ['simulate.push', 'Push it: twice the work'],
  ['story.nameWork', 'Name the lead'],
  ['observe.part.lead', 'Read the lead'],
  ['observe.part.load', 'Read the load'],
  ['simulate.load.listed', 'Send only what is listed'],
  ['factory.dock', 'Show or hide the dock'],
  ['factory.waits', 'What work waits for: show or hide'],
  ['story.shows', 'Bring the selection onto the stage with this step'],
  ['build.by.agent', 'Done by an agent'],
  ['build.by.code', 'Done by code'],
  ['build.by.person', 'Done by a person'],
  ['build.usual', 'Use the usual numbers'],
  ['build.status.none', 'Mark as not said'],
  ['build.kinds', 'Kinds of work'],
  ['build.role.next', 'Connector: make it the next of hand-off, call, uses, relation'],
  ['focus.stage', 'Go back to the stage'],
  ['view.ui', 'Show interface'],
  ['scenario.new.day', 'New scenario with a load: a working day'],
  ['scenario.new.week', 'New scenario with a load: a working week'],
  ['observe.look.next', 'Look at the next thing'],
  ['observe.look.all', 'Look at everything'],
  ['observe.look.memory', 'Look at memory and context'],
  ['observe.look.people', 'Look at people'],
  ['observe.look.blind', 'Look at what leaves a record'],
  ['story.wayOn.first', 'Take the first way on'],
  ['story.note', 'Add a caption with nothing moving'],
  ['story.fold', 'Tell it together with the step before'],
  ['story.otherWay', 'Take the other way from here'],
  ['story.branch', 'Tell another way from here'],
  ['story.retell', 'Tell it differently from here'],
  ['story.nameTag', 'Name tag on the work'],
  ['story.camera', 'Camera closes in on each step'],
  ['observe.trace', 'Go to the rows'],
  ['observe.allWork', 'All work'],
  ['observe.captions', 'Say what happens'],
  ['bottleneck.play.new', 'A thing to try…'],
  ['bottleneck.try', 'Try what is in hand'],
  ['bottleneck.play.edit', 'Change what this sets'],
  ['view.gizmo', 'Show move gizmo'],
  ['view.projection', 'Orthographic projection'],
  ['style.cycleRouting', 'Next connector routing'],
  ['style.cycleRouting', 'Next kind of line'],
  ['style.cycleDash', 'Next line style'],
  ['view.background.blueprint', 'Background: Blueprint'],
  ['view.background.paper', 'Background: Paper'],
  ['view.background.graphite', 'Background: Graphite'],
  ['view.background.white', 'Background: White'],
  ['view.background.black', 'Background: Black'],
  ['layer.solo', 'Show only this layer'],
  ['layer.focus', 'Focus on this layer'],
  ['layer.focusToggle', 'Keep this layer in focus'],
  ['layer.showOnlyTicked', 'Show only the ticked layers'],
  ['simulate.whatIf.none', 'No what-if'],
  ['bottleneck.none', 'No what-if'],
  ['build.intended', 'That is intended'],
  ['bottleneck.aside', 'Not now'],
  ['bottleneck.keep', 'Keep it and begin again'],
  ['factory.stream', 'Play the whole stream'],
  ['simulate.load.stream', 'Send a stream'],
  ['bottleneck.load.stream', 'Send a stream'],
  ['scenario.fromHere', 'Make a scenario from what is here'],
  ['run.compare', 'Compare with the factory as drawn'],
  ['bottleneck.ask', 'Ask the agent'],
  ['factory.lens.next', 'Lens: the next one'],
  ['factory.lens.none', 'Lens: nothing'],
  ['factory.lens.setup', 'Lens: numbers'],
  ['factory.lens.by', 'Lens: who does the work'],
  ['factory.lens.memory', 'Lens: memory and context'],
  ['factory.lens.unattended', 'Lens: what runs by itself'],
  ['factory.lens.record', 'Lens: what leaves a record'],
  ['factory.lens.people', 'Lens: people'],
  ['factory.lens.waiting', 'Lens: waiting'],
  ['factory.lens.load', 'Lens: how busy'],
  ['factory.lens.cost', 'Lens: cost'],
  ['factory.lens.time', 'Lens: time'],
  ['factory.lens.outcomes', 'Lens: outcomes'],
  ['run.again', 'Run it again with other luck'],
  ['run.luck.worst', 'Show the worst of the 40 lucks'],
  ['run.luck.typical', 'Show the typical one of the 40 lucks'],
  ['run.luck.best', 'Show the best of the 40 lucks'],
  ['run.luck.own', "Go back to the scenario's own luck"],
  ['run.follow', 'Hold the camera on the lead'],
  ['select.byName', 'Select a shape by its name…'],
  ['edit.text', 'Edit text'],
  ['phase.start', 'Phases'],
  ['view.shell.lean', 'Use the simple UI'],
  ['view.shell.full', 'Use the classic UI'],
  ['view.shell.bars', 'Use the classic bars here'],
  // The export's title says the product's name: one pair for each name that the product had before.
  ...EARLIER.map(({ display }) => ['file.export.json', `Export as ${display} file (JSON)`] as const),
  ['insert.concept.aws-security-agent', 'AWS Security Agent'],
  ['debug.toBreakpoint', 'Go on to the next breakpoint'],
  ['settings.iconPacks', 'Icon packs…'],
  ['style.zoneDash', 'Next zone dashes: solid, dashed, dotted'],
]

/** Every row of the table as a pair: the command, one title it had. */
const PAIRS = Object.entries(OLD_TITLES).flatMap(([id, titles]) => titles.map((title) => [title, id] as const))

/**
 * Two titles changed places: “focus” named dimming the other
 * layers (`layer.focus`) and names hiding them (`layer.solo`). The one old title that is a command’s title today.
 */
const CHANGED_PLACES = 'Focus on this layer'

/** As the list compares what is typed: in lower case, with the apostrophe a keyboard types. */
const typed = (title: string) => title.toLowerCase().replace(/[‘’]/g, "'")

/** The ids of the first three rows the list gives for what was typed, with the command's own interface and view open. */
function firstThree(query: string, id: string): string[] {
  const meta = commandMeta(id)
  useUI.setState({ appMode: meta?.only ?? 'factory', ...(meta?.view ? { factoryView: meta.view } : {}) })
  return paletteRows(allCommands(), query)
    .filter((row): row is PaletteItem => row.type === 'command')
    .slice(0, 3)
    .map((row) => row.command.id)
}

describe('the titles a command had before it was renamed', () => {
  it('holds every rename to the letter: a row that is taken out of the table, or an old title that loses a word, is missed here', () => {
    expect(PAIRS.map(([title, id]) => [id, title])).toEqual(LEARNED)
  })

  it('leaves the title of a renamed command written once in the app: whatever else shows the words reads them', async () => {
    const times = await timesInApp()
    expect(countable().filter((id) => times(titleOf(id)) !== (PUT_TOGETHER.includes(id) || putTogether(titleOf(id)) ? 0 : 1))).toEqual([])
  }, 120_000)

  it('leaves the words of the window that are no command’s written once in the app too: a view’s words file is their one place', async () => {
    const times = await timesInApp()
    expect([...windowWords(), ...IN_THE_APP_ALONE].filter((words) => times(sought(words)) !== (putTogether(words) ? 0 : 1))).toEqual([])
  }, 120_000)

  it('is spelled by one test file at the most, its area’s own: every other test reads the title from where the app reads it', async () => {
    const spelledIn = await testFilesSpelling()
    expect(countable().filter((id) => spelledIn(titleOf(id)) > 1)).toEqual([])
  }, 120_000)

  it('spells the words of a words file in one test file at the most too: every other test reads the constant', async () => {
    const spelledIn = await testFilesSpelling()
    expect(windowWords().filter((words) => !STEMS.includes(words) && !PLAIN_ENGLISH_TOO.includes(words) && spelledIn(words) > 1)).toEqual([])
  }, 120_000)

  it('spells the two names that are plain English too in one test file at the most of those that read the words file: every other reads the constant', async () => {
    const readers = (await (testCode ??= written(TESTS))).filter((text) => READS_SHELL_WORDS.test(text))
    expect(wholeInSeveral(PLAIN_ENGLISH_TOO, readers)).toEqual([])
  }, 120_000)

  it('spells a stem that the window also shows by itself as a whole text in one test file at the most: every other test reads the constant', async () => {
    expect(wholeInSeveral(SHOWN_WHOLE_TOO, await (testCode ??= written(TESTS)))).toEqual([])
  }, 120_000)

  it('says the old word of a renamed title in no command’s title, second line or reason: not “dock”, not “What work waits for:” as the signs’ name, not “lens”, not “luck”, not “classic” of the interface or of its bars', () => {
    // But where the word is AWS's own name of a thing: the shape "S3 Storage Lens".
    expect(sayers(OLD_WORDS).filter((id) => id !== 'insert.concept.aws-res-simple-storage-service-s3-storage-lens')).toEqual([])
  })

  it('says “stream” in no words of the window, in no tooltip of a view’s tab and in no command’s title, second line or reason but where a shape to insert is one: there work “keeps arriving”, and the model keeps the word for a script', () => {
    const tabs = Object.values(FACTORY_VIEW_INFO).map((info) => info.about)
    expect([...windowWords(), ...tabs].filter((words) => STREAM.test(words))).toEqual([])
    expect(sayers(STREAM).filter((id) => !id.startsWith('insert.'))).toEqual([])
  })

  it('says that a what-if, the scenario without one, the run compared with and a luck are “shown”, never “on the stage”, in every command’s title, second line and reason', () => {
    expect(sayers(SHOWN_SAID_ON_STAGE)).toEqual([])
  })

  it('spells no sentence in the app’s code that puts one of them “on the stage”: a tooltip, a name and a message say “shown” too', async () => {
    const code = await (appCode ??= written(SOURCES))
    expect(code.flatMap((text) => text.match(new RegExp(SHOWN_SAID_ON_STAGE, 'gi')) ?? [])).toEqual([])
  }, 120_000)

  it('spells the old names of a connector’s path and dashes in no file of the app: the bar, its pickers and the Design tab read the two stems', async () => {
    const code = await (appCode ??= written(SOURCES))
    expect(code.filter((text) => CONNECTOR_OLD_NAMES.test(text)).length).toBe(0)
  }, 120_000)

  it('answers the ticked layers’ command for the words it had and for the one deed’s word: “show only”, “solo”, “isolate” and “focus” all find it', () => {
    for (const words of ['show only the ticked', 'solo ticked', 'isolate ticked', 'focus ticked']) expect(firstThree(words, 'layer.showOnlyTicked'), words).toContain('layer.showOnlyTicked')
  })

  it('names only commands that are registered, but the one that is there in the simple UI alone', () => {
    expect(Object.keys(OLD_TITLES).filter((id) => !getCommand(id))).toEqual(IN_THE_SIMPLE_UI_ALONE)
  })

  it.each(PAIRS.filter(([, id]) => !IN_THE_SIMPLE_UI_ALONE.includes(id)))('“%s” typed whole, as a keyboard types it, answers %s among the first three rows', (title, id) => {
    expect(firstThree(typed(title), id)).toContain(id)
  })

  it('has no title that is a command’s title today, but the one of the two titles that changed places', () => {
    const today = new Set(allCommands().map((command) => typed(command.title)))
    expect(PAIRS.map(([title]) => title).filter((title) => today.has(typed(title)))).toEqual([CHANGED_PLACES])
  })

  it('answers the layers’ three words: the name of hiding the others finds that command first, then the one that had the name', () => {
    expect(titleOf('layer.solo')).toBe(CHANGED_PLACES)
    expect(titleOf('layer.focusToggle')).toBe('Keep this layer bright')
    expect(firstThree(typed(CHANGED_PLACES), 'layer.solo').slice(0, 2)).toEqual(['layer.solo', 'layer.focus'])
    expect(firstThree(typed(oldTitlesOf('layer.solo')[0]), 'layer.solo')[0]).toBe('layer.solo')
    expect(firstThree(typed(titleOf('layer.focus')), 'layer.focus')[0]).toBe('layer.focus')
  })

  it('answers nothing for a command that was never renamed', () => {
    expect(oldTitlesOf('edit.undo')).toEqual([])
  })
})
