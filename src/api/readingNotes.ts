import { exactRoutes } from '../geometry/routing'
import { footprintBounds } from '../model/geometry'
import { visibleNodes } from '../model/layers'
import { startViewOf } from '../model/startView'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import type { CheckNote, DiagramChecked } from './check'
import { routeSteps, STEPS_OF_TWO_CONNECTORS, withinSteps } from './checkBound'
import type { CheckSteps } from './checkBound'
import { bodyOf, firstOf, inDiagram, name, nameConnector, shrink, SLACK } from './checkShared'
import { crowdedWords, onLines, overIn, TRIED_AT_MOST } from './crowdedWords'
import type { CrowdedWords, Sight } from './crowdedWords'
import { hiddenIn3d, namesStandLow } from './hiddenIn3d'
import type { SeenIn3d } from './hiddenIn3d'
import { labelsNear } from './labelNear'
import { roomOnLine } from './labelRoom'
import { opened, PICTURE_MOST, PICTURE_SIZE } from './pictureNames'
import { smallNamesSaid } from './smallNames'

/**
 * The notes of a check (./check.ts) on what is hard to read: a shape, a name or words that something hides in 3D,
 * and labels that stand too close. Each is one sentence. They have a budget of steps of their own: `readOrLeftOut` is the door.
 */

/** How many words on arrowheads are said one by one: more are one line with their count. Of the other notes on reading so many are said. */
const IN_3D_NAMED = 5

const within = (diagram: ID | undefined): { diagram?: ID } => (diagram === undefined ? {} : { diagram })
/** An operation as it is to be sent. */
const sent = (operation: object): string => `Send ${JSON.stringify(operation)}: it`

const ROOM_IN_3D = 'More room between the rows, or a steeper saved view.'
const ALONG_LINE = '"labelAlong" moves words along their line.'

/** A shape by its words alone, where the sentence is of another: by its id where it has none. */
const named = (node: NodeItem): string => (node.label.trim() === '' ? node.id : name(node).slice(0, -` (${node.id})`.length))

/** What was found in one diagram of what a reader cannot read. */
interface ReadIn {
  notes: CheckNote[]
  in3d?: DiagramChecked['in3d']
  low?: DiagramChecked['low']
}

/** What a line of sight, or a name beside the shapes near it, is reckoned at in the steps of a check. */
const STEPS_OF_A_NAME_IN_3D = 100

/** One of a kind is a sentence of its own, and more than `apart` of a kind are one sentence. */
const oneOrSeveral = <Found>(found: readonly Found[], one: (each: Found) => CheckNote, several: () => CheckNote, apart = 1): CheckNote[] => (found.length > apart ? [several()] : found.map(one))

/** What hides, crosses or meets what in 3D, and the words that lie on an arrowhead, as notes. */
function hiddenNotes(view: ArchDocument, { behind, wordsBehind, hidden, onHeads, crossed, met }: SeenIn3d, of: ID | undefined): CheckNote[] {
  const stands = oneOrSeveral(
    behind,
    ({ shape, by }) => inDiagram({ kind: 'shape-behind' as const, message: `In 3D ${named(by)} hides more than half of ${name(shape)}. ${ROOM_IN_3D}`, shapes: [shape.id, by.id] }, of),
    () => inDiagram({ kind: 'shape-behind' as const, message: `In 3D ${behind.length} shapes are more than half behind others: ${firstOf(behind.map((one) => `${name(one.shape)} behind ${named(one.by)}`))}. ${ROOM_IN_3D}`, shapes: behind.map((one) => one.shape.id) }, of),
  )
  const hides = oneOrSeveral(
    hidden,
    (one) =>
      one.by === one.name
        ? inDiagram({ kind: 'hidden-in-3d' as const, message: `In 3D ${name(one.name)} stands before ${one.inPart ? 'a part of ' : ''}its own name. A steeper saved view, or one from the other side, shows it.`, shapes: [one.name.id] }, of)
        : inDiagram({ kind: 'hidden-in-3d' as const, message: `In 3D ${named(one.by)} hides ${one.inPart ? 'a part of ' : ''}the name of ${name(one.name)}. ${ROOM_IN_3D}`, shapes: [one.name.id, one.by.id] }, of),
    () => inDiagram({ kind: 'hidden-in-3d' as const, message: `In 3D ${hidden.length} names are hidden by the shapes before them${hidden.some((one) => one.inPart) ? ', whole or in part' : ''}: ${firstOf(hidden.map((one) => `${name(one.name)} behind ${one.by === one.name ? 'itself' : named(one.by)}`))}. ${ROOM_IN_3D}`, shapes: hidden.map((one) => one.name.id) }, of),
  )
  const through: CheckNote[] = crossed.slice(0, IN_3D_NAMED).map(({ name: node, line }) => inDiagram({ kind: 'name-crossed' as const, message: `In 3D the line of ${nameConnector(view, line)} runs through the name of ${name(node)}. ${sent({ op: 'updateShape', ...within(of), shape: node.id, style: { labelMode: 'billboard' } })} stands the name over its shape.`, shapes: [node.id], connectors: [line.id] }, of))
  const meet: CheckNote[] = met.slice(0, IN_3D_NAMED).map(({ one, other }) => inDiagram({ kind: 'names-meet' as const, message: `In 3D the names of ${name(one)} and ${name(other)} run into each other. ${ROOM_IN_3D}`, shapes: [one.id, other.id] }, of))
  const covered = oneOrSeveral(
    wordsBehind,
    ({ words, by }) => inDiagram({ kind: 'words-behind' as const, message: `In 3D ${named(by)} hides the words of ${nameConnector(view, words)}. ${ALONG_LINE}`, shapes: [by.id], connectors: [words.id] }, of),
    () => inDiagram({ kind: 'words-behind' as const, message: `In 3D the words of ${wordsBehind.length} connectors are behind shapes: ${firstOf(wordsBehind.map((one) => `${nameConnector(view, one.words)} behind ${named(one.by)}`))}. ${ALONG_LINE}`, shapes: [], connectors: wordsBehind.map((one) => one.words.id) }, of),
  )
  const words = oneOrSeveral(
    onHeads,
    (one) => inDiagram({ kind: 'words-on-head' as const, message: `In 3D the words of ${nameConnector(view, one.words)} lie on the head of ${one.head.id === one.words.id ? 'its own arrow' : `the arrow of ${one.head.id}`}. ${ALONG_LINE}`, shapes: [], connectors: [one.words.id] }, of),
    () => inDiagram({ kind: 'words-on-head' as const, message: `In 3D the words of ${onHeads.length} connectors lie on the head of an arrow: ${onHeads.slice(0, 3).map((one) => one.words.id).join(', ')} and ${onHeads.length - 3} more. ${ALONG_LINE}`, shapes: [], connectors: onHeads.map((one) => one.words.id) }, of),
    IN_3D_NAMED,
  )
  return [...stands, ...hides, ...through, ...meet, ...covered, ...words]
}

