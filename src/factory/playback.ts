import type { Color, ID, Scenario } from '../model/types'
import { useDoc } from '../store/docStore'
import { shapesShownIn } from '../store/selectors'
import { wearOnStage } from '../store/shapeOnStage'
import { useUI } from '../store/uiStore'
import { clampToBreak, stopsAtBeat, tookBreak } from './breakStop'
import { DIM_FLOOR, DIM_MOST, dimLevel } from './dim'
import type { Beat } from './engine'
import type { LensReading } from './lenses/types'
import { BEAT_SECONDS, beatRest, lensReading, openScenario, runInternals, runReader, stageScope, useRun } from './runStore'
import { lightsDrawn, workOf } from './story/beatLights'
import { looksAt, NOTHING_WORN } from './story/looksAt'

/**
 * The one clock of the playback (docs/design/ai-factory-core.md, 4.3 and 5.1). `advancePlayback` is the only
 * place the playhead moves by itself: the scene calls it from one `useFrame` with that frame's delta, so an
 * exporter that steps the scene gets exactly the motion it asks for. The same clock carries what fades in
 * seconds of watching: the glide of a step, the pulse of a shape that work reached, the easing of what is lit.
 *
 * Two more things are decided here, for every view (docs/design/ai-factory-spec.md): what is lit, from a view's
 * spotlight, the lens and the beat in hand (2.7), and in which light: in front of a room what is lit is marked
 * and the rest steps back a little (2.8), and a connector that a step of a story lights beside the work is
 * marked wherever that step lights it; and which parts are on the stage while a story builds the factory up
 * step by step (6.6).
 */

/** Longest stretch of time one frame may add, so a stalled tab does not fast-forward the run. */
const MAX_FRAME_DELTA = 0.1
/** What a frame is assumed to last when its reported delta cannot be trusted (see `advancePlayback`). */
const NOMINAL_FRAME = 1 / 60
/** Seconds of watching a shape's pulse takes to fade, and a connector's glow. */
const PULSE_SECONDS = 0.5
const GLOW_SECONDS = 0.8
/** Seconds of watching what is lit takes to change. */
const LIT_SECONDS = 0.2
/** How much of its opacity a shape keeps while something else is lit. */
const DIMMED = DIM_FLOOR
/**
 * The same in front of a room, with the spotlight on (2.8: what is active stands out strongly and the rest
 * is dimmed only slightly): what is lit is MARKED there (`playbackInternals.lit`), and in a run that goes in
 * time the shapes at work wear their ring, so the rest steps back a little and the room still reads the whole
 * factory.
 */
const ROOM_DIMMED = DIM_MOST
/**
 * Seconds of watching one beat of the sign that beats lasts (ai-factory-toc.md, T2.2): every 1.6 s it grows and a
 * ring leaves it. The stage's signs (`playbackInternals.signBeat`) and the rest of a step read this one number.
 */
const SIGN_BEAT = 1.6

const { head } = runInternals

/** Seconds of watching so far: what pulses and the easing of what is lit go by. */
let watch = 0
/**
 * Seconds of watching while the scenario played: what the beat of a sign and the dashes of a tie go by (T2.2:
 * "by `watch`, while the scenario plays"), so that at rest neither moves, whatever else the scene is drawn for.
 */
let played = 0
/** Something of what work waits for moves by the clock while the scenario plays (a sign beats, a tie's dashes travel): each of its frames is a new picture. */
let signsMove = false
/** True at a step where work stands still for something (the stage says so): in Build such a step rests two beats of the sign at least (R9). */
let standsStill: () => boolean = () => false
/** The chain of the wait whose card shows, as the stage worked it out; null for none. */
let chainOfCard: () => { nodes: readonly ID[]; edges: readonly ID[] } | null = () => null
/** How far a shape or a connector is at work in the picture on the stage, 0 to 1 (the stage says so). */
let workOn: (id: ID, edge: boolean) => number = () => 0
/** Whether any shape of that picture is shown at work. */
let workShows: () => boolean = () => false
/**
 * The rest this clock itself has counted on the step in hand: found otherwise, somebody set it (Play makes the
 * first step leave at once by calling its rest over).
 */
let restedHere: { beat: number; rested: number } | null = null
let wasAnimating = false
/** A pulse or a glow was still fading in the frame before: the frame it ends in is a new picture too, the one that says 0. */
let wasFading = false
/** Changes whenever the clock moved the playhead, a pulse faded or what is lit eased. */
let ticks = 0
/** Changes only when the clock itself moved the playhead: what tells a hop that was watched from a jump. */
let clockMoves = 0
let seenRevision = -1
let pictureCount = 0

/* ------------------------------------------------------------------ pulses */

const nodeStruck = new Map<ID, number>()
const edgeStruck = new Map<ID, number>()
let lastStrike = Number.NEGATIVE_INFINITY

function fade(struck: number | undefined, seconds: number): number {
  if (struck === undefined) return 0
  const gone = (watch - struck) / seconds
  return gone >= 1 || gone < 0 ? 0 : (1 - gone) * (1 - gone)
}

/* --------------------------------------------------------------- what is lit */

