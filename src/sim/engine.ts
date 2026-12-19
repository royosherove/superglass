import type { Color, ID } from '../model/types'
import { markOnLeaving } from '../workMark/firstMark'
import { EventQueue } from './eventQueue'
import { Pulses } from './pulses'
import type { ColourCounts } from './pulses'
import { RateMeter } from './rateMeter'
import { Rng, weightedIndex } from './rng'
import { closedShapes, EMPTY_TOPOLOGY } from './topology'
import type { FlowEdge, FlowNode, FlowTopology } from './topology'

/**
 * The data-flow simulation: packets leave sources, ride connectors, dwell in shapes and are passed on or consumed.
 *
 * Pure and deterministic: no three.js, no React, no clock and no `Math.random`. Time only moves when `step(dt)`
 * is called, and everything inside a step happens in true time order (see `run`), so a run depends on the seed
 * and the topology, not on how the frames sliced time. That is what lets an exported video replay what was on
 * screen.
 *
 * Two kinds of packet share the connectors:
 * - traffic, emitted by sources while the simulation plays. Pausing freezes it where it is.
 * - free packets, injected from outside (a live event, a burst sent while paused). They keep moving while the
 *   simulation is paused, which is how a live feed animates a diagram that is not playing.
 *
 * A bar of a Sankey is held to the amounts of its bands (see `barsOf`): it keeps what it takes in and does not
 * send on, makes what it sends on and does not take in, and sends nothing down a band of nought.
 */

export { PULSE_SECONDS } from './pulses'

/**
 * A packet that has ridden this many connectors without getting anywhere is taken to be going round in circles
 * for good, and is retired so that a loop cannot run forever. It is a safety net and nothing more: a round trip
 * is delivered long before it (see `onArrive`), and a loop with a way out lets its packets go sooner or later,
 * a rework cycle after a few laps. What is left for the net is a loop that copies its packets onto every way
 * out, so that one of each always stays in. A large diagram gets more (see `hopLimit`).
 */
export const MAX_HOPS = 64
/** …or this many connectors for every shape in the flow, when that is more: several laps of the longest loop. */
const HOPS_PER_SHAPE = 4

/** Pulse level of a shape that sends a packet (an arrival is a full 1). */
const SEND_PULSE = 0.7
/** Emission gaps vary by ± this fraction of the period, so sources do not tick like metronomes. */
const GAP_JITTER = 0.25
/** A source's first packet leaves within this fraction of its period: prompt, but not all sources at once. */
const FIRST_GAP = 0.25
/** Seconds between the packets of one injected batch, so a count of 5 reads as five packets and not as one. */
const TRAIN_GAP = 0.09
/** Most packets a single injection may ask for. */
const MAX_BATCH = 200
/** Most injected packets that may be waiting for their turn to leave. */
const MAX_QUEUED = 4000

/**
 * A packet on a connector, as the scene draws it. It also says the two colours that travel with it (`Traits`),
 * for whoever asks which colour it carries (`carriedColour`).
 */
export interface FlowPacket extends Partial<Pick<Traits, 'mark' | 'auto'>> {
  readonly id: number
  readonly edgeId: ID
  /** Position along the connector: 0 at its start, 1 at its end. */
  readonly t: number
  readonly color: Color
  /** Radius in world units. */
  readonly size: number
  /** True when it travels from the connector's end back to its start (a reply reported by a live feed). */
  readonly reverse: boolean
}

export interface FlowStats {
  /** Simulated seconds since the last reset. */
  time: number
  /** Packets sent by sources and injections. */
  emitted: number
  /** Packets that reached the end of their journey. */
  delivered: number
  /** Packets alive right now: on a connector or dwelling in a shape. */
  inFlight: number
  /** Of those, the injected ones, which keep moving while the simulation is paused. */
  free: number
  /** Packets delivered per simulated second, smoothed. */
  throughput: number
  /** Packets retired undelivered: they hit the hop limit or their connector went away. */
  dropped: number
  /**
   * Of those, the ones that were retired at the hop limit: they went round and round a loop and never took a
   * way out of it. (A loop that has none delivers its packets instead: one lap is a round trip.)
   */
  looped: number
  /** Packets that were due to be sent but were not, because the diagram was at its packet limit. */
  refused: number
  /** Packets each shape has handled: the ones it sent plus the ones that arrived. */
  perNode: Record<ID, number>
}

export interface InjectOptions {
  /** A colour that stays with the packet and its copies, instead of each connector's own packet colour. */
  color?: Color
  /** Packet radius in world units; defaults to the connector's. */
  size?: number
  /**
   * Whether the packet keeps moving while the simulation is paused (default true). Pass false to add it to the
   * ordinary traffic instead, which a pause holds in place.
   */
  free?: boolean
}

export interface EdgeInjectOptions extends InjectOptions {
  /** How many packets, sent as a short train (default 1). */
  count?: number
  /** Travel from the connector's end to its start. Such a packet is always consumed on arrival. */
  reverse?: boolean
  /** Be consumed where the connector ends instead of being passed on: one reported hop, nothing invented. */
  terminal?: boolean
}

/* Event kinds */
const EMIT = 0
const RELEASE = 1
const ARRIVE = 2

/* Wait kinds */
const HOLD = 0
const SEND = 1
const SPAWN = 2

/** What stays with a packet from connector to connector. Flights and waits both carry these. */
interface Traits {
  /** Injected rather than emitted by a source: keeps moving while the simulation is paused. */
  free: boolean
  /** Colour override that travels with the packet. */
  tint: Color | null
  /** Radius override that travels with the packet. */
  fixedSize: number | null
  /**
   * The colour of the first marked shape it left (`FlowNode.mark`), where it has left one: it travels with the
   * packet and its copies on every connector from there on, in place of `tint` and of each connector's own.
   */
  mark: Color | null
  /**
   * Auto's colour of the starting point it left first (`FlowNode.auto`), where it has left one: it travels with
   * the packet and its copies, and gives way to `mark`, to `tint` and to a connector's own packet colour.
   */
  auto: Color | null
}

