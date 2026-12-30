import type { CaseSummary } from '../factory/engine'
import { LENSES } from '../factory/lenses'
import { formatClock, formatCount, formatSpan, nameNow } from '../factory/words'
import { isExtensionId } from '../extend/id'
import { known, knownById } from '../extend/known'
import { packOfSetId } from '../extend/packs/packIconSet'
import { allNodes, flattenToRoot, ROOT_DIAGRAM } from '../model/diagrams'
import { hasLoad, isTour, scenarioIdFromOutside, scenariosOf } from '../model/factory'
import { homeLoopsOf } from '../model/homeLoop'
import { cutTo } from '../model/line'
import { MOVIE_SPEEDS } from '../model/movie'
import { diagramIn } from '../model/ownEntry'
import { phasesOf } from '../model/phases'
import { PROJECTIONS } from '../model/choices'
import type { ArchDocument, CameraPose, DiagramContent, ID, NodeItem, Projection, Scenario, Seconds, SubDiagram } from '../model/types'
import { NO_LOAD_BY_ACTION, partWhileMarked } from '../factory/whileQuiet'
import { SIGNS_FOR_WAITING } from '../factory/words/shellNames'
import { AT_THIS_STOP } from '../factory/words/watch'
import { NAME } from '../name.mjs'
import { stopCount } from '../runDebug/words'
import { nameKey, shapeTest } from '../model/shapeFilter'
import { CAMERA, CAMERA_LEAST_ZOOM, isUsableId, LIMITS, WORLD } from '../model/validate'
import { closest, Fields, isRecord, LONGEST_FOUND_ID, show, showBare, showSome } from './fields'
import { readShapeFilter } from './filterRead'
import { quotedName, quotedOrById } from './flatName'
import { homeLoopListed, homeLoopPicked, LOOPS_TAKES_ONE, MOST_LOOPS_LISTED, noHomeLoopCalled, noLoopsList } from './homeLoopSaid'
import { quoted, textSaid } from './labelSaid'
import { phaseAsked, phaseInHandSaid } from './phases'
import { movingReported, SWITCH_STANDS } from './switchStands'
import type { PhaseStep } from './phases'

/**
 * The VIEW of a diagram in an open tab, as an agent sees and steers it (docs/ARCHITECTURE.md §4.16): the
 * actions that change what a person is looking at, and the state a tab reports back. Pure, so that the server,
 * the CLI and the MCP server can read and check them; `src/remote/uiActions.ts` applies them in the browser.
 *
 * None of this changes the document, but for one thing: a shape that is picked on a hidden layer has its layer
 * shown, as when a person shows it. Actions are not saved and are not undone.
 */

export type UiViewMode = '2d' | '3d'
export type UiViewpoint = 'top' | 'front' | 'side' | 'iso'
/**
 * The four views of the AI factory interface, and the lens the shapes are seen through in them
 * (docs/design/ai-factory-spec.md, 2.7). This file runs on the server, where there is no store, so the two
 * unions are its own copies of `FactoryView` and `FactoryLens` (5.1); `src/remote/uiActions.ts` fails to compile
 * and `src/remote/uiActions.test.ts` fails when they drift from the store's.
 */
export type UiFactoryView = 'build' | 'story' | 'simulate' | 'observe' | 'bottleneck' | 'movie' | 'phases'
export type UiFactoryLens =
  | 'none' | 'setup' | 'by' | 'memory' | 'unattended' | 'record' | 'people'
  | 'waiting' | 'load' | 'cost' | 'time' | 'outcomes'
  | 'teams'
export type UiPlayback = 'play' | 'pause' | 'restart' | 'step' | 'back' | 'seek' | 'speed' | 'allWork' | 'sendOne' | 'route' | 'stepOnly' | 'luck'

export const FACTORY_VIEW_IDS: readonly UiFactoryView[] = ['build', 'story', 'simulate', 'observe', 'bottleneck', 'movie', 'phases']
/** The name on each view's tab. */
export const FACTORY_VIEW_NAMES: Readonly<Record<UiFactoryView, string>> = { build: 'Build', story: 'Story', simulate: 'Simulate', observe: 'Observe', bottleneck: 'Bottleneck', movie: 'Movie', phases: 'Phases' }
/**
 * A view that was added to the app (docs/extensions.md), by the id of its extension: `x-...`. Which views are
 * added only the server and the tab know: this file takes the shape of the id, and the server judges it.
 */
export type AddedViewId = `x-${string}`
/** A view a script may name and a tab may report: one of the five, or one that was added. */
export type UiView = UiFactoryView | AddedViewId

/**
 * Whether a text has the shape of an added view's id: an extension's (src/extend/id.ts, a file with nothing of
 * the door in it, so that this file, which is in the app's first download, brings no door along).
 */
export function isAddedViewId(value: unknown): value is AddedViewId {
  return isExtensionId(value)
}

/** The kind whose members stand on the strip of views. */
const VIEW_KIND = 'view'

/** An added view as a sentence names it: its name as the list of extensions says it, then its id; the id alone where this process does not know it. */
export function addedViewSaid(id: AddedViewId): string {
  const name = knownById(id)?.extension?.name
  return name === undefined ? id : `${quotedName(name)} (${id})`
}

/**
 * Why a script may not use what this process keeps under `id` as one of the kind `kind`, in a sentence: it is
 * offered and the person has not added it, or it is switched off. `called` is what the kind is called in a
 * sentence: "view", "shape theme". Null where no member of the kind waits under the id: it is added and on, or
 * the list holds none. The one place for both sentences, whatever the kind: a view a script opens (below), a
 * shape theme an operation sets (`setSettings` of ./ops.ts).
 */
export function keptExtensionRefused(id: string, kind: string, called: string): string | null {
  const kept = knownById(id)?.extension
  if (kept?.kind !== kind || (kept.accepted && kept.on)) return null
  const named = `The ${called} ${quotedOrById(kept)}`
  if (!kept.accepted) return `${named} is offered and not added yet: the person adds it with the button on its card.`
  return `${named} is switched off: set_extension or "${NAME.command} extension on ${id}" switches it on, and so does File, Extensions in the app.`
}

/**
 * What a script is told of an id that the icon set of a pack would go by and that is no shape theme of this
 * process, in one sentence: the pack is not installed, or its set was left. Null for an id that the set of no
 * pack has.
 */
export function packSetNotHere(id: string): string | null {
  const folder = packOfSetId(id)
  return folder === null ? null : `The icon set of a pack "${folder}" would go by this id, and none stands here: the pack is not installed in this workspace, or its icon set was left out ("${NAME.command} pack list" says which).`
}

/**
 * Why a script may not open the view `id` now, in a sentence; null for a view that is added and on. Judged on
 * this process's own list of extensions, so it is the server's to ask: the command line and the MCP server
 * know of none.
 */
export function addedViewRefused(id: AddedViewId): string | null {
  const on = known().flatMap(({ extension: e }) => (e && e.kind === VIEW_KIND && e.accepted && e.on ? [e] : []))
  if (on.some((view) => view.id === id)) return null
  const added = on.length > 0 ? `; added: ${on.map((view) => `${view.id} (${quotedName(view.name)})`).join(', ')}` : ''
  return keptExtensionRefused(id, VIEW_KIND, 'view') ?? `There is no view "${id}" in this app. Views: ${FACTORY_VIEW_IDS.join(', ')}${added}.`
}

/** The part of a scenario an added view plays, as its description says; the load where it says nothing. */
export function addedViewPlays(id: AddedViewId): 'lead' | 'load' | 'keep' {
  const content = knownById(id)?.extension?.content
  const plays = isRecord(content) ? content.plays : undefined
  return plays === 'lead' || plays === 'keep' ? plays : 'load'
}
export const FACTORY_LENS_IDS: readonly UiFactoryLens[] = ['none', 'setup', 'by', 'memory', 'unattended', 'record', 'people', 'waiting', 'load', 'cost', 'time', 'outcomes', 'teams']
export const PLAYBACK_VERBS: readonly UiPlayback[] = ['play', 'pause', 'restart', 'step', 'back', 'seek', 'speed', 'allWork', 'sendOne', 'route', 'stepOnly', 'luck']
/** One step up or down the speeds of the playback bar, as the two keys of the person go. */
export const SPEED_WORDS = ['faster', 'slower'] as const
/** How fast a `playback` action asks the scenario to play: a step of the playback bar and no other number, or one step from where it stands. */
export type UiSpeed = (typeof MOVIE_SPEEDS)[number] | (typeof SPEED_WORDS)[number]
/** What `speed` takes, as a refusal says it. */
export const SPEED_TAKES = `one of ${MOVIE_SPEEDS.join(', ')} (the steps of the playback bar), or "faster" or "slower" (one step up or down)`
/** `speed` as it was written, read: a step or one of the two words; undefined for anything else, a number beside a step too. */
export function readSpeed(value: unknown): UiSpeed | undefined {
  return MOVIE_SPEEDS.find((step) => Object.is(step, value)) ?? SPEED_WORDS.find((word) => word === value)
}
/** Which of the forty runs of the load a `playback` action with the verb `luck` shows: the worst, the typical one, the best, or the own run of the scenario. */
export const LUCK_WORDS = ['worst', 'typical', 'best', 'own'] as const
export type UiLuck = (typeof LUCK_WORDS)[number]
/** What `luck` takes, as a refusal says it. */
const LUCK_TAKES = `one of ${LUCK_WORDS.map((word) => `"${word}"`).join(', ')} (the worst, the typical one or the best of the 40 runs of the load, or the own run of the scenario)`
/** The verbs of a `playback` action that play nothing: each stands without a step, a moment, a piece of work or a shape, and says what it does alone. */
const PLAYS_NOTHING: Partial<Record<UiPlayback, string>> = {
  speed: 'sets how fast the scenario plays',
  allWork: 'lets go of the piece of work that is followed',
  sendOne: 'sends one piece of work now',
  route: 'lights everything that the story told so far',
  stepOnly: 'lights only the step of the story again',
  luck: 'shows one of the 40 runs of the load',
}
/** True for a verb of a `playback` action that plays nothing. */
export const verbPlaysNothing = (verb: unknown): boolean => typeof verb === 'string' && Object.hasOwn(PLAYS_NOTHING, verb)
/** The fields of a `playback` action that go with playing: none of them stands beside a verb that plays nothing. */
export const GOES_WITH_PLAYING = ['beat', 'time', 'follow', 'pick'] as const
/**
 * What a `breakpoint` action does, each as the person's own command does it: sets a breakpoint on a shape or
 * clears it, clears every breakpoint of the drawing, puts back what that cleared, puts the run at the next
 * arrival at a breakpoint, and puts it back at the stop that it left.
 */
export const BREAKPOINT_VERBS = ['set', 'clear', 'clearAll', 'putBack', 'next', 'back'] as const
export type UiBreakpointVerb = (typeof BREAKPOINT_VERBS)[number]

/**
 * What a `raiseLayer` action does, each as the person's own command does it: one layer goes up by one step with
 * every layer above it, comes down by one step, or every raised layer comes down and every layer that is hidden
 * on the page is back.
 */
export const RAISE_VERBS = ['raise', 'letDown', 'putAllBack'] as const
export type UiRaiseVerb = (typeof RAISE_VERBS)[number]

/** The most ids that the refusal of a raise names, where several layers bear the name that it was sent. */
const MOST_TWINS_SHOWN = 8

/**
 * The piece of work a `playback` action follows (12.3): the scenario's lead; the first of the list of all work
 * in one of Observe's orders (11.3); or a piece of work by its number in the order of entering, 1 the first,
 * which is the number in its name ("Pull request 27").
 */
export const FOLLOW_ORDERS = ['lead', 'slowest', 'costliest', 'failed'] as const
export type UiFollow = (typeof FOLLOW_ORDERS)[number] | number

/**
 * While a page presents, an action that changes the person's view is held back and said (`HELD_FOR_TALK_SAID`): the
 * room's screen is the presenter's. One that carries `evenPresenting: true` is obeyed all the same.
 */
interface EvenPresenting {
  evenPresenting?: true
}

export type UiAction =
  /** Selects shapes and connectors (both empty: clears the selection), or picks the one loop of `loops`, with nothing beside it. */
  | ({ type: 'select'; shapes?: ID[]; connectors?: ID[]; loops?: ID[] } & EvenPresenting)
  /** Shows only these shapes and the connectors between them. An empty list shows everything again. */
  | ({ type: 'showOnly'; shapes: ID[] } & EvenPresenting)
  | { type: 'showAll' }
  /**
   * Puts these layers in focus (the others are dimmed). An empty list turns focus off. `hide`: sets these layers
   * aside on every page that has the diagram open at that moment, with nothing saved (an empty list ends it).
   * `show`: brings these layers back on those pages where they are set aside, and leaves the others aside.
   * `cut` stands alone in its action: it cuts the stack at one layer (by id; from outside by its name too), so that
   * this layer and those beneath it show, as the person's own command, with nothing saved; null takes the cut away,
   * whoever laid it. The page says what shows then.
   */
  | ({ type: 'focusLayers'; layers?: ID[]; hide?: ID[]; show?: ID[]; cut?: ID | null } & EvenPresenting)
  /**
   * Raises a layer to look under it, as the person's own commands: `raise` and `letDown` name one layer (`layer`,
   * by id; from outside by its name too) and take it one step up or down in the 3D view, with every layer above
   * it; `putAllBack` names none. It is a way of looking on every page that has the diagram open: nothing is
   * written into the drawing, and the page says where the layer then stands. Held back while the person presents.
   */
  | ({ type: 'raiseLayer'; do: UiRaiseVerb; layer?: ID } & EvenPresenting)
  /**
   * Changes how the diagram is looked at: the flat or the 3D view, a viewpoint, and what to frame (`fit`, and
   * `layers`: the shapes of those layers); `keepZoom`: the least move that brings what is framed into the
   * window, at the zoom the person has. `saved`: a saved view of the diagram (by id; from outside by its name
   * too), which the person's camera flies to, in the 2D or the 3D view it was saved in. Then `zoom` (one step in or out, as the person's key, or a percent as the
   * status bar shows it) and `pan` (one step sideways, as the person's arrow key). In the 3D view alone: `orbit`
   * (one step round, as the person's key) and `projection` (with or without perspective, as the person's switch).
   * `pose`: the whole camera at once, written as the `pose` of a saved view; the camera flies there as to a saved
   * view, with nothing else of the camera beside it. `phase`: the phase in hand on the canvas (by id; from outside
   * by its name too; null: every phase again), as a press on the phase bar: the tab stays where it is. From outside
   * the words next and back, where no phase bears them, are a step from the phase in hand: the server hands it on as
   * a `PhaseStep`, and the page that holds the phase in hand resolves it and says where it went.
   * `theme`, `waits`, `spotlight`, `moving`: a switch of the page of the person (`SWITCH_WORDS`), turned by their own
   * command at once or not at all; one of the four stands alone in its action, which is the one action of its list.
   */
  | ({ type: 'view'; mode?: UiViewMode; preset?: UiViewpoint; fit?: 'all' | 'selection' | ID[]; layers?: ID[]; keepZoom?: boolean; saved?: ID; pose?: CameraPose; zoom?: UiZoom; pan?: UiPan; orbit?: UiPan; projection?: Projection; phase?: ID | PhaseStep | null; theme?: UiTheme; waits?: boolean; spotlight?: boolean; moving?: boolean } & EvenPresenting)
  /**
   * Opens the diagram inside a shape (the shape must have one). `tab`: one page alone obeys, the one whose view
   * the server holds, and gives that diagram a tab of its own on its strip of open diagrams as well.
   */
  | ({ type: 'openDiagram'; shape: ID; tab?: true } & EvenPresenting)
  /** Closes the open inner diagram and goes back to the one it belongs to. */
  | ({ type: 'closeDiagram' } & EvenPresenting)
  /**
   * Brings another diagram of the workspace to the stage (`drawing`: the id the workspace knows it by), as a
   * press on a Diagram shape that links to it does: its tab comes to the front, or it opens in a new tab beside
   * the one in front. Nothing a person has open is closed. The last action of its list; it goes to one page.
   */
  | { type: 'openDrawing'; drawing: string }
  /**
   * Puts a window of the app on the page of the person, where their own key or row of a menu puts it (`what`: one
   * of `WINDOW_WORDS`), and does nothing else: no window is closed, nothing is started, and nothing is opened over
   * a window that stands. `at`: beside Settings one of `SETTINGS_PLACES`, beside the tutorials the id of the one
   * whose row the list stands at. The one action of its list; it goes to one page.
   */
  | { type: 'open'; what: UiWindow; at?: string }
  /** Shows a short message. */
  | { type: 'toast'; message: string; tone?: 'info' | 'success' | 'error' }
  /**
   * The interface (AI factory or Basic), the AI factory view, the scenario in hand (by id), the part of it on the
   * stage, the what-if on the stage (by id; null for none), the lens, presenting (12.3), and the slide that a tab
   * that presents turns to. From outside, a what-if is named by its name or its id, and `overlay` is still read, as `lens`.
   */
  | { type: 'factory'; mode?: 'factory' | 'basic'; view?: UiView; scenario?: string;
      part?: 'lead' | 'load'; whatIf?: string | null; lens?: UiFactoryLens; present?: boolean; slide?: UiSlide }
  /**
   * Plays, pauses or steps the scenario in hand, or goes to a step (`beat`, 0 the first) or a moment (`time`,
   * seconds into the run); `follow` a piece of work; `pick` a shape (by id): it is selected and brought into
   * view, and in Observe its first row is picked (12.3). From outside, a shape is named by what is written on
   * it or by its id, and `follow: 'first'` is still read, as `'lead'`. Six verbs play nothing and take none of
   * those: `speed` sets how fast the scenario plays (`speed`: a step of the playback bar, or one step `faster`
   * or `slower`), `allWork` lets go of the piece of work that is followed, `sendOne` sends one piece of work
   * into the run now, as the command of the person does, and `route` and `stepOnly` light everything that the
   * story told so far, or only its step again, and `luck` shows one of the forty runs of the load (`luck`: the
   * `worst`, the `typical` one, the `best`, or the `own` run of the scenario). Each of the six is done at once or
   * not at all.
   */
  | { type: 'playback'; do: UiPlayback; beat?: number; time?: Seconds;
      follow?: UiFollow; pick?: string; speed?: UiSpeed; luck?: UiLuck }
  /**
   * A breakpoint, as the person's own commands: `set` and `clear` name one shape (`shape`, by id; from outside
   * by what is written on it too), the other verbs none. A breakpoint is kept by the page, so the server sends
   * the action to the one page whose view it holds, and that page runs the command and says what its screen
   * then says. Held back while the person presents.
   */
  | { type: 'breakpoint'; do: UiBreakpointVerb; shape?: ID }
  /**
   * The data flow of Basic, as the buttons of its play bar and the colour legend above it: plays, pauses or stops
   * it (`do`), then shows only the data that these shapes send (`only`: each by its label in that legend, or by
   * its id; an empty list shows every colour). The page matches the names: a name that matches no row of the
   * legend changes nothing and is said back as a refusal (`DID.refused`). `burst` goes alone: one packet leaves
   * the selected shapes, or every source, as the command of the person sends it. It is done at once or not at
   * all, and the page answers how many packets went, or why none did.
   */
  | { type: 'flow'; do?: UiFlowVerb; only?: string[] }
  /**
   * Record of Basic, as the button at the corner of the stage: starts a take, stops it, plays the take that is
   * held, or discards it. The page turns the tab Record on at a start, and answers with what it then holds. What
   * it cannot do it refuses (`DID.refused`) in a sentence that says what to send next, also while the person presents.
   */
  | { type: 'record'; do: UiRecordVerb }

