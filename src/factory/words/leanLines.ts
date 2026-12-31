/*
 * The words of the simple UI's (UI-v2's) two lines: the top line, which says where a person can go, and the
 * place line, which says where they are. Every word that is the two lines' own is written here and nowhere
 * else; every other word on them is the classic UI's, read from where it stands. This file imports the names of
 * the two interfaces and the rule for a name between the app's marks, and nothing else: a place is its view's id, a plain string.
 */

import { insideCurlyMarks } from '../../model/line.ts'
import { MORE, MORE_ICON_SET, SHAPE } from './leanNamed.ts'
import { FULL, FULL_UI, leading } from './uiNames.ts'

/** The button that holds the nine menus as one list; and what it says at a rest of the pointer, before the key that opens it. */
export const MENU = 'Menu'
export const MENU_SAYS = 'Every menu of the app, as one list.'

/** The rows of the list that the drawing's name opens, in their order: each is a command of the classic UI under the simple UI's word. */
export const NAME_LIST = {
  rename: 'Rename',
  newDrawing: 'New drawing',
  open: 'Open…',
  recent: 'Recent',
  examples: 'Examples and patterns…',
  saveAs: 'Save as…',
  export: 'Export…',
  handOver: 'Hand over a document…',
  /** Only while more than one drawing is open: it closes the one in front. */
  close: 'Close this drawing',
} as const

/** What the drawing's name says at a rest of the pointer: what its list holds. */
export const NAME_SAYS = 'Rename, New, Open, Save as and Export are here, and your other open drawings.'

/*
 * WHERE CHANGES ARE KEPT, as the simple UI says it. This browser keeps what a person changes, in every drawing
 * but one: an example opened by its link is kept nowhere while it is the drawing in front (a reload opens the
 * example anew), and like any other from the moment another drawing is in front or it is closed. Whatever was
 * put away is a row under "Recent" in the list of the drawing's name, and the key of "Reopen previous diagram"
 * brings the last one back. Every sentence that says where a drawing is kept names that road (./reworded.ts).
 */

/** How a sentence names the button whose list holds "Recent". */
export const THE_NAME = 'the drawing’s name'
/** After the road, where a sentence speaks of the drawing that last left the stage: `key` is the key of "Reopen previous diagram" as the registry prints it. */
export const bringsItBack = (key: string): string => `${key} brings it back.`

/**
 * What the foot line says of an example opened by its link while it is in front: before a change in words,
 * after one on the button whose press saves a file; `detail` is what each says at a rest of the pointer. (Of
 * every other drawing the foot line says the classic UI's words.)
 */
export const EXAMPLE_IN_FRONT = {
  untouched: {
    label: 'Changes are lost on reload',
    detail: `This example was opened from a link: a reload opens it again as it was. What you change is kept once you save it to a file, or once another drawing is in front: then it is under ${THE_NAME}, ${NAME_LIST.recent}.`,
  },
  changed: {
    label: 'Lost on reload: save',
    detail: `This example was opened from a link: a reload, or closing this browser tab, loses what you changed. Save it to a file to keep it. Once another drawing is in front, or this one is closed, this browser keeps it: ${THE_NAME}, ${NAME_LIST.recent}.`,
  },
} as const

/** Inside a shape's diagram the place line says so: this word, then the open diagram's name; and the button that goes back out. */
export const INSIDE = 'Inside'
export const OUT = 'Out'

/**
 * What each place is for, by its view's id: the place's name, a colon and one sentence, the same whatever the
 * drawing holds. The place line says the open place's; a place's button says its own at a rest of the pointer.
 */
export const PLACE_SAYS = {
  build: 'Build: put shapes down, connect them, say what each does.',
  observe: 'Observe: play work through the drawing, stop it at a shape, read what is there.',
  story: 'Story: one piece of work told step by step; the drawing stays the same.',
  simulate: 'Simulate: a whole day of work. Does it keep up?',
  bottleneck: 'Bottleneck: a whole day of work. What holds it back?',
  phases: 'Phases: the drawing itself changes phase by phase: what comes in and what goes.',
  movie: 'Movie: film a story, to send or to play before a room.',
} as const