interface Lit {
  nodes: ReadonlySet<ID>
  edges: ReadonlySet<ID>
  /** Of `edges`, those that the step in hand lights beside the work: they carry no work, so their mark is what tells them from the rest. */
  glows: ReadonlySet<ID>
}

/**
 * The light the lit set is shown in: how strongly what is lit is MARKED (0 not at all; 1 the ring and the lit
 * connectors of someone presenting), and the share of its opacity everything else keeps.
 */
interface Light {
  mark: number
  others: number
}

/** Everywhere but in front of a room: nothing is marked but a connector that the step in hand lights beside the work (`markIn`), and the rest steps back to the floor (Basic's quarter). */
const USUAL: Light = Object.freeze({ mark: 0, others: DIMMED })
/** In front of a room with the spotlight on: what is lit is marked, and the rest steps back a little. */
const ROOM_ON: Light = Object.freeze({ mark: 1, others: ROOM_DIMMED })
/** And with it off: the whole drawing, nothing marked and nothing stepped back, whoever lit what. */
const ROOM_OFF: Light = Object.freeze({ mark: 0, others: 1 })
/** The usual light of each level of the step back (./dim.ts): ONE object a level, for the stage tells a change of light by identity (`syncLit`). */
const usualLights = new Map<number, Light>([[DIMMED, USUAL]])

function usualAt(level: number): Light {
  let light = usualLights.get(level)
  if (!light) {
    light = Object.freeze({ mark: 0, others: level })
    usualLights.set(level, light)
  }
  return light
}

/** True for a light without a room: the usual one of a level. */
const isUsual = (light: Light): boolean => light !== ROOM_ON && light !== ROOM_OFF

/** One moment of the stage's light: what is lit, and the light it is shown in. */
interface Lighting {
  lit: Lit | null
  light: Light
}

/** What a moment of the stage's light says of one shape or connector, 0 to 1. */
type Reading = (of: Lighting, id: ID, edge: boolean) => number

function isLit(lit: Lit, id: ID, edge: boolean): boolean {
  return (edge ? lit.edges : lit.nodes).has(id)
}

/**
 * What is lit where the work of a run that goes in time decides: no set of ids. Each shape and connector stands
 * as far forward as it is at work at that moment (`workOn`), and none is marked: a shape at work wears its ring
 * of work, a connector that carries its glow.
 */
const WORK_WANTED = Object.freeze({ nodes: [], edges: [] })
const AT_WORK: Lit = Object.freeze({ nodes: new Set<ID>(), edges: new Set<ID>(), glows: new Set<ID>() })

/** How strongly it is drawn: 1 as usual; while something else is lit the others' share, and from there up to 1 by how far it is at work where the work decides. */
const emphasisIn: Reading = ({ lit, light }, id, edge) => {
  if (lit === null) return 1
  if (lit === AT_WORK) return light.others + (1 - light.others) * workOn(id, edge)
  return isLit(lit, id, edge) ? 1 : light.others
}

/**
 * How strongly it is marked as lit: the light's mark for what is of the lit set; 0 for the rest, and with nothing
 * lit. A connector that the step in hand lights beside the work is marked without a room too: only in front
 * of a room with the spotlight off, where nothing is marked, is it not.
 */
const markIn: Reading = ({ lit, light }, id, edge) => {
  if (lit === null || !isLit(lit, id, edge)) return 0
  return edge && lit.glows.has(id) && isUsual(light) ? 1 : light.mark
}

/** What a reading said of a shape or a connector before the change under way began. */
type Before = (read: Reading, id: ID, edge: boolean) => number

const NOTHING_LIT: Lighting = Object.freeze({ lit: null, light: USUAL })
const AS_USUAL: Before = (read, id, edge) => read(NOTHING_LIT, id, edge)

/** The spotlight or the beat the lit set was made from: compared by identity, so a frame costs one look. */
let litSource: object | null = null
/** What the lights of steps change of the lit set: the connectors that are left out of it, and those of it that glow. */
interface Beside {
  stubs: readonly ID[]
  glows: readonly ID[]
}
const NOTHING_BESIDE: Beside = Object.freeze({ stubs: [], glows: [] })
/** What the lights of steps changed of it (`besideWanted`), by identity too. */
let litBeside = NOTHING_BESIDE
/** What is lit and in which light, now or once the change under way has come. */
let lighting: Lighting = NOTHING_LIT
let litFrom: Before = AS_USUAL
/** How far the change from `litFrom` to `lighting` has come, 0 to 1. */
let litProgress = 1
/** How many unfinished changes `litFrom` still carries: kept short, so a look stays cheap. */
let litDepth = 0
/** What `litWanted()` last answered was the chain of a wait's card (its first term). */
let wantedForCard = false
/** What `litWanted()` last answered is the light of the step in hand: the beat itself, or what Story lays for its steps. */
let wantedForStep = false
/** What is lit now, or on its way to being lit, is the chain of a wait's card. */
let litForCard = false
/** The change of what is lit that is under way began at the chain of a wait's card, or goes to one. */
let easeOfCard = false
/** The change under way is, in part at least, a change of light: presenting began or ended, the spotlight was turned. */
let easeOfLight = false

