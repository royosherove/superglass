import { create } from 'zustand'
import type { StoreApi, UseBoundStore } from 'zustand'
import { nameOnOneLine } from '../api/labelSaid'
import { shortcutLabel } from '../commands/registry'
import { trailOf } from '../model/diagrams'
import { BUILT_IN_SCENARIOS, DEFAULT_FACTORY_DOC, factoryOf, hasLoad, runsFrom, scenarioIdFromOutside, scenariosOf } from '../model/factory'
import type { Tone } from '../model/factory'
import { saysNoWork } from '../model/saysNoWork'
import { phasesOf } from '../model/phases'
import { STEP_NO_RUN_READS, stepWithout, type StepNoRunReads } from '../model/stepFields'
import type { ArchDocument, DiagramContent, EdgeRef, FactoryRun, ID, NodeItem, NodeRef, Phase, RunSummary, Scenario, ScenarioChange, ScenarioStart, Seconds, StationId, WhatIf } from '../model/types'
import { bridge } from '../scene/bridge'
import { stageIsAReaders } from '../scene/readersStage'
import { browserKey, readItem, writeItem } from '../store/browserMemory'
import { docOnStage } from '../store/docOnStage'
import { useDoc } from '../store/docStore'
import { breakpointsNow, glideSince } from '../store/runDebug'
import { useUI } from '../store/uiStore'
import type { Finding } from './advice/types'
import { runRefused, runTried } from './begunByAList'
import * as engine from './engine'
import type { Beat, Cursor, FactoryGraph, FactoryProblem, RunReader, SimulateOptions, Simulation } from './engine'
import { readLens } from './lenses'
import type { LensReading } from './lenses/types'
import { movieDrives } from './movie/driving'
import { playingInstead } from './movie/edit'
import { changedShape, groundOf, heldLongest, waitingAt } from './waits'
import type { Constraint, Stop, TriedRun } from './waits'
import { describeDifference } from './words/delta'
import type { ChipState } from './words/headline'
import { lessMotionHoldsPlay } from './words/nothingPlays'
import { readingSeconds } from './words/reading'

/**
 * The run on the stage and its playback (docs/design/ai-factory-core.md, 4.2 and 4.3): the piece between the
 * engine and everything that shows a run.
 *
 * - `useRun`: what the four views and the shell read and drive. It changes a few times a second while
 *   something plays, so it is kept apart from `useUI`.
 * - `playhead()`, `runReader()`, `baselineReader()`, `graphOfRun()`: this frame's values, for the stage
 *   contract (stage.ts) and for a view's own frame callbacks.
 * - `snapshotPlayback()` / `restorePlayback()`: for exporters.
 *
 * The playhead itself is not state: it moves every frame, in `advancePlayback` (playback.ts) and nowhere else,
 * and is published to the store ten times a second. A run is made when it is needed, follows the document and
 * the scenario in hand, and is dropped when another document comes onto the stage.
 */

export interface Callout {
  id: string
  at: { node: ID } | { edge: ID } | { item: number }
  text: string
  title?: string
  tone?: Tone
  /**
   * Whose plate it is: the owner it was given under to `setCallouts(owner, …)` ('story', 'simulate' …). Filled by
   * the store and never written by a caller: what a caller writes here is replaced.
   */
  owner?: string
}

/** The two parts of a scenario a run can be of (2.3): the lead, one piece of work; the load, everything it sends. */
export type RunPart = 'lead' | 'load'

/**
 * What the run on the stage is set beside. As built, and one more: a record in hand ("Before my last change";
 * later, a run that was opened). One contract for every view.
 */
export type CompareWith =
  | null
  | 'asDrawn'                             // the scenario without its own changes and without the what-if
  | 'noWhatIf'                            // the scenario with its own changes and no what-if
  | { whatIf: ID }                        // another what-if of the scenario
  | { kept: ID }                          // a kept run: its totals, and its record when it can be worked out again
  | { run: FactoryRun; name: string }     // new: a record in hand

export interface RunState {
  /** The run on the stage; null before the first one. */
  run: FactoryRun | null
  /** Which part of the scenario is on the stage (2.3). */
  part: RunPart
  /**
   * True while the part is the lead only because the scenario's load is not worked out unasked on the drawing in
   * hand, in which nothing says how work runs: a view that keeps the part finds the load again once a drawing
   * says work. A choice of part (`setPart`, a view that says its own) ends it.
   */
  leadUnasked: boolean
  /** none: no run yet. working: being worked out. ready. old: the factory or the scenario changed since. */
  status: 'none' | 'working' | 'ready' | 'old'
  /**
   * How far the run that is being worked out has come, from 0 to 1 in hundredths; null when none is being
   * worked out, and when nobody can say how long the run will be (one piece of work with no length set goes on
   * until the work has ended).
   */
  progress: number | null
  /**
   * What is wrong with the factory and the scenario in hand, as the engine finds it: its own list, unworded, for
   * tests and scripts. What the strip, the marks and Build's list read is `advice`.
   */
  problems: readonly FactoryProblem[]
  /**
   * What advice finds in the drawing and the scenario in hand (8.5): what the strip, the marks and Build's list
   * read. `problems` (as built) stays beside it as the engine's own list, unworded, for tests and scripts:
   * nothing on screen reads it any more.
   */
  advice: readonly Finding[]
  /** What the last edit that changed the run did (5.4). */
  lastChange: { say: string; before: FactoryRun; at: number } | null
  /**
   * What the run is compared with, or null. Its totals are always there; the whole record only when it can be
   * worked out: the same scenario as drawn, with no what-if or with another, or a kept run whose basis still
   * holds and whose record, worked out again, comes to the totals that were kept (a run kept with a what-if on
   * the stage, or with work sent or a fault dropped in by hand, does not: it has its totals only). A long
   * record is worked out a slice each frame, after the run itself: `run` is null until it is whole (and for
   * 'asDrawn' the totals are of the record so far, which has none before its end). `whatIf`: the what-if the
   * other run was worked out with, when `what` is 'whatIf'; null otherwise. A record worked out with a what-if
   * follows that what-if: it is worked out again a moment after the what-if is edited, the run on the stage
   * left as it is. And: `what` may be 'run' (a record in hand, as it was given), and `name` says what the other
   * run is called ("No what-if", "Before my last change").
   */
  comparing: { what: 'asDrawn' | 'noWhatIf' | 'whatIf' | 'kept' | 'run'; whatIf?: ID | null; name: string; summary: RunSummary; run: FactoryRun | null } | null
  /**
   * The what-if on the stage: the id of one of `openScenario().whatIfs`, whose changes the run is worked out
   * with, each for the whole run. Null = none. Back to null when another scenario or another document is taken
   * in hand, and when the scenario no longer has it.
   */
  whatIf: ID | null
  playing: boolean
  /** How the playhead moves: from beat to beat, or in time. Each view sets its own when it opens. */
  motion: 'beats' | 'time'
  /** The playhead in scenario seconds, as last published (ten times a second). For this frame's, call `playhead()`. */
  time: Seconds
  /** The beat the playhead is in; -1 before the first. And how many there are. */
  beat: number
  beats: number
  /** Multiplier on the pace: 0.25, 0.5, 1, 2, 4, 8, 16. */
  speed: number
  /** The piece of work being followed; null = the first. */
  followCase: number | null
  /**
   * True while the camera is held: on the piece of work that is followed, or with nothing followed on the step
   * of the lead (6.7). False when a piece of work was taken in hand without the camera (`follow(id, { camera:
   * false })`), after `follow(null)` and `holdCamera(false)`, and from the moment the person pans, orbits or
   * zooms. Another scenario in hand lets go of what is followed and not of the hold.
   *
   * As built, with one more case. The camera is held on what is followed; 8, the bar's Follow and presenting
   * turn it on, a pan, an orbit or a zoom by the person turns it off. As built it was false while nothing was
   * followed; it may now be true then, and holds the step of the lead in view (6.7).
   */
  cameraHeld: boolean
  /** The groups of the lens that are lit alone; null = all of them. */
  lensGroups: readonly string[] | null
  /**
   * The bottleneck of the scenario's load (ai-factory-toc.md, T9.4), from its record while one is held (5.3),
   * whichever part is on the stage. Null: none is held, or no view has handed the reading in (`registerConstraint`).
   */
  constraint: Constraint | null
  /**
   * Every whole record of this load the runtime has held since the drawing last changed, the newest last: 32 at
   * most. The one on the stage and the one it is compared with; a record that is still growing writes none.
   */
  tried: readonly TriedRun[]
  /** The shapes and connectors that are lit: everything else steps back. Null = nothing is singled out. */
  spotlight: { nodes: readonly ID[]; edges: readonly ID[] } | null
  /** Light what the current beat touches, when no view has set a spotlight of its own. */
  lightBeats: boolean
  callouts: readonly Callout[]
  /** The words at the bottom of the stage; null for none. `size`: 'large' for an audience. `tone`: the colour of its edge. */
  caption: { title?: string; text: string; size?: 'normal' | 'large'; tone?: Tone } | null
  /**
   * True while the run on the stage is of the open inner diagram alone, because no work reaches that diagram
   * from outside in this scenario (3.6, I7). The run chip says so.
   */
  alone: boolean
  /** True while the run on the stage was handed in (`load`): a record from outside. It is never worked out again. */
  handed: boolean

  play: () => void
  pause: () => void
  toggle: () => void
  /** Pauses and goes back to the start. */
  restart: () => void
  /** The next beat, or in time the next thing that happens. */
  stepForward: () => void
  stepBack: () => void
  seek: (time: Seconds) => void
  seekBeat: (index: number) => void
  setSpeed: (speed: number) => void
  faster: () => void
  slower: () => void
  setMotion: (motion: 'beats' | 'time') => void
  /**
   * Follows a piece of work: the camera stays on it, the beats are its hops, Observe shows its trace. With
   * `camera: false` it is taken in hand and the camera is left where it is, as if the person had taken the
   * camera back; asking again without the option holds the camera on it.
   */
  follow: (caseId: number | null, opts?: { camera?: boolean }) => void
  /**
   * Holds the camera (true), lets it go (false), or the other of the two (no argument). What is followed stays
   * as it is; with nothing followed the hold keeps the step of the lead in view (6.7).
   */
  holdCamera: (on?: boolean) => void
  /**
   * One more piece of work now, from the selected source or the first one. The run is worked out again with it
   * a moment after the last such change (5.5); what has been seen stays as it was (R18), only what comes after
   * can differ. It lives through an edit, a what-if and a change of part, until `clearExtra`, another scenario
   * in hand or another document (5.3); sent from a shape that is deleted, it goes with the shape.
   */
  sendOne: (at?: ID) => void
  /** A change from now on (a fault dropped in while watching), in the same way, and for as long. */
  changeNow: (change: ScenarioChange) => void
  /** Works the run out again; `reseed` with other luck; `seed`: with that luck; the scenario's own number takes the choice away. */
  rerun: (opts?: { reseed?: boolean; seed?: number }) => void
  /**
   * Compares the run on the stage with another: the same scenario as drawn ('asDrawn': neither its changes nor
   * a what-if), the same scenario with no what-if ('noWhatIf': its own changes and what was dropped in stay),
   * with another of its what-ifs, or with a kept run (`{ kept: id }`, or the id alone). Null stops comparing.
   * A run is not compared with itself: 'noWhatIf' with no what-if on the stage, and the what-if that is on the
   * stage, are left as nothing asked. As built, taking the wider union: a record in hand (`{ run, name }`) is
   * set beside the run as it is, nothing worked out. An id alone is still a kept run. Asked while the run is old
   * and about to be worked out again (a what-if just put on the stage), the other record is beside it at once
   * and the run is not worked out early: it follows a moment after the last change (5.5).
   */
  compare: (what: CompareWith | ID) => void
  /**
   * A person's own choice of part ("Reading" in Observe's tab). Pauses and swaps: the record of the other part
   * comes back at once, the same record on its own playhead, while the factory, the scenario and the what-if
   * are the same; else it is worked out a moment from now, from its start. The load only while the scenario in
   * hand has one.
   */
  setPart: (part: RunPart) => void
  /**
   * What the open view plays (`FactoryViewParts.part`). The store sets `part` from it at once ('load' only when
   * the scenario has a load, 'keep' leaves it), and again whenever another scenario is taken in hand or the
   * scenario in hand gains or loses its load (5.3). Lifecycle calls it when a view opens; nothing else does.
   */
  wantPart: (part: RunPart | 'keep') => void
  /** Takes out what `sendOne` and `changeNow` added. */
  clearExtra: () => void
  setLensGroups: (groups: readonly string[] | null) => void
  /** Makes the run of the part on the stage when there is none, and does nothing else. What lifecycle calls for a view that needs a run (5.3). */
  ensure: () => void
  /**
   * Puts a what-if of the scenario in hand on the stage, or none (null, or an id the scenario does not have).
   * The run is worked out again with it a moment after the last such change (5.5), the playhead kept; work sent
   * and changes dropped in by hand stay. A what-if the engine cannot take is not left on the stage. With
   * nothing else compared it is set beside the same run with no what-if, unasked (5.3), unless the person
   * turned comparing off. What the run was compared with stays, unless it is now the run itself ("No what-if"
   * with none on the stage, or the what-if just put there): that stops.
   */
  setWhatIf: (id: ID | null) => void
  /** Keeps this run's summary in the document. */
  keep: (name?: string) => void
  setSpotlight: (spotlight: RunState['spotlight']) => void
  setLightBeats: (on: boolean) => void
  /** Replaces the callouts of one owner ('story', 'simulate' …); an empty list removes them. */
  setCallouts: (owner: string, callouts: readonly Callout[]) => void
  setCaption: (caption: RunState['caption']) => void
  /**
   * Puts a whole record on the stage as it is: read on the drawing as it stands now, nothing worked out. What
   * was being worked out stops; what the run was compared with, work sent and changes dropped in by hand,
   * "After your change" and what was followed are let go; the what-if on the stage is put aside and is back
   * after `unload`. `keep`: the playhead stays at its moment as far as the record goes (the same record placed
   * again); otherwise it goes to the start. False, and nothing changes, in Basic. Whoever hands a record in has
   * checked it: `load` reads it and does not judge it.
   */
  load: (run: FactoryRun, opts?: { keep?: boolean }) => boolean
  /** Takes a handed run off the stage: no run, `status: 'none'`. Whoever shows a run asks for one (`ensure`). */
  unload: () => void
}

/** Why a thing that changes a simulated run is not done to a handed one: each as a greyed row says a reason, with no full stop. */
export const HANDED_REFUSALS: { again: string; whatIf: string; send: string; keep: string; compare: string } = Object.freeze({
  again: 'A recorded run happened once: it cannot be run again',
  whatIf: 'A what-if changes a simulated run: close the recorded run first',
  send: 'Work cannot be sent into a recorded run',
  keep: 'A recorded run is kept as a file: Save this run as a file',
  compare: 'A recorded run is not worked out, so there is no other run of it to compare with',
})

/* ------------------------------------------------------------------ the numbers */

/** The speeds the playback offers, slowest first. */
export const RUN_SPEEDS: readonly number[] = [0.25, 0.5, 1, 2, 4, 8, 16]
/** At speed 1 a run in time plays in about this many seconds of watching, however long it is. */
export const WATCH_SECONDS = 45
/** Seconds of watching a beat takes to glide in, at speed 1. */
export const BEAT_SECONDS = 0.9
/** Seconds of watching the playback rests on each beat while it plays in beats, with no caption on the stage. */
export const BEAT_REST = 1.2
/**
 * With a caption on the stage the rest is as long as the caption takes to read: a second, and a second more for
 * every 17 characters, between a second and a half and nine. Speed divides it; it is never under `BEAT_REST`.
 */
export const CAPTION_REST = { base: 1, charsPerSecond: 17, least: 1.5, most: 9 } as const

/**
 * Seconds of watching the playback rests on a beat while it plays in beats: `BEAT_REST` with no caption on the
 * stage, and with one as long as it takes to read (`CAPTION_REST`), divided by the speed and never under
 * `BEAT_REST`.
 */
export function beatRest(caption: RunState['caption'], speed = 1): number {
  const text = caption?.text.trim() ?? ''
  if (text.length === 0) return BEAT_REST
  // One function says how long words take to read (`readingSeconds` in words/reading.ts): `CAPTION_REST` are its numbers.
  return Math.max(BEAT_REST, readingSeconds(text) / (Number.isFinite(speed) && speed > 0 ? speed : 1))
}
/** Seconds of watching an item that has just arrived is still seen gliding along its connector, in time. */
export const GLIDE_SECONDS = 0.6
/** Milliseconds after the last change of the factory or the scenario before the run is worked out again. */
export const REDO_DELAY = 250

/** A run is worked out at once when it takes no more than this; a longer one goes on a slice each frame. */
const FIRST_SLICE = { events: 60_000, ms: 14 }
const FRAME_SLICE = { events: 12_000, ms: 7 }
const SLICE_STEP = 4_000
/** While a run is still being worked out its record is read again no more often than every so many slices. */
const READ_AGAIN_AFTER = 30

/** How each view's playhead moves when the view opens. */
function motionOf(view: string): 'beats' | 'time' {
  return view === 'simulate' || view === 'observe' || view === 'bottleneck' ? 'time' : 'beats'
}

/* ------------------------------------------------------------- what is not state */

/**
 * Where the playhead is right now. Moved by `advancePlayback` every frame and set by a seek or a step; the
 * store's `time` and `beat` are what was last published of it.
 */
interface Head {
  /** Scenario seconds. */
  time: Seconds
  /** The beat in hand; -1 before the first. */
  beat: number
  /** How far the beat in hand has glided in: 0 it begins, 1 everything has arrived. */
  progress: number
  /** Seconds of watching rested on the beat in hand, while playing in beats. */
  rested: number
}

const head: Head = { time: 0, beat: -1, progress: 1, rested: 0 }

const NO_BEATS: readonly Beat[] = Object.freeze([])

/**
 * Where the playhead stood in steps when the motion last became time: the list of beats it counted in, its
 * moment and its beat. In time the playhead is a moment and nothing else, and two places in steps can be one
 * moment: the start, before the first step, and the first step (both 0 s), or two steps that begin together.
 * While the list and the moment are still the same, the playhead goes back to the beat it stood on (a view that
 * moves in time was opened and left again; the part that was put aside meanwhile, 2.3). Null for none.
 */
let leftSteps: { beats: readonly Beat[]; time: Seconds; beat: number } | null = null

/** The beat the playhead stood on in steps, while the motion is time and it has not moved since; null when it has, or never was in steps. */
function beatLeft(): number | null {
  if (leftSteps === null || useRun.getState().motion !== 'time') return null
  return leftSteps.beats === beatList && leftSteps.time === head.time ? clamp(leftSteps.beat, -1, beatList.length - 1) : null
}

/** A graph for a document the engine cannot read: nothing takes part, nothing is wrong, nothing to run. */
const EMPTY_GRAPH: FactoryGraph = Object.freeze({
  stations: new Map(),
  links: new Map(),
  zones: new Map(),
  kinds: new Map(),
  entries: [],
  office: DEFAULT_FACTORY_DOC.office,
  problems: [],
  basis: '',
})

/** A graph with the drawing it was read from: it is read anew only for another drawing. */
interface GraphRead {
  doc: ArchDocument | null
  graph: FactoryGraph
}
/** What the panels and the commands read, and what a run reads where its drawing is another. */
const drawnGraph: GraphRead = { doc: null, graph: EMPTY_GRAPH }
const runDrawingGraph: GraphRead = { doc: null, graph: EMPTY_GRAPH }
/** The open diagram of the drawing that a run is of, read alone as if it were the main one. */
const openAloneGraph: GraphRead & { root: ID | null } = { doc: null, root: null, graph: EMPTY_GRAPH }

/** The reader of the run on the stage, and of the record it is compared with. */
let reader: RunReader | null = null
let baseline: RunReader | null = null
let beatList: readonly Beat[] = NO_BEATS
/** The graph the run on the stage was worked out on: the document's, or the open inner diagram's alone. */
let runGraph: FactoryGraph | null = null
/** The reader of each record, made once: a reader takes in what is new while its record grows. */
const readers = new WeakMap<FactoryRun, RunReader>()

function readerOf(record: FactoryRun, source: FactoryGraph): RunReader {
  let known = readers.get(record)
  if (!known) {
    known = engine.readRun(record, source)
    readers.set(record, known)
  }
  return known
}

/** What the run on the stage was made from: when any of it no longer holds, the run is old. */
interface Made {
  basis: string
  scenarioId: ID
  /** What the run depends on of the scenario and of the what-if on the stage, with the scenario's id and without. */
  whole: string
  content: string
  /** What the scenario itself says of a run, with no what-if: while it holds, what was sent and changed by hand stays. */
  own: string
  /** Everything the scenario says, its words included: the record's copy of it is kept saying the same. */
  said: string
  /** The inner diagram the run is of, alone (I7); null for a run of the whole document. */
  root: ID | null
  /** The part of the scenario the run is of (2.3): a run of the other part is not the run that is wanted. */
  part: RunPart
  /** The luck it was asked with (null: the scenario's own) and what was sent and dropped in by hand then, as text to compare. */
  seed: number | null
  sent: string
}
let made: Made | null = null

/**
 * What is kept of the part of the scenario that is off the stage (2.3, 5.3): its record, the graph it was worked
 * out on, what it was made from, and its own playhead and what was followed in it. It comes back at once, the
 * same record, for as long as the factory, the scenario (not its words), the what-if, the luck and what was
 * sent stay the same; an edit drops it. A run of an inner diagram alone (I7) is never kept.
 */
interface Aside {
  part: RunPart
  record: FactoryRun
  graph: FactoryGraph
  made: Made
  head: Head
  followCase: number | null
}
let aside: Aside | null = null

/**
 * What was put aside when a record from outside first came onto the stage (`useRun.load`), kept for as long as
 * one is there: the scenario that was in hand then, and the what-if that was on the stage, which is back after
 * `unload` when that scenario is still in hand and still has it. Null while no run was handed in.
 */
let handedIn: { scenarioId: ID; whatIf: ID | null } | null = null
/**
 * Set while `load` puts its record on the stage: what the store says with that record, written with it in one
 * write (`adopt`), so that no listener sees a handed record beside what belonged to the run before it.
 */
let handing: Pick<RunState, 'handed' | 'constraint' | 'comparing' | 'lastChange' | 'whatIf' | 'progress' | 'playing'> | null = null

/** The graph each record was worked out on: a record in hand is read on its own graph, whatever the drawing is now. */
const graphs = new WeakMap<FactoryRun, FactoryGraph>()

/**
 * The record that stood whole when an edit made the run old, and what it was a run of: when the run stands
 * whole again for the same scenario, part and what-if, the two are what "After your change" compares (5.4).
 * `root`: the inner diagram it was a run of, alone (I7); null for a run of the whole document. A run of a diagram
 * alone is another run than the whole document's (2.5), so nothing is said across the two.
 */
let editBefore: { record: FactoryRun; scenarioId: ID; part: RunPart; whatIf: ID | null; root: ID | null } | null = null

/**
 * What was asked by hand since the run that stands (a what-if, a part, work sent, a fault dropped in): each is
 * worked out a moment after the last of them (5.5), and taken back, newest first, when the run cannot be
 * worked out with it.
 */
let asked: Array<{ undo: () => void; say: string }> = []

/** The scenario for which the person turned comparing off while a what-if was on the stage (5.3); null for none. */
let compareOffFor: ID | null = null

/** Set while a run is made because another diagram came onto the stage: the stage stays where the person put it. */
let keepStage = false