/** How a run stands, and what the key of “Play” does next there. */
const RUN_STANDS = {
  playing: { is: 'playing', key: 'pauses' },
  paused: { is: 'paused', key: 'continues' },
  atEnd: { is: 'at the end', key: 'plays it again' },
} as const

/**
 * How a run stands, said in the place line where the place’s own sentence stands: the name of the place as its
 * tab says it, the state, and what the key of “Play” does next; `key` is that key as the registry prints it.
 * Where the command has no working key the state stands alone.
 */
export const runSays = (place: string, stands: keyof typeof RUN_STANDS, key: string | undefined): string => `${place}: ${RUN_STANDS[stands].is}.${key === undefined ? '' : ` ${key} ${RUN_STANDS[stands].key}.`}`

/**
 * The one pressed shape, where the place line counts the drawing while none is pressed: its name, as a sentence
 * says a name, then the name of its kind. Either stands alone where the other is not said.
 */
export const pressedShape = (name: string, kind: string): string => [name, kind].filter((part) => part !== '').join(', ')

/*
 * Words the classic UI writes inside its own components, where nothing else can read them, written here a
 * second time: "Agent", its name for speech and what it says at a rest (src/ui/chrome/TopActions.tsx); the two
 * interfaces of the app and the names of the two rows of tabs (src/ui/factory/InterfaceSwitch.tsx,
 * ViewTabs.tsx); and what the button that saves a file is called for speech, after its words
 * (src/ui/chrome/KeepingBadge.tsx).
 */
export const AGENT = 'Agent'
export const AGENT_NAME = 'Agent chat'
/** The sheet at the right of the drawing: what its head calls the pages that are no view's own, and its one button. */
export const SHEET_NAMES = { layers: 'Layers', properties: 'Properties', agent: AGENT } as const
export const CLOSE = 'Close'
export const AGENT_SAYS = 'Chat with an agent that builds and changes the diagram'
/**
 * The chat's head, where its room does not hold the classic plug's long words ("Agents: can connect"): whether an
 * agent of one's own can connect. Beside the head's name "Agent" the plug's short words, "Agents: yes", read as an
 * answer to a question nobody asked; these say what can be done.
 */
export const CONNECTS_SHORT = { cannot: 'Cannot connect', can: 'Can connect' } as const
export const BASIC = 'Basic'
export const AI_FACTORY = 'AI factory'
export const ROW_OF_PLACES = 'Views'
export const ROW_OF_INTERFACES = 'Interface'
export const SAVES_A_FILE = 'Save the diagram to a file'

/*
 * The words of the place line's right part, where what the app says stands, and of its chips: a standing
 * condition with the one press that ends it.
 */

/** The button at the end of the place line that opens the list of everything said in this page, and that list's name. */
export const SAID_EARLIER = 'Said earlier'
/** The list's first heading, over what a person could not have read; and what the button says of their number at a rest of the pointer. */
export const NOT_READ_YET = 'Not read yet'
export const notReadYet = (count: number): string => `${count} not read yet`
/** After a row's moment, where it was said more than once. */
export const saidTimes = (times: number): string => `said ${times} times`
/** A row's one button; and what the status line says while the list has the keyboard: `enter` is the word of the Enter key on the person's keyboard, as it is handed. */
export const COPY = 'Copy'
export const saidEarlierKeys = (enter: string): string => `Tab goes from row to row. ${enter} copies the row. Esc closes the list.`

/** The chip of shapes that are not shown, and its press. */
export const SEE_ALL = 'See all'
/**
 * "12 of 42 shapes not shown" while a person shows only some; "1 layer not shown" for the layers an agent set
 * aside on this page; both: "12 of 42 shapes and 1 layer not shown". `shown`: how many shapes are shown, null
 * while all are. Where a layer's closed eye takes shapes off the stage the sentence names it after the count:
 * "12 of 42 shapes not shown: the layer Agents is hidden", two by their names, more by their number; and a
 * layer an agent set aside beside them is said after it, so that it is not read as the hidden one: "…, and 1
 * more layer is not shown". `hidden`: the names of the layers whose closed eye takes a shape off.
 */
