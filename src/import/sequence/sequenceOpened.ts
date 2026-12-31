import { sequenceSteps } from '../../factory/story/sequenceSteps'
import type { SequenceCaption, SequenceMessage } from '../../factory/story/sequenceSteps'
import { factoryOf } from '../../model/factory'
import { cleanText } from '../../model/line'
import type { ArchDocument, ID } from '../../model/types'
import { nameOf } from '../../model/unwrap'
import { laidOut } from '../laid'
import { leaveOut, leftOutOf } from '../leftOut'
import type { Tally } from '../leftOut'
import type { Imported, LaidAs } from '../result'
import { dividerSays, headSays, noteSays } from './sequenceCaptions'
import { leftOutAs, sequenceDrawn } from './sequenceDrawn'
import type { Sequence, SequenceEvent } from './sequenceRead'
import type { SequenceKind } from './sequenceWords'

/** What of a sequence its story tells: its messages alone, or its notes, the heads of its blocks and its dividers too, each as a caption. */
export type StoryTells = 'messages' | 'captions'

type Told = Exclude<SequenceEvent, { kind: 'created' | 'destroyed' }>

/** The layout names a shape by the place of its participant, counted from 1 (`laidOut`). */
const shapeAt = (participant: number): ID => `n${participant + 1}`

/** For each event, the participant that sends the next message of the file from there on, where one follows: ONE walk of the events, from the last to the first. */
function sendersAfter(events: readonly Told[]): Array<number | undefined> {
  const senders = new Array<number | undefined>(events.length)
  let sender: number | undefined
  for (let place = events.length - 1; place >= 0; place--) {
    const event = events[place]
    if (event.kind === 'message') sender = event.from
    senders[place] = sender
  }
  return senders
}

/**
 * What the maker of the steps is handed for the events of a story, in the order of the file, each made when the
 * maker asks for it and not before. A note is a caption at the shapes that it names, a head and a divider at
 * the shape that the next message of the file leaves, and after the last message at none.
 *
 * The words of the file are a caption as a file keeps one: cleaned as every text of a diagram is.
 */
function* handed(doc: ArchDocument, events: readonly Told[], connectorOf: (from: number, to: number) => number | undefined): Generator<SequenceMessage | SequenceCaption> {
  const words = (event: Told): string => cleanText(event.words, 'label')
  const name = (shape: ID): string => (Object.hasOwn(doc.nodes, shape) ? nameOf(doc.nodes[shape]) : '')
  const senders = sendersAfter(events)
  for (const [place, event] of events.entries()) {
    if (event.kind === 'message') {
      const connector = connectorOf(event.from, event.to)
      yield { from: shapeAt(event.from), to: shapeAt(event.to), ...(connector !== undefined && { edge: `e${connector + 1}` }), words: words(event) }
    } else if (event.kind === 'note') {
      const at = [...new Set(event.at.map(shapeAt))]
      yield { words: noteSays(at.map(name), words(event)), at }
    } else {
      const sender = senders[place]
      yield { words: event.kind === 'block' ? headSays(event.head, words(event)) : dividerSays(words(event)), at: sender === undefined ? [] : [shapeAt(sender)] }
    }
  }
}

/**
 * The diagram of a sequence diagram, as the reader of a file hands it back: the drawing of who talks to whom
 * (`sequenceDrawn`), laid out as every drawing of a file that says no places, with the messages in the order of
 * the file as ONE story named as the diagram, after the file (`sequenceSteps`). Where the story `tells` the
 * captions too, the notes, the heads of the blocks and of their branches and the dividers are steps of it
 * between the messages, where they stand in the file. A sequence with no message has no story.
 *
 * What the story does not tell is counted in `tally`, with what the drawing and the layout left out: a message,
 * a note and a divider each as its own kind (a head counts with its block, told or not). `tally` holds what the
 * reader counted on its walk, and the answer says all of it.
 */
export function sequenceOpened(fileName: string, sequence: Sequence, tally: Tally, tells: StoryTells = 'messages', laidAs?: LaidAs): Imported {
  const captions = tells === 'captions' && sequence.events.some((event) => event.kind === 'message')
  const made = sequenceDrawn(sequence, tally, captions ? 'told' : 'leftOut')
  if ('refused' in made) return made
  const laid = laidOut(fileName, made.drawn, laidAs)
  if ('refused' in laid) return laid
  for (const { kind, count } of laid.leftOut) leaveOut(tally, kind, count)
  const { doc } = laid

  const events = sequence.events.filter((event): event is Told => event.kind === 'message' || (captions && event.kind !== 'created' && event.kind !== 'destroyed'))
  const { scenario, untold, taken } = sequenceSteps(doc, handed(doc, events, made.connectorOf), doc.name)
  const steps = scenario.steps.length
  if (steps > 0) doc.factory = { ...factoryOf(doc), scenarios: [scenario] }
  // Not in the story: what the maker took and did not tell, and everything after the last that it took.
  const count = (event: Told): void => {
    const kind = event.kind === 'message' ? ('untold' satisfies SequenceKind) : event.kind === 'block' ? undefined : leftOutAs(event)
    if (kind !== undefined) leaveOut(tally, kind)
  }
  for (const place of untold) count(events[place])
  for (let place = taken; place < events.length; place++) count(events[place])

  const counts = { parts: 1, shapes: made.drawn.shapes.length, connectors: made.drawn.connectors.length }
  return { doc, counts, leftOut: leftOutOf(tally), laidOut: true, ...(steps > 0 && { storySteps: steps }) }
}
