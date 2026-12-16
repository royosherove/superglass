/**
 * WHO GIVES WAY FIRST AMONG WHAT FLOATS ON THE STAGE: the one list. A thing
 * of a lower rank is placed first and is given way to; the last gives way to all. A seat never types a rank: a
 * new floating thing is a row here, asked of the lead. Every thing is in exactly one of three lists: `RANKS`
 * (of the room, and not read from the page as a fixed box), `READ_AS_FIXED` (read where its own lines put it,
 * until its own seat declares it) and `NOT_OF_THE_ROOM` (with why).
 */

/** How a thing behaves over seconds, for the table of tries: it stands, it goes where its anchor goes, or it comes and leaves by itself. */
export type Moves = 'never' | 'hops' | 'comesAndGoes'

/** The axes of the table of tries that bring a thing up, by the names its list of axes gives them. */
export type ShownAxis =
  | 'view'
  | 'selection'
  | 'microphone'
  | 'side panel'
  | 'flat or 3D'
  | 'the diagram in hand'
  | 'what is shown'
  | 'a message'
  | 'what is brought up'

/** What brings a thing up in the table of tries: a value of one of its axes. */
export interface ShownBy {
  axis: ShownAxis
  value: string
}

/** What the room does with a thing that is not read from the page. */
export type RankedAs =
  /** The one function gives it its place. */
  | 'placed'
  /** The scene says where it is and the function reads it with the selection. */
  | 'input'
  /** It reads the room; the room never reads it. */
  | 'notPlaced'
  /** It keeps its own rule and asks the room what it must keep off. */
  | 'ownRule'

interface Row {
  id: string
  /** 1 is placed first and gives way to nothing. */
  rank: number
  /** What a person calls it. */
  name: string
  moves: Moves
  shownBy: ShownBy
}

export interface RankedRow extends Row {
  as: RankedAs
}

export interface ReadRow extends Row {
  /**
   * Where its box is read: the selector it goes on saying on the page; its owner's name in the scene's book of
   * texts; or, for a thing the scene draws that no book holds, how the names of its objects begin, each of
   * which says its own box (`userData.box`, px of the stage).
   */
  read: { selector: string } | { book: string } | { scene: string }
  /** It takes presses. Counts from the sitting that declares it: until then every placed thing keeps off its box all the same. */
  pressable: boolean
  /** A fit frames the drawing clear of it (`out`), or it floats over the drawing (`over`). */
  fit: 'out' | 'over'
  /** The drawing's own words and plates keep off it, or pass under it. */
  names: 'keepOff' | 'pass'
  /**
   * `pass`: the bar over a selection is not kept off it, as it never was (main's bar kept off the toolbars and
   * the declared stage bars alone): every read thing that is on main and is no thing of a seen fault says it,
   * until a look or the table of tries shows a fault there; and the watch
   * window of a paused run, which comes and goes at every stop and for which nothing steps. Every
   * other placed thing keeps off it all the same; a row without the word is kept off by the bar too.
   */
  bar?: 'pass'
}

const shape: ShownBy = { axis: 'selection', value: 'a shape' }
const build: ShownBy = { axis: 'view', value: 'Build' }
const inside: ShownBy = { axis: 'the diagram in hand', value: 'inside a shape' }
const brought = (value: string): ShownBy => ({ axis: 'what is brought up', value })

