import { CONCEPT_GROUPS, CONCEPTS, conceptById, KINDS } from '../../model/defaults'
import type { ShapeKind } from '../../model/types'
import { awsForLibrary, awsPick, isAwsEntry, isAwsOnly, searchWithAws } from '../rail/aws'
import { basicEntries } from '../rail/families'
import { libraryEntries, recentEntries, searchLibrary, sections } from '../rail/library'
import type { LibraryEntry, LibrarySection } from '../rail/library'
import type { PickEntry, PickSection } from '../rail/pick'

/**
 * What the wrap's dialog offers as the new shape, and how its search and its highlight go. Pure: the chooser
 * draws the answer. The entries, their search and their sections are the rail's library, so a concept that
 * joins the catalogue is offered here by itself. A search looks through AWS's services too, as the library's
 * does: until something is typed the list is the catalogue alone.
 */

/** What the new shape is: a concept of the catalogue, or a basic shape. */
export type KindChoice = import('../../model/types').KindChoice

/** The heading of the basic shapes, as the rail has it on their entries. */
const basicGroup = (): string => basicEntries()[0].group

/** Basic shapes that hold no diagram: a region, words, a picture from a file. They change to a basic outline only (ui/turnInto). */
export const NOT_OFFERED: readonly ShapeKind[] = ['zone', 'text', 'note', 'image']

/** True for a concept that is drawn as a region several shapes wide. */
function isRegion(entry: LibraryEntry): boolean {
  return conceptById(entry.id)?.kind === 'zone'
}

/** Every concept that is drawn as a region, as the Library lists them: what a zone can change to (ui/turnInto). */
export function regionsOffered(themeId: string): LibraryEntry[] {
  return libraryEntries(CONCEPTS, CONCEPT_GROUPS, themeId).filter(isRegion)
}

/**
 * Every concept and every basic shape that can hold a diagram: all but zones (the basic one and each concept
 * that is drawn as one), text, note and picture. The basic shapes come last, or first in Basic. `leftOut`:
 * the basic shapes a list of its own leaves out in their place ("Change shape…" has the zone, text and note).
 */
export function offered(themeId: string, basicFirst: boolean, leftOut: readonly ShapeKind[] = NOT_OFFERED): LibraryEntry[] {
  const concepts = libraryEntries(CONCEPTS, CONCEPT_GROUPS, themeId).filter((entry) => !isRegion(entry))
  const basics = basicEntries().filter((entry) => !leftOut.includes(entry.kind))
  return basicFirst ? [...basics, ...concepts] : [...concepts, ...basics]
}

const awsLists = new Map<string, LibraryEntry[]>()

/**
 * AWS's services as a search of the dialog finds them, shown the way the shape theme `themeId` draws them: in
 * one last section, "AWS", each once (the three the catalogue has itself are found there). Made once for a theme.
 */
export function awsOffered(themeId: string): LibraryEntry[] {
  let known = awsLists.get(themeId)
  if (!known) {
    known = awsForLibrary(themeId).filter((entry) => isAwsOnly(entry.id) && !isRegion(entry))
    awsLists.set(themeId, known)
  }
  return known
}

export function isBasic(entry: LibraryEntry): boolean {
  return entry.group === basicGroup()
}

export function choiceOf(entry: LibraryEntry): KindChoice {
  return isBasic(entry) ? { kind: entry.kind } : { concept: entry.id }
}

/**
 * The entry of a choice, or undefined when it is not offered (a concept that left the catalogue) or nothing is
 * chosen (null: shapes of several sorts). With a shape theme handed in, a concept that is none of `entries` is
 * looked for among AWS's services too: one that a search found stays the choice when the search is emptied.
 */
export function entryOf(entries: readonly LibraryEntry[], choice: KindChoice | null, themeId?: string): LibraryEntry | undefined {
  if (!choice) return undefined
  if (!('concept' in choice)) return entries.find((entry) => isBasic(entry) && entry.kind === choice.kind)
  const own = entries.find((entry) => !isBasic(entry) && entry.id === choice.concept)
  if (own || themeId === undefined || !isAwsOnly(choice.concept)) return own
  return awsOffered(themeId).find((entry) => entry.id === choice.concept)
}

/**
 * What is chosen when the dialog opens: the kind of the last wrap of this session, else "Step" in AI factory
 * (it does work and has no limit of its own, so a run goes inside it), the rounded box in Basic.
 */
export function firstChoice(entries: readonly LibraryEntry[], last: KindChoice | null, basic: boolean, themeId?: string): KindChoice {
  if (last && entryOf(entries, last, themeId)) return last
  const usual: KindChoice = basic ? { kind: 'roundedBox' } : { concept: 'step' }
  if (entryOf(entries, usual)) return usual
  return entries.length > 0 ? choiceOf(entries[0]) : { kind: 'roundedBox' }
}

/** The text a new shape of this kind starts with: what the Name field shows until a person types in it. */
export function ownText(entry: LibraryEntry | undefined): string {
  if (!entry) return ''
  const text = isBasic(entry) ? KINDS[entry.kind].label : conceptById(entry.id)?.label
  return (text ?? '').replace(/\s+/g, ' ').trim() || entry.name
}

