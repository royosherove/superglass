import * as THREE from 'three'
import { shortcutLabel } from '../commands/registry'
import { getRoutes } from '../geometry/routing'
import { outcomeTone } from '../model/factory'
import type { Tone } from '../model/factory'
import { layerElevation } from '../model/layers'
import type { CameraPose, Color, FactoryRun, ID, LinkRole, NodeFactory, Scenario, Seconds, StationId, StationTotals, Vec3, WhatIf } from '../model/types'
import type { WorkingLook } from '../runDebug/working'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import { CAPTION_LINES, captionForAudience, captionHeight, captionIsBare, captionLower, captionMetrics, textBoxesOf } from '../scene/factory/stageText'
import { whichBeats } from '../scene/factory/waitRules'
import { litNameClear } from '../scene/nodes/ring'
import { shapesBox } from '../scene/stage/bounds'
import { BAR_ROOM, DURATION, FREE_STEP, FULL_TAN } from '../scene/stage/constants'
import { framingsMade, wheelTurnsMade } from '../scene/stage/framings'
import { freeNow } from '../scene/stage/freeNow'
import { samePart } from '../scene/stage/freePart'
import { distanceForScale, partFrame } from '../scene/stage/math'
import type { StagePart } from '../scene/stage/math'
import { apartOnStage } from '../store/apartOnStage'
import { useDoc } from '../store/docStore'
import { shapesShownIn } from '../store/selectors'
import { useUI } from '../store/uiStore'
import type { FactoryLens, UIState } from '../store/uiStore'
import type { Finding } from './advice/types'
import { shiftsOf, workersAt } from './engine'
import type { Beat, Cursor, FactoryGraph, LinkNow, RunFrame, RunReader, Station, StationNow } from './engine'
import { stationIdOf } from './engine/stationId'
import { THRESHOLDS } from './findings'
import { shapesHeld } from './story/beatLights'
import { lensBadgeOn } from './lenses'
import { saysNumbersUnderName, setsNumberOfLine } from './whileQuiet'
import { CAUSE_WORD, groundOf, heldLongest, sayLegend, sayPace, sayStop, sayTie, sayWait, sayWorkWaits, signWords, WAIT_WORDS, waitingAt } from './waits'
import type { SayContext, Stop, TriedRun, Wait, WaitCard, WaitCause, Waiting } from './waits'
import { movieDrives } from './movie/driving'
import { advancePlayback as advanceClock, playbackIsAnimating as clockIsAnimating, pictureRevision, playbackInternals } from './playback'
import { runNumbersShown } from './runNumbers'
import { factoryGraph, graphOfRun, openScenario, playhead, runInternals, runReader, stageScope, useRun } from './runStore'
import { inSlideLight } from './slideLight'
import { awayWords, formatCount, formatMoney, formatShare, formatSpan, formatTokens, linkTags, outcomeWords, setupLine } from './words'
import { lineSigns } from './words/lineSigns'
import type { LineSigns } from './words/lineSigns'
import { noteLive, noteWork, workingAt, workShare, workShows, workStill } from './workShown'

/**
 * The stage contract (docs/design/ai-factory-core.md, 5.1; docs/design/ai-factory-spec.md, 6): what the scene
 * reads to draw a run without knowing which view is open. The picture is worked out once a frame and remembered;
 * the looks of the shapes and the connectors are read from it, and remembered for as long as what they are made
 * from stays the same, so asking for every shape every frame costs next to nothing. All of it answers in Basic
 * and with no run. In Basic nothing pulses, nothing is stepped back and nothing is printed.
 *
 * What a look says beside the run (6.1 to 6.3): the ring of the shape's group in the lens (`tint`), the numbers
 * line or the lens's own line (`badge`), a mark where advice has something to fix (`mark`), and on a connector
 * the tags of what was set on it (`tags`). The contract decides where each shows; the scene draws every one it
 * is given.
 *
 * And what work waits for (ai-factory-toc.md, T2 and T9.3), while a run is on the stage, in every view: the sign
 * at a shape where work stands still or that holds work up (`wait`), the tie on the connectors between the two
 * (`tie`), what no connector carries (`stageTies`), the legend's block (`stageWaits`), the card (`waitCard`) and
 * the moment of the three beats at rest (`restBeatsFrom`): at the foot of this file.
 */

export { pictureRevision, runIsMoving } from './playback'

/**
 * Moves the playhead by one frame. Call it from one `useFrame` with that frame's delta, and nowhere else.
 * `exact` says the delta is exactly the time to advance (an exporter's fixed steps).
 */
export function advancePlayback(delta: number, exact = false): void {
  advanceClock(delta, exact)
  keepInView(delta)
}

/**
 * True while the scene must keep rendering for the run: it plays, a step is gliding, a pulse is fading, the camera
 * is on its way to a step, or the held camera has not been seen at rest yet (one frame more tells).
 */
export function playbackIsAnimating(): boolean {
  return clockIsAnimating() || ((stepMove !== null || zoomSettling) && useUI.getState().appMode === 'factory')
}

export interface Badge {
  /** What is printed at the shape: "12 waiting", "83% busy", "$41", "passed 80%". */
  text: string
  tone: Tone
  /** A ring or a bar filled this far, 0 to 1; null for none. */
  fill: number | null
  /**
   * A bar drawn in parts, in this order, in place of `fill` (shares of the whole bar). `outcomes`: one part for
   * each way visits ended there; `time`: working, and waiting hatched.
   */
  parts?: ReadonlyArray<{ share: number; tone: Tone; hatched?: boolean }>
  /**
   * On the numbers line: true when any number it prints is the person's own (stored on the shape), absent when
   * every one of them is the usual for what the shape is. A usual number is drawn muted, a person's own in the
   * text colour.
   */
  set?: boolean
}

/**
 * The sign of what work waits for at a shape (ai-factory-toc.md, T2.2 and T9.3): "waits", where work stands still
 * for something elsewhere, or "holds", where a chain ends.
 */
export interface WaitSign {
  sign: 'waits' | 'holds'
  cause: WaitCause
  line: boolean
  /**
   * What stands beside it, written here through `words/`: "closed · holds up 403", "waits 2.6 days", "1 of 3
   * missing", "batch · 12 of 20". Null: none (the coins of a shape a budget stopped; under the lens Waiting where
   * the line under the shape says it). The bottleneck's then says "sets
   * the pace" alone.
   */
  text: string | null
  /** Pieces of work: for ranking and for what gives way; the scene never prints it. */
  count: number
  keeps: boolean
  never: boolean
  /** 'bad' only with `never`. */
  tone: 'plain' | 'warn' | 'bad'
  /** The bottleneck of the load on the stage: the second rim, the larger size. */
  pace: boolean
  /** 0 to 1 through one beat of 1.6 s of watching, from the moment the sign appears; 1 at rest and for every sign but the one that beats. */
  beat: number
  /** A wait the lead has passed: still, with how long, until the playback is started again (T2.6). */
  past: boolean
}

export interface StationLook {
  /** 0 to 1: 1 the instant work arrives or a visit ends, easing to 0 in half a second of watching. */
  pulse: number
  /** 1 = drawn as usual; less = stepped back because something else is lit. Multiply the drawn opacity by it. */
  emphasis: number
  now: StationNow | null
  /** What the lens in use prints at the shape; null for nothing. Plain in tone unless a run says otherwise: what is wrong with a shape is its `mark`. */
  badge: Badge | null
  /** A ring round the shape in this colour: its group in the lens. */
  tint: Color | null
  /** A small triangle at its north-east corner: something here will not run ('bad') or is worth fixing ('warn'). */
  mark: 'bad' | 'warn' | null
  /** The sign of what work waits for here (T9.3). Absent: none. */
  wait?: WaitSign
  /**
   * 0 to 1: how strongly the shape is MARKED as lit while someone presents a run that goes in steps with the
   * spotlight on (2.8): the scene draws a ring round it. Absent: not marked, which is everywhere else.
   */
  lit?: number
  /**
   * The ring of a shape that is working on something, for as long as it works and a moment after (the rules are
   * src/runDebug/working.ts). Absent: the shape is not shown at work. With no run on the stage only a live event
   * gives a shape one, the faint ring, for a moment (`liveStir`).
   */
  working?: WorkingLook
}

export interface ConnectorLook {
  emphasis: number
  role: LinkRole
  /** 0 to 1: how recently something travelled here. */
  glow: number
  now: LinkNow | null
  /** The connector drawn in this colour: its group in the lens. */
  tint: Color | null
  /** At most two small tags a third of the way along from its start (6.3). */
  tags: readonly Badge[]
  /**
   * The tie of what work waits for along this connector (T9.3): dashes that travel toward what holds the work up,
   * ending in a bar there, or in a dot when somebody is at work on it. Absent: none.
   */
  tie?: { toward: 'from' | 'to'; travel: number; end: 'bar' | 'dot' | null; never: boolean }
  /** The signs it wears, at rest and in every view (`lineSigns`): the icon of the outcome a hand-off asks for, and of each kind of work the connector names. Absent: none. */
  signs?: LineSigns
  /** 0 to 1: how strongly the connector is marked as lit in front of a room (see `StationLook.lit`), or at the step of a story that lights it beside the work: it glows in the ring's colour. Absent: not marked. */
  lit?: number
}

/** What no connector on the stage carries: arcs, and stubs toward an end that is not on the stage (`away`: where it is, in words). */
export interface StageTie {
  id: string
  from: ID
  to: ID | null
  end: 'bar' | 'dot' | 'away'
  away: string | null
  never: boolean
  /** How far its dashes have travelled, counted in dashes, exactly as a connector's `tie.travel`. */
  travel?: number
}

/** No tags on a connector: the one empty list, so a look that has none is the same look every frame. */
const NO_TAGS: readonly Badge[] = Object.freeze([])

const NEUTRAL_STATION: StationLook = Object.freeze({ pulse: 0, emphasis: 1, now: null, badge: null, tint: null, mark: null })
const NEUTRAL_CONNECTOR: Record<LinkRole, ConnectorLook> = {
  flow: Object.freeze({ emphasis: 1, role: 'flow', glow: 0, now: null, tint: null, tags: NO_TAGS }),
  call: Object.freeze({ emphasis: 1, role: 'call', glow: 0, now: null, tint: null, tags: NO_TAGS }),
  uses: Object.freeze({ emphasis: 1, role: 'uses', glow: 0, now: null, tint: null, tags: NO_TAGS }),
  link: Object.freeze({ emphasis: 1, role: 'link', glow: 0, now: null, tint: null, tags: NO_TAGS }),
}

/**
 * A live event from outside (2.10): the shape pulses, the connector glows, as for work that arrives, with a run
 * on the stage or without one. No work is drawn. In AI factory only: Basic plays its live events as packets.
 */
export function liveStir(at: { node: ID } | { edge: ID }): void {
  if (useUI.getState().appMode !== 'factory') return
  // While something is fading the scene is drawing, and every frame is a new picture: a feed of thousands of
  // events a second then costs a note each. Only a scene that may be at rest is asked for a frame.
  const atRest = !playbackInternals.isFading()
  if ('node' in at) playbackInternals.strikeNode(at.node)
  else playbackInternals.strikeEdge(at.edge)
  // The shape wears, for a moment, the faint ring of work that has just ended: one look for a run and a live event.
  if ('node' in at) noteLive(at.node)
  if (atRest) runInternals.touch()
}

/* ---------------------------------------------------------------- the picture */

/** Set while a picture is taken without the run: the stage contract answers as if no run were on the stage. */
let hidden = false

/**
 * For an exporter's picture "without the run": while it is set, `stagePicture()` is null, `stationLook`
 * answers the neutral look (no set-up badge either) and `connectorLook` the neutral look of the connector's
 * role, so nothing of a run, of what is lit or of what shapes show is drawn. The store, the playhead and every
 * view keep the run as it is. Put it back to false when the picture is taken.
 */
export function hideRun(hide: boolean): void {
  if (hidden === hide) return
  hidden = hide
  runInternals.touch()
}

/**
 * True while `hideRun(true)` is in force. For what the scene draws beside the looks and the picture (the legend
 * plate): with no run on the stage `stagePicture()` is null either way, and only this says that the picture
 * being taken is one without the run, so nothing of a lens belongs in it.
 */
export function runHidden(): boolean {
  return hidden
}

/** Set while a single picture is taken: every sign of what work waits for stands at its fullest in it. */
let still = false

/**
 * For an exporter's single picture (PNG, JPEG, WebP), also while the scenario plays (ai-factory-toc.md, T2.7:
 * "at their fullest"): while it is set, the `beat` of every sign is 1, so that two
 * pictures of one moment are one picture and none catches the sign that beats half way. A clip's frames are not
 * taken with it: there the sign beats and the dashes travel. Work on a connector is caught where it is. Put it
 * back to false when the picture is taken.
 */
export function stillPicture(on: boolean): void {
  if (still === on) return
  still = on
  workStill(on)
  runInternals.touch()
}

let picture: RunFrame | null = null
let pictureAt = -1
/** When each shape and connector was last stirred, as the last picture had it: a later one is a pulse. */
const stirredNodes = new Map<ID, number | null>()
const stirredEdges = new Map<ID, number | null>()
let seenClockMoves = -1

/**
 * What was watched setting off in the beat in hand and has not arrived yet: the shape each will arrive at, by
 * the item, its connector and its way along it.
 */
const gliding = new Map<string, ID>()
/** The beat those glides belong to: another record, diagram or beat has none of them. */
let glidesOf: { reader: RunReader; scope: StationId; beat: number } | null = null

/**
 * In beats the picture is of a hop being shown, not of a moment going by, so the pulses come from what is seen
 * moving: the shape a piece of work leaves pulses when its glide begins (a visit ended there), the shape it
 * reaches when the glide ends (work arrived), and its connector glows for as long as it carries the work.
 */
function noteGlides(frame: RunFrame, beat: number, reader: RunReader, scope: StationId, watched: boolean): void {
  if (!glidesOf || glidesOf.reader !== reader || glidesOf.scope !== scope || glidesOf.beat !== beat) {
    gliding.clear()
    glidesOf = { reader, scope, beat }
  }
  if (frame.moving.length === 0 && gliding.size === 0) return
  const { edges } = useDoc.getState().doc
  const moving = new Set<string>()
  for (const item of frame.moving) {
    const edge = edges[item.edgeId]
    if (!edge) continue
    const key = `${item.item}:${item.edgeId}:${item.back ? 'b' : 'f'}`
    moving.add(key)
    if (!watched || gliding.has(key)) continue
    gliding.set(key, item.back ? edge.source.nodeId : edge.target.nodeId)
    playbackInternals.strikeNode(item.back ? edge.target.nodeId : edge.source.nodeId)
  }
  for (const [key, arrivesAt] of gliding) {
    if (moving.has(key)) continue
    gliding.delete(key)
    if (watched) playbackInternals.strikeNode(arrivesAt)
  }
}

/**
 * Starts a pulse where the clock carried the playhead past something arriving or leaving. A picture that is
 * new for another reason (a seek, a step back, a run worked out again) only notes where things stand.
 */
function noteStirs(frame: RunFrame, cursor: Cursor, reader: RunReader, scope: StationId): void {
  const moves = playbackInternals.clockMoves()
  const watched = moves !== seenClockMoves
  seenClockMoves = moves
  // In time a shape is stirred at a moment the playhead passes. In a beat it is what is seen moving that counts.
  const inTime = cursor.at === 'time'
  noteWork(frame, reader, scope, inTime && watched)
  for (const [id, now] of frame.stations) {
    const before = stirredNodes.get(id)
    if (now.stirred === before) continue
    stirredNodes.set(id, now.stirred)
    if (inTime && watched && before !== undefined && now.stirred !== null && (before === null || now.stirred > before)) playbackInternals.strikeNode(id)
  }
  for (const [id, now] of frame.links) {
    // A connector glows for as long as something is seen on it, and settles from the moment that ends.
    if (watched && now.carrying > 0) playbackInternals.strikeEdge(id)
    const before = stirredEdges.get(id)
    if (now.stirred === before) continue
    stirredEdges.set(id, now.stirred)
    if (inTime && watched && before !== undefined && now.stirred !== null && (before === null || now.stirred > before)) playbackInternals.strikeEdge(id)
  }
  if (cursor.at === 'beat') noteGlides(frame, cursor.beat.index, reader, scope, watched)
  else if (gliding.size > 0) gliding.clear()
}

/** The picture of the diagram that is on the stage, at this frame's playhead. Null when no run is on the stage. */
export function stagePicture(): RunFrame | null {
  return useUI.getState().appMode !== 'factory' || hidden ? null : pictureNow()
}

/** The picture in AI factory with the run not hidden: for a caller that has looked at both already (every look does). */
function pictureNow(): RunFrame | null {
  const revision = pictureRevision()
  if (revision === pictureAt) return picture
  pictureAt = revision
  picture = null
  const reader = runReader()
  const { run, followCase } = useRun.getState()
  if (!reader || !run) {
    stirredNodes.clear()
    stirredEdges.clear()
    gliding.clear()
    glidesOf = null
    return null
  }
  try {
    const scope = runInternals.pictureScope(stageScope())
    const { cursor } = playhead()
    picture = reader.frameAt(cursor, followCase === null ? { scope } : { scope, follow: followCase })
    noteStirs(picture, cursor, reader, scope)
  } catch {
    // A record the reader cannot read at this moment draws nothing; the shapes stay as they are.
    picture = null
  }
  return picture
}

/* ------------------------------------- keeping the step and the followed work in view */

/** How many times the camera was asked to be held, as last seen: each time it is held afresh. */
let followAsksSeen = -1
let zoomSeen = 0
/** The pose this file gave the camera in the frame before: found changed, somebody else has moved the camera since. */
let poseGiven: CameraPose | null = null
/**
 * Where the held camera stands by this file's own account: where the hold found it (asked afresh, a stage of
 * another size, a stage back from inside a shape), where it came to rest after that, where this file last put
 * it. Null while the camera is not held. Found showing another picture with no drag in hand, the person has
 * moved it: two fingers on a trackpad, the arrow keys, an orbit from the keyboard, a preset, a zoom too small
 * for the read-out to tell.
 */
