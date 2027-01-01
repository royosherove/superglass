import { CLASSIC_THEME } from '../../art'
import { AWS_HEADINGS, AWS_TODAY, awsNameBefore } from '../../model/aws'
import { cfnType } from '../../model/cfn'
import { cfnTypesByName, cfnTypesByWords, namesCfnType, soughtCfnTypes } from '../../model/cfnFind'
import { AWS_CATEGORIES, AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, conceptById, conceptLook } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import { everydayWords, isNamedWith, isPassedOver, keepsTheLead, searchLibrary } from './library'
import type { BestBy, IndexEntry, LibraryEntry, LibrarySearch } from './library'
import type { PickEntry } from './pick'

/**
 * The AWS part of the library: AWS's services and their parts, shelved in AWS's own categories, behind a door
 * of their own on the rail. Pure, so the door only has to draw the result.
 *
 * An entry here is a `LibraryEntry` whose `name` is the SHORT word ("S3"), which is what a tile shows and what
 * people type; the service's whole name ("AWS Simple Storage Service") is `full`, which the tooltip says.
 */

/** The name of the door: its slot in what was last used, and the Library's last section and index row. */
export const AWS_SECTION = 'AWS'

/** The category the door opens at until something of AWS's was used. */
export const AWS_FIRST_CATEGORY = AWS_CATEGORIES[0].name

export interface AwsEntry extends LibraryEntry {
  /** The service's whole name, in the app's wording: "AWS Simple Storage Service". (`name` is the short word, "S3".) */
  full: string
  /** Where AWS shelves it: one of `AWS_CATEGORIES`; empty for the one entry AWS shelves nowhere (`awsSearched`). */
  category: string
  /** What the door lists it under: its category, and in Artificial Intelligence the service it is a part of. */
  heading: string
}

const resources = new Set(AWS_RESOURCE_CONCEPTS.map((concept) => concept.id))
const awsOnly = new Set([...AWS_CONCEPTS.map((concept) => concept.id), ...resources])

/** True for a concept that is AWS's and not one of the catalogue's own, a resource type of CloudFormation too: the door answers for it, not a family. */
export function isAwsOnly(conceptId: string | null | undefined): boolean {
  return typeof conceptId === 'string' && (awsOnly.has(conceptId) || cfnType(conceptId) !== undefined)
}

/** The category AWS shelves a concept in, or null when it is not AWS's. */
export function awsCategoryOf(conceptId: string | null | undefined): string | null {
  return (conceptId ? conceptById(conceptId)?.aws?.category : undefined) ?? null
}

let listed: ConceptSpec[] | undefined

/**
 * Every concept of the AWS part in the order it is listed: the table's rows, with the concepts of the catalogue
 * that are AWS's (AWS Bedrock, AWS CodePipeline, the SageMaker endpoint) at their places.
 */
export function awsListed(): readonly ConceptSpec[] {
  if (listed) return listed
  const out = [...AWS_CONCEPTS]
  for (const [id, , , category, before] of AWS_TODAY) {
    const concept = conceptById(id)
    if (!concept) continue
    let at = before === '' ? -1 : out.findIndex((other) => other.id === before)
    if (at < 0) {
      // The end of its category.
      at = out.length
      for (let i = out.length - 1; i >= 0; i--) {
        if (out[i].aws?.category === category) {
          at = i + 1
          break
        }
      }
    }
    out.splice(at, 0, concept)
  }
  listed = out
  return out
}

