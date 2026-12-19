import type { RoutedEdge } from '../../geometry/routeTypes'
import { parseHex } from '../../model/colors'
import type { Color, ID } from '../../model/types'
import { carriedColour } from '../../sim/engine'
import type { FlowPacket } from '../../sim/engine'
import type { FlowTopology } from '../../sim/topology'
import { createConnectorFade, FAINTEST } from './flowFade'
import type { ConnectorFade } from './flowFade'
import { routeTable, sampleBetween, sampleRoute, shiftAcross } from './routeTable'
import type { RouteTable } from './routeTable'

/**
 * Turns the engine's packets into the flat arrays the GPU draws from: one small sphere per packet, plus soft
 * glow sprites (a halo around the packet and, on a connector that is no band of a Sankey, a short tapering
 * trail behind it). On a band a packet is a bead: round, with nothing behind it, hopping as it travels.
 *
 * Pure number crunching with no three.js, written to allocate nothing per frame: with thousands of packets
 * this runs sixty times a second.
 */

export interface PacketBuffers {
  /** Most packets these buffers can hold. */
  capacity: number
  /** Most glow sprites they can hold. */
  glowCapacity: number
  /** A 4 × 4 matrix per sphere (uniform scale + translation). */
  matrices: Float32Array
  /** Linear RGB per sphere. */
  colors: Float32Array
  /** Opacity per sphere: 1 for a packet drawn in full, less for one on a layer that is fading. */
  alphas: Float32Array
  /** Per glow sprite: centre x, y, z and radius. */
  glowCenters: Float32Array
  /** Per glow sprite: linear RGB and opacity. */
  glowTints: Float32Array
}

/** What the buffers need to know about the camera, to keep packets visible from far away. */
export interface PacketView {
  /** An orthographic camera: one world unit covers the same number of pixels everywhere. */
  flat: boolean
  /** Screen pixels one world unit covers: anywhere when `flat`, otherwise at a depth of one unit. */
  lens: number
  /** Where the camera is and which way it looks (unit vector): a packet's depth is measured along it. */
  eye: readonly [number, number, number]
  forward: readonly [number, number, number]
  /**
   * How much this is the flat view from straight above, 0..1. There a riser between two layers is a single
   * point, so at 1 packets are placed by distance along the line as drawn in plan instead of true distance
   * (see `RouteTable.plan`), and keep moving for the whole trip. In between it is the two distances that are
   * blended, never the two places: a packet stays on its connector at every tilt (see `sampleBetween`).
   * Absent means 0.
   */
  plan?: number
}

export interface PacketLook {
  /** The scene background is dark: packets get a hotter core and a stronger glow, like light on a blueprint. */
  dark: boolean
  /** Linear RGB of the background: on a light one each packet is set off from its line by a rim of it. */
  background: readonly [number, number, number]
  /**
   * Says how a connector's packets are drawn at each of its ends, by writing into `out`: see-through and
   * smaller on a layer that is turning into a ghost, not at all on one that is out of focus or not revealed.
   * A packet in between takes its look from how far it has climbed from one end's height to the other's.
   * See `flowFade.ts`. Null when every connector is drawn in full.
   */
  fade: ((edgeId: ID, out: ConnectorFade) => void) | null
  /** The camera, or null to draw every packet at its true size. */
  view: PacketView | null
  /**
   * Says whether a packet that carries this colour is drawn, while some colours are shown alone
   * (sim/shownAlone.ts). Absent while every colour is shown.
   */
  shows?: (carried: Color | null) => boolean
  /** The person asked for less motion: a bead of a band travels and does not hop. Absent means it hops. */
  still?: boolean
}

export interface DrawCounts {
  spheres: number
  glows: number
  /** Of the spheres, the ones that are see-through. */
  faint: number
  /** Packets left out because where they are is not drawn: a layer that is out of focus or not revealed yet. */
  unseen: number
  /** Packets left out because their colour is not one of those shown alone. Absent while every colour is shown. */
  notShown?: number
}

/** Trail sprites behind each packet when there is room for all of them. */
export const MAX_TRAIL = 10