let poseSeen: CameraPose | null = null
/** The size of the stage as it was in the frame before, while the camera is held; null while it is not. */
let sizeSeen: { width: number; height: number } | null = null
/** How many framings the camera rig had begun by itself (`framingsMade`) in the frame before, while the camera is held; -1 while it is not. */
let framingsSeen = -1
/** The view mode and the projection the stage was in in the frame before, while the camera is held; null while it is not. */
let viewSeen: { mode: UIState['viewMode']; projection: UIState['projection'] } | null = null
/**
 * The stage is on its way to another view mode (the flat view, 3D) or to another projection: the camera is the
 * rig's until its change has had its time and a frame then finds the camera at rest, and nothing of the hold
 * moves it meanwhile. A pose handed to the rig half way would end the change where it is, and from a flat view
 * that is still tilted the rig would go back to 3D.
 */
let viewTurning = false
/**
 * Seconds the rig's change of view still has to go, counted on the frames as the rig counts them. The change
 * begins and ends so slowly that a frame in the middle of it can find the camera exactly where it was (out of
 * the flat view the first frames still read as straight down): whether it rests is asked when the time is up.
 */
let viewTurnLeft = 0
/** The longest the rig takes over a change of view mode or projection, and one frame more. */
const VIEW_TURN_SECONDS = Math.max(DURATION.mode, DURATION.projection) + 0.1
/** The stage was on its way into a shape or out of one in the frame before: it has put the camera where it wanted. */
let stageMoved = false
/**
 * The camera may still be moving for a reason that is not a new move of the person's: a wheel turn or a drag that
 * was easing out when the hold was asked for, the rig framing the drawing anew for a stage of another size. Its
 * read-out and its pose are taken as they come, until a frame finds both at rest; the scene keeps drawing until
 * then (`playbackIsAnimating`), so that what the person does next is told from it.
 */
let zoomSettling = false
/**
 * How many turns of the wheel the camera rig had taken for a zoom (`wheelTurnsMade`) in the frame before, while
 * the camera is held; -1 while it is not.
 */
let wheelTurnsSeen = -1
/** How fast the camera closes in on the work it follows: most of the way in half a second. */
const CAMERA_PULL = 5
/** Seconds of watching the camera takes to bring a step into view: the first half second of its glide (6.7). */
const STEP_MOVE_SECONDS = 0.5
/** The part of the view, on every side, that a step's shapes are kept out of: they stay inside the inner four fifths. */
const VIEW_MARGIN = 0.1
/**
 * The free part of the stage the followed work was last brought to the middle of (null: the whole stage). Held
 * on to while the part read from the page is no more than the rig's own step another on every side
 * (`FREE_STEP`): a card that is a hair wider for the words it holds just now must not make the camera twitch.
 */
let partFollowed: StagePart | null = null

/** A move of the camera towards a step: a pan, and a backing off when the step is larger than the view allows. */
interface StepMove {
  from: CameraPose
  /** How far the target and the position go together. */
  shift: [number, number, number]
  /** How much farther off the camera ends: 1 = as near as it was; never under 1 (it never zooms in). */
  back: number
  /** What the zoom's read-out said when it began. */
  percent: number
  /** Seconds of watching when it began. */
  began: number
}

/** The move in flight, when the camera is on its way to the step in hand. */
let stepMove: StepMove | null = null
/** The beat that was in hand in the frame before, and the view it was seen in. */
let beatSeen: { beat: number; view: string } | null = null
/** A beat has begun and the camera has not looked at it yet. */
let stepWaiting = false

/** Notes when the playhead comes to another beat. A change of view begins none: the playhead is where it was. */
function noteBeat(ui: UIState): void {
  const run = useRun.getState()
  const beat = run.run && run.motion === 'beats' ? runInternals.head.beat : -1
  const view = `${ui.appMode}:${ui.factoryView}`
  if (beatSeen && beatSeen.beat === beat && beatSeen.view === view) return
  if (beat >= 0 && beatSeen !== null && beatSeen.view === view) stepWaiting = true
  beatSeen = { beat, view }
}

/** Where the followed piece of work is in the picture: on its connector, or at the shape it rests at. */
function followedPoint(frame: RunFrame): Vec3 | null {
  const doc = apartOnStage(useDoc.getState().doc)
  const moving = frame.moving.find((item) => item.followed)
  if (moving) {
    try {
      const route = getRoutes(doc).get(moving.edgeId)
      if (route) return route.pointAt(moving.t)
    } catch {
      // A connector the router cannot route is drawn nowhere: the camera stays.
    }
  }
  const resting = frame.resting.find((item) => item.followed)
  const node = resting ? doc.nodes[resting.nodeId] : undefined
  return node ? { x: node.position.x, y: layerElevation(doc, node.layerId), z: node.position.z } : null
}

/**
 * True when two poses show the same picture: the eye on the same line of sight, looking the same way, as far
 * along it (through a lens) and at the same zoom. The point the camera turns about may differ: the rig slides it
 * along the line of sight to keep it on the drawing (after a pan it is pulled back to the heights the diagram
 * has), and without a lens it keeps the camera back from the drawing. Neither moves the picture.
 */
function samePose(a: CameraPose, b: CameraPose): boolean {
  if (a.projection !== b.projection) return false
  const lineA = [a.position[0] - a.target[0], a.position[1] - a.target[1], a.position[2] - a.target[2]]
  const lineB = [b.position[0] - b.target[0], b.position[1] - b.target[1], b.position[2] - b.target[2]]
  const reachA = Math.hypot(lineA[0], lineA[1], lineA[2])
  const reachB = Math.hypot(lineB[0], lineB[1], lineB[2])
  if (!(reachA > 0) || !(reachB > 0)) return false
  // The same way: the two lines of sight are parallel.
  for (let i = 0; i < 3; i++) if (!(Math.abs(lineA[i] / reachA - lineB[i] / reachB) <= 1e-4)) return false
  // The same line: the eye has not gone across it; and through a lens, not along it either.
  const slack = Math.max(0.01, reachB * 1e-4)
  let along = 0
  for (let i = 0; i < 3; i++) along += ((a.position[i] - b.position[i]) * lineB[i]) / reachB
  let across = 0
  for (let i = 0; i < 3; i++) across += (a.position[i] - b.position[i] - (along * lineB[i]) / reachB) ** 2
  if (!(Math.sqrt(across) <= slack)) return false
  if (b.projection === 'perspective' && !(Math.abs(along) <= slack)) return false
  return Math.abs(a.zoom - b.zoom) <= Math.max(1e-6, Math.abs(b.zoom) * 1e-4)
}

/**
 * True when the camera has not moved at all between two frames: the eye exactly where it was, showing the same
 * picture. Stricter than `samePose` on purpose: a move that is easing out goes by less each frame, and is over
 * only when it goes by nothing. (The rig sliding the point the camera turns about leaves the eye where it is.)
 */
function atRest(now: CameraPose, before: CameraPose): boolean {
  for (let i = 0; i < 3; i++) if (now.position[i] !== before.position[i]) return false
  return samePose(now, before)
}

/**
 * Puts the camera somewhere, and remembers where: the next frame tells a move of the person's from this one.
 *
 * `percent`: what the zoom's read-out is to say there. Through a lens the read-out goes by how far the eye is
 * from the point the camera turns about, and the rig slides that point along the line of sight without touching
 * the read-out; a pose it is handed makes the read-out say what the distance says. So the point is put on the
 * same line of sight at the distance that read-out stands for (the rig's own sum): the picture is the pose's,
 * and a pan leaves the read-out as it was.
 */
function give(camera: CameraApi, pose: CameraPose, percent?: number): void {
  const height = bridge.root?.size?.height
  if (pose.projection === 'perspective' && percent !== undefined && percent > 0 && height !== undefined && height > 0) {
    const reach = Math.hypot(pose.position[0] - pose.target[0], pose.position[1] - pose.target[1], pose.position[2] - pose.target[2])
    const part = reach > 0 ? distanceForScale(percent / 100, height, FULL_TAN) / reach : 1
    if (Number.isFinite(part) && part > 0) {
      pose = {
        ...pose,
        target: [
          pose.position[0] + (pose.target[0] - pose.position[0]) * part,
          pose.position[1] + (pose.target[1] - pose.position[1]) * part,
          pose.position[2] + (pose.target[2] - pose.position[2]) * part,
        ],
      }
    }
  }
  void camera.setPose(pose, { animate: false })
  // Where the camera says it is now: where it was sent, unless it stopped at the nearest or the farthest it goes.
  poseGiven = camera.getPose()
  poseSeen = poseGiven
  zoomSeen = camera.getZoomPercent()
  // A pose it is handed ends whatever zoom was still easing.
  zoomSettling = false
}

/**
 * True when the person has taken the camera back: a pan, an orbit or a zoom since this file last moved it or
 * last found it at rest. A drag says so itself (`useUI.gesture`). Everything else moves the camera with no
 * gesture in hand (a wheel, a pinch, two fingers on a trackpad, the arrow keys, an orbit from the keyboard, a
 * preset), in the middle of a move of ours or while the camera rests between two steps: the camera is then not
 * where this file knows it to be. What the stage itself does to the camera is taken out before this is asked
 * (`keepInView`).
 */
function takenBack(camera: CameraApi, ui: UIState): boolean {
  if (ui.gesture === 'pan' || ui.gesture === 'orbit') return true
  const ours = poseGiven !== null
  poseGiven = null
  if (poseSeen && !samePose(camera.getPose(), poseSeen)) return true
  if (ours) {
    // A frame after a move of ours: backing off changes what the zoom read-out says, and that change was ours.
    zoomSeen = camera.getZoomPercent()
    return false
  }
  // The zoom is compared with what it was after this file last moved the camera: a change since is the person's.
  return Math.abs(camera.getZoomPercent() - zoomSeen) > 0.5
}

/**
 * True in the frame the stage is found another size than it was in the frame before: the interface was hidden
 * for presenting or shown again, the browser gave or took the whole screen, a panel was folded, the dock was
 * opened, the window was resized. The camera rig then frames the drawing anew, or keeps its size on screen, and
 * the zoom's read-out changes with the stage. None of that is the person taking the camera back.
 */
function stageResized(): boolean {
  const size = bridge.root?.size
  if (!size || !(size.width > 0) || !(size.height > 0)) return false
  const was = sizeSeen
  sizeSeen = { width: size.width, height: size.height }
  return was !== null && (was.width !== size.width || was.height !== size.height)
}

/**
 * True in the frame the camera rig is found to have begun a framing by itself since the frame before: a card of
 * the interface came, went or grew, or shapes arrived, and it frames the drawing anew.
 * That is the stage's doing, as a framing for a stage of another size is, and not the person taking the camera
 * back: Story, which holds the camera from the moment it opens, keeps its hold when its card comes.
 */
function rigFramed(): boolean {
  const made = framingsMade()
  const was = framingsSeen
  framingsSeen = made
  return was !== -1 && was !== made
}

/**
 * True in the frame the person is found to have turned the wheel for a zoom since the frame before (a mouse
 * wheel, a pinch). The camera does not show it yet: the rig makes a wheel's zoom in its
 * own frame callback, a part of it a frame, and that callback runs after the playback's. So it is told from
 * the rig's count and not from the camera: a pose handed to the camera first would end the zoom in the rig's
 * hand, the camera would never be found moved, and the hold would stay on with the zoom lost, as it did
 * whenever the hold handed a pose in every frame (work that plays, the half second of a step).
 */
function wheelTurned(): boolean {
  const made = wheelTurnsMade()
  const was = wheelTurnsSeen
  wheelTurnsSeen = made
  return was !== -1 && was !== made
}

/**
 * True in the frame the stage is found in another view mode (the flat view, 3D) or another projection than in the
 * frame before: key 2 or 3, the lens taken off or put on. The camera rig then turns the camera and frames for the
 * other view, and the zoom's read-out goes with it. That is a change of view and none of the three that let go
 * of the camera (6.7: "a pan, an orbit or a zoom by the person"): the hold goes on from where the rig brings the
 * camera to rest, and the next step, or the followed work, is kept in view there.
 */
function viewSwitched(ui: UIState): boolean {
  const was = viewSeen
  if (was !== null && was.mode === ui.viewMode && was.projection === ui.projection) return false
  viewSeen = { mode: ui.viewMode, projection: ui.projection }
  return was !== null
}

/**
 * The part of the stage the hold measures against, where it is not the whole stage: what the bars and cards of
 * the interface leave free (`freeNow`), wherever a fit frames into a part of the stage
 * ("the view" is the hold's as it is a fit's). Null for the whole stage: where nothing floats, and
 * where what floats is the bars along the foot or the top and no more. A fit keeps their room on every stage
 * (`BAR_ROOM`) and frames there as on a bare one (`partFrame`), and the hold keeps its tenth of the view: with
 * no card on the stage every number is what it was. `fresh`: the page is read now.
 */
function freeForHold(fresh: boolean): StagePart | null {
  const size = bridge.root?.size
  const free = freeNow(fresh)
  return free && size && partFrame(size, free, BAR_ROOM) !== null ? free : null
}

/**
 * "The view" of 6.7, for a view of this size in pixels: the part of the stage that the bars and cards of the
 * interface leave free, as a fit's is (`freeForHold`), from the view's top left-hand corner. The whole view
 * where no card stands on the stage: every number is then what it was against the whole view. `fresh`: the
 * page is read now, for a plan that is made once.
 */
function viewPart(width: number, height: number, fresh: boolean): StagePart {
  const free = freeForHold(fresh)
  if (free) {
    const x = Math.min(Math.max(free.x, 0), width)
    const y = Math.min(Math.max(free.y, 0), height)
    const right = Math.min(Math.max(free.x + free.width, 0), width)
    const bottom = Math.min(Math.max(free.y + free.height, 0), height)
    if (right - x >= 1 && bottom - y >= 1) return { x, y, width: right - x, height: bottom - y }
  }
  return { x: 0, y: 0, width, height }
}

/**
 * What the caption on the stage takes off the foot of the room a step is kept in, in pixels of a view this large:
 * a caption's card does not lie on the shapes of the step it speaks of,
 * nor on their names. 0 where the scene has drawn no caption, and where the caption stands under the hold's own
 * tenth at the foot.
 *
 * The room ends where the tallest caption would begin (three lines and a title, as the directed camera counts
 * it: the camera does not move for a caption of another length) at the place the caption stands in: 6% above
 * the foot with nothing under it, else where the scene drew it last, above the bars. And above that by as much
 * as the name of a lit shape stands out from its shape (`litNameClear`): a name is whole above the card lit or
 * not, and the hold need not know the light. The hold's tenth at the foot counts toward all of it, the two are
 * not added (the directed camera's own rule: `holds` of scene/factory/director.ts). It never takes more than
 * half of the room: on a short stage the step matters more than its words.
 */
function captionCut(part: StagePart, width: number, height: number, ui: UIState): number {
  const drawn = textBoxesOf('caption')[0]
  if (!drawn) return 0
  const lower = captionIsBare(ui) ? captionLower(height, true, 0) : height - (drawn.y + drawn.height)
  const tallest = captionHeight(captionMetrics(height, captionForAudience(useRun.getState().caption?.size, ui.presenting)), CAPTION_LINES, true)
  const ends = height - lower - tallest - litNameClear(width)
  return Math.min(Math.max(part.y + part.height * (1 - VIEW_MARGIN) - ends, 0), (part.height * (1 - 2 * VIEW_MARGIN)) / 2)
}

/**
 * Where the camera has to look for a point of the diagram to be seen in the middle of the free part of the
 * stage, in place of the middle of the whole view: the point itself where no card stands on the stage (or the
 * view cannot be measured), else a place beside it, as far as the two middles are apart on screen.
 *
 * The place is at the point's own height, so that the point the camera turns about stays on the drawing: one
 * that hangs above or below it the rig slides back along the line of sight, and the camera would go after it
 * for ever. Seen from an angle that takes the point a little nearer or farther than the camera's distance;
 * straight from above, or with a line of sight too level to reach another height, it is across the line of sight.
 */
function lookFor(point: Vec3, pose: CameraPose): [number, number, number] {
  const at: [number, number, number] = [point.x, point.y, point.z]
  const root = bridge.root
  const size = root?.size
  if (!root || !size || !(size.width > 0) || !(size.height > 0)) return at
  const read = freeForHold(false)
  if (!samePart(read, partFollowed, FREE_STEP)) partFollowed = read
  if (!partFollowed) return at
  const part = partFollowed
  // How far the middle of the free part is from the middle of the view: to the right, and up.
  const across = part.x + part.width / 2 - size.width / 2
  const up = size.height / 2 - (part.y + part.height / 2)
  if (across === 0 && up === 0) return at
  const live = root.camera as THREE.PerspectiveCamera | THREE.OrthographicCamera
  live.updateMatrixWorld()
  // The camera's own axes in the diagram: to its right, upwards, and the way it looks.
  const axes = live.matrixWorld.elements
  const rightLength = Math.hypot(axes[0], axes[1], axes[2])
  const upLength = Math.hypot(axes[4], axes[5], axes[6])
  const awayLength = Math.hypot(axes[8], axes[9], axes[10])
  if (!(rightLength > 0) || !(upLength > 0) || !(awayLength > 0)) return at
  const rightX = axes[0] / rightLength
  const rightY = axes[1] / rightLength
  const rightZ = axes[2] / rightLength
  const upX = axes[4] / upLength
  const upY = axes[5] / upLength
  const upZ = axes[6] / upLength
  const forwardX = -axes[8] / awayLength
  const forwardY = -axes[9] / awayLength
  const forwardZ = -axes[10] / awayLength
  const zoom = live.zoom > 0 ? live.zoom : 1
  /** How far the point is to the right of, above and in front of the place the camera looks at. */
  let aside: number
  let above: number
  let ahead = 0
  // A line of sight that is too level never reaches the point's height: the place is across it then.
  const reaches = Math.abs(forwardY) >= 0.08
  if ((live as THREE.OrthographicCamera).isOrthographicCamera === true) {
    const parallel = live as THREE.OrthographicCamera
    const perPixel = (parallel.top - parallel.bottom) / zoom / size.height
    aside = across * perPixel
    above = up * perPixel
    if (reaches) ahead = -(aside * rightY + above * upY) / forwardY
  } else {
    const reach = Math.hypot(pose.position[0] - pose.target[0], pose.position[1] - pose.target[1], pose.position[2] - pose.target[2])
    const perPixel = (2 * Math.tan((((live as THREE.PerspectiveCamera).fov * Math.PI) / 180) / 2)) / zoom / size.height
    // Through a lens a pixel is as large as the point is far: how far it is with the place at its own height.
    let depth = reach
    if (reaches) {
      const along = forwardY + perPixel * (across * rightY + up * upY)
      const nearer = Math.abs(along) > 1e-6 ? (reach * forwardY) / along : Number.NaN
      if (Number.isFinite(nearer) && nearer > reach * 0.25 && nearer < reach * 4) depth = nearer
    }
    aside = across * perPixel * depth
    above = up * perPixel * depth
    ahead = depth - reach
  }
  const place: [number, number, number] = [
    point.x - aside * rightX - above * upX - ahead * forwardX,
    point.y - aside * rightY - above * upY - ahead * forwardY,
    point.z - aside * rightZ - above * upZ - ahead * forwardZ,
  ]
  return place.every(Number.isFinite) ? place : at
}