export const UI_ACTION_TYPES = ['select', 'showOnly', 'showAll', 'focusLayers', 'raiseLayer', 'view', 'openDiagram', 'closeDiagram', 'openDrawing', 'open', 'toast', 'factory', 'playback', 'breakpoint', 'flow', 'record'] as const

/** The words that turn the slide of a presentation: to the next one, to the one before, and to the start. */
export const SLIDE_WORDS = ['next', 'back', 'first'] as const
/** The highest number of a slide that an action names. */
export const MOST_SLIDE = 1000
/** The slide a `factory` action turns to: one of `SLIDE_WORDS`, or the number of a slide, 1 the first. */
export type UiSlide = (typeof SLIDE_WORDS)[number] | number
/** What "slide" takes, as a refusal and a tool's description say it. */
export const SLIDE_TAKES = `${SLIDE_WORDS.map((word) => `"${word}"`).join(', ')} or the number of a slide (a whole number from 1 to ${MOST_SLIDE}; 1 is the first)`

/** A value as the slide to turn to; undefined for anything that is none. */
export function readSlide(value: unknown): UiSlide | undefined {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 1 && value <= MOST_SLIDE ? value : undefined
  return SLIDE_WORDS.find((word) => word === value)
}

/** The slide to turn to, as a sentence names it: "the next slide", "the slide before", "the first slide", "slide 3". */
export function slideAsked(slide: UiSlide): string {
  return typeof slide === 'number' ? `slide ${slide}` : { next: 'the next slide', back: 'the slide before', first: 'the first slide' }[slide]
}

/** What a call that takes a tab somewhere may ask that belongs to AI factory, by the names of the arguments of show_scenario: asking any of it takes the tab there. */
const OF_FACTORY = ['scenario', 'view', 'part', 'whatIf', 'lens', 'play', 'beat', 'time', 'work', 'pick'] as const
/** The arguments of such a call that say where it goes: each may be absent, and none is read here but for whether it is asked. */
type TabAsked = { readonly [field in (typeof OF_FACTORY)[number] | 'present' | 'slide']?: unknown }

/** True for the word "none", however it is written: an argument of a tool that names a thing says so that there is to be none. */
const saysNone = (word: unknown): boolean => typeof word === 'string' && word.trim().toLowerCase() === 'none'

/** True for the word of `work` that follows nothing: it lets go of the piece of work that is followed. */
export const letsWorkGo = saysNone

/** True for the word of `cut` of the tool focus_layers that takes the cut of layers away: the action itself takes null. */
export const endsCut = saysNone

/** The first thing of AI factory that a call asks; undefined where it asks none. A piece of work let go is none: it takes the tab nowhere. */
export const factoryAsked = (wanted: TabAsked): (typeof OF_FACTORY)[number] | undefined =>
  OF_FACTORY.find((field) => wanted[field] !== undefined && wanted[field] !== false && !(field === 'work' && letsWorkGo(wanted.work)))

/** True where a call asks nothing but presenting or a slide: the tab presents where it is, in AI factory or in Basic. */
export const presentsAlone = (wanted: TabAsked): boolean => factoryAsked(wanted) === undefined && (wanted.present !== undefined || wanted.slide !== undefined)

/** What a slide is where a tab presents: a step of the story in AI factory, a saved view in Basic, a phase in the Phases view. */
export const SLIDE_KINDS = ['step', 'view', 'phase'] as const
/** The most slides that a tab's report counts. */
const MOST_SLIDES = 100_000

/**
 * What a tab that presents says of its slides: what a slide is there, the one in hand counted from 1 (0: none
 * yet, as before the first step), how many there are (0 where nothing is counted: a run that goes in time, a
 * recorded run), the name of a saved view or of a phase, and `closing` on the slide that closes the walk of the phases.
 */
export interface SlidesSaid {
  word: (typeof SLIDE_KINDS)[number]
  at: number
  count: number
  name?: string
  closing?: true
}

/** What a `flow` action does to the data flow of Basic: the three buttons of its bar, and the burst of its key. */
export const FLOW_VERBS = ['play', 'pause', 'stop', 'burst'] as const
export type UiFlowVerb = (typeof FLOW_VERBS)[number]
/** How a page in Basic says its data flow stands: stopped, nothing is on the way and nothing was sent. */
export const FLOW_STATES = ['playing', 'paused', 'stopped'] as const
/** Most shapes that one `flow` action names, and that a page says are shown alone. */
export const MAX_FLOW_ONLY = 50
/** The longest name of one shape in a `flow` action, in UTF-16 units. */
export const LONGEST_FLOW_NAME = 200

/** What a `record` action does: the presses of the button at the corner of Record. */
export const RECORD_VERBS = ['start', 'stop', 'play', 'discard'] as const
export type UiRecordVerb = (typeof RECORD_VERBS)[number]
/**
 * The windows of the app that an `open` action names: this list and no other, by these words. A window in which
 * the key Enter alone saves a file or makes a download (Export, the design document, the business case) is not
 * in it: the person opens those themselves.
 */
export const WINDOW_WORDS = ['shortcuts', 'tutorials', 'settings', 'roadmap', 'factoryFolders', 'explanationPicture'] as const
export type UiWindow = (typeof WINDOW_WORDS)[number]
/** Why a list that holds an `open` beside any other action is refused whole, before it or behind it: by the reader of a list, and by a page that such a list reaches. */
export const OPEN_STANDS_ALONE = 'the window takes the keyboard of the person, at once or not at all: send "open" alone, as the one action of its list.'
/** Why a list that holds an `open` is refused where it names another diagram than the page shows: the stage would go there first, and the window would come up after that. By the server, and by a page that such a list reaches. */
export const OPEN_NAMES_NO_OTHER_DIAGRAM = 'A window of the app opens over the diagram that the page shows, at once or not at all: name no other diagram beside "open".'
/**
 * The words of a `view` action that turn a switch of the page of the person, which their browser keeps: dark or
 * light (`theme`), the signs that a run draws for waiting work (`waits`), the spotlight while presenting (`spotlight`).
 * And `moving`, whether the dashes that travel and the glows that pulse may move, which no browser keeps: it holds until the page is loaded again.
 */
export const SWITCH_WORDS = ['theme', 'waits', 'spotlight', 'moving'] as const
export type UiSwitch = (typeof SWITCH_WORDS)[number]
/** What `theme` takes. */
export const THEME_WORDS = ['dark', 'light'] as const
export type UiTheme = (typeof THEME_WORDS)[number]
/** How the switches of a page stand, each by its word of `SWITCH_WORDS`, as a page reports them. */
export interface ViewSwitches {
  theme?: UiTheme
  waits?: boolean
  spotlight?: boolean
  /** The switch as the page says it: true where it lets what moves on the page move, whatever else holds a line of the moment. */
  moving?: boolean
  /** No switch: laid by a page that holds every line of it still whatever `moving` says, as it stands when the page reports. It says no cause. Never false. */
  still?: true
}
/** Whether an action, as it came over the network, asks for a switch of the page: a `view` that carries one of `SWITCH_WORDS`, whatever its value and whatever stands beside it. Every place that treats a switch apart asks here. */
export function asksSwitch(action: unknown): boolean {
  return isRecord(action) && action.type === 'view' && SWITCH_WORDS.some((word) => action[word] !== undefined)
}
/** Why a `view` that carries a switch beside anything else is refused: by the reader of a list, and by a page that such an action reaches. */
export const SWITCH_ALONE_IN_ACTION = 'a switch of the page of the person stands alone in its action: send one of "theme", "waits", "spotlight" and "moving", and no other field beside it.'
/** Why a list that holds a switch beside any other action is refused whole: by the reader of a list, and by a page that such a list reaches. */
export const SWITCH_STANDS_ALONE = 'a switch of the page of the person is turned at once or not at all: send it alone, as the one action of its list.'
/** Why a list that holds a switch is refused where it names another diagram than the page shows: the stage would go there first. By the server. */
export const SWITCH_NAMES_NO_OTHER_DIAGRAM = 'A switch of the page of the person is turned on the page as it stands, at once or not at all: name no other diagram beside it.'
/** Where Settings opens for an `open` action that says `at`: its four tabs, then six of its parts. */
export const SETTINGS_PLACES = ['general', 'look', 'agent', 'packs', 'zoneWalls', 'cardStay', 'connections', 'textSize', 'hearing', 'voice'] as const
export type UiSettingsPlace = (typeof SETTINGS_PLACES)[number]
/** The longest id of a tutorial that an `open` action names. */
export const LONGEST_TUTORIAL_ID = 80
/** What the id of a tutorial is made of: letters alone. */
const TUTORIAL_ID = new RegExp(`^[A-Za-z]{1,${LONGEST_TUTORIAL_ID}}$`)
/** How a page with the tab Record on says its take stands: none yet, being recorded, held after Stop, being played, being saved as a film. */
export const RECORD_STATES = ['ready', 'recording', 'held', 'playing', 'saving'] as const
/** The longest take that a page says, in seconds: no take is longer. */
const LONGEST_TAKE_SAID = 600

/** What a page says of its take, as one sentence. */
export function recordSaid(record: NonNullable<ViewState['record']>): string {
  const length = `${record.seconds} s`
  return {
    ready: 'Record is on: nothing is recorded and no take is held',
    recording: `Recording, ${length} so far`,
    held: `A take of ${length} is held`,
    playing: `The take of ${length} is playing`,
    saving: `The take of ${length} is being saved as a film`,
  }[record.state]
}

/** What a longer name is refused with, by the form of the action and by the page alike. `what`: how the sentence names it. */
export function flowNameTooLong(what: string, length: number): string {
  return `${what} is ${length} characters long: a name may be ${LONGEST_FLOW_NAME} at the most.`
}

/** A zoom an action asks for: one step of the person's key, or the percent the status bar shows. */
export type UiZoom = 'in' | 'out' | number
/** The percents a zoom may be asked to: what the status bar can show a person. */
export const ZOOM_PERCENT = { least: 5, most: 800 } as const
/** The ways of one step, as the person's arrow keys: sideways ("pan"), and round the 3D view ("orbit"). */
export const PAN_WAYS = ['left', 'right', 'up', 'down'] as const
export type UiPan = (typeof PAN_WAYS)[number]
const WAYS_SAID = PAN_WAYS.map((way) => `"${way}"`).join(', ')
/** The words of the action view that are of the 3D view alone: one step round, and with or without perspective. */
export const OF_3D_VIEW = ['orbit', 'projection'] as const
/** How a word of the 3D view reaches a person in the flat view, in the fields of the action: the last sentence of `flatViewSaid`, which the command line says in its own words. */
export const SEND_3D_WITH_IT = 'Send "mode": "3d" with it.'
/** What a page in the flat view answers to a word of the 3D view that came without it: it refuses the action, and nothing was changed. */
export const flatViewSaid = (word: (typeof OF_3D_VIEW)[number]): string => refusedBecause(`"${word}" is of the 3D view and the person is in the flat view, so nothing was changed. ${SEND_3D_WITH_IT}`)
/** The sentence of a step round that is none of the four ways, by the server and by a page alike. */
export const orbitNoneSaid = (sent: unknown): string => `"orbit" (one step round the 3D view, as the person's key) must be one of ${WAYS_SAID}, not ${show(sent)}.`
/** The sentence of a projection that is none of the two, by the server and by a page alike. */
export const projectionNoneSaid = (sent: unknown): string => `"projection" must be "perspective" or "orthographic" (the 3D view without perspective), not ${show(sent)}.`
/** What a page says of a step up or down that turned nothing, by where the view stands. */
export const ORBIT_END_SAID = { top: 'the view is at its top, so nothing turned', bottom: 'the view is at its bottom, so nothing turned' } as const

/** What a person's hand is doing on a page, as the page says it: a view command waits for a hand that is not free. */
export const HAND_SAID = ['free', 'dragging', 'typing', 'turning the view', 'in a dialog', 'playing a recording', 'saving a recording'] as const
export type HandSaid = (typeof HAND_SAID)[number]
/** The two of them that are no hand: a take of Record holds the stage. What is so then, as a report and a dropped list begin their sentence. */
export const TAKE_HOLDS_SAID: Partial<Record<HandSaid, string>> = {
  'playing a recording': 'A recording plays on the stage',
  'saving a recording': 'A recording on the stage is being saved as a film',
}
/** Where a page looks from: one of the four viewpoints, or a view that was turned to none of them (by the person, unless the page says `turnedBy`). */
export const VIEWPOINTS_SAID = ['iso', 'top', 'front', 'side', 'free'] as const
export type ViewpointSaid = (typeof VIEWPOINTS_SAID)[number]

/**
 * The waits of a view command, in one order, read by the page and by the server alike. A page holds a list for a
 * busy hand for `HAND_WAIT_MS` at the most, then drops it whole; it says what it shows once the view is still, or
 * after `SETTLE_MS`. The server waits for that word for `REPORT_WAIT_MS`: written as the sum, so that it never
 * gives up before a page has dropped. A report of a page nobody looks at does not take the place of one that is
 * looked at for `SEEN_HOLDS_MS`.
 */
export const HAND_WAIT_MS = 3000
export const SETTLE_MS = 800
export const REPORT_WAIT_MS = HAND_WAIT_MS + SETTLE_MS + 700
export const SEEN_HOLDS_MS = 10_000

/** How the word begins of an action of a list of which nothing was done, and its reason follows. */
const DROPPED = 'dropped: '

/** What became of one action of a numbered request on a page, in words an agent reads. */
export const DID = {
  done: 'done',
  nothing: 'nothing to do',
  waited: 'waited then done',
  busy: `${DROPPED}the hand was busy`,
  /** Of a list that is done at once or not at all and arrived while an earlier list was still in work: the hand may well have been free. */
  behind: `${DROPPED}an earlier request was in work`,
  held: 'held back',
  refused: 'refused',
} as const

/** Whether a page's word for one action says that the action was done, at once or after a wait for the person's hand, whatever follows it. */
export function didSomething(word: string): boolean {
  return word.startsWith(DID.done) || word.startsWith(DID.waited)
}

/** `did` of an action that a page refused: nothing of it was done, and the sentence says why. */
export function refusedBecause(sentence: string): string {
  return `${DID.refused}: ${sentence}`
}

/** The actions that are held back while a page presents, unless they carry `evenPresenting: true`: the ones that change the person's view, and those of `TO_ONE_PAGE`, which are no part of a talk and take no `evenPresenting`. A scenario, the playback and a message are how an agent drives a talk, and are obeyed. */
export const HELD_WHILE_PRESENTING: ReadonlyArray<UiAction['type']> = ['view', 'select', 'showOnly', 'focusLayers', 'raiseLayer', 'openDiagram', 'closeDiagram', 'openDrawing', 'open', 'breakpoint']
/** The actions that go to one page alone, the one whose view the server holds: a breakpoint, which that page keeps, another diagram of the workspace, which opens among the tabs of one page, and a window of the app, which one person reads. A switch of the page, which one browser keeps or one page alone holds, goes there too (`asksSwitch`). */
export const TO_ONE_PAGE: ReadonlyArray<UiAction['type']> = ['breakpoint', 'openDrawing', 'open']

/**
 * Whether an action, as it came over the network, goes to one page alone: one of `TO_ONE_PAGE`, or the opening
 * of a diagram inside a shape that asks a tab for it, since a tab stands on the strip of one page.
 */
export function goesToOnePage(action: unknown): boolean {
  if (!isRecord(action)) return false
  return (TO_ONE_PAGE as readonly unknown[]).includes(action.type) || (action.type === 'openDiagram' && action.tab === true) || asksSwitch(action)
}
/** What an agent is told of an action that was held back because the person presents. */
export const HELD_FOR_TALK_SAID = 'The person is presenting: their view was left alone. Use show_scenario to drive the talk.'
/** `did` of an action held back while the person presents. */
export const HELD_PRESENTING = `${DID.held}: ${HELD_FOR_TALK_SAID}`

