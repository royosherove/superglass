import { conceptById, conceptLook } from '../../model/defaults'
import { group } from '../../model/group'
import type { ArchDocument } from '../../model/types'
import { CLASSIC_THEME } from '../../art/registry'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import type { LinkSpec, Point } from '../builder'
import { explain } from '../explain'
import { background, layerTint } from '../palette'

/**
 * "A bike share's data flows, with trust boundaries": a data flow diagram of a city's bike share, one kind of
 * threat model, drawn with the shapes of the pack Threat modelling. West to east on the plan: the rider; the
 * internet, which holds the rider's phone with their app and the street with a dock; the bike share's cloud
 * with its gateway, the rentals, the payments, the store of dock events and, inside a boundary of its own, the
 * data tier with the rentals database and the audit log; and the payment provider.
 *
 * Its two levels of trust are two layers, the less trusted on top: what is outside the bike share (the rider,
 * the internet with the phone and the street, the payment provider, and the legends) and, under it, what is
 * inside: the cloud with all that it holds. A flow into the bike share falls a layer and a flow out of it
 * climbs one: in the 3D view the lines between the two sheets are the flows that enter or leave the bike
 * share. On the plan no shape of one level lies on a shape of the other, so the flat view reads as one sheet.
 *
 * The double circle "Rentals" is several processes drawn as one: its own diagram stands inside it.
 *
 * Every flow says what travels and, on a second line, how. Two flows that cross a trust boundary name no
 * protocol that encrypts, on purpose: the check of a threat model lists them, and the list of the examples
 * says so.
 *
 * A mark stands just north or just south of its shape or of its boundary, outside it, and is in its group,
 * so it moves with it. No mark stands on a flow: a flow is
 * routed anew and a mark would stay behind. Every mark of one id shows one explanation, and the three legends
 * south of the plan say each id once.
 *
 * The whole sheet is in the window when the example opens, so two things are larger here than a new drawing
 * has them: the words on the flows, and the marks. The id on a mark is still under the least size of read
 * words then, so the stage writes it again beside the mark: every mark and every chip of a legend has room
 * for that on one side, and the legends stand east of the lower left corner of the stage, where a control of
 * the app floats.
 *
 * The drawing says nothing of how work runs: it shows where data goes.
 */

const ENTITY = 'threat-external-entity'
const PROCESS = 'threat-process'
const MULTI = 'threat-multi-process'
const STORE = 'threat-data-store'
const BOUNDARY = 'threat-trust-boundary'
const LEGEND = 'threat-legend'

/** The levels of trust, the more trusted first: the first layer laid is the lowest, so what is outside stands on top. */
const LEVELS = [
  ['inside', 'Inside the bike share', 'blue'],
  ['outside', 'Outside the bike share', 'orange'],
] as const
type Level = (typeof LEVELS)[number][0]
/** The legends say the marks of both levels: they stand on top, where they are read first. */
const LEGENDS_ON: Level = 'outside'

/** The three kinds of mark, with the title of the legend of each. */
const MARK_KINDS = [
  { concept: 'threat-asset', legend: 'Assets' },
  { concept: 'threat-control', legend: 'Security controls' },
  { concept: 'threat-actor', legend: 'Threat actors' },
] as const
type MarkConcept = (typeof MARK_KINDS)[number]['concept']

/** Every shape stands on this grid, as in every example. */
const GRID = 20
const gridUp = (value: number): number => Math.ceil(value / GRID) * GRID
const gridDown = (value: number): number => Math.floor(value / GRID) * GRID

/** A size on the sheet. */
type Extent = { width: number; depth: number }

/** Rows (z), north to south. */
const Z = { north: -480, middle: -200, south: 60 } as const
/** Columns (x), west to east. */
const X = { rider: -920, outer: -600, gateway: -240, events: 0, rentals: 220, data: 620, provider: 1020 } as const

/** A frame by its four sides. */
interface Frame {
  west: number
  east: number
  north: number
  south: number
}

/**
 * The five trust boundaries, the outer before the inner: each holds its shapes, their marks and, in its north-west
 * corner, its own name. The phone begins far enough north that its name stands clear of the id beside the mark of
 * the rider's app, and far enough south of the internet's north side that it stands clear of that name too; it
 * ends as far south of the app as it begins north of the mark, so that its middle stands on the grid.
 */