/**
 * In time: the camera's target and position go to the followed piece of work together, most of the way in half
 * a second, until the work is seen in the middle of the view: of the part of it that the cards leave free.
 */
function keepWorkInView(camera: CameraApi, delta: number): void {
  if (useRun.getState().followCase === null) return
  const frame = stagePicture()
  const point = frame ? followedPoint(frame) : null
  if (!point) return
  const pose = camera.getPose()
  const to = lookFor(point, pose)
  const dx = to[0] - pose.target[0]
  const dy = to[1] - pose.target[1]
  const dz = to[2] - pose.target[2]
  if (Math.hypot(dx, dy, dz) < 0.5) return
  const pull = 1 - Math.exp(-Math.max(0, Math.min(Number.isFinite(delta) ? delta : 0, 0.1)) * CAMERA_PULL)
  if (pull <= 0) return
  give(camera, {
    ...pose,
    position: [pose.position[0] + dx * pull, pose.position[1] + dy * pull, pose.position[2] + dz * pull],
    target: [pose.target[0] + dx * pull, pose.target[1] + dy * pull, pose.target[2] + dz * pull],
  })
}

/**
 * Where the camera has to go for the step in hand (6.7), or null when it stays: the box of the shapes the beat
 * touches, with the names under them, is inside the inner four fifths of the view already, or the beat touches
 * nothing in the diagram on the stage. What the step lights beside the work is in that box with the two ends of
 * each lit connector, while the stage draws it. Otherwise a pan, at the person's angle and zoom, until the box's centre
 * is the view's; and when the box is larger than four fifths of the view at that zoom, as far back as it takes
 * and no farther. Worked out on a copy of the scene's camera, which is moved in thought and never drawn.
 *
 * "The view" is the part of the stage that the bars and cards of the interface leave free as the plan is made
 * (`viewPart`): its inner four fifths, its centre, four fifths of its width and height.
 * So no shape of a step that was looked at lies under the open view's card. Nor under the caption's: the room
 * the box is kept in, and whose middle it is brought to, ends above it (`captionCut`).
 */
