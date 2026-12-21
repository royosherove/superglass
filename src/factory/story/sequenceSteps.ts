import { createScenario, factoryOf } from '../../model/factory'
import { lettersOf } from '../../model/letters'
import type { ArchDocument, ID, NodeItem, NodeRef, Scenario, ScenarioStep } from '../../model/types'
import { nameOf } from '../../model/unwrap'
import { FACTORY_LIMITS } from '../../model/validate'

/**
 * From the messages of a sequence to steps: the fourth way to the steps of a story, beside the path of a run,
 * a way on and a selection (steps.ts). A sequence that was drawn as shapes, with one connector for each sender
 * and receiver, is told in the order of its messages and of the captions between them: one message or one
 * caption, one step. Pure: nothing here writes what it is given, and nothing is put in the document.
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

/** Words between the messages of a sequence that move nothing, by the ids of the drawing. */
export interface SequenceCaption {
  /** What the caption says, whole. */
  words: string
  /** The shapes that it is said at, in the main diagram: of these the first `CAPTION_LIGHTS` that differ are read. None: the words stand alone. */
  at: readonly ID[]
}

/** The shapes that one caption lights at the most: it stands at the first of them. */
const CAPTION_LIGHTS = 2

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

/** What a message says in a story: who, then its words where it has any. */
const messageSays = (who: string, words: string): string => (words === '' ? who : `${who}: ${words}`)

/** The shape of the drawing under an id, or nothing: a name that every object inherits is no shape. */
const shapeOf = (doc: ArchDocument, node: ID): NodeItem | undefined => (Object.hasOwn(doc.nodes, node) ? doc.nodes[node] : undefined)

/**
 * The step of one caption: it travels nothing, says the words as long as a caption may be at the most, stands
 * at the first shape that the caption names and lights the first `CAPTION_LIGHTS` of them that differ. A
 * caption that names no shape is its words alone. Nothing where one of the shapes read is not in the drawing.
 */
function captionStep(doc: ArchDocument, caption: SequenceCaption, id: ID): ScenarioStep | undefined {
  const lights: NodeRef[] = []
  for (const node of caption.at) {
    if (lights.some((light) => light.node === node)) continue
    const shape = shapeOf(doc, node)
    if (!shape) return undefined
    if (lights.push({ node: shape.id }) === CAPTION_LIGHTS) break
  }
  const step: ScenarioStep = { id, hops: [], say: cutAtLetter(caption.words, FACTORY_LIMITS.text) }
  return lights.length === 0 ? step : { ...step, at: { ...lights[0] }, lights }
}

/**
 * The step of one message, or nothing where the message names a shape the drawing has not, or no connector
 * of the drawing that runs from its sender to its receiver. `workAt`: the shape the last hop arrived at.
 */
function messageStep(doc: ArchDocument, message: SequenceMessage, id: ID, workAt: ID | undefined): ScenarioStep | undefined {
  const from = shapeOf(doc, message.from)
  const to = shapeOf(doc, message.to)
  if (!from || !to) return undefined
  if (from === to) return captionStep(doc, { words: messageSays(nameOf(from), message.words), at: [from.id] }, id)
  const edge = message.edge !== undefined && Object.hasOwn(doc.edges, message.edge) ? doc.edges[message.edge] : undefined
  if (!edge || edge.source.nodeId !== from.id || edge.target.nodeId !== to.id) return undefined
  const step: ScenarioStep = { id, hops: [{ edge: edge.id }], say: cutAtLetter(messageSays(`${nameOf(from)} to ${nameOf(to)}`, message.words), FACTORY_LIMITS.text) }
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
 * The messages and the captions of a sequence, in their order, as one scenario called `name`. `taken`: how
 * many of `told` were asked for. `untold`: the places in `told` of those that were taken and are not told.
 *
 * A message is a step of one hop along its connector, with the caption "Sender to Receiver: the words". Where
 * its sender is not the shape the last hop arrived at, the step starts the work again there. A message of a
 * shape to itself moves nothing: its caption, "Sender: the words", is at the shape, which the step lights. A
 * caption moves nothing either (`captionStep`), so the message after it starts again, or does not, as if the
 * caption were not there.
 *
 * The scenario sends one piece of work, lists no start and stores nothing of a run, so a drawing that said
 * nothing of work says nothing with it. Its id and the ids of its steps (st1, st2 and on) are dealt by
 * counting: the same document, messages and captions make the same scenario.
 *
 * A scenario holds 400 steps at the most: once the 400th step is made nothing more of `told` is asked for, so
 * what stands after it is never made and is not told. Neither is a message or a caption that has no step
 * (`messageStep`, `captionStep`).
 */
export function sequenceSteps(doc: ArchDocument, told: Iterable<SequenceMessage | SequenceCaption>, name: string): { scenario: Scenario; untold: number[]; taken: number } {
  const steps: ScenarioStep[] = []
  const untold: number[] = []
  let taken = 0
  let workAt: ID | undefined
  for (const one of told) {
    const place = taken++
    const id = `st${steps.length + 1}`
    const step = 'at' in one ? captionStep(doc, one, id) : messageStep(doc, one, id, workAt)
    if (!step) {
      untold.push(place)
      continue
    }
    if (step.hops.length > 0 && 'to' in one) workAt = one.to
    if (steps.push(step) === FACTORY_LIMITS.steps) break
  }
  return { scenario: { ...createScenario({ name, steps }), id: freeScenarioId(doc) }, untold, taken }
}