/** Most actions one request may carry. */
export const MAX_UI_ACTIONS = 50
/** Most steps round the 3D view ("orbit") one request may carry: what a person turns with four presses of the key. A far turn is a viewpoint or a saved view. */
export const MAX_ORBIT_STEPS = 4
/** Most flights of the camera one request may carry, a whole pose ("pose") and a saved view ("saved") counted together: each is waited for, and the person has their view to themselves again after a few. */
export const MAX_CAMERA_FLIGHTS = 4
/** What a request with one flight more is refused with, by the server and by the page. */
export const TOO_MANY_CAMERA_FLIGHTS = `One request flies the camera to ${MAX_CAMERA_FLIGHTS} places at the most, a "pose" and a "saved" view counted together, so nothing was changed. Send the others in a next request, after this one is answered.`

/** True for an action that flies the camera somewhere and is waited for: a view action with a whole pose or a saved view. */
export function fliesCamera(action: unknown): boolean {
  return isRecord(action) && action.type === 'view' && (action.saved !== undefined || action.pose !== undefined)
}

/** The longest word of a page for one action that is passed on, in UTF-16 units, before the mark of a cut. A refusal that names a dozen long names with their marks written out is under 6,000. */
export const LONGEST_DID = 8000
/** What stands for the sentence of a refusal for which a page gave none. */
const NO_REASON_SAID = 'The page gave no reason.'
/** What stands for the sentence of a list that a busy hand dropped where a page gave none. */
const HAND_WAS_BUSY_SAID = "The person's hand was busy: nothing was changed. Try again."
/** What breaks a line or sets a text apart: a run of them is said as one blank. */
const LINE_BREAKS = /[\t\n\v\f\r\u0085\u2028\u2029]+/g

/** One word of a page as it is passed on (`readDid`). What stands past the longest word is not read. */
function didSaid(word: string): string {
  const said = textSaid(cutTo(word, LONGEST_DID).replace(LINE_BREAKS, ' ').trim())
  // Written out, a mark takes six units: the cut never leaves a part of one.
  const one = word.length > LONGEST_DID || said.length > LONGEST_DID ? `${cutTo(said, LONGEST_DID).replace(/\\u[0-9a-f]{0,3}$/, '')}…` : said
  if (one === DID.refused || one === `${DID.refused}:`) return refusedBecause(NO_REASON_SAID)
  if (one === DID.busy || one === `${DID.busy}.`) return `${DID.busy}. ${HAND_WAS_BUSY_SAID}`
  return one
}

/**
 * What a page said became of each action of a numbered request (`did` of its answer), as the server passes it
 * on to whoever asked: the texts alone, one an action at the most, each on one line, with every mark that a
 * terminal or a reader obeys or that nobody sees written out (`textSaid`), and cut at `LONGEST_DID` with the
 * mark of a cut. A text with nothing in it is left out, as a value that is no text is. A refusal and a dropped
 * list that say nothing more are given one sentence. The words of the app are kept as they are. Never throws.
 */
export function readDid(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  return input
    .filter((one): one is string => typeof one === 'string')
    .slice(0, MAX_UI_ACTIONS)
    .map(didSaid)
    .filter((one) => one !== '')
}
/** Longest message a toast shows. */
export const MAX_TOAST = 300
const MAX_IDS = 5000

/**
 * The fields of a rule that say what a shape is, in whatever drawing it stands. The schema of the MCP tools
 * reads this list.
 */
export const SHAPE_IS_FIELDS = ['concept', 'kind', 'family', 'does'] as const
export type ShapeIsField = (typeof SHAPE_IS_FIELDS)[number]
/** What "where" of `showOnly` takes: what a shape is, and its state. */
export const SHOW_ONLY_FIELDS = [...SHAPE_IS_FIELDS, 'state'] as const
export type ShowOnlyField = (typeof SHOW_ONLY_FIELDS)[number]

const SHAPE_IS_SAID = `${SHOW_ONLY_FIELDS.slice(0, -1)
  .map((field) => `"${field}"`)
  .join(', ')} and "${SHOW_ONLY_FIELDS[SHOW_ONLY_FIELDS.length - 1]}"`
const RULE_LIKE = '{ "family": "Agents" }'

/** What a tab says a person is looking at. Ids are of the diagram that is on the stage. */
/**
 * The longest line of the words of a stop and of one of its rows, as the text of the view prints them (with what
 * begins the line and with each mark that is not seen written out), and the most rows of a stop.
 */
export const LONGEST_STOP_WORDS = 400
export const MOST_STOP_ROWS = 24
export const LONGEST_STOP_ROW = 400
/** What the line of the words of a stop begins with in the text of the view, and the line of a row. */
const STOP_BEGINS = 'At a breakpoint: '
const STOP_ROW_BEGINS = '  '
/** The most shapes with a breakpoint that a report of a tab names: as many as a drawing takes. */
export const MOST_BREAKPOINTS_SAID = 24
/** The largest number that a report of a tab says of a stop: which one it is, and of how many. */
export const MOST_STOPS_SAID = 1_000_000

/**
 * What a tab says of the stop at a breakpoint that it is paused at, in the words of its screen: where the run
 * paused with which breakpoint it is of how many, and the rows of the watch window in their order. Of the data
 * flow of Basic the sentence alone: it keeps no record, so there are no rows.
 */
export interface StopSaid {
  words: string
  rows: string[]
  /** The shape where it paused, by its id. Absent from a tab of a build before it. */
  shape?: ID
  /**
   * Which stop it is and of how many, as numbers: those of the count that ends `words`. `of` is absent while the
   * record of the run is still being worked out; both are absent where the stop has no count, of the data flow
   * of Basic, and from a tab of a build before them.
   */
  which?: number
  of?: number
}

/** What a tab says of the breakpoints of its drawing: how many shapes have one and which, by their ids, in whichever of its diagrams they are. */
export interface BreakpointsSaid {
  count: number
  shapes: ID[]
}

export interface ViewState {
  /** `loops`: the one loop that is picked, by its id. It is there only while a loop is picked, and then nothing else is selected on the page. */
  selection: { shapes: ID[]; connectors: ID[]; loops?: ID[] }
  /** The shapes "show only" is limited to, or null when everything is shown. */
  shown: ID[] | null
  /** Layers in focus (the others are dimmed); empty when focus is off. */
  focusLayers: ID[]
  activeLayer: ID | null
  /** The sub-diagram that is open on the stage, or null at the main diagram. */
  openDiagram: ID | null
  viewMode: UiViewMode
  /** The interface the tab is in: AI factory or Basic. */
  appMode: 'factory' | 'basic'
  /** The AI factory view that is open (also remembered while the tab is in Basic): one of the five, or one that was added. */
  factoryView: UiView
  /** The scenario in hand, by id; null before one is chosen. */
  scenario: ID | null
  /** Whether the scenario is playing, and where the playhead is: seconds into the run, and the step (-1 before the first). Of a recorded run a tab says false, 0 and -1 whatever the run does. */
  playing: boolean
  time: Seconds
  beat: number
  /** How many steps the run on the stage has: a step that was asked for past the last one is the last. Absent from a tab of a build before it. */
  steps?: number
  /** The run on the stage: none, working, ready or old, and its one-line headline ("Done in 49 min, $1.47"). */
  run: { status: 'none' | 'working' | 'ready' | 'old'; headline: string }
  /** The part of the scenario on the stage (2.3): its lead, or its load. */
  part: 'lead' | 'load'
  /** The what-if on the stage, by its name; null for none. */
  whatIf: string | null
  /** The lens of the open view (2.7). */
  lens: UiFactoryLens
  /** Whether the tab is presenting (2.8). */
  presenting: boolean
  /** The name of the piece of work that is followed; null for none. */
  following: string | null
  /** The picked row's sentence, or the open finding's; null for none. */
  picked: string | null
  /** How many things there are to fix. */
  toFix: number
  /** The sentence of the Bottleneck view's card: what limits how much gets done (ai-factory-toc.md, T8.2). Absent while none is read. */
  bottleneck?: string
  /** What work waits for at the playhead's moment: the legend's sentence. Absent while nothing waits or nothing says so. */
  waiting?: string
  /** The zoom, as the percent the status bar shows. This and the fields below: absent from a tab of a build before them. */
  zoom?: number
  viewpoint?: ViewpointSaid
  /** Beside the viewpoint "free" alone: the view looks where a step round of an agent left it. Absent for a view that the person turned. */
  turnedBy?: 'agent'
  /** The camera, as the operation `saveView` takes it: "keep this view as Overview" is this, then that operation. */
  camera?: ViewCamera
  /** Layers set aside on this page, whoever hid them (an agent by `focusLayers.hide`): not on the stage, and nothing of it saved. */
  hiddenHere?: ID[]
  /** How many of the shapes on the stage are in the window, and their ids when they are `NAMED_IN_WINDOW` or fewer. */
  inWindow?: { shapes: number; of: number; ids?: ID[] }
  hand?: HandSaid
  /** Whether a person can see the page: it is shown and its window has the keyboard. */
  seen?: boolean
  /**
   * The data flow of Basic: whether it is playing, paused or stopped, and the labels of the rows of its colour
   * legend that are shown alone (none: every colour). Said by a page in Basic; absent in AI factory and from a
   * tab of a build before it.
   */
  flow?: { state: (typeof FLOW_STATES)[number]; only: string[] }
  /**
   * The take of Record: how it stands, and its length in seconds to the tenth (of a take that is being recorded:
   * so far). Said by a page while its tab Record is on; absent while it is off and from a tab of a build before it.
   */
  record?: { state: (typeof RECORD_STATES)[number]; seconds: number }
  /** The slides of the presentation, said only while the tab presents. Absent at rest and from a tab of a build before it. */
  slides?: SlidesSaid
  /** The stop at a breakpoint that the run, or the data flow of Basic, is paused at. Absent with no such stop and from a tab of a build before it. */
  stop?: StopSaid
  /** The shapes of the drawing that have a breakpoint on this tab. Absent with none and from a tab of a build before it. */
  breakpoints?: BreakpointsSaid
  /** The phase in hand, by its id. Absent with all phases at once, on a drawing with no phases and from a tab of a build before it. */
  phase?: ID
  /** Beside `phase` alone: the stage shows every phase whatever is in hand, as Bottleneck and Movie do. Absent where the stage shows the drawing as of that phase. */
  everyPhaseDrawn?: true
  /** How the four switches of a page stand (`SWITCH_WORDS`), and whether every line of it stands whatever they say: read here, turned by a `view` action. All also in Basic. Absent from a tab of a build before it; a tab of a build before the fourth says three. */
  switches?: ViewSwitches
}

/** A camera as a page reports it and as `saveView` takes it: where it stands, what it looks at, its lens and zoom. */
export interface ViewCamera {
  position: [number, number, number]
  target: [number, number, number]
  projection: 'perspective' | 'orthographic'
  zoom: number
}

export { EVERY_PHASE, PHASE_STEPS, phaseFromOutside, phaseStepOf, stepOrNamedSaid } from './phases'

/** A whole pose as a door shows how to write one. */
export const POSE_LIKE = '{ "position": [300, 400, 500], "target": [0, 0, 0], "projection": "perspective", "zoom": 1 }'

/** The fields of a pose, as a saved view of the file has them. */
const POSE_FIELDS: readonly string[] = ['position', 'target', 'projection', 'zoom'] satisfies ReadonlyArray<keyof CameraPose>

/** The projections as a sentence names them. */
const PROJECTIONS_SAID = PROJECTIONS.map((one) => `"${one}"`).join(' or ')

/** What goes beside a `pose` in one `view` action: the camera is whole in it. */
const BESIDE_A_POSE: readonly string[] = ['type', 'pose', 'phase', 'evenPresenting']

/**
 * The `pose` of a `view` action as it was written, or the one sentence that refuses it: every number finite and
 * inside what the file keeps of a saved view's camera (`CAMERA`, `CAMERA_LEAST_ZOOM`, `WORLD`), a projection of
 * the closed list, a target that is not the position, and no field more. The server and the page both ask here.
 */
export function poseAsked(raw: unknown): CameraPose | string {
  if (!isRecord(raw)) return `"pose" is the whole camera, as "camera" of the view says it: { "position": [x, y, z], "target": [x, y, z], "projection": ${PROJECTIONS_SAID}, "zoom": a number }, not ${show(raw)}.`
  const extra = Object.keys(raw).find((key) => !POSE_FIELDS.includes(key))
  if (extra !== undefined) return `a pose has no field ${show(extra)}. Its fields: ${POSE_FIELDS.map((key) => `"${key}"`).join(', ')}.`
  const usable = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= CAMERA
  const point = (key: 'position' | 'target'): [number, number, number] | string => {
    const value: unknown = raw[key]
    const form = `"pose.${key}" must be [x, y, z], three numbers from ${-CAMERA} to ${CAMERA} (y is up)`
    if (!Array.isArray(value)) return `${form}, not ${show(value)}.`
    if (value.length !== 3) return `${form}: the list has ${value.length} ${value.length === 1 ? 'entry' : 'entries'}.`
    const [x, y, z]: unknown[] = value
    return usable(x) && usable(y) && usable(z) ? [x, y, z] : `${form}: one of them is ${show(value.find((n) => !usable(n)))}.`
  }
  const position = point('position')
  if (typeof position === 'string') return position
  const target = point('target')
  if (typeof target === 'string') return target
  if (position.every((n, i) => n === target[i])) return '"pose.position" and "pose.target" are the same point: a camera needs something else to look at.'
  const projection = PROJECTIONS.find((one) => one === raw.projection)
  if (!projection) return `"pose.projection" must be ${PROJECTIONS_SAID}, not ${show(raw.projection)}.`
  const { zoom } = raw
  if (typeof zoom !== 'number' || !(zoom >= CAMERA_LEAST_ZOOM && zoom <= WORLD)) return `"pose.zoom" must be a number from ${CAMERA_LEAST_ZOOM} to ${WORLD} (1 where the view has perspective), not ${show(zoom)}.`
  return { position, target, projection, zoom }
}

/** A page names the shapes in its window while they are this many or fewer. */
export const NAMED_IN_WINDOW = 12

/**
 * What a page says back of a numbered request (`"report": true`), beside its view: what became of each action
 * (`DID`, or a sentence), or `waiting` while the list is held for the person's hand.
 */
export interface ViewAnswer {
  request: number
  did?: string[]
  waiting?: HandSaid
}

/** A refusal with a message for whoever sent the actions. */
export class UiActionError extends Error {
  /** Position of the action in the list. */
  readonly index: number

  constructor(index: number, message: string) {
    super(message)
    this.name = 'UiActionError'
    this.index = index
  }
}

function normal(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase()
}

/** The most letters of a name that a view command looks up, as it is written: twice the longest label that a file holds. */
export const LONGEST_NAME = 2 * LIMITS.label

/** What a longer name is refused with, before it is compared with anything: its field and its length, and no letter of it. */
function nameTooLong(field: string, length: number): string {
  return `"${field}" is ${length} letters long: a name is ${LONGEST_NAME} at the most.`
}

function strings(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > MAX_IDS) return null
  return value.every((item) => typeof item === 'string' && item.trim() !== '') ? (value as string[]) : null
}

/** The diagram inside a shape that a document holds, by the id that the diagram bears; undefined where the document holds none of that id. */
export function subDiagramById(doc: ArchDocument, id: string): SubDiagram | undefined {
  return Object.values(doc.diagrams ?? {}).find((sub) => sub.id === id)
}

/** The diagram that a document holds under a key of its record: an own key of the record alone. */
function subDiagramAt(doc: ArchDocument, key: string): SubDiagram | undefined {
  return doc.diagrams && Object.hasOwn(doc.diagrams, key) ? doc.diagrams[key] : undefined
}

/** Whether the word `diagram` is the id of a sub-diagram that stands under that id in the record: `scopeOf` answers that id for it, and here it is found with no walk over the diagrams. */
const isKeyAndId = (doc: ArchDocument, diagram: string): boolean => diagram !== 'root' && diagram.length <= LONGEST_NAME && subDiagramAt(doc, diagram)?.id === diagram

/** The diagram of a document that actions are about: a sub-diagram by id or name, else the main diagram. */
function scopeOf(doc: ArchDocument, diagram: string | null | undefined, fail: (message: string) => never): { content: DiagramContent; where: string; id: ID | null } {
  if (diagram === undefined || diagram === null || diagram === 'root') return { content: doc, where: 'the diagram', id: null }
  if (diagram.length > LONGEST_NAME) return fail(nameTooLong('diagram', diagram.length))
  const subs = Object.values(doc.diagrams ?? {})
  const spelling = normal(diagram)
  const found = subDiagramById(doc, diagram) ?? subs.find((s) => normal(s.name) === spelling)
  if (!found) {
    return fail(
      `"diagram" ${show(diagram)} is not a sub-diagram of this document.` +
        (subs.length > 0 ? ` Sub-diagrams: ${subs.map((s) => `${show(s.name)} (${s.id})`).join(', ')}.` : ' It has no sub-diagrams.'),
    )
  }
  return { content: found, where: `sub-diagram ${show(found.name)} (${found.id})`, id: found.id }
}

/**
 * The sub-diagram a caller named (by id or by name), as its id; null for the main diagram ("root", or nothing).
 * @throws UiActionError when the document has no such sub-diagram
 */
export function diagramNamed(document: ArchDocument, diagram: string | null | undefined): ID | null {
  return scopeOf(flattenToRoot(document), diagram, (message) => {
    throw new UiActionError(0, message)
  }).id
}

