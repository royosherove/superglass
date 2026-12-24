import { group } from '../../model/group'
import type { ArchDocument } from '../../model/types'
import { INCIDENT, STRIDE, STRIDE_MARK, kindsOfLabel } from '../../threats/stride'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import type { LinkSpec, Point } from '../builder'
import { explain } from '../explain'
import type { Explained } from '../explain'
import { background, layerTint } from '../palette'

/**
 * "A bike share: six threats and which have a response": a threat model and incident response in one drawing.
 *
 * Two layers:
 *
 *   Incident response  two Incidents, each with a STRIDE mark in its group that says its two kinds
 *   The bike share     a part of a bike share as a data flow diagram: the six shapes of its cloud in one trust
 *                      boundary, the rider's app and a dock outside it, and at each of the six a STRIDE mark
 *
 * The six marks below say one kind each, so the drawing names all six kinds of threat. A mark is in the group of
 * the shape it speaks of. An Incident is what could go wrong, and neither has happened. It has a dashed line with
 * no head down to each threat that its response covers: a response is drawn for that kind at that shape.
 * Tampering and denial of service are named below and no Incident says them: no response is drawn for them yet:
 * the sample leaves the gap open, and the note on the drawing says so. The reader of a threat model reads the
 * marks back: four kinds at an Incident, two not.
 *
 * On the plan the Incidents stand north of the boundary, over nothing, so the flat view reads as one sheet. The
 * four shapes with a response are the north row inside the boundary, the two without are the south row. In the
 * 3D view the lines between the two sheets are the responses.
 *
 * The flows are those of a data flow diagram: what travels and, where a flow crosses the boundary, how. Both
 * flows that cross it name a protocol that encrypts.
 *
 * Which kind is named at which shape is a reading of our own. No shape takes part in a run: the one scenario is a
 * tour of captions, from a threat to the Incident whose response covers it and last to the two threats with none.
 */

const PROCESS = 'threat-process'
const STORE = 'threat-data-store'
const BOUNDARY = 'threat-trust-boundary'

/** Column centres from west to east: what is outside the boundary, then the four columns inside it. */
const X = { outside: -700, gateway: -360, hub: 0, database: 340, audit: 660 } as const

/** Row centres from north to south: the Incidents, the shapes with a response, the shapes without. */
const Z = { incidents: -320, north: 0, south: 300 } as const

/** The trust boundary by its four sides: it holds the six shapes of the cloud and their marks. */
const FRAME = { west: -520, east: 840, north: -200, south: 440 } as const

/** A mark as this drawing lays it: the pack's plate made larger evenly, so that its letter is read while the whole sheet is in the window. */
const MARK_SIZE = { width: 80, depth: 40 } as const

/** The words on a flow and in the note, in world units: read while the whole sheet is in the window. */
const FLOW_WORDS = 20
const NOTE_WORDS = 20

/** A threat of the bike share: the letter of its kind, the shape it is named at, where its mark stands from the middle of that shape, and what it means there. */
interface Threat {
  letter: string
  at: string
  mark: Point
  here: string
}

/** The six, in the order of the word STRIDE. A mark of the north row stands at the corner away from the line of its Incident; a mark of the south row stands under its shape. */
export const THREATS: readonly Threat[] = [
  { letter: 'S', at: 'gateway', mark: [-80, -100], here: 'a stolen sign-in or a stolen key of a dock lets a stranger call the gateway as a rider or as a dock.' },
  { letter: 'T', at: 'events', mark: [0, 60], here: 'an event of a dock is changed in the store, so that a bike counts as back while it is still out.' },
  { letter: 'R', at: 'audit', mark: [60, -60], here: 'a staff account reads or changes a ride, and the log is changed or runs out before anyone has kept a copy: then nobody can show which account it was.' },
  { letter: 'I', at: 'database', mark: [-60, -60], here: 'a staff account that has no need of it copies out of the database where every rider rode.' },
  { letter: 'D', at: 'rentals', mark: [0, 100], here: 'so many requests reach Rentals that riders cannot take a bike or give one back.' },
  { letter: 'E', at: 'payments', mark: [80, -100], here: 'whoever gets the key that Payments holds can pay money back to any card, with no ride and no request from Rentals: more than any caller of Payments may do.' },
]