const FRAMES = {
  internet: { west: -760, east: -440, north: -740, south: 340 },
  phone: { west: -720, east: -480, north: -680, south: -360 },
  street: { west: -720, east: -480, north: -60, south: 220 },
  cloud: { west: -380, east: 780, north: -740, south: 340 },
  tier: { west: 480, east: 760, north: -300, south: 300 },
} as const satisfies Record<string, Frame>

const centre = ({ west, east, north, south }: Frame): Point => [(west + east) / 2, (north + south) / 2]
const extent = ({ west, east, north, south }: Frame): Extent => ({ width: east - west, depth: south - north })

/** What stands on the plan but the marks and the legends: its key, its kind, its name, where, and its level. The boundaries first, so that each is drawn before what it holds. */
const SHAPES: ReadonlyArray<readonly [key: string, concept: string, label: string, at: Point | Frame, level: Level]> = [
  ['internet', BOUNDARY, 'Internet', FRAMES.internet, 'outside'],
  ['phone', BOUNDARY, "Rider's phone", FRAMES.phone, 'outside'],
  ['street', BOUNDARY, 'The street', FRAMES.street, 'outside'],
  ['cloud', BOUNDARY, 'Bike share cloud', FRAMES.cloud, 'inside'],
  ['tier', BOUNDARY, 'Data tier', FRAMES.tier, 'inside'],
  ['rider', ENTITY, 'Rider', [X.rider, Z.north], 'outside'],
  ['app', PROCESS, "Rider's app", [X.outer, Z.north], 'outside'],
  ['dock', PROCESS, 'Dock', [X.outer, Z.south], 'outside'],
  ['gateway', PROCESS, 'Gateway', [X.gateway, Z.middle], 'inside'],
  ['events', STORE, 'Dock events', [X.events, Z.south], 'inside'],
  ['rentals', MULTI, 'Rentals', [X.rentals, Z.middle], 'inside'],
  ['payments', PROCESS, 'Payments', [X.data, Z.north], 'inside'],
  ['audit', STORE, 'Audit log', [X.data, Z.middle], 'inside'],
  ['database', STORE, 'Rentals database', [X.data, Z.south], 'inside'],
  ['provider', ENTITY, 'Payment provider', [X.provider, Z.north], 'outside'],
]

type Corner = 'nw' | 'ne' | 'sw' | 'se'

/** Where the marks of a shape stand, one beyond the other: north or south of it, toward its west or its east end, where no flow of the shape passes. */
const CORNERS: Record<string, Corner> = {
  rider: 'nw',
  app: 'ne',
  dock: 'sw',
  street: 'se',
  internet: 'sw',
  gateway: 'ne',
  rentals: 'nw',
  payments: 'nw',
  audit: 'se',
  database: 'se',
  provider: 'ne',
}

/** A mark: its kind, the id it wears, what it stands for (the words of its row in the legend), its explanation and the shapes it stands at. */
interface Mark {
  concept: MarkConcept
  id: string
  means: string
  says: string
  at: readonly string[]
}

const MARKS: readonly Mark[] = [
  { concept: 'threat-asset', id: 'A01', means: "Rider's sign-in", says: 'What proves to the bike share who a rider is.', at: ['app', 'gateway', 'database'] },
  { concept: 'threat-asset', id: 'A02', means: 'Card token', says: "What stands for a rider's card. The card number itself stays with the payment provider.", at: ['payments', 'database'] },
  { concept: 'threat-asset', id: 'A03', means: 'Where a rider rode', says: 'Every ride with its start, its end and its time.', at: ['database', 'audit'] },
  { concept: 'threat-control', id: 'C01', means: 'Sign-in at the gateway', says: 'The gateway takes a request only from a rider who signed in.', at: ['gateway'] },
  { concept: 'threat-control', id: 'C02', means: 'A key for each dock', says: 'A dock signs what it sends with a key of its own.', at: ['dock'] },
  { concept: 'threat-control', id: 'C03', means: 'Tokens only, no card numbers', says: 'Payments keeps the token of a card and never its number.', at: ['payments'] },
  { concept: 'threat-control', id: 'C04', means: "Only a rider's own rides", says: 'Rentals answers a rider with their own rides and no others.', at: ['rentals'] },
  { concept: 'threat-actor', id: 'TA01', means: 'A rider who cheats', says: 'Someone with an account who wants to ride without paying.', at: ['rider'] },
  { concept: 'threat-actor', id: 'TA02', means: 'Someone at a dock', says: 'A person in the street with a dock in reach.', at: ['street'] },
  { concept: 'threat-actor', id: 'TA03', means: 'Someone listening', says: 'A person on the network between a rider, a dock and the cloud.', at: ['internet'] },
  { concept: 'threat-actor', id: 'TA04', means: 'Payment provider taken over', says: 'Someone else answers in the name of the payment provider.', at: ['provider'] },
]

