import type { Drawn } from '../laid'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import type { Refused } from '../result'
import { SEQUENCE_LIMITS } from './sequenceLimits'
import { BLOCK_BRANCHES } from './sequenceRead'
import type { BlockHead, Sequence, SequenceEvent } from './sequenceRead'
import { NOTES } from './sequenceWords'
import type { SequenceKind } from './sequenceWords'

/** The messages from one participant to another: how many there are, the words of the first, and whether each of them is dotted. */
interface Pair {
  from: number
  to: number
  messages: number
  words: string
  dotted: boolean
}

const BRANCHES: ReadonlySet<BlockHead> = new Set(BLOCK_BRANCHES)

/** The kind that an event which is no message is left out as. A branch of a block is no block of its own, so it counts nothing. */
export function leftOutAs(event: Exclude<SequenceEvent, { kind: 'message' }>): SequenceKind | typeof NOTES | undefined {
  switch (event.kind) {
    case 'note':
      return NOTES
    case 'block':
      return BRANCHES.has(event.head) ? undefined : 'blocks'
    case 'divider':
      return 'dividers'
    default:
      return event.kind
  }
}

/**
 * The drawing of a sequence diagram: a shape for each participant in the order of the file, and ONE connector
 * for each ordered pair of a sender and a receiver, in the order in which the pairs first stand in the file. A
 * connector is dashed where every message of its pair is dotted, and wears the words where one message alone
 * travels it. A message of a participant to itself draws nothing.
 *
 * What the drawing does not show is counted in the tally: every event that is no message, and the groups. The
 * notes and the dividers are not counted where `captions` are told: a story is to tell them, and its maker
 * counts those that it does not. More participants or more pairs than are drawn are refused as too many, and a
 * message that names no participant of the list as damaged: its place is never followed.
 *
 * `connectorOf`: the place among the connectors of the one that a message from one participant to another
 * travels. None for a message of a participant to itself.
 */
export function sequenceDrawn({ participants, groups, events }: Sequence, tally: Tally, captions: 'leftOut' | 'told' = 'leftOut'): { drawn: Drawn; connectorOf: (from: number, to: number) => number | undefined } | { refused: Refused } {
  const most = SEQUENCE_LIMITS.drawnOfEach
  const cast = participants.length
  if (cast > most) return { refused: { kind: 'tooMany', shapes: cast, connectors: 0, most } }
  const takesPart = (place: number): boolean => Number.isInteger(place) && place >= 0 && place < cast

  // A pair is kept under one number: the cast is within the bound, so the number is exact and no two pairs share one.
  const pairs = new Map<number, Pair>()
  for (const event of events) {
    if (event.kind !== 'message') {
      const kind = captions === 'told' && (event.kind === 'note' || event.kind === 'divider') ? undefined : leftOutAs(event)
      if (kind !== undefined) leaveOut(tally, kind)
      continue
    }
    const { from, to } = event
    if (!takesPart(from) || !takesPart(to)) return { refused: { kind: 'damaged' } }
    if (from === to) continue
    const dotted = event.dotted === true
    const pair = pairs.get(from * cast + to)
    if (pair !== undefined) {
      pair.messages++
      pair.dotted &&= dotted
    } else if (pairs.size === most) {
      // The pairs are bounded before one more is kept: past the bound the sequence is refused, so the walk ends here.
      return { refused: { kind: 'tooMany', shapes: cast, connectors: most + 1, most } }
    } else {
      pairs.set(from * cast + to, { from, to, messages: 1, words: event.words, dotted })
    }
  }
  leaveOut(tally, 'groups' satisfies SequenceKind, groups.length)

  // A connector stands where its pair first stood in the file.
  const places = new Map(Array.from(pairs.keys(), (pair, place) => [pair, place]))
  return {
    connectorOf: (from, to) => places.get(from * cast + to),
    drawn: {
      shapes: participants.map(({ label, person }) => ({ kind: person ? 'person' : 'box', label })),
      zones: [],
      connectors: Array.from(pairs.values(), (pair) => ({
        from: { shape: pair.from },
        to: { shape: pair.to },
        ...(pair.messages === 1 && pair.words !== '' && { label: pair.words }),
        style: { arrowEnd: 'arrow', ...(pair.dotted && { dash: 'dashed' }) },
      })),
      direction: 'right',
    },
  }
}