export function notShown(shown: number | null, total: number, layers: number, hidden: readonly string[] = []): string {
  const shapes = shown === null ? '' : `${total - shown} of ${total} ${total === 1 ? 'shape' : 'shapes'}`
  if (shapes !== '' && hidden.length > 0) {
    const eyes = hidden.length === 1 ? `the layer ${hidden[0]} is hidden` : hidden.length === 2 ? `the layers ${hidden[0]} and ${hidden[1]} are hidden` : `${hidden.length} layers are hidden`
    const more = layers === 0 ? '' : `, and ${layers} more ${layers === 1 ? 'layer is' : 'layers are'} not shown`
    return `${shapes} not shown: ${eyes}${more}`
  }
  const aside = layers === 0 ? '' : `${layers} ${layers === 1 ? 'layer' : 'layers'}`
  return `${[shapes, aside].filter((part) => part !== '').join(' and ')} not shown`
}

/** The press of the chip that says where a run stands at a breakpoint: the simple UI's word for Play at a stop. */
export const CONTINUE = 'Continue'
/** The press of that chip where it is the jump to the next breakpoint: the first word of the command's title, which is the button's tip and name. */
export const JUMP = 'Jump'

/*
 * The words of the foot line, which stands in the status bar's cell: every other word of it is the classic
 * UI's, read from where it stands.
 */

/** The word of the layer's button, which stands alone where the line has room for no name; and, with its colon, before the name of the layer in hand. */
export const LAYER_ALONE = 'Layer'
export const LAYER = `${LAYER_ALONE}:`
/** What the layer's button says at a rest of the pointer, after the layer's name whole. */
export const LAYER_IN_HAND_SAYS = 'The active layer. New shapes are added to it.'
/** The list that the layer's button opens: its name for speech; its one row that is not a command's own title; and what the status line says while the list has the keyboard, with the word of the Enter key as it is handed. */
export const LAYER_LIST = 'Layers'
export const ADD_A_LAYER_ABOVE = 'Add a layer above'
export const layerListKeys = (enter: string): string => `Arrows move from layer to layer. ${enter} takes the layer in hand. Esc closes the list.`
/** After a layer's name in that list, in the quiet ink: how many shapes it holds; and that it is on no stage though its eye is open (an agent set it aside, or it stands above a pinned cut). */
export const shapesOn = (count: number): string => (count === 0 ? 'no shapes' : `${count} ${count === 1 ? 'shape' : 'shapes'}`)
export const LAYER_NOT_SHOWN = '(not shown)'
/** A row's two small buttons of that list, in words (on a layer that is shown alone the first reads the layers pane's own words); what the second says at a rest of the pointer, in the form of the name tag's words for the first; and what a row says of a layer that is shown alone. */
export const HIDE = 'Hide'
export const SHOW = 'Show'
export const LOCK = 'Lock'
export const UNLOCK = 'Unlock'
export const lockSays = (name: string, locked: boolean): string => `${locked ? UNLOCK : LOCK} the layer ${name}`
export const LAYER_SHOWN_ALONE = '(shown alone)'
/** The button that fits the whole drawing, before the zoom; and the button that opens the list of commands, before its key. */
export const FIT = 'Fit'
export const FIND = 'Find'
/** The button that shows or hides the layers' sheets in the 3D view. `SHEET_NAMES` is another thing: the pages at the right of the drawing. */
export const LAYER_SHEETS = 'Sheets'
/**
 * The sentence of rest in Build on a drawing that holds a shape: the drag that selects several, then the drag
 * that moves the view, each under the name it is handed (the pointer's own name of the gesture that a person's
 * arrangement gives it). The half that selects stands first: the line cuts its sentence's end where it is short
 * of room, and what a plain drag does shows by itself.
 */
export const dragsAtRest = (selects: string, moves: string): string => `${selects} selects several; ${moves} moves the view.`

/*
 * The words of "More", which ends the place line: the list of what the open place holds deeper than the two
 * lines. A row is a command of the classic UI under these words; a row that has no words here says its
 * command's own title.
 */

/** The button; and the first line of its list, the list's name, with the place's own name: "More of Build". */
export { MORE }
export const moreOf = (place: string): string => `${MORE} of ${place}`
/** The quiet heading of the list's first group: the pages that can stand at the right of the drawing. */
export const AT_THE_RIGHT = 'At the right'
/** The quiet note on a row that opens the panel under the drawing. */
export const UNDER_THE_DRAWING = 'under the drawing'

