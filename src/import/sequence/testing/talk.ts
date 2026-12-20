import type { Participant, Sequence, SequenceEvent } from '../sequenceRead'

type Message = Extract<SequenceEvent, { kind: 'message' }>

/** A message from one participant to another, by their places in the list, in a solid line. */
export const says = (from: number, to: number, words = ''): Message => ({ kind: 'message', from, to, words })

/** The same message in a dotted line, as a reply is written. */
export const answers = (from: number, to: number, words = ''): Message => ({ ...says(from, to, words), dotted: true })

/** So many participants, each a box under a name of its own. */
export const cast = (count: number): Participant[] => Array.from({ length: count }, (_, at) => ({ label: `Desk ${at + 1}` }))

/** A sequence of so many participants, in no group, with these events in their order. */
export const talk = (count: number, events: readonly SequenceEvent[]): Sequence => ({ participants: cast(count), groups: [], events })

/** So many messages, each between a pair of participants that no other of them shares: the first to every other, then the second, and so on. */
export function pairs(count: number, among: number): Message[] {
  const all: Message[] = []
  for (let from = 0; from < among && all.length < count; from++) {
    for (let to = 0; to < among && all.length < count; to++) if (from !== to) all.push(says(from, to))
  }
  return all
}