/** A run that is still being worked out, a slice a frame. */
interface Job {
  simulation: Simulation
  light: boolean
  graph: FactoryGraph
  scenario: Scenario
  /** The inner diagram it is of, alone (I7); null for the whole document. */
  root: ID | null
  /** The playhead stays where it is when the record comes onto the stage. */
  keep: boolean
  /**
   * Its record is on the stage, as far as it goes. False while the record before it still is: a run that is
   * worked out again takes the stage once it reaches the playhead, so the playhead never has to go back for it.
   */
  shown: boolean
  /** How far the record must have come before it is next looked at for its beats. */
  lookAt: Seconds
  slicesSinceRead: number
  /** How many spans the record had when its beats were last read. */
  readSpans: number
}
let working: Job | null = null
/** How far the playhead may go in the record on the stage: its end, or as far as it was complete when last read. */
let stageLimit = 0
/** The inner diagram the record on the stage is of, alone; null for a run of the whole document. */
let stageRoot: ID | null = null
/** True when the record on the stage is worked out to its end. */
let stageDone = false
/**
 * True from when a run is asked for until it stands whole on the stage. A change of the factory drops the rest
 * of a run that is being worked out; should the change be taken back, the run is still owed.
 */
let owed = false

/** The record a run is compared with, while it is still being worked out: a slice each frame, after the run itself. */
interface BaselineJob {
  simulation: Simulation
  light: boolean
  graph: FactoryGraph
  scenario: Scenario
  options: SimulateOptions
  /** A kept run's summary; null when the run is compared with a record worked out for it. */
  kept: RunSummary | null
  /** What the summary of a record worked out for it is called. */
  name: string
  /** What the other run is called beside the run on the stage (`comparing.name`): "No what-if", a what-if's or a kept run's own name. */
  called: string
  /** Which run it is: the factory as drawn, the scenario with no what-if, with another what-if (and which), or a kept run. */
  what: 'asDrawn' | 'noWhatIf' | 'whatIf' | 'kept'
  whatIf: ID | null
  /**
   * What it was started with, for `ranKey`: what was sent by hand then, and what the scenario and the what-if
   * it has in said of a run then. Null for a kept run, which is a run of another time.
   */
  from: { sent: string; content: string } | null
}
let comparingJob: BaselineJob | null = null
/**
 * What the what-if a run is compared with said of a run when that comparison was started (`whatIfKey`); null
 * for every other comparison. When the what-if says something else, the record beside the run is worked out
 * again (`followCompared`).
 */
let comparedKey: string | null = null
let compareTimer: ReturnType<typeof setTimeout> | null = null

/**
 * Work sent and changes made while watching, on top of the scenario's own. They live through an edit, a
 * what-if and a change of part, until `clearExtra`, another scenario in hand or another document (5.3). They
 * belong to the run they were made in: the whole document's (null), or an inner diagram's that is run alone
 * (I7), by its id.
 */
interface Extras {
  starts: ScenarioStart[]
  changes: ScenarioChange[]
}
const extrasByRoot = new Map<ID | null, Extras>()

function extrasOf(root: ID | null): Extras {
  let extras = extrasByRoot.get(root)
  if (!extras) {
    extras = { starts: [], changes: [] }
    extrasByRoot.set(root, extras)
  }
  return extras
}

/**
 * The most pieces of work that a program sends into one run (`sendOneAsked`), wherever its playhead stands. A
 * person follows one piece and reads a line of a few dozen on a stage; the engine takes far more
 * (`ENGINE_LIMITS`), so the number is what a stage still shows. The key of the person is not counted.
 */
export const ASKED_WORK_IN_RUN = 50

/** The pieces of work that a program sent, among those that were sent by hand: each goes with the extras that hold it. */
const askedStarts = new WeakSet<ScenarioStart>()
/** The piece of work that `sendOne` took last. */
let tookLast: ScenarioStart | null = null
const lastTaken = (): ScenarioStart | null => tookLast

/**
 * How many pieces of work that a program sent are in the run on the stage. They stay in it while it is played,
 * moved, started over or worked out again, and go where what was sent by hand goes (`Extras`): with another
 * scenario in hand, another document, a recorded run that is opened, or the shape that a piece was sent from.
 */
function askedInRun(): number {
  return extrasByRoot.get(stageRoot)?.starts.filter((start) => askedStarts.has(start)).length ?? 0
}

/**
 * One piece of work for a program. It is sent by `press`, the command of the person, so that every sentence of
 * that command holds; `press` answers whether the command ran. 'full' where the run holds `ASKED_WORK_IN_RUN`
 * pieces that a program sent: nothing is pressed then. Else what became of the piece: the store took it, the
 * command ran and the store took none, or the command did not run.
 */
export function sendOneAsked(press: () => boolean): 'taken' | 'notTaken' | 'notPressed' | 'full' {
  if (askedInRun() >= ASKED_WORK_IN_RUN) return 'full'
  tookLast = null
  if (!press()) return 'notPressed'
  const took = lastTaken()
  if (took === null) return 'notTaken'
  askedStarts.add(took)
  return 'taken'
}

/** What was sent and dropped in by hand for a run of that root, as text to compare; '' for nothing. */
function sentKey(root: ID | null): string {
  const sent = extrasByRoot.get(root)
  return sent && (sent.starts.length > 0 || sent.changes.length > 0) ? JSON.stringify(sent) : ''
}

/** The content of one diagram of the document, whichever diagram is open: the main one for no id. */
function contentAt(doc: ArchDocument, diagram: ID | undefined): DiagramContent | null {
  if (diagram === undefined) return doc.trail && doc.trail.length > 0 ? doc.trail[0] : doc
  if (doc.openDiagramId === diagram) return doc
  return doc.trail?.find((frame) => frame.diagramId === diagram) ?? doc.diagrams?.[diagram] ?? null
}

function refExists(doc: ArchDocument, ref: NodeRef | EdgeRef): boolean {
  const content = contentAt(doc, ref.diagram)
  if (!content) return false
  return 'node' in ref ? ref.node in content.nodes : ref.edge in content.edges
}

/** What was sent from a shape that is gone, and a change of a shape or a connector that is gone, go with it (5.3). */
function pruneExtras(doc: ArchDocument): void {
  for (const extras of extrasByRoot.values()) {
    if (extras.starts.length === 0 && extras.changes.length === 0) continue
    extras.starts = extras.starts.filter((start) => refExists(doc, start.at))
    extras.changes = extras.changes.filter((change) => 'concept' in change.target || refExists(doc, change.target))
  }
}
/** Other luck, asked for with `rerun({ reseed: true })`; null = the scenario's own seed. */
let seedOverride: number | null = null

let redoTimer: ReturnType<typeof setTimeout> | null = null
let sliceTimer: ReturnType<typeof setTimeout> | null = null
/** How many slices the frames have worked: the timer works one only when no frame did since it was set. */
let frameSlices = 0

/** Changes whenever the picture may have (see `pictureRevision` in playback.ts). */
let revision = 0
/** Seconds of watching since the playhead was last published. */
let sincePublish = 0

/** How many times a run was dropped because another document came onto the stage. */
let drops = 0

const calloutsByOwner = new Map<string, readonly Callout[]>()
/** How many times something was asked to be followed: each time the camera is held on it afresh. */
let followAsks = 0

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value))
}

/**
 * The system asks for less motion, and nobody is recording: an export is not watched, so it moves as always.
 * Nor while a movie drives the camera: the person was asked first and chose to play it.
 */
