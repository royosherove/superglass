import { COVER_FIELDS, COVER_LIMITS, COVER_NAMES, coverOf, setCover } from '../model/cover'
import type { Cover, CoverField } from '../model/cover'
import type { ArchDocument } from '../model/types'
import { seenWhole } from './decisions'
import type { Fail, Fields } from './fields'

/**
 * "cover" of setFactory: the three texts of the first page of the design document, as a person types them in the
 * window Design document. The bounds, the names and the cleaning are the model's (src/model/cover.ts). A part that is left
 * out stays, and an empty text takes a part off. A part that is longer than the file keeps is refused, where a
 * file is shortened. The answer names the parts and says none of their words.
 */

/** What the reader of the cover is handed by the file that carries operations out: this file imports nothing of it. */
export interface CoverDoor {
  /** The working copy of the document. */
  doc: ArchDocument
  fail: Fail
}

const PAGE = 'the first page of the design document'

const NO_PART = `"cover" holds none of its three parts: send ${COVER_FIELDS.map((field) => `"${field}" (${COVER_NAMES[field]})`).join(', ')}. An empty text takes a part off.`

/** White space alone, as an empty field of the window holds. U+FEFF is not counted: it is a mark, not a blank. */
const BLANK = /^[^\S\ufeff]*$/

/** The parts that were sent, each as it was written: how it is cleaned is the model's. */
function partsSent(part: Fields): Cover {
  const sent: Cover = {}
  for (const field of COVER_FIELDS) {
    const words = part.text(field, { max: COVER_LIMITS[field], asWritten: true })
    if (words !== undefined) sent[field] = words
  }
  part.finish()
  return sent
}

const named = (fields: readonly CoverField[]): string => fields.map((field) => `"${COVER_NAMES[field]}"`).join(', ').replace(/, (?=[^,]*$)/, ' and ')

/** The clause of the answer: which parts were written, which of them held other words, which were taken off, which were empty already. */
function saysOf(fields: readonly CoverField[], before: Cover, after: Cover): string {
  const written = fields.filter((field) => after[field] !== undefined)
  const replaced = written.filter((field) => before[field] !== undefined && before[field] !== after[field])
  const off = fields.filter((field) => after[field] === undefined && before[field] !== undefined)
  const empty = fields.filter((field) => after[field] === undefined && before[field] === undefined)
  return [
    written.length > 0 ? `wrote ${named(written)} on ${PAGE}${replaced.length > 0 ? ` (${named(replaced)} held other words before)` : ''}` : '',
    off.length > 0 ? `took ${named(off)} off ${PAGE}` : '',
    empty.length > 0 ? `left ${named(empty)} empty on ${PAGE}` : '',
  ]
    .filter(Boolean)
    .join(', and ')
}

/** Writes the parts of the cover that the operation sends, and answers the clause that says so; undefined where it sends none. */
export function writeCover(f: Fields, { doc, fail }: CoverDoor): string | undefined {
  f.holds('cover', partsSent)
  const part = f.object('cover')
  if (part === undefined) return undefined
  const sent = partsSent(part)
  const fields = COVER_FIELDS.filter((field) => sent[field] !== undefined)
  if (fields.length === 0) return fail(NO_PART)
  const before = coverOf(doc)
  setCover(doc, { ...before, ...sent })
  const after = coverOf(doc)
  for (const field of fields) {
    if (after[field] === undefined && !BLANK.test(sent[field] ?? '')) return fail(`"${part.path(field)}" holds nothing that a person can read: send words, or an empty text to take "${COVER_NAMES[field]}" off.`)
    seenWhole(fail, part.path(field), after[field])
  }
  return saysOf(fields, before, after)
}
