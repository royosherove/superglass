import { planTurn, shapeOfTurn, someOf, turnedSays } from '../factory/build'
import { readFactory } from '../factory/engine'
import { getRoutes } from '../geometry/routing'
import { insideShape } from '../model/insideEnds'
import { leftTheirLine, reversedInPlace, sidesWritten } from '../model/reverse'
import type { ArchDocument, EdgeEnd, EdgeItem, EdgeStyle, ID, NodeItem } from '../model/types'
import { bendsAsideOf } from '../scene/handles/laterShape'
import { edgesWithin } from '../scene/interaction/zones'
import { useDoc } from '../store/docStore'
import { withShapesOnStage } from '../store/shapeOnStage'
import { useUI } from '../store/uiStore'
import { nameOf } from '../ui/inside/ends'
import { FIELD_WORDS } from '../ui/inside/words'
import { shortName } from '../ui/phases/words'
import { currentDoc, selectedEdges, toast, untoast } from './context'
import { getCommand, shortcutLabel } from './registry'

/**
 * "Reverse connector direction": the app's one act that turns connectors round, its one name, and what it says
 * when it has run. The rule of a turn is the model's (`reversedInPlace`, which is handed the router), and what a
 * turn does to a run is Build's pure half's (`planTurn`): no line of either is written here.
 */

/** The command's name at every door: the list of commands, the bars' tooltip, the Design tab's button. */
export const REVERSE_TITLE = 'Reverse connector direction'

/**
 * What a connector's arrowheads show of the way it goes: `plain` where a head at its end, or two heads that
 * differ, show it; else what a person would look for and not see.
 */
type Heads = 'plain' | 'none' | 'same' | 'startOnly'

/** A turned connector as its message needs it: read from the drawing after the turn, nothing of a store in it. */
export interface Turned {
  /** The shapes it now goes from and to, each as a message says a name (`nameSaid`): on one line, cut where it is long. */
  from: string
  to: string
  /** It goes from a shape to that same shape: "from" and "to" say nothing of it. */
  loop: boolean
  heads: Heads
  /** The shapes inside that its ends name now, where they name one: a way in became a way out. */
  comesOutOf: string | undefined
  goesInAt: string | undefined
  /** Its line is drawn elsewhere than before the turn: nothing could hold it. */
  lineMoved: boolean
  /** The shapes at which the turn wrote its end on a side, to hold its line: that end chose its side before. */
  sideWrittenAt: readonly string[]
}

function headsOf({ arrowStart, arrowEnd }: Pick<EdgeStyle, 'arrowStart' | 'arrowEnd'>): Heads {
  if (arrowStart === arrowEnd) return arrowEnd === 'none' ? 'none' : 'same'
  return arrowEnd === 'none' ? 'startOnly' : 'plain'
}

/** A shape's name as a message of a turn says it: on one line, and cut as the app cuts a name where room is short. A label is as long as a person made it. */
const nameSaid = (shape: NodeItem): string => shortName(nameOf(shape))

/** What the message says of a connector of the open diagram, as it stands, by the names that the shapes have in `doc`; `lineMoved` and `sidesAt`, its ends that the turn wrote on a side, are the model's answers for it. */
function turnedOf(doc: ArchDocument, edge: EdgeItem, lineMoved: boolean, sidesAt: ReadonlyArray<'source' | 'target'>): Turned {
  const inside = (end: EdgeEnd): string | undefined => {
    const shape = insideShape(doc, doc, end)
    return shape && nameSaid(shape)
  }
  return {
    from: nameSaid(doc.nodes[edge.source.nodeId]),
    to: nameSaid(doc.nodes[edge.target.nodeId]),
    loop: edge.source.nodeId === edge.target.nodeId,
    heads: headsOf(edge.style),
    comesOutOf: inside(edge.source),
    goesInAt: inside(edge.target),
    lineMoved,
    sideWrittenAt: sidesAt.map((end) => nameSaid(doc.nodes[edge[end].nodeId])),
  }
}

const HEADS_SAY: Record<Heads, string | undefined> = {
  plain: undefined,
  none: 'It has no arrowhead: nothing shows which way it goes.',
  same: 'It has the same arrowhead at both ends: nothing shows which way it goes.',
  startOnly: 'Its only arrowhead is at its start: it points against the way it goes.',
}

