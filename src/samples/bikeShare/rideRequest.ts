import type { ArchDocument } from '../../model/types'
import { orbitPose, startDiagram } from '../builder'
import type { Point } from '../builder'
import { background, layerTint } from '../palette'

/**
 * "A ride request, hop by hop": a process flow diagram of a city's bike share, one kind of threat model, drawn
 * with the shapes of the pack Threat modelling. It follows one request, "unlock bike 12", from the rider's app
 * through the gateway to the rentals, to their data and to the payments, and from the payments to the payment
 * provider.
 *
 * A trust boundary is drawn here as a dashed line that flows cross, not as a frame: three lines stand between
 * the four columns of the row, and one lies across, between the payments and the payment provider.
 *
 * Every hop is two flows, each one way: the request and, beside it, its answer. Each says how it travels and,
 * on a second line, what travels. Both stand on the side of the boundary line that the request starts from,
 * the request before its answer, so no words lie on a line or on each other.
 *
 * The row of the request stands on the upper layer. What paying asks stands a layer below it: the payments,
 * the provider edge and the payment provider. A boundary line parts the shapes of its own layer, so each line
 * stands with the two shapes it parts. "Hold deposit" alone falls a layer and its answer alone climbs one. On
 * the plan neither layer lies over the other, so the flat view reads as one sheet.
 *
 * The whole sheet is in the window when the example opens, so the words on the flows are larger here than a
 * new drawing has them, and the shapes are a little larger than the pack lays them, so that a request and its
 * answer leave and arrive well apart.
 *
 * The drawing is marked as a picture: it shows where a request goes, and is no factory to run.
 */

const ENTITY = 'threat-external-entity'
const MULTI = 'threat-multi-process'
const STORE = 'threat-data-store'
const LINE = 'threat-trust-line'

/** A size on the sheet. */
type Extent = { width: number; depth: number }

/** Each kind as this drawing lays it: larger than its pack lays it, wider and deeper by the same share. */
const SIZES = {
  [ENTITY]: { width: 210, depth: 98 },
  [MULTI]: { width: 140, depth: 140 },
  [STORE]: { width: 238, depth: 84 },
} as const satisfies Record<string, Extent>

/** A boundary line as the pack lays it: this wide, or this deep where it lies across. */
const LINE_WIDTH = 40

/** Columns (x), west to east: a shape, then the line that the flows to the next shape cross. Before each line is room for the words of both flows, as the check of a drawing measures them: on one line. */
const X = { app: -1020, internet: -440, gateway: -280, network: 120, services: 280, tier: 660, data: 880 } as const
/** Rows (z), north to south: the row of the request, then what the rentals ask of the payments and those of the provider. */
const Z = { row: -320, payments: 20, outside: 300, provider: 420 } as const

/** A quarter turn lays a boundary line across. */
const ACROSS = 90

/** What stands on the sheet: its key, its kind, its name, where, and for a line whether it lies across. */
const SHAPES: ReadonlyArray<readonly [key: string, concept: keyof typeof SIZES | typeof LINE, label: string, at: Point, across?: true]> = [
  ['app', ENTITY, "Rider's app", [X.app, Z.row]],
  ['internet', LINE, 'Internet edge', [X.internet, Z.row]],
  ['gateway', MULTI, 'Gateway', [X.gateway, Z.row]],
  ['network', LINE, 'Service network', [X.network, Z.row]],
  ['rentals', MULTI, 'Rentals', [X.services, Z.row]],
  ['tier', LINE, 'Data tier', [X.tier, Z.row]],
  ['data', STORE, 'Rentals data', [X.data, Z.row]],
  ['payments', MULTI, 'Payments', [X.services, Z.payments]],
  ['outside', LINE, 'Provider edge', [X.services, Z.outside], true],
  ['provider', ENTITY, 'Payment provider', [X.services, Z.provider]],
]

/** What paying asks: these stand a layer below the row of the request. */
const PAYING: ReadonlySet<string> = new Set(['payments', 'outside', 'provider'])

/** One hop: a request and its answer between two shapes. */
interface Hop {
  from: string
  to: string
  /** The side of `from` that the request leaves by; the answer arrives there, and both meet `to` on the side across. */
  leaves: 'e' | 's'
  /** The boundary line between the two, where one stands there. */
  crosses?: string
  /** How the request travels and what it carries, then the same of its answer. */
  request: readonly [how: string, what: string]
  answer: readonly [how: string, what: string]
}

const HOPS: readonly Hop[] = [
  { from: 'app', to: 'gateway', leaves: 'e', crosses: 'internet', request: ['HTTPS request', 'unlock bike 12, session token'], answer: ['HTTPS response', 'unlock code or refusal'] },
  { from: 'gateway', to: 'rentals', leaves: 'e', crosses: 'network', request: ['call', 'start ride (rider, bike)'], answer: ['reply', 'ride, unlock code'] },
  { from: 'rentals', to: 'data', leaves: 'e', crosses: 'tier', request: ['SQL', 'insert ride, read rider'], answer: ['rows', 'rider, open rides'] },
  { from: 'rentals', to: 'payments', leaves: 's', request: ['call', 'hold deposit'], answer: ['reply', 'held or refused'] },
  { from: 'payments', to: 'provider', leaves: 's', crosses: 'outside', request: ['HTTPS request', 'card token, amount'], answer: ['HTTPS response', 'result'] },
]