/** Everything a paused or parked run needs to carry on later exactly where it stopped (see `snapshot`). */
export interface FlowSnapshot {
  readonly topology: FlowTopology
  readonly flights: readonly unknown[]
  readonly waits: readonly unknown[]
  readonly emitters: readonly unknown[]
  readonly turns: ReadonlyMap<ID, number>
  readonly colourTurns: ReadonlyMap<ID, number>
  readonly handled: ReadonlyMap<ID, number>
  readonly pulses: ReadonlyMap<ID, ReadonlyMap<Color | null, number>>
  readonly numbers: Readonly<Record<string, number>>
}

const TRAFFIC: Traits = { free: false, tint: null, fixedSize: null, mark: null, auto: null }

/**
 * The colour of a packet on a connector, in its one place, first to last: the mark of the first marked shape
 * it left; the colour it was sent in; the packet colour a person gave this connector; Auto's colour of the
 * starting point it left first; the connector's own.
 */
function colourOn(edge: FlowEdge, carried: Pick<Traits, 'mark' | 'tint' | 'auto'>): Color {
  return carried.mark ?? carried.tint ?? (edge.ownColor ? edge.color : (carried.auto ?? edge.color))
}

/**
 * The colour a packet carries from where it started, whatever it wears on the connector it is on: the mark of
 * the first marked shape it left, else Auto's colour of its starting point or the one it took as it came in
 * from outside; null where it has neither. The list of colours above the flow's bar names it by this one.
 */
export function carriedColour(packet: Partial<Pick<Traits, 'mark' | 'auto'>>): Color | null {
  return packet.mark ?? packet.auto ?? null
}

const NO_ARRIVAL: ReadonlyMap<Color | null, number> = new Map()

/** The list of a packet that has not been anywhere it cannot leave (see `Flight.seen`). */
const NOWHERE: readonly ID[] = []

interface Flight extends Traits {
  id: number
  edgeId: ID
  t: number
  color: Color
  size: number
  reverse: boolean
  /** 0..1 along its direction of travel. */
  progress: number
  /** Connectors completed before this one. */
  hops: number
  /** The shape that sent it: arriving back there completes a round trip. */
  origin: ID
  /**
   * The shapes it has been through, in order, from which there is no way to a place where a journey ends (see
   * `closedShapes`): arriving at one of them again is a reply, which goes back the way the request came or
   * completes the round trip there (see `onArrive`). Never changed in place, another list is a new one, so
   * packets and snapshots can share it.
   */
  seen: readonly ID[]
  terminal: boolean
  gone: boolean
}

/** Something waiting for a moment to pass: a packet dwelling in a shape, or an injected packet due to leave. */
interface Wait extends Traits {
  kind: number
  /** Simulated seconds until it is released. */
  remaining: number
  /** The shape it dwells in (HOLD) or leaves from (SEND). */
  nodeId: ID
  /** The connector it appears on (SPAWN). */
  edgeId: ID
  /** Id of the dwelling packet (HOLD): it keeps its id when it moves on. */
  packetId: number
  hops: number
  /** The shape that sent the dwelling packet (HOLD). */
  origin: ID
  /** Where the dwelling packet has been that it cannot leave (HOLD), as `Flight.seen`. */
  seen: readonly ID[]
  /**
   * The connector the dwelling packet leaves by when that is already decided: a reply going back the way the
   * request came (HOLD). Empty when the shape's routing decides.
   */
  via: ID
  reverse: boolean
  terminal: boolean
  gone: boolean
}

interface Emitter {
  nodeId: ID
  /** The rate `untilNext` was drawn for, so a rate edit can rescale the wait already under way. */
  rate: number
  /** Simulated seconds until its next packet. */
  untilNext: number
}

/** What the amounts of a Sankey say of one of its bars: a shape of the topology with a band at it. */
interface Bar {
  /** Its connectors out that weigh more than nought: a band of nought carries no dot. */
  ways: readonly ID[]
  /** The chance that a dot that arrives ends here: the share of what its bands bring that they do not take on. */
  keeps: number
  /** The share of its rate that it sends by itself: the share of what its bands take on that they do not bring. */
  makes: number
}

const NO_BARS: ReadonlyMap<ID, Bar> = new Map()

/** One wave that plays in the place of the traffic (see `FlowEngine.startWave`). */
interface Wave {
  /** The connectors that have carried a dot of it: none carries a second. */
  carried: Set<ID>
  /** The shapes that still owe a dot to a connector: the starts at first, then whoever the packet limit held back. */
  owing: Set<ID>
}

/**
 * The bars of a topology, by the id of the shape; none where it has no band. What a bar takes in and sends on
 * is summed over the bands that play, by their weights: within one Sankey the weights stand as the amounts do.
 * A bar is held to its amounts where its bands carry something both in and out. A bar at the start or the end
 * of its Sankey plays as every shape does: the first sends all that leaves it where it is a starting point,
 * and both pass on whatever a plain connector brings or takes.
 */
function barsOf(topo: FlowTopology): ReadonlyMap<ID, Bar> {
  const sums = new Map<ID, { taken: number; sent: number }>()
  const sumAt = (id: ID) => {
    let sum = sums.get(id)
    if (!sum) sums.set(id, (sum = { taken: 0, sent: 0 }))
    return sum
  }
  for (const edge of topo.edges.values()) {
    if (!edge.band) continue
    sumAt(edge.from).sent += edge.weight
    sumAt(edge.to).taken += edge.weight
  }
  if (sums.size === 0) return NO_BARS
  const bars = new Map<ID, Bar>()
  for (const [id, { taken, sent }] of sums) {
    const node = topo.nodes.get(id)!
    const ways = node.out.filter((edgeId) => topo.edges.get(edgeId)!.weight > 0)
    bars.set(id, {
      ways: ways.length === node.out.length ? node.out : ways,
      keeps: taken > sent && sent > 0 ? (taken - sent) / taken : 0,
      makes: sent > taken && (taken > 0 || node.role === 'source') ? (sent - taken) / sent : 0,
    })
  }
  return bars
}

