import { PART_NAMES, aboutReader, decisionsOf, tagOf } from './decisions'
import type { AboutNow, Decision, DecisionState } from './decisions'
import type { ArchDocument } from './types'

/**
 * The decisions of a drawing as words. Pure. THE ONE WRITER: the list, the card, "Copy the decisions as text",
 * the design document's section and the doors read these; nobody writes a second.
 *
 * Everything here is PLAIN LINES, never Markdown and never HTML: a person's "#", "*", "|" and "<" are words.
 * Whoever writes a line into a format escapes it there. What a line of a TEXT gives a meaning of its own (its
 * brackets, what parts two things) is held here: a title, a name or an option that holds such a mark is quoted
 * there (`inText`).
 */

export const STATE_WORDS: Record<DecisionState, string> = { decided: 'Decided', proposed: 'Proposed', replaced: 'Replaced' }

const WHOLE_DRAWING = 'the whole drawing'
/** What a line says behind the name of a thing that is gone, after its kind. */
const GONE = 'that is no longer in the drawing'

/**
 * How a line says a stranger's words of one line that stand inside it, given the marks to which that line gives
 * a meaning (none for who decided: the line says it with no mark around it). The page's own places (a card, a
 * fold, a tag, the form, the list's search) say them BARE: there they stand in a place of their own. A text says
 * them `inText`.
 */
type Says = (words: string, marks?: RegExp) => string

const bare: Says = (words) => words

/** Whether the words hold one of the marks, as they are written or in their compatibility form: a full-width bracket and the Greek question mark read as the bracket and the semicolon. */
const holds = (words: string, marks: RegExp): boolean => marks.test(words) || marks.test(words.normalize('NFKC'))

/**
 * In a text (Copy as text, the design document, the scaffold's page): with every run of blanks as one, as the
 * outline says them, so that no view wraps what follows a long run onto a line of its own; then bare, unless
 * they hold one of the line's own marks or a look-alike of one; then in quotation marks that they cannot close,
 * their own quotation mark and backslash written as JSON writes them. So a title does not read as the line's
 * "(replaced by D9)" or "(about: …)" or as a second record, a name not as two things or as one that is gone, an
 * option not as an option and its why not; and whatever holds none of the marks reads as it is.
 */
export const inText: Says = (words, marks) => {
  const said = words.replace(/\s+/g, ' ').trim()
  return marks && holds(said, marks) ? JSON.stringify(said) : said
}