/** An Incident that the team has prepared a response for: its name, the letters of its mark, where it stands, what could go wrong, and the example of the tab Security that walks a response of its kind for another system. */
interface Response {
  key: string
  label: string
  letters: string
  x: number
  walkedBy: string
  wrong: string
}

export const RESPONSES: readonly Response[] = [
  { key: 'stolen_key', label: 'A stolen access key', letters: 'S E', x: (X.gateway + X.hub) / 2, walkedBy: 'A stolen access key', wrong: 'a key or a sign-in of the bike share is in other hands.' },
  { key: 'staff_account', label: 'Data leaves through a staff account', letters: 'I R', x: (X.database + X.audit) / 2, walkedBy: 'Data leaves through a staff account', wrong: 'a staff account takes data of riders to where it does not belong.' },
]

/** The key of the mark of a threat, and of the mark of an Incident. */
const markOf = (key: string): string => `kinds_${key}`

/** The kind of a letter, from the one table of the six. */
const kindOf = (letter: string) => {
  const kind = STRIDE.find((one) => one.letter === letter)
  if (!kind) throw new Error(`"${letter}" is no kind of threat`)
  return kind
}

/** The threats whose kind an Incident says, in the order of the word. */
const answeredBy = (response: Response): Threat[] => {
  const letters = kindsOfLabel(response.letters).map((kind) => kind.letter)
  return THREATS.filter((threat) => letters.includes(threat.letter))
}

/** The name of a shape of the bike share as its label says it. */
const NAMES: Record<string, string> = {
  app: "Rider's app",
  dock: 'Dock',
  gateway: 'Gateway',
  events: 'Dock events',
  rentals: 'Rentals',
  payments: 'Payments',
  database: 'Rentals database',
  audit: 'Audit log',
}

const NOTE = 'Purple marks: the six kinds of threat that the word STRIDE lists, each by its first letter, at the part of the bike share it could hit. Red shapes: two incidents that the team has prepared a response for; neither has happened. A dashed line is a response, not a flow of data: it leads down to a threat that the response covers. Tampering and denial of service have no response yet. The sample leaves that gap open so that you see how a gap looks: in your own drawing, a mark with no line to it is a question for the team. Which threat stands where is our own choice. A sample, not official advice: make it yours.'

/** What a mark of the bike share says: the sentence of its kind from the one table, what it means at its shape, and whether a response is drawn for it. */
function saidOfThreat(threat: Threat): Explained {
  const kind = kindOf(threat.letter)
  const response = RESPONSES.find((one) => answeredBy(one).includes(threat))
  const stands = response ? `A response is drawn for it: follow the dashed line up to the red shape "${response.label}". A response is what the team does once it has happened: it prevents nothing.` : 'No response is drawn for it yet.'
  return { shapes: [markOf(threat.at)], says: [`${kind.name}: ${kind.means} Here: ${threat.here} ${stands}`] }
}

/** What an Incident and its mark say. */
function saidOfResponse(response: Response): Explained[] {
  const kinds = kindsOfLabel(response.letters)
  const below = answeredBy(response).map((threat) => NAMES[threat.at])
  return [
    { shapes: [response.key], says: [`What could go wrong, as the team would name it on the day: ${response.wrong} The mark above it says its kinds of threat, ${kinds.map((kind) => kind.name.toLowerCase()).join(' and ')}. Its dashed lines lead down to the threats its response covers: ${below.join(' and ')}. The team has a response for it. The example "${response.walkedBy}" (Browse examples, Security) walks a response of this kind step by step, for another system: the bike share's own would name its own parts and roles, and who may switch what off.`] },
    { shapes: [markOf(response.key)], says: [kinds.map((kind) => `${kind.name}: ${kind.means}`).join(' ')] },
  ]
}