/** "3 of them have …", and in the singular for one. */
function ofThem(count: number, one: string, several: string): string | undefined {
  if (count === 0) return undefined
  return `${count} of them ${count === 1 ? one : several}`
}

/** "comes out of Lint", in the words of the panel's field for that end; nothing where the end names no shape inside. */
function wayAt(end: keyof typeof FIELD_WORDS, shape: string | undefined): string[] {
  return shape === undefined ? [] : [`${FIELD_WORDS[end].toLowerCase()} ${shape}`]
}

/** The most connectors between the selected shapes that a message names one by one. */
const NAMED_BETWEEN = 3

/**
 * What was turned. With shapes alone selected the key took the connectors between them, which nobody pointed
 * at: the message says so, and which they were while they are few.
 */
function whatWasTurned(all: readonly Turned[], between: boolean): string {
  const goes = (one: Turned) => (one.loop ? `the connector from ${one.from} to itself` : `${one.from} to ${one.to}`)
  if (all.length === 1 && all[0].loop) return `Reversed ${goes(all[0])}.`
  if (all.length === 1) return `Reversed${between ? ' the connector between the selected shapes' : ''}: it now goes from ${goes(all[0])}.`
  if (!between) return `Reversed ${all.length} connectors.`
  return `Reversed the ${all.length} connectors between the selected shapes${all.length <= NAMED_BETWEEN ? `: ${someOf(all.map(goes))}` : ''}.`
}

/** The way back for an end that a turn wrote on a side: the command that lets ends choose their sides again, by its name in the panel. */
function givesEndsBack(): string {
  const title = getCommand('edge.endsAuto')?.title
  return title === undefined ? '.' : `: “${title}” gives that back.`
}

/** One connector's ends that the turn wrote on a side: which, and the way back. */
function saysOfSides(at: readonly string[]): string | undefined {
  if (at.length === 0) return undefined
  return `${at.length === 1 ? `Its end at ${at[0]} no longer attaches` : 'Its ends no longer attach'} automatically, so that its line stays${givesEndsBack()}`
}

/** One connector: a line that moved, ends that were written on a side, what its arrowheads do not show, and the shapes inside its ends name now. */
function saysOfOne(one: Turned): Array<string | undefined> {
  const ways = [...wayAt('source', one.comesOutOf), ...wayAt('target', one.goesInAt)]
  return [one.lineMoved ? 'Its line could not stay where it was.' : undefined, saysOfSides(one.sideWrittenAt), HEADS_SAY[one.heads], ways.length > 0 ? `It now ${ways.join(' and ')}.` : undefined]
}

/** Several: how many of them moved, how many have an end written on a side, how many a person will not see turn or now go another way into a shape. */
function saysOfSeveral(all: readonly Turned[]): Array<string | undefined> {
  const moved = all.filter((one) => one.lineMoved).length
  const sided = all.filter((one) => one.sideWrittenAt.length > 0).length
  const unseen = all.filter((one) => one.heads === 'none' || one.heads === 'same').length
  const inside = all.filter((one) => one.comesOutOf !== undefined || one.goesInAt !== undefined).length
  return [
    ofThem(moved, 'could not keep its line where it was.', 'could not keep their lines where they were.'),
    ofThem(sided, `has an end that no longer attaches automatically, so that its line stays${givesEndsBack()}`, `have ends that no longer attach automatically, so that their lines stay${givesEndsBack()}`),
    ofThem(unseen, 'has no arrowhead or the same at both ends: nothing shows which way it goes.', 'have no arrowhead or the same at both ends: nothing shows which way they go.'),
    ofThem(inside, 'now goes in or comes out at a shape inside.', 'now go in or come out at a shape inside.'),
  ]
}

/**
 * What a turn says: what was turned, which lines it moved, which ends it wrote on a side, what of it cannot be seen, and the way back. `undo`: the key of Undo, where
 * it has one. `between`: no connector was selected, and the turn took the connectors between the selected shapes.
 */