function planStep(camera: CameraApi, ui: UIState): StepMove | null {
  const root = bridge.root
  const beat = runInternals.beats()[runInternals.head.beat]
  // A beat names shapes of its own diagram: there is nothing of it to frame while another one is on the stage.
  if (!root || !beat || beat.scope !== runInternals.pictureScope(stageScope())) return null
  const doc = apartOnStage(useDoc.getState().doc)
  let shown: ReadonlySet<ID> | undefined
  const ids = shapesHeld(beat, (id) => (shown ??= shapesShownIn(doc, ui.shownNodeIds)).has(id)).filter((id) => doc.nodes[id] !== undefined)
  if (ids.length === 0) return null
  const rect = root.gl.domElement.getBoundingClientRect()
  const width = rect.width
  const height = rect.height
  if (!(width > 0) || !(height > 0)) return null
  const part = viewPart(width, height, true)
  /** What the caption on the stage takes off the foot of the room the box is kept in: 0 with none. */
  const cut = captionCut(part, width, height, ui)
  /** The middle of that room, from the middle of the whole view: to the right, and down. */
  const offX = part.x + part.width / 2 - width / 2
  const offY = part.y + part.height / 2 - cut / 2 - height / 2
  const box = shapesBox(doc, ids, ui.viewMode === '3d')
  const corners: THREE.Vector3[] = []
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z))
  const centre = new THREE.Vector3((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2)
  if (![centre.x, centre.y, centre.z].every(Number.isFinite)) return null

  const live = root.camera as THREE.Camera
  live.updateMatrixWorld()
  const eye = live.clone() as THREE.PerspectiveCamera | THREE.OrthographicCamera
  live.matrixWorld.decompose(eye.position, eye.quaternion, eye.scale)
  eye.matrixAutoUpdate = true
  eye.updateMatrixWorld(true)
  const flat = (eye as THREE.OrthographicCamera).isOrthographicCamera === true
  const axes = eye.matrixWorld.elements
  const right = new THREE.Vector3(axes[0], axes[1], axes[2]).normalize()
  const up = new THREE.Vector3(axes[4], axes[5], axes[6]).normalize()
  const away = new THREE.Vector3(axes[8], axes[9], axes[10]).normalize()
  const point = new THREE.Vector3()
  /** How far in front of the eye a point is, along the way the eye looks. */
  const depthOf = (at: THREE.Vector3): number => -point.copy(at).sub(eye.position).dot(away)
  /** The box as the eye sees it, in pixels of the view; null when a corner of it is behind the eye. */
  const seen = (): { left: number; right: number; top: number; bottom: number } | null => {
    let left = Infinity
    let rightmost = -Infinity
    let top = Infinity
    let bottom = -Infinity
    for (const corner of corners) {
      if (!flat && depthOf(corner) <= 0) return null
      point.copy(corner).project(eye)
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null
      const x = ((point.x + 1) / 2) * width
      const y = ((1 - point.y) / 2) * height
      left = Math.min(left, x)
      rightmost = Math.max(rightmost, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
    return { left, right: rightmost, top, bottom }
  }

  const first = seen()
  const inside =
    first !== null &&
    first.left >= part.x + part.width * VIEW_MARGIN &&
    first.right <= part.x + part.width * (1 - VIEW_MARGIN) &&
    first.top >= part.y + part.height * VIEW_MARGIN &&
    first.bottom <= part.y + part.height * (1 - VIEW_MARGIN) - cut
  if (inside) return null

  const from = camera.getPose()
  const target = new THREE.Vector3(from.target[0], from.target[1], from.target[2])
  /** How far the eye is from what the camera looks at: backing off is counted against it. */
  const reach = flat ? 1 : depthOf(target)
  const room = 1 - 2 * VIEW_MARGIN
  /** How far the eye has gone across its line of sight (the pan), and how far back along it. */
  const shift = new THREE.Vector3()
  let more = 0
  const zoomWas = eye.zoom
  const move = (by: THREE.Vector3): void => {
    eye.position.add(by)
    shift.add(by)
    eye.updateMatrixWorld(true)
  }
  /** How many times larger than its room the box is, as the eye sees it: over 1, it does not fit. Null when it cannot be measured. */
  const over = (): number | null => {
    const now = seen()
    return now ? Math.max((now.right - now.left) / (part.width * room), (now.bottom - now.top) / (part.height * room - cut)) : null
  }
  /** The eye, this much farther back along its line of sight than it began (through a lens). */
  const backTo = (distance: number): void => {
    eye.position.addScaledVector(away, distance - more)
    more = distance
    eye.updateMatrixWorld(true)
  }

  /** How large a pixel of the view is at the middle of the box, in the diagram's units. */
  const pixel = (): number => {
    const tall = flat
      ? ((eye as THREE.OrthographicCamera).top - (eye as THREE.OrthographicCamera).bottom) / eye.zoom
      : (2 * Math.max(1e-6, depthOf(centre)) * Math.tan((((eye as THREE.PerspectiveCamera).fov * Math.PI) / 180) / 2)) / eye.zoom
    return tall / height
  }

  // The pan first: across the line of sight, until the middle of the box is on it. That is exact wherever the box
  // is, also beside or behind the eye, where a box cannot be measured or looks many times its size.
  const across = new THREE.Vector3().copy(centre).sub(eye.position)
  across.addScaledVector(away, -across.dot(away))
  move(across)
  // And on, where the middle of the free part is not the middle of the view: as far as the two are apart.
  if (offX !== 0 || offY !== 0) {
    const perPixel = pixel()
    move(point.copy(right).multiplyScalar(-offX * perPixel).addScaledVector(up, offY * perPixel).clone())
  }

  for (let pass = 0; pass < 3; pass++) {
    // Larger than four fifths of the view at this zoom: back off just far enough. Never closer.
    if (flat) {
      const size = over()
      if (size !== null && size > 1.001) {
        eye.zoom /= size
        eye.updateProjectionMatrix()
      }
    } else {
      // Far enough for every corner to be in front of the eye, then as far as it takes for the box to fit: the
      // nearest such place, found between one that is too near and one that is far enough.
      const nearest = Math.min(...corners.map(depthOf))
      const margin = Math.max(1, Math.hypot(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z) * 0.01)
      let near = nearest < margin ? more + margin - nearest : more
      if (near > more) backTo(near)
      let size = over()
      if (size !== null && size > 1.001) {
        let far = near + Math.max(1, depthOf(centre)) * (size - 1)
        for (let guard = 0; guard < 40; guard++) {
          backTo(far)
          size = over()
          if (size !== null && size <= 1) break
          near = far
          far = near + Math.max(1, depthOf(centre))
        }
        for (let guard = 0; guard < 30 && far - near > Math.max(1e-3, far * 1e-5); guard++) {
          const middle = (near + far) / 2
          backTo(middle)
          size = over()
          if (size !== null && size <= 1) far = middle
          else near = middle
        }
        backTo(far)
      }
    }
    // Then the rest of the pan: seen at an angle the box is not drawn round its own middle, and it is the box
    // as it is seen whose centre becomes the view's.
    const now = seen()
    if (!now) break
    const dx = (now.left + now.right) / 2 - (part.x + part.width / 2)
    const dy = (now.top + now.bottom) / 2 - (part.y + part.height / 2 - cut / 2)
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) break
    const perPixel = pixel()
    move(point.copy(right).multiplyScalar(dx * perPixel).addScaledVector(up, -dy * perPixel).clone())
  }

  /** How much farther off the camera ends: by its distance through a lens, by its zoom without one. */
  let back = flat ? zoomWas / eye.zoom : reach > 0 ? 1 + more / reach : 1
  if (!Number.isFinite(back) || back < 1) back = 1
  if (![shift.x, shift.y, shift.z].every(Number.isFinite)) return null
  if (shift.length() < 0.5 && back - 1 < 1e-3) return null
  return { from, shift: [shift.x, shift.y, shift.z], back, percent: camera.getZoomPercent(), began: playbackInternals.watch() }
}

/** The camera `eased` of the way along a move: the pan in a straight line, the backing off evenly as a zoom feels. */
function poseAlong(move: StepMove, eased: number): CameraPose {
  const { from } = move
  const back = move.back ** eased
  const target: [number, number, number] = [from.target[0] + move.shift[0] * eased, from.target[1] + move.shift[1] * eased, from.target[2] + move.shift[2] * eased]
  return {
    projection: from.projection,
    target,
    // The same angle, from as far off as the zoom now asks: the camera never turns.
    position: [
      target[0] + (from.position[0] - from.target[0]) * back,
      target[1] + (from.position[1] - from.target[1]) * back,
      target[2] + (from.position[2] - from.target[2]) * back,
    ],
    zoom: from.projection === 'orthographic' ? from.zoom / back : from.zoom,
  }
}

/** In steps: when a beat begins the camera brings its shapes into view, in the first half second of the glide; with less motion asked for it cuts. */
function keepStepInView(camera: CameraApi, ui: UIState): void {
  if (stepWaiting) {
    stepWaiting = false
    try {
      stepMove = planStep(camera, ui)
    } catch {
      // A step that cannot be measured (a connector the router cannot route, a camera not ready) is not framed.
      stepMove = null
    }
  }
  if (!stepMove) return
  const gone = runInternals.reducedMotion() ? 1 : Math.min(1, Math.max(0, (playbackInternals.watch() - stepMove.began) / STEP_MOVE_SECONDS))
  if (gone <= 0) return
  const eased = gone * gone * (3 - 2 * gone)
  // Backing off, the read-out goes down by as much; a pan leaves it as it was.
  give(camera, poseAlong(stepMove, eased), stepMove.percent / stepMove.back ** eased)
  if (gone >= 1) stepMove = null
}

/**
 * Keeps what is being watched in view while the camera is held (`useRun.cameraHeld`; 6.7), one driver for every
 * view. In steps: when a beat begins, the shapes it touches (only then: not when the hold goes on, and not on a
 * change of view). In time: the piece of work that is followed. "The view" is the part of the stage that the
 * cards of the interface leave free, as a fit's is. The camera's target and position
 * move together, so the angle stays the person's, and so does the zoom unless a step is larger than the view. It
 * lets go as soon as the person pans, orbits or zooms, until the camera is asked to be held again (`follow`,
 * `holdCamera`): told from the camera, which is then not where this file left it (`takenBack`), and for a turn
 * of the wheel from the rig's count of them, before the rig has made the zoom (`wheelTurned`).
 * Another view mode or projection is none of the three: the hold waits for the rig to bring the
 * camera to rest and goes on from there. Not while an export is rendering: the camera is the exporter's then.
 * Nor while a movie drives the camera: its driver alone places it, also where presenting asks for the hold at every step.
 */
function keepInView(delta: number): void {
  const ui = useUI.getState()
  noteBeat(ui)
  const { cameraHeld, motion, run } = useRun.getState()
  const camera = bridge.camera
  if (!cameraHeld || !camera || ui.appMode !== 'factory' || ui.exporting || movieDrives()) {
    stepWaiting = false
    stepMove = null
    poseGiven = null
    poseSeen = null
    sizeSeen = null
    framingsSeen = -1
    viewSeen = null
    viewTurning = false
    viewTurnLeft = 0
    stageMoved = false
    zoomSettling = false
    partFollowed = null
    wheelTurnsSeen = -1
    return
  }
  /** The person has turned the wheel for a zoom since the frame before, and the rig has yet to make it. */
  const wheel = wheelTurned()
  // While the stage is on its way into a shape or out of one the camera is the stage's; a beat that began waits (I5).
  if (ui.diagramTransition !== null || runInternals.isTravelling()) {
    stepMove = null
    poseGiven = null
    stageMoved = true
    return
  }
  const asks = runInternals.followAsks()
  /** The hold is taken afresh in this frame: what the person did to the camera before they asked is not a taking back. */
  const afresh = asks !== followAsksSeen || poseSeen === null
  /** The read-out was taken afresh in this frame: whether it is at rest shows in the next. */
  let taken = false
  if (asks !== followAsksSeen || poseSeen === null) {
    // Held afresh (or held still, after an export or a while in Basic): a move of the person's that is still
    // easing out was made before they asked, and the hold wins. It goes on from where the camera stands.
    followAsksSeen = asks
    zoomSeen = camera.getZoomPercent()
    poseSeen = camera.getPose()
    zoomSettling = true
    taken = true
    poseGiven = null
  }
  // The stage changed size, or has just come into a shape or out of one, or the camera rig has begun a framing
  // by itself, or the stage was asked for another view mode or projection: where the camera stands now, and what
  // its zoom reads, is the stage's doing. The hold goes on from there.
  const resized = stageResized()
  const framed = rigFramed()
  const switched = viewSwitched(ui)
  if (resized || stageMoved || framed || switched) {
    stageMoved = false
    zoomSeen = camera.getZoomPercent()
    poseSeen = camera.getPose()
    zoomSettling = true
    taken = true
    poseGiven = null
    // A move in flight was worked out for the view as it was: the step is looked at again.
    if ((resized || framed || switched) && stepMove) {
      stepMove = null
      stepWaiting = true
    }
    if (switched) {
      viewTurning = true
      viewTurnLeft = VIEW_TURN_SECONDS
    }
  }
  if (zoomSettling && !taken) {
    // Still on its way: the hold goes on from where the camera is now. At rest: from here on a move is the person's.
    const percent = camera.getZoomPercent()
    const pose = camera.getPose()
    // The rig's change of view is not over before its time, however still this frame finds the camera.
    if (viewTurnLeft > 0) viewTurnLeft -= Number.isFinite(delta) && delta > 0 ? Math.min(delta, 0.1) : 1 / 60
    if (viewTurnLeft > 0 || Math.abs(percent - zoomSeen) > 0.01 || !atRest(pose, poseSeen)) {
      zoomSeen = percent
      poseSeen = pose
    } else {
      zoomSettling = false
    }
  }
  if (!zoomSettling) {
    viewTurning = false
    viewTurnLeft = 0
  }
  // A turn of the wheel is a zoom by the person, and the camera has yet to show it: the hold lets go before it
  // hands the camera a pose, which would end the zoom in the rig's hand. Not a wheel turned before the hold was
  // asked for (the hold wins, as over a zoom that is still easing out), nor one that comes while the camera is
  // still on its way to rest from before (a wheel that spins on): those are taken as they come.
  const wheeled = wheel && !afresh && !zoomSettling
  if (wheeled || takenBack(camera, ui)) {
    stepWaiting = false
    stepMove = null
    viewTurning = false
    viewTurnLeft = 0
    runInternals.letCameraGo()
    return
  }
  // On its way to another view mode or projection the camera is the rig's: a beat that began waits until it rests.
  if (viewTurning) return
  if (run && motion === 'beats') keepStepInView(camera, ui)
  else keepWorkInView(camera, delta)
}

/* ------------------------------------------------------------------ the looks */

const stationLooks = new Map<ID, StationLook>()
const connectorLooks = new Map<ID, ConnectorLook>()
/* What the looks in hand were made from: the picture, the interface (the lens, the view, what is selected and
   pointed at, the dock), the run store (advice, what is lit) and the document. The picture is compared by its
   count; the three stores say themselves when they change, so a look asks none of them. */
let looksAt = -1
let looksStale = true
/** Something the signs of what work waits for are made from may have changed too (a store said so). */
let waitsStale = true
const staleLooks = (): void => {
  looksStale = true
  waitsStale = true
}
useUI.subscribe(staleLooks)
useRun.subscribe(staleLooks)
useDoc.subscribe(staleLooks)

/** What a shape came to so far in the run, by station id: asked of the reader a few times a second, not every frame. */
const totalsSoFar = new Map<StationId, StationTotals | null>()
/** What the lens prints at a shape beside its ring ("3 reads, 1 write"): asked of the lens a few times a second. */
const lensLines = new Map<ID, Badge | null>()
/** The time spent at each shape of the picture, for the `time` overlay: of the followed work, or of all work. */
let timeSpent: { at: Map<ID, { waited: number; worked: number }>; all: number } | null = null
/* What those were asked for: how far the store had come, and the quarter second of watching. Two numbers, so
   that a look compares and makes nothing. */
let slowRevision = -1
let slowQuarter = -1
/** The moment those totals are of: one for all the shapes, so the reader goes over the record once for them all. */
let slowUntil = 0
/** How many times those were asked for anew: what work waits for is asked with them while a run plays in time (T2.1). */
let slowTicks = 0

/** Forgets the looks when anything they are made from has changed, and a few times a second what was asked of the reader. */
function syncLooks(): void {
  // The same picture as at the look before: the store has not come any farther either (`pictureRevision`).
  const samePicture = pictureAt === looksAt
  if (!samePicture || looksStale) {
    looksAt = pictureAt
    looksStale = false
    stationLooks.clear()
    connectorLooks.clear()
  }
  const quarter = Math.floor(playbackInternals.watch() * 4)
  if (quarter !== slowQuarter || (!samePicture && runInternals.revision() !== slowRevision)) {
    slowRevision = runInternals.revision()
    slowQuarter = quarter
    slowUntil = runInternals.head.time
    slowTicks++
    totalsSoFar.clear()
    lensLines.clear()
    timeSpent = null
  }
}

function totalsOf(stationId: StationId): StationTotals | null {
  let totals = totalsSoFar.get(stationId)
  if (totals === undefined) {
    try {
      totals = runReader()?.station(stationId, slowUntil) ?? null
    } catch {
      totals = null
    }
    totalsSoFar.set(stationId, totals)
  }
  return totals
}

/** The shapes in the diagram inside a shape, however deep, for each graph: read once. */
const insideOf = new WeakMap<FactoryGraph, Map<StationId, readonly StationId[]>>()

function stationsInside(graph: FactoryGraph, stationId: StationId): readonly StationId[] {
  let known = insideOf.get(graph)
  if (!known) {
    known = new Map()
    insideOf.set(graph, known)
  }
  let inside = known.get(stationId)
  if (!inside) {
    const prefix = `${stationId}/`
    inside = [...graph.stations.keys()].filter((id) => id.startsWith(prefix))
    known.set(stationId, inside)
  }
  return inside
}

/** Where the time went, shape by shape of the picture: the followed work's own, or everybody's. */
function timeAt(frame: RunFrame, nodeId: ID): { waited: number; worked: number; share: number } | null {
  if (!timeSpent) {
    const at = new Map<ID, { waited: number; worked: number }>()
    let all = 0
    const scope = runInternals.pictureScope(stageScope())
    const { followCase } = useRun.getState()
    const until = slowUntil
    if (followCase !== null) {
      const inside = scope ? `${scope}/` : ''
      let spans: ReturnType<NonNullable<ReturnType<typeof runReader>>['caseOf']>['spans'] = []
      try {
        spans = runReader()?.caseOf(followCase).spans ?? []
      } catch {
        spans = []
      }
      for (const span of spans) {
        if (span.kind === 'move' || span.start >= until || !span.at.startsWith(inside)) continue
        const id = span.at.slice(inside.length)
        if (!frame.stations.has(id)) continue
        const seconds = Math.min(span.end, until) - span.start
        const spent = at.get(id) ?? { waited: 0, worked: 0 }
        if (span.kind === 'work') spent.worked += seconds
        else spent.waited += seconds
        at.set(id, spent)
        all += seconds
      }
    } else {
      for (const id of frame.stations.keys()) {
        const totals = totalsOf(stationIdOf(id, scope))
        if (!totals || totals.waited + totals.worked <= 0) continue
        at.set(id, { waited: totals.waited, worked: totals.worked })
        all += totals.waited + totals.worked
      }
    }
    timeSpent = { at, all }
  }
  const spent = timeSpent.at.get(nodeId)
  return spent ? { ...spent, share: timeSpent.all > 0 ? (spent.waited + spent.worked) / timeSpent.all : 0 } : null
}

/* -------------------------------------------- what the drawing says, run or no run */

/* The numbers line of each shape and the tags of each connector, as the document has them: remembered until the
   document changes, so a look costs a look-up. */
const lines = new Map<ID, Badge | null>()
const drawnLinks = new Map<ID, { role: LinkRole; tags: readonly Badge[]; signs: LineSigns | undefined }>()
let drawnDoc: unknown = null

function syncDrawn(): void {
  const { doc } = useDoc.getState()
  if (doc === drawnDoc) return
  drawnDoc = doc
  lines.clear()
  drawnLinks.clear()
}

/**
 * The numbers line of a shape (6.3): its numbers as they are set now, in the document, whether or not a run is
 * on the stage, in the words of `setupLine` (words/setup.ts), so the stage and the tables say a number the same
 * way. `set` when a number it prints is stored on the shape: the person's own. Plain in tone, always: what is
 * wrong with a shape is its mark, never its line. On a drawing in which nothing says how work runs no usual
 * number is said (`saysNumbersUnderName`).
 */
function lineOf(nodeId: ID): Badge | null {
  syncDrawn()
  let line = lines.get(nodeId)
  if (line === undefined) {
    line = null
    try {
      const graph = factoryGraph()
      const station = graph.stations.get(stationIdOf(nodeId, stageScope()))
      // With the graph the line knows who lends its units to others by the connectors drawn, not by what the shape is.
      const words = station ? setupLine(station, graph) : null
      if (words && words.text !== '') {
        const { doc } = useDoc.getState()
        // A number is the person's own when the shape itself stores it; else it is the usual for what the shape is.
        const own = setsNumberOfLine(doc.nodes[nodeId]?.factory, words.fields)
        if (saysNumbersUnderName(doc, own)) {
          line = { text: words.text, tone: 'plain', fill: null }
          if (own) line.set = true
        }
      }
    } catch {
      // A shape whose numbers cannot be said says none.
      line = null
    }
    lines.set(nodeId, line)
  }
  return line
}

/**
 * A connector as it is drawn: its role, its tags (6.3): what was set on it, two at most, in the words of
 * `linkTags`, and the signs it wears (`lineSigns`).
 */
function drawnLink(edgeId: ID): { role: LinkRole; tags: readonly Badge[]; signs: LineSigns | undefined } {
  syncDrawn()
  let drawn = drawnLinks.get(edgeId)
  if (!drawn) {
    const graph = factoryGraph()
    const link = graph.links.get(stationIdOf(edgeId, stageScope()))
    let tags = NO_TAGS
    let signs: LineSigns | undefined
    if (link) {
      try {
        const said = linkTags(link, graph).slice(0, 2)
        if (said.length > 0) tags = Object.freeze(said.map((tag): Badge => ({ text: tag.text, tone: tag.tone, fill: null })))
        signs = lineSigns(link, graph)
      } catch {
        // A connector whose tags cannot be said has none, and wears no sign.
        tags = NO_TAGS
      }
    }
    drawn = { role: link?.role ?? 'flow', tags, signs }
    drawnLinks.set(edgeId, drawn)
  }
  return drawn
}

/* The worst thing advice has to say about each shape of the diagram on the stage (`useRun.advice`): what a mark
   is made from. Ideas mark nothing. */
let levels = new Map<ID, 'error' | 'warning'>()
let levelsFrom: readonly Finding[] | null = null
let levelsDiagram: ID | null = null

function levelAt(nodeId: ID): 'error' | 'warning' | undefined {
  const advice = useRun.getState().advice
  const diagram = useDoc.getState().doc.openDiagramId ?? null
  if (advice !== levelsFrom || diagram !== levelsDiagram) {
    levelsFrom = advice
    levelsDiagram = diagram
    levels = new Map()
    for (const finding of advice) {
      if (finding.level !== 'error' && finding.level !== 'warning') continue
      // Every shape the finding names: the one it is at, and all it stands for.
      for (const named of [finding.at, ...(Array.isArray(finding.all) ? finding.all : [])]) {
        if (!('node' in named) || (named.diagram ?? null) !== diagram) continue
        if (finding.level === 'error' || !levels.has(named.node)) levels.set(named.node, finding.level)
      }
    }
  }
  return levels.get(nodeId)
}

/**
 * The mark at a shape's corner (6.3), with or without a line of numbers: red where something will not run,
 * always and in every view; amber where something is worth fixing, only while Build is open with its dock open.
 * Marks are for the editor: none while presenting or exporting.
 */
function markOf(ui: UIState, nodeId: ID): 'bad' | 'warn' | null {
  if (ui.presenting || ui.exporting) return null
  const level = levelAt(nodeId)
  if (level === 'error') return 'bad'
  return level === 'warning' && ui.factoryView === 'build' && ui.dock.build.open ? 'warn' : null
}

/** The shapes that are selected, as a set: made once for a selection. */
let selected: ReadonlySet<ID> = new Set()
let selectedFrom: readonly ID[] | null = null

function isSelected(ui: UIState, nodeId: ID): boolean {
  const ids = ui.selection.nodeIds
  if (ids !== selectedFrom) {
    selectedFrom = ids
    selected = new Set(ids)
  }
  return selected.has(nodeId)
}

/** What a lens that reads the drawing prints at a shape beside its ring (memory, people), with a run and without one. */
function lensLine(lens: FactoryLens, nodeId: ID): Badge | null {
  let line = lensLines.get(nodeId)
  if (line === undefined) {
    line = null
    try {
      // The graph the run was worked out on names its shapes (a run of one inner diagram alone names them its own
      // way, I7): the lens is given that graph, so it need not remember which one a shape came from.
      const reader = runReader()
      const graph = reader ? runInternals.graph() : factoryGraph()
      const station = graph.stations.get(stationIdOf(nodeId, reader ? runInternals.pictureScope(stageScope()) : stageScope()))
      // A record in light detail holds no call (a run too big, worked out again without them): what the lens
      // counts from calls would be short there, so such a run prints no line rather than a wrong one.
      const counted = useRun.getState().run?.detail === 'light' ? null : reader
      if (station) line = lensBadgeOn(graph, lens, station, counted, slowUntil)
    } catch {
      // A lens that cannot read this shape prints nothing at it.
      line = null
    }
    lensLines.set(nodeId, line)
  }
  return line
}

/**
 * The line of the lens Waiting at a shape (6.3; ai-factory-toc.md, T2.6): the work in line and how long the
 * first has waited, with ", closed" where the shape is outside its hours or closed by a change ("403 waiting, 3.6
 * days, closed"); and the work that is held, with what for and how long the one held longest ("733 held for a
 * machine, 1.9 h"). A wait of under a second says no time ("1 waiting", never "1 waiting, 0 s").
 * Under this lens the sign of a shape leaves its text to this line where the line says the sign's
 * work, and keeps it where the line has nothing to say or speaks of other work (`signAt`). Null where nothing
 * waits.
 */
function waitingLine(frame: RunFrame, nodeId: ID, now: StationNow): string | null {
  const parts: string[] = []
  if (now.waiting > 0) {
    const line = now.oldest >= SAID_FROM ? `${formatCount(now.waiting)} waiting, ${formatSpan(now.oldest)}` : `${formatCount(now.waiting)} waiting`
    parts.push(now.state === 'closed' ? `${line}, closed` : line)
  }
  // Held work: what the picture counts, and with it the work that keeps its place here while its ask is out,
  // which the record says works (T2.3) and the picture therefore does not count.
  const read = heldRead(frame, nodeId)
  const count = now.held + (read?.kept ?? 0)
  if (count > 0) {
    // What the held work waits for is said of the one held longest; how many, of all of them.
    const held = read ?? heldTiles(frame, nodeId)
    const said = `${formatCount(count)} held${held === null || held.why === null ? '' : ` ${held.why}`}`
    parts.push(held !== null && held.lasts >= SAID_FROM ? `${said}, ${formatSpan(held.lasts)}` : said)
  }
  return parts.length === 0 ? null : parts.join('; ')
}

/** From how long on the lens Waiting's line says a wait with its time: under a second it says the work alone. */
const SAID_FROM: Seconds = 1

/** What is said of the work held at a shape: what for (null: nothing says), and how long. */
interface HeldSaid {
  why: string | null
  lasts: Seconds
}

/**
 * What the work held at a shape is held for, and for how long the one held longest (T2.6: "733 held for a
 * machine, 1.9 h"), read from what the reader answered of the record at this moment (the waits at that shape that
 * are not in line: their cause and since when). The reader knows ALL the work held there: also the pieces still
 * drawn gliding in, those whose tiles are not drawn (a shape draws twelve at the most), and the work that keeps
 * its place while its ask is out, which the record says works ("3 held for an answer, 23 min"). `kept`: how many
 * pieces of work of that last kind stand there, which the picture's own count of held work leaves out.
 *
 * The line is the lens's, not the signs': the reader is asked for it while the signs are turned off too
 * (`readingNow`), so it says the same either way. With the lead alone it says how long the wait lasts in all,
 * as the sign beside it would (T2.2: a step jumps it), since under this lens the sign leaves its text to this line.
 * Null: the reader says nothing of held work at this shape (a wait under its bar; a wait that has not begun at
 * the picture's moment).
 */
function heldRead(frame: RunFrame, nodeId: ID): (HeldSaid & { kept: number }) | null {
  const read = reading
  if (read === null) return null
  const station = stationIdOf(nodeId, read.scope)
  let longest: Wait | null = null
  const kept = new Set<number>()
  let under = 0
  for (const wait of read.waiting.waits) {
    // With the lead alone the reading is of the step that came to rest, and the sign stands where it has the wait.
    if (wait.line || wait.at !== station || !(read.lead || wait.since <= frame.time)) continue
    if (longest === null || wait.since < longest.since) longest = wait
    // Recorded as working: an asker that keeps its place (T2.1). Not the tool its ask goes through: the asker says it.
    if (wait.cause !== 'answer' || !wait.keeps.includes(wait.at) || onTheWay(wait, read.waiting)) continue
    for (const one of wait.cases) kept.add(one)
    under += standingIn(wait) - wait.cases.length
  }
  if (longest === null) return null
  return { why: signWords('waits', longest.cause), lasts: read.lead ? lastsOf(longest, read.ctx.run) : frame.time - longest.since, kept: kept.size + under }
}

/** The same from the tiles at rest, where the reader says nothing of the work the picture counts as held (a wait under its bar). */
function heldTiles(frame: RunFrame, nodeId: ID): HeldSaid | null {
  let oldest: RunFrame['resting'][number] | null = null
  for (const item of frame.resting) if (item.nodeId === nodeId && item.doing === 'held' && (oldest === null || item.since < oldest.since)) oldest = item
  return oldest === null ? null : { why: oldest.reason === undefined ? null : WAIT_WORDS[oldest.reason], lasts: frame.time - oldest.since }
}

/** The order the parts of an outcomes bar are drawn in: what went well first, what went wrong last. */
const TONE_ORDER: Record<Tone, number> = { good: 0, plain: 1, warn: 2, bad: 3 }

/**
 * What the lens in use prints at a shape (2.7, 6.3). Numbers: the numbers line on every shape. Nothing: in Build
 * only, that line where a number in it is the person's own, or the shape is selected, or the pointer rests on
 * it; nothing in the other views. Memory and People: the lens's own line. The three lenses that only ring
 * shapes print nothing. The five that need a run read it, and print nothing without one.
 */
function badgeOf(ui: UIState, lens: FactoryLens, nodeId: ID, frame: RunFrame | null, now: StationNow | null): Badge | null {
  // A picture that says only what the drawing says: the line of a shape that stores one of its numbers, and no other.
  if (!runNumbersShown()) {
    const line = lens === 'setup' ? lineOf(nodeId) : null
    return line?.set === true ? line : null
  }
  if (lens === 'setup') return lineOf(nodeId)
  if (lens === 'none') {
    if (ui.factoryView !== 'build') return null
    const line = lineOf(nodeId)
    if (!line || line.set === true) return line
    // Selecting and pointing are the editor's own: they print nothing in a picture for an audience.
    if (ui.presenting || ui.exporting) return null
    return ui.hoveredNodeId === nodeId || isSelected(ui, nodeId) ? line : null
  }
  if (lens === 'memory' || lens === 'people' || lens === 'teams') return lensLine(lens, nodeId)
  if (!frame || lens === 'by' || lens === 'unattended' || lens === 'record') return null
  const scope = runInternals.pictureScope(stageScope())
  const station = runInternals.graph().stations.get(stationIdOf(nodeId, scope))
  if (lens === 'waiting') {
    if (!now) return null
    const text = waitingLine(frame, nodeId, now)
    if (text === null) return null
    const patience = station?.patience ?? 0
    const holds = station?.holds ?? 0
    return {
      text,
      tone: patience > 0 && now.oldest >= patience ? 'bad' : patience > 0 && now.oldest >= patience * 0.8 ? 'warn' : 'plain',
      fill: holds > 0 && now.waiting > 0 ? Math.min(1, now.waiting / holds) : null,
    }
  }
  if (lens === 'load') {
    if (!now) return null
    if (now.state === 'closed') return { text: 'closed', tone: 'plain', fill: null }
    if (now.state === 'stopped') return { text: 'stopped', tone: 'bad', fill: null }
    if ((station?.workers ?? 0) > 0) {
      const load = Math.max(0, Math.min(1, now.load))
      return { text: `${formatShare(load)} busy`, tone: now.state === 'full' ? 'bad' : 'plain', fill: load }
    }
    return now.working > 0 ? { text: `${now.working} working`, tone: 'plain', fill: null } : null
  }
  if (lens === 'time') {
    const spent = timeAt(frame, nodeId)
    if (!spent) return null
    const all = spent.waited + spent.worked
    const total = formatSpan(all)
    const badge: Badge = { text: spent.waited > 0 ? `${total}, ${formatSpan(spent.waited)} waiting` : total, tone: 'plain', fill: spent.share }
    // The bar is filled with the share of the time spent here: the part of it working, then the part waiting, hatched.
    if (all > 0) {
      badge.parts = [
        { share: spent.share * (spent.worked / all), tone: 'plain' },
        { share: spent.share * (spent.waited / all), tone: 'plain', hatched: true },
      ]
    }
    return badge
  }
  if (lens !== 'cost' && lens !== 'outcomes') return null
  const totals = totalsOf(stationIdOf(nodeId, scope))
  if (lens === 'cost') {
    // A shape with a diagram inside spends nothing of its own: what is spent in there is spent at the shape.
    let cost = totals?.cost ?? 0
    let tokens = totals?.tokens ?? 0
    for (const id of stationsInside(runInternals.graph(), stationIdOf(nodeId, scope))) {
      const inside = totalsOf(id)
      cost += inside?.cost ?? 0
      tokens += inside?.tokens ?? 0
    }
    if (cost <= 0 && tokens <= 0) return null
    const text = cost > 0 && tokens > 0 ? `${formatMoney(cost)}, ${formatTokens(tokens)}` : cost > 0 ? formatMoney(cost) : formatTokens(tokens)
    return { text, tone: 'plain', fill: frame.counts.cost > 0 ? Math.min(1, cost / frame.counts.cost) : null }
  }
  if (!totals) return null
  // outcomes: how visits ended here; the words say the one that led and its share, the bar has a part for each.
  let top: [string, number] | null = null
  let all = 0
  const ended = Object.entries(totals.outcomes).filter((entry) => entry[1] > 0)
  for (const entry of ended) {
    all += entry[1]
    if (!top || entry[1] > top[1]) top = entry
  }
  if (!top || all <= 0) return null
  const parts = ended.map(([name, count]) => ({ share: count / all, tone: outcomeTone(name) })).sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone])
  return { text: `${outcomeWords(top[0])} ${formatShare(top[1] / all)}`, tone: outcomeTone(top[0]), fill: top[1] / all, parts }
}

