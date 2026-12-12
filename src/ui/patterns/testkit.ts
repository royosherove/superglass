import { makeFrom } from '../../patterns/make'
import type { Made } from '../../patterns/types'
import { REFERENCES_KEY } from './references'

/**
 * References of the tests' own, as their files would write them: NONE SHIPS, and no industry and no size of
 * these is a real one. One of answers and one of a drawing, each with a note; and one whose answer is not offered.
 */
const SIGNED = { superglass: 'reference', version: 1, about: 'A reference of the tests’ own.', signedBy: 'Test Signer', signedOn: '2026-11-27' }

export const OF_ANSWERS = {
  ...SIGNED,
  name: 'Small shop, one reviewer',
  industry: 'Industry A',
  size: 'Size S',
  notes: ['One person reviews everything here: keep the work under 20 a day.'],
  pattern: 'ticket-to-production',
  answers: { work: 15, review: 'person', reviewers: 1, release: 'pipeline' },
}

/** The drawing a reference of a drawing carries: what the first pattern makes with its usual answers. */
export const usualMade = (): Made => makeFrom({ pattern: 'ticket-to-production' }) as Made

export const ofDrawing = () => ({
  ...SIGNED,
  name: 'Our own line',
  industry: 'Industry B',
  size: 'Size L',
  notes: ['Drawn by hand after the audit.', 'The second gate is ours.'],
  document: JSON.parse(JSON.stringify(usualMade().doc)) as unknown,
})

export const NOT_OFFERED = { ...OF_ANSWERS, name: 'Not offered', answers: { ...OF_ANSWERS.answers, review: 'nobody' } }

/** Puts references into this browser's keeping, as a person's own would be kept. */
export function keepReferences(references: readonly unknown[]): void {
  window.localStorage.setItem(REFERENCES_KEY, JSON.stringify(references))
}