/**
 * The shapes to open, one inside the other from the main diagram down, to get to a sub-diagram: empty for the
 * main diagram itself, null when no shape leads there. The shortest way when there are several.
 */
export function wayToDiagram(document: ArchDocument, diagram: ID | null): ID[] | null {
  if (diagram === null) return []
  const doc = flattenToRoot(document)
  const seen = new Set<ID>()
  let level: Array<{ nodes: Record<ID, NodeItem>; way: ID[] }> = [{ nodes: doc.nodes, way: [] }]
  while (level.length > 0) {
    const next: typeof level = []
    for (const { nodes, way } of level) {
      for (const node of Object.values(nodes)) {
        const inner = node.explodesTo
        const inside = inner === undefined || seen.has(inner) ? undefined : subDiagramAt(doc, inner)
        if (inner === undefined || !inside) continue
        if (inner === diagram) return [...way, node.id]
        seen.add(inner)
        next.push({ nodes: inside.nodes, way: [...way, node.id] })
      }
    }
    level = next
  }
  return null
}

/** The shapes of one diagram by their label as written, and by their label whatever the case and the spacing. */
type LabelTables = Record<'written' | 'spelled', Map<string, NodeItem[]>>
type Layers = DiagramContent['layers']

/**
 * The tables of names that the reader of view commands makes of a document as it is asked for them: of each
 * diagram by the record of its shapes, of each list of layers by the list.
 */
export interface NameTables {
  labels: Map<Record<ID, NodeItem>, LabelTables>
  layers: Map<Layers, Map<string, Layers[number]>>
}

/** Tables with nothing in them yet: for a caller that reads several lists of actions against one document and changes nothing of it between them (`ResolveOptions.tables`). */
export function nameTables(): NameTables {
  return { labels: new Map(), layers: new Map() }
}

export interface ResolveOptions {
  /**
   * The diagram the tab has on its stage, which is the one the ids must belong to: a sub-diagram id or name.
   * Default: the main diagram.
   */
  diagram?: string | null
  /**
   * For a caller that reads list after list and follows the stage through them, in place of `diagram`: the
   * holder of the way, which is the diagrams gone into from the main one down to the one on the stage, in the
   * order in which they were gone into, each by its id or its name (empty: the main diagram is on the stage).
   * Where the list is read to its end, the holder then bears the way at the end of the list, by ids. Along a
   * way a "closeDiagram" leads to the diagram that the way came from; a shape of another diagram that is named
   * to be brought into view leaves the way that a tab walks to it (`wayToDiagram`); a diagram of the way that
   * the document does not hold is refused as the word `diagram` is, and so is an "openDiagram" into the diagram
   * on the stage or into one of the way: the stage does not go into a diagram that is open.
   */
  along?: { way: readonly string[] }
  /**
   * The scenario the tab has in hand, by its id (what the tab last reported, `ViewState.scenario`): the one a
   * what-if is looked for in, and whose load is asked for, when the actions name no scenario themselves.
   * Default: the document's first scenario, which is what a tab has in hand before a person chooses another.
   */
  scenario?: string | null
  /**
   * The tables of names of the calls before this one, where the document has not changed since: this call
   * asks them and adds to them. Default: tables for this call alone, since the document may change before the next.
   */
  tables?: NameTables
}

/**
 * `follow` as it was written, read (12.3): one of the four words, `'first'` as the lead by the name it had
 * before, or the number of a piece of work, 1 the first to enter (a number written as text is read as one).
 * Undefined for anything else.
 */
export function readFollow(value: unknown): UiFollow | undefined {
  if (value === 'first') return 'lead'
  const word = FOLLOW_ORDERS.find((id) => id === value)
  if (word) return word
  const number = typeof value === 'string' && /^\d{1,9}$/.test(value.trim()) ? Number(value.trim()) : value
  return typeof number === 'number' && Number.isInteger(number) && number >= 1 && number <= 1_000_000_000 ? number : undefined
}

/** Failures first (11.3): failed, then still open, then done, then dropped. */
const FATE_RANK: Record<CaseSummary['fate'], number> = { failed: 0, open: 1, done: 2, dropped: 3 }

/**
 * The piece of work a `follow` names, among those of a run (`RunReader.cases()`): the one the reader marks as
 * the lead; the one with that number in the order of entering; or the first of the list of all work in that
 * order, as Observe lists it (11.3). Slowest: by how long it took, from entering to its end, or to `end`, the
 * end of the record, while it is still open. Costliest: by what it cost. Failed: failures first (failed, then
 * still open, then done, then dropped), the longest first within each. Pieces of work that are equal keep the
 * order of entering. Undefined when the run has no such piece of work (a tour has no lead).
 */
export function workToFollow(cases: readonly CaseSummary[], follow: UiFollow, end: Seconds): CaseSummary | undefined {
  if (follow === 'lead') return cases.find((one) => one.lead)
  if (typeof follow === 'number') return cases.find((one) => one.number === follow)
  const took = (one: CaseSummary): Seconds => Math.max(0, (one.ended ?? end) - one.born)
  const before =
    follow === 'slowest'
      ? (a: CaseSummary, b: CaseSummary): number => took(b) - took(a) || a.number - b.number
      : follow === 'costliest'
        ? (a: CaseSummary, b: CaseSummary): number => b.cost - a.cost || a.number - b.number
        : (a: CaseSummary, b: CaseSummary): number => FATE_RANK[a.fate] - FATE_RANK[b.fate] || took(b) - took(a) || a.number - b.number
  let first: CaseSummary | undefined
  for (const one of cases) if (first === undefined || before(one, first) < 0) first = one
  return first
}

/** A `view` that carries one switch and nothing beside it, read: the action, or the sentence that says what its word takes. */
function switchRead(raw: Record<string, unknown>): Extract<UiAction, { type: 'view' }> | string {
  if (raw.theme !== undefined) {
    const theme = THEME_WORDS.find((word) => word === raw.theme)
    return theme === undefined ? `"theme" must be "dark" or "light", not ${show(raw.theme)}.` : { type: 'view', theme }
  }
  if (raw.waits !== undefined) return typeof raw.waits === 'boolean' ? { type: 'view', waits: raw.waits } : `"waits" must be true (the ${SIGNS_FOR_WAITING} are drawn) or false (they are hidden), not ${show(raw.waits)}.`
  if (raw.spotlight !== undefined) return typeof raw.spotlight === 'boolean' ? { type: 'view', spotlight: raw.spotlight } : `"spotlight" must be true (the spotlight while presenting is on) or false (it is off), not ${show(raw.spotlight)}.`
  return typeof raw.moving === 'boolean' ? { type: 'view', moving: raw.moving } : `"moving" must be true (the page lets dashes and glows move) or false (the page holds them still), not ${show(raw.moving)}.`
}

/** What a going into a diagram that is on the stage, or that the way to the stage went through, is refused with. Fixed words: no letter of a list is in them. */
const OPEN_ALREADY = 'the diagram inside this shape is open already: the stage shows it or came through it, and a diagram is not gone into twice.'

/** The diagrams that the shapes of a way open, one inside the other from the main diagram down (`wayToDiagram`). */
function diagramsOpenedBy(doc: ArchDocument, shapes: readonly ID[]): ID[] {
  const opened: ID[] = []
  let nodes = doc.nodes
  for (const shape of shapes) {
    const inner = nodes[shape].explodesTo!
    opened.push(inner)
    nodes = doc.diagrams![inner].nodes
  }
  return opened
}

/**
 * Checks a list of actions against a document and returns them ready to send to a tab: every shape is named
 * by its id (a label is accepted and looked up, as in an operation), every layer by its id, and a scenario and
 * a what-if by theirs. What names something that is not there is refused with what is there, before anything
 * is sent: nothing of the list is applied then.
 *
 * @throws UiActionError saying which action, which field and what would have been accepted
 */