/** What the dialog calls the chosen kind beside its picture: the entry's name, and of a service of AWS its whole name. */
export function chosenName(entry: LibraryEntry): string {
  return isAwsEntry(entry) ? entry.full : entry.name
}

export interface ChooserList {
  /** The rows in the order the arrow keys walk them. With no search, the recently used come first, a second time. */
  rows: LibraryEntry[]
  sections: PickSection[]
  /** The same sections as the library has them: what the arrow keys count rows of tiles by. */
  groups: LibrarySection[]
  /**
   * The row Enter should choose: the best match of a search; with no search, the chosen kind's first row. −1: no
   * row (nothing matches; or nothing is typed and nothing is chosen: Enter then chooses nothing; or nothing is
   * typed and the chosen kind is a service of AWS, which the list does not show then: Enter keeps it all the same).
   */
  best: number
}

export interface ChooserOptions {
  /**
   * The list opens on what a shape already is, so that it is seen among its neighbours: the chosen kind's row
   * is the one in its own section, past its copy among the recently used; and a service of AWS, which the list
   * holds only for a search, heads it as the one row of its section.
   */
  inItsSection?: boolean
}

/** Where a row, or the list's window, begins and ends on the page, top to bottom. */
export interface Span {
  top: number
  bottom: number
}

/**
 * True where a row is in sight: its middle lies in the list's window, so more than half of it is seen. The
 * wheel moves the list and not the frame, and Enter takes no row that is out of sight.
 */
export function inSight(row: Span, window: Span): boolean {
  const middle = (row.top + row.bottom) / 2
  return middle >= window.top && middle <= window.bottom
}

/** A row as a tile or a line. A service of AWS shows its short word, as in the library; its whole name is in the hint. */
const toPick = (entry: LibraryEntry): PickEntry =>
  isAwsEntry(entry) ? awsPick(entry) : { id: rowId(entry), name: entry.name, hint: entry.hint, kind: entry.kind, fill: entry.fill, art: entry.art }

/** A basic shape and a concept may share a word ("database"): a row is told from every other by this. */
export function rowId(entry: LibraryEntry): string {
  return isBasic(entry) ? `kind:${entry.kind}` : entry.id
}

/**
 * The list for what is typed in the search field, with `chosen` as the row a bare Enter keeps while nothing is
 * typed. With a shape theme handed in, a search finds AWS's services as well: the catalogue's matches first and
 * AWS's after them, and who leads is the library's one rule (`searchWithAws`).
 */
export function chooserList(entries: readonly LibraryEntry[], recentIds: readonly string[], query: string, chosen: KindChoice | null, themeId?: string, { inItsSection = false }: ChooserOptions = {}): ChooserList {
  if (query.trim() === '') {
    const whole = withRecent(entries, recentEntries(entries.filter((entry) => !isBasic(entry)), recentIds))
    const mine = entryOf(entries, chosen, themeId)
    const { rows, groups } = inItsSection && mine && !whole.rows.includes(mine) ? headedBy(mine, whole) : whole
    // Nothing chosen: no row is Enter's until an arrow or a search highlights one. (A chosen kind the list no longer has: the first row.)
    const first = chosen && rows.length > 0 ? 0 : -1
    const own = mine ? (inItsSection ? rows.lastIndexOf(mine) : rows.indexOf(mine)) : first
    return { rows, groups, sections: toSections(groups), best: own }
  }
  const found = themeId === undefined ? searchLibrary(entries, query) : searchWithAws(entries, awsOffered(themeId), query)
  const groups = sections(found.entries)
  return { rows: found.entries, groups, sections: toSections(groups), best: found.best }
}

interface Listed {
  rows: LibraryEntry[]
  groups: LibrarySection[]
}

/** Sections whose rows stand `by` places further down the list. */
const movedDown = (groups: readonly LibrarySection[], by: number): LibrarySection[] =>
  groups.map((section) => ({ ...section, rows: section.rows.map((row) => ({ entry: row.entry, index: row.index + by })) }))

/**
 * The whole list with what was used lately as a section of its own: at the head, or, where the basic shapes
 * come first (Basic), right after them.
 */
function withRecent(entries: readonly LibraryEntry[], recent: readonly LibraryEntry[]): Listed {
  if (entries.length === 0 || !isBasic(entries[0])) return { rows: [...recent, ...entries], groups: sections(entries, recent) }
  const basics = entries.filter(isBasic)
  const concepts = entries.filter((entry) => !isBasic(entry))
  return { rows: [...basics, ...recent, ...concepts], groups: [...sections(basics), ...movedDown(sections(concepts, recent), basics.length)] }
}

/** A list with one entry it does not hold at its head, as the one row of the entry's own section. */
function headedBy(entry: LibraryEntry, list: Listed): Listed {
  return { rows: [entry, ...list.rows], groups: [...sections([entry]), ...movedDown(list.groups, 1)] }
}

function toSections(list: readonly LibrarySection[]): PickSection[] {
  return list.map((section) => ({ title: section.group, rows: section.rows.map(({ entry, index }) => ({ entry: toPick(entry), index })) }))
}
