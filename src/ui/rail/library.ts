import { CLASSIC_THEME } from '../../art'
import { packPictureId } from '../../art/registry'
import { arrivalOf, cameFirstNamed, leadsOnlyNamed, leadsOnlyTypedWhole, leavesEverydayWords, standsBackFor } from '../../model/arrivals'
import { CONCEPT_GROUPS, conceptById, CONCEPTS, conceptLook, KINDS } from '../../model/defaults'
import { typedAsOne } from '../../find/asOneWord'
import type { ConceptSpec } from '../../model/defaults'
import { aProductGivesWay, aWholeLabelLeads } from '../../model/productShapes'
import { isPluralOfAName, shortNamesOf } from '../../model/shapeNameWords'
import type { Color, ShapeKind } from '../../model/types'
import { isCopiedShapeId } from '../../packs/id'

/**
 * The concept library's contents, its search and the way the arrow keys walk it. Pure, so the flyout only
 * has to draw the result.
 */

export interface LibraryEntry {
  /** Concept id, as in `CONCEPTS`. */
  id: string
  name: string
  hint: string
  group: string
  /** The shape a diagram in this shape theme draws the concept with: 'art' when the theme has artwork for it. */
  kind: ShapeKind
  /** The colour a shape dropped from this entry will have. Left out for a basic shape, which is shown as a line icon. */
  fill?: Color
  /** Id of the artwork the theme draws the concept with ("<theme>/<concept id>"), when it has one. */
  art?: string
  /** Other words people look for this by: its starting label, its shape's name and everyday synonyms. */
  aliases: string
  /** The title it stands under where that is not its `group`: the name of its pack, in a list by pack. */
  under?: string
  /** What tells its section from every other where the title does not: the folder of an installed pack, whose name is a stranger's. */
  section?: string
  /** Its place in the list by category, in a list of another order: what a search breaks a tie by. */
  rank?: number
}

/**
 * The everyday words a concept is also found by, as one string: what people type when they look for it ("db",
 * "pr", "prod") and its name, its starting label, its shape and its hint do not already say. They are the
 * `words` of the shape's own file; empty when the file gives none.
 */
export function everydayWords(conceptId: string): string {
  return conceptById(conceptId)?.words ?? ''
}

function toEntry(concept: ConceptSpec, themeId: string): LibraryEntry {
  const look = conceptLook(concept, themeId)
  const entry: LibraryEntry = {
    id: concept.id,
    name: concept.name,
    hint: concept.hint,
    group: concept.group,
    kind: look.kind,
    fill: look.style.fill,
    // The basic shape's name is a search word in every theme: a database is "the cylinder" whatever it is drawn as.
    aliases: [concept.label, KINDS[concept.kind].name, everydayWords(concept.id)].join(' '),
  }
  if (look.art) entry.art = look.art
  return entry
}

/**
 * Every concept, group by group: the groups in `order` (the catalogue's own section order by default),
 * the concepts of each group in catalogue order. Each is shown the way the shape theme `themeId` draws it
 * (the classic basic shapes by default); the theme changes the pictures and nothing else.
 */
export function libraryEntries(
  concepts: readonly ConceptSpec[] = CONCEPTS,
  order: readonly string[] = CONCEPT_GROUPS,
  themeId: string = CLASSIC_THEME,
): LibraryEntry[] {
  const known = order.flatMap((group) => concepts.filter((c) => c.group === group))
  // A group the order does not mention still shows up, after the ones it does.
  const rest = concepts.filter((c) => !order.includes(c.group))
  return [...known, ...rest].map((concept) => toEntry(concept, themeId))
}

/**
 * Every concept of `groups`, group after group, each under its group's title: the list by pack. A row keeps its
 * category and knows its place in the list by category, so that a search lights the row it lights there,
 * wherever it finds one there. A group that names a `section` is told by it and not by its title.
 */
export function groupedEntries(
  groups: ReadonlyArray<{ group: string; concepts: readonly ConceptSpec[]; section?: string }>,
  themeId: string = CLASSIC_THEME,
): LibraryEntry[] {
  const byCategory = new Map(libraryEntries().map((entry, place) => [entry.id, place]))
  return groups.flatMap(({ group, concepts, section }) =>
    concepts.map((concept) => {
      const entry = toEntry(concept, themeId)
      if (group !== entry.group) entry.under = group
      if (section !== undefined) entry.section = section
      entry.rank = byCategory.get(entry.id) ?? byCategory.size
      return entry
    }),
  )
}

/**
 * `entries` with the rows of `groups` taken from their places and laid last: group after group, each row under its
 * group's name, in the group's own order. Every row knows its place in `entries`, so that a search lights the row
 * that it lights there.
 */
