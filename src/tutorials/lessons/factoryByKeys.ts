import { createDocument, createNode } from '../../model/defaults'
import { hasLoad } from '../../model/factory'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { FOOT_WORDS } from '../cardFoot'
import { connectorsFrom, selectionIs } from '../facts'
import type { Act, Check, Facts, Place, Task, Tutorial } from '../types'
import { addedLayerAbove, beganToPlay, heightOf, layerOf, playsOn, readsLoad } from './shared/facts'
import { rowOf } from './shared/row'

/**
 * "A factory from the keyboard": six shapes on two layers, joined as they are added, seen one above the other in
 * 3D and run, by the key of the list of commands, Tab, Enter and Esc: a whole factory, across layers too, is
 * built from the keyboard by someone who knows few shortcuts. AI
 * factory, Build, flat, on a drawing of one shape, a person named Customer. Its sentences are what a presenter
 * says in front of a room.
 *
 * Each task was carried out by real keys in the app before it was written down. What the app does that the
 * tasks stand on: with one shape selected, a shape picked in the list lands beside it within the list's own
 * Enter, joined to it, on the layer in hand, and is the selected one from then on (the rule is in
 * src/commands/palette/pickLands.ts); its name is open as it lands: a name typed is kept with Enter, and Enter
 * or Esc alone keeps the name it came with;
 * "Add layer above" keeps the selection, so the reviewer is joined to CI across the two layers; and Tab, pressed
 * on the last shape of the line, starts again at the first and follows the connectors.
 *
 * It begins flat, where the stage names the layer in hand, and stands the two layers one above the other in 3D
 * before it runs: flat, a connector across two layers looks like every other. Esc lets go of the mark first: the
 * bar of a marked shape would lie across the layers and cover the first shape of the line.
 *
 * A presenter may give any shape a name of their own: a task is done by the KIND of its shapes, its ring finds
 * its shape by that kind, and a sentence names such a shape by what it is ("the reviewer").
 *
 * A new shape is joined to the marked one, so each task that adds one builds on the mark the task before left.
 * Where that is lost (Esc, an Undo, another shape dropped, a name typed with no name open, Tab back to a shape
 * of the lower layer once the new layer is there) the card says one sentence and offers "Put it back" (`ground`),
 * for as long as the drawing stays so.
 *
 * A way back (Reviewer to Coding agent, by "Connect this shape to…") is NOT taught: such a connector is drawn
 * through CI, over the two connectors there, flat and in 3D, so a room would read it as an arrow with two heads
 * between Coding agent and CI. It becomes a task once a way back is drawn as a line of its own.
 */

/** The kinds of the catalogue the factory is made of, in the order of its line. Each is in it once, so a shape is known by its kind whatever a person names it. */
const KIND = { customer: 'person', triage: 'triage-agent', queue: 'queue', coder: 'agent', ci: 'ci-pipeline', reviewer: 'reviewer' } as const
type Kind = (typeof KIND)[keyof typeof KIND]

/** Where the ring stands for a shape of the line: round the shape of that kind. `shape` is the name the lesson's own keys leave on it. */
const ringed = (shape: string, kind: Kind): Place => ({ shape, kind })

/** One shape, a person named Customer: where the line begins. */
function drawing(): ArchDocument {
  const doc = createDocument('Practice: A factory from the keyboard')
  const customer = createNode({ layerId: doc.groundLayerId, concept: KIND.customer, label: 'Customer' })
  doc.nodes[customer.id] = customer
  return doc
}

const ofKind = (facts: Pick<Facts, 'doc'>, kind: Kind): NodeItem[] => Object.values(facts.doc.nodes).filter((shape) => shape.concept === kind)

/** A shape of one kind stands joined from a shape of another. */
function standsJoined(facts: Pick<Facts, 'doc'>, from: Kind, to: Kind): boolean {
  const arrives = (id: ID): boolean => facts.doc.nodes[id]?.concept === to
  return ofKind(facts, from).some((source) => connectorsFrom(facts, source.id).some((way) => arrives(way.target.nodeId)))
}

/** It stands joined so, and no name is being typed any more. */
const joined = (facts: Pick<Facts, 'doc' | 'ui'>, from: Kind, to: Kind): boolean => facts.ui.editing === null && standsJoined(facts, from, to)