/**
 * Always answers, also in Basic and with no run. In Basic, and while a picture is taken without the run: pulse
 * 0, emphasis 1, the rest null; but in Basic in front of a room a shape that the slide in hand does not show
 * whole steps back, and says nothing else (./slideLight.ts). In AI factory a shape says, with a run on the stage and without one: the ring of
 * its group in the lens (`tint`), what the lens prints at it (`badge`), what advice has to fix there (`mark`),
 * how far it steps back for what is lit (a view's spotlight, the lens, the beat in hand), how strongly it is
 * marked as lit in front of a room (`lit`), its pulse (work that arrives, a live event) and the ring it wears
 * while it is at work, with a run on the stage, and for a moment after a live event (`working`). The same look
 * is handed out for as long as nothing it is made from changes.
 */
export function stationLook(nodeId: ID): StationLook {
  const ui = useUI.getState()
  if (hidden) return NEUTRAL_STATION
  if (ui.appMode !== 'factory') return inSlideLight(NEUTRAL_STATION, nodeId, false)
  const frame = pictureNow()
  syncLooks()
  let look = stationLooks.get(nodeId)
  if (!look) {
    const now = frame ? (frame.stations.get(nodeId) ?? null) : null
    // What work waits for is read first: what is lit may be the chain of its card.
    const waits = waitsNow(ui)
    const pulse = playbackInternals.pulse(nodeId)
    const emphasis = playbackInternals.emphasis(nodeId, false)
    const lens = ui.lens[ui.factoryView]
    const badge = badgeOf(ui, lens, nodeId, frame, now)
    // Under the lens Waiting one place says a thing: the line under the shape where it says the sign's work, else the sign.
    const wait = signAt(waits, nodeId, now, lens === 'waiting' && badge !== null)
    const tint = playbackInternals.lens().nodeTint.get(nodeId) ?? null
    const mark = markOf(ui, nodeId)
    const lit = playbackInternals.lit(nodeId, false)
    // A shape is shown at work by what the picture says of it (`now`), and for a moment after a live event with no picture at all.
    const working = workingAt(nodeId, now)
    if (working !== undefined) noteSeen('work')
    const quiet = pulse === 0 && emphasis === 1 && now === null && badge === null && tint === null && mark === null && wait === undefined && lit === 0 && working === undefined
    look = quiet
      ? NEUTRAL_STATION
      : { pulse, emphasis, now, badge, tint, mark, ...(wait === undefined ? null : { wait }), ...(lit === 0 ? null : { lit }), ...(working === undefined ? null : { working }) }
    stationLooks.set(nodeId, look)
  }
  return look
}

/**
 * Always answers, also in Basic and with no run: emphasis 1, no glow, `now` null; the role is a hand-off in
 * Basic, where in front of a room a connector that does not join two shapes of the slide in hand steps back
 * (./slideLight.ts). In AI factory a connector says, with a run and without one: the colour of its group in the lens
 * (`tint`), its tags (in Build whatever the lens, in the other views with the lens Numbers), and the signs it wears
 * (`signs`: in every view, whatever the lens). With the run left out of a picture (`hideRun`) it says neither.
 */
export function connectorLook(edgeId: ID): ConnectorLook {
  const ui = useUI.getState()
  if (ui.appMode !== 'factory') return inSlideLight(NEUTRAL_CONNECTOR.flow, edgeId, true)
  if (hidden) return NEUTRAL_CONNECTOR[drawnLink(edgeId).role]
  const frame = pictureNow()
  syncLooks()
  let look = connectorLooks.get(edgeId)
  if (!look) {
    const now = frame ? (frame.links.get(edgeId) ?? null) : null
    const drawn = drawnLink(edgeId)
    const tie = tieAt(waitsNow(ui), edgeId)
    const emphasis = playbackInternals.emphasis(edgeId, true)
    const glow = carryGlow(edgeId, now)
    const tint = playbackInternals.lens().edgeTint.get(edgeId) ?? null
    const tags = ui.factoryView === 'build' || ui.lens[ui.factoryView] === 'setup' ? drawn.tags : NO_TAGS
    const lit = playbackInternals.lit(edgeId, true)
    const { signs } = drawn
    const quiet = emphasis === 1 && glow === 0 && now === null && tint === null && tags === NO_TAGS && tie === undefined && lit === 0 && signs === undefined
    look = quiet
      ? NEUTRAL_CONNECTOR[drawn.role]
      : { emphasis, role: drawn.role, glow, now, tint, tags, ...(tie === undefined ? null : { tie }), ...(lit === 0 ? null : { lit }), ...(signs === undefined ? null : { signs }) }
    connectorLooks.set(edgeId, look)
  }
  return look
}

/** The glow of a connector: whole while the picture shows work on it, then what is left of it as it settles. */
function carryGlow(edgeId: ID, now: { carrying: number } | null): number {
  return now && now.carrying > 0 ? 1 : playbackInternals.glow(edgeId)
}

/**
 * How far a shape or a connector is at work in the picture last made, 0 to 1: a shape by its ring of work
 * (./workShown.ts), a connector by its glow. Asked by the clock while it makes the looks of that picture.
 */
function workOn(id: ID, edge: boolean): number {
  return edge ? carryGlow(id, picture?.links.get(id) ?? null) : workShare(id, picture?.stations.get(id) ?? null)
}

/* ------------------------------------------------------ what work waits for (ai-factory-toc.md, T9.3) */

/*
 * The three signs (T2.2), as looks: the one reader (`waitingAt` of ./waits) is asked what stands still at a
 * moment, and what it answers is laid on the diagram that is on the stage: one sign a shape, the ties on the
 * connectors between what waits and what holds it up, and what no connector carries. The scene draws what it is
 * given, in every view; nothing here is a view's. With no run on the stage, with the run left out of a picture
 * (`hideRun`) and with the signs switched off (`useUI.waits`) no look carries a sign or a tie and the
 * functions at the foot answer as with nothing waiting. (The line of the lens Waiting is the lens's: the reader
 * is asked for it with the signs off too, and nothing is laid on the stage then.)
 *
 * Which moment (T2.1). In time the reader is asked with the lens's badges, four times a second of watching, and
 * at a seek, with the bar of one beat of the sign on screen. In steps it is asked once a step, for the moment the
 * last move of the step in hand has arrived, and its answer is shown when the glide of that step is over: what
 * was shown before stays through the glide.
 */

type Tie = NonNullable<ConnectorLook['tie']>
type LegendBlock = { any: boolean; causes: readonly WaitCause[]; shown: string | null; says: string | null }

const NO_TIES: readonly StageTie[] = Object.freeze([])
const NO_WAITS: LegendBlock = Object.freeze({ any: false, causes: Object.freeze([]), shown: null, says: null })
/** A thing the legend lists once the stage has shown it: one of the three signs for waiting work, or the ring of a shape at work. */
type Seen = 'waits' | 'holds' | 'tie' | 'work'
const NONE_SEEN: readonly Seen[] = Object.freeze([])
/**
 * What the stage has shown of each run on each board since the run came into the store, in the order it first
 * came there. A board is one diagram as one view draws it (`openBoard`). The legend lists a sign from its first
 * time on the open board and keeps it there until the run goes, so that it names nothing that was never on that
 * board, and where its line has no room for every name those first seen stand; another run begins with nothing
 * seen, and another view or the diagram inside a shape with what stands on its board as it opens. A board that
 * is opened again says what it said before.
 */
const seenOf = new WeakMap<FactoryRun, Map<string, readonly Seen[]>>()
/**
 * The view whose board the stage is on. It follows the interface from here, which is after the run's store has
 * heard of the view (./runStore is imported above, so it listens first): that store rests the run and then takes
 * the view's motion, each a change of its own, and whoever asks between them finds the stage on neither board.
 */
let board = useUI.getState().factoryView
useUI.subscribe(() => {
  board = useUI.getState().factoryView
})

/**
 * The open board, as the list names it: the view, then the diagram as the run names it. That is the way in,
 * so a diagram that two shapes share has a list for each of them.
 */
function openBoard(): string {
  return `${useUI.getState().factoryView} ${stageScope()}`
}

/** Notes that the stage shows this now on the board it is on, of the run in the store; with no run there is nothing to list it for. */
function noteSeen(sign: Seen): void {
  const { run } = useRun.getState()
  // Between two views nothing is noted: what stands on the board that opens is noted the next time it is asked for.
  if (run === null || board !== useUI.getState().factoryView) return
  let boards = seenOf.get(run)
  if (boards === undefined) {
    boards = new Map()
    seenOf.set(run, boards)
  }
  const open = openBoard()
  const before = boards.get(open) ?? NONE_SEEN
  if (!before.includes(sign)) boards.set(open, Object.freeze([...before, sign]))
}

/** Notes the signs and the ties a dressing lays on the stage. */
function noteSigns(now: Dressing): void {
  for (const { sign } of now.signs.values()) noteSeen(sign.sign)
  if (now.ties.size > 0 || now.loose.length > 0) noteSeen('tie')
}
const NO_PASSED: readonly Passed[] = Object.freeze([])
/** Seconds of watching one beat of the sign that beats lasts (T2.2). */
const SIGN_BEAT = playbackInternals.signBeat

/** A wait the lead has passed, and why the shape at its end held it up when the lead came to rest there. */
interface Passed {
  wait: Wait
  cause: WaitCause
}

/** What the reader answered at a moment, and what it was asked for. */
interface Reading {
  waiting: Waiting
  ctx: SayContext
  scope: StationId
  /** The run is of the lead alone: a sign says how long, and what held the lead stays on the drawing (T2.6). */
  lead: boolean
  /** The waits the lead has passed by this moment, the longest first. */
  passed: readonly Passed[]
  /** The clock carried the playhead here from the reading before: a sign that was shown lives its whole beat. */
  carried: boolean
}

/** A sign on a shape, with the watching (while the scenario played) at which it came. */
interface SignHeld {
  sign: WaitSign
  since: number
  /** Kept past its wait, for the rest of its beat. */
  lingers: boolean
}

/** Every wait that ends at one shape, or one wait that nothing holds but time: what a tie is drawn for. */
interface Chain {
  stop: Stop | null
  waits: Wait[]
  /** Pieces of work: the weakest chain gives way first. */
  work: number
  nodes: ID[]
  edges: ID[]
}

/** The reader's answer laid on the diagram that is on the stage. */
interface Dressing {
  read: Reading
  signs: ReadonlyMap<ID, SignHeld>
  ties: ReadonlyMap<ID, Tie>
  loose: readonly StageTie[]
  legend: LegendBlock
  stops: ReadonlyMap<ID, Stop>
  waits: ReadonlyMap<ID, readonly Wait[]>
  passed: ReadonlyMap<ID, Wait>
  tied: ReadonlyMap<ID, Wait>
  chains: readonly Chain[]
  /** The shape whose sign is the one that beats; null: none. */
  beats: ID | null
  /** Work stands still at this moment (a sign that is not of a wait already passed). */
  still: boolean
}

let reading: Reading | null = null
/** What `reading` was asked for; null: nothing was asked yet for this run. */
let readFor: { reader: RunReader; scope: StationId; follow: number | null; steps: boolean; time: Seconds | null; spans: number; tick: number; graph: FactoryGraph } | null = null
let dressing: Dressing | null = null
/** What `dressing` was made from, beside the reading: compared by identity. */
let dressedFor: readonly unknown[] = []
/** The picture the dressing was last looked at for. */
let waitsPicture = -1
/**
 * The sign that beats (T2.2): the shape, the watching at which its beats began, the wall-clock moment it first
 * showed as the one that beats, and, once another sign is to beat, the watching at which the beat in hand is
 * over: a beat once begun is finished where it began.
 */
let beater: { node: ID; from: number; wall: number; until: number | null } | null = null

function forgetWaits(): void {
  reading = null
  readFor = null
  dressing = null
  dressedFor = []
  beater = null
  playbackInternals.signsMove(false)
}

/** What a graph calls its shapes, as one text to compare: the same for two graphs of one drawing until a shape is renamed. */
const graphNames = new WeakMap<FactoryGraph, string>()
function namesOf(graph: FactoryGraph): string {
  let names = graphNames.get(graph)
  if (names === undefined) {
    const said: string[] = []
    for (const station of graph.stations.values()) said.push(station.id, station.label)
    names = said.join('\u0001')
    graphNames.set(graph, names)
  }
  return names
}

/** The shape of the diagram on the stage a station is at, or stands inside (its doorway); null: it is elsewhere. */
function nodeOn(station: StationId, scope: StationId): ID | null {
  let rest: string = station
  if (scope !== '') {
    if (!station.startsWith(`${scope}/`)) return null
    rest = station.slice(scope.length + 1)
  }
  const cut = rest.indexOf('/')
  return cut < 0 ? rest : rest.slice(0, cut)
}

/** A span of the record by its id: its place in the record wherever the record keeps its spans in order. */
function spanById(run: FactoryRun, id: number): FactoryRun['spans'][number] | undefined {
  const at = run.spans[id]
  return at !== undefined && at.id === id ? at : run.spans.find((span) => span.id === id)
}

/**
 * In steps: the moment the last move of the step in hand has arrived (the latest end of the spans of its
 * `Beat.moves`, the moment Story's `restingAt` reads). A step with no move keeps the moment of the one before it.
 * Null before the first step that moves.
 */
function stepMoment(run: FactoryRun, beats: readonly Beat[], index: number): Seconds | null {
  for (let i = Math.min(index, beats.length - 1); i >= 0; i--) {
    let latest = Number.NEGATIVE_INFINITY
    for (const id of beats[i].moves) {
      const span = spanById(run, id)
      if (span && span.end > latest) latest = span.end
    }
    if (latest > Number.NEGATIVE_INFINITY) return latest
  }
  return null
}

/** The waits the lead has passed by a moment (T2.6), the longest first, each with why its end held it up. */
function passedBy(run: FactoryRun, graph: FactoryGraph, reader: RunReader, time: Seconds, follow: number | null, scope: StationId): readonly Passed[] {
  const cases = reader.cases()
  const caseId = follow ?? cases.find((one) => one.lead)?.case ?? cases[0]?.case
  if (caseId === undefined) return NO_PASSED
  const passed: Passed[] = []
  for (const wait of heldLongest(run, graph, reader, caseId, THRESHOLDS.signs)) {
    if (wait.until === null || wait.until > time) continue
    // Why its end held it up: asked of the middle of the wait (when it begins, an ask is still on its way).
    const stop = wait.end === null ? undefined : waitingAt(run, graph, reader, (wait.since + wait.until) / 2, { scope, follow: caseId, least: THRESHOLDS.standsStill, orVisit: true }).stops.find((one) => one.at === wait.end)
    passed.push({ wait, cause: stop?.cause ?? wait.cause })
  }
  return passed.length === 0 ? NO_PASSED : passed
}