function eased(progress: number): number {
  return progress * progress * (3 - 2 * progress)
}

/** What a reading says of a shape or a connector now: what the light on its way says, eased from what was said before. */
function readNow(read: Reading, id: ID, edge: boolean): number {
  const to = read(lighting, id, edge)
  if (litProgress >= 1) return to
  const from = litFrom(read, id, edge)
  return from + (to - from) * eased(litProgress)
}

/**
 * The light of this moment, and the ONE place that says where a room is looked after (2.8): someone presents, in
 * AI factory, and no picture is being taken; a run that goes in steps and one that goes in time alike. A capture
 * shows the stage as it is without a room ("a picture, a video and the screen agree", story/dress.ts).
 */
function lightWanted(): Light {
  const ui = useUI.getState()
  if (!ui.presenting || ui.exporting || ui.appMode !== 'factory') {
    // Without a room the rest steps back to the drawing's level: reckoned from its background in AI factory (a
    // picture being made included), the quarter in Basic; a number the drawing says holds in both.
    const { background, dimLevel: said } = useDoc.getState().doc.settings
    return ui.appMode === 'factory' || typeof said === 'number' ? usualAt(dimLevel(background, said)) : USUAL
  }
  return ui.roomLight ? ROOM_ON : ROOM_OFF
}

/* ------------------------------------------------------------------ the lens */

/** What the lens of the open view puts on the stage (2.7, 6.1): read once for a lens, a document and a run. */
interface LensOnStage {
  reading: LensReading | null
  /** The colour of the first group of the reading that lists a shape, and a connector. */
  nodeTint: ReadonlyMap<ID, Color | null>
  edgeTint: ReadonlyMap<ID, Color | null>
  /** What the lens lights: the groups lit alone, else all of its groups when it steps the rest back; null when it singles nothing out. */
  lit: { nodes: readonly ID[]; edges: readonly ID[] } | null
}

const NO_TINTS: ReadonlyMap<ID, Color | null> = new Map()
const NO_LENS: LensOnStage = Object.freeze({ reading: null, nodeTint: NO_TINTS, edgeTint: NO_TINTS, lit: null })

let lensNow: LensOnStage = NO_LENS
/**
 * What `lensNow` was read for, compared by identity: the lens, the document, the run, how far the store has come
 * (a run that is still being worked out grows) and the groups lit alone.
 */
let lensOf: { lens: string; doc: unknown; run: unknown; reader: unknown; revision: number; groups: unknown } | null = null

/**
 * The shapes and connectors of the groups that are lit: those named in `groups`, else all of them when the lens
 * has a focus. A lens that finds nothing in this drawing (no shape and no connector in any of its groups: Memory
 * and context where there is no store) singles nothing out and leaves the drawing lit; its legend says why.
 */
function litByLens(reading: LensReading, groups: readonly string[] | null): LensOnStage['lit'] {
  if (!reading.groups.some((group) => group.nodes.length > 0 || group.edges.length > 0)) return null
  let lit = groups === null ? [] : reading.groups.filter((group) => groups.includes(group.id))
  // Groups of another lens light nothing of this one: all of its own are lit then.
  if (lit.length === 0) {
    if (!reading.focus) return null
    lit = reading.groups
  }
  const nodes = new Set<ID>()
  const edges = new Set<ID>()
  for (const group of lit) {
    for (const id of group.nodes) nodes.add(id)
    for (const id of group.edges) edges.add(id)
  }
  return { nodes: [...nodes], edges: [...edges] }
}

/**
 * The lens of the open view as the stage shows it. The reading is asked for once (`lensReading()`) for a lens, a
 * document and a run, and remembered: a frame costs a few comparisons. Nothing in Basic.
 */
function lensOnStage(): LensOnStage {
  const ui = useUI.getState()
  if (ui.appMode !== 'factory') return NO_LENS
  const lens = ui.lens[ui.factoryView]
  const { doc } = useDoc.getState()
  const { run, lensGroups } = useRun.getState()
  const reader = runReader()
  const revision = runInternals.revision()
  if (lensOf && lensOf.lens === lens && lensOf.doc === doc && lensOf.run === run && lensOf.reader === reader && lensOf.revision === revision) {
    if (lensOf.groups !== lensGroups) {
      lensOf.groups = lensGroups
      if (lensNow.reading) lensNow = { ...lensNow, lit: litByLens(lensNow.reading, lensGroups) }
    }
    return lensNow
  }
  const before = lensOf
  lensOf = { lens, doc, run, reader, revision, groups: lensGroups }
  let reading: LensReading | null = null
  try {
    reading = lensReading()
  } catch {
    // A lens that cannot read this document puts nothing on the stage.
    reading = null
  }
  // The store hands out the same reading for as long as nothing it is read from has changed: then so does this.
  if (before && reading === lensNow.reading) {
    if (before.groups !== lensGroups && reading) lensNow = { ...lensNow, lit: litByLens(reading, lensGroups) }
    return lensNow
  }
  if (!reading || !Array.isArray(reading.groups) || reading.groups.length === 0) {
    lensNow = reading ? { reading, nodeTint: NO_TINTS, edgeTint: NO_TINTS, lit: null } : NO_LENS
    return lensNow
  }
  const nodeTint = new Map<ID, Color | null>()
  const edgeTint = new Map<ID, Color | null>()
  for (const group of reading.groups) {
    for (const id of group.nodes) if (!nodeTint.has(id)) nodeTint.set(id, group.color ?? null)
    for (const id of group.edges) if (!edgeTint.has(id)) edgeTint.set(id, group.color ?? null)
  }
  lensNow = { reading, nodeTint, edgeTint, lit: litByLens(reading, lensGroups) }
  return lensNow
}