/** Fewer trail sprites as the crowd grows, so the cost stays flat: a packed diagram reads as flow anyway. */
export function trailLength(packetCount: number): number {
  if (packetCount <= 600) return MAX_TRAIL
  if (packetCount <= 1500) return 6
  if (packetCount <= 4000) return 3
  return 0
}

/** Buffer size for a packet cap: a power of two, so nudging the cap does not rebuild the meshes each time. */
export function packetCapacity(maxPackets: number): number {
  const wanted = Number.isFinite(maxPackets) ? Math.max(64, Math.min(20000, Math.floor(maxPackets))) : 64
  let capacity = 64
  while (capacity < wanted) capacity *= 2
  return capacity
}

export function createPacketBuffers(capacity: number): PacketBuffers {
  // A halo, a rim and a trail for each packet.
  const glowCapacity = capacity * (2 + MAX_TRAIL)
  return {
    capacity,
    glowCapacity,
    matrices: new Float32Array(capacity * 16),
    colors: new Float32Array(capacity * 3),
    alphas: new Float32Array(capacity),
    glowCenters: new Float32Array(glowCapacity * 4),
    glowTints: new Float32Array(glowCapacity * 4),
  }
}

/* --------------------------------------------------------------------- look */

/** Height of a packet's centre above its connector, as a fraction of its radius (plus a hair). */
const LIFT = 0.35
/** A packet grows out of the shape it leaves and shrinks into the one it reaches over this many radii… */
const EASE_RADII = 2.5
/** …but never over more than this share of a short connector. */
const EASE_SHARE = 0.35
/** Size at the very ends of a connector, as a fraction of full size. */
const END_SCALE = 0.3
/** How far a packet's core is pushed towards white on a dark background. */
const HOT_CORE = 0.3
const HALO_RADII = 2.4
const HALO_OPACITY_DARK = 0.5
const HALO_OPACITY_LIGHT = 0.42
const TRAIL_OPACITY_DARK = 0.7
const TRAIL_OPACITY_LIGHT = 0.7
/**
 * On a light background a glow does not shine, it only tints: the halo and the trail are drawn in a deeper
 * shade of the packet's colour there (this share of its brightness), so they read as a soft shadow of it.
 */
const LIGHT_SHADE = 0.72
/**
 * On a light background a packet usually has the colour of the line it rides, so nothing sets it apart. A rim of
 * background colour this many radii wide lifts it off the line, the way a map sets a symbol off a road.
 */
const RIM_RADII = 1.42
const RIM_OPACITY = 0.92
/** The trail is as long as the packet travels in this many seconds, within the bounds below (in radii). */
const TRAIL_SECONDS = 0.15
const TRAIL_MIN_RADII = 3
const TRAIL_MAX_RADII = 8
/** Radius of the trail's first and last sprite, as fractions of the packet's radius: it tapers like a comet's. */
const TRAIL_WIDE = 1
const TRAIL_NARROW = 0.35
/** A bead of a band makes one hop over this many of its radii of way… */
const HOP_RADII = 10
/** …rises this many radii at the top of it… */
const HOP_HEIGHT_RADII = 2.2
/** …and from straight above, where a height cannot be seen, is larger by this share at the top instead. */
const HOP_GROWTH = 0.3
/** The halo of a bead stays on the band, and is smaller by this share while the bead is at the top of a hop. */
const HOP_HALO_LOSS = 0.3
/**
 * A packet is never drawn smaller than this many pixels in radius: seen from far enough to take in a whole
 * diagram, true-size packets would be specks and the flow would not read at all…
 */
const MIN_SCREEN_RADIUS = 6
/** …but it stops growing at this multiple of its real size, so from very far the diagram is not all packets. */
const MAX_GROWTH = 3

