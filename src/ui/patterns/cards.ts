import { makeFrom } from '../../patterns/make'
import { PATTERNS } from '../../patterns/registry'
import type { Answers, Made, MakeWhat, Pattern, Refused } from '../../patterns/types'
import { lastAnswers } from './kept'
import type { Listed } from './references'

/**
 * A card of the tab "Patterns": a pattern, or a reference factory. Everything a card shows and everything it
 * makes is asked of the model's one maker (`makeFrom`): nothing of a pattern is worked out here.
 */
export type Card = { kind: 'pattern'; key: string; pattern: Pattern } | { kind: 'reference'; key: string; listed: Listed }

export const patternCard = (pattern: Pattern): Card => ({ kind: 'pattern', key: `pattern:${pattern.id}`, pattern })

export const referenceCard = (listed: Listed): Card => ({ kind: 'reference', key: `reference:${listed.from}:${listed.reference.id}`, listed })

/** The pattern whose questions a card asks: its own, or the one its reference answers. None for a reference that is a drawing. */
export function patternOf(card: Card): Pattern | undefined {
  if (card.kind === 'pattern') return card.pattern
  const { reference } = card.listed
  return 'pattern' in reference ? PATTERNS.find((pattern) => pattern.id === reference.pattern) : undefined
}

/** The answers a card's questions open with: the last ones given to a pattern, a reference's own. */
export function openingAnswers(card: Card): Answers {
  if (card.kind === 'pattern') return lastAnswers(card.pattern)
  return 'pattern' in card.listed.reference ? card.listed.reference.answers : {}
}

/** What the maker is asked for a card: with no answers, a pattern's usual ones and a reference's own. */
export function whatOf(card: Card, answers?: Answers): MakeWhat {
  if (card.kind === 'pattern') return { pattern: card.pattern.id, ...(answers ? { answers } : {}) }
  const { reference } = card.listed
  // A drawing of its signer's own asks no question, so it takes no answer.
  return { reference, ...(answers && 'pattern' in reference ? { answers } : {}) }
}

const drawn = new WeakMap<object, Made | Refused>()

/** What a card's picture shows, made once for each pattern and each reference as read: the usual answers' drawing, the reference's own. */
export function cardMade(card: Card): Made | Refused {
  const of = card.kind === 'pattern' ? card.pattern : card.listed.reference
  const made = drawn.get(of) ?? makeFrom(whatOf(card))
  drawn.set(of, made)
  return made
}