/**
 * What should be lit now, first match (2.7; ai-factory-toc.md, T2.5 and the lead's R8): the chain of a wait's
 * card, only while that card shows (`useUI.waitCard`, never the bare hover); then a view's spotlight; then the
 * lens (the groups lit alone, else all of its groups when it steps the rest back); then, in beats, what the beat
 * in hand touches, when that is asked for. The first lies over the others and ends with the card: nothing of
 * theirs is changed by it. While a picture is taken the first is not read: the card of what is pointed at is in
 * no capture (T2.7), and neither is what it lit. In front of a room with the spotlight
 * on, the beat in hand is lit whether or not that was asked for (2.8), and a run that goes in time, which has
 * no beat in hand, has the last term in its place: the work, wherever a shape is shown at work.
 */
function litWanted(): { nodes: readonly ID[]; edges: readonly ID[] } | null {
  const ui = useUI.getState()
  wantedForCard = false
  wantedForStep = false
  if (ui.waitCard !== null && !ui.exporting) {
    const chain = chainOfCard()
    if (chain) {
      wantedForCard = true
      return chain
    }
  }
  const state = useRun.getState()
  // A view's spotlight needs no run: Build lights the shapes of a finding before anything has been played.
  if (state.spotlight) {
    // Story lays the light of its steps as its spotlight (the route so far, a tour, a caption with nothing moving).
    wantedForStep = ui.factoryView === 'story'
    return state.spotlight
  }
  // Neither does a lens: it reads the drawing.
  const lens = lensOnStage().lit
  if (lens) return lens
  if (!state.run) return null
  if (state.motion !== 'beats') return lightWanted() === ROOM_ON && workShows() ? WORK_WANTED : null
  // Build turns the light of a step off ("the person is still building") and Story's own switch may be off: in
  // front of a room the spotlight decides, and neither of them is written to.
  if (!state.lightBeats && lightWanted() !== ROOM_ON) return null
  const beat = runInternals.beats()[head.beat]
  // A beat names shapes of its own diagram: it lights nothing while another diagram is on the stage.
  if (!beat || beat.scope !== runInternals.pictureScope(stageScope())) return null
  wantedForStep = true
  return beat
}

let beside = NOTHING_BESIDE
/** What `beside` was read for, compared by identity: the beats, the step in hand, and what the stage draws. */
let besideOf: { beats: unknown; beat: number; scope: unknown; nodes: unknown; layers: unknown; shown: unknown } | null = null

/**
 * What the lights of steps change of the light of a step, in the diagram on the stage.
 *
 * `stubs`: the connectors that steps light beside the work and that the stage draws as a stub: one end stands
 * where it is not drawn (a hidden layer, a part that has not come yet). They are left out of the lit set: a
 * connector that steps light is lit only where it is drawn whole (`lightsDrawn`, which the camera of a step
 * shares through `shapesHeld`). Of the steps up to the one in hand; a connector that the work of one of them
 * travels is of the work, and is lit as the work is.
 *
 * `glows`: the connectors that the step in hand lights beside the work, of those drawn whole: they are marked
 * (`markIn`). Of that step alone: a connector of an earlier step that the route so far keeps lit is not marked.
 *
 * The same object for as long as it holds the same connectors, so nothing eases anew for an edit that changes
 * none of them.
 */
function besideWanted(): Beside {
  const state = useRun.getState()
  if (!wantedForStep || !state.run || state.motion !== 'beats') return NOTHING_BESIDE
  const beats = runInternals.beats()
  const scope = runInternals.pictureScope(stageScope())
  const { doc } = useDoc.getState()
  const shown = useUI.getState().shownNodeIds
  if (besideOf && besideOf.beats === beats && besideOf.beat === head.beat && besideOf.scope === scope && besideOf.nodes === doc.nodes && besideOf.layers === doc.layers && besideOf.shown === shown) return beside
  besideOf = { beats, beat: head.beat, scope, nodes: doc.nodes, layers: doc.layers, shown }
  const told = beats.slice(0, head.beat + 1).filter((beat) => beat.scope === scope)
  let drawn: ReadonlySet<ID> | undefined
  const isDrawn = (id: ID): boolean => (drawn ??= shapesShownIn(doc, shown)).has(id)
  const cut = new Set<ID>()
  for (const beat of told) {
    if (!beat.lights) continue
    const whole = new Set(lightsDrawn(beat, isDrawn))
    for (const id of beat.lights.edges) if (!whole.has(id)) cut.add(id)
  }
  if (cut.size > 0) for (const beat of told) for (const id of workOf(beat).edges) cut.delete(id)
  const inHand = beats[head.beat]
  const stubs = [...cut]
  const glows = inHand && inHand.scope === scope ? lightsDrawn(inHand, isDrawn) : []
  if (!sameIds(stubs, beside.stubs) || !sameIds(glows, beside.glows)) beside = stubs.length + glows.length === 0 ? NOTHING_BESIDE : { stubs, glows }
  return beside
}

