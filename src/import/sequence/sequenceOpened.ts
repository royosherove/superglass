import { sequenceSteps } from '../../factory/story/sequenceSteps'
import type { SequenceMessage } from '../../factory/story/sequenceSteps'
import { factoryOf } from '../../model/factory'
import { cleanText } from '../../model/line'
import { laidOut } from '../laid'
import { leaveOut, leftOutOf } from '../leftOut'
import type { Tally } from '../leftOut'
import type { Imported } from '../result'
import { sequenceDrawn } from './sequenceDrawn'
import type { Sequence } from './sequenceRead'
import type { SequenceKind } from './sequenceWords'

/**
 * The diagram of a sequence diagram, as the reader of a file hands it back: the drawing of who talks to whom
 * (`sequenceDrawn`), laid out as every drawing of a file that says no places, with the messages in the order of
 * the file as ONE story named as the diagram, after the file (`sequenceSteps`). A sequence with no message has
 * no story.
 *
 * The words of a message are a caption as a file keeps one: cleaned as every text of a diagram is. What the
 * story does not tell is counted in `tally`, with what the drawing and the layout left out; `tally` holds what
 * the reader counted on its walk, and the answer says all of it.
 */
export function sequenceOpened(fileName: string, sequence: Sequence, tally: Tally): Imported {
  const made = sequenceDrawn(sequence, tally)
  if ('refused' in made) return made
  const laid = laidOut(fileName, made.drawn)
  if ('refused' in laid) return laid
  for (const { kind, count } of laid.leftOut) leaveOut(tally, kind, count)
  const { doc } = laid

  // The layout names a shape and a connector by its place in the drawing, counted from 1 (`laidOut`).
  const messages: SequenceMessage[] = []
  for (const event of sequence.events) {
    if (event.kind !== 'message') continue
    const connector = made.connectorOf(event.from, event.to)
    messages.push({ from: `n${event.from + 1}`, to: `n${event.to + 1}`, ...(connector !== undefined && { edge: `e${connector + 1}` }), words: cleanText(event.words, 'label') })
  }
  const { scenario, untold } = sequenceSteps(doc, messages, doc.name)
  const steps = scenario.steps.length
  if (steps > 0) doc.factory = { ...factoryOf(doc), scenarios: [scenario] }
  leaveOut(tally, 'untold' satisfies SequenceKind, untold)

  const counts = { parts: 1, shapes: made.drawn.shapes.length, connectors: made.drawn.connectors.length }
  return { doc, counts, leftOut: leftOutOf(tally), laidOut: true, ...(steps > 0 && { storySteps: steps }) }
}