export function resolveUiActions(document: ArchDocument, input: unknown, options: ResolveOptions = {}): UiAction[] {
  const list: unknown[] = Array.isArray(input) ? input : [input]
  if (list.length === 0) throw new UiActionError(0, 'Send at least one action, like { "type": "showOnly", "shapes": ["n1", "n2"] }.')
  if (list.length > MAX_UI_ACTIONS) throw new UiActionError(0, `${list.length} actions is more than one request may hold (${MAX_UI_ACTIONS}).`)
  const doc = flattenToRoot(document)
  // The diagram on the stage changes as the list goes: an action after "openDiagram" is about the diagram
  // that was opened, one after "closeDiagram" about the diagram it was opened from.
  const { along } = options
  let current: string | null = along ? (along.way.at(-1) ?? null) : (options.diagram ?? null)
  /** With a way handed: the inner diagrams gone through to the one on the stage, from the main one down. A "closeDiagram" leads to the last of them, or to the main diagram where there is none. */
  let above: string[] | undefined = along?.way.slice(0, -1)
  const parentOf = (id: ID): ID | null => {
    if (Object.values(doc.nodes).some((n) => n.explodesTo === id)) return null
    return Object.values(doc.diagrams ?? {}).find((s) => s.id !== id && Object.values(s.nodes).some((n) => n.explodesTo === id))?.id ?? null
  }
  // So does the scenario in hand: a what-if and a load after a "factory" action that names a scenario are that scenario's.
  const everyScenario = scenariosOf(doc)
  const reported = typeof options.scenario === 'string' ? scenarioIdFromOutside(options.scenario) : null
  let inHand: Scenario | undefined = everyScenario.find((s) => s.id === reported) ?? everyScenario[0]
  let orbitSteps = 0
  let cameraFlights = 0
  /** Every diagram of the document with its shapes, the main one first: where `pick` looks for a shape that is not on the stage. */
  const everyDiagram: Array<{ id: ID | null; where: string; nodes: Record<ID, NodeItem> }> = [
    { id: null, where: 'the main diagram', nodes: doc.nodes },
    ...Object.values(doc.diagrams ?? {}).map((s) => ({ id: s.id as ID | null, where: `sub-diagram ${show(s.name)} (${s.id})`, nodes: s.nodes })),
  ]
  /** The tables of each diagram that a shape was named of by its label, and of each list of layers that a layer was named of by its name: for this call alone, unless the caller hands its own. */
  const { labels: labelTables, layers: layerTables } = options.tables ?? nameTables()
  /** The shapes of one diagram by their label as written, and by their label whatever the case and the spacing (none for a label of blanks alone), each list in the order of the diagram. Every label is read once. */
  const labelsOf = (nodes: Record<ID, NodeItem>): LabelTables => {
    const made = labelTables.get(nodes)
    if (made) return made
    const tables: LabelTables = { written: new Map(), spelled: new Map() }
    const bears = (table: Map<string, NodeItem[]>, key: string, node: NodeItem): void => {
      const bearers = table.get(key)
      if (bearers) bearers.push(node)
      else table.set(key, [node])
    }
    for (const node of Object.values(nodes)) {
      const { label } = node
      bears(tables.written, label, node)
      const spelling = normal(label)
      if (spelling !== '') bears(tables.spelled, spelling, node)
    }
    labelTables.set(nodes, tables)
    return tables
  }
  /** The shapes of one diagram that a reference names: the one with that id, else those with that label as written, else whatever the case and the spacing. */
  const shapesNamed = (nodes: Record<ID, NodeItem>, reference: string): NodeItem[] => {
    if (Object.hasOwn(nodes, reference)) return [nodes[reference]]
    const { written, spelled } = labelsOf(nodes)
    return written.get(reference) ?? spelled.get(normal(reference)) ?? []
  }
  /** The first layer of a list for each name, whatever the case and the spacing. Every name is read once. */
  const layersSpelled = (layers: Layers): Map<string, Layers[number]> => {
    const made = layerTables.get(layers)
    if (made) return made
    const spelled = new Map<string, Layers[number]>()
    for (const layer of layers) {
      const spelling = normal(layer.name)
      if (!spelled.has(spelling)) spelled.set(spelling, layer)
    }
    layerTables.set(layers, spelled)
    return spelled
  }

  const actions = list.map((raw, index): UiAction => {
    const type = isRecord(raw) && typeof raw.type === 'string' ? raw.type : ''
    const fail = (message: string): never => {
      throw new UiActionError(index, `actions[${index}]${type ? ` (${type})` : ''}: ${message}`)
    }
    if (!isRecord(raw)) return fail(`an action is an object like { "type": "select", "shapes": ["n1"] }, not ${show(raw)}.`)
    if (!(UI_ACTION_TYPES as readonly string[]).includes(type)) {
      return fail(`${type ? `there is no action called "${type}".` : 'the "type" field is missing.'} Actions: ${UI_ACTION_TYPES.join(', ')}.`)
    }
    // A way that was handed is read as the word "diagram" is, before the first action: each diagram of it is one of the document, said by its id from here on.
    // One that is its own key of the record is looked up by that key: a deep way then costs a look at each of its diagrams, not a walk over all of them.
    if (index === 0 && above) above = above.flatMap((diagram) => (isKeyAndId(doc, diagram) ? diagram : (scopeOf(doc, diagram, fail).id ?? [])))
    const { content, where, id: scopeId } = scopeOf(doc, current, fail)
    current = scopeId
    const known = (allowed: readonly string[]): void => {
      const extra = Object.keys(raw).find((key) => key !== 'type' && !allowed.includes(key))
      if (extra !== undefined) fail(`unknown field ${show(extra)}. Fields here: ${allowed.map((key) => `"${key}"`).join(', ') || 'none'}.`)
    }
    /** The word of a field, which is one of its list. */
    const oneOf = <T extends string>(field: string, list: readonly T[]): T =>
      list.find((word) => word === raw[field]) ?? fail(`"${field}" must be one of ${list.map((word) => `"${word}"`).join(', ')}, not ${show(raw[field])}.`)
    /** `evenPresenting` as it was written: true is passed on, false is the same as leaving it out. */
    const even = (): EvenPresenting => {
      if (raw.evenPresenting !== undefined && typeof raw.evenPresenting !== 'boolean') fail(`"evenPresenting" must be true (do it although the person is presenting) or false, not ${show(raw.evenPresenting)}.`)
      return raw.evenPresenting === true ? { evenPresenting: true } : {}
    }
    /** Refuses a name that is longer than a name may be. */
    const short = (name: string, field: string): void => {
      if (name.length > LONGEST_NAME) fail(nameTooLong(field, name.length))
    }
    /** The names of a list, where none is longer than a name may be: asked of the whole list before its first name is looked up. */
    const allShort = (names: string[], field: string): string[] => {
      names.forEach((name, at) => short(name, `${field}[${at}]`))
      return names
    }
    /** `listed`: when nothing there is close to what was written, the refusal says what is there (the first dozen). */
    const shape = (reference: string, field: string, listed = false): NodeItem => {
      const found = shapesNamed(content.nodes, reference)
      if (found.length === 1) return found[0]
      if (found.length > 1) return fail(`"${field}" ${show(reference)} is ambiguous: ${found.length} shapes in ${where} have that label (${found.map((n) => n.id).join(', ')}). Use the id.`)
      const nodes = Object.values(content.nodes)
      const near = closest(reference, nodes.flatMap((n) => (n.label.trim() ? [n.label.trim(), n.id] : [n.id])))
      const spelling = normal(reference)
      const elsewhere = [{ id: null as ID | null, nodes: doc.nodes }, ...Object.values(doc.diagrams ?? {}).map((s) => ({ id: s.id as ID | null, nodes: s.nodes }))].find(
        (other) => other.nodes !== content.nodes && (Object.hasOwn(other.nodes, reference) || Object.values(other.nodes).some((n) => normal(n.label) === spelling)),
      )
      const there = listed && near.length === 0 && nodes.length > 0 ? ` Shapes there: ${named(nodes.map((n) => (n.label.trim() ? show(n.label.replace(/\s+/g, ' ').trim()) : n.id)))}.` : ''
      return fail(
        `"${field}" ${show(reference)} is not the id or the label of a shape in ${where}.` +
          (near.length > 0 ? ` Did you mean ${near.map((n) => show(n)).join(' or ')}?` : '') +
          there +
          (elsewhere ? ` There is one in ${elsewhere.id ? `sub-diagram ${elsewhere.id}: open it first (openDiagram), or name it with "diagram"` : 'the main diagram: close the inner diagram first (closeDiagram)'}.` : ''),
      )
    }
    /**
     * A shape that an action brings into view, by what is written on it or by its id, as its id: one of the
     * stage, else the one shape of another diagram of the document that a shape leads to. The tab goes to that
     * diagram, so the actions after this one are about it.
     */
    const shapeAnywhere = (reference: string, field: string): ID => {
      const here = shapesNamed(content.nodes, reference)
      if (here.length === 1) return here[0].id
      if (here.length > 1) return fail(`"${field}" ${show(reference)} is ambiguous: ${here.length} shapes in ${where} have that label (${here.map((n) => n.id).join(', ')}). Use the id.`)
      const elsewhere = everyDiagram.filter((other) => other.nodes !== content.nodes).flatMap((other) => shapesNamed(other.nodes, reference).map((node) => ({ other, node })))
      const places = elsewhere.map(({ other, node }) => `${node.id} in ${other.where}`).join(', ')
      // With nothing of that name anywhere, the usual sentence, and what is on the stage when nothing is close.
      if (elsewhere.length === 0) return shape(reference, field, true).id
      if (elsewhere.length > 1) return fail(`"${field}" ${show(reference)} is not on the stage (${where}), and ${elsewhere.length} shapes of other diagrams have that label: ${places}. Use the id of the one you mean.`)
      const [{ other, node }] = elsewhere
      const shapesDown = wayToDiagram(doc, other.id)
      if (shapesDown === null) return fail(`"${field}" ${show(reference)} is ${places}, and no shape opens that sub-diagram, so it cannot be brought into view.`)
      // The tab finds the shape by its id, on its stage first: an id that names another shape there would be taken instead.
      if (Object.hasOwn(content.nodes, node.id)) return fail(`"${field}" ${show(reference)} is ${places}, but ${where} has another shape with the id ${node.id}. Open its diagram first (openDiagram), then ${field === 'pick' ? 'pick' : 'name'} it.`)
      current = other.id
      if (above) above = diagramsOpenedBy(doc, shapesDown).slice(0, -1)
      return node.id
    }
    const shapes = (value: unknown, field: string): ID[] => {
      const written = strings(value)
      if (!written) return fail(`"${field}" must be a list of shape ids or labels, not ${show(value)}.`)
      return [...new Set(allShort(written, field).map((reference, i) => shape(reference, `${field}[${i}]`).id))]
    }
    /** The shapes of the diagram on the stage that the rule in "where" matches, as ids: at least one, and no more than a list may name. */
    const matching = (rule: unknown): ID[] => {
      if (raw.shapes !== undefined) return fail(`give "shapes" or "where", not both: "shapes" names the shapes one by one, "where" is a rule such as ${RULE_LIKE}.`)
      if (!isRecord(rule)) return fail(`"where" must be a rule such as ${RULE_LIKE}, not ${show(rule)}.`)
      const other = Object.keys(rule).find((key) => !(SHOW_ONLY_FIELDS as readonly string[]).includes(key))
      if (other !== undefined) return fail(`${show(`where.${other}`)} is not a field of this rule. It takes ${SHAPE_IS_SAID}; name any other shape in "shapes".`)
      const filter = readShapeFilter(new Fields(rule, fail, 'where.'), fail, 'where.', 0, { takesNot: false })
      if (Object.keys(filter).length === 0) return fail(`"where" is empty: give at least one of ${SHAPE_IS_SAID}. A rule with no field would show everything: that is { "type": "showAll" }.`)
      const nodes = Object.values(content.nodes)
      if (filter.state !== undefined) {
        // Each state of the diagram once, as its first shape writes it, under the key that a rule compares a state by.
        const there = new Map<string, string>()
        for (const { state } of nodes) if (state !== undefined && !there.has(nameKey(state))) there.set(nameKey(state), state)
        const unknown = [filter.state].flat().find((word) => !there.has(nameKey(word)))
        if (unknown !== undefined) {
          const states = [...there.values()]
          const near = closest(unknown, states)
          return fail(
            `"where.state" ${show(unknown)} is not the state of a shape in ${where}.` +
              (near.length > 0 ? ` Did you mean ${near.map((state) => show(state)).join(' or ')}?` : '') +
              (states.length > 0 ? ` States there: ${named(states.map((state) => show(state)))}.` : ' No shape there has a state.'),
          )
        }
      }
      const ids = nodes.filter(shapeTest(content, filter)).map((node) => node.id)
      if (ids.length === 0) return fail(`the rule matched no shape in ${where}, so the view was left as it is. Read the outline for the concepts and kinds that are there.`)
      if (ids.length > MAX_IDS) return fail(`the rule matched ${ids.length} shapes, and one action shows ${MAX_IDS} at most. Narrow the rule: add a field, or name a concept.`)
      return ids
    }
    /** The layer that a reference names, by id or by name, as its id. */
    const layerNamed = (reference: string, field: string): ID => {
      const layer = content.layers.find((l) => l.id === reference) ?? layersSpelled(content.layers).get(normal(reference))
      if (!layer) return fail(`"${field}": ${show(reference)} is not the id or the name of a layer in ${where}. Layers there, top first: ${[...content.layers].reverse().map((l) => `${show(l.name)} (${l.id})`).join(', ')}.`)
      return layer.id
    }
    /** The ids, top first, of the layers that bear a reference as their name; none where a layer has it as its id. */
    const layersBearing = (reference: string): ID[] => {
      if (content.layers.some((l) => l.id === reference)) return []
      const spelling = normal(reference)
      return content.layers.filter((l) => normal(l.name) === spelling).map((l) => l.id).reverse()
    }
    /** The one layer that a field names, by id or by name, as its id: a name that several layers bear is refused with their ids. `needs` is what is said of what names none. */
    const oneLayerNamed = (value: unknown, field: string, needs: string): ID => {
      if (typeof value !== 'string' || value.trim() === '') return fail(`${needs}, not ${show(value)}.`)
      short(value, field)
      const bear = layersBearing(value)
      if (bear.length > 1) return fail(`"${field}" ${show(value)} is ambiguous: ${bear.length} layers in ${where} have that name (top first: ${showSome(bear, showBare, MOST_TWINS_SHOWN)}). Use the id of the layer that is meant.`)
      return layerNamed(value, field)
    }
    /** The layers a list names, by id or by name, as ids; `empty` says what a list with nothing in it does. */
    const layersNamed = (value: unknown, field: string, empty: string): ID[] => {
      const written = strings(value)
      if (!written) return fail(`"${field}" must be a list of layer names or ids (${empty}), not ${show(value)}.`)
      return [...new Set(allShort(written, field).map((reference) => layerNamed(reference, field)))]
    }

    switch (type) {
      case 'select': {
        known(['shapes', 'connectors', 'loops', 'evenPresenting'])
        const connectors = raw.connectors === undefined ? [] : strings(raw.connectors)
        if (!connectors) return fail(`"connectors" must be a list of connector ids, not ${show(raw.connectors)}.`)
        const missing = connectors.find((id) => !Object.hasOwn(content.edges, id))
        if (missing !== undefined) return fail(`"connectors": ${show(missing)} is not the id of a connector in ${where}.`)
        const selected = raw.shapes === undefined ? [] : shapes(raw.shapes, 'shapes')
        const { loops: written } = raw
        const loops = written === undefined ? [] : strings(written)
        if (!loops) return fail(noLoopsList(show(written)))
        if (loops.length === 0) return { type: 'select', shapes: selected, connectors, ...even() }
        if (loops.length > 1 || selected.length + connectors.length > 0) return fail(LOOPS_TAKES_ONE)
        // Each diagram has its own loops: the one that is named is a loop of the diagram on the stage at this place of the list.
        const there = homeLoopsOf(content)
        const loop = there.find((one) => one.id === loops[0])
        if (!loop) {
          const shapeName = shapeSaidIn(content)
          const listed = there.slice(0, MOST_LOOPS_LISTED).map((one) => homeLoopListed(idSaid(one.id), shapeName(one.home), shapeName(one.end)))
          return fail(noHomeLoopCalled(show(loops[0]), where, named(listed, MOST_LOOPS_LISTED, there.length)))
        }
        return { type: 'select', shapes: [], connectors: [], loops: [loop.id], ...even() }
      }
      case 'showOnly': {
        known(['shapes', 'where', 'evenPresenting'])
        if (raw.where !== undefined) return { type: 'showOnly', shapes: matching(raw.where), ...even() }
        if (raw.shapes === undefined) return fail(`give "shapes" (a list of shape ids or labels) or "where" (a rule such as ${RULE_LIKE}). { "type": "showAll" } shows everything again.`)
        const ids = shapes(raw.shapes, 'shapes')
        if (ids.length === 0) return fail('"shapes" is empty: name the shapes to show, or use { "type": "showAll" } to show everything again.')
        return { type: 'showOnly', shapes: ids, ...even() }
      }
      case 'showAll':
        known([])
        return { type: 'showAll' }
      case 'focusLayers': {
        known(['layers', 'hide', 'show', 'cut', 'evenPresenting'])
        if (raw.cut !== undefined) {
          const beside = ['layers', 'hide', 'show'].find((field) => raw[field] !== undefined)
          if (beside) return fail(`"cut" stands alone in its action, so it was not taken beside "${beside}": send two actions in one list to do both.`)
          return { type: 'focusLayers', cut: raw.cut === null ? null : oneLayerNamed(raw.cut, 'cut', '"cut" needs the name of one layer, or its id, or null to take the cut away'), ...even() }
        }
        const hide = raw.hide === undefined ? undefined : layersNamed(raw.hide, 'hide', 'an empty list ends the hiding')
        const back = raw.show === undefined ? undefined : layersNamed(raw.show, 'show', 'name the layers to bring back')
        if (back?.length === 0) return fail('"show" is empty: name the layers to bring back, or use { "type": "showAll" } to bring every layer back.')
        const both = content.layers.find((layer) => hide?.includes(layer.id) && back?.includes(layer.id))
        if (both) return fail(`"hide" and "show" both name the layer ${show(both.name)}: one action hides a layer or brings it back, not both.`)
        // `layers` alone is the action as it was; with `hide` or `show` it may be left out: the focus is then left as it is.
        const focus = raw.layers === undefined && (hide || back) ? {} : { layers: layersNamed(raw.layers, 'layers', 'an empty list turns focus off') }
        return { type: 'focusLayers', ...focus, ...(hide ? { hide } : {}), ...(back ? { show: back } : {}), ...even() }
      }
      case 'raiseLayer': {
        known(['do', 'layer', 'evenPresenting'])
        const verb = oneOf('do', RAISE_VERBS)
        const { layer } = raw
        if (verb === 'putAllBack') {
          if (layer !== undefined) return fail(`"layer" goes with "raise" and "letDown": "putAllBack" puts every layer back and names none, so ${show(layer)} was not taken.`)
          return { type: 'raiseLayer', do: verb, ...even() }
        }
        if (Array.isArray(layer)) return fail(`"layer" is one layer by its name or its id, not a list: the ${layer.length} of it were not taken. Send one action for each layer.`)
        return { type: 'raiseLayer', do: verb, layer: oneLayerNamed(layer, 'layer', `"${verb}" needs "layer": the name of one layer, or its id`), ...even() }
      }
      case 'view': {
        known(['mode', 'preset', 'fit', 'layers', 'keepZoom', 'saved', 'pose', 'zoom', 'pan', 'orbit', 'projection', 'phase', ...SWITCH_WORDS, 'evenPresenting'])
        if (asksSwitch(raw)) {
          if (Object.keys(raw).length !== 2) return fail(SWITCH_ALONE_IN_ACTION)
          const turned = switchRead(raw)
          if (typeof turned === 'string') return fail(turned)
          return list.length > 1 ? fail(SWITCH_STANDS_ALONE) : turned
        }
        const action: Extract<UiAction, { type: 'view' }> = { type: 'view' }
        if (raw.mode !== undefined) {
          if (raw.mode !== '2d' && raw.mode !== '3d') return fail(`"mode" must be "2d" (flat, from above) or "3d", not ${show(raw.mode)}.`)
          action.mode = raw.mode
        }
        if (raw.preset !== undefined) {
          if (raw.preset !== 'top' && raw.preset !== 'front' && raw.preset !== 'side' && raw.preset !== 'iso') return fail(`"preset" must be "iso", "top", "front" or "side", not ${show(raw.preset)}.`)
          action.preset = raw.preset
        }
        if (raw.fit !== undefined) {
          if (raw.fit === 'all' || raw.fit === 'selection') action.fit = raw.fit
          else if (Array.isArray(raw.fit) && raw.fit.length > 0) action.fit = shapes(raw.fit, 'fit')
          else return fail(`"fit" must be "all", "selection" or a list of shapes to frame, not ${show(raw.fit)}.`)
        }
        if (raw.layers !== undefined) {
          action.layers = layersNamed(raw.layers, 'layers', 'the shapes of those layers are framed')
          if (action.layers.length === 0) return fail('"layers" is empty: name the layers whose shapes to frame, or use "fit": "all".')
          if (action.fit === 'all' || action.fit === 'selection') return fail(`"layers" frames the shapes of those layers: give it alone or with a list of shapes in "fit", not with "fit": "${action.fit}".`)
        }
        if (raw.keepZoom !== undefined) {
          if (typeof raw.keepZoom !== 'boolean') return fail(`"keepZoom" must be true (the least move that brings what is framed into the window, at the zoom the person has) or false, not ${show(raw.keepZoom)}.`)
          if (raw.keepZoom && !Array.isArray(action.fit) && action.layers === undefined) return fail('"keepZoom" needs what to bring into the window: a list of shapes in "fit", or "layers".')
          if (raw.keepZoom && raw.zoom !== undefined) return fail('give either "keepZoom" (the zoom stays as it is) or "zoom", not both.')
          if (raw.keepZoom) action.keepZoom = true
        }
        // Read before "saved", whose sentence counts what was read before it: a saved view takes neither.
        if (raw.orbit !== undefined) {
          const orbit = PAN_WAYS.find((way) => way === raw.orbit)
          if (!orbit) return fail(orbitNoneSaid(raw.orbit))
          if (++orbitSteps > MAX_ORBIT_STEPS) return fail(`"orbit" is one step round, and one request holds ${MAX_ORBIT_STEPS} of them at the most: for a far turn send a viewpoint ("preset": "iso", "top", "front" or "side") or a saved view ("saved").`)
          action.orbit = orbit
        }
        if (raw.projection !== undefined) {
          const projection = PROJECTIONS.find((one) => one === raw.projection)
          if (!projection) return fail(projectionNoneSaid(raw.projection))
          action.projection = projection
        }
        const of3d = OF_3D_VIEW.find((word) => action[word] !== undefined)
        if (of3d && action.mode === '2d') return fail(`"${of3d}" is of the 3D view: send "mode": "3d" with it, not "2d".`)
        if (fliesCamera(raw) && ++cameraFlights > MAX_CAMERA_FLIGHTS) return fail(TOO_MANY_CAMERA_FLIGHTS)
        if (raw.saved !== undefined) {
          const written = raw.saved
          if (typeof written === 'string') short(written, 'saved')
          const spelling = typeof written === 'string' ? normal(written) : undefined
          const view = spelling === undefined ? undefined : (content.views.find((one) => one.id === written) ?? content.views.find((one) => normal(one.name) === spelling))
          if (!view) return fail(`"saved": ${show(written)} is not the name or the id of a saved view in ${where}. ${content.views.length > 0 ? `Saved views there: ${content.views.map((one) => `${show(one.name)} (${one.id})`).join(', ')}.` : 'It has no saved views: the operation saveView makes one.'}`)
          if (Object.keys(action).length > 1) return fail('"saved" goes to a saved view as it was saved, in its own 2D or 3D view: give it alone, or with "zoom" or "pan".')
          action.saved = view.id
        }
        if (raw.pose !== undefined) {
          if (Object.keys(raw).some((key) => !BESIDE_A_POSE.includes(key))) return fail('"pose" is the whole camera: give it alone, or with "phase".')
          const pose = poseAsked(raw.pose)
          if (typeof pose === 'string') return fail(pose)
          action.pose = pose
        }
        if (raw.zoom !== undefined) {
          const { least, most } = ZOOM_PERCENT
          if (raw.zoom === 'in' || raw.zoom === 'out') action.zoom = raw.zoom
          else if (typeof raw.zoom === 'number' && raw.zoom >= least && raw.zoom <= most) action.zoom = raw.zoom
          else return fail(`"zoom" must be "in" or "out" (one step, as the person's key) or a percent from ${least} to ${most} (what the status bar shows), not ${show(raw.zoom)}.`)
        }
        if (raw.pan !== undefined) {
          const pan = PAN_WAYS.find((way) => way === raw.pan)
          if (!pan) return fail(`"pan" (one step sideways, as the person's arrow key) must be one of ${WAYS_SAID}, not ${show(raw.pan)}.`)
          action.pan = pan
        }
        if (raw.phase !== undefined) {
          if (raw.phase !== null && (typeof raw.phase !== 'string' || raw.phase.trim() === '')) return fail(`"phase" must be the id or the name of a phase, or null for every phase, not ${show(raw.phase)}.`)
          if (raw.phase !== null) short(raw.phase, 'phase')
          action.phase = raw.phase === null ? null : phaseAsked(doc, raw.phase, fail)
        }
        if (Object.keys(action).length === 1) return fail('give at least one of "mode", "preset", "fit", "layers", "saved", "pose", "zoom", "pan", "orbit", "projection" and "phase".')
        return { ...action, ...even() }
      }
      case 'openDiagram': {
        known(['shape', 'tab', 'evenPresenting'])
        if (raw.tab !== undefined && raw.tab !== true) return fail(`"tab" must be true (the diagram inside also gets a tab of its own on the strip of open diagrams, on one page) or left out, not ${show(raw.tab)}.`)
        if (raw.tab === true && raw.evenPresenting !== undefined) return fail('"tab" and "evenPresenting" do not go together: a tab is given on one page, which is no part of a talk.')
        if (typeof raw.shape !== 'string' || raw.shape.trim() === '') return fail(`"shape" must be the id or the label of a shape that has a sub-diagram, not ${show(raw.shape)}.`)
        // A sub-diagram may be named instead: any shape on the stage that opens it will do.
        short(raw.shape, 'shape')
        const spelling = normal(raw.shape)
        const opener = Object.values(content.nodes).find((n) => n.explodesTo !== undefined && (n.explodesTo === raw.shape || normal(subDiagramAt(doc, n.explodesTo)?.name ?? '') === spelling))
        const node = Object.hasOwn(content.nodes, raw.shape) || !opener ? shape(raw.shape, 'shape') : opener
        if (!node.explodesTo || !subDiagramAt(doc, node.explodesTo)) {
          return fail(`${node.id} ${show(node.label)} has no sub-diagram to open. Give it one with the operation { "op": "createSubDiagram", "shape": "${node.id}" }.`)
        }
        // A caller that follows the stage is told what the stage would not do: it does not go into a diagram that is open.
        if (above && (node.explodesTo === current || above.includes(node.explodesTo))) return fail(OPEN_ALREADY)
        if (above && current !== null) above.push(current)
        current = node.explodesTo
        return { type: 'openDiagram', shape: node.id, ...(raw.tab === true ? { tab: true } : {}), ...even() }
      }
      case 'closeDiagram':
        known(['evenPresenting'])
        if (current === null) return fail('no inner diagram is open: the main diagram is on the stage.')
        current = above ? (above.pop() ?? null) : parentOf(current)
        return { type: 'closeDiagram', ...even() }
      case 'openDrawing': {
        known(['drawing'])
        if (typeof raw.drawing !== 'string' || raw.drawing.trim() === '') return fail(`"drawing" must be the id of a diagram of the workspace (list_diagrams and GET /api/diagrams name them), not ${show(raw.drawing)}.`)
        if (raw.drawing.length > LONGEST_FOUND_ID) return fail(`"drawing" is ${raw.drawing.length} letters long: the id of a diagram is ${LONGEST_FOUND_ID} at the most.`)
        if (index < list.length - 1) return fail('another diagram comes to the stage, and an action after it would be about that one: send "openDrawing" last in its list.')
        return { type: 'openDrawing', drawing: raw.drawing }
      }
      case 'open': {
        known(['what', 'at'])
        const what = oneOf('what', WINDOW_WORDS)
        if (list.length > 1) return fail(OPEN_STANDS_ALONE)
        if (raw.at === undefined) return { type: 'open', what }
        if (what === 'settings') {
          const place = SETTINGS_PLACES.find((one) => one === raw.at)
          return place === undefined ? fail(`"at" must be a place of Settings: ${SETTINGS_PLACES.map((one) => `"${one}"`).join(', ')}, not ${show(raw.at)}.`) : { type: 'open', what, at: place }
        }
        if (what !== 'tutorials') return fail(`"at" goes with "settings" and "tutorials" alone: leave it out beside "${what}".`)
        if (typeof raw.at !== 'string' || !TUTORIAL_ID.test(raw.at)) return fail(`"at" must be the id of a tutorial (letters alone, ${LONGEST_TUTORIAL_ID} at the most), not ${show(raw.at)}.`)
        return { type: 'open', what, at: raw.at }
      }
      case 'factory': {
        // `overlay` is the lens by the name it had before (12.3): what was written against the tools as built still reads.
        known(['mode', 'view', 'scenario', 'part', 'whatIf', 'lens', 'overlay', 'present', 'slide'])
        const action: Extract<UiAction, { type: 'factory' }> = { type: 'factory' }
        if (raw.mode !== undefined) {
          if (raw.mode !== 'factory' && raw.mode !== 'basic') return fail(`"mode" must be "factory" (the AI factory interface) or "basic", not ${show(raw.mode)}.`)
          action.mode = raw.mode
        }
        if (raw.view !== undefined) {
          const view = FACTORY_VIEW_IDS.find((id) => id === raw.view) ?? (isAddedViewId(raw.view) ? raw.view : undefined)
          if (!view) return fail(`"view" must be one of ${FACTORY_VIEW_IDS.map((id) => `"${id}"`).join(', ')}, not ${show(raw.view)}.`)
          action.view = view
        }
        if (raw.scenario !== undefined) {
          if (typeof raw.scenario !== 'string' || raw.scenario.trim() === '') return fail(`"scenario" must be the id or the name of a scenario, not ${show(raw.scenario)}.`)
          short(raw.scenario, 'scenario')
          const all = everyScenario
          const wanted = normal(raw.scenario)
          // "builtin:one" was a built-in scenario for a while: its id is read as "builtin:day".
          const id = scenarioIdFromOutside(raw.scenario)
          const found =
            all.find((s) => s.id === id) ??
            all.find((s) => normal(s.name) === wanted) ??
            // And its name, "One piece of work", where no scenario of the document is called so (as `scenarioNamed` of factory.ts reads it for a run).
            (wanted === 'one piece of work' ? all.find((s) => s.id === scenarioIdFromOutside('builtin:one')) : undefined)
          if (!found) {
            const near = closest(raw.scenario, all.flatMap((s) => [s.name, s.id]))
            return fail(
              `"scenario" ${show(raw.scenario)} is not the id or the name of a scenario of this diagram.` +
                (near.length > 0 ? ` Did you mean ${near.map((n) => show(n)).join(' or ')}?` : '') +
                ` Scenarios: ${all.map((s) => `${show(s.name)} (${s.id})`).join(', ')}.`,
            )
          }
          action.scenario = found.id
          inHand = found
        }
        // The part and the what-if are of the scenario in hand: the one this action names, else the one the tab has.
        const scenario = inHand
        const ofScenario = scenario ? `the scenario ${show(scenario.name)} (${scenario.id})` : 'the scenario in hand'
        if (raw.part !== undefined) {
          if (raw.part !== 'lead' && raw.part !== 'load') return fail(`"part" must be "lead" (the scenario's first piece of work, alone) or "load" (everything the scenario sends), not ${show(raw.part)}.`)
          if (raw.part === 'load' && scenario && !hasLoad(scenario)) {
            // A tour tells the drawing and has no lead either (2.3): it sends nothing until it is given a stream.
            const sends = isTour(scenario) ? 'it is a tour, which tells the drawing and sends no work, so there is no load to put on the stage' : 'it sends one piece of work, so only its lead can be on the stage'
            return fail(
              `"part": ${ofScenario} has no load: ${sends}. ` +
                `Give it a load first, with the operation { "op": "setScenario", "scenario": "${scenario.id}", "load": "stream" } or with more than one piece of work in its "starts"; or leave "part" out.`,
            )
          }
          // Where nothing in the drawing says how work runs (src/factory/whileQuiet.ts) a load is a view's to ask for as it opens: an action sets none by its part.
          if (partWhileMarked(doc, raw.part)?.part === 'load') return fail(NO_LOAD_BY_ACTION)
          action.part = raw.part
        }
        if (raw.whatIf !== undefined) {
          const whatIfs = scenario?.whatIfs ?? []
          const listed = whatIfs.length > 0 ? ` What-ifs there: ${whatIfs.map((w) => `${show(w.name)} (${w.id})`).join(', ')}; null for none.` : ''
          if (raw.whatIf === null) action.whatIf = null
          else if (typeof raw.whatIf !== 'string' || raw.whatIf.trim() === '') return fail(`"whatIf" must be the name or the id of a what-if of ${ofScenario}, or null for none, not ${show(raw.whatIf)}.${listed}`)
          else {
            const written = raw.whatIf
            short(written, 'whatIf')
            const wanted = normal(written)
            const byId = whatIfs.filter((w) => w.id === written)
            const byName = byId.length > 0 ? byId : whatIfs.filter((w) => normal(w.name) === wanted)
            // A name the app gave a what-if before still finds it: a script that learned that name is served as before.
            const before = normal(nameNow(written))
            const found = byName.length > 0 ? byName : whatIfs.filter((w) => normal(w.name) === before)
            if (found.length === 1) action.whatIf = found[0].id
            else if (found.length > 1) return fail(`"whatIf" ${show(written)} is ambiguous: ${found.length} what-ifs of ${ofScenario} have that name (${found.map((w) => w.id).join(', ')}). Use the id.`)
            // "none" is how a run is asked for without one (12.3): read here as null, unless a what-if is called that.
            else if (wanted === 'none') action.whatIf = null
            else {
              const near = closest(written, whatIfs.flatMap((w) => [w.name, w.id]))
              return fail(
                `"whatIf" ${show(written)} is not the name or the id of a what-if of ${ofScenario}.` +
                  (near.length > 0 ? ` Did you mean ${near.map((n) => show(n)).join(' or ')}?` : '') +
                  (listed ||
                    ` It has no what-ifs: add one with the operation { "op": "setScenario", "scenario": "${scenario?.id ?? '…'}", "addWhatIf": { "name": "…", "changes": […] } }, or send null for none.`),
              )
            }
          }
        }
        if (raw.lens !== undefined && raw.overlay !== undefined && raw.lens !== raw.overlay) return fail('"overlay" is the older name of "lens": give "lens" alone.')
        const written = raw.lens !== undefined ? 'lens' : 'overlay'
        if (raw[written] !== undefined) {
          const lens = FACTORY_LENS_IDS.find((id) => id === raw[written])
          if (!lens) return fail(`"${written}" (what the shapes show and what is lit) must be one of ${FACTORY_LENS_IDS.map((id) => `"${id}"`).join(', ')}, not ${show(raw[written])}.`)
          action.lens = lens
        }
        if (raw.present !== undefined) {
          if (typeof raw.present !== 'boolean') return fail(`"present" must be true (the stage alone, for an audience) or false (the interface back), not ${show(raw.present)}.`)
          action.present = raw.present
        }
        if (raw.slide !== undefined) {
          const slide = readSlide(raw.slide)
          if (slide === undefined) return fail(`"slide" must be ${SLIDE_TAKES}, not ${show(raw.slide)}.`)
          action.slide = slide
        }
        if (Object.keys(action).length === 1) return fail('give at least one of "mode", "view", "scenario", "part", "whatIf", "lens", "present" and "slide".')
        return action
      }
      case 'playback': {
        known(['do', 'beat', 'time', 'follow', 'pick', 'speed', 'luck'])
        const verb = oneOf('do', PLAYBACK_VERBS)
        const action: Extract<UiAction, { type: 'playback' }> = { type: 'playback', do: verb }
        const alone = PLAYS_NOTHING[verb]
        const beside = alone === undefined ? undefined : GOES_WITH_PLAYING.find((field) => raw[field] !== undefined)
        if (alone !== undefined && beside !== undefined) return fail(`"${beside}" does not go with "${verb}", which ${alone} and nothing else.`)
        if (raw.speed !== undefined) {
          if (verb !== 'speed') return fail(`"speed" goes with "do": "speed" alone: "${verb}" takes no speed.`)
          const speed = readSpeed(raw.speed)
          if (speed === undefined) return fail(`"speed" must be ${SPEED_TAKES}, not ${show(raw.speed)}.`)
          action.speed = speed
        } else if (verb === 'speed') return fail(`"do": "speed" needs how fast, in "speed": ${SPEED_TAKES}.`)
        if (raw.luck !== undefined) {
          if (verb !== 'luck') return fail(`"luck" goes with "do": "luck" alone: "${verb}" takes no luck.`)
          const luck = LUCK_WORDS.find((word) => word === raw.luck)
          if (luck === undefined) return fail(`"luck" must be ${LUCK_TAKES}, not ${show(raw.luck)}.`)
          action.luck = luck
        } else if (verb === 'luck') return fail(`"do": "luck" needs which run, in "luck": ${LUCK_TAKES}.`)
        if (raw.beat !== undefined) {
          if (typeof raw.beat !== 'number' || !Number.isInteger(raw.beat) || raw.beat < 0 || raw.beat > 1_000_000) return fail(`"beat" must be the number of a step, 0 for the first, not ${show(raw.beat)}.`)
          action.beat = raw.beat
        }
        if (raw.time !== undefined) {
          if (typeof raw.time !== 'number' || !Number.isFinite(raw.time) || raw.time < 0) return fail(`"time" must be a moment of the run in seconds from its start, not ${show(raw.time)}.`)
          action.time = raw.time
        }
        if (action.beat !== undefined && action.time !== undefined) return fail('give either "beat" (a step) or "time" (a moment), not both.')
        if (verb === 'seek' && action.beat === undefined && action.time === undefined) return fail('"seek" needs where to go: "beat" (the number of a step, 0 for the first) or "time" (seconds into the run).')
        if (raw.follow !== undefined) {
          // `'first'` is the lead by the name it had before (12.3).
          const follow = readFollow(raw.follow)
          if (follow === undefined) {
            return fail(
              `"follow" must be ${FOLLOW_ORDERS.map((id) => `"${id}"`).join(', ')} or the number of a piece of work (1 for the first that entered, as in "Pull request 27"), not ${show(raw.follow)}.`,
            )
          }
          action.follow = follow
        }
        if (raw.pick !== undefined) {
          if (typeof raw.pick !== 'string' || raw.pick.trim() === '') return fail(`"pick" must be what is written on a shape, or its id, not ${show(raw.pick)}.`)
          short(raw.pick, 'pick')
          action.pick = shapeAnywhere(raw.pick, 'pick')
        }
        return action
      }
      case 'breakpoint': {
        known(['do', 'shape'])
        const verb = oneOf('do', BREAKPOINT_VERBS)
        if (verb !== 'set' && verb !== 'clear') {
          if (raw.shape !== undefined) return fail(`"shape" goes with "set" and "clear": "${verb}" names no shape.`)
          return { type: 'breakpoint', do: verb }
        }
        if (typeof raw.shape !== 'string' || raw.shape.trim() === '') return fail(`"${verb}" needs "shape": what is written on a shape, or its id, not ${show(raw.shape)}.`)
        short(raw.shape, 'shape')
        return { type: 'breakpoint', do: verb, shape: shapeAnywhere(raw.shape, 'shape') }
      }
      case 'flow': {
        known(['do', 'only'])
        if (raw.do === undefined && raw.only === undefined) return fail(`give at least one of "do" (${FLOW_VERBS.map((id) => `"${id}"`).join(', ').replace(/, (?=[^,]*$)/, ' or ')}) and "only" (the shapes whose data to show alone; an empty list shows every colour).`)
        const action: Extract<UiAction, { type: 'flow' }> = { type: 'flow' }
        if (raw.do !== undefined) {
          const verb = oneOf('do', FLOW_VERBS)
          action.do = verb
        }
        if (action.do === 'burst' && raw.only !== undefined) return fail('"burst" sends from the selected shapes or from every source, as the command of the person does, and "only" shows colours alone: send "only" in an action of its own.')
        if (raw.only !== undefined) {
          const names: unknown = raw.only
          if (!Array.isArray(names)) return fail(`"only" must be a list of shapes, each named by its label in the colour legend of the data flow or by its id, not ${show(names)}. An empty list shows every colour.`)
          if (names.length > MAX_FLOW_ONLY) return fail(`"only" names ${names.length} shapes: one action may name ${MAX_FLOW_ONLY}.`)
          const odd = names.findIndex((name) => typeof name !== 'string' || name.trim() === '')
          if (odd >= 0) return fail(`"only[${odd}]" must be the label of a shape in the colour legend of the data flow, or its id, not ${show(names[odd])}.`)
          const written = names.map((name) => String(name))
          const long = written.findIndex((name) => name.length > LONGEST_FLOW_NAME)
          if (long >= 0) return fail(flowNameTooLong(`"only[${long}]"`, written[long].length))
          if (action.do === 'stop' && names.length > 0) return fail('"stop" shows every colour again: send "only" empty or leave it out.')
          // As they were written: the page that plays the flow knows its legend, and matches them.
          action.only = written
        }
        return action
      }
      case 'record': {
        known(['do'])
        const verb = oneOf('do', RECORD_VERBS)
        return { type: 'record', do: verb }
      }
      default: {
        known(['message', 'tone'])
        if (typeof raw.message !== 'string' || raw.message.trim() === '') return fail(`"message" must be a short text, not ${show(raw.message)}.`)
        if (raw.tone !== undefined && raw.tone !== 'info' && raw.tone !== 'success' && raw.tone !== 'error') return fail(`"tone" must be "info", "success" or "error", not ${show(raw.tone)}.`)
        const message = raw.message.replace(/\s+/g, ' ').trim().slice(0, MAX_TOAST)
        return raw.tone === undefined ? { type: 'toast', message } : { type: 'toast', message, tone: raw.tone }
      }
    }
  })
  if (along && above) along.way = current === null ? [] : [...above, current]
  return actions
}

