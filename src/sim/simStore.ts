import { create } from 'zustand'
import { shortcutLabel } from '../commands/registry'
import { pauseFlowAtBreak } from '../factory/breakStop'
import { useRun } from '../factory/runStore'
import { NOTHING_TO_PLAY } from '../factory/words/nothingPlays'
import type { ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { flowReadout } from './bar/readout'
import type { FlowSnapshot, FlowStats } from './engine'
import { shapesNamed } from './flowEvents'
import { flowLines } from './flowLines'
import type { FlowLine } from './flowLines'
import { sourcesNamed } from './flowNamed'
import type { SourcesNamed } from './flowNamed'
import { layHandle } from './handle'
import { playRefused, useLoopsAlone, whyNoLoopTravels } from './loopsPlay'
import { flowsWouldPlay } from './playsAlone'
import { runHoldsStage } from './runHoldsStage'
import type { NoLoopTravels } from './loopsPlay'
import { showAll, showExactly } from './shownAlone'
import {
  connectLiveFeed,
  DEFAULT_FEED_URL,
  disconnectLiveFeed,
  emitFlowEvent,
  emitFlowEvents,
  normalizeFeedUrl,
  packetLimitReached,
  publishFeedCounters,
  useLiveFeed,
} from './liveFeed'
import type { FlowEvent } from './liveFeed'
import {
  basicIsAway,
  flowEngine,
  forgetParkedRuns,
  restoreFlowRun,
  switchFlowDiagram,
  syncFlowTopology,
  wakeScene,
} from './runtime'
import type { FlowTopology } from './topology'

/**
 * Transport state of the data-flow simulation, and the glue between the engine, the document and the scene.
 *
 * - `useSim`: what the interface shows and drives (play / pause / stop / burst, the stats readout).
 * - `advanceFlow(delta)`: the only place simulated time moves forward, called by the scene from `useFrame`.
 * - `prerollFlow(seconds)`: fast-forward without rendering, for exporters.
 * - `window.superglass.flow`: the same controls for scripts, plus the live feed.
 *
 * The data flow belongs to the Basic interface. While the AI factory interface is up it stands down: the scene
 * mounts nothing of it (so nothing calls `advanceFlow`), and the run is kept as it was paused when Basic was
 * left (see "following the interface" below). The live feed is the one thing that goes on there: an event
 * lights the drawing in place of sending packets (./liveFeed.ts), and the feed can be turned on and off.
 */

export { flowEngine, syncFlowTopology } from './runtime'
export { connectLiveFeed, disconnectLiveFeed, emitFlowEvent, emitFlowEvents, useLiveFeed } from './liveFeed'
export type { FeedState, FlowEvent, LiveFeedStatus } from './liveFeed'
export type { FlowSnapshot } from './engine'

export interface SimStats extends FlowStats {
  /** Packets advancing right now: every packet while playing, only the free ones (live events) while paused. */
  moving: number
  /**
   * Packets that are where the stage draws no flow: on a connector or in a shape on a layer that is out of focus
   * or not revealed yet. The scene counts them as it draws (`reportUnseenPackets`).
   */
  unseen: number
  /**
   * Packets on connectors that the stage leaves out because their colour is not one of those shown alone
   * (./shownAlone.ts). The scene counts them as it draws (`reportPacketsNotShown`). Absent while there is none.
   */
  notShown?: number
  /**
   * The diagram's packet limit is holding traffic back: as many packets are alive as it allows, or it turned
   * some away a moment ago (see `limitHolds`: the remark holds steady rather than blink with every delivery).
   */
  atLimit: boolean
}

export interface SimState {
  playing: boolean
  /** A snapshot of the engine's counters, refreshed about four times a second while anything moves. */
  stats: SimStats
  /** Whether the live feed popover of the flow bar is open (the `flow.liveFeed` command toggles it). */
  liveFeedOpen: boolean
  play: () => void
  pause: () => void
  toggle: () => void
  /** Pauses, removes every packet and resets the counters. */
  stop: () => void
  /**
   * Emits one packet right now from each of the given nodes, or from each source when none are given
   * (or when none of the given ones has a connector to send along).
   */
  burst: (nodeIds?: readonly ID[]) => void
  setLiveFeedOpen: (open: boolean) => void
  /**
   * What the `flow.liveFeed` command runs. In Basic it opens or closes the popover. While the data flow stands
   * down there is no flow bar to hang one from, so it turns the connection itself on or off and says so.
   */
  toggleLiveFeed: () => void
}

/** Longest stretch of time one frame may add, so a stalled tab does not fast-forward the diagram. */
const MAX_FRAME_DELTA = 0.1
/** What a frame is assumed to last when its reported delta cannot be trusted (see `advanceFlow`). */
const NOMINAL_FRAME = 1 / 60
/** Seconds between refreshes of `useSim.stats`. */
const STATS_INTERVAL = 0.25
/** `prerollFlow` steps at this many steps a second. */
const PREROLL_RATE = 30
const MAX_PREROLL_SECONDS = 600

/** How many packets were where the scene draws no flow, the last time it drew the flow. */
let unseen = 0
/** How many packets the scene left out for their colour, the last time it drew the flow. */
let notShown = 0

/**
 * How long the readout goes on saying that the limit holds traffic back after it last did, in seconds of
 * watching the flow move: the time the diagram's sources take to send this many packets between them at the
 * speed in use, within the two bounds.
 */
const LIMIT_HOLD_PACKETS = 4
const MIN_LIMIT_HOLD = 3
const MAX_LIMIT_HOLD = 15

/**
 * Seconds the flow has been watched moving (playing, or live events on their way), whatever its speed: the
 * clock that remark goes by.
 */
let watched = 0

/** What the limit was seen to do so far: where the run stood at the last look, and when the limit last held. */
const limit = { refused: 0, time: 0, maxPackets: -1, heldAt: Number.NEGATIVE_INFINITY }

function limitHold(topology: FlowTopology): number {
  let rate = 0
  for (const id of topology.sources) rate += topology.nodes.get(id)?.rate ?? 0
  const pace = rate * topology.speed
  return pace > 0 ? Math.min(MAX_LIMIT_HOLD, Math.max(MIN_LIMIT_HOLD, LIMIT_HOLD_PACKETS / pace)) : MIN_LIMIT_HOLD
}

/** The limit's past says nothing about the run on the stage now: it is judged afresh from here on. */
function forgetLimit(): void {
  const { refused, time } = flowEngine.stats
  limit.refused = refused
  limit.time = time
  limit.heldAt = Number.NEGATIVE_INFINITY
}

/**
 * Whether the packet limit is holding traffic back. It is while the diagram is full, and for a few seconds after
 * it last was or last turned a packet away: every delivery makes room for a moment, until the next source or
 * live event fills it, and a remark that came and went with each of them would blink (and make the readout jump
 * in width) four times a second. Paused with nothing on its way, only what is true right now counts: no time
 * passes in which it could change.
 */
function limitHolds(playing: boolean, stats: FlowStats): boolean {
  const topology = flowEngine.topology
  // The run started over or another one was put back (its clock or its count went back), or the limit itself
  // was changed: what happened under the old one does not carry over.
  const startedOver =
    stats.time < limit.time || stats.refused < limit.refused || topology.maxPackets !== limit.maxPackets
  if (startedOver) limit.heldAt = Number.NEGATIVE_INFINITY
  const full = stats.emitted > 0 && stats.inFlight >= topology.maxPackets
  if (full || (!startedOver && stats.refused > limit.refused)) limit.heldAt = watched
  limit.refused = stats.refused
  limit.time = stats.time
  limit.maxPackets = topology.maxPackets
  // Live events travel while the flow is paused, and a feed can keep a paused diagram at its limit.
  const moving = playing || stats.free > 0
  return full || (moving && stats.emitted > 0 && watched - limit.heldAt < limitHold(topology))
}

function readStats(playing: boolean): SimStats {
  const stats = flowEngine.stats
  const leftOut = Math.min(notShown, stats.inFlight)
  return {
    ...stats,
    ...(leftOut > 0 && { notShown: leftOut }),
    moving: playing ? stats.inFlight : stats.free,
    // Never more than are alive: the scene counted at its last frame, and packets may have gone since.
    unseen: Math.min(unseen, stats.inFlight),
    atLimit: limitHolds(playing, stats),
  }
}

/** Says something to the user once: the same words are not stacked on a toast that is still up. */
function say(message: string): void {
  const ui = useUI.getState()
  if (!ui.toasts.some((toast) => toast.message === message)) ui.toast(message)
}

/** Why Play would show nothing, as a sentence for the user; null when there is something to animate. */
function nothingToPlay(): string | null {
  const topology = syncFlowTopology()
  if (topology.sources.length > 0 || flowEngine.inFlight > 0) return null
  if (topology.edges.size > 0) {
    return 'Nothing is sending data. Set the flow role of a shape to Source and give it a rate above zero.'
  }
  if (Object.keys(useDoc.getState().doc.edges).length > 0) {
    if (useUI.getState().shownNodeIds !== null) {
      return 'No connector on the stage can carry data. Show everything, or show the shapes at both ends of one.'
    }
    return 'No connector can carry data right now. Show its layer, or turn data flow on for it.'
  }
  return NO_CONNECTORS
}

/** What `nothingToPlay` says of a drawing with no connector at all. */
const NO_CONNECTORS = 'Connect some shapes first: data flows along connectors.'

/** Why Play would start nothing, in the sentence that it says then; null where it plays. */
export function whyNoPlay(): string | null {
  const problem = nothingToPlay()
  // With no connector at all the sentence names both ways to something that plays; else it is the data flow's own.
  return problem && playRefused(problem === NO_CONNECTORS ? NOTHING_TO_PLAY : problem)
}

export const useSim = create<SimState>()((set, get) => ({
  playing: false,
  stats: readStats(false),
  liveFeedOpen: false,

  play: () => {
    if (get().playing) return
    const refused = whyNoPlay()
    if (refused) {
      say(refused)
      return
    }
    // Starting from scratch always starts from the same state, however the diagram was edited before:
    // that is what makes two runs (and an exported video) of the same diagram identical.
    if (flowEngine.pristine) flowEngine.reset()
    set({ playing: true, stats: readStats(true) })
    wakeScene()
  },

  pause: () => {
    if (!get().playing) return
    // The engine simply stops being stepped: the traffic holds still where it is. Live events are the one
    // thing a pause does not hold: they report something real, so they finish their trip (see `advanceFlow`).
    set({ playing: false, stats: readStats(false) })
    wakeScene()
  },

  toggle: () => (get().playing ? get().pause() : get().play()),

  stop: () => {
    // Flows that play alone in AI factory are no run of Basic's: they end, and Basic's own run stays as it is kept.
    if (useLoopsAlone.getState().flows) {
      endPlayingAlone()
      return
    }
    syncFlowTopology()
    flowEngine.reset()
    // Stop means stop: the runs set aside for this document's other diagrams are not kept either.
    forgetParkedRuns()
    forgetLimit()
    // Which colours were shown alone was a look at this run: the next one shows every colour.
    showAll()
    set({ playing: false, stats: readStats(false) })
    wakeScene()
  },

  burst: (nodeIds) => {
    const topology = syncFlowTopology()
    // While playing, a burst joins the traffic (and is held by a pause like the rest of it). While paused it
    // has to travel on its own, or pressing the button would show nothing.
    const how = { free: !get().playing }
    const refused = flowEngine.stats.refused
    let sent = 0
    for (const id of nodeIds ?? []) sent += flowEngine.inject(id, 1, how)
    if (sent === 0) {
      // No shapes given, or none of them has anywhere to send to (a sink was selected, say): a burst should
      // still show the diagram at work, so it comes from every source instead. A source whose rate is zero
      // counts too: this is a manual send.
      for (const node of topology.nodes.values()) {
        if (node.role === 'source' && node.out.length > 0) sent += flowEngine.inject(node.id, 1, how)
      }
    }
    if (sent === 0) {
      if (flowEngine.stats.refused > refused) {
        // There was something to send from, and the packet limit held it back like the rest of the traffic:
        // that is the reason to give, not that nothing is sending.
        say(packetLimitReached(topology.maxPackets))
      } else {
        const fallback = 'Nothing is sending data. Set the flow role of a shape to Source, or select one to send from.'
        say(nothingToPlay() ?? fallback)
      }
    }
    set({ stats: readStats(get().playing) })
    wakeScene()
  },

  setLiveFeedOpen: (open) => {
    if (get().liveFeedOpen !== open) set({ liveFeedOpen: open })
  },

  toggleLiveFeed: () => {
    if (basicIsAway()) turnLiveFeedOver()
    else set({ liveFeedOpen: !get().liveFeedOpen })
  },
}))

/* ------------------------------------------------- the live feed with no flow bar */

/** An address as a sentence has it: without the slash a bare host is given when it is made usable. */
function spokenAddress(url: string): string {
  return /^wss?:\/\/[^/]+\/$/i.test(url) ? url.slice(0, -1) : url
}

/** What is said when the feed is turned on where it has no popover: where it listens, and where to change that. */
export function liveFeedOnWords(url: string): string {
  const chord = shortcutLabel('factory.interface.basic')
  return `Live feed on, at ${spokenAddress(url)}. Choose another address in Basic${chord ? ` (${chord})` : ''}.`
}

export const LIVE_FEED_OFF = 'Live feed off.'

/**
 * What is wrong with the connection, as a toast says it: the feed's own sentence (the popover's, in Basic) with
 * the address written the way "Live feed on, at …" wrote it a moment before, so that one address reads as one.
 */
function spokenProblem(problem: string, url: string): string {
  const spoken = spokenAddress(url)
  return spoken === url ? problem : problem.split(url).join(spoken)
}

/** The toasts in which the feed said something where it has no popover, for as long as they are up. */
let feedToasts: number[] = []

/** Says something of the feed in a toast, and notes the toast: it is taken down when it is no longer so. */
function sayOfFeed(message: string): void {
  say(message)
  const up = useUI.getState().toasts
  const id = up.find((toast) => toast.message === message)?.id
  feedToasts = feedToasts.filter((known) => up.some((toast) => toast.id === known))
  if (id !== undefined && !feedToasts.includes(id)) feedToasts.push(id)
}

/**
 * Takes down what the feed said so far, where it is still up. Each run of the command then says its sentence
 * afresh, as the newest on the page, however quickly it is run again: left up, "Live feed on" would stand under
 * a feed that is off (and keep the same words from being said at the next run), and "Trying again" under a feed
 * that has stopped trying.
 */
function takeBackFeedWords(): void {
  const ui = useUI.getState()
  for (const toast of ui.toasts) {
    if (feedToasts.includes(toast.id)) ui.dismissToast(toast.id)
  }
  feedToasts = []
}

/**
 * The live feed while the data flow stands down (docs/design/ai-factory-spec.md, 2.10): the flow bar is not
 * there, so there is no popover to open, and the command turns the connection itself over. Off, it connects to
 * the address this browser used last; on (connecting, open or trying again), it disconnects. Either way it says
 * so and takes down what the feed said before: the last thing said is the state the feed is in. An address is
 * typed in Basic, where the popover is.
 */
function turnLiveFeedOver(): void {
  const on = useLiveFeed.getState().state !== 'off'
  takeBackFeedWords()
  if (on) {
    disconnectLiveFeed()
    sayOfFeed(LIVE_FEED_OFF)
    return
  }
  // What was remembered may be anything a script once left there: fall back on the usual address.
  connectLiveFeed(normalizeFeedUrl(useLiveFeed.getState().url) ?? DEFAULT_FEED_URL)
  const feed = useLiveFeed.getState()
  if (feed.state !== 'off') {
    sayOfFeed(liveFeedOnWords(feed.url))
  } else if (feed.problem !== null) {
    // The browser would not even try: the feed is still off, and the run says why. The listener below has said
    // it already when it is news; in a browser that cannot connect at all it is the same at every run, which
    // is no news to the listener.
    sayOfFeed(spokenProblem(feed.problem, feed.url))
  }
}

// In Basic the popover says what is wrong with the connection. With no flow bar there is none: a toast says it,
// once for each thing that goes wrong, however often the feed tries again.
useLiveFeed.subscribe((state, prev) => {
  if (state.problem === null || state.problem === prev.problem) return
  if (basicIsAway()) sayOfFeed(spokenProblem(state.problem, state.url))
})

/* ------------------------------------------------------------- frame driver */

let sinceStats = 0
let wasAnimating = false

/** The readout of the flow reads the counts of the simulation as they stand now. */
export function publishStats(): void {
  sinceStats = 0
  useSim.setState({ stats: readStats(useSim.getState().playing) })
}

/**
 * The scene reports how many packets are where it draws no flow (a layer out of focus, or not revealed yet):
 * the ones it left undrawn on connectors and the ones dwelling in shapes there, so that a packet counts for as
 * long as it is on such a layer. The readout can then say so instead of counting them as if they could be seen.
 * While playing the number reaches the interface with the next refresh of the stats; while paused nothing
 * else would refresh them, so it is published at once.
 */
export function reportUnseenPackets(count: number): void {
  if (count === unseen) return
  unseen = count
  if (!useSim.getState().playing) publishStats()
}

/** The same for the packets that the scene left out because their colour is not one of those shown alone. */
export function reportPacketsNotShown(count: number): void {
  if (count === notShown) return
  notShown = count
  if (!useSim.getState().playing) publishStats()
}

/**
 * Advances the simulation by one frame. Call it from a `useFrame` callback with that frame's delta, and
 * nowhere else: the exporter steps the scene frame by frame and relies on this being the only clock.
 *
 * `exact` says the delta is exactly the time to advance (the exporter's fixed steps). Otherwise the first frame
 * after the scene sat idle is treated as one ordinary frame: the canvas renders on demand, so that frame's
 * delta is all the time nothing was drawn, and using it would make a fresh packet jump ahead.
 */
export function advanceFlow(delta: number, exact = false): void {
  let dt = Number.isFinite(delta) ? Math.max(0, Math.min(delta, MAX_FRAME_DELTA)) : 0
  if (!exact && !wasAnimating) dt = Math.min(dt, NOMINAL_FRAME)
  const topology = syncFlowTopology()
  if (pressKept && topology.sources.length > 0) sendFlows(topology)
  const { playing } = useSim.getState()
  if (dt > 0) {
    if (playing) flowEngine.step(dt)
    else flowEngine.stepLive(dt)
    if (playing || flowEngine.active) watched += dt
    // Where a packet reached a shape that has a breakpoint in this step, the flow stands there (src/factory/breakStop.ts).
    // Flows that play alone are no run to stop at a shape: their wave ends by itself, or at its bound.
    if (playing && !useLoopsAlone.getState().flows) pauseFlowAtBreak(flowEngine, useSim.getState().pause)
    else if (waveCutAt !== null && (flowEngine.waveOver || watched >= waveCutAt)) flowsLeave()
  }
  const animating = playing || flowEngine.active
  sinceStats += dt
  if (sinceStats >= STATS_INTERVAL || (wasAnimating && !animating)) publishStats()
  wasAnimating = animating
}

/** Runs the simulation forward without rendering, so a capture can start with packets already on the move. */
export function prerollFlow(seconds: number): void {
  if (!Number.isFinite(seconds) || seconds <= 0) return
  syncFlowTopology()
  const steps = Math.round(Math.min(seconds, MAX_PREROLL_SECONDS) * PREROLL_RATE)
  for (let i = 0; i < steps; i++) flowEngine.step(1 / PREROLL_RATE)
  publishStats()
  wakeScene()
}

/* ------------------------------------------------------ setting a run aside */

/**
 * Everything the run is right now (packets, dwells, sources' rhythm, counts, pulses, the clock, the place in
 * the random sequence), to hand back to `restoreFlow` later. Opaque to callers. For whoever has to play the
 * flow on for a while and then leave it as it was found: an exporter recording a clip from a paused run.
 */
export function snapshotFlow(): FlowSnapshot {
  syncFlowTopology()
  return flowEngine.snapshot()
}

/**
 * Puts a snapshot back exactly, refreshes the readout and wakes the scene. `playing` is left as it is. Two
 * restores of the same snapshot are followed by the same run. Should the diagram have been edited since the
 * snapshot, packets on connectors that are gone are dropped.
 */
export function restoreFlow(snapshot: FlowSnapshot): void {
  restoreFlowRun(snapshot)
  forgetLimit()
  publishStats()
  wakeScene()
}

/* ------------------------------------------------------- playing alone, in AI factory */

/** The run that Basic keeps, set aside for as long as the flows play alone in AI factory. */
let basicRun: FlowSnapshot | null = null

/**
 * The seconds of play, whatever the speed, after which a wave that has not ended by itself is ended: a drawing
 * whose longest way takes longer is not shown to its end.
 */
export const WAVE_BOUND_SECONDS = 60

/** Where `watched` stands when the wave that plays is cut; null while no wave plays. */
let waveCutAt: number | null = null

/**
 * True from a press of Play that found a connector still drawing itself in until its dots start: the press is
 * kept. A dot would travel (`flowsWouldPlay`) while the graph of the engine has no shape that sends yet, so the
 * flows count as playing from the press on, and the frame sends them once a shape sends (`advanceFlow`).
 */
let pressKept = false

/**
 * True while the flows that play alone are a wave, which ends by itself, and while a kept press waits to send
 * one; false while none plays, and where they play on and on.
 */
export const waveUnderWay = (): boolean => pressKept || waveCutAt !== null

/** How many clips film the wave now (../export/video.ts): each sends it again before a frame that finds it ended. */
let clipsOfWave = 0

/** True once a person has ended what the clip films (`endClipOfWave`), until that clip is made. */
let clipEnded = false

/** Says that a clip films the wave from here on; what comes back says that this clip is made. */
export function waveFilmedByClip(): () => void {
  clipsOfWave += 1
  return () => {
    clipsOfWave -= 1
    if (clipsOfWave === 0) clipEnded = false
  }
}

/** True while a clip films the wave and no person has ended it. */
export const clipFilmsWave = (): boolean => clipsOfWave > 0 && !clipEnded

/**
 * A person pauses what plays, or takes it back to the start, in mid clip: the clip that films the wave ends with
 * the frame it has, and sends no wave again. True where such a clip was being filmed.
 */
export function endClipOfWave(): boolean {
  if (!clipFilmsWave()) return false
  clipEnded = true
  return true
}

/**
 * True while a clip would send the wave again before its next frame, so that nothing else can pause it: a clip
 * films the wave, the interface is not Basic, no run has the stage (./runHoldsStage.ts), and a shape still sends
 * along a connector that carries data.
 */
export const clipSendsWave = (): boolean => clipFilmsWave() && basicIsAway() && !runHoldsStage() && flowsWouldPlay()

/** Whether a band of a Sankey plays in the graph: its dots say an amount by how many they are. */
const bandPlays = (topology: FlowTopology): boolean => [...topology.edges.values()].some((edge) => edge.band)

/** Sends the dots of the flows that play alone: one wave, or the traffic of a Sankey from scratch. A kept press is answered by it. */
function sendFlows(topology: FlowTopology): void {
  pressKept = false
  if (bandPlays(topology)) flowEngine.reset()
  else {
    flowEngine.startWave()
    waveCutAt = watched + WAVE_BOUND_SECONDS
  }
}

/**
 * Plays what plays in AI factory where no run has the stage (./runHoldsStage.ts): the flows of the drawing and
 * the loops. Null where something plays; else why no loop travels, and nothing plays. The flows are one wave
 * (`FlowEngine.startWave`): a dot from every shape that sends by itself, along every connector that carries data,
 * which ends by itself, and at `WAVE_BOUND_SECONDS` at the latest. A drawing in which a band of a Sankey plays
 * plays as Basic plays it, on and on: one dot a band would say no amount. The run that Basic keeps is set aside first and the dots start from
 * scratch; they play at the speed that the drawing keeps for its data flow, also where less motion is asked, as
 * in Basic. Where the one connector that would carry still draws itself in, the press is kept (`pressKept`):
 * Play is lit at once and the dots start once the connector stands.
 */
export function playAlone(): NoLoopTravels | null {
  const loops = whyNoLoopTravels()
  const topology = syncFlowTopology()
  const stageFree = !runHoldsStage()
  const sends = stageFree && topology.sources.length > 0
  pressKept = stageFree && !sends && flowsWouldPlay()
  const flows = sends || pressKept
  if (!flows && loops !== null) return loops
  if (flows) {
    basicRun = flowEngine.snapshot()
    if (sends) sendFlows(topology)
    forgetLimit()
  }
  useLoopsAlone.setState({ playing: true, flows })
  if (flows) useSim.setState({ playing: true, stats: readStats(true) })
  wakeScene()
  return null
}

/**
 * Ends the flows that play alone: their dots leave, and the run that Basic keeps is in the engine again as it
 * was set aside. `stageStands` false: another diagram or drawing took the stage since, so the run is put back
 * on the graph it was kept on, for whoever follows that change to find it whole.
 */
function putBasicRunBack(stageStands: boolean): void {
  const run = basicRun
  basicRun = null
  waveCutAt = null
  pressKept = false
  useLoopsAlone.setState({ flows: false })
  useSim.setState({ playing: false })
  if (!run) return
  if (stageStands) restoreFlow(run)
  else {
    flowEngine.restore(run)
    publishStats()
  }
}

/** Ends what plays alone in AI factory, the flows and the loops; true where something played until now. */
export function endPlayingAlone(stageStands = true): boolean {
  const { playing, flows } = useLoopsAlone.getState()
  if (flows) putBasicRunBack(stageStands)
  if (playing) {
    useLoopsAlone.setState({ playing: false })
    wakeScene()
  }
  return playing
}

// Whatever pauses the data flow while its flows play alone ends them: the interface that changes, a script.
useSim.subscribe((state, prev) => {
  if (prev.playing && !state.playing && useLoopsAlone.getState().flows) endPlayingAlone()
})

/** The dots that play alone leave; a loop that travels goes on as before, and Play stays lit for it alone. */
function flowsLeave(): void {
  putBasicRunBack(true)
  useLoopsAlone.setState({ playing: whyNoLoopTravels() === null })
}

// The dots leave when a run comes to have the stage (./runHoldsStage.ts). The store writes many times a second
// while a run plays: nothing is asked of its run unless dots play alone.
useRun.subscribe((state, prev) => {
  if (useLoopsAlone.getState().flows && runHoldsStage(state) && !runHoldsStage(prev)) flowsLeave()
})

/* --------------------------------------------------------------------- speed */

/** The speeds the transport offers, slowest first. */
export const FLOW_SPEEDS: readonly number[] = [0.25, 0.5, 1, 2, 4]

/** Sets the global speed multiplier. It is a way of watching, not an edit: it stays out of the undo history. */
export function setFlowSpeed(speed: number): void {
  if (!Number.isFinite(speed) || speed <= 0) return
  useDoc.getState().apply(
    (draft) => {
      draft.settings.sim.speed = speed
    },
    { history: false },
  )
}

/** Moves to the next faster (+1) or slower (-1) of `FLOW_SPEEDS` and returns the speed now in use. */
export function stepFlowSpeed(direction: 1 | -1): number {
  const current = useDoc.getState().doc.settings.sim.speed
  const next =
    direction > 0
      ? FLOW_SPEEDS.find((s) => s > current + 1e-9)
      : [...FLOW_SPEEDS].reverse().find((s) => s < current - 1e-9)
  if (next === undefined) return current
  setFlowSpeed(next)
  return next
}

/* ------------------------------------------------------- following the document */

useDoc.subscribe((state, prev) => {
  if (state.doc === prev.doc) return
  const anotherStage = state.doc.id !== prev.doc.id || (state.doc.openDiagramId ?? null) !== (prev.doc.openDiagramId ?? null)
  // Flows that played alone were of the diagram that left: Basic's run is back first, and is followed as always.
  if (anotherStage && useLoopsAlone.getState().flows) endPlayingAlone(false)
  const { playing } = useSim.getState()
  if (state.doc.id !== prev.doc.id) {
    // Another document altogether: nothing of the old run means anything now.
    forgetParkedRuns()
    showAll()
    if (playing || !flowEngine.pristine) useSim.getState().stop()
    return
  }
  const open = state.doc.openDiagramId ?? null
  const wasOpen = prev.doc.openDiagramId ?? null
  if (open !== wasOpen) {
    // A different diagram of this document took the stage: a shape was exploded, or its diagram closed.
    // The run so far belongs to the diagram that left and waits there for it: its packets, counts and clock
    // are back when that diagram is, paused or playing as the transport is by then. The one that arrived
    // carries on with its own run, or starts clean on a first visit.
    switchFlowDiagram(wasOpen, open)
    forgetLimit()
    publishStats()
    wakeScene()
    return
  }
  if (!playing && flowEngine.inFlight === 0 && !flowEngine.active) return
  // Something is on the connectors, so follow the edit now: packets on a connector that just went away
  // must go with it, and the readout must say so even while paused.
  const before = flowEngine.inFlight
  syncFlowTopology()
  if (flowEngine.inFlight !== before) publishStats()
  wakeScene()
})

// "Show only" takes connectors off the stage and puts them back without touching the document.
useUI.subscribe((state, prev) => {
  if (state.shownNodeIds === prev.shownNodeIds) return
  if (!useSim.getState().playing && flowEngine.inFlight === 0 && !flowEngine.active) return
  syncFlowTopology()
  publishStats()
  wakeScene()
})

/**
 * Ends what plays alone and can play no more on the stage as it is now: the dots where no shape sends along a
 * connector that carries data, the arrowheads where no loop travels. A loop that travels goes on as the dots leave.
 * A kept press stands for as long as a dot would travel once its connector has drawn itself in.
 */
function endWhatPlaysNoMore(): void {
  const { playing, flows } = useLoopsAlone.getState()
  if (!playing || (flows && (pressKept ? flowsWouldPlay() : syncFlowTopology().sources.length > 0))) return
  if (whyNoLoopTravels() !== null) endPlayingAlone()
  else if (flows) putBasicRunBack(true)
}

// A change of the drawing or of the shapes that are shown may take the last thing that played alone. These follow
// the two above, so the engine has followed the change by now.
useDoc.subscribe((state, prev) => {
  if (state.doc !== prev.doc) endWhatPlaysNoMore()
})
useUI.subscribe((state, prev) => {
  if (state.shownNodeIds !== prev.shownNodeIds) endWhatPlaysNoMore()
})

/* ------------------------------------------------------- following the interface */

/**
 * Whenever the interface changes, the data flow is paused where it is and kept whole: packets, dwells, counts,
 * pulses, the clock, and the runs set aside for the document's other diagrams (docs/design/ai-factory-core.md,
 * 1.5). The AI factory interface draws none of it and nothing steps the engine there: a live packet that was on
 * its way, which otherwise finishes its trip through a pause, is held too, and a live event that arrives there
 * puts nothing on the engine (it lights the drawing: ./liveFeed.ts). Back in Basic the flow shows paused,
 * exactly as it was left.
 *
 * The run goes on following the document meanwhile (above): a connector deleted in AI factory takes its
 * packets with it, another diagram on the stage gets its own run, another document drops the run.
 */
useUI.subscribe((state, prev) => {
  if (state.appMode === prev.appMode) return
  const sim = useSim.getState()
  // Nothing refreshes the readout while the flow stands down: it is brought up to the instant the flow stopped at.
  if (sim.playing) sim.pause()
  else publishStats()
  // The list of colours leaves with Basic, and with it what was shown alone.
  showAll()
  // The feed's popover hangs from the flow bar, which leaves with Basic: it does not open by itself on the way back.
  sim.setLiveFeedOpen(false)
  // Whatever moves next moves after a rest, however long the other interface was up (see `advanceFlow`).
  // And from here on the shapes read their pulse from the other interface's source (`nodePulse`), which they do
  // only as they are drawn: one frame redraws them, whatever else of the scene the change mounts or takes away.
  wasAnimating = false
  wakeScene()
})

/* ------------------------------------------------------------- script access */

/** What a script is told when it asks the data flow to move while it stands down. */
export const BASIC_ONLY = 'Data flow is part of the Basic interface. Switch to Basic to use it.'
/** What a script is told when it asks to pause the flows that play as a wave which a clip films and would send again (`clipSendsWave`). */
export const VIDEO_PLAYS_FLOWS = 'A video is being recorded in this tab and plays the flows of this drawing until it is made, so nothing was paused. Send pause again after it.'

/**
 * True when the data flow may be put in motion. While it stands down, says why not instead: a script that
 * started it now would see nothing happen, and find the flow changed behind its back when Basic returns.
 */
function flowIsUp(): boolean {
  if (!basicIsAway()) return true
  say(BASIC_ONLY)
  return false
}

/** What is said of shapes whose data to show alone while the data flow is stopped: its colour legend takes no press then either. */
export const PLAY_FIRST = 'The data flow is stopped, so the data of one shape cannot be shown alone. Play it first, or play it and name the shapes in the same command.'

/** True while the data flow neither plays nor holds anything of a run: its bar has nothing to stop, and the list of colours above it takes no press. */
export function flowAtRest(): boolean {
  const { playing, stats } = useSim.getState()
  return !playing && flowReadout(playing, stats) === null
}

/** Every line that the list of colours has while data flows, for the diagram on the stage: the whole list, whatever a person has folded. */
export function linesWhileFlowing(): FlowLine[] {
  return flowLines(useDoc.getState().doc.nodes, syncFlowTopology(), true, whyNoLoopTravels() === null, true).lines
}

/**
 * The colours to show alone for the sources named (./flowNamed.ts), or the sentence of why none is: a name that
 * is no line, and names while nothing flows. `flowing`: whether data flows at the moment they are shown.
 */
export function sourcesToShow(names: readonly string[], flowing = !flowAtRest()): SourcesNamed {
  const sources = sourcesNamed(linesWhileFlowing(), names)
  return 'colours' in sources && sources.colours.length > 0 && !flowing ? { refused: PLAY_FIRST } : sources
}

/** A burst from shapes a script names by label or id. Says so when none of the names is a shape. */
function burstFrom(names: readonly string[]): void {
  const { doc } = useDoc.getState()
  const ids = names.flatMap((name) => shapesNamed(doc, String(name)).slice(0, 1))
  if (ids.length > 0) useSim.getState().burst(ids)
  else say('No shape has that name, so there was nothing to send from.')
}

/**
 * `window.superglass.flow`: drive the data flow from the console, a test or a page script.
 *
 * It drives the Basic interface's data flow. While the AI factory interface is up, `play`, `burst` and `only` do
 * nothing and say so; `emit` lights what each event names (the shape pulses, the connector glows) and sends no
 * packet; `pause`, `stop`, `connect`, `disconnect` and `status` work as always.
 */
export const flowApi = {
  /**
   * Shows one event, or an array of them. Returns how many could be shown: sent as packets in Basic, lit on the
   * drawing in AI factory. The others are counted in `status().feed.ignored`, and `lastIgnored` says why.
   */
  emit: (events: FlowEvent | readonly FlowEvent[]): number =>
    Array.isArray(events) ? emitFlowEvents(events) : emitFlowEvent(events as FlowEvent) ? 1 : 0,
  play: (): void => {
    if (flowIsUp()) useSim.getState().play()
  },
  pause: (): void => useSim.getState().pause(),
  stop: (): void => useSim.getState().stop(),
  /** One packet from every source, or from the shapes named (by label or id). */
  burst: (names?: readonly string[]): void => {
    if (!flowIsUp()) return
    if (names && names.length > 0) burstFrom(names)
    else useSim.getState().burst()
  },
  /**
   * Shows only the data that these shapes send, each named by its label in the colour legend above the play bar or
   * by its id; an empty list shows every colour again. A name that matches no row of the legend changes nothing and says so.
   */
  only: (names: readonly string[]): void => {
    if (!flowIsUp()) return
    const sources = sourcesToShow(Array.isArray(names) ? names.map(String) : [])
    if ('refused' in sources) say(sources.refused)
    else showExactly(sources.colours)
  },
  connect: (url: string): void => connectLiveFeed(url),
  disconnect: (): void => disconnectLiveFeed(),
  /** Where things stand: whether it is playing, the counters, and the live feed connection. */
  status: () => {
    const { playing } = useSim.getState()
    // The feed's counters reach the interface a few times a second; a script asking now gets them as they are.
    publishFeedCounters()
    return { playing, stats: readStats(playing), feed: useLiveFeed.getState() }
  },
}

export type FlowApi = typeof flowApi

if (typeof window !== 'undefined') layHandle(window as unknown as Record<string, unknown>, { flow: flowApi })