/**
 * The rows' words. A row that ends in "…" asks before it does anything. The row of a place's own page at the right
 * begins with that page's name, which is the place's and what the page's head says: one name in the list and over
 * the page; after it, in the design's words, the part of the page the row is mostly pressed for.
 */
export const MORE_ROWS = {
  layers: 'Layers, all of them',
  properties: 'Properties',
  worthALook: 'Observe: worth a look',
  load: 'Simulate: the load, how much work arrives and for how long',
  beLed: 'Bottleneck: be led through it, five steps',
  teams: 'Teams, lanes, a diagram inside',
  notes: 'Notes, pictures and files',
  grid: 'Grid and names',
  check: 'Check it for what would not run',
  basic: 'Basic',
  openRun: 'Open a recorded run…',
  keepRun: 'Keep this run',
  fromPath: 'A scenario from this path',
  live: 'Live events and AWS…',
  firstStep: 'Start with the first step, by hand',
  anotherEnding: 'Another ending from this step',
  problems: 'Problems: steps that can no longer happen',
  storyboard: 'The storyboard',
  compare: 'Compare two runs…',
  charts: 'The charts and the table',
  tried: 'Tried: everything so far',
  asText: 'The bottleneck as text',
  phases: 'Rename, add, move and remove phases',
  phaseShows: 'What a phase shows only',
  businessCase: 'The business case…',
  phasesWindow: 'The phases’ window, movable',
  spotlight: 'Spotlight while presenting',
  counters: 'Packet counters',
  savedViews: 'Saved views as slides',
  iconSet: MORE_ICON_SET,
  nextIconSet: 'Next icon set',
} as const

/** The row of Story's own page: the page's name, then the heading that page gives its fold, which is the Story view's own word and is handed in, and what stands under it. */
export const howItIsTold = (heading: string): string => `Story: ${heading.charAt(0).toLowerCase()}${heading.slice(1)}, what the room sees at each step`

/** A row's second, quieter line, under its words. */
export const MORE_SAYS = {
  propertiesInBuild: 'With nothing pressed: the drawing’s own',
  propertiesInBasic: 'With nothing pressed: speed and packet limit',
  worthALook: 'With the run and what happened at a shape',
  howItIsTold: 'With the steps and their words, problems, other ways',
  load: 'With how sure, what it should reach, where the numbers come from',
  help: `A lesson, in the ${FULL_UI}`,
} as const

/** The second line of "Properties" in the list "More" of what is pressed, which the tool line opens: what the page holds for a pressed shape, for pressed connectors and for several pressed shapes, in AI factory and on a plain diagram. */
export const MORE_OF_PRESSED_SAYS = {
  properties: 'Its look, its layer and size, what it does in a run',
  propertiesInBasic: 'Its look, its layer and size, its data flow',
  connectors: 'Label and look, where the ends attach, what happens in a run',
  connectorsInBasic: 'Label and look, where the ends attach, the data flow',
  shapes: 'Their look, their layer and size, what they do in a run',
  shapesInBasic: 'Their look, their layer and size, their data flow',
} as const

/** The row of the place's lesson, with the place's own name: "Help for Build". */
export const helpFor = (place: string): string => `Help for ${place}`

/** Build's first own row: the scenario in hand, by its name, over the command that chooses one. Build's place line draws no picker: asked for by this row, it stands in the line of tools. */
export const scenarioIs = (name: string): string => `Scenario: ${name}`

/** The row of Observe's panel under the drawing. */
export const THE_RECORD = 'The record'

/*
 * WHAT ESCAPE SAYS IT LET GO, in the simple UI. One press lets go of one thing, in the classic order, and where
 * the drawing has nothing left to let go it closes the panel under the drawing, then the page at the right. The
 * classic UI's own two sentences (adding to the selection; "show only") are said where they always were; these
 * five forms are the simple UI's. A selection, a drag and a shape in the hand say nothing.
 *
 * "Showing every layer again." is said only where it is so. Where a layer that the person hid in this window
 * stays hidden, the sentence says what came back, and after it which layer stays and the way back
 * (src/ui/chrome/statusText.ts, `staysHiddenSays`).
 */