/** A shape that sends packets by itself, and how many a second. */
interface Start {
  id: ID
  rate: number
}

/**
 * The shapes of a topology that send by themselves: its sources, each at its rate. Among bars the amounts say
 * it instead: a bar sends the share of its rate that it makes, whether or not it is a source. A source bar
 * that makes nothing (the starter of a ring in which every bar is in balance) sends at its rate as every
 * source does, but only where no packet of another sender can reach it: else the ring would carry more than
 * its amounts.
 */
function startsOf(topo: FlowTopology, bars: ReadonlyMap<ID, Bar>): Start[] {
  if (bars.size === 0) return topo.sources.map((id) => ({ id, rate: topo.nodes.get(id)!.rate }))
  const sources = new Set(topo.sources)
  const starts: Start[] = []
  const idle: ID[] = []
  for (const node of topo.nodes.values()) {
    const bar = bars.get(node.id)
    if (!bar) {
      if (sources.has(node.id)) starts.push({ id: node.id, rate: node.rate })
    } else if (node.role !== 'sink' && node.rate * bar.makes > 0) {
      starts.push({ id: node.id, rate: node.rate * bar.makes })
    } else if (sources.has(node.id) && bar.ways.length > 0) {
      idle.push(node.id)
    }
  }
  const reached = new Set<ID>()
  const reach = (from: ID): void => {
    const work = [from]
    for (let id = work.pop(); id !== undefined; id = work.pop()) {
      const node = topo.nodes.get(id)!
      if (node.role === 'sink' && id !== from) continue
      for (const edgeId of bars.get(id)?.ways ?? node.out) {
        const to = topo.edges.get(edgeId)!.to
        if (reached.has(to)) continue
        reached.add(to)
        work.push(to)
      }
    }
  }
  for (const { id } of starts) reach(id)
  for (const id of idle) {
    if (reached.has(id)) continue
    starts.push({ id, rate: topo.nodes.get(id)!.rate })
    reach(id)
  }
  return starts
}

function batchSize(count: number | undefined): number {
  if (count === undefined) return 1
  if (!Number.isFinite(count)) return 0
  return Math.max(0, Math.min(MAX_BATCH, Math.floor(count)))
}

function injectedTraits(opts: InjectOptions): Traits {
  const size = opts.size
  return {
    free: opts.free !== false,
    tint: opts.color ?? null,
    fixedSize: typeof size === 'number' && Number.isFinite(size) && size > 0 ? size : null,
    mark: null,
    auto: null,
  }
}

export class FlowEngine {
  private topo: FlowTopology = EMPTY_TOPOLOGY
  private rng = new Rng(EMPTY_TOPOLOGY.seed)
  private flights: Flight[] = []
  private waits: Wait[] = []
  private emitters: Emitter[] = []
  /** Whose turn it is, per shape that routes round-robin. */
  private turns = new Map<ID, number>()
  /** Outgoing weights per shape, built on first use and dropped when the topology changes. */
  private weights = new Map<ID, number[]>()
  /** The shapes nothing can leave for good, worked out on first use and dropped when the topology changes. */
  private closed: ReadonlySet<ID> | null = null
  /** The bars of the topology's Sankeys, worked out on first use and dropped when the topology changes. */
  private bars: ReadonlyMap<ID, Bar> | null = null
  /** The wave that plays; null while the traffic does. */
  private wave: Wave | null = null
  /** Fades in real time, whatever the speed multiplier: it is a visual, not part of the simulated system. */
  private pulses = new Pulses()
  /** Deliveries per simulated second. */
  private rate = new RateMeter()
  private handled = new Map<ID, number>()
  private queue = new EventQueue<Flight | Wait | Emitter>()
  private single: ID[] = ['']
  /** How many dots have taken a colour that comes in from outside, by the starting point they set out from (`inTurn`). */
  private colourTurns = new Map<ID, number>()
  private nextId = 1
  /** Packets alive: flights plus dwelling packets. Kept current inside a step because the cap depends on it. */
  private alive = 0
  private freePackets = 0
  /** Free packets plus injected packets still waiting to leave: while above zero, a paused scene keeps moving. */
  private freeTokens = 0
  /** Injected packets waiting for their turn to leave. */
  private queued = 0
  /** True when the lists hold finished entries that the next sweep must remove. */
  private stale = false
  /** Length of the window being processed, or -1 between steps. */
  private windowEnd = -1
  private windowDelivered = 0
  private time = 0
  private emitted = 0
  private delivered = 0
  private dropped = 0
  private looped = 0
  private refused = 0
  private changes = 0
  /** The clock as it stood when a packet of each colour last arrived at each shape (`arrivedAt`). */
  private arrivals = new Map<ID, Map<Color | null, number>>()

  /** The topology the engine is running on. */
  get topology(): FlowTopology {
    return this.topo
  }

  /** Packets currently on connectors, oldest first. The array is reused: read it, do not keep it. */
  get packets(): readonly FlowPacket[] {
    return this.flights
  }

  /**
   * A number that changes whenever `packets` may have: lets the scene skip rebuilding its buffers on frames
   * that were drawn for some other reason (the camera moved while the flow stood still).
   */
  get revision(): number {
    return this.changes
  }

  /** Packets alive right now (on a connector or dwelling in a shape). */
  get inFlight(): number {
    return this.alive
  }

  /**
   * How many packets are dwelling in each shape right now: the ones that are alive but not among `packets`.
   * Written into `out`, which is emptied first, and returned; only shapes with a packet in them are listed.
   * For whoever has to say where the flow is and not only draw it. Ask between steps. With `counts`, only the
   * packets that carry a colour that counts (`carriedColour`).
   */
  dwelling(out: Map<ID, number> = new Map(), counts?: ColourCounts): Map<ID, number> {
    out.clear()
    for (const wait of this.waits) {
      if (wait.kind === HOLD && (!counts || counts(carriedColour(wait)))) out.set(wait.nodeId, (out.get(wait.nodeId) ?? 0) + 1)
    }
    return out
  }

