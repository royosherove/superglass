import { catalogue, cfnTypeCount, conceptAbout, findAwsResources, findCfnTypes, findConcepts, isAwsConcept, isTooLongToSearch, moreAwsResources, moreCfnTypes, SEARCH_TOO_LONG, searchedSays } from '../../src/api'
import type { AwsConceptInfo, Catalogue, ConceptInfo, KindInfo } from '../../src/api'
import { listPacks as packsIn, packNamed, pageOf } from '../../server/packs'
import { cardOfRow, copiedPackForTools, yourPacksSaid } from '../../src/api/copiedPackPage'
import type { InstalledPack } from '../../src/api/copiedPackPage'
import { show, showLines } from '../../src/api/fields'
import { asText, packPage, setPage } from '../../src/api/packPage'
import { drawnAs, noSign, noSignMeans, ZONE_COLUMN_MEANS } from '../../src/api/zoneConcepts'
import { isRecord } from '../../src/extend/format'
import { idSaid } from '../../src/extend/packs/card'
import { PACK_ROWS_MOST } from '../../src/extend/packs/manifest'
import type { PackListing, PackRow } from '../../src/extend/packs/manifest'
import { YOUR_PACKS } from '../../src/extend/packs/yourPacks'
import { awsPackLaysShapes } from '../../src/model/defaults'
import { packFacts, setFacts } from '../../src/model/packFacts'
import type { PackFacts, SetFacts } from '../../src/model/packFacts'
import { NAME } from '../../src/name.mjs'
import { flag, list, text } from '../args'
import type { Command, Context, Outcome } from '../command'
import { EXIT, UsageError } from '../errors'
import { plural, table } from '../format'
import { commandName } from '../host/installed'
import { placeTyped } from '../many'
import { toCopy } from '../toCopy'
import { workspaceHere } from './pack'

/**
 * What there is to draw with: the shape kinds and the concept catalogue. Needs no server and no diagram; the
 * data comes with the command. The packs that a person installed are the one thing that is read where it
 * lies: in the folder "packs" of the workspace, and only where the packs are asked for.
 */

export interface CatalogueQuery {
  /**
   * A concept section, "AWS" (AWS's services, by category) or one of AWS's categories, by name; matched ignoring
   * case, and by its beginning ("arch" finds Architecture, "artificial" Artificial Intelligence).
   */
  group?: string
  /** Words to look for in a concept's id, name, label, section, hint or everyday words: concepts matching all of them first, then some. */
  search?: string
}

/** How an answer speaks of AWS's set as a whole. */
export interface AwsSet {
  /** How many concepts the set has, and in how many categories. */
  concepts: number
  categories: number
  /** True when the set itself was asked for ("AWS"): its ids are listed by category. False: it is named in one line. */
  listed: boolean
}

export interface CatalogueSelection {
  kinds: KindInfo[]
  /** Concepts of the catalogue, and of AWS's set where that was asked for or searched: one of AWS's says its `category`. */
  concepts: ConceptInfo[]
  /** The sections the selected concepts of the catalogue belong to, in catalogue order. */
  groups: string[]
  /** AWS's categories the selected AWS concepts are shelved in, in AWS's order. */
  categories: string[]
  /** Set where the answer speaks of AWS's set as a whole: named in one line with nothing asked for, listed for "AWS". */
  awsSet?: AwsSet
  /** Set where nothing was asked for: how many resource types of AWS CloudFormation are concepts, said in one line. */
  resourceTypes?: number
  /** Set where a search named more resource types than the answer lists: how many more. */
  moreTypes?: number
  /** Set where a search named more of AWS's resource icons than the answer lists: how many more. */
  moreResources?: number
}

/** What a `--group` says for the whole of AWS's set. */
export const AWS_GROUP = 'AWS'

/**
 * What a `--group` value means: a section of the catalogue, "AWS", or one of AWS's categories (`categories`). A name
 * written whole comes before a beginning, and a section before a category.
 * @throws UsageError when it is none of them
 */
export function resolveGroup(all: readonly string[], written: string, categories: readonly string[] = []): string {
  const wanted = written.trim().toLowerCase()
  const names = categories.length > 0 ? [...all, AWS_GROUP, ...categories] : all
  const match = names.find((group) => group.toLowerCase() === wanted) ?? names.find((group) => group.toLowerCase().startsWith(wanted))
  if (match === undefined || wanted === '') {
    const ofAws = categories.length > 0 ? ` AWS's services: "${AWS_GROUP}" for their ids by category, or one of AWS's categories: ${categories.join(', ')}.` : ''
    throw new UsageError(`There is no concept section called ${show(written)}. Sections: ${all.join(', ')}.${ofAws}`, 'catalogue')
  }
  return match
}