function toLinear(channel: number): number {
  const c = channel / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** Linear RGB of a hex colour, optionally pushed towards white first. */
export function linearColor(hex: string, towardsWhite = 0): [number, number, number] {
  const { r, g, b } = parseHex(hex)
  const lift = (v: number) => v + (255 - v) * towardsWhite
  return [toLinear(lift(r)), toLinear(lift(g)), toLinear(lift(b))]
}

/** A live feed can name any colour, so the caches are emptied rather than left to grow without bound. */
const CACHE_LIMIT = 512
const plain = new Map<string, [number, number, number]>()
const hot = new Map<string, [number, number, number]>()
const deep = new Map<string, [number, number, number]>()

/** The colour of a packet's halo and trail on a light background. */
function shaded(hex: string): [number, number, number] {
  let rgb = deep.get(hex)
  if (!rgb) {
    if (deep.size >= CACHE_LIMIT) deep.clear()
    const [r, g, b] = linearColor(hex)
    rgb = [r * LIGHT_SHADE, g * LIGHT_SHADE, b * LIGHT_SHADE]
    deep.set(hex, rgb)
  }
  return rgb
}

function cached(cache: Map<string, [number, number, number]>, hex: string, towardsWhite: number): [number, number, number] {
  let rgb = cache.get(hex)
  if (!rgb) {
    if (cache.size >= CACHE_LIMIT) cache.clear()
    rgb = linearColor(hex, towardsWhite)
    cache.set(hex, rgb)
  }
  return rgb
}

function smooth(x: number): number {
  const t = x <= 0 ? 0 : x >= 1 ? 1 : x
  return t * t * (3 - 2 * t)
}

const point = new Float32Array(3)
const ORIGIN: readonly [number, number, number] = [0, 0, 0]
/** Scratch for the answer of `look.fade`. */
const asked: ConnectorFade = createConnectorFade()

/** A fraction made safe: anything that is not a number above zero counts as nothing. */
function unit(value: number): number {
  return value >= 1 ? 1 : value > 0 ? value : 0
}

/**
 * Writes where fraction `t` of a route is into `point`: by true distance, by distance in plan (`flat`, when the
 * view is the flat one from above), or by a distance `plan` of the way from the first to the second, which is
 * a place on the route like the other two. On the band of a Sankey the point is then moved `aside`: that share
 * of the way from the middle line of the band to its edge (`placeAcross`); 0 leaves it on the line.
 */
function locate(table: RouteTable, flat: RouteTable | null, plan: number, t: number, aside: number): void {
  if (!flat) sampleRoute(table, t, point, 0)
  else if (plan >= 1) sampleRoute(flat, t, point, 0)
  else sampleBetween(table, plan, t, point, 0)
  if (aside !== 0) shiftAcross(table, t, aside, point, 0)
}

/** The numbers 1, 2, 3 … times this, each less its whole part, fall evenly between 0 and 1, however many they are. */
const GOLDEN_SHARE = (Math.sqrt(5) - 1) / 2

/**
 * Where a dot rides across its band, as a share of the way from the middle line to an edge (below nought,
 * toward the other edge). The side comes from the dot's own number and nothing else, so a dot has its place in
 * every frame and in every replay, and dots sent one after another lie well apart: the stream is as wide as
 * the band. The centre of a dot stays its radius inside the edge; on a band no wider than a dot it rides the
 * middle.
 */
function placeAcross(id: number, radius: number, reach: number): number {
  return radius < reach ? (((id * GOLDEN_SHARE) % 1) * 2 - 1) * (1 - radius / reach) : 0
}

/**
 * A second such number. A dot's number times the one and times the other fall evenly over a square: what is
 * read from the second says nothing of what is read from the first.
 */
const SILVER_SHARE = Math.SQRT2 - 1

/**
 * How high a bead of a band is in its hop: 0 on the band, 1 at the top. It comes from the way the bead has
 * travelled and from its own number and nothing else, so a bead lands at the same places in every frame and
 * in every replay and stands still while the run is paused. Beads abreast are out of step, wherever across
 * the band they ride: no line of beads rises together.
 */
export function hopOf(id: number, travelled: number, size: number): number {
  return Math.abs(Math.sin(Math.PI * (travelled / (HOP_RADII * size) + id * SILVER_SHARE)))
}

/**
 * Fills `buffers` from the packets and returns how many spheres and glow sprites to draw.
 * Packets whose connector has no route (or more packets than the buffers hold) are left out; so are the ones
 * that are where nothing is drawn, which are counted as `unseen`, and after them the ones whose colour is not
 * shown (`look.shows`), which are counted as `notShown`: no sphere, no glow and no trail.
 */
export function writePackets(
  packets: readonly FlowPacket[],
  routes: ReadonlyMap<ID, RoutedEdge>,
  topology: FlowTopology,
  look: PacketLook,
  buffers: PacketBuffers,
): DrawCounts {
  const { matrices, colors, alphas, glowCenters, glowTints, capacity, glowCapacity } = buffers
  const trail = trailLength(packets.length)
  const haloOpacity = look.dark ? HALO_OPACITY_DARK : HALO_OPACITY_LIGHT
  const trailOpacity = look.dark ? TRAIL_OPACITY_DARK : TRAIL_OPACITY_LIGHT
  const [bgR, bgG, bgB] = look.background
  const view = look.view
  const [eyeX, eyeY, eyeZ] = view ? view.eye : ORIGIN
  const [forwardX, forwardY, forwardZ] = view ? view.forward : ORIGIN
  const plan = view ? unit(view.plan ?? 0) : 0
  let spheres = 0
  let glows = 0
  let faint = 0
  let unseen = 0
  let notShown = 0

  let edgeId: ID | null = null
  let table: RouteTable | null = null
  let flat: RouteTable | null = null
  let unitsPerSecond = 0
  let length = 0
  // How the connector's packets are drawn where it starts and where it ends, and the heights of those two places.
  let fromStrength = 1
  let fromScale = 1
  let toStrength = 1
  let toScale = 1
  let uniform = true
  let fromY = 0
  let climb = 0
  // Half the width of the band of a Sankey that the connector is; 0 for any other connector.
  let halfWidth = 0

  for (const packet of packets) {
    if (spheres >= capacity) break
    if (packet.edgeId !== edgeId) {
      // Packets on one connector tend to sit together in the list, so remember the last lookup.
      edgeId = packet.edgeId
      const route = routes.get(edgeId)
      table = route ? routeTable(route) : null
      flat = table && plan > 0 ? table.plan : null
      length = table ? table.length : 0
      halfWidth = table ? table.reach : 0
      unitsPerSecond = (topology.edges.get(edgeId)?.speed ?? 0) * topology.speed
      if (table && flat) {
        // Seen from above the trip is as long as the line in plan, and takes the same time: it looks slower.
        const seen = table.length + (flat.length - table.length) * plan
        if (table.length > 0) unitsPerSecond *= seen / table.length
        length = seen
      }
      if (look.fade) {
        look.fade(edgeId, asked)
        fromStrength = unit(asked.from.strength)
        fromScale = unit(asked.from.scale)
        toStrength = unit(asked.to.strength)
        toScale = unit(asked.to.scale)
      } else {
        fromStrength = fromScale = toStrength = toScale = 1
      }
      uniform = fromStrength === toStrength && fromScale === toScale
      if (table && table.segments > 0) {
        fromY = table.points[1]
        climb = table.points[table.segments * 3 + 1] - fromY
      }
    }
    if (!table || table.segments === 0) continue
    if (uniform && (fromStrength <= FAINTEST || fromScale === 0)) {
      unseen++
      continue
    }

    const aside = halfWidth > 0 ? placeAcross(packet.id, packet.size, halfWidth) : 0
    locate(table, flat, plan, packet.t, aside)
    let strength = fromStrength
    let shrink = fromScale
    if (!uniform) {
      // Between two layers that are drawn differently: as far along as the packet has climbed (or come down)
      // from one to the other. A connector that changes layer without changing height goes by distance.
      const along = Math.abs(climb) > 1e-3 ? unit((point[1] - fromY) / climb) : unit(packet.t)
      strength = fromStrength + (toStrength - fromStrength) * along
      shrink = fromScale + (toScale - fromScale) * along
      if (strength <= FAINTEST || shrink === 0) {
        unseen++
        continue
      }
    }
    if (look.shows && !look.shows(carriedColour(packet))) {
      notShown++
      continue
    }

    let size = packet.size
    // A dot of a band is a fixed amount at a fixed size: grown, a thin band would read as a wide stream.
    if (view && halfWidth === 0) {
      const depth = view.flat
        ? 1
        : Math.max(1, (point[0] - eyeX) * forwardX + (point[1] - eyeY) * forwardY + (point[2] - eyeZ) * forwardZ)
      const onScreen = (size * view.lens) / depth
      if (onScreen < MIN_SCREEN_RADIUS) size *= Math.min(MAX_GROWTH, MIN_SCREEN_RADIUS / onScreen)
    }

    const travelled = (packet.reverse ? 1 - packet.t : packet.t) * length
    const ease = Math.min(EASE_RADII * size, EASE_SHARE * length)
    const presence = ease > 0 ? smooth(Math.min(travelled, length - travelled) / ease) : 1
    const atRest = size * (END_SCALE + (1 - END_SCALE) * presence) * shrink
    // A packet of a band is a bead that hops: higher, or seen from straight above larger.
    const bead = halfWidth > 0
    const hop = bead && !look.still ? hopOf(packet.id, travelled, size) : 0
    const radius = atRest * (1 + HOP_GROWTH * hop * plan)

    const lift = size * LIFT + 1
    const x = point[0]
    const onLine = point[1] + lift
    const y = onLine + HOP_HEIGHT_RADII * size * hop
    const z = point[2]

    const m = spheres * 16
    matrices[m] = radius
    matrices[m + 5] = radius
    matrices[m + 10] = radius
    matrices[m + 12] = x
    matrices[m + 13] = y
    matrices[m + 14] = z
    matrices[m + 15] = 1

    const core = look.dark ? cached(hot, packet.color, HOT_CORE) : cached(plain, packet.color, 0)
    const tint = look.dark ? cached(plain, packet.color, 0) : shaded(packet.color)
    const c = spheres * 3
    colors[c] = core[0]
    colors[c + 1] = core[1]
    colors[c + 2] = core[2]
    // A bead comes out of nothing where its band starts and goes into nothing where it ends.
    const opacity = bead ? strength * presence : strength
    alphas[spheres] = opacity
    if (opacity < 1) faint++
    spheres++

    if (glows >= glowCapacity) continue
    let g = glows * 4
    glowCenters[g] = x
    glowCenters[g + 1] = onLine
    glowCenters[g + 2] = z
    glowCenters[g + 3] = atRest * HALO_RADII * (1 - HOP_HALO_LOSS * hop)
    glowTints[g] = tint[0]
    glowTints[g + 1] = tint[1]
    glowTints[g + 2] = tint[2]
    glowTints[g + 3] = haloOpacity * presence * strength
    glows++

    if (!look.dark && glows < glowCapacity) {
      // The rim: a crisp disc of background colour behind the sphere (a negative radius asks for a crisp one).
      g = glows * 4
      glowCenters[g] = x
      glowCenters[g + 1] = y
      glowCenters[g + 2] = z
      glowCenters[g + 3] = -radius * RIM_RADII
      glowTints[g] = bgR
      glowTints[g + 1] = bgG
      glowTints[g + 2] = bgB
      glowTints[g + 3] = RIM_OPACITY * presence * strength
      glows++
    }

    if (bead || trail === 0 || length <= 0) continue
    const reach = Math.max(TRAIL_MIN_RADII * size, Math.min(TRAIL_MAX_RADII * size, unitsPerSecond * TRAIL_SECONDS))
    const spacing = reach / trail
    const backwards = packet.reverse ? 1 : -1
    for (let k = 1; k <= trail && glows < glowCapacity; k++) {
      const behind = k * spacing
      // The trail comes out of the shape with the packet: no dots before the start of the connector.
      if (behind > travelled) break
      const fade = 1 - k / (trail + 1)
      locate(table, flat, plan, packet.t + (backwards * behind) / length, aside)
      g = glows * 4
      glowCenters[g] = point[0]
      glowCenters[g + 1] = point[1] + lift
      glowCenters[g + 2] = point[2]
      glowCenters[g + 3] = radius * (TRAIL_NARROW + (TRAIL_WIDE - TRAIL_NARROW) * fade)
      glowTints[g] = tint[0]
      glowTints[g + 1] = tint[1]
      glowTints[g + 2] = tint[2]
      glowTints[g + 3] = trailOpacity * fade * Math.sqrt(fade) * presence * strength
      glows++
    }
  }
  return look.shows ? { spheres, glows, faint, unseen, notShown } : { spheres, glows, faint, unseen }
}