export function laidLast(entries: readonly LibraryEntry[], groups: ReadonlyArray<{ group: string; concepts: ReadonlyArray<{ id: string }> }>): LibraryEntry[] {
  const placed = new Map(entries.map((entry, place) => [entry.id, { ...entry, rank: entry.rank ?? place }]))
  const last = groups.flatMap(({ group, concepts }) =>
    concepts.flatMap(({ id }) => {
      const entry = placed.get(id)
      placed.delete(id)
      return entry ? [{ ...entry, under: group }] : []
    }),
  )
  return [...placed.values(), ...last]
}

/** The title an entry stands under: its pack's name in a list by pack, else its group. */
function titleOf(entry: LibraryEntry): string {
  return entry.under ?? entry.group
}

/** What tells the section of an entry from every other section: its title, or the key that the entry names. */
function sectionOf(entry: LibraryEntry): string {
  return entry.section ?? titleOf(entry)
}

/** A search's matches with those of the sections `last` after all the others, each in the order it had; the closest match stays the closest. */
export function withLast<Found extends { entries: LibraryEntry[]; best: number }>(found: Found, last: readonly string[]): Found {
  const isLast = (entry: LibraryEntry) => last.includes(sectionOf(entry))
  const entries = [...found.entries.filter((entry) => !isLast(entry)), ...found.entries.filter(isLast)]
  return { ...found, entries, best: entries.indexOf(found.entries[found.best]) }
}

/**
 * A search's matches with those among the shapes of installed packs (`theirs`) after them all. The closest match
 * stays the one of the app wherever the app has one, whatever a pack's shape is called: a shape of a pack is the
 * closest only where nothing of the app was found, or nothing but a name whose words were typed as one: begun, or whole where the pack's shape says the word itself.
 */
export function withInstalled<Found extends LibrarySearch>(found: Found, theirs: LibrarySearch): Found {
  const keeps = found.best >= 0 && found.bestBy?.endsWith('as one') !== true
  const best = keeps || keepsTheLead(found, theirs) ? found.best : found.entries.length + theirs.best
  return { ...found, entries: [...found.entries, ...theirs.entries], best }
}

/**
 * True when the theme draws at least one of the entries with artwork: the library then shows pictures in a grid. A picture that a pack draws of its
 * own shape is the same in every theme and is none of the theme's: Classic shapes stays a list with such a shape in it.
 */
export function hasArtwork(entries: readonly LibraryEntry[]): boolean {
  return entries.some((entry) => entry.art !== undefined && entry.art !== packPictureId(entry.id))
}