/** Words a tab says of what is on its stage: one line, cut to a length, null when there are none. */
const line = (value: unknown, most: number): string | null => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, most) || null : null)

/**
 * What a tab says of its slides, cleaned: whole numbers held to their bounds, the one in hand never past the
 * count, the name on one line and cut. Undefined for anything that is none.
 */
export function readSlides(input: unknown): SlidesSaid | undefined {
  if (!isRecord(input)) return undefined
  const word = SLIDE_KINDS.find((id) => id === input.word)
  const whole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MOST_SLIDES
  if (word === undefined || !whole(input.at) || !whole(input.count)) return undefined
  const name = line(input.name, 120)
  return { word, at: Math.min(input.at, input.count), count: input.count, ...(name === null ? {} : { name }), ...(input.closing === true ? { closing: true } : {}) }
}

/** The count that ends the words of a stop, with the blank before it, as `stopCount` words one. */
const COUNT_ENDS = new RegExp(` (?:${[stopCount(0, 0), stopCount(0, null)].map((said) => said.replaceAll('.', '\\.').replaceAll('0', `\\d{1,${String(MOST_STOPS_SAID).length}}`)).join('|')})$`)

/** The first marks of a text that take `most` units at the most once those that are not seen are written out (`textSaid`): no mark is parted. */
function headSaid(text: string, most: number): string {
  let head = ''
  let room = most
  for (const mark of cutTo(text, most)) {
    room -= textSaid(mark).length
    if (room < 0) break
    head += mark
  }
  return head
}

/**
 * A text of a stop as its line of the view has room for it: on one line and, with each mark that is not seen
 * written out, `room` units at the most. What does not fit is cut and the cut said by "…"; the count that ends
 * the words of a stop stays, and the sentence before it gives way. Null for anything with no words.
 */
function stopText(value: unknown, room: number): string | null {
  const whole = line(value, Number.POSITIVE_INFINITY)
  if (whole === null || (whole.length <= room && textSaid(whole).length <= room)) return whole
  const count = COUNT_ENDS.exec(whole)?.[0] ?? ''
  return `${headSaid(whole.slice(0, whole.length - count.length), room - count.length - 1)}…${count}`
}