export function reducedMotion(): boolean {
  if (useUI.getState().exporting || movieDrives()) return false
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** The command that puts a run at the next breakpoint, by its id in the list of commands: Play names its key. */
const JUMP_TO_BREAKPOINT = 'debug.toBreakpoint'

/** Says something to the person once: the same words are not stacked on a toast that is still up. */
function say(message: string, tone: 'info' | 'error' = 'info'): void {
  const ui = useUI.getState()
  if (!ui.toasts.some((toast) => toast.message === message)) ui.toast(message, tone)
}

/** Asks the scene for a frame. The scene may not be there yet, or be a stand-in that cannot be woken. */
function wake(): void {
  const root = bridge.root
  if (typeof root?.invalidate === 'function') root.invalidate()
}

function touch(): void {
  revision++
  wake()
}

/* --------------------------------------------------------- the scenario in hand */

/** The scenario in hand, resolved: the one `useUI.scenarioId` names, else the document's first, else the first built-in one. */
export function openScenario(): Scenario {
  const all = scenariosOf(useDoc.getState().doc)
  const id = useUI.getState().scenarioId
  return (id === null ? undefined : all.find((scenario) => scenario.id === id)) ?? all[0]
}

/** The built-in scenario `editableScenario` is copying into the document at this moment; null otherwise. */
let copying: ID | null = null
/** The copies `editableScenario` made, each with the built-in scenario it is a copy of: an undo takes such a copy away again, a redo brings it back. */
const copies = new Map<ID, ID>()

/**
 * The id of a scenario that can be edited: for a scenario of the document, the id as it is; a built-in one is
 * copied into the document first, the copy becomes the scenario in hand and its id is returned. The movies of
 * the built-in scenario play the copy from then on. The copy and its movies are one undo step: a part of the
 * gesture of whoever asked while one is open, a gesture of their own otherwise.
 */
export function editableScenario(id: ID): ID {
  const builtIn = BUILT_IN_SCENARIOS.find((scenario) => scenario.id === id)
  if (!builtIn || factoryOf(useDoc.getState().doc).scenarios.some((scenario) => scenario.id === id)) return id
  const { id: _builtInId, ...rest } = builtIn
  // The copy is the scenario it was copied from, now in the document: the run on the stage goes on being of it
  // (`refresh`). Said here, by the one who makes it: a scenario that merely reads the same (a duplicate a person
  // made) is another scenario in hand (5.3).
  copying = id
  const store = useDoc.getState()
  const asked = store.inGesture()
  if (!asked) store.begin()
  try {
    const copy = store.addScenario(structuredClone(rest))
    const movies = useDoc.getState().doc.factory?.movies ?? []
    const following = playingInstead(movies, id, copy)
    if (following !== movies) store.setMovies(following)
    copies.set(copy, id)
    useUI.getState().setScenario(copy)
    return copy
  } finally {
    if (!asked) store.commit()
    copying = null
  }
}

/**
 * True when the scenario in hand is the one a run was made of under its other id: the copy `editableScenario`
 * makes of a built-in scenario, or, after an undo of that copy, the built-in one again.
 */
function sameScenario(ranOf: ID, inHand: ID): boolean {
  return copying === ranOf || copies.get(inHand) === ranOf || copies.get(ranOf) === inHand
}

/** The scenario the what-if on the stage is of: another scenario in hand has no what-if on the stage. */
let whatIfScenario: ID | null = null

/** The what-if on the stage, when the scenario has it; null for none. */
function stagedWhatIf(scenario: Scenario): WhatIf | null {
  const id = useRun.getState().whatIf
  if (id === null || whatIfScenario !== scenario.id) return null
  return scenario.whatIfs?.find((whatIf) => whatIf.id === id) ?? null
}

/** A what-if's changes as a run takes them: each holds for the whole run, whatever its `from` and `until` say. */
function forWholeRun(changes: readonly ScenarioChange[] | undefined): ScenarioChange[] {
  return (changes ?? []).map(({ from: _from, until: _until, ...change }) => change)
}

const whatIfKeys = new WeakMap<WhatIf, string>()

/** What a what-if says of a run, as text to compare: its changes as a run takes them, without their words or its name. */
function whatIfKey(whatIf: WhatIf): string {
  let key = whatIfKeys.get(whatIf)
  if (key === undefined) {
    key = JSON.stringify(forWholeRun(whatIf.changes).map(({ say: _say, ...change }) => change))
    whatIfKeys.set(whatIf, key)
  }
  return key
}

/** What the summary of a record that is worked out for the run on the stage is called. */
function comparedName(scenario: Scenario, what: 'asDrawn' | 'noWhatIf' | 'whatIf', other: Pick<WhatIf, 'name'> | null): string {
  return `${scenario.name}, ${what === 'asDrawn' ? 'as drawn' : other ? other.name : 'no what-if'}`
}

/** What that record is called beside the run on the stage (`comparing.name`): "As drawn", "No what-if", or the what-if's own name. */
function comparedCalled(what: 'asDrawn' | 'noWhatIf' | 'whatIf', other: WhatIf | null): string {
  return what === 'asDrawn' ? 'As drawn' : other ? other.name : NO_WHAT_IF
}

/** What a scenario says, as text to compare. */
interface ScenarioKey {
  /** Everything it says, its words included. */
  said: string
  /** What a run depends on: the scenario without its words, and the changes of the what-if on the stage. With the scenario's id, and without. */
  whole: string
  content: string
  /** The same without any what-if. */
  own: string
}

const scenarioKeys = new WeakMap<Scenario, { staged: ID | null; key: ScenarioKey }>()

/**
 * What a scenario says, as text to compare. Words change no run and are left out of what a run depends on (4.8):
 * the scenario's name and description, a step's caption, title, notes, shot, what it shows, how its shapes look and what takes part beside the work, what a hop and a
 * start call their work, why a change is made. So are the what-ifs, but for the changes of the one on the
 * stage: renaming a what-if, writing what it is about, or editing one that is not on the stage, leaves the run
 * as it is.
 */
function scenarioKey(scenario: Scenario): ScenarioKey {
  const staged = stagedWhatIf(scenario)
  const known = scenarioKeys.get(scenario)
  if (known && known.staged === (staged?.id ?? null)) return known.key
  const { id, name: _name, about: _about, whatIfs: _whatIfs, load, starts, steps, changes, expects, clock, ...rest } = scenario
  // In one order whatever order the scenario's own fields are in: a copy that says the same reads the same.
  const own = JSON.stringify({
    load,
    starts: (starts ?? []).map(({ label: _label, ...start }) => start),
    steps: (steps ?? []).map((step) => {
      const { hops, ...read } = stepWithout(step, STEP_NO_RUN_READS)
      return { ...read, hops: (hops ?? []).map(({ label: _label, ...hop }) => hop) }
    }),
    changes: (changes ?? []).map(({ say: _say, ...change }) => change),
    expects,
    clock,
    ...rest,
  })
  const tried = staged ? whatIfKey(staged) : ''
  const content = `${own}|${tried}`
  const key: ScenarioKey = { said: JSON.stringify(scenario), whole: `${id}|${content}`, content, own }
  scenarioKeys.set(scenario, { staged: staged?.id ?? null, key })
  return key
}

/* The scenario in hand is remembered for each document in this browser (the last 50), and put back when that
   document returns to the stage (1.4). */
const SCENARIOS_KEY = browserKey('scenarios')
const SCENARIOS_KEPT = 50

function rememberedScenarios(): Record<string, string> {
  try {
    const saved: unknown = JSON.parse(readItem(SCENARIOS_KEY) ?? 'null')
    if (typeof saved === 'object' && saved !== null && !Array.isArray(saved)) {
      return Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
    }
  } catch {
    /* what was kept is not what this build keeps */
  }
  return {}
}

function rememberScenario(docId: ID, scenarioId: ID | null): void {
  const kept = rememberedScenarios()
  // The latest goes last, so the oldest documents are the ones to go.
  delete kept[docId]
  if (scenarioId !== null) kept[docId] = scenarioId
  const entries = Object.entries(kept).slice(-SCENARIOS_KEPT)
  writeItem(SCENARIOS_KEY, JSON.stringify(Object.fromEntries(entries)))
}

/** The document whose scenario in hand `useUI.scenarioId` is. */
let scenarioDocId: ID = useDoc.getState().doc.id
/** Set while a document is arriving: the scenario going back to "the first" then is the stores tidying up, not a choice. */
let arriving = false

/** Set while a scenario is taken in hand for this load only (`pickScenario` with `remember: false`). */
let forNow = false

/** Set for the moment in which another phase came to hold the stage, or none: a story taken in hand in that moment came with the phase. */
let phaseTurned = false

/**
 * Takes a scenario in hand. With `remember: false` the choice is for now only and is not written to the
 * browser's memory: what a URL option asks for (`?scenario=`) is not what the person chose (1.4).
 */
export function pickScenario(id: ID | null, opts: { remember?: boolean } = {}): void {
  forNow = opts.remember === false
  try {
    useUI.getState().setScenario(id)
  } finally {
    forNow = false
  }
}

/** Puts back the scenario that was in hand when this document was last on the stage, if it still has it. */
function recallScenario(doc: ArchDocument): void {
  const remembered = rememberedScenarios()[doc.id]
  // What this browser remembers comes from outside: it may be the built-in scenario of before ("builtin:one").
  const id = remembered === undefined ? undefined : scenarioIdFromOutside(remembered)
  if (id !== undefined && scenariosOf(doc).some((scenario) => scenario.id === id)) useUI.getState().setScenario(id)
}

/* ------------------------------------------------------------------- the graph */

/**
 * Reads the drawing on the stage anew where what one of its shapes is has changed and the document has not: the
 * shapes of a copied pack came, went or changed. The graph is read again at the next question, and the look that
 * follows every change of the document finds a run that was worked out of the shapes as they were old.
 */
export function readDrawingAnew(): void {
  drawnGraph.doc = null
  runDrawingGraph.doc = null
  openAloneGraph.doc = null
  if (useUI.getState().appMode !== 'factory') return
  touch()
  refresh()
}

/**
 * The drawing that a run is of: in AI factory the drawing as the stage shows it. Where a phase holds the stage
 * that is the drawing as of the phase, so work starts and travels only where the phase has a shape and a
 * connector; where none holds it is the document, every phase at once, and the status line says so
 * (`useRunOfAllVoice`). Where a phase holds is the stage's own answer: no view is named here.
 */
export function drawingOfRun(doc: ArchDocument): ArchDocument {
  return useUI.getState().appMode === 'factory' ? docOnStage(doc) : doc
}

function drawingRun(): ArchDocument {
  return drawingOfRun(useDoc.getState().doc)
}

/**
 * The phase that the run on the stage is of, as the drawing holds it; null where the run is of every phase at
 * once. A phase is answered only for a run that stands ready and was worked out on the drawing as of the phase
 * that holds the stage: in the moment after a press on another phase, while the run before still stands or the
 * next is being worked out, nothing is named. Null too for a recorded run and while no run is on the stage.
 */
export function phaseOfRun(): Phase | null {
  const { doc } = useDoc.getState()
  const held = useUI.getState().phaseHolds?.phase
  if (held === undefined || drawingOfRun(doc) === doc) return null
  const { run, status } = useRun.getState()
  if (!run || run.source === 'recorded' || status !== 'ready' || made?.basis !== graphOfRun().basis) return null
  return phasesOf(doc).find((phase) => phase.id === held) ?? null
}

/**
 * The drawing that the panels and the commands read to change it: the document with every phase, and in the
 * view "Phases", which changes nothing by a panel, the drawing as its stage shows it.
 */
function drawingEdited(): ArchDocument {
  const { appMode, factoryView } = useUI.getState()
  const { doc } = useDoc.getState()
  return appMode === 'factory' && factoryView === 'phases' ? docOnStage(doc) : doc
}

/**
 * The scenario as a run takes it: the one of the same id in the drawing that the run is of, which has cleaned
 * what the scenario says of a thing that is not there. What a person edits stays the document's (`openScenario`).
 */
function scenarioRun(scenario: Scenario): Scenario {
  const { doc } = useDoc.getState()
  const drawing = drawingOfRun(doc)
  return drawing === doc ? scenario : (scenariosOf(drawing).find((one) => one.id === scenario.id) ?? scenario)
}

/**
 * True where the what-if on the stage changes something in the document and nothing in the run of a phase:
 * every change of it is at a shape or a connector that the phase lacks, so the run is a run with no what-if.
 */
export function whatIfIdleInRun(): boolean {
  const { whatIf } = useRun.getState()
  if (whatIf === null || phaseOfRun() === null) return false
  const changes = (scenario: Scenario): number => scenario.whatIfs?.find((one) => one.id === whatIf)?.changes.length ?? 0
  const scenario = openScenario()
  return changes(scenario) > 0 && changes(scenarioRun(scenario)) === 0
}

/** The most letters of the name that a kept run is given: the room that a message of the page has for one name. */
const KEPT_NAME_MOST = 40

/**
 * The name that a kept run is given where none is handed in: its count, and for a run of a phase the phase in
 * round brackets, "Run 3 (Pilot)". The name of the phase stands on one line with no mark that is not seen, and
 * is cut inside the brackets, so that the brackets close wherever the name is said whole.
 */
function keptName(count: number): string {
  const phase = phaseOfRun()
  if (phase === null) return `Run ${count}`
  const room = KEPT_NAME_MOST - `Run ${count} ()`.length
  const letters = [...nameOnOneLine(phase.name)]
  return `Run ${count} (${letters.length > room ? `${letters.slice(0, room - 1).join('').trimEnd()}…` : letters.join('')})`
}

/** Starts the engine on a graph of the drawing that the run is of, with the scenario as that drawing has it. */
function startRun(found: FactoryGraph, scenario: Scenario, options: SimulateOptions): Simulation {
  return engine.startSimulation(found, scenarioRun(scenario), options)
}

/** The graph of a drawing, read once for as long as the drawing stays. Empty when the engine cannot read it. */
function graphRead(kept: GraphRead, doc: ArchDocument): FactoryGraph {
  if (doc !== kept.doc) {
    kept.doc = doc
    try {
      kept.graph = engine.readFactory(doc)
    } catch {
      kept.graph = EMPTY_GRAPH
    }
  }
  return kept.graph
}

/**
 * The graph that the panels and the commands read to change the drawing, kept up to date: it has every shape
 * that a person can edit. What says a run asks `graphOfRun`.
 */
export function factoryGraph(): FactoryGraph {
  return graphRead(drawnGraph, drawingEdited())
}

/**
 * The graph of the drawing that a run is of, kept up to date: a run is worked out on it, found old by it and
 * said by it. It is the same graph as `factoryGraph` wherever the two drawings are one.
 */
export function graphOfRun(): FactoryGraph {
  const doc = drawingRun()
  return doc === drawingEdited() ? factoryGraph() : graphRead(runDrawingGraph, doc)
}

/**
 * The graph that the run on the stage names its shapes in, as the drawing is now: the graph of the drawing that
 * a run is of, or, for a run of the open diagram alone, that diagram read as if it were the main one. The docks,
 * the cards and the notes of a view that say a run ask here.
 */
export function runNamesGraph(): FactoryGraph {
  const doc = drawingRun()
  const root = doc.openDiagramId ?? null
  if (!useRun.getState().alone || root === null) return graphOfRun()
  if (openAloneGraph.doc !== doc || openAloneGraph.root !== root) {
    openAloneGraph.doc = doc
    openAloneGraph.root = root
    try {
      openAloneGraph.graph = engine.readFactory(doc, { root })
    } catch {
      openAloneGraph.graph = graphOfRun()
    }
  }
  return openAloneGraph.graph
}

/**
 * The diagram on the stage as a run names it: '' for the main one, else the shapes that were opened to reach
 * it, joined by '/' (I6).
 */
export function stageScope(): StationId {
  const trail = trailOf(useDoc.getState().doc)
  return trail.length === 0 ? '' : trail.map((frame) => frame.viaNodeId).join('/')
}

/* What advice and a lens read of the drawing beside what a run depends on: what the shapes and connectors are
   called, what a shape is (its concept: a lens tells a memory from a record by it), the layers, the facts a shape
   carries (an "intended" mark is one), a start point a person set on it (it says the stand-in is meant) and which
   diagram is open. Where a shape stands is not in it (`placedKey`
   has that, and only at rest): a drag asks neither again (5.5). Remembered by the objects of the document, which
   stay the same objects while they say the same, so a drag costs a look at each shape and no more. */
const nodeWords = new WeakMap<NodeItem, string>()
const nodesWords = new WeakMap<object, string>()
const edgesWords = new WeakMap<object, string>()
const layersWords = new WeakMap<object, string>()

function contentWords(content: DiagramContent): string {
  let nodes = nodesWords.get(content.nodes)
  if (nodes === undefined) {
    const said: string[] = []
    for (const id in content.nodes) {
      const node = content.nodes[id]
      let words = nodeWords.get(node)
      if (words === undefined) {
        const facts = node.factory?.facts
        words = `${node.id}\u0002${node.label}\u0002${node.concept ?? ''}\u0002${runsFrom(node).concept ?? ''}\u0002${node.layerId}\u0002${facts ? JSON.stringify(facts) : ''}\u0002${node.startPoint ?? ''}`
        nodeWords.set(node, words)
      }
      said.push(words)
    }
    nodes = said.join('\u0003')
    nodesWords.set(content.nodes, nodes)
  }
  let edges = edgesWords.get(content.edges)
  if (edges === undefined) {
    const said: string[] = []
    for (const id in content.edges) said.push(`${id}\u0002${content.edges[id].label}`)
    edges = said.join('\u0003')
    edgesWords.set(content.edges, edges)
  }
  let layers = layersWords.get(content.layers)
  if (layers === undefined) {
    layers = JSON.stringify(content.layers)
    layersWords.set(content.layers, layers)
  }
  return `${nodes}\u0004${edges}\u0004${layers}`
}

/**
 * True while nothing in the store's drawing says how work runs (src/model/saysNoWork.ts). The store never
 * writes a drawing in place, so the rule walks it once for as long as its lists are the same objects: a change of
 * the store that leaves them as they are reads no shape and no connector again, whoever asks here.
 */
function storeIsQuiet(): boolean {
  return saysNoWork(useDoc.getState().doc, true)
}

/** Kept by the drawing: the document and the drawing of a phase are asked for in turn. */
const drawnKeys = new WeakMap<ArchDocument, { basis: string; key: string }>()

/** What is drawn, as text to compare: the basis, the diagram that is open, and the words of every diagram. */
function drawnKey(doc: ArchDocument, found: FactoryGraph): string {
  const last = drawnKeys.get(doc)
  if (last?.basis === found.basis) return last.key
  const parts: string[] = [found.basis, doc.openDiagramId ?? '', contentWords(doc)]
  for (const frame of doc.trail ?? []) parts.push(contentWords(frame))
  const inner = doc.diagrams
  if (inner) for (const id in inner) if (id !== doc.openDiagramId) parts.push(id, contentWords(inner[id]))
  const key = parts.join('\u0001')
  drawnKeys.set(doc, { basis: found.basis, key })
  return key
}

/* Where the shapes stand: advice lists its findings, and a lens names its shapes, in reading order. It is read
   at rest only. While a gesture is under way (a drag) it stays what it was when the gesture began, so a drag
   asks neither advice nor a lens anything (5.5); when the gesture ends, and when shapes are moved with no
   gesture (an undo, an alignment, the agent), it is read once. How large a shape is, and what it looks like,
   is nothing either of them reads, but for a zone: which shapes stand in a zone follows its size, and a lens
   reads what a shape's zone is connected to. */
const nodePlaces = new WeakMap<NodeItem, string>()
const nodesPlaces = new WeakMap<object, string>()
let placed: { doc: ArchDocument | null; key: string } = { doc: null, key: '' }

function contentPlaces(content: DiagramContent): string {
  let places = nodesPlaces.get(content.nodes)
  if (places === undefined) {
    const said: string[] = []
    for (const id in content.nodes) {
      const node = content.nodes[id]
      let place = nodePlaces.get(node)
      if (place === undefined) {
        place = `${node.id}\u0002${node.position.x}\u0002${node.position.z}${node.kind === 'zone' ? `\u0002${node.size.width}\u0002${node.size.depth}` : ''}`
        nodePlaces.set(node, place)
      }
      said.push(place)
    }
    places = said.join('\u0003')
    nodesPlaces.set(content.nodes, places)
  }
  return places
}

/** Where the shapes of every diagram stand, as text to compare: as they stood when the gesture under way began, while there is one. */
function placedKey(doc: ArchDocument): string {
  if (placed.doc === doc || useDoc.getState().inGesture()) return placed.key
  const parts: string[] = [contentPlaces(doc)]
  for (const frame of doc.trail ?? []) parts.push(contentPlaces(frame))
  const inner = doc.diagrams
  if (inner) for (const id in inner) if (id !== doc.openDiagramId) parts.push(id, contentPlaces(inner[id]))
  placed = { doc, key: parts.join('\u0001') }
  return placed.key
}

/** What the lens last read, and of what: the lens, what is drawn and where, the run as far as it goes, the open diagram. */
let lensRead: { lens: string; drawn: string; record: FactoryRun | null; limit: Seconds; scope: StationId; reading: LensReading | null } | null = null

/**
 * What the open view's lens reads from the drawing and the run; null for a lens that only prints on shapes, and
 * in Basic. Asked of the lenses (`readLens`) for the lens of the open view, the document, its graph, the run on
 * the stage and the diagram that is open. The answer is remembered by lens, basis, run and open diagram (5.5),
 * by what the shapes are and are called, and by where they stand at rest (its sentences name shapes in reading
 * order): it is the same object until one of them changes. A drag asks nothing, and once when it ends.
 */
export function lensReading(): LensReading | null {
  const ui = useUI.getState()
  if (ui.appMode !== 'factory') return null
  const lens = ui.lens[ui.factoryView]
  const { doc } = useDoc.getState()
  const found = graphOfRun()
  const scope = stageScope()
  const record = reader ? useRun.getState().run : null
  const key = `${drawnKey(doc, found)}\u0001${placedKey(doc)}`
  if (lensRead && lensRead.lens === lens && lensRead.drawn === key && lensRead.record === record && lensRead.limit === stageLimit && lensRead.scope === scope) return lensRead.reading
  let reading: LensReading | null = null
  try {
    reading = readLens(lens, drawingRun(), found, reader, scope, record)
  } catch {
    // A lens that cannot read this document says nothing; the shapes stay as they are.
    reading = null
  }
  lensRead = { lens, drawn: key, record, limit: stageLimit, scope, reading }
  return reading
}

/** What the two lists said when they were last published, as text to compare: the engine's own, and advice's. */
let problemsKey = '[]'
let adviceKey = '[]'
/** What the two lists were last asked of: what is drawn and everything the scenario in hand says. */
let askedOf: string | null = null

/** What advice is asked: the document, its graph and the scenario in hand. */
type Advise = (doc: ArchDocument, graph: FactoryGraph, scenario: Scenario) => readonly Finding[]

let adviser: Advise | null = null

/* ---------------------------------------------- the bottleneck, and what was tried */

/* What work waits for (ai-factory-toc.md, T9.4): `useRun.constraint`, the bottleneck of the scenario's load;
   `useRun.tried`, the trail of every whole record of that load; and what the strip is handed for its line after
   the lead's headline (`chipWaits`, T2.6). The runtime imports no view: the rule that names a bottleneck is handed
   in (`registerConstraint`), and asked once a record, in idle time, after the record stands whole. */

/** The reading of the bottleneck a view hands in: the rule of T4.1, with Simulate's verdict inside it. */
type ReadConstraint = (run: FactoryRun, graph: FactoryGraph, reader: RunReader) => Constraint

/** The reading of the bottleneck that a view handed in (`registerConstraint`); null while none has. */
let constraintReader: ReadConstraint | null = null
/** The bottleneck of each record it was read of: made once a record. Another reading handed in starts it again. */
let constraints = new WeakMap<FactoryRun, Constraint>()
/** The records the reading could not read: they are not asked again. */
let unread = new WeakSet<FactoryRun>()
/** The whole records whose bottleneck is still to be read, in idle time: the newest last. */
let toRead: FactoryRun[] = []
/** The idle time that is booked for the next of them; null for none. */
let booked: { idle: number } | { timer: ReturnType<typeof setTimeout> } | null = null
/** A reading comes this many milliseconds after its record at the latest, however busy the frames are. */
const READ_WITHIN = 200

/** How many rows the trail holds (T9.4). */
const TRIED_KEPT = 32
/**
 * The what-ifs that were put on the stage as trials of "Prove it" which leave the scenario again (`noteTrial`),
 * the newest last: the row of a run that was made with one says so (`TriedRun.trial`).
 * By id, never by name: an id is made once and is no other what-if's afterwards. Each with whether it has been on
 * the stage as a trial: one that comes onto the stage a second time is still in the scenario, so nothing took it
 * out, and it is no trial from then on (`trialOnStage`).
 */
const trials = new Map<ID, boolean>()
/** A trial is said before its run is worked out and its row is written soon after: no more of them need to be remembered than this. */
const TRIALS_KEPT = 64
/** What a row is called that was run with no what-if, and what such a run is called beside the run on the stage (`comparing.name`): one writer for both. */
const NO_WHAT_IF = 'No what-if'
/** The ground of a run as drawn: that of a scenario with no changes of its own (`groundOf` of `src/factory/waits`). */
const AS_DRAWN = groundOf({ changes: [] })

/**
 * What the rows of the trail are rows of: the drawing, the scenario in hand and what it sends (not its own
 * changes: they are a row's ground), its luck, and what was sent and dropped in by hand. When any of it is
 * another, the trail starts again: its rows are compared with one another, and are of one load.
 */
interface TrailOf {
  basis: string
  scenarioId: ID
  load: string
  seed: number | null
  sent: string
}
let triedOf: TrailOf | null = null
/**
 * The record each row of the trail was written from, by the row's place (`rowKey`): what that record was worked
 * out from (`ranFrom`), never the record. The runtime holds four records at the most (5.5), and a trail of
 * thirty-two rows holds none.
 */
const rowRecords = new Map<string, string>()
/** The place of the row a record wrote. */
const rowKeys = new WeakMap<FactoryRun, string>()
/**
 * The bottleneck that was read of the record of each row, by what the record was worked out from (`ranFrom`). A
 * record that is the same run again (a what-if taken off and put back, "No what-if" worked out beside each
 * what-if in turn) has its bottleneck at once and is not read a second time. Not by the record's id: the engine
 * makes that from the whole scenario, its words and its list of what-ifs included, so a Try or a trial, which adds
 * a what-if to the scenario, gives the same run of "No what-if" another id.
 */
const readOf = new Map<string, Constraint>()
/**
 * What each record was worked out from, as text to compare (`ranKey`): noted where a record comes onto the stage
 * (`adopt`, from what the run was made from) and where the record a run is compared with stands whole
 * (`compareReady`, from what its job was started with). Two records with one text are one run.
 */
const ranOf = new WeakMap<FactoryRun, string>()

/**
 * What a record was worked out from, as text to compare: the drawing's basis, the inner diagram it is of alone
 * (none for the whole document), its part, its luck, whether it is as drawn, its detail, what was sent and dropped
 * in by hand (`sentKey`), and what the scenario and the what-if it was run with say of a run (`ScenarioKey.content`:
 * neither words nor the scenario's id, and of the what-ifs only the changes of the one it was run with).
 */
function ranKey(record: FactoryRun, basis: string, root: ID | null, sent: string, content: string): string {
  return [basis, root ?? '', record.part, record.seed, record.asDrawn ? 'asDrawn' : '', record.detail ?? 'full', sent, content].join('\u0001')
}

/** What a record was worked out from, where the store noted it (`ranOf`); else the record's own id: that record again, and no other. */
function ranFrom(record: FactoryRun): string {
  return ranOf.get(record) ?? record.id
}

/** What a scenario says of a run with one of its what-ifs in, or with none: the `content` of `scenarioKey`, whatever is on the stage. */
function contentWith(scenario: Scenario, whatIf: WhatIf | null): string {
  return `${scenarioKey(scenario).own}|${whatIf ? whatIfKey(whatIf) : ''}`
}

const loadKeys = new WeakMap<Scenario, string>()

/**
 * What a scenario sends, as text to compare: everything a run depends on but the scenario's own changes (a
 * row's ground) and what it expects (an expectation changes no number of a run). Never its words or its what-ifs.
 */
function loadKey(scenario: Scenario): string {
  let key = loadKeys.get(scenario)
  if (key === undefined) {
    const { id: _id, name: _name, about: _about, whatIfs: _whatIfs, changes: _changes, expects: _expects, load, starts, steps, clock, ...rest } = scenario
    key = JSON.stringify({
      load,
      starts: (starts ?? []).map(({ label: _label, ...start }) => start),
      steps: (steps ?? []).map((step) => {
        const { hops, ...read } = stepWithout(step, STEP_NO_RUN_READS)
        return { ...read, hops: (hops ?? []).map(({ label: _label, ...hop }) => hop) }
      }),
      clock,
      ...rest,
    })
    loadKeys.set(scenario, key)
  }
  return key
}

/** The place of a row in the trail: one row for each what-if on each ground. */
function rowKey(whatIf: ID | null, ground: string): string {
  return `${whatIf ?? ''}\u0001${ground}`
}

/**
 * The whole record of the scenario's load that the runtime holds (5.3): the one on the stage, else the one that
 * was put aside for its part while the lead is on the stage. Null for none, and while the load on the stage is
 * still being worked out.
 */
function heldLoad(): FactoryRun | null {
  return heldLoadWith(useRun.getState().run)
}

/** `heldLoad`, were `run` the record on the stage: for whoever is about to put it there. */
function heldLoadWith(run: FactoryRun | null): FactoryRun | null {
  // A run that was handed in (`load`) is no run of the scenario's load, whatever part it says it is of.
  if (handedIn !== null) return null
  if (run !== null && run.part === 'load') return stageDone ? run : null
  return aside !== null && aside.part === 'load' ? aside.record : null
}

/**
 * A record that is the same run as one a row of the trail was read of has that reading (`readOf`): it was worked
 * out from the same (`ranFrom`), so it is not read a second time.
 */
function takeKnown(record: FactoryRun): void {
  if (constraintReader === null || constraints.has(record)) return
  const known = readOf.get(ranFrom(record))
  if (known !== undefined) constraints.set(record, known)
}

/**
 * `constraint`, as a field for a `setState` that changes which record of the load is held (`run`: the record on
 * the stage from then on), and only where it is another. The record and its bottleneck change in ONE write of
 * the store: no listener ever sees a record on the stage with the bottleneck of the record before it. Read
 * already: that reading; else null, until its idle time comes (`followLoad` books it).
 */
function constraintField(run: FactoryRun | null): { constraint?: Constraint | null } {
  const held = constraintReader === null ? null : heldLoadWith(run)
  const next = held === null ? null : (constraints.get(held) ?? null)
  return next === useRun.getState().constraint ? {} : { constraint: next }
}

/**
 * The trail is of one load (`TrailOf`): when the drawing, the scenario in hand, what it sends, its luck or what
 * was sent by hand is another, the trail starts again. The copy `editableScenario` makes of a built-in scenario
 * is that scenario. What the trail is of now is returned.
 */
function tidyTried(scenario: Scenario): TrailOf {
  const now: TrailOf = { basis: graphOfRun().basis, scenarioId: scenario.id, load: loadKey(scenario), seed: seedOverride, sent: sentKey(null) }
  const before = triedOf
  const same =
    before !== null &&
    before.basis === now.basis &&
    before.load === now.load &&
    before.seed === now.seed &&
    before.sent === now.sent &&
    (before.scenarioId === now.scenarioId || sameScenario(before.scenarioId, now.scenarioId))
  triedOf = now
  if (!same) {
    rowRecords.clear()
    readOf.clear()
    if (useRun.getState().tried.length > 0) useRun.setState({ tried: [] })
  }
  return now
}

/** The rows of the trail call their what-if what the scenario calls it now: a what-if's name makes no run old (4.8). */
function nameTried(scenario: Scenario): void {
  const { tried } = useRun.getState()
  if (tried.length === 0) return
  let renamed = false
  const next = tried.map((row) => {
    const called = row.whatIf === null ? undefined : scenario.whatIfs?.find((candidate) => candidate.id === row.whatIf)?.name
    if (called === undefined || called === row.name) return row
    renamed = true
    return { ...row, name: called }
  })
  if (renamed) useRun.setState({ tried: next })
}

/**
 * Writes the row of a whole record of the scenario's load into the trail (T9.4): the record on the stage when it
 * stands whole, and the record it is compared with when that one is whole (which was never on the stage). One
 * row for each what-if on each ground: a newer record of the same takes the row's place and stands last, and
 * past thirty-two rows the oldest goes. Not written: the lead, a run of an inner diagram alone (another run than
 * the whole document's, 2.5), and a record that is not of what stands now. `summary`: the record's, when the
 * caller has made one.
 */
function noteWhole(record: FactoryRun, summary?: RunSummary): void {
  if (record.part !== 'load') return
  const scenario = openScenario()
  const of = tidyTried(scenario)
  const ran = record.scenario?.id
  if (record.basis !== of.basis || ran === undefined || !(ran === scenario.id || sameScenario(ran, scenario.id))) return
  const whatIf = record.asDrawn ? null : (record.whatIf?.id ?? null)
  const ground = record.asDrawn ? AS_DRAWN : groundOf(scenario)
  const key = rowKey(whatIf, ground)
  const { tried } = useRun.getState()
  const stands = tried.some((row) => row.whatIf === whatIf && row.ground === ground)
  const before = rowRecords.get(key)
  const from = ranFrom(record)
  // The same record again (its part came back, the run stands again): its row stands where it is.
  const again = stands && before === from && rowKeys.get(record) === key
  rowKeys.set(record, key)
  if (!again) {
    // The same run worked out once more is read already; a row that goes takes what was read of its record with it.
    takeKnown(record)
    if (before !== undefined && before !== from) readOf.delete(before)
    const tried_ = record.asDrawn ? undefined : record.whatIf
    const at = tried_ ? changedShape(scenario.whatIfs?.find((candidate) => candidate.id === tried_.id), graphs.get(record) ?? graphOfRun()) : undefined
    const row: TriedRun = {
      whatIf,
      name: tried_ ? tried_.name : NO_WHAT_IF,
      ground,
      summary: summary ?? engine.summarize(record, comparedName(scenario, record.asDrawn ? 'asDrawn' : tried_ ? 'whatIf' : 'noWhatIf', tried_ ?? null), new Date().toISOString()),
      constraint: constraintReader ? (constraints.get(record) ?? null) : null,
      ...(at === undefined ? {} : { at }),
      // A trial of "Prove it" is told by what put it on the stage (`noteTrial`), never by its name.
      ...(tried_ && trials.has(tried_.id) ? { trial: true as const } : {}),
    }
    const next = [...tried.filter((one) => !(one.whatIf === whatIf && one.ground === ground)), row]
    rowRecords.set(key, from)
    while (next.length > TRIED_KEPT) {
      const gone = next.shift()
      if (!gone) break
      const goneKey = rowKey(gone.whatIf, gone.ground)
      const goneRecord = rowRecords.get(goneKey)
      if (goneRecord !== undefined) readOf.delete(goneRecord)
      rowRecords.delete(goneKey)
    }
    useRun.setState({ tried: next })
  }
  wantReading(record)
}

/** Asks for the bottleneck of a whole record to be read in idle time, when a reading was handed in and has not read it. */
function wantReading(record: FactoryRun): void {
  if (constraintReader === null || constraints.has(record) || unread.has(record) || toRead.includes(record)) return
  toRead.push(record)
  bookReading()
}

/**
 * Books idle time for the next reading (5.5: "in idle time, after the verdict"): the browser's own, with a
 * latest moment, so that a stage that draws every frame still gets its bottleneck; a timer where there is none.
 */
function bookReading(): void {
  if (booked !== null || toRead.length === 0 || constraintReader === null) return
  if (typeof requestIdleCallback === 'function' && typeof cancelIdleCallback === 'function') booked = { idle: requestIdleCallback(readNext, { timeout: READ_WITHIN }) }
  else booked = { timer: setTimeout(readNext, 0) }
}

function unbookReading(): void {
  if (booked === null) return
  if ('timer' in booked) clearTimeout(booked.timer)
  else if (typeof cancelIdleCallback === 'function') cancelIdleCallback(booked.idle)
  booked = null
}

/** The idle time that was booked: one record is read, and time is booked for the next. */
function readNext(): void {
  booked = null
  readOne()
  bookReading()
}

/** Everything that waits to be read, at once: an exporter's picture does not wait for idle time. */
function readAll(): void {
  if (toRead.length === 0) return
  while (toRead.length > 0 && constraintReader !== null) readOne()
  unbookReading()
}

/**
 * Reads the bottleneck of one record: the load's record that is held first (the stage and the card wait for
 * it), else the newest. A record the reading cannot read has none, and is not asked again.
 */
function readOne(): void {
  const read = constraintReader
  if (read === null) {
    toRead = []
    return
  }
  const held = heldLoad()
  const first = held === null ? -1 : toRead.indexOf(held)
  const record = first >= 0 ? toRead.splice(first, 1)[0] : toRead.pop()
  if (!record) return
  const key = rowKeys.get(record)
  const ran = ranFrom(record)
  const hasRow = key !== undefined && rowRecords.get(key) === ran
  // A record that left the stage and whose row a newer record has taken is nobody's to read any more.
  if (record !== held && !hasRow) return
  // The same run was read meanwhile, of another record of it ("No what-if" on the stage, then beside a what-if):
  // that reading is this record's too, and the run is not read a second time.
  let found: Constraint | null = readOf.get(ran) ?? null
  if (found === null) {
    try {
      const source = graphs.get(record)
      const answer: unknown = source ? read(record, source, readerOf(record, source)) : null
      if (typeof answer === 'object' && answer !== null) found = answer as Constraint
    } catch {
      // A reading that cannot read this record names no bottleneck for it.
      found = null
    }
  }
  if (found === null) {
    unread.add(record)
    return
  }
  constraints.set(record, found)
  const state = useRun.getState()
  const next: Partial<Pick<RunState, 'constraint' | 'tried'>> = {}
  if (heldLoad() === record && state.constraint !== found) next.constraint = found
  if (hasRow) {
    readOf.set(ran, found)
    const at = state.tried.findIndex((row) => rowKey(row.whatIf, row.ground) === key)
    if (at >= 0 && state.tried[at].constraint !== found) {
      const read_ = found
      next.tried = state.tried.map((row, index) => (index === at ? { ...row, constraint: read_ } : row))
    }
  }
  if (next.constraint === undefined && next.tried === undefined) return
  useRun.setState(next)
  // The sign of the bottleneck is drawn from it: the scene draws a frame.
  touch()
}

/**
 * The record the run on the stage is compared with, when it is whole and is still the record that would be
 * worked out beside that run now: "As drawn", "No what-if" or another what-if of the scenario in hand, on the
 * same drawing, luck and ground, with the same sent by hand and, for a what-if, the changes it has now. Null for
 * none, for a kept run and a record in hand (neither is a run of this load now), and for a record of what the
 * scenario or the what-if said before (one is being worked out, or is about to be).
 */
function comparedHeld(run: FactoryRun): { record: FactoryRun; summary: RunSummary } | null {
  const { comparing } = useRun.getState()
  const record = comparing?.run ?? null
  if (!comparing || record === null || comparing.what === 'kept' || comparing.what === 'run') return null
  if (record.part !== run.part || record.seed !== run.seed) return null
  const scenario = openScenario()
  const other = comparing.what === 'whatIf' ? (scenario.whatIfs?.find((candidate) => candidate.id === comparing.whatIf) ?? null) : null
  if (comparing.what === 'whatIf' && !other) return null
  return ranOf.get(record) === ranKey(record, graphOfRun().basis, null, sentKey(null), contentWith(scenario, other)) ? { record, summary: comparing.summary } : null
}

/**
 * Follows the load's record: called whenever the record on the stage, the record put aside or what they were
 * made from may be another. The trail starts again when it is of another load; the record on the stage writes
 * its row when it stands whole and is the run that is wanted, and so does the record it is compared with while
 * that one is held and still right (T9.4: a row for every whole record of the load the runtime holds; a change
 * and its undo start the trail again, and both records stand as they stood); and `useRun.constraint` is the
 * bottleneck of the load's record that is held now: at once when it was read already, else null until its idle
 * time comes (the card shows the verdict first, and the bottleneck when it comes).
 */
function followLoad(): void {
  // A run that was handed in (`load`) is no run of the scenario's load: it writes no row in the trail, no reading
  // is booked for it, and no bottleneck is named while it is on the stage.
  if (handedIn !== null) {
    if (useRun.getState().constraint !== null) useRun.setState({ constraint: null })
    return
  }
  // Basic never reads the factory: the trail is looked at again when the AI factory interface comes back (`refresh`).
  if (useUI.getState().appMode === 'factory') {
    tidyTried(openScenario())
    const { run, status } = useRun.getState()
    if (run !== null && status === 'ready' && stageDone && stageRoot === null) {
      noteWhole(run)
      // The record beside it was never on the stage: its row is written here too, after the run's own, as it is
      // when the comparison is worked out (`compareReady`). A row that stands is left where it is.
      const beside = comparedHeld(run)
      if (beside !== null) noteWhole(beside.record, beside.summary)
    }
  }
  const held = constraintReader === null ? null : heldLoad()
  const next = held === null ? null : (constraints.get(held) ?? null)
  if (held !== null && next === null) wantReading(held)
  if (useRun.getState().constraint !== next) {
    useRun.setState({ constraint: next })
    touch()
  }
}

/**
 * Hands the runtime the reading of the bottleneck (ai-factory-toc.md, T9.4). The runtime imports no view: the
 * view that has Simulate's verdict hands the rule in, with the verdict inside it, as Build hands advice in. What
 * is returned takes it out again: `constraint` is then null, and the rows of the trail keep what was read.
 *
 * While a reading is registered it is asked once for every whole record of the load the runtime holds (the one on
 * the stage, the one put aside for its part, the one it is compared with), in idle time after the record stands
 * whole: `useRun.constraint` is null from the moment another record is the load's until its reading comes, and a
 * row of `useRun.tried` has its `constraint` from then on. A lead has none: it is never asked.
 */
export function registerConstraint(read: (run: FactoryRun, graph: FactoryGraph, reader: RunReader) => Constraint): () => void {
  if (constraintReader !== read) {
    constraintReader = read
    // Read by another function, a record has another answer.
    constraints = new WeakMap()
    unread = new WeakSet()
    readOf.clear()
    toRead = []
    const { run, comparing } = useRun.getState()
    // The rows of the records that are still held are read too; a row whose record is gone keeps what it has. (A
    // run that was handed in is never read, also where it is a record that wrote a row before it was handed in.)
    for (const record of [handedIn !== null ? null : run, comparing?.run ?? null, aside?.record ?? null]) {
      const key = record ? rowKeys.get(record) : undefined
      if (record && key !== undefined && rowRecords.get(key) === ranFrom(record)) wantReading(record)
    }
    followLoad()
  }
  return () => {
    if (constraintReader !== read) return
    constraintReader = null
    constraints = new WeakMap()
    unread = new WeakSet()
    readOf.clear()
    toRead = []
    unbookReading()
    followLoad()
  }
}

/**
 * Says that a what-if is a trial of "Prove it" which is taken out of the scenario again (ai-factory-toc.md, T5.5):
 * `tryTrials` says it where it puts the trial on the stage. The row of every whole record
 * that is run with that what-if then says `trial: true`, and so does a row of it that stands already, so that a
 * trial is told by a field and never by its name's "Trial: ". A what-if that stays in the scenario (the thing to
 * try's own, or one the scenario had already) is no trial and is not said here. A trial leaves the scenario, and
 * its id is no other what-if's afterwards: so one that comes onto the stage a second time was NOT taken out (the
 * person took another scenario in hand while it was on its way), and what was said of it is taken back there
 * (`trialOnStage`), until it is said again. It is forgotten with the document (another document's what-ifs are
 * not these) and once sixty-four trials were said after it; a row that was written keeps what it says.
 */
export function noteTrial(whatIf: ID): void {
  // Said of the what-if on the stage, or of one that goes there next: either way that time on the stage is its trial.
  const shown = useRun.getState().whatIf === whatIf
  // Said again, it is the newest again.
  trials.delete(whatIf)
  trials.set(whatIf, shown)
  for (const oldest of trials.keys()) {
    if (trials.size <= TRIALS_KEPT) break
    trials.delete(oldest)
  }
  const { tried } = useRun.getState()
  if (tried.some((row) => row.whatIf === whatIf && row.trial !== true)) useRun.setState({ tried: tried.map((row) => (row.whatIf === whatIf && row.trial !== true ? { ...row, trial: true } : row)) })
}

/**
 * `tried`, as a field for the write that puts a what-if on the stage (`setWhatIf`), where that what-if was said
 * to be a trial and has been on the stage as one before. A trial is taken out of the scenario when it leaves the
 * stage, and a what-if that is gone cannot come onto the stage: so this one stayed behind, and it is a what-if
 * like any other from this write on (T5.5: nothing is called a trial that is in the scenario's list). Its rows
 * that stand say so in the same write: no listener sees it on the stage beside a row that calls it a trial. The
 * first time a trial comes onto the stage is noted, and changes nothing.
 */
function trialOnStage(whatIf: ID | null): { tried?: readonly TriedRun[] } {
  const shown = whatIf === null ? undefined : trials.get(whatIf)
  if (whatIf === null || shown === undefined) return {}
  if (!shown) {
    trials.set(whatIf, true)
    return {}
  }
  trials.delete(whatIf)
  const { tried } = useRun.getState()
  if (!tried.some((row) => row.whatIf === whatIf && row.trial === true)) return {}
  return {
    tried: tried.map((row) => {
      if (row.whatIf !== whatIf || row.trial !== true) return row
      const { trial: _trial, ...plain } = row
      return plain
    }),
  }
}

/** A row of the runtime's trail, as `useRun.tried` holds it: declared beside `Constraint`, where the pure folders read it too. */
export type { TriedRun } from './waits'

/** What `chipWords` is handed for the strip's line after the lead's headline (`ChipState.waited`, `.stream`). */
type ChipWaits = Pick<ChipState, 'waited' | 'stream'>

const NO_CHIP_WAITS: ChipWaits = Object.freeze({})
/** As many waits of the lead as it can have met: `heldLongest` is asked for all of them. */
const EVERY_WAIT = 1000

/**
 * What `chipWaits` last said, and of what: the same answer while the lead's record, the load's and its bottleneck
 * are the same and the drawing calls its shapes what it called them (`words`: `drawnKey`).
 */
let chipSaid: { run: FactoryRun; loads: boolean; load: FactoryRun | null; constraint: Constraint | null; waiting: boolean; words: string; says: ChipWaits } | null = null

/**
 * What the drawing calls a shape now: the records the strip reads are held for the drawing as it is, and a
 * shape renamed since is said by its name beside it. Else what it was called when the run was made (a shape of
 * a diagram that was run alone, one that is gone); '' when nothing says.
 */
function shapeName(record: FactoryRun, source: FactoryGraph, id: StationId): string {
  return graphOfRun().stations.get(id)?.label.trim() || record.names?.[id]?.trim() || source.stations.get(id)?.label.trim() || ''
}

/**
 * The shape on the stage that stands for a shape of the run: itself where it is in the diagram on the stage
 * (`scope`: '' for the main one, `stageScope`), its doorway where it is inside a closed shape of that diagram
 * (what is inside is not on the stage: the closed shape is what a person sees there), and itself where it is
 * elsewhere (in a diagram above or beside the one on the stage: no shape of the stage stands for it).
 */
function shownAs(station: StationId, scope: StationId): StationId {
  const inside = scope === '' ? '' : `${scope}/`
  if (!station.startsWith(inside)) return station
  const cut = station.indexOf('/', inside.length)
  return cut < 0 ? station : station.slice(0, cut)
}

/**
 * What the strip says after the headline of the lead (ai-factory-toc.md, T2.6), as `chipWords` takes it: spread
 * into its state beside what the store holds. Empty unless a whole run of the lead is on the stage.
 *
 * - The lead met a wait worth telling (`heldLongest` of `src/factory/waits` names any): `waited`, with the time
 *   it stood still in all (waits that overlap count once), the whole time it took, and the name of the shape it
 *   waited for longest in all: the end of the chain, else the shape it stood at. A shape inside a closed shape is
 *   not on the stage: its doorway is named, and counted, in its place ("…longest for CI pipeline", not for the
 *   join inside it), until the diagram inside is the one on the stage.
 * - It met none: `waited` with `time` 0, and, when the scenario has a load, `stream`: how many pieces of work
 *   wait at the shape that holds most work up in the load's record that is held (5.3), read by `waitingAt` at the
 *   worst moment of its bottleneck, where one is named, else at its end; `'notRun'` when no record of the load is
 *   held, while its bottleneck is still to be read, and when nothing waits there. No run is worked out for it.
 *
 * It reads `useRun.run`, `status`, `part` and `constraint`, and what the drawing calls its shapes now (a shape
 * renamed since the run is said by the name it has): whoever draws it asks again when one of them is another.
 * The answer is the same object for as long as it says the same.
 */
export function chipWaits(): ChipWaits {
  const { run } = useRun.getState()
  if (run === null || reader === null || run.part !== 'lead' || !stageDone) return NO_CHIP_WAITS
  // Of a drawing in which nothing says how work runs nothing is said unasked of what its load would do, also
  // while a view that was opened holds that load.
  if (storeIsQuiet()) return NO_CHIP_WAITS
  const loads = hasLoad(openScenario())
  const load = loads ? heldLoad() : null
  const constraint = load === null ? null : (constraints.get(load) ?? null)
  const waiting = load !== null && constraint === null && constraintReader !== null && !unread.has(load)
  // What the shapes are called, as the phase in hand has it, is part of the answer: a rename is said at once, a drag asks nothing again.
  const words = drawnKey(drawingRun(), graphOfRun())
  if (chipSaid && chipSaid.run === run && chipSaid.loads === loads && chipSaid.load === load && chipSaid.constraint === constraint && chipSaid.waiting === waiting && chipSaid.words === words) return chipSaid.says
  let says = NO_CHIP_WAITS
  try {
    says = leadWaits(run, reader, loads, waiting ? null : load, constraint)
  } catch {
    // A record the reader of waits cannot read says nothing after its headline.
    says = NO_CHIP_WAITS
  }
  // Asked again and saying the same (another shape was renamed): the same object, as while nothing changed.
  if (chipSaid !== null && JSON.stringify(chipSaid.says) === JSON.stringify(says)) says = chipSaid.says
  chipSaid = { run, loads, load, constraint, waiting, words, says }
  return says
}

/** `chipWaits`, for a whole record of the lead: see there. `load`: the load's record to read the stream from; null for none. */
function leadWaits(run: FactoryRun, of: RunReader, loads: boolean, load: FactoryRun | null, constraint: Constraint | null): ChipWaits {
  const lead = of.cases().find((one) => one.lead)
  // A tour has no lead: nothing travels, and nothing waits.
  if (!lead) return NO_CHIP_WAITS
  const source = graphs.get(run) ?? runGraph ?? graphOfRun()
  const end = lead.ended ?? run.ended
  const whole = Math.max(0, end - lead.born)
  const waits = heldLongest(run, source, of, lead.case, EVERY_WAIT)
  // How long each lasted: to the moment it went on, else to the end of the piece of work.
  const lasted = waits.map((wait) => {
    const from = clamp(wait.since, lead.born, end)
    return { wait, from, to: Math.max(from, clamp(wait.until ?? end, lead.born, end)) }
  })
  let time = 0
  let reached = Number.NEGATIVE_INFINITY
  for (const { from, to } of [...lasted].sort((a, b) => a.from - b.from)) {
    if (to <= reached) continue
    time += to - Math.max(from, reached)
    reached = to
  }
  if (time > 0) {
    // The strip names a shape a person sees on the stage: the doorway, where the lead waited for a shape inside a
    // closed shape, as the card of that doorway says it.
    const scope = stageRoot ? '' : stageScope()
    const forEach = new Map<StationId, number>()
    for (const { wait, from, to } of lasted) {
      const waitedFor = shownAs(wait.end ?? wait.at, scope)
      forEach.set(waitedFor, (forEach.get(waitedFor) ?? 0) + (to - from))
    }
    let longest: StationId | null = null
    let most = 0
    for (const [id, seconds] of forEach) {
      if (seconds > most) {
        most = seconds
        longest = id
      }
    }
    return { waited: { time, of: Math.max(whole, time), longest: longest === null ? '' : shapeName(run, source, longest) } }
  }
  const nothing = { time: 0, of: whole, longest: '' }
  if (!loads) return { waited: nothing }
  return { waited: nothing, stream: (load === null ? null : streamWaits(load, constraint)) ?? 'notRun' }
}

/**
 * Where the whole stream waits, for the strip (T2.6): the shape that holds work up in the load's record, and how
 * many pieces of work stand still for it, at the worst moment of the bottleneck where one is named (and then at
 * that shape, where it holds any), else at the end of the record, at the shape that holds most. Asked of the
 * reader with no option (its own bar, the shapes by their own ids); a bottleneck inside a shape is also found at
 * a stop the reader answers at its doorway. Null when nothing is held up there.
 *
 * A budget that is spent holds nothing (T2.1: the work ends "over budget"; T2.3: the number at the shape that
 * holds the budget is how much work it has turned away): the strip's sentence is of work that waits, so that
 * shape is never its answer. Where the budget is the bottleneck the strip names what does stand still at that
 * moment (a timer's hold, a line), else it says that nothing held the lead.
 */
function streamWaits(load: FactoryRun, constraint: Constraint | null): { waits: number; at: string } | null {
  const source = graphs.get(load)
  if (!source) return null
  const named = constraint?.at ?? null
  const moment = constraint !== null && named !== null && Number.isFinite(constraint.moment) ? clamp(constraint.moment, 0, load.ended) : load.ended
  const { stops } = waitingAt(load, source, readerOf(load, source), moment)
  // One number on one screen: all the work that stands still for the shape at that
  // moment, as the sign, the legend and the card say it, where the reader hands it on; else what it tells. At a
  // budget that number is of work that ended, not of work that waits: none.
  const count = (one: Stop): number => (one.cause === 'budget' ? 0 : (one.standing ?? one.cases))
  let stop: Stop | undefined = named === null ? undefined : stops.find((one) => count(one) >= 1 && (one.at === named || named.startsWith(`${one.at}/`)))
  if (!stop) for (const one of stops) if (count(one) >= 1 && (!stop || count(one) > count(stop))) stop = one
  if (!stop) return null
  const at = shapeName(load, source, stop.at)
  return at === '' ? null : { waits: count(stop), at }
}

/**
 * The advice module hands its function in; the runtime imports no view and no advice by name. It replaces
 * `setAdviser` and the type `Adviser`, which handed back the engine's `FactoryProblem`s and go.
 *
 * While a function is registered, `useRun.advice` is what it returns for the document, its graph and the
 * scenario in hand, so the strip's count, the marks on shapes and whoever lists the findings say the same
 * thing; `useRun.problems` stays the engine's own list. What is returned takes the function out again: `advice`
 * is then the engine's problems with no fixes, as before anything registered.
 */
export function registerAdvice(
  advise: (doc: ArchDocument, graph: FactoryGraph, scenario: Scenario) => readonly Finding[],
): () => void {
  adviser = advise
  // Asked of another function, the same drawing has another answer.
  askedOf = null
  // Basic reads nothing of the factory: the list is looked at again when the AI factory interface comes back.
  if (useUI.getState().appMode === 'factory') publishProblems(openScenario())
  return () => {
    if (adviser !== advise) return
    adviser = null
    askedOf = null
    if (useUI.getState().appMode === 'factory') publishProblems(openScenario())
  }
}

/**
 * A problem of the engine's as a finding with no fixes: what `advice` holds until advice has registered, and
 * when the registered function cannot read a document. Its id is the code, what it is at and, where the problem
 * is about one outcome, the outcome (8.5).
 */
function plainFinding(problem: FactoryProblem): Finding {
  const at = problem.at
  const where = 'scenario' in at ? `${at.scenario}${at.step === undefined ? '' : `/${at.step}`}` : `${at.diagram ? `${at.diagram}/` : ''}${'node' in at ? at.node : at.edge}`
  return {
    id: `${problem.code}:${where}${problem.outcome === undefined ? '' : `:${problem.outcome}`}`,
    code: problem.code,
    level: problem.level,
    at,
    all: 'scenario' in at ? [] : [at],
    title: engine.PROBLEM_TITLES[problem.code] ?? '',
    say: problem.say,
    involves: problem.involves ?? { nodes: [], edges: [] },
    ...(problem.outcome === undefined ? {} : { outcome: problem.outcome }),
    fixes: [],
    intendedAt: null,
  }
}

/**
 * Publishes what there is to fix: the engine's own list (`problems`) and what advice makes of it (`advice`).
 * Asked again only when the basis, the scenario in hand, a label, a shape's facts (an "intended" mark), the
 * layers or the open diagram changed, or shapes stand elsewhere at rest (5.3, 5.5): a shape that is dragged asks
 * nothing. `again`: asked whatever changed (a gesture ended: the order of the list follows where the shapes
 * stand).
 */
function publishProblems(scenario: Scenario, again = false): void {
  const found = graphOfRun()
  const { doc } = useDoc.getState()
  // The engine's own list is in the key: a connector's way in that stops holding moves nothing else (it is read as nothing said).
  // The mark is in the key too: the findings about running the drawing rest, and come back, the moment it turns (src/factory/whileQuiet.ts).
  const of = `${storeIsQuiet() ? 'marked' : 'runs'}\u0001${drawnKey(doc, found)}\u0001${placedKey(doc)}\u0001${scenario.id}\u0001${scenarioKey(scenario).said}\u0001${found.problems.length}:${found.problems.map((problem) => `${problem.code}|${JSON.stringify(problem.at)}|${problem.say}`).join('\u0002')}`
  if (!again && of === askedOf) return
  askedOf = of
  let problems: readonly FactoryProblem[] = found.problems
  if (found !== EMPTY_GRAPH) {
    try {
      problems = [...found.problems, ...engine.checkScenario(found, scenarioRun(scenario))]
    } catch {
      problems = found.problems
    }
  }
  let advice: readonly Finding[] | null = null
  if (adviser && found !== EMPTY_GRAPH) {
    try {
      const advised = adviser(useDoc.getState().doc, found, scenario)
      if (Array.isArray(advised)) advice = advised
    } catch {
      // Advice that cannot read this document leaves the engine's own list standing, with no fixes.
      advice = null
    }
  }
  // Until advice has registered, and where it has no answer: the engine's problems with no fixes (5.3).
  advice ??= problems.map(plainFinding)
  // Each list is the same list for as long as it says the same: nothing that reads one is told of a change in the other.
  const problemsNow = JSON.stringify(problems)
  const adviceNow = JSON.stringify(advice)
  if (problemsNow === problemsKey && adviceNow === adviceKey) return
  const next: Partial<Pick<RunState, 'problems' | 'advice'>> = {}
  if (problemsNow !== problemsKey) next.problems = problems
  if (adviceNow !== adviceKey) next.advice = advice
  problemsKey = problemsNow
  adviceKey = adviceNow
  useRun.setState(next)
  // The marks on shapes are drawn from the list: the scene draws a frame for it.
  touch()
}

/* ---------------------------------------------------------------- making a run */

function stopTimers(): void {
  if (redoTimer !== null) clearTimeout(redoTimer)
  if (sliceTimer !== null) clearTimeout(sliceTimer)
  if (compareTimer !== null) clearTimeout(compareTimer)
  redoTimer = null
  sliceTimer = null
  compareTimer = null
}

function slice(simulation: Simulation, budget: { events: number; ms: number }): void {
  const started = now()
  for (let events = 0; !simulation.done && events < budget.events && now() - started < budget.ms; events += SLICE_STEP) {
    simulation.advance(Number.POSITIVE_INFINITY, SLICE_STEP)
  }
}

/** How a run is asked of the engine. `root`: the inner diagram it is of, alone; null for the whole document. */
function simulateOptions(light: boolean, root: ID | null): SimulateOptions {
  const options: SimulateOptions = {}
  const extras = extrasOf(root)
  const staged = stagedWhatIf(openScenario())
  // The what-if on the stage is said by its id alone (5.3): the engine lays its changes in itself, after the
  // scenario's own and each for the whole run (R16), and the record says which what-if it was run with. What was
  // dropped in by hand comes after them: a fault dropped in wins while it is in force.
  if (staged) options.whatIf = staged.id
  // Said only for the lead: with nothing said the engine works out everything the scenario sends, as it always did.
  if (useRun.getState().part === 'lead') options.part = 'lead'
  if (seedOverride !== null) options.seed = seedOverride
  if (extras.starts.length > 0 || extras.changes.length > 0) options.extra = { starts: [...extras.starts], changes: [...extras.changes] }
  if (light) options.detail = 'light'
  return options
}

const NOT_WORKED_OUT = 'This scenario could not be worked out.'

/** Says that the engine could not work a run out. What it threw is for a developer, not for the screen. */
function sayNotWorkedOut(): void {
  say(NOT_WORKED_OUT, 'error')
}

/** How long the run on the stage is, as far as it is known: the playhead goes no further. */
function runLimit(): Seconds {
  return useRun.getState().run ? stageLimit : 0
}

/**
 * True where the run stands at its end: its record is whole and, in time, the playhead is at the run's limit;
 * in steps the last step is in hand and at rest. Play and the jump to the next breakpoint start over there.
 */
function standsAtEnd(): boolean {
  if (working) return false
  return useRun.getState().motion === 'time' ? head.time >= runLimit() : head.beat >= beatList.length - 1 && head.progress >= 1
}

/** Scenario seconds for each second of watching at speed 1: the whole run in about 45 seconds, never slower than life. */
function pace(): number {
  const { run } = useRun.getState()
  if (!run) return 1
  const growing = working?.shown ? Math.max(working.simulation.computedTo, run.scenario.clock.lasts) : 0
  return Math.max(1, Math.max(run.ended, growing) / WATCH_SECONDS)
}

function beatsOf(source: RunReader): readonly Beat[] {
  const { followCase } = useRun.getState()
  return followCase === null ? source.beats() : source.beats({ case: followCase })
}

function beatAt(time: Seconds): number {
  if (!reader) return -1
  const { followCase } = useRun.getState()
  const at = followCase === null ? reader.beatAt(time) : reader.beatAt(time, { case: followCase })
  return clamp(Math.round(at), -1, beatList.length - 1)
}

/**
 * Keeps the playhead where it was over a list of beats that was read again (another record, or the same one
 * saying other words): in beats on the beat that tells `step`, the first step of the beat it was on, wherever
 * that beat now is; when the step is gone, on the beat before (5.6); with no step, on its number as far as the
 * list goes. In time at its moment, as far as the record goes.
 */
function holdPlayhead(motion: 'beats' | 'time', step: ID | undefined): void {
  if (motion === 'beats') {
    let beat = clamp(head.beat, -1, beatList.length - 1)
    if (step !== undefined) {
      const at = beatList.findIndex((candidate) => candidate.steps.includes(step))
      beat = at >= 0 ? at : clamp(head.beat - 1, -1, beatList.length - 1)
    }
    // The beat in hand goes on gliding or resting as it was; only another one is shown at rest.
    if (beat !== head.beat) {
      head.beat = beat
      head.progress = 1
      head.rested = 0
    }
    head.time = beat >= 0 ? beatList[beat].start : clamp(head.time, 0, stageLimit)
  } else {
    head.time = clamp(head.time, 0, stageLimit)
    head.beat = beatAt(head.time)
  }
}

/**
 * Puts a record on the stage. `keep`: the playhead stays at its moment (in time) or on its beat (in beats),
 * as far as the record goes; otherwise it goes back to the start. `to`: how far a record that is still being
 * worked out is complete.
 */
function adopt(record: FactoryRun, source: FactoryGraph, opts: { keep: boolean; done: boolean; to: Seconds; root: ID | null }): void {
  const { motion } = useRun.getState()
  // The step on the stage is kept by its id (5.6): the first step told in the beat in hand, where it tells one.
  const step = opts.keep && motion === 'beats' && head.beat >= 0 ? beatList[head.beat]?.steps[0] : undefined
  // A run of an inner diagram alone is another run than the whole document's (2.5, I7): what the last change did
  // was said of the run that leaves the stage, and is not left standing beside this one. As with another part.
  const said = useRun.getState()
  const otherRun = said.run !== null && said.lastChange !== null && stageRoot !== opts.root
  reader = readerOf(record, source)
  graphs.set(record, source)
  runGraph = source
  beatList = beatsOf(reader)
  stageLimit = opts.done ? record.ended : opts.to
  stageRoot = opts.root
  stageDone = opts.done
  if (opts.done) owed = false
  if (!opts.keep) {
    head.time = 0
    head.beat = motion === 'beats' ? -1 : beatAt(0)
    head.progress = 1
    head.rested = 0
  } else {
    // The beat that tells that step now, wherever it has moved to; when the step is gone, the beat before it.
    holdPlayhead(motion, step)
  }
  // What it was worked out from is what the run was made from: noted once, for the trail and for what was read of
  // the same run before. The same run as one that was read already has its bottleneck at once.
  if (made && !ranOf.has(record)) ranOf.set(record, ranKey(record, made.basis, made.root, made.sent, made.content))
  takeKnown(record)
  useRun.setState({
    run: record,
    status: opts.done ? 'ready' : 'working',
    beats: beatList.length,
    beat: head.beat,
    time: head.time,
    alone: opts.root !== null,
    ...(otherRun ? { lastChange: null } : {}),
    // With the record, in one write: never this record with the bottleneck of the one before it (T9.4). A record
    // that is handed in (`load`) names none, and says in the same write what the stage lets go of for it.
    ...(handing ?? constraintField(record)),
  })
  if (keepStage) {
    // Made because another diagram came onto the stage: the stage stays where the person or a view put it. The
    // story moves the stage once for a beat, and this beat counts as shown.
    stayOnStage()
    if (opts.done) keepStage = false
  }
  // A whole record of the load writes its row in the trail, and its bottleneck is read in idle time (T9.4).
  followLoad()
  touch()
}

/**
 * Puts the record of a run that is still being worked out on the stage, once it has come far enough for the
 * playhead to stay where it is. Until then the record before it stays. True when it is on the stage.
 */
function show(job: Job): boolean {
  const to = job.simulation.computedTo
  const { run, motion } = useRun.getState()
  if (job.keep && run !== null) {
    if (to <= head.time) return false
    if (motion === 'beats' && head.beat >= 0) {
      // In beats the playhead is a beat: the record must have that many, and the step that beat tells, where it tells one.
      if (to < job.lookAt) return false
      job.lookAt = to * 1.5
      const step = beatList[head.beat]?.steps[0]
      const next = beatsOf(readerOf(job.simulation.run, job.graph))
      if (step === undefined ? next.length <= head.beat : !next.some((beat) => beat.steps.includes(step))) return false
    }
  }
  job.shown = true
  job.slicesSinceRead = 0
  job.readSpans = job.simulation.run.spans.length
  adopt(job.simulation.run, job.graph, { keep: job.keep, done: false, to, root: job.root })
  return true
}

/** The whole-document run reaches the diagram on the stage: something in the record happened inside it. */
function reachesStage(record: FactoryRun, scope: StationId): boolean {
  if (scope === '') return true
  const inside = `${scope}/`
  return record.spans.some((span) => span.at.startsWith(inside))
}

const WHAT_IF_NOT_TAKEN = 'That what-if could not be shown: the run cannot be worked out with it.'

/** True when the run on the stage would be compared with itself: "No what-if" with none on the stage, or the what-if that is on it. */
function comparedWithItself(): boolean {
  const { comparing } = useRun.getState()
  if (!comparing) return false
  const staged = stagedWhatIf(openScenario())?.id ?? null
  return comparing.what === 'noWhatIf' ? staged === null : comparing.what === 'whatIf' && comparing.whatIf === staged
}

/**
 * A what-if the engine cannot take is not left on the stage, where it would stop every run after this one: the
 * stage lets go of it and `again` works the run out without it. True when that worked, with a word to the
 * person. When it did not, the what-if was not what stood in the way, and it stays on the stage.
 */
function withoutWhatIf(again: () => boolean): boolean {
  if (!stagedWhatIf(openScenario())) return false
  const id = useRun.getState().whatIf
  const scenarioBefore = whatIfScenario
  whatIfScenario = null
  useRun.setState({ whatIf: null })
  if (!again()) {
    whatIfScenario = scenarioBefore
    useRun.setState({ whatIf: id })
    return false
  }
  // "No what-if" is no longer another run to compare with.
  if (comparedWithItself()) stopComparing()
  say(WHAT_IF_NOT_TAKEN, 'error')
  touch()
  return true
}

/**
 * Works the run of the scenario in hand out and puts it on the stage. Short runs are done when this returns;
 * a longer one carries on a slice each frame (`workAhead`). False when the engine could not do it: nothing has
 * changed then, the run on the stage and one that is still being worked out are as they were. `quiet`: the
 * caller says what could not be done, and what becomes of a what-if the run cannot be worked out with.
 */
function makeRun(opts: { keep: boolean; alone?: boolean; quiet?: boolean }): boolean {
  if (workOut(opts)) return true
  if (opts.quiet) return false
  if (withoutWhatIf(() => workOut(opts))) return true
  sayNotWorkedOut()
  return false
}

/** `makeRun` without its words: true when a run was made, false when the engine could not work it out. Every try is told to the count of the list in turn (./begunByAList.ts). */
function workOut(opts: { keep: boolean; alone?: boolean }): boolean {
  runTried()
  const scenario = openScenario()
  const whole = graphOfRun()
  const key = scenarioKey(scenario)
  const doc = drawingRun()
  let source = whole
  let root: ID | null = null
  let light = false
  let simulation: Simulation | null = null
  try {
    if (!(opts.alone && doc.openDiagramId)) {
      simulation = startRun(source, scenario, simulateOptions(false, null))
      slice(simulation, FIRST_SLICE)
      if (simulation.done && simulation.run.stopped === 'tooBig') {
        light = true
        simulation = startRun(source, scenario, simulateOptions(true, null))
        slice(simulation, FIRST_SLICE)
      }
    }
    if (doc.openDiagramId && (!simulation || (simulation.done && !reachesStage(simulation.run, stageScope())))) {
      // No work reaches the open inner diagram in this scenario: it is worked out alone, as if it were the main one (I7).
      root = doc.openDiagramId
      source = engine.readFactory(doc, { root })
      simulation = startRun(source, scenario, simulateOptions(light, root))
      slice(simulation, FIRST_SLICE)
    }
  } catch {
    return false
  }
  if (!simulation) return false
  stopTimers()
  working = null
  // What was asked by hand is in this run: nothing is left to take back.
  asked = []
  made = { basis: whole.basis, scenarioId: scenario.id, whole: key.whole, content: key.content, own: key.own, said: key.said, root, part: useRun.getState().part, seed: seedOverride, sent: sentKey(root) }
  owed = true
  try {
    if (simulation.done) {
      adopt(simulation.run, source, { keep: opts.keep, done: true, to: simulation.run.ended, root })
      settled()
    } else {
      working = { simulation, light, graph: source, scenario, root, keep: opts.keep, shown: false, readSpans: 0, lookAt: 0, slicesSinceRead: 0 }
      if (!show(working)) useRun.setState({ status: 'working' })
    }
    publishProgress()
    scheduleSlice()
    return true
  } catch {
    working = null
    publishProgress()
    return false
  }
}

/** A stream with no length set lasts one working day: the engine's rule (`ScenarioClock.lasts`). */
const WORKING_DAY = 8 * 3600

/**
 * Says how far the run that is being worked out has come (`useRun.progress`), in hundredths: a bar moves, and
 * the store is not written with every slice.
 */
function publishProgress(): void {
  let progress: number | null = null
  if (working) {
    const { clock, load } = working.scenario
    const length = clock.lasts > 0 ? clock.lasts : load === 'stream' ? WORKING_DAY : 0
    if (length > 0) progress = Math.floor(clamp(working.simulation.computedTo / length, 0, 1) * 100) / 100
  }
  if (useRun.getState().progress !== progress) useRun.setState({ progress })
}

/** What is being worked out goes on even when no frame is drawn: a view that only lists numbers needs it too. */
function scheduleSlice(): void {
  if (sliceTimer !== null || (!working && !comparingJob)) return
  const before = frameSlices
  sliceTimer = setTimeout(() => {
    sliceTimer = null
    if (frameSlices === before) workSlice(false)
    scheduleSlice()
  }, 32)
}

/** A frame's slice of what is still being worked out: the run, and after it the record it is compared with. */
function workAhead(exact: boolean): void {
  if (working || comparingJob) {
    frameSlices++
    workSlice(exact)
  }
  // An exporter's step: its picture waits for idle time no more than for the engine, so the bottleneck of every
  // record that stands whole by now is read at once.
  if (exact) readAll()
}

/**
 * One slice of a run that is still being worked out, or, when the run is whole, of the record it is compared
 * with. `exact` (an exporter's step): the whole of it at once, so the picture never waits for the engine.
 */
function workSlice(exact: boolean): void {
  const job = working
  if (!job) {
    compareSlice(exact)
    return
  }
  try {
    runSlice(job, exact)
  } finally {
    publishProgress()
  }
}

/** A slice of the run that is still being worked out; when it ends the run, the record takes the stage whole. */
function runSlice(job: Job, exact: boolean): void {
  try {
    if (exact) while (!job.simulation.done) job.simulation.advance(Number.POSITIVE_INFINITY, FIRST_SLICE.events)
    else slice(job.simulation, FRAME_SLICE)
    if (job.simulation.done && job.simulation.run.stopped === 'tooBig' && !job.light) {
      // Outgrown: once more, with a call's time and cost added to the visit that made it (R17).
      job.light = true
      // The record that outgrew the limits stays on the stage until the lighter one reaches the playhead.
      job.keep = job.keep || job.shown
      job.shown = false
      job.lookAt = 0
      job.simulation = startRun(job.graph, job.scenario, simulateOptions(true, job.root))
      slice(job.simulation, FRAME_SLICE)
    }
    if (job.simulation.done) {
      working = null
      if (sliceTimer !== null) clearTimeout(sliceTimer)
      sliceTimer = null
      // No work reaches the open inner diagram: that diagram alone (I7). Should that fail, the whole run stands.
      const alone = job.root === null && useDoc.getState().doc.openDiagramId && !reachesStage(job.simulation.run, stageScope())
      if (alone && makeRun({ keep: job.keep, alone: true })) return
      adopt(job.simulation.run, job.graph, { keep: job.keep || job.shown, done: true, to: job.simulation.run.ended, root: job.root })
      settled()
      scheduleSlice()
    } else if (!job.shown) {
      show(job)
    } else {
      // The record on the stage has grown: the playhead may go as far as it is complete now, which costs nothing.
      stageLimit = Math.max(stageLimit, job.simulation.computedTo)
      // Its beats are read again when the playhead comes to the last of those that were read, and not every slice.
      job.slicesSinceRead++
      const grown = job.simulation.run.spans.length !== job.readSpans
      if (grown && job.slicesSinceRead >= READ_AGAIN_AFTER && head.beat >= beatList.length - 2) {
        job.slicesSinceRead = 0
        job.readSpans = job.simulation.run.spans.length
        adopt(job.simulation.run, job.graph, { keep: true, done: false, to: job.simulation.computedTo, root: job.root })
      }
    }
  } catch {
    working = null
    // A long run with a what-if the engine cannot take fails here, at its end: once more without the what-if.
    if (withoutWhatIf(() => workOut({ keep: useRun.getState().run !== null }))) return
    if (useRun.getState().run) useRun.setState({ status: 'old' })
    sayNotWorkedOut()
  }
}

/**
 * True when a run is on the stage that is up to date, or was just made; makes one when there is none or it is old.
 * A list of view actions that has tried its most is not made one more (./begunByAList.ts): false then, with
 * nothing said and nothing written, and a run that was called old still comes at its moment.
 */
function ensureRun(): boolean {
  // Playback belongs to the AI factory interface: in Basic nothing is worked out, played or stepped.
  if (useUI.getState().appMode !== 'factory') return false
  const { status, run } = useRun.getState()
  if (run && (status === 'ready' || status === 'working')) return true
  return !runRefused() && makeRun({ keep: run !== null })
}

/**
 * True when there is a run to add to (work sent, a fault dropped in) or to set another beside (a comparison);
 * one is made when there is none, as `ensureRun` does. But a run that is old and has its moment coming (a what-if
 * just put on the stage, work just sent, another part, an edit) is not worked out here as well (5.5): a row of
 * such changes costs one run, 250 ms after the last, and a record asked to stand beside the run is there at once
 * (5.3), worked out for the run as it will be and again when that run stands.
 */
function runInHand(): boolean {
  if (useUI.getState().appMode !== 'factory') return false
  const { run, status } = useRun.getState()
  if (run !== null && status === 'old' && redoTimer !== null) return true
  return ensureRun()
}

/**
 * A run has come to stand whole on the stage: what the last edit did is said (5.4), the record it is compared
 * with follows, and a what-if on the stage is set beside the same run with no what-if (5.3).
 */
function settled(): void {
  sayLastChange()
  refreshBaseline()
  compareUnasked()
}

/**
 * "What did my change do?" (5.4). When an edit made the run old and it stands whole again for the same scenario,
 * part and what-if, the record that stood before is set aside and the difference said in one sentence; an edit
 * that changed nothing worth saying leaves nothing. The next edit replaces it. The run must be of the same
 * thing as the record before it: the whole document both times, or the same inner diagram alone (I7). An edit
 * inside a shape followed at once by the way out leaves a run of the whole document, and the record before the
 * edit was of the inner diagram alone: nothing is said of the two.
 */
function sayLastChange(): void {
  const before = editBefore
  editBefore = null
  if (!before) return
  const { run, part, lastChange } = useRun.getState()
  const staged = stagedWhatIf(openScenario())?.id ?? null
  let next: RunState['lastChange'] = null
  if (run && made && reader && run !== before.record && made.scenarioId === before.scenarioId && made.root === before.root && part === before.part && staged === before.whatIf) {
    try {
      const was = readerOf(before.record, graphs.get(before.record) ?? runGraph ?? graphOfRun())
      const said = describeDifference(before.record.totals, run.totals, { before: was.cases(), after: reader.cases(), names: { ...before.record.names, ...run.names } })
      if (said) next = { say: said, before: before.record, at: Date.now() }
    } catch {
      // A difference that cannot be said is not said.
      next = null
    }
  }
  if (next !== null || lastChange !== null) useRun.setState({ lastChange: next })
}

/**
 * A what-if on the stage is compared with "no what-if" unasked (5.3), unless another comparison is on or the
 * person turned comparing off while a what-if was on the stage, which is remembered until another scenario is
 * in hand.
 */
function compareUnasked(): void {
  const scenario = openScenario()
  const { comparing, run, status } = useRun.getState()
  if (comparing || !run || status !== 'ready' || compareOffFor === scenario.id) return
  const staged = stagedWhatIf(scenario)
  if (!staged || run.whatIf?.id !== staged.id) return
  startComparing('noWhatIf')
}

/** The record the run is compared with, worked out again for the run that is now on the stage. */
function refreshBaseline(): void {
  const { comparing, run } = useRun.getState()
  if (!comparing || !run) return
  // A record in hand is what it was given as: it stays beside the run, whatever the run now is. Of the other
  // part it is no longer something to set beside this one (the comparison follows the part).
  if (comparing.what === 'run') {
    if (comparing.run && comparing.run.part !== run.part) {
      stopComparing()
      touch()
    }
    return
  }
  // The what-if on the stage is another now, or none: a run is not compared with itself.
  if (comparedWithItself()) {
    stopComparing()
    touch()
  } else if (comparing.what === 'asDrawn' || comparing.what === 'noWhatIf') startComparing(comparing.what)
  else if (comparing.what === 'kept') startComparing({ kept: comparing.summary.id })
  else if (typeof comparing.whatIf === 'string') startComparing({ whatIf: comparing.whatIf })
  else stopComparing()
}

/** Stops comparing: the record, and one that is still being worked out. */
function stopComparing(): void {
  comparingJob = null
  baseline = null
  comparedKey = null
  if (compareTimer !== null) clearTimeout(compareTimer)
  compareTimer = null
  if (useRun.getState().comparing) useRun.setState({ comparing: null })
}

/**
 * The what-if a run is compared with was edited: the record beside the run is worked out again a moment after
 * the last change, as a run is after an edit. The run on the stage does not depend on that what-if and stays.
 */
function followCompared(scenario: Scenario): void {
  const { comparing } = useRun.getState()
  if (comparing?.what !== 'whatIf' || comparedKey === null) return
  const other = scenario.whatIfs?.find((candidate) => candidate.id === comparing.whatIf)
  if (compareTimer !== null) clearTimeout(compareTimer)
  compareTimer = null
  // Gone (the comparison stops with it), or edited and edited back: the record is the right one.
  if (!other || whatIfKey(other) === comparedKey) return
  compareTimer = setTimeout(() => {
    compareTimer = null
    // A run that is old or still being worked out brings the record it is compared with when it is whole.
    if (useRun.getState().status === 'ready') refreshBaseline()
  }, REDO_DELAY)
}

/** Two numbers that say the same, to the last places of rounding: a kept run may have been through a file. */
function near(a: number | null | undefined, b: number | null | undefined): boolean {
  if (typeof a !== 'number' || typeof b !== 'number') return (a ?? null) === (b ?? null)
  return a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
}

/**
 * True when a record that was worked out again is the run a kept summary is of: it came to the same, for the
 * whole factory and at every shape. A summary says its scenario, its seed and whether it was as drawn, and not
 * the what-if that was on the stage or what was sent and dropped in by hand: a run kept with any of those
 * cannot be worked out again from it, and the record would be another run under the kept one's name.
 */
function isKeptRun(kept: RunSummary, record: FactoryRun): boolean {
  const a = kept.totals
  const b = record.totals
  if (!a || !b) return false
  const same =
    near(a.started, b.started) &&
    near(a.done, b.done) &&
    near(a.failed, b.failed) &&
    near(a.dropped, b.dropped) &&
    near(a.open, b.open) &&
    near(a.leadTime?.typical, b.leadTime?.typical) &&
    near(a.leadTime?.slow, b.leadTime?.slow) &&
    near(a.time?.working, b.time?.working) &&
    near(a.time?.withPeople, b.time?.withPeople) &&
    near(a.time?.forPeople, b.time?.forPeople) &&
    near(a.time?.closed, b.time?.closed) &&
    near(a.time?.inLine, b.time?.inLine) &&
    near(a.time?.forMachines, b.time?.forMachines) &&
    near(a.time?.held, b.time?.held) &&
    near(a.cost, b.cost) &&
    near(a.tokens, b.tokens) &&
    near(a.peopleTime, b.peopleTime) &&
    near(a.touches, b.touches) &&
    near(a.laps, b.laps)
  if (!same) return false
  const stations = kept.stations ?? {}
  const ids = Object.keys(stations)
  if (ids.length !== Object.keys(record.stations).length) return false
  return ids.every((id) => {
    const was = stations[id]
    const is = record.stations[id]
    return is !== undefined && near(was.arrived, is.arrived) && near(was.finished, is.finished) && near(was.waited, is.waited) && near(was.worked, is.worked) && near(was.cost, is.cost) && near(was.tokens, is.tokens)
  })
}

function sayNothingToCompare(): void {
  say('There is nothing to compare with: that run could not be worked out.', 'error')
}

/** What a run can be compared with: see `RunState.compare`. */
type Compared = 'asDrawn' | 'noWhatIf' | { whatIf: ID } | { kept: ID } | ID

/**
 * Starts comparing with the same scenario as drawn, with no what-if or with another what-if, or with a kept
 * run. A short record is there when this returns; a long one is worked out a slice each frame, like the run
 * itself and after it (4.3), and until it is whole what the run was compared with before stays, when it is the
 * same thing.
 */
function startComparing(what: Compared): void {
  const { run, comparing } = useRun.getState()
  const { doc } = useDoc.getState()
  const kind: BaselineJob['what'] = what === 'asDrawn' || what === 'noWhatIf' ? what : typeof what === 'string' || 'kept' in what ? 'kept' : 'whatIf'
  const id = typeof what === 'string' ? what : 'kept' in what ? what.kept : what.whatIf
  comparingJob = null
  try {
    const graph = stageRoot ? engine.readFactory(drawingRun(), { root: stageRoot }) : graphOfRun()
    let job: BaselineJob
    if (kind === 'kept') {
      const kept = factoryOf(doc).kept.find((candidate) => candidate.id === id)
      if (!kept) {
        stopComparing()
        touch()
        return
      }
      // The whole record only when the same run can be worked out again: its factory and scenario still hold.
      const scenario = scenariosOf(doc).find((candidate) => candidate.id === kept.scenarioId)
      comparedKey = null
      if (!scenario || graph.basis !== kept.basis) {
        baseline = null
        useRun.setState({ comparing: { what: 'kept', whatIf: null, name: kept.name, summary: kept, run: null } })
        touch()
        return
      }
      const options: SimulateOptions = { seed: kept.seed, asDrawn: kept.asDrawn }
      // The part it was a run of, and the what-if it was kept with, when the scenario still has it: the same run again.
      if (kept.part === 'lead') options.part = 'lead'
      const with_ = kept.whatIf ? scenario.whatIfs?.find((candidate) => candidate.id === kept.whatIf?.id) : undefined
      if (with_) options.whatIf = with_.id
      job = { simulation: startRun(graph, scenario, options), light: false, graph, scenario, options, kept, name: kept.name, called: kept.name, what: kind, whatIf: null, from: null }
    } else {
      if (!run) return
      // The scenario in hand, of which the run on the stage is, on the same seed (R18) and with the work that
      // was sent by hand. (The record's own copy of the scenario is not asked: it has that work written into it.)
      const scenario = openScenario()
      const byHand = extrasOf(stageRoot)
      const options: SimulateOptions = { seed: run.seed }
      // The comparison follows the part: the lead is set beside the lead, the load beside the load. (The part
      // the store is on: a run that is old may still be of the other one for a moment.)
      if (useRun.getState().part === 'lead') options.part = 'lead'
      let other: WhatIf | null = null
      if (kind === 'asDrawn') {
        // Neither the scenario's changes, nor a what-if, nor what was dropped in: the two differ by the changes alone.
        options.asDrawn = true
        if (byHand.starts.length > 0) options.extra = { starts: [...byHand.starts] }
      } else {
        // Its own changes and what was dropped in by hand stay: the two differ by the what-if alone.
        other = kind === 'whatIf' ? (scenario.whatIfs?.find((candidate) => candidate.id === id) ?? null) : null
        if (kind === 'whatIf' && !other) {
          stopComparing()
          touch()
          return
        }
        // The other what-if by its id alone: the engine lays its changes in, before what was dropped in by hand.
        if (other) options.whatIf = other.id
        if (byHand.starts.length > 0 || byHand.changes.length > 0) options.extra = { starts: [...byHand.starts], changes: [...byHand.changes] }
      }
      // What the what-if says now: when it says something else, this record is worked out again (`followCompared`).
      comparedKey = other ? whatIfKey(other) : null
      const from = { sent: sentKey(stageRoot), content: contentWith(scenario, other) }
      job = { simulation: startRun(graph, scenario, options), light: false, graph, scenario, options, kept: null, name: comparedName(scenario, kind, other), called: comparedCalled(kind, other), what: kind, whatIf: other?.id ?? null, from }
    }
    slice(job.simulation, FIRST_SLICE)
    if (!compareReady(job)) {
      comparingJob = job
      const same = comparing !== null && comparing.what === job.what && (comparing.whatIf ?? null) === job.whatIf && (job.kept === null || comparing.summary.id === job.kept.id)
      if (!same) {
        baseline = null
        const summary = job.kept ?? engine.summarize(job.simulation.run, job.name, new Date().toISOString())
        useRun.setState({ comparing: { what: job.what, whatIf: job.whatIf, name: job.called, summary, run: null } })
      }
      scheduleSlice()
    }
  } catch {
    stopComparing()
    sayNothingToCompare()
  }
  touch()
}

/**
 * Puts the record a run is compared with beside it, once it is worked out to its end. False while it is not.
 * A record too big to keep whole is started again with a call's time and cost added to its visit (R17).
 */
function compareReady(job: BaselineJob): boolean {
  if (job.simulation.done && job.simulation.run.stopped === 'tooBig' && !job.light) {
    job.light = true
    job.simulation = startRun(job.graph, job.scenario, { ...job.options, detail: 'light' })
    slice(job.simulation, FRAME_SLICE)
  }
  if (!job.simulation.done) return false
  const record = job.simulation.run
  comparingJob = null
  if (job.kept && !isKeptRun(job.kept, record)) {
    // Not the run that was kept (it had a what-if in, or work sent or a fault dropped in by hand): its totals only.
    baseline = null
    useRun.setState({ comparing: { what: 'kept', whatIf: null, name: job.kept.name, summary: job.kept, run: null } })
    return true
  }
  baseline = readerOf(record, job.graph)
  graphs.set(record, job.graph)
  // What it was worked out from is what its job was started with: for the trail, and for what was read of the same run before.
  if (job.from !== null) ranOf.set(record, ranKey(record, job.graph.basis, stageRoot, job.from.sent, job.from.content))
  const summary = job.kept ?? engine.summarize(record, job.name, new Date().toISOString())
  useRun.setState({ comparing: { what: job.what, whatIf: job.whatIf, name: job.called, summary, run: record } })
  // A record worked out for the run on the stage was never on the stage itself: it writes its row here (T9.4),
  // so that "No what-if" has its numbers as soon as a what-if is on the stage. A kept run is a run of another
  // time, and a run of an inner diagram alone another run than the whole document's: neither is a row.
  if (job.kept === null && stageRoot === null) noteWhole(record, summary)
  return true
}

/** One slice of the record the run is compared with. */
function compareSlice(exact: boolean): void {
  const job = comparingJob
  if (!job) return
  try {
    const toItsEnd = (): void => {
      while (!job.simulation.done) job.simulation.advance(Number.POSITIVE_INFINITY, FIRST_SLICE.events)
    }
    const wasDone = job.simulation.done
    if (exact) toItsEnd()
    else slice(job.simulation, FRAME_SLICE)
    // The slice that ends a long record closes it with a pass over the whole of it, and its summary is another:
    // the record comes onto the stage with the next slice, so no frame has to wait for both.
    if (!exact && !wasDone && job.simulation.done) return
    let ready = compareReady(job)
    if (!ready && exact) {
      // Outgrown and started again in light detail: that one to its end as well.
      toItsEnd()
      ready = compareReady(job)
    }
    if (ready) {
      if (sliceTimer !== null) clearTimeout(sliceTimer)
      sliceTimer = null
      touch()
    }
  } catch {
    stopComparing()
    sayNothingToCompare()
    touch()
  }
}

/* -------------------------------------------------------- following the document */

/** The run no longer says what the factory would do: it is worked out again a moment after the last change. */
function markOld(): void {
  // A run that was handed in is never worked out again (`load`): nothing makes it old.
  if (handedIn !== null) return
  // What was being worked out was of the factory as it was. The run stays owed, should the change be taken back.
  working = null
  comparingJob = null
  publishProgress()
  if (sliceTimer !== null) clearTimeout(sliceTimer)
  sliceTimer = null
  // What made the run old may have dropped the record of the load that was put aside: its bottleneck goes with
  // it, in the same write that calls the run old.
  const field = constraintField(useRun.getState().run)
  if (useRun.getState().status !== 'old') useRun.setState({ status: 'old', ...field })
  else if ('constraint' in field) useRun.setState(field)
  if (redoTimer !== null) clearTimeout(redoTimer)
  redoTimer = setTimeout(redo, REDO_DELAY)
  // …and may have made the trail another load's.
  followLoad()
}

/**
 * Works the run that was called old out again, the playhead kept. When it cannot be worked out with what was
 * asked by hand since the run that stands (a what-if, a part, work sent, a fault dropped in), that is taken
 * back, newest first, with a word to the person, until a run can be made or the one that stands is right again.
 */
function redo(): void {
  redoTimer = null
  // (A run that was handed in is never worked out again.)
  if (useRun.getState().status !== 'old' || handedIn !== null) return
  // What was asked by hand was taken back before its moment came (a row of what-ifs gone through and back to
  // the one that was on the stage, work sent and cleared): the run that stands is the right one, and nothing
  // is worked out.
  if (standsAgain()) {
    asked = []
    // The record it is compared with may have been dropped part-way when the run was called old.
    const compared = useRun.getState().comparing
    if (compared && compared.run === null && comparingJob === null) refreshBaseline()
    // A what-if that was taken off and put back lost its comparison on the way: it is set beside "No what-if" again.
    compareUnasked()
    return
  }
  const pending = asked
  asked = []
  if (pending.length === 0) {
    makeRun({ keep: true })
    return
  }
  if (makeRun({ keep: true, quiet: true })) return
  for (let at = pending.length - 1; at >= 0; at--) {
    pending[at].undo()
    say(pending[at].say, 'error')
    // A what-if that was not taken leaves the one before it on the stage: what was asked to stand beside the
    // run meanwhile may now be the run itself.
    if (comparedWithItself()) stopComparing()
    if (useRun.getState().status !== 'old' || standsAgain() || makeRun({ keep: true, quiet: true })) return
  }
  makeRun({ keep: true })
}

/** True when the run on the stage was made from what the factory, the scenario, the part, the luck and what was sent say now, whichever diagram it is of. */
function madeFromWhatStands(): boolean {
  if (!made) return false
  const key = scenarioKey(openScenario())
  return made.basis === graphOfRun().basis && made.whole === key.whole && made.part === useRun.getState().part && made.seed === seedOverride && made.sent === sentKey(made.root)
}

/** True when the run on the stage is what is wanted now: made from what stands, and not of an inner diagram alone that is no longer the open one. */
function stillHolds(): boolean {
  if (!made) return false
  const { doc } = useDoc.getState()
  const otherRoot = made.root !== null && made.root !== (doc.openDiagramId ?? null)
  return !otherRoot && madeFromWhatStands()
}

/** What was asked was taken back and the run on the stage is the right one again: it is ready as it stands. */
function standsAgain(): boolean {
  if (!useRun.getState().run || !stageDone || owed || !stillHolds()) return false
  useRun.setState({ status: 'ready' })
  // Its row is in the trail again, should what was asked meanwhile have started the trail anew.
  followLoad()
  touch()
  return true
}

/** What the last look at the factory and the scenario saw, so that only a change of them starts the wait again. */
let seen = { basis: '', whole: '' }

/**
 * The stage lets go of a what-if that is not the scenario in hand's: another scenario was taken in hand, or the
 * what-if is gone from it (a delete, an undo). "No what-if" is then no longer something to compare with, and
 * neither is a what-if the scenario no longer has.
 */
function tidyWhatIf(scenario: Scenario): void {
  const { whatIf, comparing } = useRun.getState()
  const has = (id: ID | null): boolean => id !== null && (scenario.whatIfs?.some((candidate) => candidate.id === id) ?? false)
  let letGo = false
  if (whatIf !== null && (whatIfScenario !== scenario.id || !has(whatIf))) {
    whatIfScenario = null
    // Another what-if (none) is on the stage: what the last change did was said of the run with it.
    editBefore = null
    // The record of the other part was of the what-if that is let go, as when a what-if is taken off by hand
    // (`setWhatIf`): it goes here, with the bottleneck it named, and not a few lines later (`refresh`).
    aside = null
    useRun.setState({ whatIf: null, lastChange: null, ...constraintField(useRun.getState().run) })
    letGo = true
  }
  if (!comparing) return
  if ((comparing.what === 'whatIf' && !has(comparing.whatIf ?? null)) || (comparing.what === 'noWhatIf' && letGo)) {
    stopComparing()
    touch()
  }
}

/** A change of a scenario that says other words than when it was run: which one, and what it said then and says now. */
interface Reworded {
  index: number
  was: string | undefined
  now: string | undefined
}

/** Two values of a scenario's words that say the same (a camera's pose, the shapes a step shows). */
function sameWords(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

/**
 * A scenario as it was run, saying the words the scenario says now: nothing a run depends on is touched. A
 * step's caption, title, notes, shot, what it shows, how its shapes look and what takes part beside the work, what a hop and a start call their work, why a change
 * is made (4.8). `named`: a hop or a start calls its work something else, which the engine wrote onto the work
 * itself, its copies and its calls.
 */
function withWords(ran: Scenario, scenario: Scenario): { scenario: Scenario; steps: boolean; named: boolean; reworded: Reworded[] } {
  const now = new Map((scenario.steps ?? []).map((step) => [step.id, step]))
  let stepsDiffer = false
  let named = false
  const steps = (ran.steps ?? []).map((step) => {
    const said = now.get(step.id)
    if (!said) return step
    const hops = said.hops.length === step.hops.length && said.hops.some((hop, index) => hop.label !== step.hops[index].label)
    if (STEP_NO_RUN_READS.every((key) => sameWords(said[key], step[key])) && !hops) return step
    stepsDiffer = true
    if (hops) named = true
    // The caption, which every step holds, keeps its place; the others are taken off and laid after the rest.
    const next: Scenario['steps'][number] = { ...step }
    for (const key of STEP_NO_RUN_READS) if (key !== 'say') delete next[key]
    if (hops) {
      next.hops = step.hops.map((hop, index) => {
        const { label: _label, ...bare } = hop
        const label = said.hops[index].label
        return label === undefined ? bare : { ...bare, label }
      })
    }
    const lay = <K extends StepNoRunReads>(key: K): void => {
      if (said[key] !== undefined) next[key] = said[key]
    }
    STEP_NO_RUN_READS.forEach((key) => lay(key))
    return next
  })
  // The scenario's own starts come first in the record's copy; what was sent by hand follows them.
  const listed = scenario.starts ?? []
  const starts = (ran.starts ?? []).map((start, index) => {
    if (index >= listed.length || listed[index].label === start.label) return start
    named = true
    const { label: _label, ...bare } = start
    const label = listed[index].label
    return label === undefined ? bare : { ...bare, label }
  })
  // The scenario's own changes come first in the record's copy; what was tried and dropped in by hand follows them.
  const own = scenario.changes ?? []
  const reworded: Reworded[] = []
  const changes = (ran.changes ?? []).map((change, index) => {
    if (index >= own.length || own[index].say === change.say) return change
    reworded.push({ index, was: change.say, now: own[index].say })
    const { say: _say, ...rest } = change
    return own[index].say === undefined ? rest : { ...rest, say: own[index].say }
  })
  const { whatIfs: _whatIfs, ...rest } = ran
  const worded: Scenario = { ...rest, name: scenario.name, about: scenario.about, starts, steps, changes }
  if (scenario.whatIfs) worded.whatIfs = scenario.whatIfs
  return { scenario: worded, steps: stepsDiffer, named, reworded }
}

/**
 * Gives a record's copy of the scenario the words the scenario says now, and the marks its changes left on the
 * timeline the words those changes say now (a mark says why a change was made). False when a mark cannot be
 * given its words here: the words were taken away (the engine says such a change in words of its own), or it
 * cannot be told which mark is the change's. That record is worked out again.
 */
function wordRecord(record: FactoryRun, scenario: Scenario): { steps: boolean; marks: boolean; named: boolean } {
  const before = record.scenario.changes ?? []
  const worded = withWords(record.scenario, scenario)
  record.scenario = worded.scenario
  // The what-if it was run with is called what the scenario calls it now: a what-if's name makes no run old
  // (4.8), and a run kept after the rename, or the results as text, say the name as it is.
  const tried = record.whatIf
  const called = tried ? scenario.whatIfs?.find((candidate) => candidate.id === tried.id)?.name : undefined
  if (tried && called !== undefined && called !== tried.name) record.whatIf = { ...tried, name: called }
  let marks = true
  for (const { index, was, now } of worded.reworded) {
    const from = before[index].from
    // A change that holds from the start leaves no mark, and neither does one the run never came to.
    if (from === undefined || !(from >= 0)) continue
    const candidates = record.marks.filter((mark) => mark.kind === 'change' && mark.time === from)
    if (candidates.length === 0) continue
    // Marks at one moment are in the order of the changes that made them.
    const peers = before.flatMap((change, at) => (change.from === from ? [at] : []))
    const said = was ? candidates.filter((mark) => mark.say === was) : []
    const mark = peers.length === candidates.length ? candidates[peers.indexOf(index)] : said.length === 1 ? said[0] : undefined
    if (mark && now) mark.say = now
    else marks = false
  }
  return { steps: worded.steps, marks, named: worded.named }
}

/** The summary of a record worked out for the run, named as the scenario and the what-if it has in are called now. */
function summaryNamed(summary: RunSummary, name: string, scenario: Scenario, other: WhatIf | null): RunSummary {
  const next: RunSummary = { ...summary, name, scenarioName: scenario.name }
  if (next.whatIf && other && next.whatIf.id === other.id) next.whatIf = { ...next.whatIf, name: other.name }
  return next
}

/**
 * Words changed and nothing a run depends on: the run stays as it is, and its record says the words as they
 * are now: its copy of the scenario (so a kept run, a headline and the beats of a told scenario read them), the
 * what-if it was run with as it is called now, the marks its changes left on the timeline, and the name of the
 * record it is compared with.
 */
function takeWords(scenario: Scenario, key: ScenarioKey): void {
  if (!made) return
  made = { ...made, said: key.said }
  const { run, comparing } = useRun.getState()
  // A run that is still being worked out makes the marks of its changes as it comes to them, in the words they
  // had when it was started: when those are other words now, it is started again.
  let again = false
  // What a hop or a start calls its work is written onto the work by the engine: that record is worked out again.
  let named = false
  if (working) {
    working.scenario = scenario
    const record = working.simulation.run
    const ran = record.scenario.changes ?? []
    const worded = withWords(record.scenario, scenario)
    again = worded.reworded.some(({ index }) => ran[index].from !== undefined)
    if (worded.named) named = true
    if (record !== run) wordRecord(record, scenario)
  }
  if (run) {
    const worded = wordRecord(run, scenario)
    if (!worded.marks) again = true
    if (worded.named) named = true
    if (worded.steps && reader && runGraph) {
      // The beats of a told scenario carry its captions: they are read again. A caption that was emptied folds
      // its step into the stop before it, and one that was written gives it a stop of its own (4.6): the list
      // may be one shorter or longer, so its length is said again and the playhead stays on the step it was on.
      const { motion, beats, beat, time } = useRun.getState()
      const step = motion === 'beats' && head.beat >= 0 ? beatList[head.beat]?.steps[0] : undefined
      readers.delete(run)
      reader = readerOf(run, runGraph)
      beatList = beatsOf(reader)
      holdPlayhead(motion, step)
      if (beats !== beatList.length || beat !== head.beat || time !== head.time) useRun.setState({ beats: beatList.length, beat: head.beat, time: head.time })
    }
  }
  const other = comparing?.what === 'whatIf' ? (scenario.whatIfs?.find((candidate) => candidate.id === comparing.whatIf) ?? null) : null
  // (A kept run and a record in hand keep the names they came with.)
  if (comparing && comparing.what !== 'kept' && comparing.what !== 'run' && (comparing.what !== 'whatIf' || other)) {
    // A record worked out for the run is named after the scenario, and after the what-if it has in.
    const name = comparedName(scenario, comparing.what, other)
    const called = comparedCalled(comparing.what, other)
    let whole = true
    if (comparingJob && comparingJob.kept === null) {
      comparingJob.name = name
      comparingJob.called = called
      comparingJob.scenario = scenario
      if (!wordRecord(comparingJob.simulation.run, scenario).marks) whole = false
    }
    if (comparing.run && !wordRecord(comparing.run, scenario).marks) whole = false
    if (comparing.summary.name !== name || comparing.summary.scenarioName !== scenario.name || comparing.name !== called) {
      useRun.setState({ comparing: { ...comparing, name: called, summary: summaryNamed(comparing.summary, name, scenario, other) } })
    }
    if (!whole && !again) refreshBaseline()
  }
  if (again) {
    // The run is owed again, should this be followed by a change that is taken back.
    owed = true
    markOld()
  } else if (named) {
    // Words only: the record is worked out again at once and quietly. The run is never called old, and nothing
    // is said of what the change did (5.4). Should it fail, the record keeps the names it had.
    editBefore = null
    makeRun({ keep: true, quiet: true })
  }
  touch()
}

/**
 * The record beside the run answers to its name while the run itself is old and takes no words (it is about to
 * be worked out again): the scenario's name, and the name of the what-if it has in. A kept run and a record in
 * hand keep the names they came with.
 */
function nameCompared(scenario: Scenario): void {
  const { comparing } = useRun.getState()
  if (!comparing || comparing.what === 'kept' || comparing.what === 'run') return
  const other = comparing.what === 'whatIf' ? (scenario.whatIfs?.find((candidate) => candidate.id === comparing.whatIf) ?? null) : null
  if (comparing.what === 'whatIf' && !other) return
  const name = comparedName(scenario, comparing.what, other)
  const called = comparedCalled(comparing.what, other)
  if (comparingJob && comparingJob.kept === null) {
    comparingJob.name = name
    comparingJob.called = called
  }
  // The record itself names its what-if as it is called now, until it is worked out again with the run.
  const tried = comparing.run?.whatIf
  if (comparing.run && tried && other && tried.id === other.id && tried.name !== other.name) comparing.run.whatIf = { ...tried, name: other.name }
  if (comparing.summary.name !== name || comparing.summary.scenarioName !== scenario.name || comparing.name !== called) {
    useRun.setState({ comparing: { ...comparing, name: called, summary: summaryNamed(comparing.summary, name, scenario, other) } })
  }
}

/** Looks at the document and the scenario in hand again: the problems, and whether the run on the stage still holds. */
function refresh(): void {
  const scenario = openScenario()
  // A run that was handed in gives way to another scenario taken in hand; the copy `editableScenario` makes of a
  // built-in scenario is that scenario, so it stays.
  if (handedIn !== null && handedIn.scenarioId !== scenario.id && !sameScenario(handedIn.scenarioId, scenario.id)) handedGivesWay()
  // Another scenario in hand, or one that gained or lost its load: the open view's part is looked at again (5.3).
  // It is only noted here: a run of the other part is found old below, and worked out again a moment later.
  lookAtWish(scenario)
  tidyWhatIf(scenario)
  const found = graphOfRun()
  const key = scenarioKey(scenario)
  // An edit drops the record of the part that is off the stage (2.3): it was of the factory and the scenario as they were.
  if (aside && (aside.made.basis !== found.basis || aside.made.whole !== key.whole)) {
    aside = null
    // Was it the load's, its bottleneck goes with it, before anything else is said of the change (T9.4).
    const field = constraintField(useRun.getState().run)
    if ('constraint' in field) useRun.setState(field)
  }
  followCompared(scenario)
  // The trail is of the drawing and of the load as they are: it starts again the moment either is another (T9.4).
  tidyTried(scenario)
  nameTried(scenario)
  publishProblems(scenario)
  const { doc } = useDoc.getState()
  // What was sent from a shape that is gone goes with the shape (5.3).
  pruneExtras(doc)
  const { run, status, comparing, part } = useRun.getState()
  if (comparing?.what === 'kept' && !factoryOf(doc).kept.some((kept) => kept.id === comparing.summary.id)) stopComparing()
  if (!made || !run) {
    seen = { basis: found.basis, whole: '' }
    return
  }
  // A run of an inner diagram alone belongs to that diagram: back outside, the whole document's run is due.
  const otherRoot = made.root !== null && made.root !== (doc.openDiagramId ?? null)
  const edited = made.basis !== found.basis || made.whole !== key.whole
  const holds = !edited && !otherRoot && made.part === part && made.seed === seedOverride && made.sent === sentKey(made.root)
  if (holds && made.said !== key.said) takeWords(scenarioRun(scenario), key)
  else if (!holds) nameCompared(scenario)
  if (holds && seen.basis === found.basis && seen.whole === key.whole) return
  seen = { basis: found.basis, whole: key.whole }
  if (holds) {
    // Changed and changed back (an undo): nothing was changed, and the run on the stage is the right one again…
    editBefore = null
    if (status === 'old') {
      if (redoTimer !== null) clearTimeout(redoTimer)
      redoTimer = null
      if (owed) {
        // …unless it was still being worked out when the change dropped the rest of it: a record that is not
        // worked out to its end is not ready, so it is worked out again.
        makeRun({ keep: true })
      } else {
        useRun.setState({ status: 'ready' })
        // The change and its undo were two changes of the drawing: the trail began again, with this record's row.
        followLoad()
        // The record it is compared with may have been dropped part-way in the same way.
        const compared = useRun.getState().comparing
        if (compared && compared.run === null && comparingJob === null) refreshBaseline()
      }
    }
    return
  }
  const otherScenario = made.scenarioId !== scenario.id
  // The copy `editableScenario` makes of a built-in scenario is that scenario, in the document from here on, for
  // as long as it says the same. Every other scenario is another one, also one that reads the same: a duplicate
  // a person made of the scenario in hand.
  const itsCopy = otherScenario && made.content === key.content && sameScenario(made.scenarioId, scenario.id)
  if (otherScenario && !itsCopy) {
    // Another scenario altogether: it starts at its beginning, with its own luck and nothing followed. What was
    // sent and dropped in by hand belonged to the one before (5.3), and so did a comparison turned off and what
    // the last change did. The camera's hold stays: only what was followed is let go (6.7).
    seedOverride = null
    extrasByRoot.clear()
    compareOffFor = null
    editBefore = null
    if (phaseTurned) {
      // The story that fits the phase came with the press on the phase: the play goes on where it stood.
      useRun.setState({ followCase: null, lastChange: null })
    } else {
      head.time = 0
      head.beat = -1
      head.progress = 1
      head.rested = 0
      useRun.setState({ playing: false, followCase: null, time: 0, beat: -1, lastChange: null })
    }
  } else if (edited && made.part === part && status === 'ready' && stageDone) {
    // An edit made a run that stood whole old: that record is what "After your change" is said against (5.4),
    // when the run stands again for the same scenario, part and what-if. The first of a row of edits counts.
    const staged = stagedWhatIf(scenario)?.id ?? null
    if ((run.whatIf?.id ?? null) === staged) editBefore ??= { record: run, scenarioId: scenario.id, part, whatIf: staged, root: made.root }
  }
  // The copy (the first edit of a built-in scenario copies it into the document) is the scenario the run is of
  // from here on: the edit that follows is an edit of it, not another scenario. And another scenario is taken
  // in hand once: the next look finds it the scenario the run is of.
  if (otherScenario) made = { ...made, scenarioId: scenario.id, content: key.content }
  markOld()
}

/** Another document on the stage: nothing of the run, of what it was compared with or of where it stood means anything now. */
function dropRun(): void {
  stopTimers()
  working = null
  made = null
  reader = null
  stageLimit = 0
  stageRoot = null
  stageDone = false
  owed = false
  comparingJob = null
  comparedKey = null
  runGraph = null
  baseline = null
  beatList = NO_BEATS
  extrasByRoot.clear()
  seedOverride = null
  seen = { basis: '', whole: '' }
  stagedBeat = ''
  whatIfScenario = null
  aside = null
  editBefore = null
  asked = []
  compareOffFor = null
  copies.clear()
  leftSteps = null
  keepStage = false
  lensRead = null
  wishedFor = null
  // Nothing of the document before is read any more, and its trail is not this document's.
  toRead = []
  unbookReading()
  triedOf = null
  rowRecords.clear()
  readOf.clear()
  trials.clear()
  chipSaid = null
  drops++
  head.time = 0
  head.beat = -1
  head.progress = 1
  head.rested = 0
  calloutsByOwner.clear()
  // A run that was handed in goes with its document, and so does what was put aside for it.
  handedIn = null
  useRun.setState({
    handed: false,
    run: null,
    status: 'none',
    progress: null,
    comparing: null,
    lastChange: null,
    whatIf: null,
    constraint: null,
    tried: [],
    playing: false,
    time: 0,
    beat: -1,
    beats: 0,
    followCase: null,
    cameraHeld: false,
    spotlight: null,
    callouts: [],
    caption: null,
    alone: false,
  })
  touch()
}

/**
 * What the open view plays (`useRun.wantPart`, 5.3): kept, and applied again when another scenario is taken in
 * hand and when the scenario in hand gains or loses its load (`refresh`), so no view has to watch for either.
 */
let wished: RunPart | 'keep' = 'keep'
/** The scenario the wish was last applied to, and whether it had a load then. */
let wishedFor: { id: ID; load: boolean } | null = null

/**
 * The drawing whose load somebody ASKED for: a view that plays the load as it opens, a person's choice of part.
 * Null until then; the ask holds while that drawing is open.
 */
let loadAskedOf: ID | null = null

/** Notes that the load of the open drawing was asked for. */
function noteLoadAsked(): void {
  loadAskedOf = useDoc.getState().doc.id
}

/**
 * True while the scenario has a load that the stage works out: on every drawing once it was asked for
 * (`noteLoadAsked`); UNASKED, as the store starts and as a view that keeps the part finds it, not for a drawing
 * in which nothing says how work runs (src/model/saysNoWork.ts), which starts on the lead. What
 * the strip says of a load is the chip's own to rule (`chipWaits`).
 */
function loadRuns(scenario: Scenario): boolean {
  if (!hasLoad(scenario)) return false
  const { doc } = useDoc.getState()
  return loadAskedOf === doc.id || !storeIsQuiet()
}

/**
 * The part the wish asks for: the load only while the scenario in hand has one (else the lead); 'keep' leaves it,
 * but for a lead that was taken unasked (`leadUnasked`), which was the load and is the load again where one is
 * worked out. `unasked`: this lead is taken for want of a drawing that says work, and nobody chose it.
 */
function partWished(scenario: Scenario): { part: RunPart; unasked: boolean } {
  const { part: stands, leadUnasked } = useRun.getState()
  const want = wished === 'keep' ? (leadUnasked && stands === 'lead' ? 'load' : stands) : wished
  const part: RunPart = want === 'load' && !loadRuns(scenario) ? 'lead' : want
  return { part, unasked: wished === 'keep' && part === 'lead' && want === 'load' && hasLoad(scenario) }
}

/**
 * Applies the wish again when another scenario is in hand or the one in hand gained or lost its load. The part
 * is only noted: `refresh`, which asks, finds the run old and works it out again a moment later, from its start.
 * A person's own choice of part (`setPart`) stands until then.
 */
function lookAtWish(scenario: Scenario): void {
  // The view that is open still asks, also of a drawing that was opened under it.
  if (wished === 'load') noteLoadAsked()
  const load = loadRuns(scenario)
  if (wishedFor && wishedFor.id === scenario.id && wishedFor.load === load) return
  wishedFor = { id: scenario.id, load }
  const { part, unasked: leadUnasked } = partWished(scenario)
  if (part === useRun.getState().part) {
    if (leadUnasked !== useRun.getState().leadUnasked) useRun.setState({ leadUnasked })
    return
  }
  // A run that was handed in is of no part of the scenario: the part is noted for the next run that is worked
  // out, and the record stays where it is.
  if (handedIn !== null) {
    useRun.setState({ part, leadUnasked })
    return
  }
  // Neither record is of what the scenario sends now.
  aside = null
  editBefore = null
  head.time = 0
  head.beat = -1
  head.progress = 1
  head.rested = 0
  useRun.setState({ part, leadUnasked, playing: false, lastChange: null, time: 0, beat: -1, ...constraintField(useRun.getState().run) })
  touch()
}

/** Puts a part on the stage, where it is not there: the run of the other part is kept aside or noted (2.3). */
function takePart(part: RunPart): void {
  const { part: stands, run } = useRun.getState()
  if (part === stands) return
  if (useUI.getState().appMode !== 'factory' || run === null || handedIn !== null) {
    // No run yet (the next one is of it), or Basic, where nothing is worked out, or a run that was handed in,
    // which is of no part and stays where it is: the part is noted.
    aside = null
    editBefore = null
    useRun.setState({ part, lastChange: null, ...constraintField(run) })
    followLoad()
    touch()
    return
  }
  swapPart(part)
}

/**
 * Keeps the record on the stage for when its part comes back (2.3): only one that stands whole and is of the
 * part it is said to be of, and never a run of an inner diagram alone (I7).
 */
function putAside(): void {
  const { run, status, followCase } = useRun.getState()
  aside = null
  if (!run || !made || !runGraph || status !== 'ready' || !stageDone || working !== null || made.root !== null || run.part !== made.part) return
  // Its own playhead as it stood in steps: a view that moves in time sets the motion before it says its part,
  // and the start before the first step is the first step by then. It comes back before the first step.
  aside = { part: made.part, record: run, graph: runGraph, made, head: { ...head, beat: beatLeft() ?? head.beat }, followCase }
}

/** The record kept aside for a part, when it is still the run that is wanted: made from what stands now. */
function asideFor(part: RunPart): Aside | null {
  if (!aside || aside.part !== part) return null
  const key = scenarioKey(openScenario())
  const holds = aside.made.basis === graphOfRun().basis && aside.made.whole === key.whole && aside.made.seed === seedOverride && aside.made.sent === sentKey(null)
  if (!holds) aside = null
  return aside
}

/** Puts a record that was kept aside back on the stage: the same record, on its own playhead (2.3). */
function bringBack(kept: Aside): void {
  stopTimers()
  working = null
  comparingJob = null
  asked = []
  made = kept.made
  Object.assign(head, kept.head)
  if (useRun.getState().followCase !== kept.followCase) useRun.setState({ followCase: kept.followCase })
  // Its beats are its own: the beat it was left on is not looked for among the other part's.
  beatList = NO_BEATS
  adopt(kept.record, kept.graph, { keep: true, done: true, to: kept.record.ended, root: null })
  publishProgress()
  // The scenario may say other words than when it was put aside: its copy says them as they are now.
  const scenario = openScenario()
  const key = scenarioKey(scenario)
  if (made.said !== key.said) takeWords(scenarioRun(scenario), key)
  // The comparison follows the part.
  refreshBaseline()
  compareUnasked()
  // A swap is not a step: the stage stays on the diagram it is on, whichever diagram the beat in hand is in. It
  // goes to a beat's diagram when a step, a seek or the play comes to one.
  stayOnStage()
}

/**
 * Puts the other part of the scenario on the stage (2.3, 5.3): pauses, keeps the record that leaves, and brings
 * the other one back at once, the same record on its own playhead, when it still holds. Else that part is
 * worked out a moment from now (5.5), from its start.
 */
function swapPart(part: RunPart): void {
  const state = useRun.getState()
  const before = state.part
  if (state.playing) useRun.setState({ playing: false })
  const coming = asideFor(part)
  putAside()
  editBefore = null
  useRun.setState({ part, lastChange: null })
  if (coming) {
    bringBack(coming)
    publishHead()
    return
  }
  head.time = 0
  head.beat = state.motion === 'beats' ? -1 : beatAt(0)
  head.progress = 1
  head.rested = 0
  if (state.followCase !== null) {
    // What was followed was a piece of work of the other part's run.
    useRun.setState({ followCase: null })
    if (reader) beatList = beatsOf(reader)
  }
  useRun.setState({ time: head.time, beat: head.beat, beats: beatList.length })
  asked.push({
    undo: () => {
      useRun.setState({ part: before })
      const back = asideFor(before)
      if (back) bringBack(back)
    },
    say: NOT_WORKED_OUT,
  })
  markOld()
  touch()
}

/* ------------------------------------------- a story that goes inside a shape */

/** True while the stage is on its way to the diagram of the beat in hand: the beat waits for it. */
let travelling = false
/** The beat the stage last went to the diagram of: the story moves the stage once for a beat, the person after that. */
let stagedBeat = ''

/**
 * A beat of a told scenario may be in the diagram inside a shape (I5): when the beat in hand changes to one
 * whose diagram is not the one on the stage, that diagram is opened, and closed again when the story comes out.
 * A beat that changes while the stage is still on its way is looked at when the stage arrives, so the stage
 * always ends on the diagram of the beat in hand.
 */
function followBeat(): void {
  if (travelling) return
  const { motion, run } = useRun.getState()
  const beat = motion === 'beats' && run ? beatList[head.beat] : undefined
  const key = beat ? `${head.beat}:${beat.scope}` : ''
  if (key === stagedBeat) return
  stagedBeat = key
  // A run of the open diagram alone has no other diagram to go to.
  if (!beat || stageRoot !== null || useUI.getState().appMode !== 'factory' || beat.scope === stageScope()) return
  travelling = true
  void travelTo(beat.scope)
    .catch(() => {})
    .finally(() => {
      travelling = false
      // The story may have moved on meanwhile: to the diagram of the beat that is in hand now.
      followBeat()
      touch()
    })
}

/** The beat in hand counts as shown where the stage is: the story does not move the stage for it. */
function stayOnStage(): void {
  const { motion, run } = useRun.getState()
  const beat = motion === 'beats' && run ? beatList[head.beat] : undefined
  stagedBeat = beat ? `${head.beat}:${beat.scope}` : ''
}

/**
 * Takes the stage to the diagram of the beat in hand, as a step to that beat does. A change of view lands on a
 * beat without moving the stage (and a person may have closed that diagram): a view that tells the beat asks
 * for this when it wants the stage there. Nothing to do with no beat in hand, or when the stage is there.
 */
export function showBeat(): void {
  stagedBeat = ''
  followBeat()
}

/** The diagram `showDiagram` was last asked for while the stage was on its way: the one gone to when it arrives. */
let askedScope: StationId | null = null

/**
 * Takes the stage to a diagram of the run, as `followBeat` does for a step: for whatever stops a run at a
 * shape that may be in a diagram that is not open (a breakpoint: src/ui/breakpoints/onStop.ts). Nothing for a
 * run of the open diagram alone, which has no other diagram to go to (the main one would close the very
 * diagram the run is of), and nothing where the stage is there. A scope asked while the stage is on its way
 * here is the one gone to when it arrives: the last asked wins.
 */
export function showDiagram(scope: StationId): void {
  if (stageRoot !== null || useUI.getState().appMode !== 'factory') return
  if (!travelling && scope === stageScope()) return
  askedScope = scope
  if (travelling) return
  travelling = true
  void (async () => {
    while (askedScope !== null) {
      const next = askedScope
      askedScope = null
      if (next !== stageScope()) await travelTo(next)
    }
  })()
    .catch(() => {})
    .finally(() => {
      travelling = false
      followBeat()
      touch()
    })
}

async function travelTo(scope: StationId): Promise<void> {
  // The stage of a reader has one way into a diagram, which holds it to the bounds of that stage: no run moves it.
  if (stageIsAReaders()) return
  const { closeTo, openDiagramOf } = await import('../scene/diagramTransition')
  const want = scope === '' ? [] : scope.split('/')
  const here = stageScope()
  const have = here === '' ? [] : here.split('/')
  let shared = 0
  while (shared < want.length && shared < have.length && want[shared] === have[shared]) shared++
  if (shared < have.length) {
    const before = useUI.getState().selection
    const nothingSelected = before.nodeIds.length === 0 && before.edgeIds.length === 0
    if (!(await closeTo(shared))) return
    // A close ends by selecting the shape it came out of, as after a person's Escape. The story selected
    // nothing, so nothing stays selected: a shape selected by the playback would take the keys of a person
    // who is only watching.
    const { selection, clearSelection } = useUI.getState()
    if (nothingSelected && selection.edgeIds.length === 0 && selection.nodeIds.length === 1 && selection.nodeIds[0] === have[shared]) clearSelection()
  }
  for (const nodeId of want.slice(shared)) {
    if (!(await openDiagramOf(nodeId, { create: false }))) return
  }
}

/* ------------------------------------------------------------------- the store */

function publishHead(): void {
  sincePublish = 0
  const state = useRun.getState()
  if (state.time !== head.time || state.beat !== head.beat) useRun.setState({ time: head.time, beat: head.beat })
  followBeat()
}

/** Lands on a beat, at rest: everything of it has arrived. */
function landOnBeat(index: number): void {
  head.beat = clamp(index, -1, beatList.length - 1)
  head.progress = 1
  head.rested = 0
  head.time = head.beat >= 0 ? beatList[head.beat].start : 0
}

function nearestSpeed(speed: number): number {
  if (!Number.isFinite(speed) || speed <= 0) return useRun.getState().speed
  let best = RUN_SPEEDS[0]
  for (const candidate of RUN_SPEEDS) {
    if (Math.abs(Math.log(candidate / speed)) < Math.abs(Math.log(best / speed))) best = candidate
  }
  return best
}

/**
 * The shape to send work from when none is given: the selected source, else the first place work starts in the
 * run on the stage, which is the open diagram's own first source when that diagram is run alone (I7).
 */
function sendFrom(at: ID | undefined): NodeRef | null {
  const { doc } = useDoc.getState()
  const found = graphOfRun()
  const scope = stageScope()
  const here = (nodeId: ID): NodeRef => (doc.openDiagramId ? { node: nodeId, diagram: doc.openDiagramId } : { node: nodeId })
  if (at !== undefined) return doc.nodes[at] ? here(at) : null
  const stationOf = (nodeId: ID) => found.stations.get(scope ? `${scope}/${nodeId}` : nodeId)
  const selected = useUI.getState().selection.nodeIds.find((nodeId) => stationOf(nodeId)?.role === 'source')
  if (selected !== undefined) return here(selected)
  if (stageRoot !== null && runGraph) {
    const entry = runGraph.stations.get(runGraph.entries[0] ?? '')
    return entry ? here(entry.nodeId) : null
  }
  const first = found.entries[0]
  return first === undefined ? null : { node: first }
}

/**
 * Says why a thing that changes a simulated run is not done to the run that was handed in: the reason of
 * `HANDED_REFUSALS` with its full stop, once (`say`). Nothing else is done.
 */
function refuseHanded(why: keyof typeof HANDED_REFUSALS): void {
  say(`${HANDED_REFUSALS[why]}.`)
}

/**
 * Takes the run that was handed in off the stage (`useRun.unload`, and where it gives way to another scenario in
 * hand): no run, nothing being worked out and none owed, as when an exporter takes its run off (`takeRunOff`);
 * the playback stops and nothing is followed. The what-if that was put aside is on the stage again when the
 * scenario it is of is still in hand and still has it. All of it in one write: no listener sees a stage that says
 * it was handed a run and has none. Nothing is asked: whoever shows a run asks for one (`ensure`). With nothing
 * handed in, nothing is done.
 */
function takeHandedOff(): void {
  const put = handedIn
  if (put === null) return
  handedIn = null
  stopTimers()
  working = null
  comparingJob = null
  comparedKey = null
  made = null
  reader = null
  runGraph = null
  baseline = null
  beatList = NO_BEATS
  stageLimit = 0
  stageRoot = null
  stageDone = false
  owed = false
  aside = null
  editBefore = null
  asked = []
  leftSteps = null
  keepStage = false
  stagedBeat = ''
  seen = { basis: graphOfRun().basis, whole: '' }
  head.time = 0
  head.beat = -1
  head.progress = 1
  head.rested = 0
  const scenario = openScenario()
  const still = put.scenarioId === scenario.id || sameScenario(put.scenarioId, scenario.id)
  const back = put.whatIf !== null && still && (scenario.whatIfs?.some((candidate) => candidate.id === put.whatIf) ?? false) ? put.whatIf : null
  whatIfScenario = back === null ? null : scenario.id
  useRun.setState({ run: null, status: 'none', handed: false, progress: null, comparing: null, lastChange: null, whatIf: back, playing: false, time: 0, beat: -1, beats: 0, followCase: null, alone: false, ...trialOnStage(back) })
  // The trail is looked at as after any run that left the stage, and the readings that waited while the record was on it are booked again.
  followLoad()
  bookReading()
  touch()
}

/**
 * A run that was handed in gives way to another scenario taken in hand (the picker, the agent, a URL): it is
 * taken off the stage, and that scenario's own run is worked out a moment from now, from its start and with its
 * own luck, as the run of any other scenario is after the one before it (5.5).
 */
function handedGivesWay(): void {
  takeHandedOff()
  seedOverride = null
  compareOffFor = null
  redoTimer = setTimeout(() => {
    redoTimer = null
    if (useRun.getState().status === 'none' && useUI.getState().appMode === 'factory') makeRun({ keep: false })
  }, REDO_DELAY)
}

export const useRun: UseBoundStore<StoreApi<RunState>> = create<RunState>()((set, get) => ({
  run: null,
  // Everything the scenario sends, as every run was before there were parts: a view says what it plays when it opens (`wantPart`).
  part: 'load',
  leadUnasked: false,
  status: 'none',
  progress: null,
  problems: [],
  advice: [],
  lastChange: null,
  comparing: null,
  whatIf: null,
  lensGroups: null,
  constraint: null,
  tried: [],
  playing: false,
  motion: motionOf(useUI.getState().factoryView),
  time: 0,
  beat: -1,
  beats: 0,
  speed: 1,
  followCase: null,
  cameraHeld: false,
  spotlight: null,
  lightBeats: true,
  callouts: [],
  caption: null,
  alone: false,
  handed: false,

  play: () => {
    if (get().playing || !ensureRun()) return
    const { motion } = get()
    if (motion === 'time' && reducedMotion()) {
      // The jump to the next breakpoint plays nothing: while a breakpoint is set it is a way on, named with its key.
      const jumpCanRun = useUI.getState().appMode === 'factory' && breakpointsNow(useDoc.getState().doc).size > 0
      say(lessMotionHoldsPlay(jumpCanRun ? { key: shortcutLabel(JUMP_TO_BREAKPOINT) } : null))
      return
    }
    // Play at the end starts over, as a player does.
    if (standsAtEnd()) {
      head.time = 0
      head.beat = motion === 'beats' ? -1 : beatAt(0)
      head.progress = 1
    }
    // In beats the first step leaves at once: the rest comes after each beat, not before the first.
    head.rested = motion === 'beats' ? beatRest(get().caption, get().speed) : 0
    set({ playing: true })
    publishHead()
    touch()
  },

  pause: () => {
    if (!get().playing) return
    set({ playing: false })
    publishHead()
    touch()
  },

  toggle: () => (get().playing ? get().pause() : get().play()),

  restart: () => {
    head.time = 0
    head.beat = get().motion === 'beats' ? -1 : beatAt(0)
    head.progress = 1
    head.rested = 0
    if (get().playing) set({ playing: false })
    publishHead()
    touch()
  },

  stepForward: () => {
    if (!ensureRun()) return
    if (get().playing) set({ playing: false })
    if (get().motion === 'beats') {
      if (head.beat < beatList.length - 1) {
        head.beat += 1
        head.time = beatList[head.beat].start
        // With less motion asked for, a step is shown at its end, with no glide.
        head.progress = reducedMotion() ? 1 : 0
      } else if (beatList.length > 0 && !working) {
        // On the last step of a run that is whole: the first step, as P starts over at the end. Whoever watched
        // the lead walk to its end steps into its telling from the beginning.
        head.beat = 0
        head.time = beatList[0].start
        head.progress = reducedMotion() ? 1 : 0
      } else {
        head.progress = 1
      }
      head.rested = 0
    } else if (reader) {
      const next = reader.nextStop(head.time, 1, get().followCase ?? undefined)
      if (next !== null) {
        head.time = clamp(next, 0, runLimit())
        head.beat = beatAt(head.time)
      } else if (!working) {
        // Nothing more happens in a run that is whole: the start, as P starts over at the end, and as a step
        // does at the last step of a run in steps.
        head.time = 0
        head.beat = beatAt(0)
      }
    }
    publishHead()
    touch()
  },

  stepBack: () => {
    if (!ensureRun()) return
    if (get().playing) set({ playing: false })
    if (get().motion === 'beats') {
      // Back is to the step before, as it stood when everything of it had arrived.
      landOnBeat(head.beat - 1)
    } else if (reader) {
      const before = reader.nextStop(head.time, -1, get().followCase ?? undefined)
      head.time = before === null ? 0 : clamp(before, 0, runLimit())
      head.beat = beatAt(head.time)
    }
    publishHead()
    touch()
  },

  seek: (time) => {
    if (!Number.isFinite(time) || !ensureRun()) return
    head.time = clamp(time, 0, runLimit())
    head.beat = beatAt(head.time)
    head.progress = 1
    head.rested = 0
    publishHead()
    touch()
  },

  seekBeat: (index) => {
    if (!Number.isFinite(index) || !ensureRun()) return
    landOnBeat(Math.round(index))
    publishHead()
    touch()
  },

  setSpeed: (speed) => {
    const next = nearestSpeed(speed)
    if (next !== get().speed) set({ speed: next })
    touch()
  },

  faster: () => {
    const next = RUN_SPEEDS.find((speed) => speed > get().speed + 1e-9)
    if (next !== undefined) get().setSpeed(next)
  },

  slower: () => {
    const next = [...RUN_SPEEDS].reverse().find((speed) => speed < get().speed - 1e-9)
    if (next !== undefined) get().setSpeed(next)
  },

  setMotion: (motion) => {
    if (get().motion === motion) return
    // The moment stays: in beats, the beat that moment falls in, at rest. Where the playhead has not moved since
    // it left steps, it is the beat it stood on then: before the first step stays before the first step.
    const stoodOn = motion === 'beats' ? beatLeft() : null
    leftSteps = motion === 'time' && get().run ? { beats: beatList, time: head.time, beat: head.beat } : null
    head.beat = stoodOn ?? beatAt(head.time)
    head.progress = 1
    head.rested = 0
    // Nobody stepped or played: the stage stays on the diagram it is on, whichever diagram that beat is in.
    // It goes to a beat's diagram when a step, a seek or the play comes to one.
    const landed = motion === 'beats' && get().run ? beatList[head.beat] : undefined
    stagedBeat = landed ? `${head.beat}:${landed.scope}` : ''
    // With less motion asked for nothing plays by itself in time: what was playing in beats stops here.
    if (motion === 'time' && get().playing && reducedMotion()) set({ motion, playing: false })
    else set({ motion })
    publishHead()
    touch()
  },

  follow: (caseId, opts) => {
    const next = caseId === null || !Number.isFinite(caseId) ? null : caseId
    // Asking again for the piece of work that is followed gives the camera back to it (stage.ts), unless it is
    // taken in hand without the camera.
    const held = next !== null && opts?.camera !== false
    if (held) followAsks++
    if (get().cameraHeld !== held) set({ cameraHeld: held })
    wake()
    if (next === get().followCase) return
    set({ followCase: next })
    if (reader) {
      // The beats are now the hops of that piece of work; the moment stays.
      beatList = beatsOf(reader)
      head.beat = beatAt(head.time)
      head.progress = 1
      head.rested = 0
      set({ beats: beatList.length })
    }
    publishHead()
    touch()
  },

  holdCamera: (on) => {
    // With nothing followed the hold keeps the step of the lead in view (6.7).
    const held = on ?? !get().cameraHeld
    if (held === get().cameraHeld) return
    // Held afresh: the camera goes back to the work from wherever the person left it (stage.ts).
    if (held) followAsks++
    set({ cameraHeld: held })
    wake()
  },

  sendOne: (at) => {
    if (!runInHand()) return
    // Work is sent into a run that is worked out again with it: not into one that was handed in.
    if (handedIn !== null) {
      refuseHanded('send')
      return
    }
    const from = sendFrom(at)
    if (!from) {
      say('There is nowhere to send work from: no shape of this diagram starts work.')
      return
    }
    const sent = extrasOf(stageRoot)
    const start: ScenarioStart = { at: from, when: head.time }
    sent.starts.push(start)
    tookLast = start
    // Both parts' runs have it from now on; neither is what the last edit did.
    aside = null
    editBefore = null
    // Not taken: it is not left in hand, where it would spoil every run after this one.
    asked.push({
      undo: () => {
        sent.starts = sent.starts.filter((one) => one !== start)
      },
      say: 'That piece of work could not be sent: the run cannot be worked out with it.',
    })
    markOld()
  },

  changeNow: (change) => {
    if (!runInHand()) return
    // A change dropped in is worked out from now on: not in a run that was handed in.
    if (handedIn !== null) {
      refuseHanded('send')
      return
    }
    const byHand = extrasOf(stageRoot)
    const mine: ScenarioChange = { ...change, from: change.from ?? head.time }
    byHand.changes.push(mine)
    aside = null
    editBefore = null
    // Not taken: it is not left in hand, where it would spoil every run after this one.
    asked.push({
      undo: () => {
        byHand.changes = byHand.changes.filter((one) => one !== mine)
      },
      say: 'That change could not be made: the run cannot be worked out with it.',
    })
    markOld()
  },

  rerun: (opts) => {
    if (useUI.getState().appMode !== 'factory') return
    // A run that was handed in happened once: it is not worked out again, with this luck or another.
    if (handedIn !== null) {
      refuseHanded('again')
      return
    }
    const seedBefore = seedOverride
    // A luck by its number (the owner's feature "lucks"): the scenario's own number takes the choice away.
    if (opts?.seed !== undefined) seedOverride = opts.seed === openScenario().clock.seed ? null : opts.seed
    else if (opts?.reseed) seedOverride = (get().run?.seed ?? seedOverride ?? openScenario().clock.seed) + 1
    const pending = editBefore
    // Asked for by hand: nothing is said of what an edit did (5.4).
    editBefore = null
    if (!runRefused() && makeRun({ keep: get().run !== null })) {
      // With other luck the record of the other part is another run too.
      if (opts?.reseed || opts?.seed !== undefined) {
        aside = null
        followLoad()
      }
    } else {
      seedOverride = seedBefore
      editBefore = pending
    }
  },

  setPart: (wanted) => {
    // The load only while the scenario in hand has one: with none, the lead stays on the stage (5.2).
    if (wanted === 'load') noteLoadAsked()
    // A part that is chosen is nobody's lead for want of a load any more.
    if (get().leadUnasked) set({ leadUnasked: false })
    takePart(wanted === 'load' && !loadRuns(openScenario()) ? 'lead' : wanted)
  },

  wantPart: (part) => {
    wished = part
    if (part === 'load') noteLoadAsked()
    const scenario = openScenario()
    wishedFor = { id: scenario.id, load: loadRuns(scenario) }
    const next = partWished(scenario)
    // The part the view finds is put on the stage as it is: only a view that says the load asks for one.
    takePart(next.part)
    if (next.unasked !== get().leadUnasked) set({ leadUnasked: next.unasked })
  },

  clearExtra: () => {
    let any = false
    for (const extras of extrasByRoot.values()) if (extras.starts.length > 0 || extras.changes.length > 0) any = true
    extrasByRoot.clear()
    if (!any) return
    aside = null
    editBefore = null
    // The run on the stage is worked out again without them a moment from now, the playhead kept.
    if (useUI.getState().appMode === 'factory' && get().run !== null) markOld()
    else followLoad()
  },

  setLensGroups: (groups) => {
    const next = groups && groups.length > 0 ? [...groups] : null
    const before = get().lensGroups
    if (next === before || (next !== null && before !== null && next.length === before.length && next.every((id, index) => id === before[index]))) return
    set({ lensGroups: next })
    touch()
  },

  ensure: () => {
    // The view that is open shows a run the moment it opens: should another document come onto the stage under
    // it, its run is made again.
    const ui = useUI.getState()
    ensuredUnder = ui.appMode === 'factory' ? ui.factoryView : null
    // Nothing in Basic, and nothing when a run is there or being worked out, whatever its state: one that is
    // old is worked out again by itself.
    if (get().run === null && working === null) ensureRun()
  },

  compare: (what) => {
    if (what === null) {
      // Turned off with a what-if on the stage: it is not compared unasked again until another scenario is in hand (5.3).
      const scenario = openScenario()
      if (stagedWhatIf(scenario)) compareOffFor = scenario.id
      stopComparing()
      touch()
      return
    }
    // A run that was handed in is not worked out, so no other run of it can be: only a record in hand is set beside it.
    if (handedIn !== null && !(typeof what === 'object' && 'run' in what)) {
      refuseHanded('compare')
      return
    }
    // The person chose what to compare with: comparing is on again.
    compareOffFor = null
    if (typeof what === 'object' && 'run' in what) {
      // A record in hand ("Before my last change"): nothing is worked out. It is read on the graph it was made
      // on, which the store kept beside it; a record from elsewhere on the graph of the run on the stage.
      if (useUI.getState().appMode !== 'factory') return
      stopComparing()
      try {
        const summary = engine.summarize(what.run, what.name, new Date().toISOString())
        baseline = readerOf(what.run, graphs.get(what.run) ?? runGraph ?? graphOfRun())
        set({ comparing: { what: 'run', name: what.name, summary, run: what.run } })
      } catch {
        baseline = null
        sayNothingToCompare()
      }
      touch()
      return
    }
    // A run is not compared with itself: nothing is asked then, and what it was compared with, if anything, stays.
    const itself = (): boolean => {
      const staged = stagedWhatIf(openScenario())?.id ?? null
      return what === 'noWhatIf' ? staged === null : typeof what === 'object' && 'whatIf' in what && what.whatIf === staged
    }
    if (itself()) return
    // A kept run brings its own totals; every other run is worked out for the run on the stage, so there is one.
    // (Making that run may take a what-if off the stage that the engine cannot take: it is looked at again.)
    const kept = typeof what === 'string' ? what !== 'asDrawn' && what !== 'noWhatIf' : 'kept' in what
    if (useUI.getState().appMode !== 'factory' || (!kept && !runInHand()) || itself()) return
    startComparing(what)
  },

  setWhatIf: (id) => {
    const scenario = openScenario()
    const next = id !== null && scenario.whatIfs?.some((candidate) => candidate.id === id) ? id : null
    const before = get().whatIf
    if (next === before) return
    // A what-if changes a run that is worked out: none comes onto the stage beside a run that was handed in.
    if (handedIn !== null) {
      refuseHanded('whatIf')
      return
    }
    const scenarioBefore = whatIfScenario
    whatIfScenario = next === null ? null : scenario.id
    // Both parts' records were of the what-if that was on the stage, and so was what the last change did.
    aside = null
    editBefore = null
    set({ whatIf: next, lastChange: null, ...constraintField(get().run), ...trialOnStage(next) })
    touch()
    // What the run was compared with is now the run itself: "No what-if" with none on the stage, or this what-if.
    if (comparedWithItself()) {
      stopComparing()
      touch()
    }
    // With no run yet, the next one has it. Else the run is worked out again with it a moment from now (5.5),
    // the playhead kept: a row of what-ifs gone through costs one run.
    if (useUI.getState().appMode !== 'factory' || get().run === null) {
      followLoad()
      return
    }
    // Not taken: the stage keeps the what-if it had.
    asked.push({
      undo: () => {
        whatIfScenario = scenarioBefore
        useRun.setState({ whatIf: before })
      },
      say: WHAT_IF_NOT_TAKEN,
    })
    markOld()
  },

  keep: (name) => {
    const { run } = get()
    if (!run) return
    // A kept run is one the scenario can be compared with, worked out again: a run that was handed in is kept as a file.
    if (handedIn !== null) {
      refuseHanded('keep')
      return
    }
    if (!stageDone) {
      // Still growing, or the rest of it was dropped by a change: a record that is not whole has no totals to keep.
      say('This run is still being worked out. Keep it when it is ready.')
      return
    }
    const docStore = useDoc.getState()
    const label = name?.trim() || keptName(factoryOf(docStore.doc).kept.length + 1)
    try {
      docStore.keepRun(engine.summarize(run, label, new Date().toISOString()))
    } catch (error) {
      say(`This run could not be kept: ${error instanceof Error ? error.message : String(error)}`, 'error')
    }
  },

  setSpotlight: (spotlight) => {
    if (get().spotlight === spotlight) return
    set({ spotlight })
    touch()
  },

  setLightBeats: (on) => {
    if (get().lightBeats === on) return
    set({ lightBeats: on })
    touch()
  },

  setCallouts: (owner, callouts) => {
    if (callouts.length === 0) {
      if (!calloutsByOwner.delete(owner)) return
    } else {
      // Whose plate it is: filled here, whatever the caller wrote.
      calloutsByOwner.set(owner, callouts.map((callout) => ({ ...callout, owner })))
    }
    set({ callouts: [...calloutsByOwner.values()].flat() })
    touch()
  },

  setCaption: (caption) => {
    if (get().caption === caption) return
    set({ caption })
    touch()
  },

  load: (run, opts) => {
    // Playback belongs to the AI factory interface: in Basic nothing comes onto the stage.
    if (useUI.getState().appMode !== 'factory') return false
    const source = graphOfRun()
    const keep = opts?.keep === true
    const { followCase, playing } = get()
    let followed: number | null = null
    try {
      // With `keep`, what was followed stays when the record still has that piece of work; else nothing is followed.
      followed = keep && followCase !== null && run.items.some((item) => item.case === followCase) ? followCase : null
      // Read on the drawing as it stands now: a record that was read on the drawing as it was is read again. And
      // read here, where nothing has changed yet: a record the reader cannot read does not come onto the stage.
      if (graphs.get(run) !== source) readers.delete(run)
      const of = readerOf(run, source)
      const beats = followed === null ? undefined : { case: followed }
      of.beats(beats)
      of.beatAt(keep ? head.time : 0, beats)
    } catch {
      return false
    }
    const scenario = openScenario()
    // What was on the stage when the first record came is put aside; a record that takes another's place leaves that as it was put.
    handedIn ??= { scenarioId: scenario.id, whatIf: stagedWhatIf(scenario)?.id ?? null }
    // What was being worked out stops, and nothing of the run before is kept, owed or waited for.
    stopTimers()
    working = null
    comparingJob = null
    comparedKey = null
    baseline = null
    made = null
    owed = false
    aside = null
    editBefore = null
    asked = []
    extrasByRoot.clear()
    whatIfScenario = null
    unbookReading()
    if (followed !== followCase) set({ followCase: followed })
    handing = { handed: true, constraint: null, comparing: null, lastChange: null, whatIf: null, progress: null, playing: keep && playing }
    try {
      adopt(run, source, { keep, done: true, to: run.ended, root: null })
    } finally {
      handing = null
    }
    return true
  },

  unload: () => takeHandedOff(),
}))

/* -------------------------------------------------------- this frame's values */

/** This frame's playhead and cursor, for the stage contract and for a view's own frame callbacks. */
export function playhead(): { time: Seconds; cursor: Cursor } {
  const { motion, speed } = useRun.getState()
  const beat = motion === 'beats' && head.beat >= 0 ? beatList[head.beat] : undefined
  if (beat) return { time: head.time, cursor: { at: 'beat', beat, progress: head.progress } }
  // An item that has just arrived is still seen on its connector for what 0.6 s of watching is worth (3.5).
  const glide = motion === 'time' ? GLIDE_SECONDS * pace() * speed : 0
  // At a stop the picture is the record's: work that has arrived stands at its shape (`glideSince`).
  return { time: head.time, cursor: { at: 'time', time: head.time, glide: glideSince(useRun.getState().run, glide, head.time) } }
}

/**
 * Seconds of watching the playback has rested on the step in hand since its glide ended, as its clock counts
 * them while it plays in steps (`advancePlayback`); 0 while a step glides. What a movie's time line is asked
 * with beside the cursor (`filmSecond` of movie/times.ts): the film's rest is the playback's own.
 */
export function playheadRested(): number {
  return head.rested
}

/** The reader of the run on the stage, and of the record it is compared with, each made once for its run. */
export function runReader(): RunReader | null {
  return reader
}

export function baselineReader(): RunReader | null {
  return baseline
}

/**
 * The beats of the run on the stage, as the playback itself uses them: the list `useRun.beat` counts in and
 * `useRun.beats` is the length of (the steps of a told scenario, else the hops of the first piece of work or of
 * the one that is followed). Remembered: the same list until the run, what is followed or a caption changes.
 * Empty with no run.
 */
export function runBeats(): readonly Beat[] {
  return beatList
}

/* ---------------------------------------------------------------- for exporters */

declare const playbackSnapshot: unique symbol
/** How the playback stood, to hand back to `restorePlayback`. Opaque. */
export interface PlaybackSnapshot {
  readonly [playbackSnapshot]: true
}

interface Snapshot {
  head: Head
  playing: boolean
  motion: 'beats' | 'time'
  speed: number
  followCase: number | null
  cameraHeld: boolean
  /** True when a run was on the stage: one that was made since for a stage that had none is taken off again. */
  hadRun: boolean
}

/** For exporters: how the playback stands, to leave it as it was found. */
export function snapshotPlayback(): PlaybackSnapshot {
  const { playing, motion, speed, followCase, cameraHeld, run } = useRun.getState()
  const snapshot: Snapshot = { head: { ...head }, playing, motion, speed, followCase, cameraHeld, hadRun: run !== null }
  return snapshot as unknown as PlaybackSnapshot
}

/**
 * Takes the run off the stage and leaves everything else: the scenario in hand, the what-if, what was sent by
 * hand, what there is to fix, what a view lit, its plates and its caption. Nothing is left being worked out and
 * no run is owed.
 */
export function takeRunOff(): void {
  stopTimers()
  working = null
  comparingJob = null
  comparedKey = null
  made = null
  reader = null
  runGraph = null
  baseline = null
  beatList = NO_BEATS
  stageLimit = 0
  stageRoot = null
  stageDone = false
  owed = false
  aside = null
  editBefore = null
  asked = []
  leftSteps = null
  keepStage = false
  stagedBeat = ''
  seen = { basis: graphOfRun().basis, whole: '' }
  head.time = 0
  head.beat = -1
  head.progress = 1
  head.rested = 0
  // No record of the load is held any more: no bottleneck is named, in the same write. (The trail keeps the rows of what was held.)
  useRun.setState({ run: null, status: 'none', progress: null, comparing: null, lastChange: null, time: 0, beat: -1, beats: 0, alone: false, ...constraintField(null) })
  followLoad()
}

/**
 * Asks for a run as `ensure()` does, for a while only: for presenting, which needs one also under a view that
 * shows none by itself (Build, before the first Play). The answer puts back what was found, when that while is
 * over: a stage that had no run, under a view that had asked for none, has none again and asks for none, so
 * that a document that comes onto it next gets none either. Where a run was there, where the view shows one the
 * moment it opens, or where another view is open by then, nothing is taken: that run is the view's.
 */
export function ensureForAWhile(): () => void {
  const { factoryView } = useUI.getState()
  const madeHere = useRun.getState().run === null && ensuredUnder !== factoryView
  useRun.getState().ensure()
  return () => {
    if (!madeHere || useUI.getState().factoryView !== factoryView) return
    ensuredUnder = null
    takeRunOff()
  }
}

/**
 * Puts the playback back as a snapshot found it: playing or not, the motion, the speed, what was followed,
 * whether the camera was held (with nothing followed too: 6.7) and where the playhead stood (as far as the run
 * now on the stage goes, should it have been worked out again since). A run that was made since for a stage
 * that had none (a clip had to make one) is taken off again: the stage is left exactly as it was found.
 */
export function restorePlayback(snapshot: PlaybackSnapshot): void {
  const saved = snapshot as unknown as Snapshot
  // (A run that was handed in since (`load`) is no run a clip made: it stays, as on a stage that had a run.)
  if (saved.hadRun === false && useRun.getState().run !== null && handedIn === null) takeRunOff()
  // (What was followed is put back only where the run now on the stage has that piece of work: one that came since
  // may not. A stage with no run, and a run that is still being worked out, are left as they were found.)
  const there = useRun.getState().run
  const followCase = there !== null && stageDone && saved.followCase !== null && !there.items.some((item) => item.case === saved.followCase) ? null : saved.followCase
  useRun.setState({ playing: saved.playing, motion: saved.motion, speed: saved.speed, followCase, cameraHeld: saved.cameraHeld })
  if (reader) beatList = beatsOf(reader)
  head.time = clamp(saved.head.time, 0, Math.max(0, runLimit()))
  head.beat = clamp(saved.head.beat, -1, beatList.length - 1)
  head.progress = clamp(saved.head.progress, 0, 1)
  head.rested = saved.head.rested
  useRun.setState({ beats: beatList.length })
  publishHead()
  touch()
}

/* ------------------------------------------- for the clock and the stage contract */

/**
 * What playback.ts and stage.ts need of the store's insides. Not for views: a view reads `useRun`, `playhead()`
 * and the readers.
 */
export const runInternals = {
  head,
  beats: (): readonly Beat[] => beatList,
  beatAt,
  limit: runLimit,
  standsAtEnd,
  pace,
  /** The scope to read the run's picture with: the stage's, or '' while the run is of the open diagram alone. */
  pictureScope: (scope: StationId): StationId => (stageRoot ? '' : scope),
  /** The graph the run on the stage was worked out on. */
  graph: (): FactoryGraph => runGraph ?? graphOfRun(),
  /** True while a run is still being worked out: the playhead waits at the end of what there is for more. */
  isWorking: (): boolean => working !== null,
  /** True while anything is being worked out, the record a run is compared with too: the scene keeps drawing frames so it gets its slices. */
  hasSlices: (): boolean => working !== null || comparingJob !== null,
  followAsks: (): number => followAsks,
  /** How many times another document came onto the stage: what was lit belonged to the one before. */
  drops: (): number => drops,
  /** The person took the camera back (a pan, an orbit, a zoom): it is no longer held on the work that is followed. */
  letCameraGo: (): void => {
    if (useRun.getState().cameraHeld) useRun.setState({ cameraHeld: false })
  },
  /** True while the stage is on its way to the diagram of the beat in hand (I5): the beat waits. */
  isTravelling: (): boolean => travelling,
  workAhead,
  reducedMotion,
  revision: (): number => revision,
  touch,
  /** Publishes the playhead when a tenth of a second of watching has passed, or at once with `now`. */
  publish: (watched: number, atOnce = false): void => {
    sincePublish += watched
    if (atOnce || sincePublish >= 0.1) publishHead()
  },
}

/* ------------------------------------------------------- following the stores */

/** True while a gesture is under way in the document's store (a drag, a resize): what it leaves is looked at when it ends. */
let gesturing = false

/**
 * The view under which a run was last asked for with `ensure()` (a view that shows a run the moment it opens,
 * `FactoryViewParts.needsRun`): while it is the open one, a document that comes onto the stage gets its run.
 */
let ensuredUnder: string | null = null

/** True while the open view is one that asked for its run when it opened. */
function runWanted(): boolean {
  const { appMode, factoryView } = useUI.getState()
  return appMode === 'factory' && ensuredUnder === factoryView
}

useDoc.subscribe((state, prev) => {
  const inGesture = state.inGesture()
  const ended = gesturing && !inGesture
  gesturing = inGesture
  // The end of a gesture: an adviser may read where the shapes came to stand only now (nothing is asked sixty
  // times a second while one is dragged), so the list is asked for once more, whatever else changed.
  const askAgain = ended && adviser !== null && useUI.getState().appMode === 'factory'
  if (state.doc === prev.doc) {
    if (askAgain) publishProblems(openScenario(), true)
    return
  }
  if (state.doc.id !== prev.doc.id) {
    // Another document altogether.
    dropRun()
    scenarioDocId = state.doc.id
    arriving = true
    queueMicrotask(() => {
      arriving = false
    })
    recallScenario(state.doc)
    if (useUI.getState().appMode === 'factory') {
      refresh()
      if (runWanted()) redoTimer = setTimeout(() => {
        redoTimer = null
        if (useRun.getState().status === 'none' && runWanted()) makeRun({ keep: false })
      }, REDO_DELAY)
    }
    return
  }
  // Basic never reads the factory: what changed there is looked at when the AI factory interface comes back.
  const inFactory = useUI.getState().appMode === 'factory'
  // What shapes show is read from the document too (their numbers as set), so any change may change the picture.
  if (inFactory) touch()
  if ((state.doc.openDiagramId ?? null) !== (prev.doc.openDiagramId ?? null)) {
    // Another diagram of the same document changes the scope of the picture and nothing else (I6)…
    const { run, status } = useRun.getState()
    // …unless no work reaches it in this run, or the run on the stage was of the diagram that left, alone (I7).
    if (inFactory && made && run && status === 'ready' && (made.root !== null || !reachesStage(run, stageScope()))) {
      // The person or a view put this diagram on the stage: the run that is made for it does not move the stage
      // again to the diagram of its beat in hand.
      keepStage = true
      // Nothing but the diagram changed: its run is made at once. A change from outside that came with another
      // diagram (an undo, another tab, the agent) is looked at below like any other, and its run follows a moment
      // later (5.5), still without moving the stage.
      if (madeFromWhatStands() && !makeRun({ keep: true, alone: made.root === null })) keepStage = false
    } else if (inFactory && made && run && status !== 'ready') {
      // A run that was old or still being worked out when the diagram came (an edit inside a shape, then straight
      // out): the record that comes next does not move the stage either.
      keepStage = true
    }
  }
  // Everything else the change brought is looked at whether or not a run was made for the diagram: what there
  // is to fix is asked of the diagram that is open now (5.3), and what came from outside is taken whole: a
  // what-if or a shape that is gone, another scenario in hand (5.6).
  if (inFactory) refresh()
  if (askAgain) publishProblems(openScenario(), true)
})

useUI.subscribe((state, prev) => {
  if (state.scenarioId !== prev.scenarioId) {
    const { doc } = useDoc.getState()
    if (doc.id === scenarioDocId && !forNow) {
      // Back to "the first" while a document arrives is the stores tidying up (store/sync.ts), not a choice.
      if (state.scenarioId === null && arriving) recallScenario(doc)
      else rememberScenario(doc.id, state.scenarioId)
    }
    if (state.appMode === 'factory') refresh()
  }
  if (state.phaseHolds?.phase !== prev.phaseHolds?.phase && state.appMode === 'factory') {
    // Another phase holds the stage, or none: the drawing that the run is of is another, as after an edit. The run
    // is found old and worked out again a moment later, the playhead kept; one that plays goes on playing.
    phaseTurned = true
    queueMicrotask(() => {
      phaseTurned = false
    })
    touch()
    refresh()
    // A press on a phase is no change to the drawing: nothing is said of what "your change" did.
    editBefore = null
    if (useRun.getState().lastChange !== null) useRun.setState({ lastChange: null })
  }
  if (state.appMode !== prev.appMode) {
    // Leaving the AI factory interface stops what is playing there and keeps its state.
    if (state.appMode === 'factory') refresh()
    else if (useRun.getState().playing) useRun.getState().pause()
    touch()
  }
  // Another view, or the interface left: whoever shows a run the moment it opens asks for it again (`ensure`).
  if (state.factoryView !== prev.factoryView || state.appMode !== prev.appMode) ensuredUnder = null
  if (state.factoryView !== prev.factoryView) {
    // A change of view sets the motion and pauses (2.3).
    if (useRun.getState().playing) useRun.getState().pause()
    useRun.getState().setMotion(motionOf(state.factoryView))
    touch()
  }
  if (state.lens !== prev.lens) touch()
  // The groups that were lit alone are groups of the lens that was in use: another lens has all of its own lit.
  if (state.lens[state.factoryView] !== prev.lens[prev.factoryView] && useRun.getState().lensGroups !== null) {
    useRun.setState({ lensGroups: null })
    touch()
  }
  // (A view's first run is asked for by the lifecycle, with `ensure()`, once it has said which part it plays.)
})

// The document that is on the stage when this module loads never "arrives": what was in hand for it is put back
// now, unless something was chosen for this load already (a URL option).
if (useUI.getState().scenarioId === null) recallScenario(useDoc.getState().doc)
if (useUI.getState().appMode === 'factory') refresh()