export const RANKS = [
  { id: 'selection-shape', rank: 3, as: 'input', name: 'the selected shape', moves: 'hops', shownBy: shape },
  { id: 'name-in-hand', rank: 3, as: 'input', name: 'the name of what is selected', moves: 'hops', shownBy: shape },
  { id: 'here-marker', rank: 3, as: 'input', name: 'the marker on what is selected, with its pin', moves: 'hops', shownBy: shape },
  { id: 'break-marks', rank: 3, as: 'input', name: 'the marks of breakpoints', moves: 'hops', shownBy: brought('a run paused at a step') },
  { id: 'start-end-flags', rank: 3, as: 'input', name: 'the start and end flags', moves: 'hops', shownBy: shape },
  { id: 'handles', rank: 3, as: 'input', name: 'the handles and the readout of a height', moves: 'hops', shownBy: shape },
  { id: 'selection-bar', rank: 5, as: 'placed', name: 'the bar over a selection', moves: 'hops', shownBy: shape },
  { id: 'voice-sign', rank: 6, as: 'placed', name: 'the sign of what the app hears', moves: 'comesAndGoes', shownBy: { axis: 'microphone', value: 'on' } },
  { id: 'shape-names', rank: 7, as: 'notPlaced', name: 'the names of shapes', moves: 'hops', shownBy: build },
  { id: 'shape-lines', rank: 7, as: 'notPlaced', name: 'the lines under shapes', moves: 'hops', shownBy: { axis: 'view', value: 'Simulate' } },
  { id: 'run-plates', rank: 7, as: 'notPlaced', name: 'the plates of a run', moves: 'hops', shownBy: brought('a run paused at a step') },
  { id: 'caption', rank: 7, as: 'notPlaced', name: 'the caption of a step', moves: 'comesAndGoes', shownBy: { axis: 'view', value: 'Story' } },
  { id: 'carry-words', rank: 7, as: 'notPlaced', name: 'the words of a carry', moves: 'hops', shownBy: brought('a drag held in the air') },
  { id: 'drop-into-plate', rank: 7, as: 'notPlaced', name: 'the plate "drop into"', moves: 'hops', shownBy: brought('a drag held in the air') },
  { id: 'lane-names', rank: 7, as: 'notPlaced', name: 'the names of lanes', moves: 'hops', shownBy: brought('lanes by team') },
  { id: 'aws-sign', rank: 7, as: 'notPlaced', name: 'the sign of an AWS account', moves: 'hops', shownBy: brought('a drawing that stands for AWS') },
  { id: 'decision-marks', rank: 7, as: 'notPlaced', name: 'the marks of decisions', moves: 'hops', shownBy: brought('a decision on the drawing') },
  { id: 'change-flags', rank: 7, as: 'notPlaced', name: 'the flags on what others changed', moves: 'hops', shownBy: brought('a flag on the drawing') },
  { id: 'messages', rank: 9, as: 'ownRule', name: 'the messages', moves: 'comesAndGoes', shownBy: { axis: 'a message', value: 'one showing' } },
] as const satisfies readonly RankedRow[]

