import type { RunSpan } from '../../model/types'
import { formatCount } from '../words'
import type { WaitCause } from './types'

/*
 * The words for why work waits (ai-factory-toc.md, T6 and T2.5): one table for the hover, Story's caption,
 * Observe's card and the legend, so that the product has no third table of the same words. Story's `waitWords`
 * (src/factory/story/facts.ts) and Observe's `HELD` (src/factory/observe/say.ts) read `WAIT_WORDS`, as the
 * hover's sentences do (say.ts); the legend reads `STOP_WORDS`, and the text beside a sign is `signWords`, from
 * `CAUSE_WORD` and `WAIT_WORDS`.
 */

/** Why work waits, as it is said after how long: "in line", "for an answer" … (T6). */
export const WAIT_WORDS: Record<'line' | NonNullable<RunSpan['reason']>, string> = {
  line: 'in line',
  answer: 'for an answer',
  machine: 'for a machine',
  hours: 'for opening hours',
  parts: 'for the other parts',
  batch: 'for the rest of a batch',
  budget: 'for the budget',
  crash: 'after a crash',
  timer: 'for a timer',
}

/**
 * The cause in a word, as it stands beside a "holds work up" sign before what it holds up
 * (the glyphs alone were read as "stopped", or as nothing). The text beside a sign is written from this
 * table by `signWords`, which says a full shape with its places ("all 6 busy", "busy"); the row
 * `full` is what the stage reads until it calls `signWords`.
 */
export const CAUSE_WORD: Record<WaitCause, string> = {
  full: 'busy',
  closed: 'closed',
  machine: 'no machine',
  answer: 'no answer',
  parts: 'parts missing',
  batch: 'batch',
  timer: 'timer',
  crash: 'crash',
  budget: 'spent',
}

/**
 * The cause in a word, with the shape's places in it where it is full ("full" was read by
 * one of three viewers, and none could say WHAT was full): "all 6 busy", and "busy" where the shape has one place
 * or its places are not known. Every other cause as `CAUSE_WORD` has it. The legend keeps `STOP_WORDS`' "every
 * place taken".
 */
function causeWord(cause: WaitCause, places: number | undefined): string {
  if (cause !== 'full') return CAUSE_WORD[cause]
  return places !== undefined && places > 1 ? `all ${formatCount(places)} busy` : 'busy'
}

/** Why work waits, in a word or two, for a "waits" sign that says no number: work in line is "in line" whatever closed the shape it waits for. */
function waitWord(cause: WaitCause, line: boolean): string {
  if (line || cause === 'full') return WAIT_WORDS.line
  return cause === 'closed' ? WAIT_WORDS.hours : WAIT_WORDS[cause]
}

/**
 * The short text beside a sign, the one writer of its words (b and d; nine
 * viewers who were told nothing read the signs by their words). The two ends of a tie say different words, so
 * that "wait" never stands at both:
 *
 * - what HOLDS work up: the cause in a word, then how much it holds up: "closed · holds up 403", "all 6 busy ·
 *   holds up 186", "no machine · holds up 730", and for ONE piece of work too ("closed · holds up 1":
 *   six viewers of six doubted a sign that said "closed" alone beside the inbox's "in line"). With
 *   no count the cause alone ("closed", "busy"): the stage asks so for a wait the lead has passed, and says how
 *   long it lasted after it ("closed · 2.6 days").
 * - what WAITS: how many: "733 wait", "1 waits"; with no count (a sign that says no number and no time: the
 *   lead's ask in an inbox) its cause in a word or two: "in line" for a line, else why it is held ("for an
 *   answer", "for a machine": `WAIT_WORDS`).
 *
 * `places`: how many places or units the shape has at that moment, for a full one. What a sign says instead of
 * these (how long the lead waits, "12 of 20" at a batch, "1 of 3 missing" at a join, what a budget turned away)
 * is the stage's, which writes the text (`signText` of stage.ts).
 */
export function signWords(sign: 'holds' | 'waits', cause: WaitCause, say: { count?: number; places?: number; line?: boolean } = {}): string {
  const count = say.count ?? 0
  if (sign === 'holds') return count > 0 ? `${causeWord(cause, say.places)} · holds up ${formatCount(count)}` : causeWord(cause, say.places)
  return count > 0 ? `${formatCount(count)} ${count === 1 ? 'waits' : 'wait'}` : waitWord(cause, say.line === true)
}

/** What holds work up, as the legend names each glyph: "closed", "every place taken" … (T2.5). */
export const STOP_WORDS: Record<WaitCause, string> = {
  full: 'every place taken',
  closed: 'closed',
  machine: 'every machine out',
  answer: 'an answer',
  parts: 'the other parts',
  batch: 'a batch that fills',
  timer: 'held on purpose',
  crash: 'a crash',
  budget: 'the budget',
}