/** The key of a mark at a shape, and of its chip in the legend. */
const markKey = (mark: Mark, at: string): string => `${mark.id.toLowerCase()}_${at}`
const LEGEND_ROW = 'legend'

/** A mark as this drawing lays it: the pack's chip made larger evenly, so that it carries its id while the whole sheet is in the window. */
const MARK_SIZE = { width: 80, depth: 40 } as const
/** A mark keeps this far from its shape and from the next mark, at the least. */
const MARK_GAP = 10
/** The words on a flow, in world units: large enough to be read while the whole sheet is in the window. */
const FLOW_WORDS = 20

/**
 * The legends: three frames of one size, side by side. Each has its title in the north-west corner, then one
 * row for each mark: a chip, room east of it for its id as the stage writes it there, and its words. The band
 * of the title is deep enough that the id of the first row stands clear of the title.
 */
const LEGENDS = { north: 440, west: -720, width: 520, gap: 20, title: 100, row: 60, foot: 40, chipAt: 60, wordsAt: 360, words: 280 } as const

/** A flow: a curved line with one head, at the end the data goes to. */
const flow: LinkSpec = { routing: 'curved', style: { dash: 'solid' } }
/** A flow both ways: a head at each end. */
const bothWays: LinkSpec = linkSpec(flow, { style: { arrowStart: 'arrow' } })
/** What travels and, on a second line, how. */
const words = (what: string, how?: string): string => (how === undefined ? what : `${what}\n${how}`)

/** What the saved view looks at: the middle of the plan, half way between the two layers. */
const LOOKS_AT = [40, 120, 10] as const