/** What ends the line of the words of a stop: the id of the shape where it paused. Nothing where the tab named none. */
const stopShapeSaid = (shape: ID | undefined): string => (shape === undefined ? '' : ` (shape ${idSaid(shape)})`)

/** A number that a tab says of a stop, where it is a whole one from 1 to `MOST_STOPS_SAID`. */
const stopNumber = (value: unknown): number | undefined => (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MOST_STOPS_SAID ? value : undefined)

/**
 * What a tab says of a stop, cleaned: each text as its line has room for it (`stopText`), the id of its shape
 * where it is one that a drawing may have, and of a run (`ofRun`) the first rows that say something and which
 * stop it is of how many, never one past how many there are. Undefined for anything without words.
 */
function readStop(input: unknown, ofRun: boolean): StopSaid | undefined {
  if (!isRecord(input)) return undefined
  const shape = typeof input.shape === 'string' && isUsableId(input.shape) ? input.shape : undefined
  const words = stopText(input.words, LONGEST_STOP_WORDS - STOP_BEGINS.length - stopShapeSaid(shape).length)
  if (words === null) return undefined
  const rows: string[] = []
  for (const row of ofRun && Array.isArray(input.rows) ? input.rows : []) {
    if (rows.length >= MOST_STOP_ROWS) break
    const said = stopText(row, LONGEST_STOP_ROW - STOP_ROW_BEGINS.length)
    if (said !== null) rows.push(said)
  }
  const [which, of] = ofRun ? [stopNumber(input.which), stopNumber(input.of)] : []
  const counted = which === undefined || (of !== undefined && which > of) ? {} : { which, ...(of === undefined ? {} : { of }) }
  return { words, rows, ...(shape === undefined ? {} : { shape }), ...counted }
}

/**
 * The shapes with a breakpoint that a tab names, cleaned: ids that a drawing may have, one that several diagrams wear with its
 * diagram and "/" before it, each once,
 * `MOST_BREAKPOINTS_SAID` at the most, and how many such ids the tab named, counted here. Undefined with none.
 */
function readBreakpoints(input: unknown): BreakpointsSaid | undefined {
  const sent = isRecord(input) && Array.isArray(input.shapes) ? input.shapes.slice(0, MAX_IDS) : []
  const shapes = [...new Set(sent.filter((id): id is ID => typeof id === 'string' && id.split('/').length <= 2 && id.split('/').every(isUsableId)))]
  return shapes.length === 0 ? undefined : { count: shapes.length, shapes: shapes.slice(0, MOST_BREAKPOINTS_SAID) }
}

/** The view state a tab sent, cleaned: anything that is not as expected becomes its empty value. Never throws. */
export function readViewState(input: unknown): ViewState {
  const raw = isRecord(input) ? input : {}
  const list = (value: unknown): ID[] => (Array.isArray(value) ? value.filter((v): v is ID => typeof v === 'string').slice(0, MAX_IDS) : [])
  const text = (value: unknown): ID | null => (typeof value === 'string' && value !== '' ? value.slice(0, 120) : null)
  const selection = isRecord(raw.selection) ? raw.selection : {}
  // One loop is picked at a time: the first id that a drawing may have is kept, and nothing after it.
  const { loops: pickedLoops } = selection
  const pickedLoop = Array.isArray(pickedLoops) ? pickedLoops.slice(0, MAX_IDS).find((id): id is ID => typeof id === 'string' && isUsableId(id)) : undefined
  const run = isRecord(raw.run) ? raw.run : {}
  const steps = typeof raw.steps === 'number' && Number.isInteger(raw.steps) && raw.steps >= 0 ? raw.steps : undefined
  const bottleneck = line(raw.bottleneck, 600)
  const waiting = line(raw.waiting, 400)
  const zoom = typeof raw.zoom === 'number' && Number.isFinite(raw.zoom) && raw.zoom > 0 ? Math.round(raw.zoom) : undefined
  const viewpoint = VIEWPOINTS_SAID.find((id) => id === raw.viewpoint)
  const camera = readCamera(raw.camera)
  const within = isRecord(raw.inWindow) ? raw.inWindow : undefined
  const count = (value: unknown): number | undefined => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined)
  const [shapes, of] = [count(within?.shapes), count(within?.of)]
  const hand = HAND_SAID.find((id) => id === raw.hand)
  const flowSaid = isRecord(raw.flow) ? raw.flow : {}
  const flowState = FLOW_STATES.find((id) => id === flowSaid.state)
  const flowOnly = (Array.isArray(flowSaid.only) ? flowSaid.only : []).flatMap((name) => line(name, 120) ?? []).slice(0, MAX_FLOW_ONLY)
  const recordSaidByPage = isRecord(raw.record) ? raw.record : {}
  const recordState = RECORD_STATES.find((id) => id === recordSaidByPage.state)
  const recordSeconds = typeof recordSaidByPage.seconds === 'number' && Number.isFinite(recordSaidByPage.seconds) ? Math.round(Math.min(LONGEST_TAKE_SAID, Math.max(0, recordSaidByPage.seconds)) * 10) / 10 : 0
  const slides = raw.presenting === true ? readSlides(raw.slides) : undefined
  const stop = readStop(raw.stop, raw.appMode === 'factory')
  const breakpoints = readBreakpoints(raw.breakpoints)
  // The id alone, where it is one that a drawing may have: the name and the place of the phase are the drawing's to say.
  const phase = typeof raw.phase === 'string' && isUsableId(raw.phase) ? raw.phase : undefined
  const switches = readSwitches(raw.switches)
  // Said only by a tab that says them: an older tab's report reads as it did.
  const reach: Partial<ViewState> = {
    ...(zoom === undefined ? {} : { zoom }),
    ...(viewpoint === undefined ? {} : { viewpoint }),
    ...(viewpoint === 'free' && raw.turnedBy === 'agent' ? { turnedBy: 'agent' } : {}),
    ...(camera === undefined ? {} : { camera }),
    ...(Array.isArray(raw.hiddenHere) ? { hiddenHere: list(raw.hiddenHere) } : {}),
    ...(shapes === undefined || of === undefined ? {} : { inWindow: { shapes, of, ...(Array.isArray(within?.ids) ? { ids: list(within.ids).slice(0, NAMED_IN_WINDOW) } : {}) } }),
    ...(hand === undefined ? {} : { hand }),
    ...(typeof raw.seen === 'boolean' ? { seen: raw.seen } : {}),
    ...(flowState === undefined ? {} : { flow: { state: flowState, only: flowOnly } }),
    ...(recordState === undefined ? {} : { record: { state: recordState, seconds: recordSeconds } }),
    ...(slides === undefined ? {} : { slides }),
    ...(stop === undefined ? {} : { stop }),
    ...(breakpoints === undefined ? {} : { breakpoints }),
    ...(phase === undefined ? {} : { phase, ...(raw.everyPhaseDrawn === true ? { everyPhaseDrawn: true } : {}) }),
    ...(switches === undefined ? {} : { switches }),
  }
  return {
    ...reach,
    // A page with a loop picked has nothing else selected: a report that says both keeps the loop alone.
    selection: pickedLoop === undefined ? { shapes: list(selection.shapes), connectors: list(selection.connectors) } : { shapes: [], connectors: [], loops: [pickedLoop] },
    shown: Array.isArray(raw.shown) ? list(raw.shown) : null,
    focusLayers: list(raw.focusLayers),
    activeLayer: text(raw.activeLayer),
    openDiagram: text(raw.openDiagram),
    viewMode: raw.viewMode === '3d' ? '3d' : '2d',
    // A tab that knows nothing of the AI factory interface (an older build) is in what is now called Basic.
    appMode: raw.appMode === 'factory' ? 'factory' : 'basic',
    factoryView: FACTORY_VIEW_IDS.find((id) => id === raw.factoryView) ?? (isAddedViewId(raw.factoryView) ? raw.factoryView : 'build'),
    scenario: text(raw.scenario),
    playing: raw.playing === true,
    time: typeof raw.time === 'number' && Number.isFinite(raw.time) && raw.time >= 0 ? raw.time : 0,
    beat: typeof raw.beat === 'number' && Number.isInteger(raw.beat) && raw.beat >= -1 ? raw.beat : -1,
    // Said only by a tab that says it: an older tab's report reads as it did.
    ...(steps === undefined ? {} : { steps }),
    run: {
      status: run.status === 'working' || run.status === 'ready' || run.status === 'old' ? run.status : 'none',
      headline: typeof run.headline === 'string' ? run.headline.replace(/\s+/g, ' ').trim().slice(0, 200) : '',
    },
    // A tab of a build before these says none of them: the load, no what-if, no lens, nothing followed or picked.
    part: raw.part === 'lead' ? 'lead' : 'load',
    whatIf: line(raw.whatIf, 120),
    lens: FACTORY_LENS_IDS.find((id) => id === raw.lens) ?? 'none',
    presenting: raw.presenting === true,
    following: line(raw.following, 120),
    picked: line(raw.picked, 400),
    toFix: typeof raw.toFix === 'number' && Number.isInteger(raw.toFix) && raw.toFix >= 0 ? raw.toFix : 0,
    // Said only by a tab that has something to say of them: the bottleneck of the load on its stage, and what work waits for at its playhead.
    ...(bottleneck === null ? {} : { bottleneck }),
    ...(waiting === null ? {} : { waiting }),
  }
}

/**
 * How the switches of a page stand, as a tab sent them, cleaned: each word that holds a value of its own kind,
 * and nothing else of what was sent. Undefined where none does.
 */
function readSwitches(input: unknown): ViewSwitches | undefined {
  if (!isRecord(input)) return undefined
  const theme = THEME_WORDS.find((word) => word === input.theme)
  const said: ViewSwitches = {
    ...(theme === undefined ? {} : { theme }),
    ...(typeof input.waits === 'boolean' ? { waits: input.waits } : {}),
    ...(typeof input.spotlight === 'boolean' ? { spotlight: input.spotlight } : {}),
    ...(typeof input.moving === 'boolean' ? { moving: input.moving } : {}),
    ...(input.still === true ? { still: true } : {}),
  }
  return Object.keys(said).length === 0 ? undefined : said
}

/** A camera a tab sent, cleaned; undefined for anything that is not one. */
function readCamera(input: unknown): ViewCamera | undefined {
  if (!isRecord(input)) return undefined
  const point = (value: unknown): [number, number, number] | undefined =>
    Array.isArray(value) && value.length === 3 && value.every((n) => typeof n === 'number' && Number.isFinite(n)) ? [value[0], value[1], value[2]] : undefined
  const [position, target] = [point(input.position), point(input.target)]
  if (!position || !target || typeof input.zoom !== 'number' || !Number.isFinite(input.zoom)) return undefined
  return { position, target, projection: input.projection === 'orthographic' ? 'orthographic' : 'perspective', zoom: input.zoom }
}

/** Where a view is looked from, after a comma: one of the four viewpoints, or who turned it to none of them: the person by hand, or an agent. Empty for a tab that says no viewpoint. */
function fromSaid(view: ViewState): string {
  if (view.viewpoint === undefined) return ''
  if (view.viewpoint !== 'free') return `, from ${view.viewpoint}`
  return view.turnedBy === 'agent' ? ', turned by an agent' : ', turned by hand'
}

/** The view and where it is looked from, as a person would say it: "the 3D view, from iso", "the 2D view (flat, from above)". */
function lookSaid(view: ViewState): string {
  return view.viewMode === '3d' ? `the 3D view${fromSaid(view)}` : 'the 2D view (flat, from above)'
}

/**
 * What is known of a page that says `seen: false`: its window is hidden or the keyboard is elsewhere. Whether the
 * person can see it is not known: someone who types to their own agent in a terminal has the browser in sight.
 */
const NOT_AT_PAGE = 'does not have the keyboard: the person may be at another window'

/** "12 of 30 shapes", of what a page says is in its window. */
function inWindowSaid(inWindow: NonNullable<ViewState['inWindow']>): string {
  return `${inWindow.shapes} of ${inWindow.of} ${inWindow.of === 1 ? 'shape' : 'shapes'}`
}

/**
 * What the person now sees, in the one sentence that ends the answer of a view command by every door: the view,
 * the zoom, how much is in the window, and the layers an agent set aside, by their names where the document is given.
 */
export function personNowSees(view: ViewState, document?: ArchDocument): string {
  const doc = document ? flattenToRoot(document) : undefined
  const layers = (view.openDiagram ? innerDiagram(doc, view.openDiagram) : doc)?.layers ?? []
  const layerName = (id: ID): string => {
    const layer = layers.find((one) => one.id === id)
    return layer ? quoted(layer.name) : idSaid(id)
  }
  const parts = [lookSaid(view)]
  if (view.zoom !== undefined) parts.push(`at ${view.zoom} %`)
  if (view.inWindow) parts.push(`${inWindowSaid(view.inWindow)} in the window`)
  const hidden = view.hiddenHere && view.hiddenHere.length > 0 ? ` Hidden here, not saved: ${named(view.hiddenHere.map(layerName))}.` : ''
  return textSaid(`The person now sees: ${parts.join(', ')}.${hidden}${view.seen === false ? ` That page ${NOT_AT_PAGE}.` : ''}`)
}

/**
 * The diagram inside a shape that the drawing holds under this id as a key of its own: a word that every object
 * answers ("constructor") finds none.
 */
export const innerDiagram = (doc: ArchDocument | undefined, id: ID) => diagramIn(doc?.diagrams, id)

/**
 * An id that a tab sent, as a sentence to an agent says it: as it is where it is of the plain alphabet of a
 * drawing's ids, so that whoever reads it can hand it back; any other word in its place is said as a name is
 * (`quoted`), on one line, cut and in quotation marks, so that it never reads on as words of the sentence.
 */
export const idSaid = (id: string): string => (isUsableId(id) ? id : quoted(id))

/** A shape as the lines of a view say one: its id and what is written on it, or the id alone where the diagram has no such shape. */
const shapeSaidIn =
  (content: DiagramContent | undefined) =>
  (id: ID): string =>
    content && Object.hasOwn(content.nodes, id) ? `${id} ${quoted(content.nodes[id].label)}` : idSaid(id)

/** What `POST …/ui` adds to its answer for a request that asked for a report (`"report": true`) and that a page answered. */
export interface ViewReport {
  /** What became of each action on the page (`DID`, or a sentence); null when no page said so in time. */
  did?: string[] | null
  view?: ViewState
  /** The view in lines, as `GET …/ui` gives it. */
  text?: string
  /** "The person now sees: …" (`personNowSees`). */
  sees?: string
  /** Said in the place of a page's word when none came in time. */
  note?: string
}

/**
 * What a page says of layers that are hidden on it: what went, by whom, and the way back. In a message when an
 * agent hides them, and in the status bar while they are away. `byPerson`: the person hid one of them
 * themselves, so the sentence does not say who hid them.
 */
export function asideSaid(names: readonly string[], byPerson = false): string {
  return `${names.join(', ')} ${names.length === 1 ? 'is' : 'are'} hidden here${byPerson ? '' : ' by an agent'}. Show everything brings ${names.length === 1 ? 'it' : 'them'} back.`
}

/**
 * The sentence of a list of which nothing was done: dropped whole because the person's hand stayed busy or
 * because an earlier list was still in work, or held back whole because the person presents; null for any other.
 * After the word of a busy hand the sentence says what the hand did; the word of an earlier list is the reason
 * itself, and is said as the first sentence.
 */
export function droppedSaid(report: ViewReport): string | null {
  const did = report.did ?? []
  if (did.length > 0 && did.every((one) => one === HELD_PRESENTING)) return HELD_FOR_TALK_SAID
  const behind = did.find((one) => one.startsWith(DID.behind))
  if (behind !== undefined) return `${behind.charAt(DROPPED.length).toUpperCase()}${behind.slice(DROPPED.length + 1)}`
  const busy = did.find((one) => one.startsWith(DID.busy))
  return busy === undefined ? null : busy.slice(DID.busy.length).replace(/^\.\s*/, '')
}

/** The sentences of the actions that a page refused (`DID.refused`), one after another and each said once; null where it refused none. */
export function refusedSaid(report: ViewReport): string | null {
  const start = refusedBecause('')
  const refused = (report.did ?? []).filter((one) => one.startsWith(start)).map((one) => one.slice(start.length))
  return refused.length > 0 ? [...new Set(refused)].join(' ') : null
}

/**
 * How the answer of a view command ends, by the MCP server and the command line alike: that it waited for the
 * person's hand, or what became of the actions where that is more than "done"; then what the person now sees.
 * Empty for an answer with no report in it.
 */
export function toldBack(report: ViewReport): string {
  const did = report.did ?? []
  const lines: string[] = []
  if (did.length > 0 && did.every((one) => one === DID.waited)) lines.push("Waited for the person's hand, then done.")
  else if (did.some((one) => one !== DID.done)) lines.push(`What became of it: ${did.join('; ').replace(/(?<![.?!])$/, '.')}`)
  if (report.sees) lines.push(report.sees)
  if (report.note) lines.push(report.note)
  return lines.join('\n')
}

/** What a door adds where no page has the diagram open for a `record` action: where Record works. */
export const RECORD_NEEDS_A_TAB = 'Record needs a tab that a person has open in the Basic interface.'

/** What a door says of a `record` action where the page has not said what became of it. */
export const RECORD_NOT_SAID = 'The tab has not said what became of it. Ask for the view to see how the take stands.'

/**
 * What a door answers for a `record` action that a page did: the sentence of the page, then the take as the page
 * holds it, as data on a line of its own. Of a page that said nothing in time: what `toldBack` says, and where
 * that is nothing, that the page has not said it.
 */
export function recordAnswered(report: ViewReport): string {
  const state = report.view?.record
  return [(report.did?.at(-1) ?? toldBack(report)) || RECORD_NOT_SAID, ...(state === undefined ? [] : [`Record: ${JSON.stringify(state)}`])].join('\n')
}