  /**
   * The clock (`stats.time`) at the last arrival of a packet at a shape, whether the packet then dwells there or
   * is delivered there; undefined where none has arrived since the run began or was put back. The clock moves a
   * step at a time, so this is the clock as the step that carried the packet there ended: after a step, the
   * shapes a packet reached in it are the ones that read `stats.time`. A packet that travels while the flow is
   * paused arrives at the clock as it stands. Ask between steps. With `counts`, the last arrival of a packet
   * that carries a colour that counts.
   */
  arrivedAt(nodeId: ID, counts?: ColourCounts): number | undefined {
    let last: number | undefined
    for (const [colour, at] of this.arrivals.get(nodeId) ?? NO_ARRIVAL) if ((last === undefined || at > last) && (!counts || counts(colour))) last = at
    return last
  }

  /** How many of the packets alive are injected ones, which move even while the simulation is paused. */
  get freeInFlight(): number {
    return this.freePackets
  }

  /**
   * True while something would still change without the simulation playing: an injected packet is on its way
   * or a pulse is still fading. The scene keeps rendering (and calling `stepLive`) for as long as this holds.
   */
  get active(): boolean {
    return this.freeTokens > 0 || this.pulses.active
  }

  /** True when nothing has happened since the last reset: no time has passed and no packet was ever sent. */
  get pristine(): boolean {
    return this.time === 0 && this.emitted === 0 && this.alive === 0 && this.queued === 0
  }

  /**
   * True once a wave has shown all it had: no dot of it is alive, no shape owes one, and the pulse of the last
   * arrival has faded. False while the traffic plays, which does not end.
   */
  get waveOver(): boolean {
    return this.wave !== null && this.wave.owing.size === 0 && this.alive === 0 && this.queued === 0 && !this.pulses.active
  }

  get stats(): FlowStats {
    return {
      time: this.time,
      emitted: this.emitted,
      delivered: this.delivered,
      inFlight: this.alive,
      free: this.freePackets,
      throughput: this.rate.value,
      dropped: this.dropped,
      looped: this.looped,
      refused: this.refused,
      perNode: Object.fromEntries(this.handled),
    }
  }

  /** How many packets a shape has handled since the last reset. */
  handledBy(nodeId: ID): number {
    return this.handled.get(nodeId) ?? 0
  }

  /**
   * A shape's pulse: 1 the moment a packet arrives, easing to 0 over about half a second. With `counts`, the
   * pulse that the packets of the colours that count gave it.
   */
  pulse(nodeId: ID, counts?: ColourCounts): number {
    return this.pulses.of(nodeId, counts)
  }

  /**
   * Swaps in a new topology mid-run. Packets on connectors that still exist stay where they are (the same
   * fraction of the way along, even if the connector changed length); the rest are dropped. Sources keep
   * their rhythm.
   */
  setTopology(next: FlowTopology): void {
    const prev = this.topo
    if (next === prev) return
    this.topo = next
    this.changes++
    this.forgetRouting()
    if (next.seed !== prev.seed) this.rng.reseed(next.seed)
    // A shape that left the flow (it was removed, hidden, or lost its last connector) stops flashing at once.
    this.pulses.keep((id) => next.nodes.has(id))

    for (const flight of this.flights) {
      const edge = next.edges.get(flight.edgeId)
      if (!edge) {
        flight.gone = true
        this.dropped++
        this.stale = true
        continue
      }
      flight.color = colourOn(edge, flight)
      flight.size = flight.fixedSize ?? edge.size
    }
    for (const wait of this.waits) {
      const stillThere = wait.kind === SPAWN ? next.edges.has(wait.edgeId) : next.nodes.has(wait.nodeId)
      if (stillThere) continue
      wait.gone = true
      if (wait.kind === HOLD) this.dropped++
      this.stale = true
    }
    this.sweep()
    // A wave was sent from the starts as they stood: no shape sends by itself while it plays.
    if (this.wave) return

    const running = new Map<ID, Emitter>()
    for (const emitter of this.emitters) running.set(emitter.nodeId, emitter)
    this.emitters = startsOf(next, this.barsOf()).map(({ id, rate }) => {
      const emitter = running.get(id)
      if (!emitter) return this.newEmitter(id, rate)
      if (emitter.rate !== rate) {
        // Keep its place in the cycle: without this, raising a very slow rate would still wait out the old gap.
        emitter.untilNext *= emitter.rate / rate
        emitter.rate = rate
      }
      return emitter
    })
  }

  /**
   * Starts over on the flow graph of a different diagram. Unlike `setTopology`, nothing carries over: a shape or
   * connector of the new diagram that happens to share an id with one of the old diagram is not the same thing,
   * so no packet, dwell, count or pulse may live on through it. The engine is left exactly as a new one would be.
   */
  restart(next: FlowTopology): void {
    this.topo = next
    this.forgetRouting()
    this.reset()
  }

  /** Removes every packet and pulse, zeroes the counters and restarts the random sequence from the seed. */
  reset(): void {
    this.changes++
    this.wave = null
    this.flights.length = 0
    this.waits.length = 0
    this.turns.clear()
    this.colourTurns.clear()
    this.pulses.clear()
    this.handled.clear()
    this.arrivals.clear()
    this.queue.clear()
    this.nextId = 1
    this.alive = 0
    this.freePackets = 0
    this.freeTokens = 0
    this.queued = 0
    this.stale = false
    this.windowEnd = -1
    this.time = 0
    this.emitted = 0
    this.delivered = 0
    this.dropped = 0
    this.looped = 0
    this.refused = 0
    this.rate.clear()
    this.rng.reseed(this.topo.seed)
    this.emitters = startsOf(this.topo, this.barsOf()).map(({ id, rate }) => this.newEmitter(id, rate))
  }

