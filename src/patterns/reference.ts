import { markKey, markWritten } from '../model/formatMarks'
import { DocumentError, parseDocument } from '../model/validate'
import { isRefused, readAnswers } from './answers'
import { PATTERNS } from './registry'
import { refusals } from './words'
import type { Reference, Refused } from './types'

/**
 * A reference factory as text, read field by field as untrusted: `{"superglass":"reference","version":1,…}` with
 * who signed it and EITHER `pattern` and `answers` OR `document` (a saved diagram). Whatever is not as a
 * reference is, is refused in a sentence: a field too many, nobody who signed, both kinds or neither, an answer
 * that its pattern does not offer.
 */

const MARK = 'reference'
const VERSION = 1

/** The words every reference says of itself; each a line of text that is not empty. */
const WORDS = ['name', 'industry', 'size', 'about', 'signedBy', 'signedOn'] as const
/** The fields of a reference beside the key that carries its mark. */
const FIELDS: readonly string[] = ['version', 'id', 'notes', 'pattern', 'answers', 'document', ...WORDS]

type Raw = Record<string, unknown>

const refuse = (why: string): Refused => ({ refused: refusals.reference(why) })
const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
const said = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''

/** An id from a name: its letters and digits in lower case, with dashes between its words. */
const idFrom = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** A day as a reference writes it, 2026-11-27, that the calendar has: no thirteenth month, no thirtieth of February. */
function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const day = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text)
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export function readReference(text: string): Reference | Refused {
  const raw = parsed(text)
  const key = markKey('reference', raw)
  if (!isObject(raw) || key === undefined || raw[key] !== MARK) return refuse(`it does not begin {"${markWritten('reference')}": "${MARK}", "version": ${VERSION}}`)
  if (raw.version !== VERSION) return refuse(`its version is not ${VERSION}`)
  const unknown = Object.keys(raw).find((field) => field !== key && !FIELDS.includes(field))
  if (unknown !== undefined) return refuse(`it has the field "${unknown}", which a reference does not have (it has: ${[markWritten('reference'), ...FIELDS].join(', ')})`)
  if (!said(raw.signedBy)) return refuse('nobody signed it ("signedBy")')
  const missing = WORDS.find((field) => !said(raw[field]))
  if (missing !== undefined) return refuse(`it does not say its "${missing}"`)
  if (!isDay(raw.signedOn as string)) return refuse('"signedOn" is not a day such as 2026-11-27')
  const notes = raw.notes ?? []
  if (!Array.isArray(notes) || !notes.every(said)) return refuse('"notes" is not a list of sentences')
  if (raw.id !== undefined && !(said(raw.id) && idFrom(raw.id) === raw.id)) return refuse('"id" is not lower-case letters, digits and dashes')
  const [name, industry, size, about, signedBy, signedOn] = WORDS.map((field) => (raw[field] as string).trim())
  const signed = { id: (raw.id as string | undefined) ?? idFrom(name), name, industry, size, about, notes: notes.map((note: string) => note.trim()), signedBy, signedOn }

  const ofAnswers = raw.pattern !== undefined || raw.answers !== undefined
  if (ofAnswers === (raw.document !== undefined)) return refuse(ofAnswers ? 'it has answers and a drawing: a reference is one or the other' : 'it has neither answers ("pattern" and "answers") nor a drawing ("document")')
  if (!ofAnswers) {
    try {
      // A reference is a file that a person keeps, so its drawing is read as a saved text is: one that was saved
      // while the side of an end turned with its shape has that end tied to where it stood, and one that says
      // its sides (a file of now, a door's answer of now) is read as it is.
      return { ...signed, document: parseDocument(typeof raw.document === 'string' ? raw.document : JSON.stringify(raw.document)).doc }
    } catch (error) {
      if (error instanceof DocumentError) return refuse(`its drawing cannot be read. ${error.message.replace(/\.$/, '')}`)
      throw error
    }
  }
  const named = raw.pattern
  if (!said(named)) return refuse('it has "answers" and does not say its "pattern"')
  const pattern = PATTERNS.find((one) => one.id === named)
  if (!pattern) return { refused: refusals.noPattern(named, PATTERNS) }
  if (!isObject(raw.answers)) return refuse('"answers" is not an object of answers by question')
  const answers = readAnswers(pattern, raw.answers)
  return isRefused(answers) ? answers : { ...signed, pattern: pattern.id, answers }
}