/** True when the words of a search say whose a service is and nothing else: "aws", "amazon". */
function onlyVendor(words: readonly string[]): boolean {
  return words.length > 0 && words.every((word) => word === 'aws' || word === 'amazon')
}

/** The part of the catalogue a query asks for. Kinds are shown in full unless the query is about concepts. */
export function selectCatalogue(full: Catalogue, query: CatalogueQuery): CatalogueSelection {
  // A server of an older build answers a catalogue without AWS's set: then there is none to list.
  const aws: Catalogue['aws'] = full.aws ?? { categories: [], concepts: [] }
  const group = query.group === undefined ? undefined : resolveGroup(full.groups, query.group, aws.categories)
  // The search goes on as it was written: it is lowered where it is read, and a text may grow when it is lowered.
  const written = (query.search ?? '').split(/\s+/).filter(Boolean)
  const words = written.map((word) => word.toLowerCase())
  // Ranked by the search, but as this catalogue has them: its sizes are those of one shape theme. (The three
  // concepts that stand in both lists are found as the catalogue's.)
  const own = new Map<string, ConceptInfo>([...aws.concepts, ...full.concepts].map((concept) => [concept.id, concept]))
  let concepts = words.length > 0 ? findConcepts(written.join(' ')).flatMap((concept) => own.get(concept.id) ?? []) : full.concepts
  const ofAws = group !== undefined && !full.groups.includes(group)
  if (ofAws) {
    // AWS's whole set or one category of it, in AWS's order; with a search, what of it was found, best first.
    const inSet = new Map<string, AwsConceptInfo>(aws.concepts.filter((concept) => group === AWS_GROUP || concept.category === group).map((concept) => [concept.id, concept]))
    concepts = words.length > 0 ? concepts.flatMap((concept) => inSet.get(concept.id) ?? []) : [...inSet.values()]
  } else if (group !== undefined) {
    // A section is the catalogue's: an AWS concept is listed where AWS shelves it.
    concepts = concepts.filter((concept) => concept.group === group && !isAwsConcept(concept))
  }
  // A search written as AWS writes a resource type's name lists the types it names, after everything else.
  const types = group === undefined ? findCfnTypes(query.search ?? '', full.theme) : { types: [], more: 0 }
  // And a search by words lists AWS's resource icons that it names (a bucket, a role, a table), after those.
  const icons = group === undefined ? findAwsResources(query.search ?? '', full.theme) : { resources: [], more: 0 }
  concepts = [...concepts, ...types.types, ...icons.resources]
  const narrowed = group !== undefined || words.length > 0
  const kinds = !narrowed
    ? full.kinds
    : group !== undefined
      ? []
      : full.kinds.filter((kind) => words.every((word) => `${kind.kind} ${kind.name} ${kind.hint}`.toLowerCase().includes(word)))
  const selection: CatalogueSelection = {
    kinds,
    concepts,
    groups: full.groups.filter((name) => concepts.some((concept) => concept.group === name && !isAwsConcept(concept))),
    categories: aws.categories.filter((name) => concepts.some((concept) => isAwsConcept(concept) && concept.category === name)),
  }
  // The set is named in one line where nothing was asked for (and where only "aws" was searched for, which
  // finds none of it), and listed where "AWS" was asked for.
  const listed = group === AWS_GROUP && words.length === 0
  if (aws.concepts.length > 0 && (listed || !narrowed || (group === undefined && onlyVendor(words)))) {
    selection.awsSet = { concepts: aws.concepts.length, categories: aws.categories.length, listed }
  }
  if (aws.concepts.length > 0 && !narrowed) selection.resourceTypes = cfnTypeCount()
  if (types.more > 0) selection.moreTypes = types.more
  if (icons.more > 0) selection.moreResources = icons.more
  return selection
}