/** After a title its line says "(replaced by …)" and "(about: …)": the two brackets, and the two marks of the quoting itself; and a tag with its state, as the register begins a record's line. */
const IN_A_TITLE = new RegExp(`${/[()"\\]/.source}|\\bD\\d+ (?:${Object.values(STATE_WORDS).join('|')}):`)
/** In the list of what a record is about: the brackets around the list, what parts two things and what says one gone; and, in any case, the line's own words for a thing that is gone and for no thing at all. */
const IN_A_NAME = new RegExp(`${/[()";,\\]/.source}|${GONE}|${WHOLE_DRAWING}`, 'i')
/** In an option's line: what parts the option from its why not. */
const IN_AN_OPTION = /[:"\\]/

/** An item a record is about, in words: its name; of one that is gone, the name it had and that it is gone. */
export function itemSays(item: AboutNow, says: Says = bare): string {
  const name = says(item.name, IN_A_NAME)
  return item.live ? name : `${name}, a ${item.type} ${GONE}`
}

/** A sentence's worth of a record: "D1 Decided: {title}", and of a replaced one what took its place. */
export function headLine(doc: ArchDocument, record: Decision, says: Says = bare): string {
  return `${tagOf(record)} ${STATE_WORDS[record.state]}: ${says(record.title, IN_A_TITLE)}${replacedSays(doc, record)}`
}

/** " (replaced by D1)" behind the title of a record that names what took its place; else nothing. */
export function replacedSays(doc: ArchDocument, record: Decision): string {
  const by = record.state === 'replaced' ? decisionsOf(doc).find((other) => other.id === record.replacedBy) : undefined
  return by ? ` (replaced by ${tagOf(by)})` : ''
}

/** Everything a record is about, whole: each item, or "the whole drawing". */
function aboutSays(items: readonly AboutNow[], says: Says): string {
  return items.length === 0 ? WHOLE_DRAWING : items.map((item) => itemSays(item, says)).join('; ')
}

/** What a record is about in the room of one column: the first item that is in the drawing (else the first) and how many more. */
export function aboutShort(items: readonly AboutNow[]): string {
  if (items.length === 0) return WHOLE_DRAWING
  const lead = itemSays(items.find((item) => item.live) ?? items[0])
  return items.length === 1 ? lead : `${lead} +${items.length - 1}`
}

/** The things considered on one line, for a card: "Considered: a, b (+2)". Undefined where the record has none. */
export function consideredLine(record: Decision, shown = 2): string | undefined {
  const all = record.considered ?? []
  if (all.length === 0) return undefined
  const more = all.length - shown
  return `Considered: ${all.slice(0, shown).map((one) => one.what).join(', ')}${more > 0 ? ` (+${more})` : ''}`
}

/** Who decided and when, as one line; undefined where neither was said. */
export function signedLine(record: Decision, says: Says = bare): string | undefined {
  if (!record.by && !record.on) return undefined
  const verb = record.state === 'proposed' ? 'Proposed' : 'Decided'
  return `${verb}${record.by ? ` by ${says(record.by)}` : ''}${record.on ? ` on ${record.on}` : ''}`
}

/** How many records are in each state, on one line: "3 decisions: 2 decided, 1 proposed". */
function countsLine(doc: ArchDocument): string {
  const records = decisionsOf(doc)
  const of = (state: DecisionState): number => records.filter((record) => record.state === state).length
  const parts = (['decided', 'proposed', 'replaced'] as const).filter((state) => of(state) > 0).map((state) => `${of(state)} ${state}`)
  return `${records.length === 1 ? '1 decision' : `${records.length} decisions`}${parts.length > 0 ? `: ${parts.join(', ')}` : ''}`
}

/** One record in full, part by part: each part's words under its name, with the line breaks they were written with. */
export interface RecordParts {
  /** "D1 Decided: {title}", on one line. */
  head: string
  about: string
  why: string | undefined
  /** Each option with its why not; undefined where none was considered. */
  considered: string[] | undefined
  follows: string | undefined
  /** Who decided and when. */
  signed: string | undefined
}

/** What the options stand under. */
export const CONSIDERED_HEAD = `${PART_NAMES.considered}:`

export function recordParts(doc: ArchDocument, record: Decision, items: readonly AboutNow[], says: Says = bare): RecordParts {
  const under = (name: string, words: string | undefined): string | undefined => (words ? `${name}: ${words}` : undefined)
  return {
    head: headLine(doc, record, says),
    about: `${PART_NAMES.about}: ${aboutSays(items, says)}`,
    why: under(PART_NAMES.why, record.why),
    considered: record.considered?.map(({ what, why }) => `${says(what, IN_AN_OPTION)}${why ? `: ${why}` : ''}`),
    follows: under(PART_NAMES.follows, record.follows),
    signed: signedLine(record, says),
  }
}

/**
 * A part's words as lines of a text: every line after the first is SET IN by two blanks. The words of a part
 * are a stranger's, and a line of them may read as a record's head ("D9 Decided: …") or as a part's name
 * ("Why: …"): set in, it begins as neither begins.
 */
function setIn(words: string): string[] {
  return words.split('\n').map((line, at) => (at === 0 ? line : `  ${line}`))
}

/** One record in full, under its tag: every word of it, for a text and for a search. */
export function recordLines(doc: ArchDocument, record: Decision, items: readonly AboutNow[], says: Says = bare): string[] {
  const { head, about, why, considered, follows, signed } = recordParts(doc, record, items, says)
  const lines = [head, about]
  if (why) lines.push(...setIn(why))
  if (considered) lines.push(CONSIDERED_HEAD, ...considered.flatMap((option) => setIn(`- ${option}`)))
  if (follows) lines.push(...setIn(follows))
  if (signed) lines.push(signed)
  return lines
}

/**
 * The register: the counts, then a line a record (tag, state, title, what it is about); and, `whole`, each
 * record in full under it, a blank line between two. No line where the drawing has no decision. No id is in it.
 */
export function decisionsText(doc: ArchDocument, { whole }: { whole: boolean }): string[] {
  const records = decisionsOf(doc)
  if (records.length === 0) return []
  const read = aboutReader(doc)
  const about = new Map(records.map((record) => [record.id, record.about.map(read)]))
  const lines = [countsLine(doc), ...records.map((record) => `${headLine(doc, record, inText)} (about: ${aboutSays(about.get(record.id) ?? [], inText)})`)]
  if (whole) for (const record of records) lines.push('', ...recordLines(doc, record, about.get(record.id) ?? [], inText))
  return lines
}
