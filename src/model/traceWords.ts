import { TECH } from '../name.mjs'

/**
 * The app's own words in a trace, made of the technical word of the declaration: four names on a span (its
 * shape, why it stands there, what it cost, that the app added it), the name by which a resource says that no
 * system wrote its file, the name of a made-up trace's scope, and the word by which a span says that it stands
 * on no shape. Each is read under today's word and under every earlier one, and is written as the declaration
 * says. No other module asks which words a trace is read with.
 */

/** The kinds of word in a trace that follow the technical word. */
export type TraceWordKind = 'shape' | 'why' | 'added' | 'cost' | 'madeUp' | 'scope' | 'noShape'

/** What each kind adds behind the word: a name behind a dot, and the word of no shape behind a colon. */
const TAILS: Record<TraceWordKind, string> = {
  shape: '.shape',
  why: '.why',
  added: '.added',
  cost: '.cost',
  madeUp: '.made_up',
  scope: '.made-up',
  noShape: ':none',
}

/** The word of a kind as it is written. */
export function traceWordWritten(kind: TraceWordKind): string {
  return `${TECH.traceWord.written}${TAILS[kind]}`
}

/** Every spelling of a kind that is read, today's word first. */
export function traceWordsRead(kind: TraceWordKind): string[] {
  return TECH.traceWord.read.map((word) => `${word}${TAILS[kind]}`)
}