/** A text without the words "Amazon" and "AWS", which no entry is found by: else the first letter typed lists everything. */
function withoutVendor(text: string): string {
  return text
    .replace(/\b(amazon|aws)\b(['’]s)?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** What was typed, or a name, as it is compared whole: lower case, without a leading "Amazon" or "AWS". */
function whole(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^(amazon|aws) (?=\S)/, '')
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

/**
 * True when what was typed says more than "Amazon" or "AWS": something an entry can be found by. Those two
 * words alone tell no service of AWS from another, so the door goes on showing what it showed.
 */
export function saysMore(query: string): boolean {
  return withoutVendor(query) !== ''
}

function toEntry(concept: ConceptSpec, themeId: string, heading: string): AwsEntry {
  const look = conceptLook(concept, themeId)
  const category = concept.aws?.category ?? AWS_FIRST_CATEGORY
  const entry: AwsEntry = {
    id: concept.id,
    name: concept.aws?.short ?? concept.name,
    full: concept.name,
    hint: concept.hint,
    group: category,
    category,
    heading,
    kind: look.kind,
    fill: look.style.fill,
    // Its other words are its name and its label. (Not its basic shape's name: most of AWS is a rounded box.)
    aliases: withoutVendor([concept.name, concept.label, everydayWords(concept.id)].join(' ')),
  }
  if (look.art) entry.art = look.art
  return entry
}

const made = new Map<string, AwsEntry[]>()
const searched = new Map<string, AwsEntry[]>()
const forLibrary = new Map<string, AwsEntry[]>()

/**
 * Every concept of the AWS part as an entry, in list order, each shown the way the shape theme `themeId` draws
 * it. An entry's group is its category. Made once for a theme.
 */
export function awsEntries(themeId: string = CLASSIC_THEME): AwsEntry[] {
  const known = made.get(themeId)
  if (known) return known
  const firsts = new Map(AWS_HEADINGS.map(([heading, first]) => [first, heading]))
  let heading = ''
  const entries = awsListed().map((concept) => {
    const category = concept.aws?.category ?? AWS_FIRST_CATEGORY
    if (category !== AWS_FIRST_CATEGORY) heading = category
    else heading = firsts.get(concept.id) ?? (heading === '' ? category : heading)
    return toEntry(concept, themeId, heading)
  })
  made.set(themeId, entries)
  return entries
}

/** The catalogue's own shape of AWS that is no service of AWS. */
const AWS_CONTEXT = 'aws-context'

/**
 * What the door's search looks through: the AWS part and, after it, the catalogue's shape "AWS context". That one
 * is no service of AWS and stands in no category, but a person who looks for it behind the door "AWS" finds it
 * there, under the family the Library keeps it in. Made once for a theme.
 */
export function awsSearched(themeId: string = CLASSIC_THEME): AwsEntry[] {
  let known = searched.get(themeId)
  if (!known) {
    const context = [conceptById(AWS_CONTEXT)].flatMap((concept) => (concept ? [{ ...toEntry(concept, themeId, concept.group), group: concept.group, category: '' }] : []))
    known = [...awsEntries(themeId), ...context]
    searched.set(themeId, known)
  }
  return known
}

/** The entries of one category as the door lists them: under the category's name, and Artificial Intelligence under its services. */
export function awsCategory(entries: readonly AwsEntry[], category: string): AwsEntry[] {
  return entries.filter((entry) => entry.category === category).map((entry) => ({ ...entry, group: entry.heading }))
}

/**
 * The door's index: AWS's categories in AWS's order, each with the number of entries it has in `shown` (all of
 * its concepts, or only the matches while searching). A category the search left empty stays, with a count of 0.
 */
export function awsIndex(shown: readonly AwsEntry[]): IndexEntry[] {
  const counts = new Map<string, number>()
  for (const entry of shown) counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1)
  return AWS_CATEGORIES.map(({ name }) => ({ group: name, count: counts.get(name) ?? 0 }))
}

/** The category the door opens at: that of the AWS concept used last, else Artificial Intelligence. */
export function awsStartCategory(lastUsedId: string | null | undefined): string {
  return awsCategoryOf(lastUsedId) ?? AWS_FIRST_CATEGORY
}

/**
 * Searches the AWS part with the library's own search: an entry is found by its short word first, then by its
 * name and its label, then by what it is for and by its category. The matches stay in list order, so they stand
 * under their categories. One letter says too little to look through what things are for: a search with a
 * one-letter word is held against the names alone. The words "Amazon" and "AWS" find no entry: typed with more
 * they are passed over wherever they stand, and typed alone they find only a section that is called so (the
 * Library's last one, as "tests" finds Tests there).
 *
 * AWS's resource icons stand behind the services: a typing finds first, and leads with, what it found before
 * they came, and a resource icon leads only where no service is found. The vendor's words alone list none.
 */
export function searchAws<T extends LibraryEntry>(entries: readonly T[], query: string): LibrarySearch<T> {
  const services = entries.filter((entry) => !resources.has(entry.id))
  const found = searchEntries(services, query)
  if (services.length === entries.length || !saysMore(query)) return found
  const parts = searchEntries(entries.filter((entry) => resources.has(entry.id)), query)
  const all = [...found.entries, ...parts.entries]
  if (parts.best < 0 || (found.entries.length > 0 && (!isAsOne(found.bestBy) || isAsOne(parts.bestBy)))) return { ...found, entries: all }
  return { ...parts, entries: all, best: found.entries.length + parts.best }
}

/** Whether a closest match was found by words of its name typed as one. */
const isAsOne = (by: BestBy | undefined): boolean => by === 'begun as one' || by === 'ended as one'

/** What an entry is found by as its name: for a service that AWS renamed, the name it had and then its name of today, so the old name finds it as its name did. */
function withNameBefore(entry: LibraryEntry): string {
  const before = awsNameBefore(entry.id)
  return before === undefined ? entry.name : `${whole(before)} ${entry.name}`
}

/** The search of one list of AWS's entries: the services, or the resource icons. */
function searchEntries<T extends LibraryEntry>(entries: readonly T[], query: string): LibrarySearch<T> {
  // "Amazon S3", "AWS Lambda" and "Claude in Amazon Bedrock" are looked for as "S3", "Lambda" and "Claude in
  // Bedrock": the vendor's word says nothing of its own, at the head, in the middle or at the end.
  const typed = withoutVendor(query.toLowerCase())
  if (typed === '' && words(query).length > 0) {
    const terms = words(query)
    const called = entries.filter((entry) => terms.every((term) => words(entry.group).includes(term)))
    return { entries: called, best: called.length > 0 ? 0 : -1 }
  }
  const narrow = words(typed).some((term) => term.length === 1)
  const byId = new Map(entries.map((entry) => [entry.id, entry]))
  const found = searchLibrary(
    entries.map((entry) => ({ ...entry, name: withNameBefore(entry), hint: narrow ? '' : withoutVendor(entry.hint), group: narrow ? '' : entry.group })),
    typed,
  )
  const matches = found.entries.flatMap((entry) => byId.get(entry.id) ?? [])
  // A short word, a label or a name typed whole beats every other match ("amazon q" is AWS Q, not AWS Q Developer).
  const exact = typedWhole(matches, query)
  return exact >= 0 ? { entries: matches, best: exact } : { ...found, entries: matches }
}

/** Position in `entries` of the AWS entry whose short word, label, name or name before AWS renamed it was typed whole, ignoring case and a leading "Amazon" or "AWS"; −1 when there is none. */
export function typedWhole(entries: readonly LibraryEntry[], query: string): number {
  const typed = whole(query)
  if (typed === '') return -1
  let byName = -1
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]
    if (whole(entry.name) === typed) return i
    if (byName >= 0) continue
    const concept = conceptById(entry.id)
    if (concept && [concept.name, concept.label, awsNameBefore(entry.id) ?? ''].some((name) => whole(name) === typed)) byName = i
  }
  return byName
}

/**
 * The catalogue's search with the AWS part looked through as well: the catalogue's matches as they are, then
 * AWS's. Who leads is one rule, for the library, the wrap dialog and the palette:
 *
 * 1. A concept of the catalogue that every word typed names (each begins a word of its name) keeps the lead it
 *    has: "bedrock" is the catalogue's Bedrock, "batch" its Batch.
 * 2. Else an AWS concept leads when what was typed is its short word, its label or its name, whole: "lambda",
 *    "s3", "agentcore runtime".
 * 3. Else whatever leads the catalogue leads, and AWS's matches follow.
 * 4. Where nothing of the catalogue fits, the best AWS match leads, also for a word still being typed.
 *
 * A shape of the catalogue that leads only for its whole name or label and was not typed so (`isPassedOver`) keeps no lead where AWS has a match:
 * "secrets m" is the Secrets Manager of AWS, though Google Cloud Secret Manager is the one shape of the catalogue that fits. Such a shape names
 * nothing for rule 1 either: "kms" is the Key Management Service of AWS, though the name of Google Cloud KMS holds the word. Such a shape whose
 * name has each typed word whole (`isNamedWith`) keeps the lead where AWS's match holds one of them only in what is said about it, and where another shape
 * of the catalogue would have kept it: "ads" is Ads account, "document" Document parsing.
 *
 * A name whose words were typed as one, on either side, leads before no match that is found without that: "agentc" is Bedrock AgentCore, though it
 * begins Agent console typed as one. Typed to its end it leads before one that is only called so: "autoscaling" is Auto Scaling, though people call
 * Reliable endpoint so (`keepsTheLead` of ./library.ts).
 *
 * With nothing typed it is the catalogue alone.
 */
export function searchWithAws(catalogue: readonly LibraryEntry[], aws: readonly LibraryEntry[], query: string): LibrarySearch {
  const own = searchLibrary(catalogue, query)
  const terms = words(query)
  if (terms.length === 0) return own
  const more = searchAws(aws, query)
  const entries = [...own.entries, ...more.entries]
  const after = own.entries.length
  const typedAs = query.trim().toLowerCase()
  const named = own.entries.some((entry) => {
    if (isPassedOver(entry, typedAs)) return false
    const name = words(entry.name)
    return terms.every((term) => name.some((word) => word.startsWith(term)))
  })
  const isCalledSo = own.best >= 0 && isNamedWith(own.entries[own.best], query) && (more.described === true || own.byItsName === true)
  const waits = !isCalledSo && own.best >= 0 && more.best >= 0 && ((more.bestBy !== 'begun as one' && isPassedOver(own.entries[own.best], typedAs)) || !keepsTheLead(own, more))
  if (named && !waits) return { entries, best: own.best }
  // A resource icon typed whole takes no lead: the services stand first among AWS's matches, in the same order.
  const typed = typedWhole(more.entries.filter((entry) => !resources.has(entry.id)), query)
  if (typed >= 0) return { entries, best: after + typed }
  if (own.best >= 0 && !waits) return { ...own, entries }
  return more.best >= 0 ? { ...more, entries, best: after + more.best } : { entries, best: -1 }
}

/** How many resource types of AWS CloudFormation one search draws: a typing that finds more is told how many it left out. */
export const TYPES_DRAWN = 60

/** A shorter typing lists no type: one letter begins a word of hundreds of labels. */
const FEWEST_TYPE_LETTERS = 2

/** The resource types a typing found. */
export interface TypesFound {
  /** Those that are drawn, as AWS lists them. */
  entries: AwsEntry[]
  /** How many more the typing found. */
  more: number
  /** True where they were found by AWS's own name of a type, which can mean nothing but a type. */
  named: boolean
}

const typeEntries = new Map<string, AwsEntry>()

/** A resource type as an entry under `group`, in no category of the door. Made when it is first found, as that asks for its picture. */
function typeEntry(type: string, themeId: string, group: string): AwsEntry | undefined {
  const key = [themeId, group, type].join(' ')
  const known = typeEntries.get(key)
  if (known) return known
  const concept = conceptById(type)
  if (!concept) return undefined
  const entry = { ...toEntry(concept, themeId, group), group, category: '' }
  typeEntries.set(key, entry)
  return entry
}

/**
 * The resource types of AWS CloudFormation that a typing finds, as entries under `group`: by AWS's own name of a
 * type ("AWS::S3::Bucket", or a part of one), else by the words of its label ("s3 bucket"), from two letters on.
 * They stand as AWS lists them, the first sixty, with how many more the typing found.
 */
export function awsTypesFound(query: string, themeId: string, group: string): TypesFound {
  const typed = query.trim().toLowerCase()
  const named = namesCfnType(typed)
  const found = named ? cfnTypesByName(soughtCfnTypes(), typed) : cfnTypesByWords(soughtCfnTypes(), typed, FEWEST_TYPE_LETTERS)
  const entries = found.slice(0, TYPES_DRAWN).flatMap(({ type }) => typeEntry(type, themeId, group) ?? [])
  return { entries, more: Math.max(0, found.length - TYPES_DRAWN), named }
}

/** The one line under the types that are drawn, for those that are not. */
export function moreTypesLine(more: number): string {
  return `${more.toLocaleString('en-US')} more resource ${more === 1 ? 'type matches' : 'types match'}. Type more to narrow them.`
}

/**
 * A search's matches with the resource types the same typing found, which stand after them, and how many types
 * more it found. Whatever led keeps its lead: the first type leads only where nothing else was found, or nothing but
 * a name whose words were typed as one and only begun, and where AWS's own name of a type was typed, as in the list of commands.
 */
export function withTypes<T extends LibraryEntry>(found: LibrarySearch<T>, types: TypesFound): LibrarySearch<T | AwsEntry> & { moreTypes: number } {
  if (types.entries.length === 0) return { ...found, moreTypes: 0 }
  const leads = types.named || found.best < 0 || found.bestBy === 'begun as one'
  return { entries: [...found.entries, ...types.entries], best: leads ? found.entries.length : found.best, moreTypes: types.more }
}

/**
 * The AWS entries as the Library lists them when a search finds them: in one last section, "AWS". AWS's resource
 * icons (a bucket, a Lambda function) stand there after the services: a search finds them by name, and the
 * door's categories do not list them.
 */
export function awsForLibrary(themeId: string = CLASSIC_THEME): AwsEntry[] {
  let known = forLibrary.get(themeId)
  if (!known) {
    const parts = AWS_RESOURCE_CONCEPTS.map((concept) => toEntry(concept, themeId, concept.aws?.category ?? AWS_FIRST_CATEGORY))
    known = [...awsEntries(themeId), ...parts].map((entry) => ({ ...entry, group: AWS_SECTION }))
    forLibrary.set(themeId, known)
  }
  return known
}

/** True for an entry of the AWS part (it carries AWS's whole name). */
export function isAwsEntry(entry: LibraryEntry): entry is AwsEntry {
  return typeof (entry as Partial<AwsEntry>).full === 'string'
}

/** What an entry is for, as it is said beside its name: its hint, and where nobody has written one, its category. */
export function awsAbout(entry: AwsEntry): string {
  return entry.hint === '' ? entry.category : entry.hint
}

/** An AWS entry as a tile or a line: the picture and the short word, with the name and what it is for to be read. */
export function awsPick(entry: AwsEntry): PickEntry {
  return { id: entry.id, name: entry.name, hint: `${entry.full}. ${awsAbout(entry)}`, kind: entry.kind, fill: entry.fill, art: entry.art }
}