/** How high the layer of the first shape of a kind lies; -1 where the drawing has none. */
const layerOfKind = (facts: Pick<Facts, 'doc'>, kind: Kind): number => layerOf(facts, ofKind(facts, kind)[0] ?? null)

/** The reviewer stands joined from what checks the work, on a higher layer: the connector goes from one layer to the other. */
const reviewerAbove = (facts: Pick<Facts, 'doc'>): boolean => standsJoined(facts, KIND.ci, KIND.reviewer) && layerOfKind(facts, KIND.reviewer) > layerOfKind(facts, KIND.ci)

/** A shape of this kind, and nothing else, is the marked one. */
function marked(facts: Pick<Facts, 'doc' | 'ui'>, kind: Kind): boolean {
  const { nodeIds, edgeIds } = facts.ui.selection
  return nodeIds.length === 1 && edgeIds.length === 0 && facts.doc.nodes[nodeIds[0]]?.concept === kind
}

/** The one sentence of a card whose task cannot build on the drawing as it stands. It names the button the card has then. */
const OFF_ITS_GROUND = `The mark or the drawing is not as this task needs it: “${FOOT_WORDS.putBack}” sets it right.`

/** What a task builds on, with that sentence. */
const buildsOn = (holds: Check): NonNullable<Task['ground']> => ({ holds, say: OFF_ITS_GROUND })

/**
 * What a task that adds the next shape of the line builds on: the shape before it is the marked one, and no other,
 * until the new shape stands joined from it. With the mark lost, or on another shape, the new shape would land on
 * its own, or joined to that other.
 */
const addsAfter = (from: Kind, to: Kind): NonNullable<Task['ground']> => buildsOn((now) => marked(now, from) || standsJoined(now, from, to))

/** The run on the stage is of the scenario's one piece of work, and worked out: what `readsLoad` asks of all its work. */
const readsLead = (facts: Pick<Facts, 'run'>): boolean => facts.run.status === 'ready' && facts.run.run?.part === 'lead'

/**
 * Simulate is open and shows the run it plays for the scenario in hand: all the work the scenario sends, or its
 * one piece where it sends no more. The practice drawing's own scenario sends a working day. A keyboard whose
 * slash is on the row of digits makes a scenario of one piece with the first slash it types (that key is another
 * command's in AI factory, and the app cannot know the keyboard before it): the lesson is finished on it too.
 */
const simulateShowsItsRun: Check = (now) => now.ui.factoryView === 'simulate' && (hasLoad(now.scenario) ? readsLoad(now) : readsLead(now))

/** The key that moves the mark to the next shape: with none marked, and from the last shape of the line, the first. */
const NEXT: Act = { run: 'select.next' }

/** The keys that take a row of the list of commands: the list's key, a word, Enter. */
const fromList = (word: string): Act[] => [{ run: 'help.palette' }, { type: word }, { press: 'Enter' }]

/** The keys that add the next shape of the line: the list's Enter lands it joined, its name open; then the name typed and Enter, or Esc, which keeps the name it came with. */
const adding = (word: string, name?: string): Act[] => [...fromList(word), ...(name === undefined ? [{ press: 'Escape' } as const] : [{ type: name }, { press: 'Enter' } as const])]