/**
 * True while the diagram on the stage is there by the story's own doing: the stage is on its way to the diagram of
 * the step in hand (`followBeat` of ./runStore.ts opens it), or stands on it. False where a person took the stage
 * elsewhere (into a shape's diagram by its chip, or out of the step's own), with no step in hand, and for a run of
 * the open diagram alone, which moves no stage. Whoever presents tells by it which diagram a person went into, to
 * leave it before a step back (src/commands/slides.ts).
 */
export function storyHoldsStage(): boolean {
  if (runInternals.isTravelling()) return true
  const { run, motion } = useRun.getState()
  const beat = run && motion === 'beats' ? runInternals.beats()[head.beat] : undefined
  const onStage = stageScope()
  const ofWholeDocument = runInternals.pictureScope(onStage) === onStage
  return beat !== undefined && ofWholeDocument && beat.scope === onStage
}

/** How many documents have come onto the stage, as last seen. */
let dropsSeen = 0

/** The lit set of what should be lit, without the stubs of what steps light, and with the connectors of it that glow. */
function litOf(wanted: { nodes: readonly ID[]; edges: readonly ID[] } | null, { stubs, glows }: Beside): Lit | null {
  if (!wanted) return null
  if (wanted === WORK_WANTED) return AT_WORK
  const edges = new Set(wanted.edges)
  for (const id of stubs) edges.delete(id)
  return { nodes: new Set(wanted.nodes), edges, glows: new Set(glows) }
}

/** Starts easing towards what should be lit now, in the light of now, from wherever the last change had come to. */
function syncLit(): void {
  const wanted = litWanted()
  const besideNow = besideWanted()
  const light = lightWanted()
  const drops = runInternals.drops()
  if (drops !== dropsSeen) {
    // Another document: what was lit belonged to the one before, so nothing eases from it.
    dropsSeen = drops
    litSource = wanted
    litBeside = besideNow
    lighting = { lit: litOf(wanted, besideNow), light }
    litFrom = AS_USUAL
    litProgress = 1
    litDepth = 0
    litForCard = wantedForCard
    easeOfCard = false
    easeOfLight = false
    return
  }
  // With nothing lit, before and after, a level of the step back says nothing: another one is taken with no ease
  // (a drawing that comes onto the stage, a background that is changed: the stage rests as it did).
  if (wanted === litSource && lighting.lit === null && litProgress >= 1 && isUsual(light) && isUsual(lighting.light)) lighting = { lit: null, light }
  if (wanted !== litSource || besideNow !== litBeside || light !== lighting.light) {
    const before = lighting
    const from = litFrom
    const progress = litProgress
    if (progress >= 1 || litDepth >= 3) {
      litFrom = (read, id, edge) => read(before, id, edge)
      litDepth = 0
    } else {
      litFrom = (read, id, edge) => {
        const start = from(read, id, edge)
        return start + (read(before, id, edge) - start) * eased(progress)
      }
      litDepth++
    }
    // The same set in another light keeps its set: nothing is made again for a switch that is turned.
    lighting = { lit: wanted === litSource && besideNow === litBeside ? before.lit : litOf(wanted, besideNow), light }
    litSource = wanted
    litBeside = besideNow
    litProgress = 0
    easeOfCard = litForCard || wantedForCard
    litForCard = wantedForCard
    easeOfLight = light !== before.light || (progress < 1 && easeOfLight)
  }
  // While a picture is taken, what a card had lit is given back at once, and so is the
  // light of a room: a still is drawn with no time going by, so an ease would never end, and the picture would
  // keep the drawing stepped back for a card, or marked for a room, that is not in it.
  if (litProgress < 1 && (easeOfCard || easeOfLight) && useUI.getState().exporting) litProgress = 1
}

/* ------------------------------------------------------------------ the clock */

/**
 * Moves the playhead by one frame. Call it from one `useFrame` with that frame's delta, and nowhere else.
 *
 * `exact` says the delta is exactly the time to advance (an exporter's fixed steps). Otherwise the first frame
 * after the scene sat idle counts as one ordinary frame: the canvas renders on demand, so that frame's delta is
 * all the time nothing was drawn.
 */