/** A tool other than Select was let go; `selectTool`: the Select tool's own title. One sentence for every tool. */
export const backTo = (selectTool: string): string => `Back to the ${selectTool}.`
/** The way out of a shape's diagram; `shape`: what the place line's chip said after its word. */
export const outOf = (shape: string): string => `Out of ${shape}.`
/** The layers an agent set aside, or the layers above a pinned cut, stand again. */
export const EVERY_LAYER_AGAIN = 'Showing every layer again.'
/** The same two where a layer that the person hid themselves stays hidden: what came back, said before the layer that stays. */
export const AGENTS_LAYERS_AGAIN = 'Showing what an agent hid again.'
export const LAYERS_ABOVE_AGAIN = 'Showing the layers above again.'
/** The panel under the drawing, or the page at the right, was closed; `what`: its name as a sentence says it. */
export const closedIt = (what: string): string => `Closed ${what}.`
/**
 * The panel under the drawing was closed. No button of the line opens it again, so the sentence says the key that
 * does; `key`: that key as a person reads it, undefined where none works now.
 */
export const closedPanel = (what: string, key: string | undefined): string => (key === undefined ? closedIt(what) : `${closedIt(what)} ${key} opens it again.`)
/** The six panels under the drawing as a sentence names them, each by its view. */
export const PANEL_NAMES = {
  observe: 'the record',
  phases: 'the roadmap',
  build: '“To fix”',
  story: 'the storyboard',
  simulate: 'the charts and the table',
  bottleneck: '“Tried”',
} as const
/** The panel of a view that is none of the six; `name`: the app's own name for that panel (./shellNames.ts). */
export const thePanel = (name: string): string => `the ${name}`
/** A view's own page at the right as a sentence names it; `view`: the view's name. */
export const viewsOwnPanel = (view: string): string => `the ${view} view’s panel`
/** The chat as a sentence names it. */
export const THE_CHAT = 'the chat'

/*
 * WHAT A PLACE KEEPS OPEN, AND ITS CLASSIC BARS, in the simple UI. A page at the right or the panel under the
 * drawing that is kept opens with its place after a reload too. "Classic bars here" puts the rail of tools and
 * shapes back at the window's left, and the zoom bar and the legend whole back on the drawing, in one place
 * alone. The bar over what is pressed stands on the drawing with them and without them.
 */

/** The button in the sheet's head that keeps the page for its place. */
export const KEEP_OPEN = 'Keep open'
/** The row of "More" that keeps the place's panel under the drawing; `panel`: its name as a sentence says it. */
export const keepHere = (panel: string): string => `Keep ${panel} open here`
/** The last row of every "More"; and what it brings back, which is its command's second line too. */
export const CLASSIC_BARS_HERE = `${leading(FULL)} bars here`
export const CLASSIC_BARS_SAYS = 'The tools and shapes at the left, the zoom buttons, the legend'
/** The second line of the two commands that keep something open for a place, and what "Keep open" says at a rest. */
export const KEEPING_SAYS = 'It opens with this view after a reload too'
/** The one panel whose name is of several things: its sentence says "stay" and "are". */
const OF_SEVERAL: string = PANEL_NAMES.simulate
/** A page or a panel is kept for its place from now on; `what`: its name as a sentence says it. */
export const staysOpen = (what: string, place: string): string => `${leading(what)} ${what === OF_SEVERAL ? 'stay' : 'stays'} open in ${place}, after a reload too.`
/** It is kept no longer. */
export const noLongerKept = (what: string, place: string): string => `${leading(what)} ${what === OF_SEVERAL ? 'are' : 'is'} no longer kept open in ${place}.`
/** The place's classic bars were put on, and how they go again: by the same row, named as the list names it; or they were put off. */
export const classicBarsAre = (on: boolean, place: string): string => (on ? `${leading(FULL)} bars are on in ${place}. “${CLASSIC_BARS_HERE}” in ${MORE} takes them off.` : `${leading(FULL)} bars are off in ${place}.`)
/** The command that gives the typed letters to the shortcuts, ticked while they are theirs; again gives them to the names of shapes to add. */
export const LETTERS_RUN_SHORTCUTS = 'Typed letters run shortcuts'
/** What a typed letter does while it starts the name of a shape, in every place. */
export const LETTERS_START_A_NAME = 'Type on the drawing and the list of shapes opens with what you typed. Shift with a letter is still a shortcut.'
/** What it does while it finds a shape of the drawing; `goTo`: the title of the dialog that opens; `find`: the key of the list of commands, left out where it has none. */
export const lettersOpenGoTo = (goTo: string, find: string | undefined): string => `Type on the drawing and “${goTo}” opens with what you typed.${find ? ` ${find} adds a shape by its name.` : ''}`
/** What it does while it runs its shortcut; `find`: the key of the list of commands, left out where it has none. */
export const lettersRunShortcuts = (find: string | undefined): string => `A letter runs its shortcut, as in the ${FULL_UI}.${find ? ` ${find} adds a shape by its name.` : ''}`
/** What it does while single-key shortcuts are off, and the way back; `single`: the title of the command that turns them on. */
export const lettersDoNothing = (find: string | undefined, single: string): string =>
  `Single-key shortcuts are off, so a typed letter does nothing. To turn them on, ${find ? `press ${find} and choose “${single}”` : `choose “${single}” in the list of commands`}.`