export function reversedSays(turned: readonly Turned[], undo: string | undefined, between = false): string {
  const one = turned.length === 1
  const said = one ? saysOfOne(turned[0]) : saysOfSeveral(turned)
  return [whatWasTurned(turned, between), ...said, `${undo ?? 'Undo'} turns ${one ? 'it' : 'them'} back.`].filter((sentence) => sentence !== undefined).join(' ')
}

/** What the last turn said, while it may still be up: what it did and, in AI factory, what that did to a run. */
let lastSaid: readonly string[] = []

/**
 * Says what a turn did, in the place of what the turn before it said: where a connector “now goes” is over
 * with the next turn, and two such messages on the stage would say two ways at once. The first message is the
 * turn's own; what it did to a run follows as a second.
 */
function sayTurned(says: readonly string[]): void {
  for (const earlier of lastSaid) if (!says.includes(earlier)) untoast(earlier)
  says.forEach((sentence, at) => toast(sentence, at === 0 ? 'success' : undefined))
  lastSaid = says
}

/** Ends the watch for the last turn being taken back. */
let endWatch: () => void = () => {}

/**
 * The message names Undo as the way back. Once that takes the turn back, “it now goes from…” is no longer so
 * and invites a second Undo, which would take back something else: the message goes with the turn. Any other
 * change of the drawing ends the watch, for the turn then stands and so does what was said of it.
 */
function unsayWhenTurnedBack(): void {
  endWatch()
  const turned = currentDoc()
  endWatch = useDoc.subscribe(({ doc, future }) => {
    if (doc === turned) return
    // Undo keeps the drawing it left as the first thing Redo brings back.
    if (future[0] === turned) lastSaid.forEach(untoast)
    endWatch()
  })
}

/**
 * The connectors a turn takes: every selected connector of the open diagram, whatever else is selected; with
 * none selected, the connectors that run between the selected shapes (a connector made by keys leaves its
 * shapes selected, not itself).
 */
export function connectorsToTurn(): { edges: EdgeItem[]; between: boolean } {
  const selected = selectedEdges()
  if (selected.length > 0) return { edges: selected, between: false }
  return { edges: edgesWithin(currentDoc(), useUI.getState().selection.nodeIds), between: true }
}

/**
 * Turns them round, in one undo step, and says what it did. In AI factory the turn changes what connectors are
 * in a run: what follows is asked before anything is laid, the looks are laid in the same step, and a second
 * message says it. In Basic a connector's look is never read from a run, and nothing of a run is said.
 */
export function reverseConnectors(): void {
  const { edges, between } = connectorsToTurn()
  if (edges.length === 0) return
  const before = currentDoc()
  const turns = reversedInPlace(before, edges.map((edge) => edge.id), getRoutes)
  const plan = useUI.getState().appMode === 'factory' ? planTurn(before, before, before.openDiagramId ?? null, turns, readFactory) : undefined
  useDoc.getState().apply((draft) => {
    for (const [id, turn] of turns) Object.assign(draft.edges[id], turn)
    for (const [id, look] of Object.entries(plan?.looks ?? {})) Object.assign(draft.edges[id], look)
  }, { placesOfFile: true })
  const moved = new Set(leftTheirLine(before, turns, getRoutes))
  const doc = currentDoc()
  // What is said names each shape as the stage draws it.
  const drawn = withShapesOnStage(doc)
  // The line of the file is not what the stage draws while a phase is shown that draws an end of the connector elsewhere: nothing is said of that line.
  const lineSeen = (id: ID): boolean => bendsAsideOf(id) === undefined
  const ofTheTurn = reversedSays(
    edges.map((edge) => turnedOf(drawn, doc.edges[edge.id], lineSeen(edge.id) && moved.has(edge.id), lineSeen(edge.id) ? sidesWritten(edge, turns.get(edge.id)!) : [])),
    shortcutLabel('edit.undo'),
    between,
  )
  const ofARun = plan ? turnedSays(plan, (id, inside) => nameSaid(shapeOfTurn(drawn, drawn, id, inside))) : ''
  sayTurned(ofARun === '' ? [ofTheTurn] : [ofTheTurn, ofARun])
  unsayWhenTurnedBack()
}