/** The selection as text: kinds, then concepts under their sections (or ranked, for a search). */
export function catalogueText(selection: CatalogueSelection, query: CatalogueQuery): string {
  const blocks: string[] = []
  if (selection.kinds.length > 0) {
    const rows = selection.kinds.map((kind) => [kind.kind, `${kind.size.width}x${kind.size.depth}x${kind.size.height}`, kind.hint])
    blocks.push(`Shape kinds (--kind)\n\n${table(['KIND', 'SIZE', 'FOR'], rows)}`)
  }
  if (selection.concepts.length > 0) {
    // The rows are listed but where the whole set of AWS was asked for: its ids alone.
    const listsRows = !selection.awsSet?.listed || (query.search?.trim() ?? '') !== ''
    // One of AWS's says where AWS shelves it, and its name where nobody has written what it is for yet.
    const row = (concept: ConceptInfo): string[] => [concept.id, drawnAs(concept), `${concept.size.width}x${concept.size.depth}`, concept.fill, `${conceptAbout(concept)}${noSign(concept) && ` (${noSign(concept)})`}`]
    const listed = (heading: string, concepts: ConceptInfo[]): string => `${heading}\n${table(['  CONCEPT', 'SHAPE', 'SIZE', 'COLOUR', 'WHAT IT IS'], concepts.map((c) => row(c).map((cell, i) => (i === 0 ? `  ${cell}` : cell))))}`
    const ofAws = selection.concepts.filter(isAwsConcept)
    if (query.search?.trim()) {
      // A search is ranked best first; sections would scatter that order.
      blocks.push(`${searchedSays(query.search.trim(), selection.concepts)} (--concept)\n\n${table(['CONCEPT', 'SHAPE', 'SIZE', 'COLOUR', 'WHAT IT IS'], selection.concepts.map(row))}`)
    } else if (selection.awsSet?.listed) {
      // The whole of AWS's set: its ids, one line a category. A category says what each one is.
      const lines = selection.categories.map((category) => `${category}: ${ofAws.filter((c) => c.category === category).map((c) => c.id).join(', ')}`)
      blocks.push(`AWS's services and their parts (--concept): ${awsCount(selection.awsSet)}, each drawn with AWS's own icon. A category says what each one is: --group "${selection.categories[0]}".\n\n${lines.join('\n')}`)
    } else {
      const sections = selection.groups.map((group) => listed(group, selection.concepts.filter((c) => c.group === group && !isAwsConcept(c))))
      // Where the whole catalogue is listed, one line says what zone in the column SHAPE means.
      const zoneMeans = query.group === undefined ? `\n${ZONE_COLUMN_MEANS}` : ''
      if (sections.length > 0) blocks.push(`Concepts (--concept): ready-made shapes with a colour, a size and a label${zoneMeans}\n\n${sections.join('\n\n')}`)
      const categories = selection.categories.map((category) => listed(category, ofAws.filter((c) => c.category === category)))
      if (categories.length > 0) blocks.push(`AWS's services and their parts (--concept): each is drawn with AWS's own icon, in AWS's colours\n\n${categories.join('\n\n')}`)
    }
    if (listsRows) blocks.push(...noSignMeans(selection.concepts))
  }
  if (blocks.length === 0) return `${NOTHING_MATCHES} Try other words, "${commandName()} catalogue --group <section>", or "${commandName()} catalogue --all" for everything.`
  blocks.push(...inOneLine(selection))
  if (selection.moreTypes !== undefined) blocks.push(moreCfnTypes(selection.moreTypes))
  if (selection.moreResources !== undefined) blocks.push(moreAwsResources(selection.moreResources))
  return blocks.join('\n\n')
}

const NOTHING_MATCHES = 'Nothing in the catalogue matches any of those words.'

/** What is not listed unasked, a line each: that it is there and how to see it. */
function inOneLine(selection: CatalogueSelection): string[] {
  const lines: string[] = []
  if (selection.awsSet && !selection.awsSet.listed) {
    lines.push(`AWS: ${awsCount(selection.awsSet)}, drawn with AWS's own icons (ids begin aws-; AWS Bedrock is bedrock). Their ids by category: --group AWS. What each is: a category, such as --group "Artificial Intelligence". Or look for one: --search lambda.`)
  }
  if (selection.resourceTypes !== undefined) {
    lines.push(`AWS CloudFormation: ${selection.resourceTypes.toLocaleString('en-US')} resource types are concepts too, each by AWS's own name of it ("AWS::S3::Bucket"). The types of one service: --search "AWS::S3".`)
  }
  return lines
}

/** How many concepts a section names in brief, and how many a search names where several are asked in one call. */
const NAMED_IN_BRIEF = 3