  /**
   * Starts over with one wave in the place of the traffic. Every shape that sends by itself sends one dot along
   * each of its connectors, and none sends again. A dot that reaches a shape rests there as always and goes on
   * along every connector from there that has not carried a dot of the wave, whatever the shape's routing; where
   * none is left, or at an end point, it ends. So a fork carries on both ways, a join passes the first dot on, a
   * ring ends where it closes, and `waveOver` comes true by itself. A dot that the packet limit holds back
   * leaves its shape as soon as there is room. `reset`, `restart` and `restore` bring the traffic back.
   */
  startWave(): void {
    this.reset()
    this.wave = { carried: new Set(), owing: new Set(this.emitters.map((emitter) => emitter.nodeId)) }
    this.emitters = []
  }

  /**
   * A copy of the whole run as it stands between steps: packets, dwells, sources' rhythm, counts, pulses, the
   * clock and the place in the random sequence. `restore` puts it back exactly, so a run can be set aside and
   * picked up later (the flow of a diagram while one of its shapes' inner diagrams is on the stage, or the run
   * an exporter played on for the length of a clip), and what follows is what would have followed anyway.
   */
  snapshot(): FlowSnapshot {
    const [first, second] = this.rate.save()
    return {
      topology: this.topo,
      flights: this.flights.filter((f) => !f.gone).map((f) => ({ ...f })),
      waits: this.waits.filter((w) => !w.gone).map((w) => ({ ...w })),
      emitters: this.emitters.map((e) => ({ ...e })),
      turns: new Map(this.turns),
      colourTurns: new Map(this.colourTurns),
      handled: new Map(this.handled),
      pulses: this.pulses.save(),
      numbers: {
        rng: this.rng.save(),
        first,
        second,
        nextId: this.nextId,
        time: this.time,
        emitted: this.emitted,
        delivered: this.delivered,
        dropped: this.dropped,
        looped: this.looped,
        refused: this.refused,
      },
    }
  }

  /**
   * Puts a run back as `snapshot` took it, on the topology it was running on. Follow it with `setTopology` when
   * the diagram may have been edited since, so packets on connectors that are gone are dropped.
   */
  restore(snapshot: FlowSnapshot): void {
    const n = snapshot.numbers
    this.topo = snapshot.topology
    this.wave = null
    this.forgetRouting()
    this.queue.clear()
    this.pulses.load(snapshot.pulses)
    this.flights = (snapshot.flights as Flight[]).map((f) => ({ ...f }))
    this.waits = (snapshot.waits as Wait[]).map((w) => ({ ...w }))
    this.emitters = (snapshot.emitters as Emitter[]).map((e) => ({ ...e }))
    this.turns = new Map(snapshot.turns)
    this.colourTurns = new Map(snapshot.colourTurns)
    this.handled = new Map(snapshot.handled)
    // When a packet arrived where is no part of a run set aside: what is put back has no arrival noted.
    this.arrivals.clear()
    this.rng.load(n.rng)
    this.rate.load(n.first, n.second)
    this.nextId = n.nextId
    this.time = n.time
    this.emitted = n.emitted
    this.delivered = n.delivered
    this.dropped = n.dropped
    this.looped = n.looped
    this.refused = n.refused
    this.stale = false
    this.windowEnd = -1
    this.changes++
    this.tally()
  }

  /** Advances the whole simulation by `dt` real seconds (the global speed multiplier is applied here). */
  step(dt: number): void {
    this.advance(dt, false)
  }

  /**
   * Advances only what was injected (bursts, live events) and lets pulses fade, leaving sources silent and the
   * regular traffic frozen where it is. This is what runs while the simulation is paused.
   */
  stepLive(dt: number): void {
    this.advance(dt, true)
  }

  /**
   * Makes a shape send packets now, along the connectors its routing picks, as a short train when `count` > 1.
   * Returns how many it will send: 0 when the shape is not part of the flow, has no connector to send along, or
   * the diagram is at its packet limit; fewer than asked when the limit leaves room for only some of them.
   */
  inject(nodeId: ID, count = 1, opts: InjectOptions = {}): number {
    const node = this.topo.nodes.get(nodeId)
    const n = batchSize(count)
    if (!node || n === 0) return 0
    if (this.waysOut(node).length === 0) {
      // Nothing to send along, but show that the shape was poked: no packet is made, so the pulse is of no colour.
      this.pulses.bump(nodeId, SEND_PULSE)
      return 0
    }
    const traits = injectedTraits(opts)
    this.changes++
    if (this.send(node, 0, traits) === 0) return this.turnedAway(n)
    const more = this.roomFor(n - 1)
    for (let i = 1; i <= more; i++) this.enqueue(SEND, i * TRAIN_GAP, nodeId, '', traits, false, false)
    this.tally()
    return 1 + more
  }

  /**
   * Puts packets at the start of a connector (at its end, with `reverse`).
   * Returns how many it will send: 0 when the connector is not part of the flow or the diagram is at its packet
   * limit; fewer than asked when the limit leaves room for only some of them.
   */
  injectOnEdge(edgeId: ID, opts: EdgeInjectOptions = {}): number {
    const edge = this.topo.edges.get(edgeId)
    const n = batchSize(opts.count)
    if (!edge || n === 0) return 0
    const traits = injectedTraits(opts)
    const reverse = opts.reverse === true
    const terminal = opts.terminal === true
    this.changes++
    if (this.spawn(edge, 0, traits, reverse, terminal) === 0) return this.turnedAway(n)
    const more = this.roomFor(n - 1)
    for (let i = 1; i <= more; i++) this.enqueue(SPAWN, i * TRAIN_GAP, '', edgeId, traits, reverse, terminal)
    this.tally()
    return 1 + more
  }

  /** The first packet of an injection found the diagram full: the rest of its train is not sent either. */
  private turnedAway(asked: number): number {
    this.refused += asked - 1
    return 0
  }