export const READ_AS_FIXED = [
  { id: 'view-bar', rank: 1, name: "the camera's row and the zoom's buttons", read: { selector: '.chrome-viewbar__bar' }, pressable: true, fit: 'out', names: 'keepOff', moves: 'never', shownBy: { axis: 'flat or 3D', value: '3D' } },
  { id: 'breadcrumb', rank: 1, name: 'the breadcrumb of a diagram inside', read: { selector: '.chrome-crumbs' }, pressable: true, fit: 'out', names: 'keepOff', moves: 'never', shownBy: inside },
  { id: 'visited-arrows', rank: 1, name: 'Back and Forward', read: { selector: '.visited-arrows' }, pressable: true, fit: 'out', names: 'keepOff', moves: 'never', shownBy: build },
  { id: 'playback-bar', rank: 1, name: "the run's controls", read: { selector: '.factory-playback__bar' }, pressable: true, fit: 'out', names: 'keepOff', moves: 'never', shownBy: { axis: 'view', value: 'Simulate' } },
  { id: 'side-door', rank: 1, name: 'the button that shows the side panel', read: { selector: '.side-door' }, pressable: true, fit: 'out', names: 'keepOff', moves: 'never', shownBy: { axis: 'side panel', value: 'hidden' } },
  { id: 'flow-bar', rank: 1, name: "Basic's flow bar", read: { selector: '.flowbar__bar, .flowbar__readout' }, pressable: true, fit: 'out', names: 'keepOff', moves: 'never', shownBy: { axis: 'view', value: 'Basic' } },
  { id: 'flow-marks', rank: 1, name: "Basic's marks of work", read: { selector: '.flow-marks' }, pressable: true, fit: 'out', names: 'keepOff', moves: 'never', shownBy: { axis: 'view', value: 'Basic' } },
  { id: 'phases-bar', rank: 1, name: "the phases' bar", read: { selector: '.ph-bar:not([data-moved])' }, pressable: true, fit: 'out', names: 'keepOff', moves: 'never', shownBy: { axis: 'view', value: 'Phases' } },
  { id: 'phases-window-moved', rank: 1, name: "the phases' window where a person moved it", read: { selector: '.ph-bar[data-moved]' }, pressable: true, fit: 'over', names: 'keepOff', moves: 'never', shownBy: { axis: 'view', value: 'Phases' } },
  { id: 'phases-chip', rank: 1, name: "what stays of the phases' window while it is put away", read: { selector: '.ph-away' }, pressable: true, fit: 'over', names: 'keepOff', moves: 'never', shownBy: { axis: 'view', value: 'Phases' } },
  { id: 'phase-plate', rank: 1, name: 'the plate that names the phase before a room', read: { selector: '.ph-plate' }, pressable: false, fit: 'over', names: 'pass', bar: 'pass', moves: 'never', shownBy: { axis: 'what is shown', value: 'presenting' } },
  { id: 'showing-count', rank: 1, name: '"Showing n of m shapes"', read: { selector: '.so-shown' }, pressable: true, fit: 'out', names: 'keepOff', bar: 'pass', moves: 'never', shownBy: brought('some shapes shown alone') },
  { id: 'presenting-bar', rank: 1, name: 'the presenting bar', read: { selector: '.modes-stage-row' }, pressable: true, fit: 'over', names: 'pass', moves: 'comesAndGoes', shownBy: { axis: 'what is shown', value: 'presenting' } },
  { id: 'mode-note', rank: 1, name: 'the note of a mode', read: { selector: '.modes-note' }, pressable: true, fit: 'over', names: 'pass', bar: 'pass', moves: 'comesAndGoes', shownBy: { axis: 'what is shown', value: 'the distraction-free build' } },
  { id: 'open-card', rank: 2, name: 'the open card of a shape or a connector', read: { selector: '.whatis-open' }, pressable: true, fit: 'over', names: 'keepOff', bar: 'pass', moves: 'never', shownBy: brought('the open card of a shape') },
  { id: 'tutorial-card', rank: 2, name: "a tutorial's card, its offer and its row", read: { selector: '.tutorial-card' }, pressable: true, fit: 'out', names: 'keepOff', moves: 'hops', shownBy: brought('a tutorial') },
  { id: 'run-debug-card', rank: 2, name: 'the card that steps a piece of work', read: { selector: '.run-debug__card' }, pressable: true, fit: 'out', names: 'keepOff', moves: 'never', shownBy: brought('a run paused at a step') },
  { id: 'watch-window', rank: 2, name: 'the watch window of a paused run', read: { selector: '.watch-window' }, pressable: true, fit: 'over', names: 'pass', bar: 'pass', moves: 'comesAndGoes', shownBy: brought('a run paused at a step') },
  { id: 'view-card', rank: 2, name: "the open view's card", read: { selector: '.factory-card' }, pressable: true, fit: 'out', names: 'keepOff', moves: 'never', shownBy: { axis: 'view', value: 'Simulate' } },
  { id: 'legend', rank: 2, name: 'the legend', read: { selector: '.factory-legend' }, pressable: true, fit: 'out', names: 'keepOff', moves: 'never', shownBy: build },
  { id: 'welcome', rank: 2, name: 'the welcome card', read: { selector: '.factory-welcome' }, pressable: true, fit: 'out', names: 'keepOff', moves: 'hops', shownBy: brought('the welcome') },
  { id: 'picture-viewer', rank: 2, name: 'the picture viewer', read: { selector: '.explain-viewer' }, pressable: true, fit: 'over', names: 'pass', bar: 'pass', moves: 'never', shownBy: brought('the picture viewer') },
  { id: 'layers-hidden', rank: 2, name: 'the list of layers hidden here', read: { selector: '.layers-hidden' }, pressable: true, fit: 'over', names: 'keepOff', moves: 'never', shownBy: brought('a layer hidden here') },
  // A link's plate is declared by the drawing and stood by the room before anything is placed (./drawn.ts); its book says where it was drawn, and is read only while no declaration stands.
  { id: 'rim-plate', rank: 4, name: "a link's plate and its arrow", read: { book: 'doors' }, pressable: true, fit: 'over', names: 'keepOff', moves: 'hops', shownBy: inside },
  { id: 'layer-eyes', rank: 4, name: "a layer's eye and pin", read: { selector: '[data-layer-eyes] button' }, pressable: true, fit: 'over', names: 'pass', bar: 'pass', moves: 'hops', shownBy: { axis: 'flat or 3D', value: '3D' } },
  { id: 'voice-sign-room', rank: 6, name: 'the sign of what the app hears, before a room', read: { selector: '.voice-sign[data-voice-room]' }, pressable: false, fit: 'over', names: 'pass', moves: 'comesAndGoes', shownBy: { axis: 'microphone', value: 'on' } },
  { id: 'layer-sign', rank: 6, name: "the layer's sign", read: { selector: '.layer-sign' }, pressable: false, fit: 'over', names: 'pass', bar: 'pass', moves: 'comesAndGoes', shownBy: brought('a layer in hand') },
  { id: 'flag-count', rank: 6, name: 'the count of flags', read: { selector: '.flag-count' }, pressable: true, fit: 'over', names: 'pass', bar: 'pass', moves: 'hops', shownBy: brought('a flag on the drawing') },
  { id: 'offers', rank: 6, name: 'what goes with a new shape', read: { selector: '.offers' }, pressable: true, fit: 'over', names: 'pass', bar: 'pass', moves: 'comesAndGoes', shownBy: brought('a shape just made') },
  { id: 'from-file-plate', rank: 6, name: 'the plate "from a file"', read: { selector: '.ff-plate' }, pressable: true, fit: 'over', names: 'pass', moves: 'comesAndGoes', shownBy: brought('a file held over the page') },
  // The sign of an agent at work never moves by itself: its own sheet stands it at the bottom right, above the view bars (src/ui/agentSign).
  { id: 'agent-sign', rank: 6, name: 'the sign of an agent at work', read: { selector: '.agent-sign' }, pressable: true, fit: 'over', names: 'pass', moves: 'comesAndGoes', shownBy: brought('an agent at work') },
  // The icons on a line are the drawing's words: the scene names each `line-sign:<connector>:<when|carries|only>` (src/scene/factory/ConnectorTags.tsx) and the table of tries reads them there; the page hands the function no box of them.
  { id: 'line-sign', rank: 7, name: 'the icons on a line', read: { scene: 'line-sign:' }, pressable: false, fit: 'over', names: 'pass', bar: 'pass', moves: 'hops', shownBy: build },
  { id: 'hover-card', rank: 8, name: 'the card at a resting pointer', read: { selector: '.whatis:not([data-pressable])' }, pressable: false, fit: 'over', names: 'pass', bar: 'pass', moves: 'comesAndGoes', shownBy: brought('a pointer resting on a shape') },
  { id: 'hover-card-held', rank: 8, name: 'the card at a pointer, once it takes presses', read: { selector: '.whatis[data-pressable]' }, pressable: true, fit: 'over', names: 'pass', bar: 'pass', moves: 'comesAndGoes', shownBy: brought('a pointer resting on a shape') },
  { id: 'watch-hover', rank: 8, name: 'the values of a stop at a resting pointer', read: { selector: '.watch-hover' }, pressable: false, fit: 'over', names: 'pass', bar: 'pass', moves: 'comesAndGoes', shownBy: brought('a pointer resting on a shape') },
] as const satisfies readonly ReadRow[]