const SAID: readonly Explained[] = [
  { shapes: ['cloud'], says: ['A trust boundary: the cloud of the bike share. What comes from outside it, from the rider’s app and from a dock in the street, is checked at the gateway. Inside is not safe for that: all six marks lie inside.'] },
  { shapes: ['app'], says: ['The app on a rider’s phone. It asks for a bike and shows the ride. It is outside the bike share: anyone can install it or send what it sends.'] },
  { shapes: ['dock'], says: ['A dock in the street. It reports when a bike is taken and when it is back, and signs what it sends with a key of its own.'] },
  { shapes: ['gateway'], says: ['The one way in for riders and docks. It takes a request only from a rider who signed in, and an event only from a dock that signed it. Staff reach the data another way, which this drawing does not show.'] },
  { shapes: ['events'], says: ['Every event of every dock, kept in the order in which it came: which bike was taken where, and when it came back.'] },
  { shapes: ['rentals'], says: ['Starts and ends a ride, and works out what it costs. Every request of a rider ends here.'] },
  { shapes: ['payments'], says: ['Charges a ride to the card of the rider and pays money back. It holds the key by which the payment provider, which is not drawn here, knows the bike share.'] },
  { shapes: ['database'], says: ['The riders and every ride with its start, its end and its time: where each rider rode.'] },
  { shapes: ['audit'], says: ['Who did what and when: each ride that was read, started, ended or changed, with the account that did it.'] },
  ...THREATS.map(saidOfThreat),
  ...RESPONSES.flatMap(saidOfResponse),
]

/** A flow: a curved line with one head, at the end the data goes to. */
const flow: LinkSpec = { routing: 'curved', style: { dash: 'solid' } }
/** A flow both ways: a head at each end. */
const bothWays: LinkSpec = linkSpec(flow, { style: { arrowStart: 'arrow' } })
/** A response: a straight dashed line with no head, from an Incident down to a threat that its response covers. It is no flow of data. */
const responds: LinkSpec = { routing: 'straight', style: { dash: 'dashed', arrowEnd: 'none' } }
/** What travels and, on a second line, how. */
const words = (what: string, how?: string): string => (how === undefined ? what : `${what}\n${how}`)