  /** How many more of a train's packets may queue up: what the packet limit (and the queue) has room for. */
  private roomFor(wanted: number): number {
    const room = Math.min(this.topo.maxPackets - this.alive - this.queued, MAX_QUEUED - this.queued)
    const more = Math.max(0, Math.min(wanted, room))
    this.refused += wanted - more
    return more
  }

  /* ------------------------------------------------------------ stepping */

  private advance(dt: number, freeOnly: boolean): void {
    if (!Number.isFinite(dt) || dt <= 0) return
    this.pulses.fade(dt)
    const window = dt * this.topo.speed
    if (!(window > 0)) return
    if (freeOnly) {
      if (this.freeTokens === 0) return
    } else {
      this.time += window
    }

    this.windowDelivered = 0
    this.run(window, freeOnly)

    this.rate.add(this.windowDelivered, window)
    // When the last free packet has landed nothing steps the estimate down any more:
    // clear it rather than leave a stale rate standing.
    if (freeOnly && this.freeTokens === 0) this.rate.clear()
  }

  /**
   * Processes one window of simulated time. Everything due inside it (a source's turn to emit, a packet reaching
   * the end of its connector, a dwell running out) is queued with its exact moment and handled in time order;
   * whatever an event sets in motion is scheduled into the same window too. Packets not due simply move along.
   */
  private run(window: number, freeOnly: boolean): void {
    const queue = this.queue
    queue.clear()
    this.windowEnd = window
    this.changes++

    if (!freeOnly) for (const emitter of this.emitters) this.scheduleEmitter(emitter, 0)
    if (!freeOnly && this.wave) this.sendOwed(this.wave)
    // Whatever is created while events are handled schedules itself, so only scan what existed at the start.
    const waitCount = this.waits.length
    for (let i = 0; i < waitCount; i++) {
      const wait = this.waits[i]
      if (!freeOnly || wait.free) this.scheduleWait(wait, 0)
    }
    const flightCount = this.flights.length
    for (let i = 0; i < flightCount; i++) {
      const flight = this.flights[i]
      if (!freeOnly || flight.free) this.scheduleFlight(flight, 0)
    }

    for (let event = queue.pop(); event; event = queue.pop()) {
      if (event.kind === ARRIVE) this.onArrive(event.target as Flight, event.at)
      else if (event.kind === RELEASE) this.onRelease(event.target as Wait, event.at)
      else this.onEmit(event.target as Emitter, event.at)
    }

    this.windowEnd = -1
    this.sweep()
  }

  /* `at` is the moment inside the window from which the thing being scheduled starts counting. */

  private scheduleEmitter(emitter: Emitter, at: number): void {
    const left = this.windowEnd - at
    if (emitter.untilNext <= left) this.queue.push(at + emitter.untilNext, EMIT, emitter)
    else emitter.untilNext -= left
  }

  private scheduleWait(wait: Wait, at: number): void {
    const left = this.windowEnd - at
    if (wait.remaining <= left) this.queue.push(at + wait.remaining, RELEASE, wait)
    else wait.remaining -= left
  }

  private scheduleFlight(flight: Flight, at: number): void {
    const edge = this.topo.edges.get(flight.edgeId)!
    const duration = edge.length / edge.speed
    const need = (1 - flight.progress) * duration
    const left = this.windowEnd - at
    if (need <= left) {
      this.queue.push(at + need, ARRIVE, flight)
      return
    }
    flight.progress += left / duration
    flight.t = flight.reverse ? 1 - flight.progress : flight.progress
  }

  private onEmit(emitter: Emitter, at: number): void {
    const node = this.topo.nodes.get(emitter.nodeId)!
    this.send(node, at, TRAFFIC)
    emitter.untilNext = this.gap(emitter.rate)
    this.scheduleEmitter(emitter, at)
  }

  private onArrive(flight: Flight, at: number): void {
    flight.gone = true
    this.alive--
    this.stale = true
    const edge = this.topo.edges.get(flight.edgeId)!
    const nodeId = flight.reverse ? edge.from : edge.to
    const node = this.topo.nodes.get(nodeId)!
    const colour = carriedColour(flight)
    this.pulses.bump(nodeId, 1, colour)
    this.count(nodeId, 1)
    let arrived = this.arrivals.get(nodeId)
    if (!arrived) this.arrivals.set(nodeId, (arrived = new Map()))
    arrived.set(colour, this.time)
    if (this.wave) {
      // A dot of a wave goes on wherever a connector has not carried one yet: no reply to find, no lap to count.
      if (flight.terminal || flight.reverse || node.role === 'sink' || this.outputs(node).length === 0) this.deliver()
      else this.dwell(flight, nodeId, flight.seen, '', at)
      return
    }
    // Back at the shape that sent it: a reply reaching whoever asked, or a lap of a loop reaching its starter,
    // is a completed round trip, not something to pass on again. Not so what a band of a Sankey brings: a ring
    // of bands carries its amounts round, so that packet goes on, here and at a bar it has been through.
    const home = nodeId === flight.origin && !edge.band
    const bar = this.barsOf().get(nodeId)
    if (flight.terminal || flight.reverse || home || node.role === 'sink' || (bar ? bar.ways : node.out).length === 0) {
      this.deliver()
      return
    }
    // What a bar takes in and does not send on stays with it: that share of the packets ends here.
    if (bar && bar.keeps > 0 && this.rng.next() < bar.keeps) {
      this.deliver()
      return
    }
    let seen = flight.seen
    let via: ID = ''
    if (!edge.band && this.noWayOut().has(nodeId)) {
      // From here on the packet can only go round: there is no way to a sink or a dead end any more. Coming
      // back to a shape it has been through is a reply reaching the shape that passed the request on (user →
      // API ⇄ database), or one lap of a ring that something outside feeds.
      const been = seen.indexOf(nodeId)
      if (been < 0) {
        seen = [...seen, nodeId]
      } else {
        // A reply goes on the way the request came: to the shape that first sent the packet here, when a
        // connector leads back there, and so on until it is home (client ⇄ API ⇄ database). Where none does,
        // the round trip is complete here.
        const asker = been > 0 ? seen[been - 1] : flight.origin
        via = node.out.find((id) => this.topo.edges.get(id)!.to === asker) ?? ''
        if (via === '') {
          this.deliver()
          return
        }
        seen = seen.slice(0, been)
      }
    }
    if (flight.hops + 1 >= this.hopLimit()) {
      this.dropped++
      this.looped++
      return
    }
    this.dwell(flight, nodeId, seen, via, at)
  }