/** The first answer: the kinds by name, the sections with how many concepts each has, and how to look further. */
export function catalogueInBrief(full: Catalogue): string {
  const all = selectCatalogue(full, {})
  const sections = all.groups.map((group) => {
    const ids = all.concepts.filter((concept) => concept.group === group && !isAwsConcept(concept)).map(({ id }) => id)
    return [`  ${group}`, String(ids.length), ids.slice(0, NAMED_IN_BRIEF).join(', ')]
  })
  const further = [
    ['--search "vector store" --search queue', 'the best for each search'],
    [`--group ${toCopy(all.groups[0], '<section>', 80)}`, 'one section: what each concept is, its size and its colour'],
    ['--kinds', 'what each kind is for, and its size'],
    ['--packs', 'the packs of shapes, a line each'],
    ['--all', 'every kind and every concept, about 11,000 words'],
  ].map(([options, gives]) => [`  ${commandName()} catalogue ${options}`, gives])
  return [
    `Shape kinds (--kind): bare shapes\n\n  ${all.kinds.map(({ kind }) => kind).join(', ')}`,
    `Concepts (--concept): ready-made shapes with a colour, a size and a label\n\n${table(['  SECTION', 'CONCEPTS', 'SUCH AS'], sections)}`,
    ...inOneLine(all),
    `Look further\n${further.map(([typed, gives]) => `${typed}\n      ${gives}`).join('\n')}`,
  ].join('\n\n')
}

/** One search of several in a call: its words, the best that it finds, and how to see the rest. */
function searchInBrief(search: string, selection: CatalogueSelection): string {
  const { kinds, concepts, moreTypes = 0, moreResources = 0 } = selection
  const lines: string[] = []
  const [first, ...others] = concepts.slice(0, NAMED_IN_BRIEF).map((concept) => [`  ${concept.id}`, conceptAbout(concept)])
  if (first !== undefined) lines.push(table(first, others))
  if (kinds.length > 0) lines.push(`  As a bare shape (--kind): ${kinds.map(({ kind }) => kind).join(', ')}`)
  const more = concepts.length - NAMED_IN_BRIEF + moreTypes + moreResources
  if (more > 0) lines.push(`  ${more.toLocaleString('en-US')} more: ${commandName()} catalogue --search ${toCopy(search, '<words>', 200)}`)
  return `${show(search)}\n${lines.length > 0 ? lines.join('\n') : `  ${NOTHING_MATCHES}`}`
}

const foundNothing = ({ kinds, concepts }: CatalogueSelection): boolean => kinds.length === 0 && concepts.length === 0

/** What `--json` prints of a part of the catalogue. */
function partAsJson({ kinds, concepts, groups, categories, moreTypes, moreResources }: CatalogueSelection): Record<string, unknown> {
  return { kinds, concepts, groups, categories, ...(moreTypes === undefined ? {} : { moreTypes }), ...(moreResources === undefined ? {} : { moreResources }) }
}

const addOne = (place: string): string => `Add one with: ${commandName()} add-shape <diagram> --concept <id> --label "…"${place}`

/** Words by which a picture of one's own is looked for, which no catalogue holds. */
const OWN_PICTURE = new Set(['logo', 'logos', 'svg', 'svgs', 'brand', 'brands'])

/** Said last where a search asks for a picture of one's own: the command that draws one from its file. */
function ownPicture(searches: readonly string[], place: string): string {
  const asked = searches.some((search) => search.toLowerCase().split(/[^a-z]+/).some((word) => OWN_PICTURE.has(word)))
  return asked ? `\n\nA logo or any SVG file of your own: ${commandName()} add-shape <diagram> --svg logo.svg --standing${place}. It stands in 3D; without --standing it lies flat.` : ''
}

/** Several searches in one call, each answered under its own words. */
function searchesAnswered(searches: ReadonlyArray<{ search: string; selection: CatalogueSelection }>, place: string): Outcome {
  const nothing = searches.every(({ selection }) => foundNothing(selection))
  return {
    json: { searches: searches.map(({ search, selection }) => ({ search, ...partAsJson(selection) })) },
    text: `${searches.map(({ search, selection }) => searchInBrief(search, selection)).join('\n\n')}${nothing ? '' : `\n\n${addOne(place)}`}${ownPicture(searches.map(({ search }) => search), place)}`,
    ...(nothing ? { exit: EXIT.notFound } : {}),
  }
}

/** The packs of a workspace, with the keys that `pack list --json` prints. */
export type YourPacks = Pick<PackListing, 'folder' | 'packs' | 'left' | 'unread'>

/** The packs that come with the app: the packs of shapes, then the icon sets. And the packs of a workspace, where they were asked for. */
export interface PacksListed {
  packs: { id: string; name: string; shapes: number; about: string }[]
  sets: { id: string; name: string; about: string }[]
  /** The packs that a person installed, where the workspace has one. */
  yours?: YourPacks
  /** Set where the packs of the workspace were asked of a server that did not hand them. */
  yoursNotRead?: true
}