/** Floating things the room neither places nor reads, each with why. */
export const NOT_OF_THE_ROOM = [
  { id: 'marquee', name: 'the frame of a drag that selects', why: "a gesture's, over the whole stage, gone when the hand lets go" },
  { id: 'veil', name: 'the veil while a diagram is swapped', why: "a moment's, over the whole stage" },
  { id: 'graphics-notice', name: 'the notice about graphics', why: 'it takes the whole stage when the drawing cannot be drawn' },
  { id: 'empty-hints', name: 'the hints on an empty diagram', why: 'over the whole stage, while nothing is drawn to float over' },
  { id: 'file-drop', name: 'the offer while files are held', why: "a gesture's, over the whole stage" },
  { id: 'name-editor', name: "the name's editor", why: 'it stands on the name it edits, placed by the scene at that point' },
  { id: 'canvas-colour', name: "the canvas's colour", why: 'under the drawing: it floats over nothing' },
  { id: 'tutorial-ring', name: "a tutorial's ring", why: 'of the window: it points at a control and takes no press' },
  { id: 'kit-popovers', name: "the kit's popovers, menus and tips", why: 'of the window, placed by the kit against their own anchor' },
  { id: 'dialogs', name: 'the dialogs', why: 'of the window, placed by the kit against their own anchor' },
] as const satisfies readonly { id: string; name: string; why: string }[]