  /** A packet that arrived rests in the shape for the shape's delay, and then moves on (`onRelease`). */
  private dwell(flight: Flight, nodeId: ID, seen: readonly ID[], via: ID, at: number): void {
    const hold: Wait = {
      kind: HOLD,
      remaining: this.topo.nodes.get(nodeId)!.delay,
      nodeId,
      edgeId: '',
      packetId: flight.id,
      hops: flight.hops + 1,
      origin: flight.origin,
      seen,
      via,
      free: flight.free,
      tint: flight.tint,
      fixedSize: flight.fixedSize,
      mark: flight.mark,
      auto: flight.auto,
      reverse: false,
      terminal: false,
      gone: false,
    }
    this.waits.push(hold)
    this.alive++
    this.scheduleWait(hold, at)
  }

  private onRelease(wait: Wait, at: number): void {
    wait.gone = true
    this.stale = true
    if (wait.kind === HOLD) {
      this.alive--
      const node = this.topo.nodes.get(wait.nodeId)!
      // The shape may have become an end point while the packet was dwelling in it.
      if (node.role === 'sink' || this.waysOut(node).length === 0) this.deliver()
      else this.forward(node, wait, at)
      return
    }
    this.queued--
    if (wait.kind === SEND) this.send(this.topo.nodes.get(wait.nodeId)!, at, wait)
    else this.spawn(this.topo.edges.get(wait.edgeId)!, at, wait, wait.reverse, wait.terminal)
  }

  /* ------------------------------------------------------------- packets */

  /**
   * A source's (or an injection's) turn: new packets on the connectors the shape's routing picks.
   * Returns how many were sent; the ones the packet limit had no room for are counted as refused.
   */
  private send(node: FlowNode, at: number, sent: Traits): number {
    const outputs = this.outputs(node)
    // A turn is taken by a dot that sets out, never by one that the packet limit refused.
    let traits: Traits | null = null
    // The packets of one turn leave one shape with the same traits: they carry one colour.
    let colour: Color | null = null
    let made = 0
    for (const edgeId of outputs) {
      if (this.alive >= this.topo.maxPackets) break
      traits ??= this.inTurn(node.id, sent)
      colour = carriedColour(this.launch(this.topo.edges.get(edgeId)!, at, this.nextId++, 0, node.id, NOWHERE, traits, false, false))
      made++
    }
    this.refused += outputs.length - made
    if (made < outputs.length) this.wave?.owing.add(node.id)
    if (made === 0) return 0
    this.emitted += made
    this.count(node.id, made)
    this.pulses.bump(node.id, SEND_PULSE, colour)
    return made
  }

  /** A dwelling packet moves on: it keeps its id on the first connector, copies get new ones. */
  private forward(node: FlowNode, held: Wait, at: number): void {
    // A reply's way is already decided (see `onArrive`), as long as that connector is still there.
    const back = held.via === '' ? undefined : this.topo.edges.get(held.via)
    if (back) {
      this.launch(back, at, held.packetId, held.hops, held.origin, held.seen, held, false, false)
      return
    }
    const outputs = this.outputs(node)
    // Another dot of the wave took the last way on while this one rested here.
    if (outputs.length === 0) {
      this.deliver()
      return
    }
    let made = 0
    for (const edgeId of outputs) {
      // The packet itself always continues; only the extra copies of an "all" fan-out respect the cap.
      if (made > 0 && this.alive >= this.topo.maxPackets) break
      const id = made === 0 ? held.packetId : this.nextId++
      this.launch(this.topo.edges.get(edgeId)!, at, id, held.hops, held.origin, held.seen, held, false, false)
      made++
    }
    this.refused += outputs.length - made
    if (made < outputs.length) this.wave?.owing.add(node.id)
  }

  /**
   * The shapes that owe the wave a dot send it now, on each of their connectors that has carried none, as far as
   * the packet limit has room: a shape that it holds back again owes on (`send`).
   */
  private sendOwed(wave: Wave): void {
    for (const id of [...wave.owing]) {
      if (this.alive >= this.topo.maxPackets) return
      wave.owing.delete(id)
      const node = this.topo.nodes.get(id)
      if (node && this.outputs(node).length > 0) this.send(node, 0, TRAFFIC)
    }
  }

  /** An injected packet appears on a specific connector. Returns 1, or 0 when the packet limit refused it. */
  private spawn(edge: FlowEdge, at: number, traits: Traits, reverse: boolean, terminal: boolean): number {
    if (this.alive >= this.topo.maxPackets) {
      this.refused++
      return 0
    }
    const from = reverse ? edge.to : edge.from
    const sent = this.launch(edge, at, this.nextId++, 0, from, NOWHERE, this.inTurn(from, traits), reverse, terminal)
    this.emitted++
    this.count(from, 1)
    this.pulses.bump(from, SEND_PULSE, carriedColour(sent))
    return 1
  }

  /**
   * A dot that sets out where colours come in from outside the diagram (`FlowTopology.comesIn`) takes the
   * next of them, in their order, round and round, as Auto's colour would be taken there; its copies wear the
   * same. One that was sent in a colour of its own keeps it and takes no turn.
   */
  private inTurn(from: ID, traits: Traits): Traits {
    const comesIn = this.topo.comesIn?.get(from)
    if (!comesIn || traits.tint !== null || traits.auto !== null) return traits
    const turn = this.colourTurns.get(from) ?? 0
    this.colourTurns.set(from, turn + 1)
    return { ...traits, auto: comesIn[turn % comesIn.length].color }
  }