export const tutorial: Tutorial = {
  ...rowOf('factoryByKeys'),
  drawing,
  opens: { view: 'build', mode: '2d' },
  tasks: [
    {
      id: 'start',
      say: 'Press {select.next} until Customer is marked. The next shape you add will be joined to it.',
      point: ringed('Customer', KIND.customer),
      keys: [NEXT],
      done: (now) => marked(now, KIND.customer),
    },
    {
      id: 'pick',
      say: 'Press {help.palette}, type “triage”, press {key:Enter}: a triage agent lands joined to Customer. Press {key:Escape} to keep its name.',
      then: 'The new shape is the marked one now: the next will be joined to it. Every shape and command is found this way.',
      point: { place: 'rail.palette' },
      keys: adding('triage'),
      done: (now) => joined(now, KIND.customer, KIND.triage),
      ground: addsAfter(KIND.customer, KIND.triage),
    },
    {
      id: 'queue',
      say: 'The same again: {help.palette}, type “queue”, {key:Enter}, then {key:Escape}.',
      then: 'One key takes it from the list and lands it, joined. The other keeps its name.',
      point: ringed('Triage agent', KIND.triage),
      keys: adding('queue'),
      done: (now) => joined(now, KIND.triage, KIND.queue),
      ground: addsAfter(KIND.triage, KIND.queue),
    },
    {
      id: 'agent',
      say: 'Now an AI agent: {help.palette}, “ai agent”, {key:Enter}, then type “Coding agent” and press {key:Enter}.',
      point: ringed('Queue', KIND.queue),
      keys: adding('ai agent', 'Coding agent'),
      done: (now) => joined(now, KIND.queue, KIND.coder),
      ground: addsAfter(KIND.queue, KIND.coder),
    },
    {
      id: 'ci',
      say: 'And what checks its work: {help.palette}, “ci”, {key:Enter}, then type “CI” and press {key:Enter}.',
      then: 'One Undo would take the new shape, its connector and its name together.',
      point: ringed('Coding agent', KIND.coder),
      keys: adding('ci', 'CI'),
      done: (now) => joined(now, KIND.coder, KIND.ci),
      ground: addsAfter(KIND.coder, KIND.ci),
    },
    {
      id: 'layer',
      say: 'Now a second layer: press {help.palette}, type “add layer above” and press {key:Enter}.',
      then: 'The stage names the new layer: the next shape goes there.',
      // The button that does the same, over the list of layers: the new layer shows in that list too.
      point: { place: 'side.addLayer' },
      keys: fromList('add layer above'),
      done: addedLayerAbove,
      // "Add layer above" keeps the mark: the reviewer will be joined to what is marked now.
      ground: buildsOn((now) => marked(now, KIND.ci)),
    },
    {
      id: 'reviewer',
      say: 'Add who reviews it: {help.palette}, “reviewer”, {key:Enter}, then {key:Escape}. It lands on the new layer, joined to CI.',
      point: ringed('CI', KIND.ci),
      keys: adding('reviewer'),
      done: (now) => now.ui.editing === null && reviewerAbove(now),
      // The new layer is still the one in hand: Tab back to a shape of the lower layer takes that layer in hand again.
      ground: buildsOn((now) => (marked(now, KIND.ci) && heightOf(now, now.ui.activeLayerId) > layerOfKind(now, KIND.ci)) || reviewerAbove(now)),
    },
    {
      id: 'walk',
      say: 'Press {select.next} until the reviewer is marked again: the mark starts at Customer and follows the connectors.',
      point: ringed('Customer', KIND.customer),
      // The key itself, as the first task has it: one press to Customer, five more along the line.
      keys: [NEXT, NEXT, NEXT, NEXT, NEXT, NEXT],
      // From where the line begins to where it ends: the mark on Reviewer as the task begins is not it.
      done: [(now) => marked(now, KIND.customer), (now) => marked(now, KIND.reviewer)],
    },
    {
      id: 'stack',
      say: 'Press {tool.cancel}: no shape is marked now. Then {help.palette}, type “3d”, {key:Enter}: the two layers stand one above the other.',
      then: 'The reviewer stands on the upper layer, and its connector comes up to it from CI.',
      point: { place: 'top.mode' },
      keys: [{ run: 'tool.cancel' }, ...fromList('3d')],
      done: (now) => now.ui.viewMode === '3d' && selectionIs(now, []),
    },
    {
      id: 'simulate',
      say: 'Now run it: {help.palette}, type “simulate”, {key:Enter}.',
      // No verdict is quoted: the same six shapes built again have other ids and other luck, and now and then another verdict.
      then: '{view:simulate} worked a working day out. Its card says whether your factory keeps up, or where it falls behind.',
      point: { place: 'views.simulate' },
      keys: fromList('simulate'),
      done: simulateShowsItsRun,
    },
    {
      id: 'play',
      say: 'Press {help.palette}, type “play”, {key:Enter}: the work travels your factory, from layer to layer.',
      point: { command: 'run.toggle' },
      keys: fromList('play'),
      done: [beganToPlay, playsOn],
    },
  ],
  end: 'Built and run from the keyboard. What {view:simulate}’s card says of it is where a design session begins.',
}