/** Said once in a browser to the hand that pressed one letter as for a shortcut and met the list of shapes: what a letter starts, and the command that gives the letters to the shortcuts; `find`: the key of the list of commands, and where it has none the road of the sentence above. */
export const lettersStartNames = (find: string | undefined): string =>
  `Letters start a shape’s name. For shortcuts instead: ${find ? `press ${find} and choose “${LETTERS_RUN_SHORTCUTS}”` : `choose “${LETTERS_RUN_SHORTCUTS}” in the list of commands`}.`

/*
 * The words of the tool line, which stands above the foot line in the status bar's cell, and what is said when
 * it fails.
 */

/** How a screen reader names the line. */
export const TOOLS = 'Tools'
/** The button that opens the list of commands and shapes; and what it says at a rest of the pointer. */
export { SHAPE }
export const SHAPE_SAYS = 'Add a shape: type what you want in the list that opens.'
/** What the button says instead where a typed letter starts the name of a shape: the name is typed in the list or on the drawing. */
export const SHAPE_SAYS_TYPED = 'Add a shape: type its name here, or type on the drawing.'
/** The clause that stands for the key of the list of commands in the sentence of an empty drawing, where a typed letter starts the name of a shape: the table of rewordings is handed it (./reworded.ts). */
export const TYPE_ADDS_A_SHAPE = 'Type to add a shape by its name'
/** Said once where the tool line failed and was taken out of the window: the rail, which the simple UI does without, is back at the left with the tools and shapes, and a reload brings the line back. */
export const TOOL_LINE_STOPPED = 'The tool line stopped working. The tools and shapes are back at the left; a reload brings the tool line again.'
/** Said once where the words of what is pressed failed and were taken out of the tool line: the bar over what is pressed, which stands on the drawing, has its tools. */
export const PRESSED_WORDS_STOPPED = 'The tool line no longer shows the tools of what is pressed. The bar over it has them.'
/** The word of a pressed shape that opens, above the line, what the shape does in a run: the rows that the page Properties holds under “In a run”. */
export const WHAT_IT_DOES = 'What it does'
/** What the word of a pressed shape that opens its colours says at a rest: what its panel holds, for every kind of shape. On the word itself stands the title of that part of the page Properties, read where the page reads it. */
export const LOOK_HOLDS = 'Colours, text size, bold and italic, opacity'
/** The word of pressed connectors that opens, above the line, what a connector is in a run: the rows that the page Properties holds under “In a run”, the first of which that page names “This is”. */
export const WHAT_IT_IS = 'What it is'
/** What the word of pressed connectors that opens the look of their line says at a rest: what its panel holds. On the word itself stands the title of that part of the page Properties, as on a shape's. */
export const LINE_LOOK_HOLDS = 'Path, colour and width, dashes, arrowheads, opacity'

/** The two tools that stand beside “Shape…”, each the button of its own command: lit while the tool is in the hand, and a press on the lit button puts it down. */
export const CONNECT = 'Connect'
export const TEXT = 'Text'