export function advancePlayback(delta: number, exact = false): void {
  if (useUI.getState().appMode !== 'factory') {
    wasAnimating = false
    return
  }
  let dt = Number.isFinite(delta) ? Math.max(0, Math.min(delta, MAX_FRAME_DELTA)) : 0
  if (!exact && !wasAnimating) dt = Math.min(dt, NOMINAL_FRAME)
  runInternals.workAhead(exact)

  const state = useRun.getState()
  let moved = false
  let ended = false
  const beatBefore = head.beat
  if (state.run && dt > 0) {
    if (state.motion === 'time') {
      if (state.playing && runInternals.reducedMotion()) {
        // With less motion asked for nothing plays by itself in time, however it came to be playing (4.3).
        ended = true
      } else if (state.playing) {
        const limit = runInternals.limit()
        const next = clampToBreak(head.time, Math.min(limit, head.time + dt * runInternals.pace() * state.speed))
        if (next !== head.time) {
          head.time = next
          head.beat = runInternals.beatAt(next)
          moved = true
        }
        // The end of what is worked out so far is not the end of the run: the playhead waits there for more.
        ended = next >= limit && !runInternals.isWorking()
      }
    } else {
      const beats = runInternals.beats()
      const still = runInternals.reducedMotion()
      let left = dt
      // A frame may finish a glide and begin the rest, or end the rest and begin the next glide.
      // While the stage is on its way into or out of a shape for this beat, the beat waits for it (I5).
      if (runInternals.isTravelling()) left = 0
      for (let guard = 0; left > 0 && guard < 8; guard++) {
        if (head.progress < 1) {
          const need = ((1 - head.progress) * BEAT_SECONDS) / state.speed
          if (left < need) {
            head.progress += (left * state.speed) / BEAT_SECONDS
            left = 0
          } else {
            head.progress = 1
            head.rested = 0
            restedHere = { beat: head.beat, rested: 0 }
            left -= need
          }
          moved = true
        } else if (state.playing && stopsAtBeat(head.beat)) {
          // The work of this step has arrived at a breakpoint: the telling stops here, before its rest (breakStop.ts).
          left = 0
        } else if (state.playing) {
          // The rest lasts as long as the caption on the stage takes to read (asked each frame: a view sets the
          // caption of a beat when the beat comes).
          const need = restOf(useRun.getState().caption, state.speed) - head.rested
          if (left < need) {
            head.rested += left
            restedHere = { beat: head.beat, rested: head.rested }
            left = 0
          } else if (head.beat < beats.length - 1) {
            left -= Math.max(0, need)
            head.beat += 1
            head.time = beats[head.beat].start
            head.progress = still ? 1 : 0
            head.rested = 0
            moved = true
          } else {
            // The last beat so far is not the last while the run is still being worked out: the playhead waits.
            ended = !runInternals.isWorking()
            left = 0
          }
        } else {
          left = 0
        }
      }
    }
  }
  // Work that arrived at a breakpoint stops the clock as the end of a run does: the third reason (breakStop.ts).
  if (tookBreak()) ended = true
  if (ended && state.playing) useRun.setState({ playing: false })

  watch += dt
  // A sign's beat and a tie's dashes go by the watching done while the scenario plays: a rest in steps included.
  const beating = state.playing && state.run !== null && dt > 0
  if (beating) played += dt
  syncLit()
  const easing = litProgress < 1
  // With less motion asked for nothing eases: what is lit changes in one frame, as a step is shown at its end (4.3).
  if (easing) litProgress = runInternals.reducedMotion() ? 1 : Math.min(1, litProgress + dt / LIT_SECONDS)
  const fading = watch - lastStrike < GLOW_SECONDS
  if (moved) clockMoves++
  if (moved || easing || fading || wasFading || (beating && signsMove)) ticks++
  wasFading = fading
  runInternals.publish(dt, ended || head.beat !== beatBefore)
  wasAnimating = playbackIsAnimating()
}

/**
 * Seconds of watching the playback rests on the step in hand: the caption's (`beatRest`),
 * and one term more (ai-factory-toc.md, T2.6 and the lead's R9): in Build, where no caption is on the stage, a
 * step at which the lead stands still rests for two beats of the sign at least, so that the sign is seen to
 * beat. Story's rest is its caption's and does not change. A rest that somebody called over (Play: the first
 * step leaves at once) is not made longer: only one this clock has counted itself.
 */
function restOf(caption: Parameters<typeof beatRest>[0], speed: number): number {
  const rest = beatRest(caption, speed)
  if ((caption?.text.trim() ?? '') !== '') return rest
  const counted = restedHere !== null && restedHere.beat === head.beat && restedHere.rested === head.rested
  if (!counted && head.rested >= rest) return rest
  const ui = useUI.getState()
  if (ui.factoryView !== 'build' || !ui.waits || !standsStill()) return rest
  return Math.max(rest, 2 * SIGN_BEAT)
}

/** True while the scene must keep rendering for the run: it plays, a step is gliding, a pulse is fading. */
export function playbackIsAnimating(): boolean {
  if (useUI.getState().appMode !== 'factory') return false
  if (runInternals.hasSlices()) return true
  const state = useRun.getState()
  if (!state.run) {
    // With no run on the stage two things can be on their way: what is lit easing in or out (a view's spotlight,
    // a lens), and the pulse and the glow of a live event fading (`liveStir`).
    syncLit()
    return litProgress < 1 || watch - lastStrike < GLOW_SECONDS
  }
  if (runIsMoving()) return true
  syncLit()
  return litProgress < 1 || watch - lastStrike < GLOW_SECONDS
}