/**
 * The bar the stage hands the reader now (T2.1): a wait is told when its whole length in
 * the record is this or more. In steps the minute (with Story's second clause beside it); in time one beat of
 * the sign on screen at speed 1 (the run's length x 1.6 / 45), never under the minute. For whoever asks the
 * reader about the moment on the stage (Alt+G), so that it names no shape that carries no sign.
 */
export function stageLeast(): number {
  return useRun.getState().motion === 'beats' ? THRESHOLDS.standsStill : Math.max(THRESHOLDS.standsStill, SIGN_BEAT * runInternals.pace())
}

/**
 * The moment of the run the signs on the stage are of (T2.1), for whoever asks the reader
 * about the stage (Alt+G), so that it asks at the signs' own moment as well as with their bar (`stageLeast`) and
 * never says that nothing waits beside a sign. In time the playhead's. In steps the moment the last move of the
 * step in hand has arrived, which is later than the playhead's time (the START of the hop being shown) wherever
 * a hop takes time; a step with no move keeps the moment of the one before it; and through a step's glide it is
 * still the moment of the step before, whose signs stay until the glide is over. Null with no run on the stage,
 * and in steps until the first step that moves has come to rest. The same with the signs turned off.
 */
export function stageMoment(): Seconds | null {
  const { run, motion } = useRun.getState()
  if (!run || !runReader()) return null
  return motion === 'beats' ? stepMomentNow(run) : runInternals.head.time
}

/** No shape: the one empty list, so that whoever compares what it was handed sees the same list. */
const NO_SHAPES: readonly ID[] = Object.freeze([])

/**
 * The shapes the step in hand touches in the diagram that is on the stage, lit or not:
 * what the clock lights for a step where a view asks for that (`useRun.lightBeats`), handed out whether or not it
 * is lit, so that what is said of "the step in hand" (which names show first) does not lean on the dimming. The
 * same list for as long as the step is the same. None with no run on the stage, in time, before the first step,
 * while another diagram than the step's is on the stage, in Basic and while a picture is taken without the run.
 */
export function stepShapes(): readonly ID[] {
  if (useUI.getState().appMode !== 'factory' || hidden) return NO_SHAPES
  const { run, motion } = useRun.getState()
  if (!run || motion !== 'beats') return NO_SHAPES
  const beat = runInternals.beats()[runInternals.head.beat]
  // A step names shapes of its own diagram: none of them while another diagram is on the stage.
  return beat !== undefined && beat.scope === runInternals.pictureScope(stageScope()) ? beat.nodes : NO_SHAPES
}

/** In steps: the moment of the step that has come to rest: the step in hand's, and through its glide that of the one before. */
function stepMomentNow(run: FactoryRun): Seconds | null {
  const { head } = runInternals
  return stepMoment(run, runInternals.beats(), head.beat >= 0 && head.progress < 1 ? head.beat - 1 : head.beat)
}

/**
 * Asks the reader when it is time to (T2.1), and answers what is on the stage: in time with the badges and at a
 * seek; in steps once a step, shown when its glide is over. Asked for the signs, and for the line of the lens
 * Waiting, which is the lens's and says the same while the signs are turned off (T2.6: "A lens changes the rings
 * and the line under a shape, never the signs"). Null: nothing is asked (no run; the signs off and another lens).
 */
function readingNow(ui: UIState): Reading | null {
  const reader = runReader()
  const { run, followCase, motion, playing, speed } = useRun.getState()
  if ((!ui.waits && ui.lens[ui.factoryView] !== 'waiting') || !run || !reader) {
    if (readFor !== null || reading !== null || dressing !== null) forgetWaits()
    return null
  }
  const scope = runInternals.pictureScope(stageScope())
  const steps = motion === 'beats'
  // The shapes are named as the drawing names them NOW: a rename makes no new run (a graph's basis leaves the
  // names out), so where the drawing is still the one the run was worked out on, its own graph is the one read.
  // While the names stay the same the graph in hand stays too: the reader keeps what it worked out for it.
  const ranOn = runInternals.graph()
  const drawn = graphOfRun()
  const named = drawn.basis === ranOn.basis ? drawn : ranOn
  const graph = readFor !== null && readFor.graph.basis === named.basis && namesOf(readFor.graph) === namesOf(named) ? readFor.graph : named
  if (readFor !== null && (readFor.reader !== reader || readFor.scope !== scope || readFor.follow !== followCase || readFor.steps !== steps)) {
    // Another record, diagram, piece of work or motion: nothing of what was shown before stays, and no beat goes on.
    reading = null
    readFor = null
    dressing = null
    dressedFor = []
    beater = null
  }
  // The same run on a drawing whose words changed: what was read is said again, in the names of now.
  if (readFor !== null && readFor.graph !== graph) readFor = { ...readFor, graph, spans: -1, tick: -1 }
  let time: Seconds | null
  if (steps) {
    // A sign never stands at a shape the work has not reached: what was shown before stays through the glide.
    if (runInternals.head.beat >= 0 && runInternals.head.progress < 1) return reading
    time = stepMomentNow(run)
  } else {
    if (readFor !== null && readFor.tick === slowTicks) return reading
    time = runInternals.head.time
  }
  const spans = run.spans.length
  if (readFor !== null && readFor.time === time && readFor.spans === spans) {
    readFor.tick = slowTicks
    return reading
  }
  // The clock carried the playhead here, no farther than a second of watching does: not a seek.
  const carried = !steps && playing && readFor !== null && readFor.time !== null && time !== null && time >= readFor.time && time - readFor.time <= runInternals.pace() * speed
  readFor = { reader, scope, follow: followCase, steps, time, spans, tick: slowTicks, graph }
  reading = null
  if (time === null) return null
  try {
    const lead = run.part === 'lead'
    // The bar (T2.1): in steps a minute, and Story's second clause; in time one beat of the sign on screen at speed 1.
    const least = stageLeast()
    const opts = followCase === null ? { scope, least, orVisit: steps } : { scope, follow: followCase, least, orVisit: steps }
    const waiting = waitingAt(run, graph, reader, time, opts)
    reading = { waiting, ctx: { run, graph, reader }, scope, lead, passed: lead ? passedBy(run, graph, reader, time, followCase, scope) : NO_PASSED, carried }
  } catch {
    // A record the reader cannot read at this moment draws no sign; the shapes stay as they are.
    reading = null
  }
  return reading
}

/**
 * The text beside a sign (T2.2, T9.3), the one writer of it, in the words of
 * `signWords` (./waits). The two ends of a tie say different words, so that "wait" never stands at both:
 * beside "holds work up" the cause in a word, then how much it holds up ("closed · holds up 403", "all 6 busy ·
 * holds up 186", "no machine · holds up 731"); beside "waits" the pieces of work ("733 wait"). With the lead
 * alone ONE sign says how long the wait lasts in all, since a step jumps it ("waits 2.6 days"; of a wait it has
 * passed "waited 2.6 days", and "closed · 2.6 days" at what held it up); every other "waits" sign of that piece
 * of work says its cause in a word or two ("in line" on the inbox its ask stands in), and what holds it
 * up says its count as in a load ("closed · holds up 1"; a spent budget "spent" alone).
 * `lasts`: with the lead alone, how long; null for a sign that does not say it.
 * Null: the sign carries no text (the coins of a shape a budget stopped, T2.3).
 *
 * `say`, where the reader and the record hand the numbers on. `of` and `missing` (T2.2):
 * at a batch that fills, how many it gathers ("batch · 12 of 20": twelve are here of the twenty it
 * passes on as one); at a join, how many parts of the oldest piece of work are still to come, of how many ("1 of
 * 3 missing"). `places`: the places a full shape has at that moment ("all 6 busy"; "busy" with one).
 * `line`: the work stands in line (a "waits" sign that says no number says "in line").
 */
function signText(
  sign: 'waits' | 'holds',
  cause: WaitCause,
  count: number,
  lead: { lasts: Seconds | null; past: boolean } | null,
  say: { of?: number; missing?: number; places?: number; line?: boolean } = {},
): string | null {
  const places = say.places === undefined ? {} : { places: say.places }
  if (lead !== null && !runNumbersShown()) lead = { ...lead, lasts: null }
  if (lead !== null) {
    if (sign === 'holds') {
      const word = signWords('holds', cause, lead.past || cause === 'budget' ? places : { count, ...places })
      return lead.past && lead.lasts !== null ? `${word} · ${formatSpan(lead.lasts)}` : word
    }
    return lead.lasts === null ? signWords('waits', cause, { line: say.line === true }) : `${lead.past ? 'waited' : 'waits'} ${formatSpan(lead.lasts)}`
  }
  // The shapes that stopped for the budget carry the coins alone; the shape that holds the budget says how much work ended there.
  if (cause === 'budget') return sign === 'holds' && count > 0 ? `${CAUSE_WORD.budget} · ${formatCount(count)} over budget` : sign === 'holds' ? CAUSE_WORD.budget : null
  if (say.of !== undefined) {
    if (sign === 'holds' && cause === 'batch' && say.of >= count) return `${CAUSE_WORD.batch} · ${formatCount(count)} of ${formatCount(say.of)}`
    if (sign === 'waits' && cause === 'parts' && say.missing !== undefined && say.missing > 0 && say.of >= say.missing) return `${formatCount(say.missing)} of ${formatCount(say.of)} missing`
  }
  return signWords(sign, cause, { count, ...places, line: say.line === true })
}

/**
 * The second short line of the one sign that sets the pace (no viewer of nine could
 * tell it by its beat or its second rim), under its text: `WaitSign.text` is then two lines, joined by a line
 * break, and the scene draws the second under the first.
 */
const SETS_THE_PACE = 'sets the pace'

/**
 * The work a shape holds up, as it is said: all the pieces of work that stand still for
 * it at that moment (`Stop.standing`, the lens Waiting's own number), so that one screen has one number; where
 * the reader gives none (a budget), the work it counts.
 */
function standingAt(stop: Stop): number {
  return stop.standing ?? stop.cases
}

/**
 * The work of a wait, as it is said: all the pieces of work that stand still
 * at its shape for the same end at that moment, the bar aside (`Wait.standing`: 83 in Inbox where 80 have stood
 * a beat of the sign), so that a "waits" sign, its card and the sign at the end of its chain say one number;
 * where the reader gives none (a budget), the work it tells.
 */
function standingIn(wait: Wait): number {
  return Math.max(wait.cases.length, wait.standing ?? 0)
}

/**
 * Held work at a shape that is on the way of another wait of the same work (the tool an ask goes through,
 * between the asker and the inbox its ask stands in): the asker carries the sign, and this shape is on its tie.
 */
function onTheWay(wait: Wait, waiting: Waiting): boolean {
  return !wait.line && waiting.waits.some((other) => other !== wait && other.through.includes(wait.at) && wait.cases.every((one) => other.cases.includes(one)))
}

/** How long a wait lasts in all: to the moment it ends, or to the end of the record where no hour says when. */
function lastsOf(wait: Wait, run: FactoryRun): Seconds {
  return Math.max(0, (wait.until ?? run.ended) - wait.since)
}

/** Where a station is, when it is not on the stage (T2.4), in the words of `awayWords` (words/away.ts); null when it is on the stage or nowhere. */
function whereAway(station: StationId, read: Reading, ui: UIState): string | null {
  const { doc } = useDoc.getState()
  const at = read.ctx.graph.stations.get(station)
  if (!at) return null
  const node = nodeOn(station, read.scope)
  if (node === null) {
    // In another diagram than the one on the stage: inside the shape that holds it, or in the main one.
    const holder = at.parent === null ? undefined : read.ctx.graph.stations.get(at.parent)
    return awayWords(holder ? { inside: holder.label } : { main: true })
  }
  const drawn = doc.nodes[node]
  if (!drawn) return null
  const layer = doc.layers.find((candidate) => candidate.id === drawn.layerId)
  if (layer && !layer.visible) return awayWords({ layer: layer.name })
  if (ui.shownNodeIds !== null && !ui.shownNodeIds.includes(node)) return awayWords({ leftOut: true })
  return null
}