/** Build's own button of the line, apart from the three: it plays one piece of work through the drawing, by the command of the key of Play, and is lit while the work plays. */
export const PLAY = 'Play'
/** What that button says while it is grey, after its name at a rest of the pointer and at a press: no connector that work travels along joins two shapes yet, so a run would have no step, and no loop is drawn. The classic interface says the same words. */
export { NOTHING_TO_PLAY } from './nothingPlays.ts'
/** What it says instead where such a connector joins two shapes, but the one piece of work would start at a shape that none leaves, and end there. `shape`: that shape as a sentence names it. */
export const nothingToPlayFrom = (shape: string): string => `Nothing to play yet: work starts at ${shape} and has nowhere to go.`

/*
 * The words of the list of shapes, which “Shape…” opens upward from the tool line: a field with the keyboard in
 * it, the library's families with nothing typed, the kinds of shape that fit what was typed, and one line that
 * says where the lit kind will land.
 */

/** How a screen reader names the list. */
export const SHAPES = 'Shapes'
/** What stands in the empty field. */
export const SHAPE_FIELD = 'Type what you need: person, AI agent, queue.'
/** The second sentence of the line under the field while the kind lands by itself, the pointer's road to a spot of one's own choosing: a row that is dragged onto the drawing lands where it is let go, by itself, whatever is selected. */
const A_ROW_CAN_BE_DRAGGED = 'Drag a row to put it anywhere.'
/** The line under the field, before the press: the kind lands by itself; or beside the one selected shape, `name`, joined to it, unless `chord` is pressed: the key that lands it on its own, as it is handed; `enter` is the word of the Enter key on the person's keyboard, handed in the same way. That sentence is short so that it stands on one line at a larger text too. */
export const landsInTheMiddle = (enter: string): string => `${enter} or a press lands it in the middle of what is in sight. ${A_ROW_CAN_BE_DRAGGED}`
/** That line while the kind lands by itself and the pointer rests on the drawing: the drop puts it under the pointer. */
export const landsWhereThePointerIs = (enter: string): string => `${enter} lands it where the pointer is. ${A_ROW_CAN_BE_DRAGGED}`
export const landsConnected = (name: string, chord: string, enter: string): string => `${enter} connects it at the right of ${name}. ${chord} lands it on its own.`
/** That line where the layer in hand takes no shape: `layer` is its name, and the foot's button of the layers is named as it reads. */
export const layerTakesNone = (layer: string, why: 'hidden' | 'locked'): string => `${layer} is ${why}: nothing can land on it. ${why === 'hidden' ? SHOW : UNLOCK} it under “${LAYER} ${insideCurlyMarks(layer)}”, at the foot.`
/** Where no kind fits what was typed; `door`: the name of AWS's door, the list's last name, as the registry says it, and nothing where the list has no such door. */
export const noShapeFound = (typed: string, door: string | undefined): string => `No shape is found by “${typed}”. Try “database”, “queue” or “agent”${door === undefined ? '' : `, or look in “${door}”`}.`
/** Said after it where a typed letter starts the name of a shape, and the word may have been meant for the list of commands; `key`: the key of the foot's button of that list, left out with its brackets where it has none. */
export const underFind = (key: string | undefined): string => `A command, or a shape that is on the drawing, is under “${FIND}”${key ? ` (${key})` : ''}.`
/** Said last there: where typing is made to find a shape of the drawing instead. `settings`: the name of the dialog; `key`: the key that opens it, left out with its brackets where it has none; `part`: the heading of its part, as the dialog draws it. */
export const typingCanFind = (settings: string, key: string | undefined, part: string): string => `To make typing find shapes on the drawing instead, open ${settings}${key ? ` (${key})` : ''}, “${part}”.`
/** How a screen reader names the families' names at the list's left. */
export const FAMILIES = 'Families'
/** The list's keys, which the foot line says while the keyboard is in the list, with the word of the Enter key as it is handed. */
export const shapeListKeys = (enter: string): string => `Arrows move. ${enter} puts the shape on the drawing, its name open. Esc closes the list.`
/** The foot line once a second Enter was passed over in the open name of a shape that a list's Enter has just put on the drawing: `enter` is the word of the Enter key as it is handed, `name` the name the shape came with. */
export const typeItsName = (enter: string, name: string): string => `Type its name. ${enter} again keeps “${insideCurlyMarks(name)}”.`