/** A threat model of a part of a bike share and, on a layer above it, the two incidents that the team has a response for. */
export function sixThreatsAndResponses(theme?: string): ArchDocument {
  const d = startDiagram('A bike share: six threats and which have a response', { background: background('blueprint'), shapeTheme: theme, connectorFontSize: FLOW_WORDS })

  d.layer('system', { name: 'The bike share', color: layerTint('blue'), ground: true })
  d.layer('responses', { name: 'Incident response', color: layerTint('orange') })

  /* ------------------------------------------------------------- shapes */

  // The boundary first, so that it is drawn before what it holds.
  d.shape('system', 'cloud', {
    concept: BOUNDARY,
    label: 'Bike share cloud',
    at: [(FRAME.west + FRAME.east) / 2, (FRAME.north + FRAME.south) / 2],
    size: { width: FRAME.east - FRAME.west, depth: FRAME.south - FRAME.north },
  })

  const places: Record<string, Point> = {
    app: [X.outside, Z.north],
    dock: [X.outside, Z.south],
    gateway: [X.gateway, Z.north],
    payments: [X.hub, Z.north],
    database: [X.database, Z.north],
    audit: [X.audit, Z.north],
    events: [X.gateway, Z.south],
    rentals: [X.hub, Z.south],
  }
  const STORES = ['events', 'database', 'audit']
  for (const [key, at] of Object.entries(places)) d.shape('system', key, { concept: STORES.includes(key) ? STORE : PROCESS, label: NAMES[key], at })

  for (const threat of THREATS) {
    const [x, z] = places[threat.at]
    d.shape('system', markOf(threat.at), { concept: STRIDE_MARK, label: threat.letter, at: [x + threat.mark[0], z + threat.mark[1]], size: MARK_SIZE, style: { bold: true } })
  }

  // North-west of the boundary, over nothing: how the drawing is read.
  d.shape('system', 'note', { kind: 'note', label: NOTE, at: [X.outside + 100, Z.incidents - 20], size: { width: 560, depth: 240 }, style: { fontSize: NOTE_WORDS } })

  for (const response of RESPONSES) {
    d.shape('responses', response.key, { concept: INCIDENT, label: response.label, at: [response.x, Z.incidents] })
    d.shape('responses', markOf(response.key), { concept: STRIDE_MARK, label: response.letters, at: [response.x + 40, Z.incidents - 80], size: MARK_SIZE, style: { bold: true } })
  }

  /* --------------------------------------------------------- connectors */

  d.link('app', 'gateway', linkSpec(bothWays, { label: words('ride requests', 'HTTPS'), from: 'e', to: 'w' }))
  d.link('dock', 'gateway', linkSpec(flow, { label: words('bike taken or back', 'MQTT over TLS'), from: 'e', to: 'w', toOffset: 0.5 }))
  d.link('gateway', 'events', linkSpec(flow, { label: words('dock events'), from: 's', to: 'n' }))
  d.link('gateway', 'rentals', linkSpec(bothWays, { label: words('checked requests'), from: 'e', to: 'w', fromOffset: 0.5, toOffset: -0.5 }))
  d.link('events', 'rentals', linkSpec(flow, { label: words('events in order'), from: 'e', to: 'w', toOffset: 0.5 }))
  d.link('rentals', 'payments', linkSpec(bothWays, { label: words('amount, card token'), from: 'n', to: 's' }))
  d.link('rentals', 'database', linkSpec(bothWays, { label: words('rides, riders'), from: 'e', to: 's', fromOffset: -0.5 }))
  d.link('rentals', 'audit', linkSpec(flow, { label: words('who did what'), from: 'e', to: 's', fromOffset: 0.5 }))

  // An Incident stands between the two threats that its response covers: one line down to each, from its side into the north side of the shape, clear of its own name.
  for (const response of RESPONSES) {
    for (const threat of answeredBy(response)) {
      const west = places[threat.at][0] < response.x
      d.link(response.key, threat.at, linkSpec(responds, { from: west ? 'w' : 'e', to: 'n' }))
    }
  }

  /* -------------------------------------------------------------- story */

  // A tour: each caption stands at a shape and nothing travels. A threat first, then the Incident whose response covers it; last the two threats with none.
  d.scenario('threat_to_response', {
    name: 'From a threat to its response',
    about: 'A walk through six threats to a bike share. Two responses that the team has prepared cover four of them, and for two threats no response is drawn yet.',
    steps: [
      { at: 'gateway', title: 'A threat: spoofing', say: 'A purple mark names a kind of threat. S at the Gateway is spoofing: with a stolen sign-in or the stolen key of a dock, a stranger could pass as a rider or as a dock.' },
      { at: 'stolen_key', title: 'An incident with a response', say: 'The red shape is an incident that the team has prepared a response for. It has not happened. Follow its dashed line down to the Gateway: the response covers the threat there.' },
      { at: 'payments', title: 'The same response, a second threat', say: 'E at Payments is elevation of privilege: whoever gets its key could pay money back to any card, a right nobody gave them. The other dashed line leads here: a response, not a flow of data.' },
      { at: 'database', title: 'Information disclosure', say: 'I at the Rentals database is information disclosure: a staff account that does not need the data could copy out where every rider rode.' },
      { at: 'audit', title: 'Repudiation', say: 'R at the Audit log is repudiation: if the log is changed or its old entries are gone before anyone has kept a copy, nobody could show which staff account read or changed a ride.' },
      { at: 'staff_account', title: 'One response covers both threats', say: 'This incident has not happened either. Its dashed lines lead down to both threats. A response does not keep an incident from happening: it is what the team does once one has happened.' },
      { at: 'events', title: 'Tampering: no response yet', say: 'T at Dock events is tampering: a stored event could be changed, so that a bike counts as back while it is still out. No response is drawn for it yet.' },
      { at: 'rentals', title: 'Denial of service: no response yet', say: 'D at Rentals is denial of service: too many requests could keep riders from a bike. No response is drawn for it yet. The sample leaves the gap open so that you see how a gap looks.' },
    ],
  })

  /* -------------------------------------------------------------- views */

  // From the south and a little from the east: the two sheets stand apart, and the lines between them are the responses.
  d.view('overview', 'Overview', orbitPose([60, 100, -40], 20, 34, 2700))

  const drawing = d.build()
  // A mark speaks of the shape it is grouped with.
  for (const key of [...THREATS.map((threat) => threat.at), ...RESPONSES.map((response) => response.key)]) {
    if (group(drawing, [`n_${key}`, `n_${markOf(key)}`], `kinds_of_${key}`).length === 0) throw new Error(`The mark could not join the group of "${key}"`)
  }
  return explain(drawing, SAID)
}