/**
 * Whether a list asked for another diagram of the workspace and a page said of it anything but that it opened
 * it. A door then does not say that the list was done: what became of it is the page's word, which `toldBack` gives.
 */
export function leftUnopened(sent: { actions: readonly UiAction[] } & ViewReport): boolean {
  return sent.actions.at(-1)?.type === 'openDrawing' && Array.isArray(sent.did) && !didSomething(sent.did.at(-1) ?? '')
}

/** The lines of what a page says of its camera, its window, the layers set aside and the person's hand; none from a tab that says none of it. */
function reachLines(view: ViewState, shapeName: (id: ID) => string, layerName: (id: ID) => string): string[] {
  const lines: string[] = []
  if (view.zoom !== undefined) lines.push(`Zoom ${view.zoom} %${fromSaid(view)}.`)
  if (view.inWindow) lines.push(`In the window: ${inWindowSaid(view.inWindow)}${view.inWindow.ids && view.inWindow.ids.length > 0 ? `: ${named(view.inWindow.ids.map(shapeName))}` : ''}.`)
  if (view.hiddenHere && view.hiddenHere.length > 0) lines.push(`Hidden here, not saved: ${named(view.hiddenHere.map(layerName))}. { "type": "showAll" } brings them back.`)
  const takeHolds = view.hand === undefined ? undefined : TAKE_HOLDS_SAID[view.hand]
  if (takeHolds !== undefined) lines.push(`${takeHolds}: a view command waits until it ends, and the record command "stop" ends it.`)
  else if (view.hand !== undefined && view.hand !== 'free') lines.push(`The person is ${view.hand}: a view command waits for their hand.`)
  if (view.seen === false) lines.push(`This page ${NOT_AT_PAGE}.`)
  return lines
}

/** A list as a sentence says it: its first dozen, and how many more there are, of `of` where the list is the head of a longer one. */
export function named(items: readonly string[], limit = 12, of = items.length): string {
  return of > limit ? `${items.slice(0, limit).join(', ')} and ${of - limit} more` : items.join(', ')
}

/** What the rule of a `showOnly` matched, for whoever says it back: how many shapes, and their ids (the first twelve). */
export function matchedSaid(ids: readonly ID[]): string {
  return `the ${ids.length} ${ids.length === 1 ? 'shape that matches' : 'shapes that match'} the rule: ${named(ids)}`
}

/**
 * The views whose playhead moves in steps; in Simulate, Observe and Bottleneck it moves in time. The view says which when it
 * opens (`motionOf` in src/factory/runStore.ts): this file runs on the server and keeps the rule itself, and
 * `src/remote/uiActions.run.test.ts` fails when the two part.
 */
const STEP_VIEWS: readonly UiFactoryView[] = ['build', 'story']

/**
 * Where the playhead is, after "at", as the open view's read-out says it (`playheadWords` in
 * src/ui/factory/readout.ts, which the playback bar and the status bar print). A view that moves in time says
 * the clock and never a step: "Mon 09:00, at the start" under half a second in, "Mon 09:42, 42 min in" after
 * it, in whole minutes within the first hour, as the clock counts. A view that moves in steps says the step of
 * how many there are, with the moment that step stands at ("Tue 09:00, 1 day in, step 4 of 12": a step that was
 * asked for past the last one is the last, and this says so), and before the first step "the start, 12 steps".
 *
 * The read-out rounds ("5 days in" is Sat 08:45 and Sat 09:00 alike), and this text is all `get_view` answers:
 * so from a minute on the moment's whole seconds follow in brackets, grouped as a run's text gives a moment
 * ("Sat 08:45, 5 days in (431,100 s)"). They are what `run_scenario` takes as "at" and `show_scenario` as
 * "time" (ai-factory-toc.md, T8.1 and T8.4: the agent reads the playhead here and asks what waits then). Under a
 * minute the read-out says the seconds itself. Never past the playhead: a moment after the end of a run is refused.
 */
function playheadSaid(view: ViewState, scenario: Scenario | undefined): string {
  const time = Math.max(0, view.time)
  const clock = scenario ? `${formatClock(scenario.clock, time)}, ` : ''
  const seconds = time >= 60 ? ` (${formatCount(Math.floor(time))} s)` : ''
  if (!STEP_VIEWS.some((id) => id === view.factoryView)) {
    if (time < 0.5) return `${clock}at the start`
    return `${clock}${formatSpan(time >= 60 && time < 3600 ? Math.floor(time / 60) * 60 : time)} in${seconds}`
  }
  if (view.beat < 0) return `the start${view.steps === undefined ? '' : view.steps === 0 ? ', no steps' : `, ${view.steps} ${view.steps === 1 ? 'step' : 'steps'}`}`
  return `${clock}${formatSpan(view.time)} in${seconds}, step ${view.beat + 1}${view.steps !== undefined && view.steps > view.beat ? ` of ${view.steps}` : ''}`
}

/** What a tab says in place of the headline of a recorded run on its stage (`RECORDED_RUN` of src/remote/uiActions.ts). */
const RECORDED_RUN_SAID = 'A recorded run'

/**
 * The line of the playback while a recorded run is on the stage. A tab says of such a run that it is there and
 * nothing of it; where it plays and where it pauses by itself is of the run too, so the line is this one
 * whatever the run does.
 */
const PLAYBACK_OF_RECORDED = 'Playback: not told of a recorded run'

/** How the summary's line of the interface ends while the tab presents, in either interface. */
const PRESENTING_SAID = ', presenting (the interface is hidden: only the stage shows)'

/**
 * The slide in hand in words, as a tab's report and its answer to an agent say it: 'view 2 of 5, "Detail"'. A
 * name is a person's words: quoted. Null where none is in hand and where nothing is counted.
 */
export function slideInHandSaid(slides: SlidesSaid): string | null {
  const { word, at, count } = slides
  if (slides.closing) return `the closing slide, after the last of ${count} phases`
  if (count === 0 || (at === 0 && word !== 'step')) return null
  if (at === 0) return `the start, before the first of ${count} ${count === 1 ? 'step' : 'steps'}`
  return `${word} ${at} of ${count}${slides.name === undefined ? '' : `, ${show(slides.name)}`}`
}

/** Whether the slide in hand is a phase, which the line of the interface then names with its place. */
const slideNamesPhase = (slides: SlidesSaid | undefined): boolean => slides !== undefined && slides.word === 'phase' && slides.at > 0 && !slides.closing

/** How the line of the phase in hand ends where the stage does not show the drawing as of that phase. */
const EVERY_PHASE_DRAWN = '; the stage shows every phase, not this one alone'

/** What the line of the interface says after the words that say that the tab presents: the slide in hand, or why there is none. */
function slidesClause(slides: SlidesSaid | undefined): string {
  if (!slides) return ''
  const inHand = slideInHandSaid(slides)
  if (inHand !== null) return `; slide in hand: ${inHand}`
  if (slides.count > 0) return `; no slide in hand yet (${slides.count} ${slides.word}s)`
  return slides.word === 'view' ? '; no saved view yet, so no slide' : '; no slide is counted'
}

/**
 * The line of the breakpoints: how many shapes have one, then each by its id and its label as an answer says a
 * name (`quoted`), in whichever diagram of the drawing it is: where two diagrams have a shape of that id, the
 * one of the stage (`onStage`), else the first diagram of the drawing that has it; one that the tab named with its
 * diagram is said with it. An id that the drawing has no shape for as `idSaid`.
 */
function breakpointsLine({ count, shapes }: BreakpointsSaid, document: ArchDocument | undefined, onStage: DiagramContent | undefined): string {
  const labels = new Map<ID, string>()
  for (const node of [...Object.values(onStage?.nodes ?? {}), ...(document ? allNodes(document).map((placed) => placed.node) : [])]) if (!labels.has(node.id)) labels.set(node.id, node.label)
  const shapeSaid = (said: ID): string => {
    const [id, within] = said.split('/').reverse()
    if (within !== undefined) {
      const diagramId = within === ROOT_DIAGRAM ? null : within
      const at = document && allNodes(document).find((placed) => placed.diagramId === diagramId && placed.node.id === id)
      return `${at ? `${id} ${quoted(at.node.label)}` : idSaid(id)} in ${diagramId === null ? 'the main diagram' : `sub-diagram ${diagramId}`}`
    }
    const label = labels.get(id)
    return label === undefined ? idSaid(id) : `${id} ${quoted(label)}`
  }
  return `Breakpoints: on ${count === 1 ? '1 shape' : `${count} shapes`}: ${named(shapes.map(shapeSaid), NAMED_IN_WINDOW, count)}`
}

/**
 * The lines of a stop at a breakpoint: its words and the id of its shape, then its rows under the head of the
 * watch window, each on a line of its own. None with no stop.
 */
function stopLines(stop: StopSaid | undefined): string[] {
  if (!stop) return []
  return [`${STOP_BEGINS}${stop.words}${stopShapeSaid(stop.shape)}`, ...(stop.rows.length > 0 ? [`${AT_THIS_STOP}:`, ...stop.rows.map((row) => `${STOP_ROW_BEGINS}${row}`)] : [])]
}

/** How the line of the interface ends: nothing at rest, and while the tab presents that it does and the slide in hand. */
const presentingSaid = (view: ViewState): string => (view.presenting ? `${PRESENTING_SAID}${slidesClause(view.slides)}` : '')

/**
 * What a person is looking at, in a few plain lines for a language model: the view, the diagram on the stage,
 * what is selected, what is shown, the phase in hand (its name and its place, from the drawing that is handed, and
 * whether the stage shows every phase all the same) and which layers are in focus, with labels next to the ids,
 * each name of the drawing as an answer says one (`quoted`) and each word that the tab sent with its unseen marks
 * written out
 * (`textSaid`, one pass as the text leaves); and in the AI
 * factory interface the view that is open, the scenario in hand and the part of it on the stage, the what-if,
 * the lens, the run and where the playhead is, the piece of work that is followed, what is picked, the
 * bottleneck of the load and what work waits for at the playhead (ai-factory-toc.md, T8.2), and how much there
 * is to fix, each in the words the screen says it in (12.3); which shapes have a breakpoint; and while the run,
 * or the data flow of Basic, is paused at a breakpoint, the stop as the screen says it, with the id of its shape.
 */
export function describeView(view: ViewState | null, document?: ArchDocument): string {
  if (!view) return 'No tab has this diagram open, so there is no view to report.'
  const doc = document ? flattenToRoot(document) : undefined
  const sub = view.openDiagram ? innerDiagram(doc, view.openDiagram) : undefined
  const content: DiagramContent | undefined = view.openDiagram ? sub : doc
  const shapeName = shapeSaidIn(content)
  const layerName = (id: ID): string => {
    const layer = content?.layers.find((l) => l.id === id)
    return layer ? `${quoted(layer.name)} (${id})` : idSaid(id)
  }
  const lines = [`View: ${view.viewMode === '3d' ? '3D' : '2D (flat, from above)'}`]
  if (view.openDiagram) {
    const id = idSaid(view.openDiagram)
    lines.push(`On the stage: sub-diagram ${id}${sub ? ` ${quoted(sub.name)}` : ''} (ids below are of that diagram; operations on it take "diagram": ${id.startsWith('"') ? id : `"${id}"`})`)
  } else lines.push('On the stage: the main diagram')
  const { shapes, connectors, loops = [] } = view.selection
  if (shapes.length + connectors.length + loops.length === 0) lines.push('Selected: nothing')
  else {
    const parts: string[] = []
    if (shapes.length > 0) parts.push(`${shapes.length === 1 ? 'shape' : `${shapes.length} shapes:`} ${named(shapes.map(shapeName))}`)
    if (connectors.length > 0) parts.push(`${connectors.length === 1 ? 'connector' : `${connectors.length} connectors:`} ${named(connectors.map(idSaid))}`)
    if (loops.length > 0) {
      // By its two ends alone: the shapes that it passes between them are the outline's to say.
      const loop = content ? homeLoopsOf(content).find((one) => one.id === loops[0]) : undefined
      parts.push(homeLoopPicked(loop ? homeLoopListed(loop.id, shapeName(loop.home), shapeName(loop.end)) : idSaid(loops[0])))
    }
    lines.push(`Selected: ${parts.join('; ')}`)
  }
  lines.push(view.shown === null ? 'Shown: everything' : `Shown: only ${view.shown.length} ${view.shown.length === 1 ? 'shape' : 'shapes'}: ${named(view.shown.map(shapeName))}`)
  // Said once: not where the slide in hand names the phase already. An id that no phase of this drawing bears says nothing.
  const phase = slideNamesPhase(view.slides) ? undefined : phaseInHandSaid(document ? phasesOf(document) : [], view.phase)
  if (phase !== undefined) lines.push(`${phase.charAt(0).toUpperCase()}${phase.slice(1)}${view.everyPhaseDrawn ? EVERY_PHASE_DRAWN : ''}`)
  if (view.focusLayers.length > 0) lines.push(`Layers in focus: ${named(view.focusLayers.map(layerName))}`)
  if (view.activeLayer) lines.push(`Active layer (new shapes go here): ${layerName(view.activeLayer)}`)
  lines.push(...reachLines(view, shapeName, layerName))
  if (view.breakpoints) lines.push(breakpointsLine(view.breakpoints, document, content))
  if (view.appMode === 'factory') {
    const inView = isAddedViewId(view.factoryView) ? `the view ${addedViewSaid(view.factoryView)}, which was added to the app` : `the ${FACTORY_VIEW_NAMES[view.factoryView]} view`
    lines.push(`Interface: AI factory, ${inView}${presentingSaid(view)}`)
    const all = doc ? scenariosOf(doc) : []
    // Before a person chooses one, the scenario in hand is the document's first: the picker shows its name, and so does this.
    const scenario = view.scenario ? all.find((s) => s.id === view.scenario) : all[0]
    if (scenario) lines.push(`Scenario in hand: ${quoted(scenario.name)} (${scenario.id})`)
    else if (view.scenario) lines.push(`Scenario in hand: ${idSaid(view.scenario)}`)
    // A tour tells the drawing: it has no lead, and nothing travels unless it is given a stream (2.3).
    const part =
      scenario && view.part === 'lead' && isTour(scenario)
        ? `a tour of the drawing (${quoted(scenario.name)} has no lead: nothing travels)`
        : `the ${view.part}${scenario ? ` of ${quoted(scenario.name)}` : ''}`
    lines.push(`Part on the stage: ${part}, ${view.whatIf ? `with the what-if ${JSON.stringify(view.whatIf)}` : 'with no what-if'}`)
    // As the legend and the palette say it after "Lens:" ("memory and context"), with the id an action takes.
    const lens = LENSES.find((one) => one.id === view.lens)?.name ?? view.lens
    lines.push(`Lens: ${lens.charAt(0).toLowerCase()}${lens.slice(1)} ("${view.lens}")`)
    if (view.run.status === 'none') lines.push('Run: none on the stage yet')
    else {
      const state = { working: 'being worked out', ready: 'on the stage', old: 'out of date (the factory or the scenario changed since)' }[view.run.status]
      lines.push(`Run: ${state}${view.run.headline ? `: ${view.run.headline}` : ''}`)
      lines.push(view.run.headline === RECORDED_RUN_SAID ? PLAYBACK_OF_RECORDED : `Playback: ${view.playing ? 'playing' : 'paused'} at ${playheadSaid(view, scenario)}`, ...stopLines(view.stop))
    }
    if (view.following) lines.push(`Following: ${JSON.stringify(view.following)}`)
    // What is picked is a row in Observe, and in Build the finding that is open.
    if (view.picked) lines.push(`${view.factoryView === 'build' ? 'Open finding' : 'Picked row'}: ${view.picked}`)
    // What limits how much the load on the stage gets done, in the sentence of the Bottleneck view's card (in that
    // view it is what the person has in hand), and what work waits for at the playhead, as the legend says it.
    if (view.bottleneck) lines.push(`${view.factoryView === 'bottleneck' ? 'The bottleneck on their card' : 'The bottleneck'}: ${view.bottleneck}`)
    if (view.waiting) lines.push(`Waiting at the playhead: ${view.waiting}`)
    lines.push(view.toFix > 0 ? `To fix: ${view.toFix} (what will not run and what is worth fixing; ideas are not counted)` : 'To fix: nothing')
  } else {
    // Basic says nothing of its interface at rest; while it presents (the drawing's saved views, one after another) it says so.
    if (view.presenting) lines.push(`Interface: Basic${presentingSaid(view)}`)
    // The names are a tab's words: said as a message says any text.
    if (view.flow) lines.push(`Data flow: ${view.flow.state}${view.flow.only.length > 0 ? `, showing only the data from ${named(view.flow.only.map((name) => show(name)))}` : ''}`, ...stopLines(view.stop))
    if (view.record) lines.push(`Record: ${recordSaid(view.record)}`)
  }
  const switches = switchesLine(view)
  if (switches !== undefined) lines.push(switches)
  return textSaid(lines.join('\n'))
}

/**
 * How the switches of the page stand, in one line and in the words of the app alone (`SWITCH_STANDS`). The signs
 * for waiting work are of AI factory: a page in Basic says the others. Undefined where the page said none.
 */
function switchesLine(view: ViewState): string | undefined {
  const stand = view.switches ?? {}
  const said = SWITCH_WORDS.flatMap((word) => {
    if (word === 'moving') return movingReported(stand) ?? []
    return stand[word] === undefined || (word === 'waits' && view.appMode !== 'factory') ? [] : SWITCH_STANDS[word](stand[word])
  })
  return said.length === 0 ? undefined : `Switches of the page: ${said.join('; ')}`
}
