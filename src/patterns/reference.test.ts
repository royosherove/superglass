import { describe, expect, it } from 'vitest'
import { marksRead, markWritten } from '../model/formatMarks'
import { documentAnswered, serializeDocument } from '../model/validate'
import { boxWithALine, savedBefore, STOOD_AFTER_A_QUARTER } from '../testing/savedBefore'
import { readReference } from './reference'
import { made } from './testing'
import type { ReferenceOfDrawing } from './types'

/** A reference factory's text is read as untrusted: what is one comes back whole, what is not is refused in a sentence. */

const signed = { superglass: 'reference', version: 1, name: 'A test factory', industry: 'Testing', size: 'Small', about: 'A reference of this test.', notes: ['Gates: one, by a person.', 'Why: the test says so.'], signedBy: 'The test', signedOn: '2026-11-27' }
const ofAnswers = { ...signed, pattern: 'ticket-to-production', answers: { work: 20, review: 'person' } }
const drawing = made({ pattern: 'ticket-to-production' }).doc
const ofDrawing = { ...signed, id: 'our-own', document: JSON.parse(serializeDocument(drawing)) }

const read = (value: unknown) => readReference(JSON.stringify(value))

describe('readReference', () => {
  it('reads a reference of answers: its answers as its pattern offers them, the usual ones filled in, its notes to the letter', () => {
    expect(read(ofAnswers)).toEqual({ id: 'a-test-factory', name: signed.name, industry: 'Testing', size: 'Small', about: signed.about, notes: signed.notes, signedBy: 'The test', signedOn: '2026-11-27', pattern: 'ticket-to-production', answers: { work: 20, review: 'person', reviewers: 3, release: 'gate' } })
  })

  it('reads a reference of a drawing: the saved diagram as it opens, under the id it gives itself', () => {
    const reference = read(ofDrawing) as ReferenceOfDrawing
    expect(reference.id).toBe('our-own')
    expect(reference.notes).toEqual(signed.notes)
    expect(reference.document).toEqual(drawing)
  })

  it('reads the drawing of a reference as a file is read: one saved while the sides of an end turned with its shape has that end where it stood', () => {
    const before = JSON.parse(savedBefore(boxWithALine(90))) as unknown
    const reference = read({ ...signed, document: before }) as ReferenceOfDrawing
    expect(reference.document.edges.line.source).toEqual(STOOD_AFTER_A_QUARTER)
  })

  it('leaves the drawing of a reference as it is where it says its sides: the contents of a file of now, and an answer of now written down', () => {
    const turned = boxWithALine(90)
    const ofNow = { 'a file': JSON.parse(serializeDocument(turned)) as unknown, 'an answer': JSON.parse(JSON.stringify(documentAnswered(turned))) as unknown }
    for (const [what, document] of Object.entries(ofNow)) {
      const reference = read({ ...signed, document }) as ReferenceOfDrawing
      expect(reference.document.edges.line, what).toEqual(turned.edges.line)
    }
  })

  it.each([
    ['an answer that is not offered', { ...ofAnswers, answers: { review: 'nobody' } }, 'review is one of: person, agent, agent-first.'],
    ['an answer to no question', { ...ofAnswers, answers: { colour: 'red' } }, '“colour” is not a question of “Ticket to production”. It asks: work, review, reviewers, release.'],
    ['a pattern that is not there', { ...ofAnswers, pattern: 'nothing' }, 'There is no pattern “nothing”. The patterns are: ticket-to-production, mailbox-to-reply.'],
    ['nobody who signed', { ...ofAnswers, signedBy: ' ' }, 'This is not a reference factory: nobody signed it ("signedBy").'],
    ['no industry', { ...ofAnswers, industry: undefined }, 'This is not a reference factory: it does not say its "industry".'],
    ['a day that is none', { ...ofAnswers, signedOn: 'yesterday' }, 'This is not a reference factory: "signedOn" is not a day such as 2026-11-27.'],
    ['a day that no calendar has', { ...ofAnswers, signedOn: '2026-13-45' }, 'This is not a reference factory: "signedOn" is not a day such as 2026-11-27.'],
    ['answers that name no pattern', { ...signed, answers: {} }, 'This is not a reference factory: it has "answers" and does not say its "pattern".'],
    ['both kinds', { ...ofAnswers, document: ofDrawing.document }, 'This is not a reference factory: it has answers and a drawing: a reference is one or the other.'],
    ['neither kind', signed, 'This is not a reference factory: it has neither answers ("pattern" and "answers") nor a drawing ("document").'],
    ['a field too many', { ...ofAnswers, figures: { takes: 5 } }, 'This is not a reference factory: it has the field "figures", which a reference does not have (it has: superglass, version, id, notes, pattern, answers, document, name, industry, size, about, signedBy, signedOn).'],
    ['notes that are no sentences', { ...ofAnswers, notes: [3] }, 'This is not a reference factory: "notes" is not a list of sentences.'],
    ['another version', { ...ofAnswers, version: 2 }, 'This is not a reference factory: its version is not 1.'],
    ['a drawing that is none', { ...signed, document: { format: 'something else' } }, expect.stringMatching(/^This is not a reference factory: its drawing cannot be read\. .+\.$/)],
  ])('refuses %s in a sentence', (_what, value, sentence) => {
    expect(read(value)).toEqual({ refused: sentence })
  })

  it('refuses what is no reference at all', () => {
    const none = 'This is not a reference factory: it does not begin {"superglass": "reference", "version": 1}.'
    expect(readReference('not JSON')).toEqual({ refused: none })
    expect(read({ format: 'superglass' })).toEqual({ refused: none })
    expect(read([])).toEqual({ refused: none })
  })

  /** A reference with its mark under another key. */
  const under = (key: string, reference: Record<string, unknown>): Record<string, unknown> => {
    const { [markWritten('reference')]: mark, ...rest } = reference
    return { [key]: mark, ...rest }
  }

  it('reads a reference whose mark stands under either word as the same reference', () => {
    const none = read({})
    expect(read(ofAnswers)).not.toEqual(none)
    for (const key of marksRead('reference')) {
      expect(read(under(key, ofAnswers))).toEqual(read(ofAnswers))
      expect(read(under(key, ofDrawing))).toEqual(read(ofDrawing))
      // A field too many is said as it is for a reference of the earlier word.
      expect(read({ ...under(key, ofAnswers), figures: { takes: 5 } })).toEqual(read({ ...ofAnswers, figures: { takes: 5 } }))
      // To the letter: the key in other capitals, and another value under the key, mark no reference.
      expect(read(under(key.toUpperCase(), ofAnswers))).toEqual(none)
      expect(read({ ...under(key, ofAnswers), [key]: 'fragment' })).toEqual(none)
    }
  })

  it('refuses a reference that carries the mark under both words', () => {
    const both = Object.fromEntries(marksRead('reference').map((key) => [key, 'reference']))
    expect(read({ ...ofAnswers, ...both })).toEqual(read({}))
  })
})