/**
 * Where the packs of a workspace are read: the folder of the workspace on this computer, or a question to the
 * server that has it, by an address of its own API.
 */
export type PacksFrom = string | ((address: string) => Promise<{ status: number; body: unknown }>)

/** What `from` is asked and answers of an address; null where it cannot be asked or answers something else. */
async function answerOf(from: Exclude<PacksFrom, string>, address: string): Promise<Record<string, unknown> | null> {
  try {
    const { status, body } = await from(address)
    return status === 200 && isRecord(body) ? body : null
  } catch {
    // No server answers: the packs of the app are said alone.
    return null
  }
}

const isText = (value: unknown): boolean => typeof value === 'string'
const areTexts = (...values: unknown[]): boolean => values.every(isText)
/** Each a text, or not there: what a pack need not say. */
const areTextsWhereThere = (...values: unknown[]): boolean => values.every((value) => value === undefined || isText(value))
/** Each a list, of texts alone. */
const areListsOfTexts = (...values: unknown[]): boolean => values.every((value) => Array.isArray(value) && value.every(isText))

/** Whether a server's answer is a row of the list as this build reads one, a text wherever it reads a text: a server of another build may answer another form. */
function isRow(row: unknown): boolean {
  return isRecord(row) && areTexts(row.id, row.name, row.about, row.release) && areListsOfTexts(row.icons, row.shapes, row.left, row.faults)
}

/** Whether a server's answer is what a page is made of, as this build reads it, a text wherever it reads a text. */
function isPage({ card, shapes }: Record<string, unknown>): boolean {
  if (!isRecord(card) || !Array.isArray(shapes)) return false
  const counts = typeof card.shapes === 'number' && typeof card.icons === 'number'
  const samples = Array.isArray(card.samples) && card.samples.every((sample) => isRecord(sample) && areTexts(sample.id, sample.name))
  const words = areTexts(card.id, card.name, card.about, card.release) && areTextsWhereThere(card.author, card.license, card.use, card.together) && areListsOfTexts(card.left, card.notes, card.faults)
  return counts && samples && words && shapes.every((shape) => isRecord(shape) && areTexts(shape.id, shape.name, shape.hint))
}

/** The packs of a workspace, read anew; null where a server did not hand them. */
async function yourPacks(from: PacksFrom): Promise<YourPacks | null> {
  if (typeof from === 'string') {
    const { folder, packs, left, unread } = packsIn(from)
    return { folder, packs, left, unread }
  }
  const listing = await answerOf(from, '/api/packs')
  return listing !== null && Array.isArray(listing.packs) && listing.packs.every(isRow) ? (listing as unknown as YourPacks) : null
}

/**
 * The packs that come with the app, and with `from` the packs of the workspace after them: there only where the
 * workspace has one, so that a workspace with none answers as no workspace does.
 */
export function listPacks(): PacksListed
export function listPacks(from: PacksFrom): Promise<PacksListed>
export function listPacks(from?: PacksFrom): PacksListed | Promise<PacksListed> {
  const shipped: PacksListed = {
    packs: packFacts().map(({ id, name, shapes, about }) => ({ id, name, shapes: shapes.length, about })),
    sets: setFacts().map(({ id, name, about }) => ({ id, name, about })),
  }
  if (from === undefined) return shipped
  return yourPacks(from).then((yours) => (yours === null ? { ...shipped, yoursNotRead: true } : yours.packs.length > 0 ? { ...shipped, yours } : shipped))
}

/** The packs as a table, a line a folder, and under it how one of them is read; then the packs of the workspace, a line each. */
function packsText({ packs, sets, yours }: PacksListed, place: string): string {
  const rows = [...packs.map((pack) => [pack.id, pack.name, String(pack.shapes), pack.about]), ...sets.map((set) => [set.id, set.name, 'icon set', set.about])]
  const counts = `${plural(packs.length, 'pack')} of shapes and ${plural(sets.length, 'icon set')}`
  const installed = yours ? `\n\n${yourPacksSaid(yours.packs, `The page of one: ${commandName()} catalogue --pack <id>${place}`, appPackAsked)}` : ''
  return `Packs (--pack)\n\n${table(['FOLDER', 'NAME', 'SHAPES', 'WHAT IT IS'], rows)}\n\n${counts}. What one is and what each of its shapes means: ${commandName()} catalogue --pack <folder>${installed}`
}

/**
 * One pack by its facts: a pack of shapes or an icon set that comes with the app, or a pack that a person
 * installed, as its page is made of it. `pageNotRead` where only the pack's row of the list could be read.
 */