/** The sections that have entries, in the order they appear. */
export function groupsOf(entries: readonly LibraryEntry[]): string[] {
  return [...new Set(entries.map(sectionOf))]
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

/** Whether a character, by its code, stands inside a word as `words` cuts them: a small letter from a to z, or a digit. */
const isInAWord = (code: number): boolean => (code >= 97 && code <= 122) || (code >= 48 && code <= 57)

/**
 * Whether one of the `words` of a text begins with a term, which is itself one of such words. The text is read and not cut: a key typed into the
 * Library asks this of every text of every entry.
 */
export function beginsAWord(text: string, term: string): boolean {
  const said = text.toLowerCase()
  for (let at = said.indexOf(term); at >= 0; at = said.indexOf(term, at + 1)) {
    if (at === 0 || !isInAWord(said.charCodeAt(at - 1))) return true
  }
  return false
}

const NO_MATCH = Number.POSITIVE_INFINITY

/** The worst score of a term that fits the entry's name: its start (0) or the start of a later word of it (1). */
const IN_NAME = 1

/**
 * What a region (a zone) gives way by when it and a shape are named for what was typed equally well: less
 * than a whole step, so it still comes before anything that fits less well.
 */
const REGION_GIVES_WAY = 0.5

/** The fit of a term that begins a word of the name of the entry's section, and of nothing before it. */
const BY_SECTION = 4

/**
 * What a shape that names a product keeps of its lead over a shape that only the name of its section found: an eighth. So a product that its name, a
 * label, an everyday word or its hint finds follows every shape that names none and is found so, keeps the order it has among the products, and still
 * comes before a shape that only the name of its section or of its pack found.
 */
const A_PRODUCT_KEEPS = 1 / 8

/** The fit of a term that begins a word of the title an entry stands under, and of nothing else of it. */
const BY_TITLE = 5

/**
 * Where one search term is found in what an entry says: 0 is best, `NO_MATCH` means it is not found at all.
 * A term only ever matches the START of a word. That keeps one-letter queries from matching nearly
 * everything, and it means a longer query can never bring back a row a shorter one had dropped.
 */
function foundBy(entry: LibraryEntry, term: string): number {
  if (entry.name.toLowerCase().startsWith(term)) return 0
  if (beginsAWord(entry.name, term)) return 1
  if (beginsAWord(entry.aliases, term)) return 2
  if (beginsAWord(entry.hint, term)) return 3
  // The section's own name comes last: "tests" lists the whole Tests section, behind anything named for it.
  if (beginsAWord(entry.group, term)) return BY_SECTION
  // By pack the pack's name is a search word too, the last one: "c4 model" lists the whole pack.
  if (entry.under && beginsAWord(entry.under, term)) return BY_TITLE
  return NO_MATCH
}

/**
 * How well one search term fits an entry: where it is found, and later than that for a shape that names a product and gives way for the term.
 * @param byItsLabel true where what was typed is the whole label by which the entry's shape leads (`aWholeLabelLeads`, `leadsOnlyNamed`): it gives way for no term
 */
function termScore(entry: LibraryEntry, term: string, byItsLabel: boolean): number {
  const fit = foundBy(entry, term)
  return fit < BY_SECTION && !byItsLabel && aProductGivesWay(entry.id, term) ? BY_SECTION - (BY_SECTION - fit) * A_PRODUCT_KEEPS : fit
}

/**
 * Whether the words typed are a beginning of one word of the entry's name, written apart: “sales force” is Salesforce, and “hub sp” on its way to HubSpot.
 * The list of commands finds such a name too (`matchQuery` of ../../commands/fuzzy.ts).
 */
const isNamedApart = (entry: LibraryEntry, terms: readonly string[]): boolean => terms.length > 1 && beginsAWord(entry.name, terms.join(''))

/**
 * Whether a typed word is found nowhere else and is words of the entry's name, or of the label its shape starts with, typed as one: “flourmill” is Flour mill.
 * The other typed words are found as ever.
 */
function isNamedAsOne(entry: LibraryEntry, terms: readonly string[]): boolean {
  const names = [entry.name, conceptById(entry.id)?.label ?? ''].map((name) => name.toLowerCase())
  return terms.every((term) => foundBy(entry, term) !== NO_MATCH || names.some((name) => typedAsOne(term, name) !== null))
}

/** Whether the entry's whole name is what was typed, its words typed as one. */
function isWholeNameAsOne(entry: LibraryEntry, typed: string): boolean {
  const letters = typedAsOne(typed, entry.name.toLowerCase())
  return letters?.at(0) === 0 && letters.at(-1) === entry.name.length - 1
}

/** Whether each typed word begins a word of the entry's name, of its label or of its hint: more than an everyday word of it, or the name of its section. */
function saysItself(entry: LibraryEntry, terms: readonly string[]): boolean {
  const concept = conceptById(entry.id)
  const own = [entry.name, concept?.name ?? '', concept?.label ?? '', entry.hint]
  return terms.every((term) => own.some((text) => beginsAWord(text, term)))
}

/** How an entry fits what was typed: whether only by the title it stands under, how well, and where it stands by category. */
interface Fit {
  byTitle: boolean
  score: number
  place: number
}

/** Whether `a` is a closer match than `b`: found without its title first, then the better score, then the earlier place. */
function closer(a: Fit, b: Fit): boolean {
  if (a.byTitle !== b.byTitle) return b.byTitle
  return a.score !== b.score ? a.score < b.score : a.place < b.place
}

/** A match at its place in the list: how it fits, and how its shape stands to the shapes that came before its pack. */
interface Match {
  at: number
  /** The id of its shape. */
  shape: string
  fit: Fit
  /** When its shape came (`arrivalOf`): 0 for the first catalogue, and for a shape that no pack of the app brings. */
  since: number
  /** Its pack takes no half-typed word (`leadsOnlyTypedWhole`), and a typed word is none of its own words (`ownWords`) whole. */
  halfTyped: boolean
  /** Each typed word is a whole word of its name, which says more than them: an older shape named so keeps the lead. */
  inItsName: boolean
  /** Each typed word is one of its everyday words, whole: it keeps the lead over a later shape that leaves such words (`leavesEverydayWords`). */
  everyday: boolean
  /** Its shape leads only for its whole name or label, and what was typed is neither (`isPassedOver`). */
  passedOver: boolean
  /** Its name has each typed word whole, and it gives way for none of them (`isNamedWith`). */
  namedWith: boolean
  /** A typed word is only in what is said about it (`isOnlyDescribed`). */
  described: boolean
  /** What found it: what it says itself (`saysItself`), another word that it is found by, or nothing but its name typed as one or apart ('apart', which is told as 'also called'). */
  by: 'itself' | 'apart' | BestBy
}

/** What was typed, as every entry is held against it: its words, and all of it in small letters. */
interface Typing {
  query: string
  terms: readonly string[]
  typed: string
  /** Whether a shape leads by its whole label (`aWholeLabelLeads`). */
  itsLabelLeads: (shape: string) => boolean
}

/** How an entry fits the typed words, each by itself: the sum of their fits, whether all are in its name, and whether one is in the title that it stands under alone. */
function termsFit(entry: LibraryEntry, { terms, typed, itsLabelLeads }: Typing): { score: number; named: boolean; byTitle: boolean } {
  // A shape that leads only where it is named gives way for no word of its whole label.
  const byItsLabel = itsLabelLeads(entry.id) || (leadsOnlyNamed(entry.id) && isItsLabel(entry, typed))
  let score = 0
  let named = true
  let byTitle = false
  for (const term of terms) {
    const fit = termScore(entry, term, byItsLabel)
    score += fit
    if (fit > IN_NAME) named = false
    if (fit === BY_TITLE) byTitle = true
  }
  return { score, named, byTitle }
}

/** What finds an entry of which a typed word is found nowhere: its name typed apart or as one, and null where that does not either. */
function byItsNameAlone(entry: LibraryEntry, { terms, typed }: Typing): 'apart' | 'begun as one' | 'ended as one' | null {
  if (isNamedApart(entry, terms)) return 'apart'
  if (!isNamedAsOne(entry, terms)) return null
  return isWholeNameAsOne(entry, typed) ? 'ended as one' : 'begun as one'
}

/** An entry as a match that stands `at` this place of the list: null where what was typed does not find it. */
function matchOf(entry: LibraryEntry, at: number, typing: Typing): Match | null {
  const { query, terms, typed } = typing
  const { score: sum, named, byTitle } = termsFit(entry, typing)
  const by = sum === NO_MATCH ? byItsNameAlone(entry, typing) : saysItself(entry, terms) ? 'itself' : 'also called'
  if (by === null) return null
  const typedOut = isTypedOut(entry, typed)
  let score = sum === NO_MATCH ? (by === 'ended as one' ? -1 : 0) : sum
  // The name typed out in full beats every other match, wherever it stands in the list.
  if (isItsName(entry, typed)) score = -1
  else if (named && entry.kind === 'zone' && !isItsLabel(entry, typed)) score += REGION_GIVES_WAY
  const since = arrivalOf(entry.id) ?? 0
  return {
    at,
    shape: entry.id,
    fit: { byTitle, score, place: entry.rank ?? at },
    since,
    by,
    halfTyped: !typedOut && leadsOnlyTypedWhole(since) && !saysWhole(ownWords(entry), terms),
    inItsName: !typedOut && named && saysWhole(words(entry.name), terms),
    everyday: saysWhole(words(everydayWords(entry.id)), terms),
    passedOver: isPassedOver(entry, typed),
    namedWith: isNamedWith(entry, query),
    described: isOnlyDescribed(entry, terms),
  }
}

/** Whether `a` came before `b`, or with it and is the closer match. */
function elder(a: Match, b: Match): boolean {
  return a.since !== b.since ? a.since < b.since : closer(a.fit, b.fit)
}

/** The first of the matches by an order, among those that may be first. */
function first(found: readonly Match[], before: (a: Match, b: Match) => boolean, may: (match: Match) => boolean): Match | undefined {
  let led: Match | undefined
  for (const match of found) if (may(match) && (led === undefined || before(match, led))) led = match
  return led
}

/**
 * The match that Enter picks, by the one that leads (`leading`): that one, but where it holds a typed word only in what is said about it, the first in the
 * order by category whose name has each typed word whole, one that is passed over too.
 */
function lit(matched: readonly Match[], led: number): number {
  if (matched.find((match) => match.at === led)?.described !== true) return led
  return first(matched, (a, b) => a.fit.place < b.fit.place, (match) => match.namedWith)?.at ?? led
}

/**
 * The match that leads, −1 where nothing matches: the closest, but for a half-typed shape where a shape that came before it matches too. Where
 * each typed word is a whole word of its name, the eldest match that is named so; and where that one leaves everyday words (`leavesEverydayWords`),
 * the eldest shape before it that has each typed word among its own. A match that is passed over (`isPassedOver`) is none of these while another matches;
 * where every match is passed over, it is the one whose shape came first among such shapes (`cameFirstNamed`), wherever it stands in the list.
 */
function leading(matched: readonly Match[]): number {
  const found = matched.filter((match) => !match.passedOver)
  if (found.length === 0) {
    const eldest = cameFirstNamed(matched.map((match) => match.shape))
    return matched.find((match) => match.shape === eldest)?.at ?? -1
  }
  const earliest = found.reduce((least, match) => Math.min(least, match.since), Number.POSITIVE_INFINITY)
  const closest = first(found, (a, b) => closer(a.fit, b.fit), (match) => !match.halfTyped || match.since === earliest)
  if (!closest?.inItsName) return closest?.at ?? -1
  const named = first(found, elder, (match) => match.inItsName) ?? closest
  const known = leavesEverydayWords(named.since) ? first(found, elder, (match) => match.everyday && match.since < named.since) : undefined
  return (known ?? named).at
}

/** Whether each typed word is one of these words, whole. */
const saysWhole = (said: readonly string[], terms: readonly string[]): boolean => terms.every((term) => said.includes(term))

/** The words that are a shape's own: those of its name and of its label, and its everyday words. The name of its kind is none: many shapes share it. */
const ownWords = (entry: LibraryEntry): string[] => words([entry.name, conceptById(entry.id)?.label ?? '', everydayWords(entry.id)].join(' '))

/** True where what was typed is the whole label that the entry's shape starts with, for a shape that comes with the app: a copied pack's zone gives way as ever. */
const isItsLabel = (entry: LibraryEntry, typed: string): boolean => !isCopiedShapeId(entry.id) && conceptById(entry.id)?.label.toLowerCase() === typed

/** True where what was typed is the entry's whole name, or what people call its shape for short (`shortNamesOf`): "hub" is GitHub. */
function isItsName(entry: LibraryEntry, typed: string): boolean {
  if (entry.name.toLowerCase() === typed) return true
  const concept = conceptById(entry.id)
  return concept !== undefined && shortNamesOf(concept).includes(typed)
}

/** True where what was typed is the entry's whole name, as `isItsName` reads it, or the whole label that its shape starts with. */
const isTypedOut = (entry: LibraryEntry, typed: string): boolean => isItsName(entry, typed) || isItsLabel(entry, typed)

/**
 * True where an entry is passed over as the closest match while another entry matches: its shape leads only where it is named (`standsBackFor`:
 * one that leads only typed out, or one that came to a pack after the first set of that pack and whose pack no typed word says), and what was
 * typed is neither its whole name nor its whole label.
 * @param typed what was typed, in small letters, without the blanks around it
 */
export const isPassedOver = (entry: LibraryEntry, typed: string): boolean => leadsOnlyNamed(entry.id) && !isTypedOut(entry, typed) && standsBackFor(entry.id, words(typed))

/** Whether the entry's name has each typed word whole. A shape that names a product has a word so only where it does not give way for it (`aProductGivesWay`). */
export function isNamedWith(entry: LibraryEntry, query: string): boolean {
  const terms = words(query)
  return terms.length > 0 && saysWhole(words(entry.name), terms) && !terms.some((term) => aProductGivesWay(entry.id, term))
}

/** The worst place of a term that an entry is called by: its name, its label, the name of its kind or an everyday word. */
const IN_WHAT_IT_IS_CALLED = 2

/** Whether a typed word is no plural of its name and stands in nothing that the entry is called by: only in its hint, or in the name of its section or of its pack. */
const isOnlyDescribed = (entry: LibraryEntry, terms: readonly string[]): boolean =>
  terms.some((term) => foundBy(entry, term) > IN_WHAT_IT_IS_CALLED && !isPluralOfAName(entry.name, term))

export interface LibrarySearch<Entry extends LibraryEntry = LibraryEntry> {
  /** Matching entries, still in catalogue order so rows only ever disappear as the query grows. */
  entries: Entry[]
  /** Index into `entries` of the closest match: the row Enter should pick. −1 when nothing matches. */
  best: number
  /** Set where the closest match does not say what was typed itself (`BestBy`). */
  bestBy?: BestBy
  /** Set where the closest match holds a typed word only in what is said about it (`isOnlyDescribed`). */
  described?: true
  /** Set where the closest match leads by the whole words of its name alone, before a shape that is not passed over. */
  byItsName?: true
}

/**
 * What found a closest match that does not say what was typed itself: words of its name typed as one, begun or all of them to the end of the name, or only a
 * word that it is also called by.
 */
export type BestBy = 'begun as one' | 'ended as one' | 'also called'

type Lead = Pick<LibrarySearch, 'best' | 'bestBy'>

/**
 * Whether the closest match of a search stays the closest with the matches of `after` behind it. A name whose words were typed as one gives way to every match
 * found without that; one that was typed to its end only to a match that says what was typed itself, and it leads before one that is only called so.
 */
export function keepsTheLead(found: Lead, after: Lead): boolean {
  if (after.best < 0 || found.best < 0) return after.best < 0
  if (after.bestBy === 'begun as one') return true
  if (after.bestBy === 'ended as one') return found.bestBy === undefined || found.bestBy === 'ended as one'
  return found.bestBy !== 'begun as one' && (found.bestBy !== 'ended as one' || after.bestBy === 'also called')
}

/**
 * Filters the library by a typed query. Every word of the query has to fit the entry somewhere.
 *
 * Of the entries that fit equally well the first in the list is the closest match, with one exception: when
 * what was typed is in the names of a shape and of a region alike ("agent": Agent runtime, a zone, and Agent
 * loop), the shape is. A shape is what is added far more often, and Enter on a region drops a boundary
 * several shapes wide. A region found by any other word of its own keeps its place, and so does one whose own
 * whole label is what was typed: "stage" is Factory stage, which a drawing shows as "Stage".
 *
 * A shape that names a product (`aProductGivesWay`) follows every shape that names none and that its name, a label, an everyday word or its hint finds,
 * whatever their categories: "open" is OpenCode though OpenClaw begins so too, and "tasks" is Work queue, which says so of itself, though the hint of
 * GitHub Issues holds the word. Its whole name lights the product, and so does the word that is its own, typed whole: "openclaw", "workers".
 * So does its whole label of several words where one of them is another product's own (`aWholeLabelLeads`): "cloud cdn" lights Google Cloud CDN,
 * though "cdn" is Cloudflare CDN's own word.
 *
 * A shape of a pack that takes no half-typed word (`leadsOnlyTypedWhole`) leads only for a word typed whole: its whole name or label, or words that are
 * each a whole word of its name or of its label or one of its everyday words. A word that is only begun, a word of its hint and the name of its kind
 * stay with the shape that led before the pack came: "cat" is Context graph, "catalog" is Data catalog. And where the name of a shape that came before
 * says every typed word whole too, that shape leads: "log" is Audit log though Log file begins so. Shapes that came together keep their order.
 *
 * A shape of a pack that leaves everyday words (`leavesEverydayWords`) and holds the typed words only in a longer name gives the lead to a shape that
 * came before it and has each of them among its everyday words: "actor" is User, which people call so, though Threat actor mark says the word. Its
 * whole name still lights it.
 *
 * A shape that leads only where it is named (`leadsOnlyNamed` of ../../model/arrivals.ts) is the closest match where its whole name or label was typed, and else only where nothing
 * else matches: "secret manager" lights Google Cloud Secret Manager, "secret manage" the shape that it lit before that one came. Where two such
 * shapes alone match, the one that came first is lit: "google cloud sec" is Google Cloud Secret Manager, as before Google Cloud Security Command
 * Center came.
 *
 * A name that has each typed word whole leads before a shape that holds one of them only in its hint or in the name of its section: "payments" lights Payments
 * and billing, though the hint of an older shape says the word. This holds for a shape that leads only where it is named too. A word that is only begun, a
 * word that the older shape is called by, and a product that gives way for the word leave the lead where it was.
 *
 * A name of one word that was typed with a space in it (`isNamedApart`), and a name of several that was typed as one (`isNamedAsOne`), is listed too, and lit
 * where nothing else is found. One that was typed as one to its end is lit too where the others are only called so, as in the list of commands: "killswitch"
 * is Kill switch, though people call Feature flag service so.
 *
 * In a list by pack a row found only by its pack's name stands behind every row found without it, and rows
 * that fit alike go by their place by category: so the closest match is the row that the list by category
 * lights, wherever that list finds one.
 */
export function searchLibrary(entries: readonly LibraryEntry[], query: string): LibrarySearch {
  const terms = words(query)
  if (terms.length === 0) return { entries: [...entries], best: entries.length > 0 ? 0 : -1 }
  const typed = query.trim().toLowerCase()
  const typing: Typing = { query, terms, typed, itsLabelLeads: aWholeLabelLeads(query, (shape) => conceptById(shape)?.label) }
  const matches: LibraryEntry[] = []
  const found: Match[] = []
  for (const entry of entries) {
    const match = matchOf(entry, matches.length, typing)
    if (!match) continue
    found.push(match)
    matches.push(entry)
  }
  const spaced = found.filter(({ by }) => by !== 'begun as one' && by !== 'ended as one')
  const plain = spaced.filter(({ by }) => by !== 'apart')
  const typedToTheEnd = found.some(({ by }) => by === 'itself') ? [] : found.filter(({ by }) => by === 'ended as one')
  const among = [typedToTheEnd, plain, spaced, found].find((some) => some.length > 0) ?? []
  const led = leading(among)
  const best = lit(among, led)
  const how = {
    ...(found[best]?.described && { described: true as const }),
    ...(best !== led && !found[led].passedOver && !found[led].fit.byTitle && { byItsName: true as const }),
  }
  const by = found[best]?.by
  if (by === undefined || by === 'itself') return { entries: matches, best, ...how }
  return { entries: matches, best, ...how, bestBy: by === 'apart' ? 'also called' : by }
}

/** Heading of the section that repeats what was picked lately. (No group of the catalogue has this name.) */
export const RECENT_SECTION = 'Recently used'

/**
 * The entries behind a list of concept ids, in the order of the ids (most recently picked first).
 * Ids the library does not know (a concept that has since been removed) are skipped.
 */
export function recentEntries(entries: readonly LibraryEntry[], ids: readonly string[]): LibraryEntry[] {
  const byId = new Map(entries.map((e) => [e.id, e]))
  return ids.flatMap((id) => byId.get(id) ?? [])
}

export interface LibrarySection {
  /** What tells the section from every other: its heading (a group of the catalogue, the name of a pack of the app, `RECENT_SECTION`) or the key of an installed pack. */
  group: string
  /** The heading, where `group` is not it. */
  title?: string
  /** Each row with its position in the flat list, which is what the arrow keys walk. */
  rows: Array<{ entry: LibraryEntry; index: number }>
}

/**
 * Splits a flat result list into its groups, keeping the flat order. Entries given as `recent` come first,
 * as a section of their own: they are rows like any other, so the flat list holds them twice.
 */
export function sections(entries: readonly LibraryEntry[], recent: readonly LibraryEntry[] = []): LibrarySection[] {
  const out: LibrarySection[] = []
  let index = 0
  if (recent.length > 0) out.push({ group: RECENT_SECTION, rows: recent.map((entry) => ({ entry, index: index++ })) })
  for (const entry of entries) {
    const last = out[out.length - 1]
    const group = sectionOf(entry)
    if (last && last.group === group && last.group !== RECENT_SECTION) last.rows.push({ entry, index })
    else out.push({ group, ...(entry.section !== undefined && { title: titleOf(entry) }), rows: [{ entry, index }] })
    index++
  }
  return out
}

/** The heading of the section the row at flat position `index` is in, or null when there is no such row. */
export function sectionAt(list: readonly LibrarySection[], index: number): string | null {
  for (const section of list) {
    const first = section.rows[0]?.index ?? 0
    if (index >= first && index < first + section.rows.length) return section.group
  }
  return null
}

/** Flat position of the first row of a section, or −1 when the list has no such section. */
export function sectionStart(list: readonly LibrarySection[], group: string): number {
  return list.find((section) => section.group === group)?.rows[0]?.index ?? -1
}

export interface IndexEntry {
  /** A group of the catalogue, or `RECENT_SECTION`. */
  group: string
  /** Rows the section has in the list right now: all of its concepts, or only the matches while searching. */
  count: number
}

/**
 * The section index beside the list: every section the library has, in list order, each with the number
 * of rows it has right now. A section stays in the index when a search leaves it empty (with a count of 0),
 * so the index never reshuffles while typing.
 */
export function sectionIndex(
  groups: readonly string[],
  shown: readonly LibrarySection[],
  hasRecent: boolean,
): IndexEntry[] {
  const counts = new Map(shown.map((section) => [section.group, section.rows.length]))
  return [...(hasRecent ? [RECENT_SECTION] : []), ...groups].map((group) => ({ group, count: counts.get(group) ?? 0 }))
}

/**
 * Which section a scrolled list is showing: the last one whose top edge has reached the top of the list,
 * or simply the last one when the list is scrolled to its end (a short last section never gets to the top).
 * `tops` are the sections' top edges measured from the top edge of the list's viewport, in list order
 * (negative once scrolled past). Returns the section's position in `tops`; −1 for an empty list.
 */
export function sectionInView(tops: readonly number[], atEnd = false): number {
  if (atEnd) return tops.length - 1
  let current = tops.length > 0 ? 0 : -1
  tops.forEach((top, i) => {
    // A pixel of slack: scroll positions and measured edges are fractions on some screens.
    if (top <= 1) current = i
  })
  return current
}

/** Moves a highlight through `count` rows, wrapping at both ends. −1 (nothing highlighted) enters at the nearer end. */
export function stepIndex(count: number, current: number, delta: number): number {
  if (count <= 0) return -1
  if (current < 0) return delta > 0 ? 0 : count - 1
  return (((current + delta) % count) + count) % count
}

/* --------------------------------------------------------------------- grid */

/**
 * The rows of tiles as they are laid out when the library is a grid: every section is a grid of its own,
 * `columns` wide and filled row by row, and the sections follow one another down the list. Each row lists
 * the flat positions of its tiles, left to right.
 */
function tileRows(list: readonly LibrarySection[], columns: number): number[][] {
  const width = Math.max(1, Math.floor(columns))
  const out: number[][] = []
  for (const section of list) {
    for (let start = 0; start < section.rows.length; start += width) {
      out.push(section.rows.slice(start, start + width).map((row) => row.index))
    }
  }
  return out
}

/** The column (0 = leftmost) of the tile at flat position `index` in a grid `columns` wide; −1 when there is no such tile. */
export function gridColumn(list: readonly LibrarySection[], columns: number, index: number): number {
  for (const row of tileRows(list, columns)) {
    const at = row.indexOf(index)
    if (at >= 0) return at
  }
  return -1
}

export interface RowStep {
  /**
   * The column to head for. Pass the column the walk started in to carry it through rows too short to
   * have it; by default the highlighted tile's own column.
   */
  column?: number
  /** At the top or bottom of the list: carry on from the other end (the default), or stop at the last row. */
  wrap?: boolean
}

/**
 * Moves the highlight up (`rows` < 0) or down by whole rows of tiles, staying in its column: the tile
 * straight above or below, crossing into the neighbouring section when its own has no more rows, and the
 * last tile of a row that is too short to have that column. −1 (nothing highlighted) enters at the nearer end.
 */
export function gridRowStep(
  list: readonly LibrarySection[],
  columns: number,
  current: number,
  rows: number,
  { column, wrap = true }: RowStep = {},
): number {
  const grid = tileRows(list, columns)
  if (grid.length === 0) return -1
  const last = grid.length - 1
  const from = grid.findIndex((row) => row.includes(current))
  if (from < 0) return rows > 0 ? grid[0][0] : grid[last][grid[last].length - 1]
  const wanted = column !== undefined && column >= 0 ? column : grid[from].indexOf(current)
  const span = grid.length
  const to = wrap ? (((from + rows) % span) + span) % span : Math.max(0, Math.min(last, from + rows))
  const row = grid[to]
  return row[Math.min(wanted, row.length - 1)]
}

/** The rows that a key walks, and where the walk stands. */
export interface KeyWalk {
  /** The sections as the list shows them: what lays the rows of tiles. */
  sections: readonly LibrarySection[]
  /** How many rows the flat list has. */
  count: number
  /** True where the rows are tiles, `columns` to a row. */
  grid: boolean
  columns: number
  /** The lit row; −1 where none is. */
  active: number
  /** The column that a walk up or down keeps to; null where none is kept. */
  column: number | null
  /** How far a page key goes: rows of tiles, lines of a list. Left out where a list takes no page key. */
  page?: { rows: number; lines: number }
}

/**
 * The row that a key lights next among tiles or lines, with the column that the walk keeps from then on (null: none);
 * null for a key that walks no rows: any key but the arrows and the page keys, left and right in a list, and a page
 * key where there is no row or no `page`.
 */
export function litByKey(key: string, at: KeyWalk): { next: number; column: number | null } | null {
  const vertical = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0
  const sideways = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0
  const paging = key === 'PageDown' ? 1 : key === 'PageUp' ? -1 : 0
  const paged = at.page && paging !== 0 ? { rows: paging * at.page.rows, lines: paging * at.page.lines } : null
  const tiles = at.grid && at.count > 0
  if (tiles && (vertical !== 0 || paged)) {
    // Among tiles, up and down keep to their column; a page is a few rows and stops at the ends, where an arrow goes round.
    const keep = at.column ?? gridColumn(at.sections, at.columns, at.active)
    const next = paged
      ? gridRowStep(at.sections, at.columns, at.active, paged.rows, { column: keep, wrap: false })
      : gridRowStep(at.sections, at.columns, at.active, vertical, { column: keep })
    return { next, column: keep }
  }
  // Left and right are the tiles on either side, on into the next row. (The caret in what was typed gives way: it is
  // a word or two, mended with Backspace.)
  if (tiles && sideways !== 0) return { next: stepIndex(at.count, at.active, sideways), column: null }
  // In a list an arrow steps, in an empty one too: no line is lit there, and the key is still the list's.
  if (vertical !== 0) return { next: stepIndex(at.count, at.active, vertical), column: null }
  // A page of a list is held between its first and its last line.
  if (paged && at.count > 0) return { next: Math.max(0, Math.min(at.count - 1, Math.max(0, at.active) + paged.lines)), column: null }
  return null
}