/** Lays what the reader answered on the diagram that is on the stage. */
function dress(ui: UIState, read: Reading, before: Dressing | null): Dressing {
  const { waiting, ctx, scope, lead } = read
  const { doc } = useDoc.getState()
  const { constraint, followCase, playing } = useRun.getState()
  const { graph, run } = ctx
  /** A picture for an audience: selecting and pointing are the editor's own. */
  const quiet = ui.presenting || ui.exporting
  /** The bottleneck of the load on the stage, when one is named (T4): never with the lead alone. */
  const paceAt = !lead && constraint !== null && constraint.none === null ? constraint.at : null
  const visible = new Map(doc.layers.map((layer) => [layer.id, layer.visible]))
  const shown = ui.shownNodeIds === null ? null : new Set(ui.shownNodeIds)
  /** On the stage: a shape of the open diagram, on a layer that shows, not left out by show only. */
  const present = (id: ID | null): id is ID => id !== null && doc.nodes[id] !== undefined && visible.get(doc.nodes[id].layerId) !== false && (shown === null || shown.has(id))
  const played = playbackInternals.played()

  /* One sign a shape (T2.2): "holds work up" where any chain ends, else "waits". */
  const stopsAt = new Map<ID, Stop[]>()
  for (const stop of waiting.stops) {
    const node = nodeOn(stop.at, scope)
    if (!present(node)) continue
    const here = stopsAt.get(node)
    if (here) here.push(stop)
    else stopsAt.set(node, [stop])
  }
  /**
   * A budget whose shape stands in no zone is the whole drawing's (`Stop.whole`): every shape that takes part is
   * stopped, and none of them carries a sign or an arc for it; the shape that holds the
   * budget says it.
   */
  const wholeAt = new Set<StationId>()
  for (const stop of waiting.stops) if (stop.whole === true) wholeAt.add(stop.at)
  const everywhere = (wait: Wait): boolean => wait.cause === 'budget' && wait.end !== null && wholeAt.has(wait.end)
  const waitsAt = new Map<ID, Wait[]>()
  for (const wait of waiting.waits) {
    const node = nodeOn(wait.at, scope)
    // Work in line at the very shape that holds it up is that shape's own: its sign is the filled one.
    if (!present(node) || wait.end === wait.at || onTheWay(wait, waiting) || everywhere(wait)) continue
    const here = waitsAt.get(node)
    if (here) here.push(wait)
    else waitsAt.set(node, [wait])
  }
  /** With the lead alone one sign says how long: that of the wait farthest from its end (the asker, not its ask). */
  let farthest: Wait | null = null
  if (lead) for (const wait of waiting.waits) if (farthest === null || wait.via.length > farthest.via.length) farthest = wait

  const made = new Map<ID, WaitSign>()
  const stops = new Map<ID, Stop>()
  for (const [node, here] of stopsAt) {
    let main = here[0]
    let count = 0
    for (const stop of here) {
      count += standingAt(stop)
      if (standingAt(stop) > standingAt(main)) main = stop
    }
    stops.set(node, main)
    const never = here.some((stop) => stop.ends === 'never')
    // A batch that fills: how many the shape gathers into one, where the reader hands it on (`Wait.of`).
    const gathers = main.cause === 'batch' ? waiting.waits.find((wait) => wait.end === main.at && wait.cause === 'batch' && wait.of !== undefined)?.of : undefined
    // A full shape says its places at this moment ("all 6 busy"), the changes of the run counted; a doorway, those of the shape inside.
    const full = main.cause === 'full' ? graph.stations.get(main.inner ?? main.at) : undefined
    const places = full === undefined ? undefined : workersAt(full, shiftsOf(full, run), waiting.time)
    const pace = paceAt !== null && here.some((stop) => stop.at === paceAt)
    const text = signText('holds', main.cause, count, lead ? { lasts: null, past: false } : null, { ...(gathers === undefined ? {} : { of: gathers }), ...(places === undefined ? {} : { places }) })
    made.set(node, {
      sign: 'holds',
      cause: main.cause,
      line: here.some((stop) => stop.from.includes(stop.at)),
      // The one that sets the pace says so in words, on a second line under its text.
      text: pace && text !== null ? `${text}\n${SETS_THE_PACE}` : text,
      count,
      keeps: false,
      never,
      tone: never ? 'bad' : 'plain',
      pace,
      beat: 1,
      past: false,
    })
  }
  const waits = new Map<ID, readonly Wait[]>()
  for (const [node, here] of waitsAt) {
    waits.set(node, here)
    if (made.has(node)) continue
    let main = here[0]
    const work = new Set<number>()
    /** The work that stands still here for the same things without having stood a beat: counted, not told (`Wait.standing`). */
    let under = 0
    for (const wait of here) {
      for (const one of wait.cases) work.add(one)
      under += standingIn(wait) - wait.cases.length
      if (wait.cases.length > main.cases.length || (wait.cases.length === main.cases.length && wait.since < main.since)) main = wait
    }
    // Work that keeps its place here while it waits (its ask is out) is what the work in line behind it waits
    // for: the one sign of the shape is that work's, with its glyph and the lock (T2.3, the row "'Working' with
    // its ask out and its place kept"), never the hatch of the line with a lock; the card says both.
    if (!main.keeps.includes(main.at)) {
      for (const wait of here) {
        if (!wait.keeps.includes(wait.at)) continue
        if (!main.keeps.includes(main.at) || wait.cases.length > main.cases.length || (wait.cases.length === main.cases.length && wait.since < main.since)) main = wait
      }
    }
    const never = here.some((wait) => wait.ends === 'never')
    // A join: how many parts of the oldest piece of work are still to come, of how many, where the reader hands them on.
    const parts = main.cause === 'parts' && main.of !== undefined && main.missing !== undefined ? { of: main.of, missing: main.missing } : {}
    // The work that is said and ranked by: every piece once, those under the bar with those whose wait is told.
    const count = work.size + under
    made.set(node, {
      sign: 'waits',
      cause: main.cause,
      line: main.line,
      text: signText('waits', main.cause, count, lead ? { lasts: here.includes(farthest as Wait) ? lastsOf(farthest as Wait, run) : null, past: false } : null, { ...parts, line: main.line }),
      count,
      keeps: main.keeps.includes(main.at),
      never,
      tone: never ? 'bad' : 'plain',
      pace: false,
      beat: 1,
      past: false,
    })
  }
  const still = made.size > 0

  /* What held the lead stays on the drawing after it has passed (T2.6): still, with how long. */
  const passed = new Map<ID, Wait>()
  for (const { wait, cause } of read.passed) {
    const lasts = lastsOf(wait, run)
    const at = nodeOn(wait.at, scope)
    const end = wait.end === null ? null : nodeOn(wait.end, scope)
    if (present(at) && at !== end && !made.has(at)) {
      passed.set(at, wait)
      made.set(at, { sign: 'waits', cause: wait.cause, line: wait.line, text: signText('waits', wait.cause, 1, { lasts, past: true }), count: 1, keeps: wait.keeps.includes(wait.at), never: false, tone: 'plain', pace: false, beat: 1, past: true })
    }
    if (present(end) && !made.has(end)) {
      passed.set(end, wait)
      made.set(end, { sign: 'holds', cause, line: wait.end === wait.at, text: signText('holds', cause, 1, { lasts, past: true }), count: 1, keeps: false, never: false, tone: 'plain', pace: false, beat: 1, past: true })
    }
  }

  /* A sign once shown stays until one whole beat of watching has passed (T2.1), and the one that beats until
     the beat in hand is over (T2.2): only while the clock carries the playhead, never over a seek or at rest. */
  const signs = new Map<ID, SignHeld>()
  for (const [node, sign] of made) signs.set(node, { sign, since: before?.signs.get(node)?.since ?? played, lingers: false })
  if (before && read.carried && playing) {
    for (const [node, held] of before.signs) {
      if (signs.has(node) || held.sign.past || !present(node)) continue
      const beating = beater !== null && beater.node === node && (played - beater.from) % SIGN_BEAT > 0 && (beater.until === null || played < beater.until)
      if (played - held.since < SIGN_BEAT || beating) signs.set(node, { sign: held.sign, since: held.since, lingers: true })
    }
  }

  /* The chains: every wait that ends at one shape, and each wait that nothing holds but time. */
  const chains: Chain[] = []
  const byEnd = new Map<StationId, Chain>()
  for (const stop of waiting.stops) {
    const chain: Chain = { stop, waits: [], work: standingAt(stop), nodes: [], edges: [] }
    byEnd.set(stop.at, chain)
    chains.push(chain)
  }
  for (const wait of waiting.waits) {
    let chain = wait.end === null ? undefined : byEnd.get(wait.end)
    if (!chain) {
      chain = { stop: null, waits: [], work: 0, nodes: [], edges: [] }
      chains.push(chain)
    }
    chain.waits.push(wait)
    if (chain.stop === null) chain.work += wait.cases.length
  }

  const ties = new Map<ID, Tie>()
  const tied = new Map<ID, Wait>()
  /** The pieces of work of the wait whose end each connector's tie shows. */
  const tieWork = new Map<ID, number>()
  const END_RANK: Record<string, number> = { bar: 2, dot: 1 }
  const loose: StageTie[] = []
  /** Lays one wait's way to what holds it up: on the connectors that are on the stage, else as an arc or a stub. */
  const lay = (wait: Wait, chain: Chain | null, draw: boolean): void => {
    if (everywhere(wait)) return
    const never = wait.ends === 'never'
    const from = nodeOn(wait.at, scope)
    if (chain && present(from) && !chain.nodes.includes(from)) chain.nodes.push(from)
    let here: StationId = wait.at
    /** The last shape of the way that is on the stage, walking from what waits. */
    let last: ID | null = present(from) ? from : null
    let broken = !present(from)
    /** A connector of its way is on the stage. */
    let carried = false
    for (let i = 0; i < wait.via.length; i++) {
      const link = graph.links.get(wait.via[i])
      if (!link) continue
      // The dashes travel toward what holds the work up: along the connector, or against it (an answer's way back).
      const toward: Tie['toward'] = link.to === here && link.from !== here ? 'from' : 'to'
      here = toward === 'to' ? link.to : link.from
      const reached = nodeOn(here, scope)
      const edge = doc.edges[link.edgeId]
      const onStage = edge !== undefined && link.id === stationIdOf(link.edgeId, scope) && present(edge.source.nodeId) && present(edge.target.nodeId)
      if (!onStage) {
        broken = true
        continue
      }
      carried = true
      if (chain) {
        if (!chain.edges.includes(link.edgeId)) chain.edges.push(link.edgeId)
        if (present(reached) && !chain.nodes.includes(reached)) chain.nodes.push(reached)
      }
      if (!broken && present(reached)) last = reached
      if (!draw) continue
      const end: Tie['end'] = i === wait.via.length - 1 ? (wait.end === null ? 'dot' : 'bar') : null
      const has = ties.get(link.edgeId)
      // Two waits on one connector are one tie, and its end is that of the wait with most work on it: where
      // eighty go on by this connector to what holds them up, the one whose ask is being answered here puts no
      // dot on their way. Of equals the end that is drawn wins, a bar over a dot.
      const work = standingIn(wait)
      const most = tieWork.get(link.edgeId) ?? 0
      if (!has || work > most || (work === most && (END_RANK[end ?? ''] ?? 0) > (END_RANK[has.end ?? ''] ?? 0))) {
        ties.set(link.edgeId, { toward, travel: 0, end, never: never || (has?.never ?? false) })
        tieWork.set(link.edgeId, work)
      } else if (never && !has.never) {
        ties.set(link.edgeId, { ...has, never: true })
      }
      if (!tied.has(link.edgeId)) tied.set(link.edgeId, wait)
    }
    const final = wait.end ?? (wait.via.length > 0 ? here : null)
    if (final === null || final === wait.at) return
    const to = nodeOn(final, scope)
    if (chain && present(to) && !chain.nodes.includes(to)) chain.nodes.push(to)
    if (!draw || last === null) return
    if (!present(to)) {
      // The other end is not on the stage: a stub toward it. Nothing toward a shape that has not arrived with its step (6.6).
      if (ui.shownBy === 'story' && to !== null && shown !== null && !shown.has(to)) return
      const id = `${last}>${final}`
      if (!loose.some((tie) => tie.id === id)) loose.push({ id, from: last, to: to !== null && doc.nodes[to] !== undefined ? to : null, end: 'away', away: whereAway(final, read, ui), never })
    } else if (!carried && to !== last) {
      // No connector on the stage ties the two: an arc.
      const id = `${last}>${to}`
      if (!loose.some((tie) => tie.id === id)) loose.push({ id, from: last, to, end: wait.end === null ? 'dot' : 'bar', away: null, never })
    }
  }

  /* Which ties are drawn (T2.4): the bottleneck's always, then those of the shapes that hold most work up, five
     in all; and always those of what is pointed at, of the shape selected and of the piece of work followed.
     The budget's arcs only while one of its shapes is pointed at or selected. */
  const hasWay = (chain: Chain): boolean => chain.waits.some((wait) => (wait.end ?? (wait.via.length > 0 ? '' : wait.at)) !== wait.at)
  const ranked = chains.filter((chain) => hasWay(chain) && chain.stop?.cause !== 'budget' && !chain.waits.every((wait) => wait.cause === 'budget'))
  ranked.sort((a, b) => Number(b.stop !== null && b.stop.at === paceAt) - Number(a.stop !== null && a.stop.at === paceAt) || b.work - a.work)
  const drawn = new Set<Chain>(ranked.slice(0, THRESHOLDS.ties))
  for (const chain of chains) for (const wait of chain.waits) lay(wait, chain, false)
  const pointed = new Set<ID>()
  if (!quiet) {
    if (ui.hoveredNodeId !== null) pointed.add(ui.hoveredNodeId)
    for (const id of ui.selection.nodeIds) pointed.add(id)
    if (ui.waitCard !== null && 'node' in ui.waitCard) pointed.add(ui.waitCard.node)
  }
  const pointedEdge = quiet ? null : ui.waitCard !== null && 'edge' in ui.waitCard ? ui.waitCard.edge : ui.hoveredEdgeId
  /** Asked for whatever its rank: pointed at, selected, the card that shows, the piece of work followed. */
  const asked = new Set<Chain>()
  for (const chain of chains) {
    if (!hasWay(chain)) continue
    const stopNode = chain.stop === null ? null : nodeOn(chain.stop.at, scope)
    if (
      (stopNode !== null && pointed.has(stopNode)) ||
      chain.waits.some((wait) => pointed.has(nodeOn(wait.at, scope) ?? '')) ||
      (pointedEdge !== null && chain.edges.includes(pointedEdge)) ||
      (followCase !== null && chain.waits.some((wait) => wait.cases.includes(followCase)))
    ) {
      asked.add(chain)
      drawn.add(chain)
    }
  }
  // Laid in the order in which they give way last: the bottleneck's chain, what is asked for, then the others,
  // the weakest last (the scene drops from the end when more come than the stage can take).
  const inOrder = [
    ...ranked.filter((chain) => drawn.has(chain) && chain.stop !== null && chain.stop.at === paceAt),
    ...chains.filter((chain) => asked.has(chain) && !(chain.stop !== null && chain.stop.at === paceAt)),
    ...ranked.filter((chain) => drawn.has(chain) && !asked.has(chain) && !(chain.stop !== null && chain.stop.at === paceAt)),
  ]
  for (const chain of inOrder) {
    // The budget's arcs: the one of the shape that is pointed at or selected; all of them from the shape that holds the budget.
    const budget = chain.stop !== null && chain.stop.cause === 'budget'
    const holder = chain.stop === null ? null : nodeOn(chain.stop.at, scope)
    const whole = !budget || (holder !== null && pointed.has(holder))
    for (const wait of chain.waits) if (whole || pointed.has(nodeOn(wait.at, scope) ?? '')) lay(wait, chain, true)
  }
  // With the lead alone and nothing standing still now, the tie of the last wait it passed stays (T2.6).
  if (lead && drawn.size === 0 && read.passed.length > 0) {
    let last = read.passed[0].wait
    for (const { wait } of read.passed) if ((wait.until ?? 0) > (last.until ?? 0)) last = wait
    lay(last, null, true)
  }
  const left = ranked.filter((chain) => !drawn.has(chain)).length

  /* The legend's block (T2.5). */
  const weight = new Map<WaitCause, number>()
  for (const { sign } of signs.values()) if (sign.sign === 'holds' || !sign.line) weight.set(sign.cause, (weight.get(sign.cause) ?? 0) + Math.max(1, sign.count))
  const causes = [...weight.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([cause]) => cause)
  let says: string | null = null
  let most: Stop | null = null
  /**
   * A shape that holds work up and is in the picture: on the stage itself, or not on it (a hidden layer, left
   * out, another diagram) while a shape that waits for it carries its sign here. A picture cannot be pointed
   * at, so its sentence says what such a sign and its stub wait for, and where that is.
   */
  const inPicture = (stop: Stop): boolean => {
    const node = nodeOn(stop.at, scope)
    if (present(node)) return true
    // Not a shape that has not arrived with its step yet (6.6).
    if (ui.shownBy === 'story' && node !== null && shown !== null && !shown.has(node)) return false
    return waiting.waits.some((wait) => wait.end === stop.at && signs.has(nodeOn(wait.at, scope) ?? ''))
  }
  for (const stop of waiting.stops) {
    if (!inPicture(stop)) continue
    if (paceAt !== null ? stop.at === paceAt : most === null || standingAt(stop) > standingAt(most)) most = stop
  }
  if (paceAt !== null && most === null) for (const stop of waiting.stops) if (inPicture(stop) && (most === null || standingAt(stop) > standingAt(most))) most = stop
  if (most !== null) {
    try {
      says = sayLegend(most, waiting, ctx, most.at === paceAt) || null
      // Where it is, when it is not on the stage, in the words the card has for it (T2.4): "… On the hidden layer Computers."
      const away = says === null || present(nodeOn(most.at, scope)) ? null : whereAway(most.at, read, ui)
      if (says !== null && away !== null) says = `${says} ${away}.`
    } catch {
      says = null
    }
  }
  const legend: LegendBlock =
    signs.size === 0 ? NO_WAITS : { any: true, causes, shown: left > 0 ? `${formatCount(ranked.length - left)} of ${formatCount(ranked.length)} shown` : null, says }

  /* Which one beats (T2.2): the bottleneck's alone while a load with one named is on the stage and it holds
     work up; else the sign of the shape that holds most work up at this moment; with the lead alone the sign
     of what holds it. Of equals the first in the document's order. It can be read from the signs themselves
     (the one with `pace`, else the greatest `count`): by the rule the scene reads at rest, where every beat is 1,
     as it is on every sign made here. */
  const beats = whichBeats(
    Object.keys(doc.nodes).flatMap((id) => {
      const sign = made.get(id)
      return sign ? [{ id, sign }] : []
    }),
  )
  return { read, signs, ties, loose: loose.length === 0 ? NO_TIES : loose, legend, stops, waits, passed, tied, chains, beats, still }
}

/** Keeps the one sign that beats: a beat once begun is finished where it began, and the next begins when it shows. */
function keepBeat(now: Dressing | null): void {
  const wanted = now?.beats ?? null
  const played = playbackInternals.played()
  const { playing } = useRun.getState()
  if (beater !== null && beater.node !== wanted) {
    const through = playing && now !== null && now.signs.has(beater.node) ? (played - beater.from) % SIGN_BEAT : 0
    if (through > 0 && beater.until === null) beater.until = played + SIGN_BEAT - through
    if (through <= 0 || beater.until === null || played >= beater.until) beater = null
  } else if (beater !== null) {
    beater.until = null
  }
  if (beater === null && wanted !== null) {
    beater = { node: wanted, from: played, wall: performance.now(), until: null }
    // At rest the scene plays its three beats from this moment and asks for its own frames meanwhile: the
    // first of them is asked for here, once the looks of this frame are made.
    if (!playing) queueMicrotask(runInternals.touch)
  }
  playbackInternals.signsMove(now !== null && (beater !== null || now.ties.size > 0 || now.loose.length > 0))
}

/**
 * What work waits for on the stage now, laid on the diagram; null for none. Asked by every look: the reader is
 * asked when it is time to, and its answer is laid anew only when something it is laid from has changed.
 */
function waitsNow(ui: UIState): Dressing | null {
  if (!waitsStale && waitsPicture === pictureAt) return dressing
  waitsStale = false
  waitsPicture = pictureAt
  const read = readingNow(ui)
  // With the signs turned off nothing is laid on the stage: what the reader answered is the lens Waiting's line's alone.
  if (read === null || !ui.waits) {
    if (dressing !== null) {
      dressing = null
      dressedFor = []
    }
    keepBeat(null)
    return null
  }
  const { constraint, followCase, playing } = useRun.getState()
  const from: readonly unknown[] = [
    read,
    useDoc.getState().doc,
    ui.hoveredNodeId,
    ui.hoveredEdgeId,
    ui.selection.nodeIds,
    ui.waitCard,
    ui.shownNodeIds,
    ui.shownBy,
    ui.presenting || ui.exporting,
    constraint,
    followCase,
    playing,
  ]
  if (dressing === null || from.length !== dressedFor.length || from.some((one, index) => one !== dressedFor[index])) {
    try {
      dressing = dress(ui, read, dressing)
      noteSigns(dressing)
    } catch {
      // What cannot be laid on this drawing draws no sign.
      dressing = null
    }
    dressedFor = from
    chainFor = null
  }
  keepBeat(dressing)
  return dressing
}

/** How far the sign at a shape is through its beat: 1 at rest, with reduced motion and for every sign but the one that beats. */
function beatOf(node: ID): number {
  if (still || beater === null || beater.node !== node || !useRun.getState().playing || runInternals.reducedMotion()) return 1
  const played = playbackInternals.played()
  if (beater.until !== null && played >= beater.until) return 1
  return ((played - beater.from) % SIGN_BEAT) / SIGN_BEAT
}

/**
 * The sign of a shape as its look carries it: with its beat, and its text in the tone of the shape's patience.
 *
 * `lineSpeaks`: the lens Waiting's line stands under this shape in this picture (T2.6). One place says a thing,
 * and no thing is said nowhere: the sign leaves its text to that line where
 * the line says the sign's work, and keeps it everywhere else.
 *
 * - The line says the work that stands at the shape itself: that of a "waits" sign, and that of a "holds work up"
 *   sign whose work stands in line or is held at its own shape (`WaitSign.line`). There the sign drops its text.
 * - Work that stands elsewhere the line does not say, so what holds it up keeps its words beside the line of its
 *   own wait: Swarm, closed, says "closed · holds up 22" of the tasks in Task board, over "3 held for a machine,
 *   15 min" of its own.
 * - Where no line stands under the shape every sign says what it says under any other lens ("busy · holds up
 *   83"; of a wait the lead has passed, "waited 2.6 days").
 * - The bottleneck's sign keeps its second line where the rest gives way to the line ("sets the pace" alone):
 *   the view Bottleneck opens under this lens, and the stage must show there which shape sets
 *   the pace.
 */
function signAt(now: Dressing | null, nodeId: ID, station: StationNow | null, lineSpeaks: boolean): WaitSign | undefined {
  const held = now?.signs.get(nodeId)
  if (!held || !now) return undefined
  const { sign } = held
  const beat = beatOf(nodeId)
  let tone = sign.tone
  if (!sign.never && !sign.past && station !== null) {
    // `warn` from 80% of the shape's patience on, as the lens Waiting's line turns; `bad` is for a wait that never ends.
    const patience = now.read.ctx.graph.stations.get(stationIdOf(nodeId, now.read.scope))?.patience ?? 0
    if (patience > 0 && station.oldest >= patience * 0.8) tone = 'warn'
  }
  /** The line under the shape says this sign's work: it stands at the shape itself. */
  const said = lineSpeaks && (sign.sign === 'waits' || sign.line)
  const text = !said ? sign.text : sign.pace && sign.text !== null ? SETS_THE_PACE : null
  return beat === sign.beat && tone === sign.tone && text === sign.text ? sign : { ...sign, beat, tone, text }
}