  private launch(
    edge: FlowEdge,
    at: number,
    id: number,
    hops: number,
    origin: ID,
    seen: readonly ID[],
    traits: Traits,
    reverse: boolean,
    terminal: boolean,
  ): Flight {
    // What leaves a marked shape has that shape's colour from there on (`NodeItem.mark`), whatever colour it
    // came in and whatever its connectors' own are, unless it left a marked shape before: the first mark stays.
    const left = this.topo.nodes.get(reverse ? edge.to : edge.from)
    const mark = markOnLeaving(traits.mark, left?.mark ?? null)
    // Auto's colour of the first starting point it left stays with it too, under every colour set by hand.
    const auto = traits.auto ?? left?.auto ?? null
    const flight: Flight = {
      id,
      edgeId: edge.id,
      t: reverse ? 1 : 0,
      color: colourOn(edge, { mark, tint: traits.tint, auto }),
      size: traits.fixedSize ?? edge.size,
      reverse,
      progress: 0,
      hops,
      origin,
      seen,
      free: traits.free,
      tint: traits.tint,
      fixedSize: traits.fixedSize,
      mark,
      auto,
      terminal,
      gone: false,
    }
    this.flights.push(flight)
    this.alive++
    this.wave?.carried.add(edge.id)
    // Between steps it simply sits at the start of its connector until the next one.
    if (this.windowEnd >= 0) this.scheduleFlight(flight, at)
    return flight
  }

  /** Queues an injected packet that leaves a little later (the rest of a train). Only called between steps. */
  private enqueue(
    kind: number,
    delay: number,
    nodeId: ID,
    edgeId: ID,
    traits: Traits,
    reverse: boolean,
    terminal: boolean,
  ): void {
    this.waits.push({
      kind,
      remaining: delay,
      nodeId,
      edgeId,
      packetId: -1,
      hops: 0,
      origin: '',
      seen: NOWHERE,
      via: '',
      free: traits.free,
      tint: traits.tint,
      fixedSize: traits.fixedSize,
      mark: traits.mark,
      auto: traits.auto,
      reverse,
      terminal,
      gone: false,
    })
    this.queued++
  }

  /**
   * The connectors a packet leaving `node` takes: all of them, or the one whose turn / luck it is. In a wave,
   * every one that has not carried a dot of it.
   */
  private outputs(node: FlowNode): readonly ID[] {
    const { wave } = this
    if (wave) return this.waysOut(node).filter((id) => !wave.carried.has(id))
    const out = this.waysOut(node)
    if (out.length <= 1 || node.routing === 'all') return out
    if (node.routing === 'roundRobin') {
      const turn = (this.turns.get(node.id) ?? 0) % out.length
      this.turns.set(node.id, turn + 1)
      this.single[0] = out[turn]
      return this.single
    }
    let weights = this.weights.get(node.id)
    if (!weights) {
      weights = out.map((id) => this.topo.edges.get(id)!.weight)
      this.weights.set(node.id, weights)
    }
    this.single[0] = out[weightedIndex(weights, this.rng.next())]
    return this.single
  }

  /** The connectors a packet can leave `node` by: all of them, but from a bar only those that weigh more than nought. */
  private waysOut(node: FlowNode): readonly ID[] {
    return this.barsOf().get(node.id)?.ways ?? node.out
  }

  private barsOf(): ReadonlyMap<ID, Bar> {
    this.bars ??= barsOf(this.topo)
    return this.bars
  }

  private deliver(): void {
    this.delivered++
    this.windowDelivered++
  }

  /** Connectors a packet may ride before it is taken to be going round in circles for good. */
  private hopLimit(): number {
    return Math.max(MAX_HOPS, HOPS_PER_SHAPE * this.topo.nodes.size)
  }

  /** The shapes of the topology from which nothing can reach a place where a journey ends. */
  private noWayOut(): ReadonlySet<ID> {
    this.closed ??= closedShapes(this.topo)
    return this.closed
  }

  /** What was worked out about the routing of the topology no longer holds: it is being replaced. */
  private forgetRouting(): void {
    this.weights.clear()
    this.closed = null
    this.bars = null
  }

  private count(nodeId: ID, n: number): void {
    this.handled.set(nodeId, (this.handled.get(nodeId) ?? 0) + n)
  }

  /* ---------------------------------------------------------- bookkeeping */

  private newEmitter(nodeId: ID, rate: number): Emitter {
    return { nodeId, rate, untilNext: (FIRST_GAP * this.rng.next()) / rate }
  }

  /** Seconds until the next packet of a sender of that rate: its period, give or take the jitter (which averages out to zero). */
  private gap(rate: number): number {
    return (1 + GAP_JITTER * (2 * this.rng.next() - 1)) / rate
  }

  /** Drops finished packets and waits from the lists (keeping their order) and recounts. */
  private sweep(): void {
    if (this.stale) {
      this.stale = false
      let n = 0
      for (const flight of this.flights) if (!flight.gone) this.flights[n++] = flight
      this.flights.length = n
      n = 0
      for (const wait of this.waits) if (!wait.gone) this.waits[n++] = wait
      this.waits.length = n
    }
    this.tally()
  }

  /** Recounts from the lists, so the counters the scene polls every frame can never drift. */
  private tally(): void {
    let alive = this.flights.length
    let freePackets = 0
    let freeQueued = 0
    let queued = 0
    for (const flight of this.flights) {
      if (flight.free) freePackets++
    }
    for (const wait of this.waits) {
      if (wait.kind === HOLD) {
        alive++
        if (wait.free) freePackets++
      } else {
        queued++
        if (wait.free) freeQueued++
      }
    }
    this.alive = alive
    this.freePackets = freePackets
    this.freeTokens = freePackets + freeQueued
    this.queued = queued
  }
}