/** A picture of the whole diagram that nobody asked a size for. */
const USUAL_PICTURE = { ...PICTURE_SIZE, stage: PICTURE_SIZE, layerNames: true, most: PICTURE_MOST }

/** The names that a picture from that view draws too small to read, as one note. */
function smallNotes(view: ArchDocument, { small, pose }: SeenIn3d, of: ID | undefined): CheckNote[] {
  const said = smallNamesSaid(view, { small: small(), pose }, USUAL_PICTURE, `in a picture of ${PICTURE_SIZE.width} x ${PICTURE_SIZE.height} px`, ({ node }) => name(node))
  return said ? [inDiagram({ kind: 'small-in-3d' as const, message: `In 3D the${said.message.slice('The'.length)}`, shapes: said.names.map(({ node }) => node.id) }, of)] : []
}

/** The places that notes give to labels: each was tried, and lays its label on no shape. */
const places = new WeakMap<CheckNote, LabelPlace>()

/** Where a label is to stand along its connector. */
export type LabelPlace = NonNullable<CrowdedWords['cure']>

/** The place along its connector that a note gives a label; undefined for a note that gives none. */
export const placeGiven = (note: CheckNote): LabelPlace | undefined => places.get(note)

/** A note with the place that it gives a label, where it gives one. */
const giving = (cure: LabelPlace | null | undefined, note: CheckNote): CheckNote => {
  if (cure) places.set(note, cure)
  return note
}

/** The labels of connectors that read as one in either view, and those that nearly touch something in the flat view, as notes. Two that lie on each other in the flat view are a finding (./check.ts), and none of these. */
function closeLabelNotes(judged: ArchDocument, view: ArchDocument, eye: SeenIn3d['eye'], of: ID | undefined, reading: CheckSteps): CheckNote[] {
  // Both views of the diagram are looked at, so that what takes two labels apart in one crowds none in the other.
  const above: Sight = { view: judged, routes: exactRoutes(judged), eye: null }
  const from: Sight | null = eye && { view, routes: exactRoutes(view), eye }
  const taken = visibleNodes(judged)
    .filter((node) => node.kind !== 'text' && (node.kind !== 'zone' || node.rotation % 90 === 0))
    .map((node) => (node.kind === 'zone' ? { node, box: footprintBounds(node), body: null } : { node, box: bodyOf(node), body: shrink(bodyOf(node), SLACK) }))
  const crowds = crowdedWords(above, from, taken.flatMap(({ body }) => body ?? []), IN_3D_NAMED, { steps: reading, told: overIn(above, reading) })
  const way = (cure: (typeof crowds)[number]['cure'], what: string): string => (cure ? `${sent({ op: 'updateConnector', ...within(of), ...cure })} takes ${what} apart.` : 'More room between their shapes, or fewer words.')
  const crowded = crowds.map(({ one, other, in3d, cure }) => giving(cure, inDiagram({ kind: 'labels-crowded' as const, message: `${in3d ? 'In 3D the' : 'The'} labels of ${nameConnector(judged, one)} and ${nameConnector(judged, other)} stand so close that they read as one. ${way(cure, 'them')}`, shapes: [], connectors: [one.id, other.id] }, of)))
  const close = labelsNear(above, from, taken, crowds.flatMap(({ cure }) => cure ?? []), IN_3D_NAMED - crowded.length, reading)
  const near = close.map(({ one, other, cure }): CheckNote => {
    const label = nameConnector(judged, one)
    if ('source' in other) return giving(cure, inDiagram({ kind: 'label-near' as const, message: `The labels of ${label} and ${nameConnector(judged, other)} nearly touch. ${way(cure, 'them')}`, shapes: [], connectors: [one.id, other.id] }, of))
    return giving(cure, inDiagram({ kind: 'label-near' as const, message: `The label of ${label} nearly touches ${other.kind === 'zone' ? 'the edge of ' : ''}${name(other)}. ${way(cure, 'the two')}`, shapes: [other.id], connectors: [one.id] }, of))
  })
  return [...crowded, ...near, ...wordsOnLineNotes(above, of, [...crowds, ...close].flatMap(({ cure }) => cure ?? []), reading)]
}