/** The bike share's data flow diagram on two layers, the less trusted on top. */
export function dataFlows(theme?: string): ArchDocument {
  const d = startDiagram("A bike share's data flows, with trust boundaries", { background: background('blueprint'), shapeTheme: theme, connectorFontSize: FLOW_WORDS })
  for (const [key, name, tint] of LEVELS) d.layer(key, { name, color: layerTint(tint) })

  /** The outline of each shape that a mark may stand at, as it is laid, and its level: its marks stand there too. */
  const outlines = new Map<string, { at: Point; size: Extent; level: Level }>()
  const sizeOf = (concept: string): Extent => {
    const spec = conceptById(concept)
    if (!spec) throw new Error(`The data flow diagram names the unknown shape "${concept}"`)
    return conceptLook(spec, CLASSIC_THEME).size
  }
  for (const [key, concept, label, where, level] of SHAPES) {
    const framed = 'west' in where
    const at = framed ? centre(where) : where
    const size = framed ? extent(where) : sizeOf(concept)
    outlines.set(key, { at, size, level })
    d.shape(level, key, { concept, label, at, ...(framed && { size }) })
  }

  // The marks: north or south of their shape, as far toward its west or east end as the grid lets them stand over it, each one beyond the mark before it.
  const chip = MARK_SIZE
  const marksAt = new Map<string, string[]>()
  for (const mark of MARKS) {
    for (const at of mark.at) {
      const outline = outlines.get(at)
      const corner = CORNERS[at]
      if (!outline || !corner) throw new Error(`The mark ${mark.id} stands at "${at}", which has no corner for its marks`)
      const before = marksAt.get(at) ?? []
      const [east, south] = [corner.endsWith('e') ? 1 : -1, corner.startsWith('s') ? 1 : -1]
      const x = outline.at[0] + east * gridDown(outline.size.width / 2 - chip.width / 2)
      const z = outline.at[1] + south * (gridUp(outline.size.depth / 2 + MARK_GAP + chip.depth / 2) + before.length * gridUp(chip.depth + MARK_GAP))
      d.shape(outline.level, markKey(mark, at), { concept: mark.concept, label: mark.id, at: [x, z], size: chip })
      marksAt.set(at, [...before, markKey(mark, at)])
    }
  }

  // The legends, side by side: each as deep as the longest list of marks.
  const most = Math.max(...MARK_KINDS.map(({ concept }) => MARKS.filter((mark) => mark.concept === concept).length))
  MARK_KINDS.forEach(({ concept, legend }, column) => {
    const west = LEGENDS.west + column * (LEGENDS.width + LEGENDS.gap)
    const frame: Frame = { west, east: west + LEGENDS.width, north: LEGENDS.north, south: LEGENDS.north + LEGENDS.title + (most - 1) * LEGENDS.row + LEGENDS.foot }
    d.shape(LEGENDS_ON, `legend_${column + 1}`, { concept: LEGEND, label: legend, at: centre(frame), size: extent(frame) })
    MARKS.filter((mark) => mark.concept === concept).forEach((mark, row) => {
      const z = frame.north + LEGENDS.title + row * LEGENDS.row
      d.shape(LEGENDS_ON, markKey(mark, LEGEND_ROW), { concept: mark.concept, label: mark.id, at: [west + LEGENDS.chipAt, z], size: chip })
      d.shape(LEGENDS_ON, `${mark.id.toLowerCase()}_words`, { kind: 'text', label: mark.means, at: [west + LEGENDS.wordsAt, z], size: { width: LEGENDS.words, depth: chip.depth } })
    })
  })

  d.link('rider', 'app', linkSpec(bothWays, { label: words('taps, ride state'), from: 'e', to: 'w' }))
  d.link('app', 'gateway', linkSpec(bothWays, { label: words('ride requests', 'HTTPS'), from: 'e', to: 'w', toOffset: -0.5 }))
  d.link('dock', 'gateway', linkSpec(flow, { label: words('bike taken, bike back', 'MQTT over TLS'), from: 'e', to: 'w', fromOffset: -0.5, toOffset: 0.5 }))
  d.link('gateway', 'dock', linkSpec(flow, { label: words('unlock code'), from: 's', to: 'e', toOffset: 0.5 }))
  d.link('gateway', 'rentals', linkSpec(bothWays, { label: words('checked requests'), from: 'e', to: 'w' }))
  d.link('gateway', 'events', linkSpec(flow, { label: words('dock events'), from: 'e', to: 'n', fromOffset: 0.6 }))
  d.link('events', 'rentals', linkSpec(flow, { label: words('events in order'), from: 'e', to: 's' }))
  d.link('rentals', 'payments', linkSpec(bothWays, { label: words('amount, card token'), from: 'e', to: 'w', fromOffset: -0.6 }))
  d.link('rentals', 'audit', linkSpec(flow, { label: words('who did what', 'TLS'), from: 'e', to: 'w' }))
  d.link('rentals', 'database', linkSpec(bothWays, { label: words('rides, riders', 'SQL over TLS'), from: 'e', to: 'w', fromOffset: 0.6 }))
  d.link('payments', 'provider', linkSpec(bothWays, { label: words('card token, result', 'HTTPS'), from: 'e', to: 'w' }))
  d.link('payments', 'audit', linkSpec(flow, { label: words('payments made', 'TLS'), from: 's', to: 'n' }))

  // Inside the double circle: the processes that it stands for, and the store that only they read.
  const inside = d.diagram('inside_rentals', 'Inside Rentals')
  inside.layer('inside', { name: 'Rentals', color: layerTint('blue') })
  inside.shape('inside', 'rides', { concept: PROCESS, label: 'Rides', at: [-220, 0] })
  inside.shape('inside', 'pricing', { concept: PROCESS, label: 'Pricing', at: [220, -160] })
  inside.shape('inside', 'open', { concept: STORE, label: 'Open rides', at: [220, 160] })
  inside.link('rides', 'pricing', linkSpec(bothWays, { label: words('ride ended, price'), from: 'e', to: 'w' }))
  inside.link('rides', 'open', linkSpec(bothWays, { label: words('rides not ended yet'), from: 'e', to: 'w', fromOffset: 0.6 }))
  d.explode('rentals', 'inside_rentals')

  // Low and from the south: the two levels stand one over the other, and the flows between them are the lines between the sheets.
  d.view('tilted', 'Tilted', orbitPose(LOOKS_AT, 0, 38, 3000))

  const drawing = d.build()
  for (const [at, marks] of marksAt) {
    if (group(drawing, [`n_${at}`, ...marks.map((key) => `n_${key}`)], `marks_${at}`).length === 0) throw new Error(`The marks at "${at}" could not join its group`)
  }
  return explain(
    drawing,
    MARKS.map((mark) => ({ shapes: [...mark.at, LEGEND_ROW].map((at) => markKey(mark, at)), as: mark.id.toLowerCase(), says: [`${mark.means}. ${mark.says}`] })),
  )
}