/**
 * How far from the middle of a side a request leaves and arrives, in world units: north of it across the row,
 * east of it down the column, so a request keeps to its left all the way; its answer stands as far the other way.
 */
const LANE = { e: -35, s: 60 } as const
const ACROSS_FROM = { e: 'w', s: 'n' } as const
/**
 * Where the words of a request and of its answer stand in the room before the boundary line, or before the
 * next shape where no line stands between: 0 where the request starts, 1 where the room ends. Across the row
 * the two flows are one over the other, so both say their words in the middle; down the column they are side
 * by side, so the request says its words first and its answer after it.
 */
const WORDS_IN_ROOM = { e: [0.5, 0.5], s: [0.25, 0.75] } as const

/** A run of the data flow follows the request alone, from the rider's app to the data and to the provider: an answer is drawn and carries nothing. */
const ANSWERS = { enabled: false } as const

/** The words on a flow, in world units: large enough to be read while the whole sheet is in the window. */
const FLOW_WORDS = 20

/** What the saved view looks at: the middle of the plan, half way between the two layers. */
const LOOKS_AT = [-60, 120, 10] as const

/** One ride request through the bike share: the request on the upper layer, what paying asks on the lower. */
export function rideRequest(theme?: string): ArchDocument {
  const d = startDiagram('A ride request, hop by hop', { background: background('blueprint'), shapeTheme: theme, picture: true, connectorFontSize: FLOW_WORDS })
  // The first layer laid is the lowest.
  d.layer('paying', { name: 'Paying for the ride', color: layerTint('green') })
  d.layer('request', { name: 'The ride request', color: layerTint('blue') })

  /** Each shape as it is laid: its middle, its size, and whether its outline is round. */
  const laid = new Map<string, { at: Point; size: Extent; round: boolean }>()
  for (const [key, concept, label, at, across] of SHAPES) {
    const size = concept === LINE ? undefined : SIZES[concept]
    laid.set(key, { at, size: size ?? { width: LINE_WIDTH, depth: LINE_WIDTH }, round: concept === MULTI })
    d.shape(PAYING.has(key) ? 'paying' : 'request', key, { concept, label, at, ...(size && { size }), ...(across && { rotation: ACROSS }) })
  }
  /**
   * Where a shape begins (-1) or ends (1) along the way of a hop, west to east across the row and north to south
   * down the column; with `inLane`, where a flow in the lane of the hop meets it, which on a round outline is
   * short of its side. With it, how far the shape reaches across that way from its middle.
   */
  const along = (key: string, leaves: Hop['leaves'], end: -1 | 1, inLane = false): { at: number; across: number } => {
    const shape = laid.get(key)
    if (!shape) throw new Error(`The ride request has a hop at "${key}", which is no shape of it`)
    const [middle, reach, across] = leaves === 'e' ? [shape.at[0], shape.size.width / 2, shape.size.depth / 2] : [shape.at[1], shape.size.depth / 2, shape.size.width / 2]
    const short = inLane && shape.round ? Math.sqrt(1 - (LANE[leaves] / across) ** 2) : 1
    return { at: middle + end * reach * short, across }
  }

  /** Where the words of each flow stand along it, from its own start, in the order the flows are laid. */
  const wordsAt: number[] = []
  for (const { from, to, leaves, crosses, request, answer } of HOPS) {
    const arrives = ACROSS_FROM[leaves]
    // Where on its side each end of the request stands, -1 to 1: its answer stands as far the other way.
    const [atFrom, atTo] = [from, to].map((key) => LANE[leaves] / along(key, leaves, 1).across)
    d.link(from, to, { label: request.join('\n'), routing: 'curved', from: leaves, to: arrives, fromOffset: atFrom, toOffset: atTo })
    d.link(to, from, { label: answer.join('\n'), routing: 'curved', from: arrives, to: leaves, fromOffset: -atTo, toOffset: -atFrom, flow: ANSWERS })
    const room = { from: along(from, leaves, 1).at, to: along(crosses ?? to, leaves, -1).at }
    const [start, end] = [along(from, leaves, 1, true).at, along(to, leaves, -1, true).at]
    const [requestAt, answerAt] = WORDS_IN_ROOM[leaves].map((share) => (room.from + share * (room.to - room.from) - start) / (end - start))
    wordsAt.push(requestAt, 1 - answerAt)
  }

  // From the south and well above: the boundary lines stand between the columns, and a request and its answer stay apart.
  d.view('tilted', 'Tilted', orbitPose(LOOKS_AT, 0, 55, 2200))

  const drawing = d.build()
  // The flows are in the order they were laid: each takes the place of its words.
  Object.values(drawing.edges).forEach((flow, index) => {
    flow.labelAlong = wordsAt[index]
  })
  return drawing
}
