import { createScenario, factoryOf } from '../../model/factory'
import { lettersOf } from '../../model/letters'
import type { ArchDocument, ID, NodeItem, NodeRef, Scenario, ScenarioStep } from '../../model/types'
import { nameOf } from '../../model/unwrap'
import { FACTORY_LIMITS } from '../../model/validate'

/**
 * From the messages of a sequence to steps: the fourth way to the steps of a story, beside the path of a run,
 * a way on and a selection (steps.ts). A sequence that was drawn as shapes, with one connector for each sender
 * and receiver, is told in the order of its messages: one message, one step. Pure: nothing here writes what it
 * is given, and nothing is put in the document.
 */

/** One message of a sequence, by the ids of the drawing it was drawn as. */
export interface SequenceMessage {
  /** The shape that sends and the shape that receives, in the main diagram: the same one for a message to itself. */
  from: ID
  to: ID
  /** The connector drawn from the sender to the receiver. A message to itself has none. */
  edge?: ID
  /** What the message says. May be empty. */
  words: string
}

/** `text` as it is, or its first whole letters where it is longer than `limit` characters: a letter of several characters is kept or left out whole. */
function cutAtLetter(text: string, limit: number): string {
  if (text.length <= limit) return text
  let cut = ''
  for (const letter of lettersOf(text)) {
    if (cut.length + letter.length > limit) break
    cut += letter
  }
  return cut
}

/** The caption of a message: who, then its words where it has any, as long as a caption may be at the most. */
const captionOf = (who: string, words: string): string => cutAtLetter(words === '' ? who : `${who}: ${words}`, FACTORY_LIMITS.text)

/**
 * The step of one message, or nothing where the message names a shape the drawing has not, or no connector
 * of the drawing that runs from its sender to its receiver. `workAt`: the shape the last hop arrived at.
 */
function stepOf(doc: ArchDocument, message: SequenceMessage, id: ID, workAt: ID | undefined): ScenarioStep | undefined {
  const shape = (node: ID): NodeItem | undefined => (Object.hasOwn(doc.nodes, node) ? doc.nodes[node] : undefined)
  const from = shape(message.from)
  const to = shape(message.to)
  if (!from || !to) return undefined
  if (from === to) {
    const at: NodeRef = { node: from.id }
    return { id, hops: [], say: captionOf(nameOf(from), message.words), at, lights: [{ ...at }] }
  }
  const edge = message.edge !== undefined && Object.hasOwn(doc.edges, message.edge) ? doc.edges[message.edge] : undefined
  if (!edge || edge.source.nodeId !== from.id || edge.target.nodeId !== to.id) return undefined
  const step: ScenarioStep = { id, hops: [{ edge: edge.id }], say: captionOf(`${nameOf(from)} to ${nameOf(to)}`, message.words) }
  if (workAt !== undefined && workAt !== from.id) step.startsAgain = true
  return step
}

/** The first of s1, s2 and on that no scenario of the document has. */
function freeScenarioId(doc: ArchDocument): ID {
  const taken = new Set(factoryOf(doc).scenarios.map((scenario) => scenario.id))
  let count = 1
  while (taken.has(`s${count}`)) count += 1
  return `s${count}`
}

/**
 * The messages of a sequence as one scenario called `name`, and how many of them it does not tell.
 *
 * A message is a step of one hop along its connector, with the caption "Sender to Receiver: the words". Where
 * its sender is not the shape the last hop arrived at, the step starts the work again there. A message of a
 * shape to itself moves nothing: its caption, "Sender: the words", is at the shape, which the step lights.
 *
 * The scenario sends one piece of work, lists no start and stores nothing of a run, so a drawing that said
 * nothing of work says nothing with it. Its id and the ids of its steps (st1, st2 and on) are dealt by
 * counting: the same document and messages make the same scenario.
 *
 * A scenario holds 400 steps at the most: the messages after the 400th step are counted and not told, and so
 * is a message that has no step (`stepOf`).
 */
export function sequenceSteps(doc: ArchDocument, messages: readonly SequenceMessage[], name: string): { scenario: Scenario; untold: number } {
  const steps: ScenarioStep[] = []
  let workAt: ID | undefined
  for (const message of messages) {
    if (steps.length === FACTORY_LIMITS.steps) break
    const step = stepOf(doc, message, `st${steps.length + 1}`, workAt)
    if (!step) continue
    steps.push(step)
    if (step.hops.length > 0) workAt = message.to
  }
  return { scenario: { ...createScenario({ name, steps }), id: freeScenarioId(doc) }, untold: messages.length - steps.length }
}