export type PackFound = { pack: PackFacts } | { set: SetFacts } | { yours: InstalledPack; pageNotRead?: true }

/** The pack of shapes or the icon set of the app that a text names: by its folder or by its name, capitals not counted. */
function ofTheApp(written: string): { pack: PackFacts } | { set: SetFacts } | undefined {
  const wanted = written.trim().toLowerCase()
  const named = (one: { id: string; name: string }): boolean => one.id === wanted || one.name.toLowerCase() === wanted
  const pack = packFacts().find(named)
  if (pack !== undefined) return { pack }
  const set = setFacts().find(named)
  return set === undefined ? undefined : { set }
}

/** The folder of the pack of the app that answers where this text is asked for; undefined where none does. */
export function appPackAsked(written: string): string | undefined {
  const found = ofTheApp(written)
  return found && ('pack' in found ? found.pack.id : found.set.id)
}

/** The refusal of a text that names no pack: the packs of the app by their folders, then those of the workspace, each id as a card says it, in letters alone. */
function noSuchPack(written: string, yours: readonly PackRow[]): UsageError {
  const folders = (all: readonly { id: string }[]): string => all.map((one) => one.id).join(', ')
  const installed = yours.length > 0 ? ` ${YOUR_PACKS}: ${yours.slice(0, PACK_ROWS_MOST).map((row) => showLines(idSaid(row.id))).join(', ')}.` : ''
  return new UsageError(`No pack that comes with the app is called ${show(written)}. Packs of shapes: ${folders(packFacts())}. Icon sets: ${folders(setFacts())}.${installed}`, 'catalogue')
}

/** What the page of a listed pack is made of; with `pageNotRead`, what its row of the list says, where its page is not handed (a server of an older build has no address for it). */
async function pageOfRow(row: PackRow, from: PacksFrom): Promise<{ yours: InstalledPack; pageNotRead?: true }> {
  if (typeof from === 'string') {
    const pack = packNamed(from, row.id)
    if (pack !== null) return { yours: pageOf(pack) }
  } else {
    // The id is a name that the listing gave, never the typed text.
    const page = await answerOf(from, `/api/packs/${encodeURIComponent(row.id)}/page`)
    if (page !== null && isPage(page)) return { yours: page as unknown as InstalledPack }
  }
  return { yours: { card: cardOfRow(row), shapes: [] }, pageNotRead: true }
}

/** The installed pack whose folder's name is this text, to the letter: the text is held against the listed names and is never part of a path or an address. */
async function yoursNamed(written: string, from: PacksFrom): Promise<PackFound> {
  const rows = (await yourPacks(from))?.packs ?? []
  const row = rows.find((pack) => pack.id === written)
  if (row === undefined) throw noSuchPack(written, rows)
  return pageOfRow(row, from)
}

/**
 * The pack that a `--pack` value names. A pack of shapes or an icon set of the app first: by its folder or by
 * its name, capitals not counted. Then, with `from`, a pack that a person installed: by the name of its folder
 * alone, to the letter, so that no pack of a stranger answers for a name of the app.
 * @throws UsageError when it names none
 */
export function findPack(written: string): PackFound
export function findPack(written: string, from: PacksFrom): Promise<PackFound>
export function findPack(written: string, from?: PacksFrom): PackFound | Promise<PackFound> {
  const found = ofTheApp(written)
  if (from === undefined) {
    if (found === undefined) throw noSuchPack(written, [])
    return found
  }
  return found === undefined ? yoursNamed(written, from) : Promise.resolve(found)
}

/** Said after what the list says of a pack whose page was not handed. */
const PAGE_NOT_READ = 'The page of this pack could not be read: this is what the list says of it.'

/** The page of an installed pack as plain lines, for an agent and for a terminal alike. */
export function installedText({ yours, pageNotRead }: { yours: InstalledPack; pageNotRead?: true }): string {
  return `${copiedPackForTools(yours)}${pageNotRead ? `\n\n${PAGE_NOT_READ}` : ''}`
}

/** A found pack's page as a terminal prints it, each command as it is typed in the folder the person stands in. */
function pageText(found: PackFound): string {
  if ('yours' in found) return installedText(found)
  return 'pack' in found ? asText(packPage(found.pack), found.pack.id, commandName()) : asText(setPage(found.set), found.set.id, commandName())
}

/**
 * The folder of the workspace whose packs `pack list` reads, looked for with no word on the error stream; null
 * where none stands on this computer: no folder, or a server on another computer.
 */