export type RankedId = (typeof RANKS)[number]['id']
export type ReadId = (typeof READ_AS_FIXED)[number]['id']
/** Every thing that has a rank: a declaration names one of these. */
export type RoomId = RankedId | ReadId

/**
 * The things a message is never under, by their ids: what the room answers `messages` (the boxes in sight). They
 * are the things of the list the messages keep on the page today (`NEVER_UNDER` of src/ui/Toasts.tsx), in its
 * order; the open dialogs of that list are of the window (`NOT_OF_THE_ROOM`) and stay with the messages' own rule.
 * A thing gets its word of that list with its own cut, and its id is laid here in the same step: the two lists
 * are held equal on every base by src/stageRoom/tries/messagesKeepOff.test.ts.
 */
export const MESSAGES_NEVER_UNDER: readonly RoomId[] = [
  'selection-bar',
  'run-debug-card',
  'open-card',
  'hover-card-held',
  'offers',
  'mode-note',
  'flag-count',
  'phase-plate',
  'voice-sign-room',
  'agent-sign',
]

const BAR_PASSES: ReadonlySet<string> = new Set(READ_AS_FIXED.filter((row: ReadRow) => row.bar === 'pass').map((row) => row.id))

/** Whether the bar over a selection passes over a read thing: its row says so. */
export function barPasses(id: ReadId): boolean {
  return BAR_PASSES.has(id)
}

/** Whether a thing passes over a read thing: the bar over a selection alone, where the read thing's row says so; every other thing keeps off them all. */
export function passesOver(thing: RoomId, read: ReadId): boolean {
  return thing === 'selection-bar' && barPasses(read)
}

/**
 * Whether a thing the drawing draws gives way to a read thing (a link's plate): to one of
 * its own rank, and to one ranked before it that the drawing's words and plates keep off; to nothing else, and
 * never to itself.
 */
export function givesWayOnDrawing(thing: ReadId, read: ReadId): boolean {
  if (thing === read) return false
  const row: ReadRow = READ_AS_FIXED.find((one) => one.id === read)!
  const own = rankOf(thing)
  return row.rank === own || (row.rank < own && row.names === 'keepOff')
}

/** Whether a thing takes a place that crosses another shape's picture only where no place of any of its sizes is clear of them: the bar over a selection, near its shape, and the sign of what the app hears, anywhere along its edges. */
export function keepsClearOfPictures(thing: RoomId): boolean {
  return thing === 'selection-bar' || thing === 'voice-sign'
}

/** The key of a thing's place: its row's id, with its own key where its row has several things at once (each link's plate). */
export function placeKey(thing: { id: RoomId; key?: string }): string {
  return thing.key === undefined ? thing.id : `${thing.id}:${thing.key}`
}

const RANK_OF: ReadonlyMap<string, number> = new Map([...RANKS, ...READ_AS_FIXED].map((row) => [row.id, row.rank]))

/** A thing's rank: the lower is placed first. */
export function rankOf(id: RoomId): number {
  return RANK_OF.get(id) as number
}