/** The labels that lie on the line of another connector in the flat view, as notes. `placed`: the places that were said for labels before these. */
function wordsOnLineNotes(above: Sight, of: ID | undefined, placed: readonly LabelPlace[], reading: CheckSteps): CheckNote[] {
  const { view } = above
  const found = onLines(above, reading)
  const connectors = Object.keys(view.edges).length
  const aTry = connectors * routeSteps(Object.keys(view.nodes).length, connectors)
  const edges = { ...view.edges }
  for (const { connector, labelAlong } of placed) edges[connector] = { ...edges[connector], labelAlong }
  const said = new Set(placed.map(({ connector }) => connector))
  /** The free place for a label: null where there is none, undefined where none was looked for. */
  const placeFor = (id: ID): LabelPlace | null | undefined => {
    if (said.has(id) || connectors > TRIED_AT_MOST || !reading.count(aTry)) return undefined
    const [labelAlong] = roomOnLine({ ...view, edges: { ...edges } }, id, true)
    if (labelAlong === undefined) return null
    edges[id] = { ...edges[id], labelAlong }
    return { connector: id, labelAlong }
  }
  return oneOrSeveral(
    found,
    ({ one, line }) => {
      const place = placeFor(one.id)
      return giving(place, inDiagram({ kind: 'words-on-line' as const, message: `The words of ${nameConnector(view, one)} lie on the line of ${nameConnector(view, line)}. ${place ? `${sent({ op: 'updateConnector', ...within(of), ...place })} then lies on no other line.` : place === null ? 'No place along its own line is free: make room, or use fewer words.' : ALONG_LINE}`, shapes: [], connectors: [one.id, line.id] }, of))
    },
    () => inDiagram({ kind: 'words-on-line' as const, message: `The words of ${found.length} connectors lie on the line of another: ${firstOf(found.map(({ one, line }) => `${one.id} on ${line.id}`))}. ${ALONG_LINE}`, shapes: [], connectors: found.map(({ one }) => one.id) }, of),
    IN_3D_NAMED,
  )
}

/**
 * What a reader cannot read, as notes: in the flat view and in 3D two labels that read as one (./crowdedWords.ts),
 * and in 3D alone what ./hiddenIn3d.ts finds. In 3D the layers stand over one another
 * wherever the flat view draws them, so a drawing whose layers are laid apart is read here as the file has it.
 * `in3d`: from which view 3D was judged, left out where it was not. `reading` counts the work.
 * @throws CheckStopped where `reading` is spent
 */
function notesOfReading(flat: ArchDocument, diagram: ID | null, judged: ArchDocument, reading: CheckSteps): ReadIn {
  const apart = flat.settings.layersApart === true
  const view = apart ? opened(flat, diagram) : judged
  if (!view) return { notes: [] }
  const seen = hiddenIn3d(view, exactRoutes(view), PICTURE_SIZE, undefined, reading)
  const of = diagram ?? undefined
  const notes = [...hiddenNotes(view, seen, of), ...smallNotes(view, seen, of), ...closeLabelNotes(judged, view, seen.eye, of, reading)]
  return { notes, ...(seen.eye ? { in3d: startViewOf(view.views) ? ('start' as const) : ('usual' as const) } : seen.pose && namesStandLow(view, seen.pose) ? { low: true as const } : {}) }
}

/**
 * `notesOfReading`, or null where they are left out: the check has not the steps left for them, or `reading` is
 * spent. A note stops no check: the findings are the same with it and without.
 */
export function readOrLeftOut(flat: ArchDocument, diagram: ID | null, judged: ArchDocument, steps: CheckSteps, reading: CheckSteps): ReadIn | null {
  const crossed = flat.settings.layersApart ? STEPS_OF_TWO_CONNECTORS * Object.keys(judged.edges).length ** 2 : 0
  if (reading.spent || steps.left < STEPS_OF_A_NAME_IN_3D * Object.keys(judged.nodes).length + crossed) return null
  return withinSteps(() => notesOfReading(flat, diagram, judged, reading))
}
