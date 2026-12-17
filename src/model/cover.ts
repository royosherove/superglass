import { cleanerOf, withSingleSpaces } from './line'
import type { ArchDocument } from './types'

/**
 * The three things a person types for the design document's first page, kept in the file: who it is prepared
 * for, who prepared it, and an introduction. Plain words. Everything else of the document is read from the
 * drawing (src/api/document). Pure.
 */
export interface Cover {
  for?: string
  by?: string
  intro?: string
}

export type CoverField = keyof Cover

/** The fields in the order they are asked and said. */
export const COVER_FIELDS: readonly CoverField[] = ['for', 'by', 'intro']

/** The most characters each field keeps. */
export const COVER_LIMITS: Readonly<Record<CoverField, number>> = { for: 80, by: 80, intro: 1500 }

/** What each field is called, in the dialog and in a warning. */
export const COVER_NAMES: Readonly<Record<CoverField, string>> = { for: 'Prepared for', by: 'Prepared by', intro: 'Introduction' }

/** A document as far as its cover is read: the field may be absent. */
type Covered = Pick<ArchDocument, 'name'> & { cover?: Cover }

/** What was typed for the first page; an empty object where nothing was. THE ONE WAY the field is read. */
export function coverOf(doc: Covered): Cover {
  return doc.cover ?? {}
}

/** The words of an introduction: a carriage return, with its line feed or alone, is a line feed, and every run of other white space is one space. */
const withLinesKept = cleanerOf({ lineEnds: /\r\n?/, blanks: /[^\S\n]/ })

/** One field as it is kept: one line (the introduction keeps its line breaks), trimmed, cut at its limit. */
function kept(field: CoverField, words: string): string {
  const tidy = field === 'intro' ? withLinesKept(words) : withSingleSpaces(words)
  return tidy.trim().slice(0, COVER_LIMITS[field]).trim()
}

/** The cover as it is kept: each typed field tidied, an empty one left out; undefined where nothing is left. */
export function tidyCover(typed: Cover): Cover | undefined {
  const cover: Cover = {}
  for (const field of COVER_FIELDS) {
    const words = kept(field, typed[field] ?? '')
    if (words !== '') cover[field] = words
  }
  return Object.keys(cover).length > 0 ? cover : undefined
}

/** Writes the cover into a document in hand (a draft of the store): the field is absent where nothing was typed. */
export function setCover(doc: Covered, typed: Cover): void {
  const cover = tidyCover(typed)
  if (cover === undefined) delete doc.cover
  else doc.cover = cover
}

/**
 * The cover of a file, read from whatever stands there. It never throws: what is no object, or holds no words,
 * is left out; a field that is no text is left out with a warning; one past its limit is cut with a warning.
 */
export function readCover(raw: unknown, warn: (note: string) => void): Cover | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    warn('Left out "cover": it is not an object with "for", "by" and "intro".')
    return undefined
  }
  const typed: Cover = {}
  for (const field of COVER_FIELDS) {
    const value: unknown = Object.hasOwn(raw, field) ? (raw as Record<string, unknown>)[field] : undefined
    if (value === undefined || value === null) continue
    if (typeof value !== 'string') {
      warn(`Left out "${field}" of "cover" (${COVER_NAMES[field]}): it is not text.`)
      continue
    }
    if (kept(field, value).length < value.trim().length && value.trim().length > COVER_LIMITS[field]) {
      warn(`Shortened "${field}" of "cover" (${COVER_NAMES[field]}) to its ${COVER_LIMITS[field]} characters.`)
    }
    typed[field] = value
  }
  return tidyCover(typed)
}