/** The tie of a connector as its look carries it: its dashes travel one dash a second of watching, while the scenario plays. */
function tieAt(now: Dressing | null, edgeId: ID): Tie | undefined {
  const tie = now?.ties.get(edgeId)
  if (!tie) return undefined
  const travel = travelNow()
  return travel === tie.travel ? tie : { ...tie, travel }
}

/** How far the dashes of every tie have travelled: one dash a second of watching while the scenario plays; with reduced motion they stand. */
function travelNow(): number {
  return runInternals.reducedMotion() ? 0 : playbackInternals.played() % 1
}

/** The dressing for a caller outside the looks: none in Basic and while a picture is taken without the run. */
function waitsForCaller(): Dressing | null {
  const ui = useUI.getState()
  if (ui.appMode !== 'factory' || hidden) return null
  pictureNow()
  syncLooks()
  return waitsNow(ui)
}

/** What no connector on the stage carries: arcs, and stubs toward an end that is not on the stage (`away`: where it is, in words). */
export function stageTies(): readonly StageTie[] {
  const loose = waitsForCaller()?.loose ?? NO_TIES
  if (loose.length === 0) return NO_TIES
  // Their dashes travel as a connector's do: one dash a second of watching, while the scenario plays.
  const travel = travelNow()
  if (travelling === null || travelling.from !== loose || travelling.travel !== travel) travelling = { from: loose, travel, ties: loose.map((tie) => ({ ...tie, travel })) }
  return travelling.ties
}

/** The ties no connector carries as last handed out, with how far their dashes had travelled: the same list for as long as neither changes. */
let travelling: { from: readonly StageTie[]; travel: number; ties: readonly StageTie[] } | null = null

/**
 * The legend's block, as text written here through `words/`. `any`: a sign is on the stage. `causes`: the
 * glyphs that are on the stage, four at the most, those that stand for most work first. `shown`: "5 of 14
 * shown", null when no tie is left out. `says`: the sentence for the legend's plate (`sayLegend`, T2.5): the
 * bottleneck's when a load is on the stage and one is named, else that of the shape that holds most work up.
 * `seen`: which of the three signs, and whether the ring of a shape at work, have been on the open board (this
 * diagram in this view) since the run on it came, in the order they first came there; with the signs turned off
 * the stage lays none, and notes none.
 */
export function stageWaits(): { any: boolean; causes: readonly WaitCause[]; shown: string | null; says: string | null; seen: readonly ('waits' | 'holds' | 'tie' | 'work')[] } {
  const now = waitsForCaller()
  // A change of view lays nothing on the stage anew: the signs that stand there are noted for the open board at every ask.
  if (now !== null) noteSigns(now)
  const { run } = useRun.getState()
  return { ...(now?.legend ?? NO_WAITS), seen: (run && seenOf.get(run)?.get(openBoard())) ?? NONE_SEEN }
}

/**
 * The card of a wait (T2.5, T6.3), and the status bar's hint: for a shape that carries a sign, a connector that
 * carries a tie, a piece of work that stands still. A title and three lines at the most; in a load with a
 * bottleneck named its last line is `sayPace`'s, but for a shape that holds work up and waits itself, whose
 * third line stays "It waits too: …". For a piece of work: the line more on the card it
 * has, alone. Null where nothing waits.
 */
export function waitCard(at: { node: ID } | { edge: ID } | { item: number }): WaitCard | null {
  const now = waitsForCaller()
  if (!now) return null
  const { waiting, ctx, lead } = now.read
  try {
    if ('item' in at) {
      const caseId = ctx.run.items.find((item) => item.id === at.item)?.case
      const line = caseId === undefined ? null : sayWorkWaits(caseId, waiting, ctx)
      return line ? { title: '', lines: [line] } : null
    }
    let card: WaitCard
    let last: string | null = null
    /** The wait the card is of, where it is of one: its other end may not be on the stage. */
    let told: Wait | null = null
    if ('edge' in at) {
      const wait = now.tied.get(at.edge)
      if (!wait) return null
      card = sayTie(wait, ctx)
      told = wait
    } else {
      const stop = now.stops.get(at.node)
      const worn = now.waits.get(at.node)?.[0] ?? now.passed.get(at.node)
      const own = worn === undefined ? undefined : atDoorway(worn, at.node, now.read.scope)
      if (stop) {
        card = sayStop(stop, waiting, ctx)
        const { constraint } = useRun.getState()
        // In a load with a bottleneck named: what sets the pace, at the bottleneck and at every other shape that holds work up (T2.6).
        if (!lead && constraint !== null && constraint.none === null) {
          const key = shortcutLabel('factory.view.bottleneck') ?? null
          const trial = triedAt(useRun.getState().tried, stop.at, openScenario(), ctx.graph.stations.get(stop.at), ctx.run.asDrawn === true)
          last = sayPace(constraint, stop.at, ctx.graph, trial ? { key, tried: trial } : { key })
        }
        // A shape that holds work up and also waits says both (T2.2). Of its own wait `sayStop` says so itself
        // ("It waits too: …"), and that line is not written over; of a wait that stands at a shape inside it, or
        // one the lead has passed, the wait's own first line is added here.
        const saidThere = waiting.waits.some((wait) => wait.at === stop.at && wait.end !== stop.at)
        // Nor does the line of what sets the pace write over it: the chain of what
        // waits for what is the card's first duty and three lines are the most, so where "It waits too: …" is the
        // card's third line the pace gives way. The bottleneck's sign and the legend's sentence say it meanwhile.
        if (saidThere && card.lines.length > 2) last = null
        if (last === null && own && !saidThere) last = sayWait(own, ctx, waiting).lines[0] ?? null
        // A doorway that answers for a shape inside it says so (`Stop.inner`; T2.4). All but
        // a budget's, whose title says where itself ("Inside Mail team: Monthly budget has spent …"); told by the
        // cause and not by the title's first word, so that a doorway named "Inside sales"
        // begins "Inside:" too.
        if (stop.inner !== undefined && card.title !== '' && stop.cause !== 'budget') card = { title: `Inside: ${card.title}`, lines: card.lines }
      } else if (own) {
        // With the reader's answer in hand the card says "so far" and what is still to come.
        card = sayWait(own, ctx, waiting)
        told = own
      } else {
        return null
      }
    }
    if (card.title === '' && card.lines.length === 0) return null
    // The other end of the wait is not on the stage: the card says where it is (T2.4, T6.3).
    if (last === null && told !== null) last = endAway(told, now.read, useUI.getState())
    const lines = last === null ? card.lines.slice(0, 3) : [...card.lines.slice(0, 2), last]
    return { title: card.title, lines }
  } catch {
    // A wait that cannot be said has no card.
    return null
  }
}

/**
 * A wait as the card of the shape that wears its sign says it. A wait the lead has passed comes from
 * `heldLongest`, which knows no diagram on the stage: one that stood at a shape INSIDE a closed shape wears its
 * sign on the doorway, and is handed to the card as the reader answers at a doorway (`at` the doorway, `inner`
 * the shape inside where its chain ends, else the shape it stood at). The card then begins "Inside:" and names
 * the doorway ("Inside: held at CI pipeline for the other parts, 6 min"), not a shape that is not on the stage.
 * Every other wait as it is.
 */
function atDoorway(wait: Wait, node: ID, scope: StationId): Wait {
  const doorway = stationIdOf(node, scope)
  const inside = `${doorway}/`
  if (wait.inner !== undefined || !wait.at.startsWith(inside)) return wait
  const ends = wait.end ?? wait.through[wait.through.length - 1]
  return { ...wait, at: doorway, inner: ends !== undefined && ends.startsWith(inside) ? ends : wait.at }
}

/**
 * "Cloud computers, on the hidden layer Computers." (T6.3): where the other end of a wait is when it is not on
 * the stage, by its name and in the words of `awayWords`. Null when it is on the stage, or the wait has no end.
 */
function endAway(wait: Wait, read: Reading, ui: UIState): string | null {
  const end = wait.end ?? (wait.through.length > 0 ? wait.through[wait.through.length - 1] : null)
  if (end === null) return null
  const where = whereAway(end, read, ui)
  const name = read.ctx.graph.stations.get(end)?.label
  return where === null || name === undefined ? null : `${name}, ${where.charAt(0).toLowerCase()}${where.slice(1)}.`
}

/**
 * What a trial of ONE MORE AT ONCE at a shape came to (T2.6, T5.5), from the runtime's
 * trail: the newest row whose what-if changes that shape alone and IS one more at once there, against "No
 * what-if" on the same ground. Undefined: not tried. A what-if that changes the shape another way (the
 * example's own "Two agents at once": fewer) is no such trial, and its result is never worded as one.
 *
 * **Only on the ground the run on the stage stands on** (T5.6: what was kept is "the ground everything later is
 * tried on", and "the bottleneck is found anew on that ground"; T9.4: `ground` tells the rows of an earlier
 * round). After "Keep this change and look for the next bottleneck" a trial of the round before says nothing of this run: its 107 and its
 * 108 are of another factory than the one that gets 308 done here, and the line is "… more here is not the first
 * thing to try." again until a trial is made on the new ground. The ground is the one the runtime writes on a
 * row (`noteWhole` of ./runStore): the scenario's own changes, and none for a run as drawn (`asDrawn`).
 */
function triedAt(trail: readonly TriedRun[], at: StationId, scenario: Scenario, station: Station | undefined, asDrawn: boolean): { done: number; was: number } | undefined {
  // A run as drawn stands on none of the scenario's own changes: its ground, and the numbers in force on it.
  const stands: Pick<Scenario, 'changes'> = asDrawn ? AS_DRAWN : scenario
  const ground = groundOf(stands)
  for (let i = trail.length - 1; i >= 0; i--) {
    const row = trail[i]
    if (row.ground !== ground || row.at !== at || row.whatIf === null || !oneMoreThere(row, scenario, stands, station)) continue
    for (let j = trail.length - 1; j >= 0; j--) {
      const was = trail[j]
      if (was.whatIf === null && was.ground === ground) return { done: row.summary.totals.done, was: was.summary.totals.done }
    }
    return undefined
  }
  return undefined
}

/** What a run as drawn stands on: no change of the scenario's own. */
const AS_DRAWN: Pick<Scenario, 'changes'> = Object.freeze({ changes: [] })

/**
 * Whether the what-if of a row of the trail is one more at once at the one shape it changes (`row.at`).
 *
 * - A trial of "Prove it" that is taken out of the scenario again is one: every such trial is one more at once
 *   at the shape it names (`proofAsks`: a tenth more from twenty up). It is told by the row's own field
 *   (`TriedRun.trial`: the runtime writes it where "Prove it" puts the trial on the
 *   stage), never by its name's "Trial: ".
 * - A what-if the scenario still has is read by what it changes: every change of it sets how many work at once
 *   there and nothing else, to one more than the number in force without it; or it is the what-if of the thing
 *   to try "One more at once" (`play`: a tenth more from twenty up, T5.5) and still sets more than that number.
 * - A what-if that is in no file any more and was no trial (one a person made and deleted, whatever its name)
 *   says nothing of what it changed: it is not counted.
 *
 * `stands`: what the run on the stage stands on (the scenario's own changes; none for a run as drawn), for the
 * number in force without the what-if.
 */
function oneMoreThere(row: TriedRun, scenario: Scenario, stands: Pick<Scenario, 'changes'>, station: Station | undefined): boolean {
  if (row.trial === true) return true
  const whatIf: WhatIf | undefined = scenario.whatIfs?.find((one) => one.id === row.whatIf)
  if (whatIf === undefined || station === undefined) return false
  let sets: number | null = null
  for (const change of whatIf.changes ?? []) {
    const set = change?.set as Record<string, unknown> | undefined
    if (!set) return false
    for (const [key, value] of Object.entries(set)) {
      if (value === undefined) continue
      if (key !== 'workers' || typeof value !== 'number') return false
      sets = value
    }
  }
  const was = atOnceWithout(stands, station)
  if (sets === null || !(was > 0)) return false
  return whatIf.play === 'oneMore' ? sets > was : sets === was + 1
}

/** How many work at once at a shape with no what-if, at the start of the run: the scenario's own change where one sets it (a later one wins), else what is drawn. 0: no limit. */
function atOnceWithout(scenario: Pick<Scenario, 'changes'>, station: Station): number {
  let workers = station.workers
  for (const change of scenario.changes ?? []) {
    const target = change?.target
    const set = change?.set as Partial<NodeFactory> | undefined
    if (!target || !set || typeof set.workers !== 'number' || (change.from ?? 0) > 0) continue
    const names = 'node' in target ? target.node === station.nodeId && (target.diagram ?? null) === station.diagram : 'concept' in target && station.concept !== undefined && target.concept === station.concept
    if (names) workers = set.workers
  }
  return workers
}

/**
 * The wall-clock moment from which the sign that beats plays its three beats at rest (T2.2): the moment it first
 * showed as the one that beats. Null in a capture, with reduced motion and while the scenario plays, and where
 * no sign beats. The scene plays them and asks for its own frames meanwhile, as `liveChanges.ts` does.
 */
export function restBeatsFrom(): number | null {
  const ui = useUI.getState()
  if (ui.exporting || runInternals.reducedMotion() || useRun.getState().playing) return null
  const now = waitsForCaller()
  return now !== null && beater !== null && now.signs.has(beater.node) ? beater.wall : null
}

/* What is lit while the card of a wait shows (T2.5, the lead's R8): the chain of that card, alone. The same
   object for as long as the card and what waits are the same, so the easing of what is lit starts once. */
let chainFor: { card: UIState['waitCard']; lit: { nodes: readonly ID[]; edges: readonly ID[] } | null } | null = null
let litBefore: { nodes: readonly ID[]; edges: readonly ID[] } | null = null

function sameIds(a: readonly ID[], b: readonly ID[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index])
}

/**
 * The shapes and the connectors of the chain that the card of a wait lights (T2.5):
 * for the card that shows (`useUI.waitCard`), what waits, the way and what holds it up, as far as they
 * are on the stage. What the clock lights while the card shows, and what an agent's `pick` frames. Null where no
 * card shows, where its chain is not on the stage, with the signs turned off, in Basic and while a picture is
 * taken without the run. The same object for as long as the card and the chain are the same.
 *
 * For a caller outside the looks it answers for the stage as it is now, as `waitCard` does: a card set the
 * moment before has its chain.
 */
export function chainOfCard(): { nodes: readonly ID[]; edges: readonly ID[] } | null {
  return waitsForCaller() === null ? null : cardChain()
}

/** The chain of the card that shows, from what is laid on the stage: what the clock asks while it makes what is lit. */
function cardChain(): { nodes: readonly ID[]; edges: readonly ID[] } | null {
  const ui = useUI.getState()
  const card = ui.waitCard
  const now = dressing
  if (card === null || now === null || !ui.waits || hidden || ui.appMode !== 'factory') return null
  if (chainFor !== null && chainFor.card === card) return chainFor.lit
  const { scope, ctx } = now.read
  const nodes = new Set<ID>()
  const edges = new Set<ID>()
  const light = (chain: Chain, only: Wait | null): void => {
    if (only === null) {
      for (const id of chain.nodes) nodes.add(id)
      for (const id of chain.edges) edges.add(id)
      return
    }
    // One wait of the chain: where it stands, its way and its end.
    for (const station of [only.at, ...only.through, ...(only.end === null ? [] : [only.end])]) {
      const node = nodeOn(station, scope)
      if (node !== null && chain.nodes.includes(node)) nodes.add(node)
    }
    for (const id of only.via) {
      const edge = ctx.graph.links.get(id)?.edgeId
      if (edge !== undefined && chain.edges.includes(edge)) edges.add(edge)
    }
  }
  const caseId = 'item' in card ? ctx.run.items.find((item) => item.id === card.item)?.case : undefined
  for (const chain of now.chains) {
    if ('node' in card) {
      // The shape that holds work up lights everything that waits for it; a shape that waits, its own way there.
      if (chain.stop !== null && nodeOn(chain.stop.at, scope) === card.node) light(chain, null)
      else for (const wait of chain.waits) if (nodeOn(wait.at, scope) === card.node) light(chain, wait)
    } else if ('edge' in card) {
      for (const wait of chain.waits) if (wait.via.some((id) => ctx.graph.links.get(id)?.edgeId === card.edge)) light(chain, wait)
    } else if (caseId !== undefined) {
      for (const wait of chain.waits) if (wait.cases.includes(caseId)) light(chain, wait)
    }
  }
  if ('node' in card && nodes.size > 0) nodes.add(card.node)
  let lit: { nodes: readonly ID[]; edges: readonly ID[] } | null = nodes.size === 0 && edges.size === 0 ? null : { nodes: [...nodes], edges: [...edges] }
  // The same chain as was lit: the same object, so nothing eases anew.
  if (lit !== null && litBefore !== null && sameIds(lit.nodes, litBefore.nodes) && sameIds(lit.edges, litBefore.edges)) lit = litBefore
  litBefore = lit
  chainFor = { card, lit }
  return chainFor.lit
}

// The clock asks two things of what work waits for: whether work stands still at the step in hand (the rest of
// a step in Build, R9), and the chain of the card that shows (what is lit, R8).
playbackInternals.readWaits(() => dressing !== null && dressing.still && useRun.getState().motion === 'beats', cardChain)
// And two of the work in the picture: how far a shape or a connector is at work, and whether any shape is shown
// at work: what stands out in front of a room while a run goes in time.
playbackInternals.readWork(workOn, workShows)