/** True while the run itself moves: it plays, or a step of it glides. What is lit easing and a live event's glow fading are not the run moving. */
export function runIsMoving(): boolean {
  if (useUI.getState().appMode !== 'factory') return false
  const state = useRun.getState()
  if (!state.run) return false
  return state.playing || (state.motion === 'beats' && head.progress < 1 && !runInternals.isTravelling())
}

/** A number that changes whenever the picture may have: skip rebuilding buffers on frames drawn for another reason. */
export function pictureRevision(): number {
  const revision = runInternals.revision()
  if (revision !== seenRevision || ticks !== 0) {
    seenRevision = revision
    ticks = 0
    pictureCount++
  }
  return pictureCount
}

/* ------------------------------------------------ parts that arrive with a step */

/**
 * The shapes of the open diagram that are on the stage at a beat of a story that builds the factory up part by
 * part (docs/design/ai-factory-spec.md, 6.6; `ScenarioStep.shows`). Null when no step of the scenario has
 * `shows`, and before the first step: the title shows the finished factory, then it is built. Otherwise every
 * shape of the open diagram except those named by a step that is told in a later beat (`Beat.steps`): a shape
 * comes onto the stage with the first step that names it and stays. A step no beat tells holds nothing back,
 * and brings nothing: a shape only such steps name is on the stage throughout.
 */
export function shownAt(scenario: Scenario, beats: readonly Beat[], beat: number): ID[] | null {
  const steps = Array.isArray(scenario.steps) ? scenario.steps : []
  if (!Number.isFinite(beat) || beat < 0 || !steps.some((step) => Array.isArray(step.shows) && step.shows.length > 0)) return null
  const { doc } = useDoc.getState()
  const open = doc.openDiagramId ?? null
  /** The beat each step is first told in. */
  const toldIn = new Map<ID, number>()
  for (let index = 0; index < beats.length; index++) {
    const told = beats[index].steps.length > 0 ? beats[index].steps : beats[index].step === undefined ? [] : [beats[index].step as ID]
    for (const id of told) if (!toldIn.has(id)) toldIn.set(id, index)
  }
  const here = new Set<ID>()
  const later = new Set<ID>()
  for (const step of steps) {
    if (!Array.isArray(step.shows)) continue
    const told = toldIn.get(step.id)
    // A step no beat tells (the run never came to it) neither holds a shape back nor brings one.
    if (told === undefined) continue
    const into = told > beat ? later : here
    for (const ref of step.shows) if ((ref.diagram ?? null) === open) into.add(ref.node)
  }
  return Object.keys(doc.nodes).filter((id) => !later.has(id) || here.has(id))
}

/* ----------------------------------------------------- for the stage contract */

/** What stage.ts needs of the clock's insides. Not for views. */
export const playbackInternals = {
  /** Seconds of watching so far. */
  watch: (): number => watch,
  /** A count of the frames in which the clock itself moved the playhead. */
  clockMoves: (): number => clockMoves,
  /** Work reached this shape, or a visit ended there: its pulse starts over. */
  strikeNode: (id: ID): void => {
    nodeStruck.set(id, watch)
    lastStrike = watch
  },
  /** Something travelled this connector: its glow starts over. */
  strikeEdge: (id: ID): void => {
    edgeStruck.set(id, watch)
    lastStrike = watch
  },
  /** True while a pulse or a glow is still fading: the scene is drawing, and each of its frames is a new picture. */
  isFading: (): boolean => watch - lastStrike < GLOW_SECONDS,
  pulse: (nodeId: ID): number => fade(nodeStruck.get(nodeId), PULSE_SECONDS),
  glow: (edgeId: ID): number => fade(edgeStruck.get(edgeId), GLOW_SECONDS),
  /**
   * 1 = drawn as usual; the drawing's level (./dim.ts) = stepped back because something else is lit (the most in
   * front of a room with the spotlight on, where what is lit is marked); in between while it eases, and for a
   * shape or a connector whose work is ending where the work of a run that goes in time decides.
   */
  emphasis: (id: ID, edge: boolean): number => {
    syncLit()
    return readNow(emphasisIn, id, edge)
  },
  /**
   * 0 = not marked; 1 = of the lit set while someone presents with the spotlight on,
   * and, with or without a room, a connector that the step in hand lights beside the work: the scene marks it
   * (a ring round a shape, a connector that glows in the ring's colour); in between while it eases, so the mark
   * comes as the rest goes. A capture, whose frames may stand still, shows the mark whole from its first frame.
   */
  lit: (id: ID, edge: boolean): number => {
    syncLit()
    return useUI.getState().exporting ? markIn(lighting, id, edge) : readNow(markIn, id, edge)
  },
  /** What the lens of the open view puts on the stage: its reading, and the colour of each shape's and connector's group. */
  lens: lensOnStage,
  /** Seconds of watching while the scenario played: the clock of a sign's beat and of a tie's dashes. */
  played: (): number => played,
  /** Seconds of watching one beat of the sign that beats lasts. */
  signBeat: SIGN_BEAT,
  /** The stage says whether a sign beats or a tie's dashes travel: while the scenario plays each frame is then a new picture. */
  signsMove: (move: boolean): void => {
    signsMove = move
  },
  /** The stage hands in two readings of what work waits for: whether work stands still at the step in hand, and the chain of the card that shows. */
  readWaits: (still: () => boolean, chain: () => { nodes: readonly ID[]; edges: readonly ID[] } | null): void => {
    standsStill = still
    chainOfCard = chain
  },
  /** The stage hands in two readings of the work in its picture: how far a shape or a connector is at work, 0 to 1, and whether any shape is shown at work. */
  readWork: (share: (id: ID, edge: boolean) => number, shows: () => boolean): void => {
    workOn = share
    workShows = shows
  },
  /** Another run, or none: what was fading belonged to the one before. */
  forget: (): void => {
    nodeStruck.clear()
    edgeStruck.clear()
    lastStrike = Number.NEGATIVE_INFINITY
  },
}