async function workspaceQuietly(ctx: Context): Promise<string | null> {
  try {
    return await workspaceHere({ ...ctx, io: { ...ctx.io, err: () => {} } })
  } catch {
    return null
  }
}

function awsCount(set: AwsSet): string {
  return `${plural(set.concepts, 'concept')} in ${set.categories} ${set.categories === 1 ? 'category' : 'categories'}`
}

/** The parts of the help that speak of AWS's set, as they read with the pack of AWS and in a copy of the app without it. */
const HELP_OF_AWS = awsPackLaysShapes()
  ? {
      about: `AWS's services and their parts (AWS Bedrock and the models it serves, AgentCore, Nova, Lambda, S3…) are
concepts too, each drawn with AWS's own icon. They are not listed unless asked for: one line says how many
there are. Their ids begin "aws-" (AWS Bedrock is "bedrock"). The resource types of AWS CloudFormation are
concepts as well, each by AWS's own name of it ("AWS::S3::Bucket").

`,
      groups: `                         Architecture. Or AWS: the ids of AWS's services, one line a category. Or one
                         of AWS's categories ("Artificial Intelligence", Compute, Storage…): what each
                         of its concepts is. A beginning is enough ("arch", "artificial").
`,
      search: `                         ("tmux"). AWS's services are looked through as well: "lambda" finds
                         aws-lambda and then function. After them come AWS's resource icons that every
                         word names (a bucket, a role, a table: "s3 bucket"), forty at the most.
                         Written as AWS writes a resource type ("AWS::S3"), it also lists that
                         service's types of AWS CloudFormation, forty at the most. A search has 200
                         letters at the most. Exits with 3 when nothing matches.
`,
      json: `                         catalogue: also AWS's services under "aws", the named colours, the values
                         of enumerated fields and the operation names); with --packs { packs, sets }
`,
      examples: `Examples
  ${NAME.command} catalogue --group Architecture
  ${NAME.command} catalogue --search "vector store"
  ${NAME.command} catalogue --group AWS
  ${NAME.command} catalogue --group "Artificial Intelligence"
  ${NAME.command} catalogue --search "agentcore runtime"
  ${NAME.command} catalogue --search "AWS::S3"
`,
    }
  : {
      about: '',
      groups: `                         Architecture. A beginning is enough ("arch").
`,
      search: `                         ("tmux"). A search has 200 letters at the most. Exits with 3 when nothing
                         matches.
`,
      json: `                         catalogue: also the named colours, the values of enumerated fields and the
                         operation names); with --packs { packs, sets }
`,
      examples: `Examples
  ${NAME.command} catalogue --group Architecture
  ${NAME.command} catalogue --search "vector store"
`,
    }