// Pulses belong to the run they were seen in: another document, or no run, leaves none behind.
useRun.subscribe((state, prev) => {
  if (state.run === null && prev.run !== null) playbackInternals.forget()
})

// The spotlight is turned while the stage may be at rest (from the list of commands): the scene is asked for one
// frame, and the ease that begins in it asks for the rest.
useUI.subscribe((state, prev) => {
  if (state.roomLight !== prev.roomLight) runInternals.touch()
})

/* --------------------------------------------------- who holds the shown set */

/** The capture that is going on has played in steps: it tells the story until it ends. */
let capturePlays = false

/**
 * True while the stage is telling (6.6): the view is Story, or someone is presenting (from any view), or a
 * capture plays in steps. Only then do a story's parts arrive with their steps; in Build, Simulate and Observe
 * the stage is whole.
 *
 * A capture plays in steps from the frame its playback is set going in steps (a clip) until the capture ends:
 * the last step rests in the clip after the playback has stopped by itself. A single picture plays nothing: taken
 * in Build, Simulate or Observe it shows what the stage shows there, the whole factory. (A story's slides and its
 * clip are captured with Story open, and tell for that.)
 */
function isTelling(): boolean {
  const ui = useUI.getState()
  if (!ui.exporting) capturePlays = false
  if (ui.appMode !== 'factory') return false
  if (ui.factoryView === 'story' || ui.presenting) return true
  if (!ui.exporting) return false
  const run = useRun.getState()
  if (run.motion === 'beats' && run.playing) capturePlays = true
  return capturePlays
}

/** What the story's set was last worked out for; null while the stage is not telling. */
let toldFor: { scenario: Scenario; beats: readonly Beat[]; beat: number; diagram: ID | null; nodes: unknown } | null = null

function sameIds(a: readonly ID[] | null, b: readonly ID[]): boolean {
  if (!a || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

/**
 * Keeps "show only" in step with the story (6.6). While the stage is telling, at every change of beat, of the
 * run's beats and of the scenario in hand, the shapes `shownAt` gives are the ones on the stage, held by the
 * story (`shownBy: 'story'`); when it gives null, or no shape at all, everything is shown again. When the
 * stage stops telling, the story gives the set back the same way. A person's own set is left alone, and "Show
 * everything" under a story's set lasts until the next beat.
 *
 * The looks of the steps go with it (`ScenarioStep.looks`): while the stage is telling, the shapes wear what
 * `looksAt` gives for the beat, and nothing once it stops.
 */
function syncShown(): void {
  const ui = useUI.getState()
  if (!isTelling()) {
    if (toldFor === null) return
    toldFor = null
    wearOnStage(NOTHING_WORN)
    if (ui.shownBy === 'story') ui.showOnly(null)
    return
  }
  const { doc } = useDoc.getState()
  const scenario = openScenario()
  const beats = runInternals.beats()
  const { beat } = useRun.getState()
  const diagram = doc.openDiagramId ?? null
  const moved = !toldFor || toldFor.scenario !== scenario || toldFor.beats !== beats || toldFor.beat !== beat || toldFor.diagram !== diagram
  // What the shapes wear goes by the same beat, and is asked here so that the stage tells both or neither.
  if (moved) wearOnStage(looksAt(scenario, beats, beat, diagram))
  // Between two beats only the story's own set is kept up: a shape that was added or deleted joins or leaves it.
  if (!moved && (ui.shownBy !== 'story' || toldFor?.nodes === doc.nodes)) return
  toldFor = { scenario, beats, beat, diagram, nodes: doc.nodes }
  if (ui.shownBy === 'person') return
  const ids = shownAt(scenario, beats, beat)
  // A step that would leave no shape on the stage (it comes before every part the story brings) shows everything,
  // as the title does, held by nobody (an empty "show only" is everything in the store too).
  if (ids === null || ids.length === 0) {
    if (ui.shownBy === 'story') ui.showOnly(null)
  } else if (ui.shownBy !== 'story' || !sameIds(ui.shownNodeIds, ids)) {
    ui.showOnly(ids, 'story')
  }
}

useRun.subscribe(syncShown)
useUI.subscribe(syncShown)
useDoc.subscribe(syncShown)
syncShown()