export const catalogueCommand: Command = {
  name: 'catalogue',
  group: 'Reference',
  summary: 'the shape kinds and concepts there are to draw with',
  usage: `${NAME.command} catalogue [--group <section>] [--search <words> …] [--kinds] [--theme <theme>] [--all] [--packs] [--pack <folder>] [options]`,
  help: `Says what a diagram can be made of: the kinds, and the sections of concepts with how many each has. A search or
a section says what each concept is, and --all prints the whole list. A kind is a bare shape (roundedBox, cylinder, cloud…). A concept is a
ready-made shape with a colour, a size (listed, width x depth), a label and data-flow behaviour: they come by section, for AI software
factories (agents, harnesses, triggers, models, CI/CD, tests…) and for architecture (service, database, queue…).
Prefer concepts: a diagram made of them reads well with no styling. Needs no server.

${HELP_OF_AWS.about}Options
  --group <section>      only the concepts of one section: Agents, "Agent processes", People, Channels,
                         Triggers, Workflows, Harnesses, Models, Decisions, Context, Extensions, Tools,
                         "Work and code", CI/CD, Tests, Environments, "Access and safety", Flow,
${HELP_OF_AWS.groups}  --search <words>       what matches the words, best first: everything that matches all of them, then
                         what matches some. Everyday words work ("nightly" finds schedule). A shape is
                         also found by the words that the page of its pack lists after "Also found by"
${HELP_OF_AWS.search}                         Given more than once, each search is answered under its words with its three
                         best, and the exit is 3 only when none finds a thing
  --kinds                only the shape kinds, with the size of each and what it is for
  --all                  every kind and every concept with its size, its colour and what it is
  --theme <theme>        sizes as this shape theme draws the concepts: tiles (the default for new
                         diagrams), notation, schematic, slate, pictograms, silhouettes,
                         factory-floor, hand-drawn, or classic (plain basic shapes). A diagram's theme is
                         in the first lines of "${NAME.command} outline"; a concept a theme has a picture
                         for is listed with the shape "picture".
  --packs                the packs of shapes that come with the app, and its icon sets: each folder
                         with its name, its count of shapes and what it is in one sentence. Then,
                         under "Your packs", the packs installed in the workspace
  --pack <folder>        one pack: what it is, when to use it and what each of its shapes means; its
                         folder (c4, kiro, ci-cd) or its name, or the id of an installed pack
  --json                 print { kinds, concepts, groups, categories } (with no filter the whole
${HELP_OF_AWS.json}                         (and "yours" where the workspace has packs), with --pack { pack } or, for
                         an icon set, { set } or, for an installed pack, { yours }
                         With several searches: { searches: [{ search, kinds, concepts, … }] }
  -h, --help             show this help

${HELP_OF_AWS.examples}  ${NAME.command} catalogue --search queue --search "rate limit" --search cache
  ${NAME.command} catalogue --kinds --json
  ${NAME.command} catalogue --packs
  ${NAME.command} catalogue --pack c4`,
  options: { group: { type: 'string' }, search: { type: 'string', multiple: true }, kinds: { type: 'boolean' }, theme: { type: 'string' }, all: { type: 'boolean' }, packs: { type: 'boolean' }, pack: { type: 'string' } },
  positionals: [0, 0],
  run: async (ctx, args) => {
    const place = placeTyped(ctx.globals)
    // A switch that is written off ("--no-packs", "--no-kinds") is not asked for.
    const asked = ['packs', 'pack', 'group', 'search', 'kinds', 'theme', 'all'].filter((name) => args.values[name] !== undefined && args.values[name] !== false)
    if (asked[0] === 'packs' || asked[0] === 'pack') {
      if (asked.length > 1) throw new UsageError(`--pack prints one pack's page and --packs lists the packs: ${asked[1] === 'pack' ? 'give one of the two' : `leave --${asked[1]} out`}.`, 'catalogue')
      const pack = text(args, 'pack')
      // A pack of the app is answered with no look at a workspace; and where no workspace stands here, the answer is the app's alone.
      const from = pack !== undefined && appPackAsked(pack) !== undefined ? null : await workspaceQuietly(ctx)
      if (pack !== undefined) {
        const found = from === null ? findPack(pack) : await findPack(pack, from)
        return { json: found, text: pageText(found) }
      }
      const listed = from === null ? listPacks() : await listPacks(from)
      return { json: listed, text: packsText(listed, place) }
    }
    const theme = text(args, 'theme')
    const full = catalogue(theme)
    if (theme !== undefined && full.theme !== theme) {
      throw new UsageError(`There is no shape theme called ${show(theme)}. Themes: ${full.themes.map((t) => t.id).join(', ')}.`, 'catalogue')
    }
    const written = list(args, 'search')
    if (written.some(isTooLongToSearch)) throw new UsageError(SEARCH_TOO_LONG, 'catalogue')
    const searches = written.filter((search) => search.trim() !== '')
    const group = text(args, 'group')
    const kindsOnly = flag(args, 'kinds') === true
    if (kindsOnly && group !== undefined) throw new UsageError('--kinds lists shape kinds, which have no sections: leave --group out.', 'catalogue')
    const narrowed = kindsOnly || group !== undefined || searches.length > 0
    if (flag(args, 'all') === true && narrowed) throw new UsageError(`--all prints the whole catalogue: leave --${asked.find((name) => name !== 'all' && name !== 'theme')} out.`, 'catalogue')
    const select = (search?: string): CatalogueSelection => {
      const picked = selectCatalogue(full, { group, search })
      return kindsOnly ? { kinds: search === undefined ? full.kinds : picked.kinds, concepts: [], groups: [], categories: [] } : picked
    }
    if (searches.length > 1) return searchesAnswered(searches.map((search) => ({ search, selection: select(search) })), place)
    const selection = select(searches[0])
    const footer = selection.concepts.length > 0 ? `\n\n${plural(selection.concepts.length, 'concept')}. ${addOne(place)}` : ''
    return {
      json: narrowed ? partAsJson(selection) : full,
      // A theme named alone asks for the sizes that it draws at, which the list says and the first answer does not.
      text: (asked.length === 0 ? catalogueInBrief(full) : catalogueText(selection, { group, search: searches[0] })) + footer + ownPicture(searches, place),
      ...(foundNothing(selection) ? { exit: EXIT.notFound } : {}),
    }
  },
}
