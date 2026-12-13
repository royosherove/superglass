import { catalogue, cfnTypeCount, conceptAbout, findAwsResources, findCfnTypes, findConcepts, isAwsConcept, isTooLongToSearch, moreAwsResources, moreCfnTypes, SEARCH_TOO_LONG, searchedSays } from '../../src/api'
import type { AwsConceptInfo, Catalogue, ConceptInfo, KindInfo } from '../../src/api'
import { show } from '../../src/api/fields'
import { asText, packPage, setPage } from '../../src/api/packPage'
import { drawnAs, ZONE_COLUMN_MEANS } from '../../src/api/zoneConcepts'
import { packFacts, setFacts } from '../../src/model/packFacts'
import type { PackFacts, SetFacts } from '../../src/model/packFacts'
import { NAME } from '../../src/name.mjs'
import { flag, text } from '../args'
import type { Command } from '../command'
import { EXIT, UsageError } from '../errors'
import { plural, table } from '../format'
import { commandName } from '../host/installed'

/**
 * What there is to draw with: the shape kinds and the concept catalogue. Needs no server and no diagram; the
 * data comes with the command.
 */

export interface CatalogueQuery {
  /**
   * A concept section, "AWS" (AWS's services, by category) or one of AWS's categories, by name; matched ignoring
   * case, and by its beginning ("arch" finds Architecture, "artificial" Artificial Intelligence).
   */
  group?: string
  /** Words to look for in a concept's id, name, label, section or hint: concepts matching all of them first, then some. */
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
    // One of AWS's says where AWS shelves it, and its name where nobody has written what it is for yet.
    const row = (concept: ConceptInfo): string[] => [concept.id, drawnAs(concept), `${concept.size.width}x${concept.size.depth}`, concept.fill, conceptAbout(concept)]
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
  }
  if (blocks.length === 0) return `Nothing in the catalogue matches any of those words. Try other words, "${commandName()} catalogue --group <section>", or "${commandName()} catalogue" for everything.`
  // AWS's set is not listed unasked: one line says that it is there and how to see it.
  if (selection.awsSet && !selection.awsSet.listed) {
    blocks.push(`AWS: ${awsCount(selection.awsSet)}, drawn with AWS's own icons (ids begin aws-; AWS Bedrock is bedrock). Their ids by category: --group AWS. What each is: a category, such as --group "Artificial Intelligence". Or look for one: --search lambda.`)
  }
  // Nor are the resource types: one line says that they are concepts and how to see a service's.
  if (selection.resourceTypes !== undefined) {
    blocks.push(`AWS CloudFormation: ${selection.resourceTypes.toLocaleString('en-US')} resource types are concepts too, each by AWS's own name of it ("AWS::S3::Bucket"). The types of one service: --search "AWS::S3".`)
  }
  if (selection.moreTypes !== undefined) blocks.push(moreCfnTypes(selection.moreTypes))
  if (selection.moreResources !== undefined) blocks.push(moreAwsResources(selection.moreResources))
  return blocks.join('\n\n')
}

/** The packs that come with the app: the packs of shapes, then the icon sets. A workspace's own packs are not among them. */
export interface PacksListed {
  packs: { id: string; name: string; shapes: number; about: string }[]
  sets: { id: string; name: string; about: string }[]
}

export function listPacks(): PacksListed {
  return {
    packs: packFacts().map(({ id, name, shapes, about }) => ({ id, name, shapes: shapes.length, about })),
    sets: setFacts().map(({ id, name, about }) => ({ id, name, about })),
  }
}

/** The packs as a table, a line a folder, and under it how one of them is read. */
function packsText({ packs, sets }: PacksListed): string {
  const rows = [...packs.map((pack) => [pack.id, pack.name, String(pack.shapes), pack.about]), ...sets.map((set) => [set.id, set.name, 'icon set', set.about])]
  const counts = `${plural(packs.length, 'pack')} of shapes and ${plural(sets.length, 'icon set')}`
  return `Packs (--pack)\n\n${table(['FOLDER', 'NAME', 'SHAPES', 'WHAT IT IS'], rows)}\n\n${counts}. What one is and what each of its shapes means: ${commandName()} catalogue --pack <folder>`
}

/** One pack that comes with the app, by its facts: a pack of shapes or an icon set. */
export type PackFound = { pack: PackFacts } | { set: SetFacts }

/**
 * The pack of shapes or the icon set that a `--pack` value names: by its folder or by its name, capitals not
 * counted. Only what comes with the app is looked through.
 * @throws UsageError when it names none
 */
export function findPack(written: string): PackFound {
  const wanted = written.trim().toLowerCase()
  const named = (one: { id: string; name: string }): boolean => one.id === wanted || one.name.toLowerCase() === wanted
  const [packs, sets] = [packFacts(), setFacts()]
  const pack = packs.find(named)
  if (pack !== undefined) return { pack }
  const set = sets.find(named)
  if (set !== undefined) return { set }
  const folders = (all: readonly { id: string }[]): string => all.map((one) => one.id).join(', ')
  throw new UsageError(`No pack that comes with the app is called ${show(written)}. Packs of shapes: ${folders(packs)}. Icon sets: ${folders(sets)}.`, 'catalogue')
}

/** A found pack's page as a terminal prints it, each command as it is typed in the folder the person stands in. */
function pageText(found: PackFound): string {
  return 'pack' in found ? asText(packPage(found.pack), found.pack.id, commandName()) : asText(setPage(found.set), found.set.id, commandName())
}

function awsCount(set: AwsSet): string {
  return `${plural(set.concepts, 'concept')} in ${set.categories} ${set.categories === 1 ? 'category' : 'categories'}`
}

export const catalogueCommand: Command = {
  name: 'catalogue',
  group: 'Reference',
  summary: 'the shape kinds and concepts there are to draw with',
  usage: `${NAME.command} catalogue [--group <section>] [--search <words>] [--kinds] [--theme <theme>] [--packs] [--pack <folder>] [options]`,
  help: `Lists what a diagram can be made of. A kind is a bare shape (roundedBox, cylinder, cloud…). A concept is a
ready-made shape with a colour, a size (listed, width x depth), a label and data-flow behaviour: they come by section, for AI software
factories (agents, harnesses, triggers, models, CI/CD, tests…) and for architecture (service, database, queue…).
Prefer concepts: a diagram made of them reads well with no styling. Needs no server.

AWS's services and their parts (AWS Bedrock and the models it serves, AgentCore, Nova, Lambda, S3…) are
concepts too, each drawn with AWS's own icon. They are not listed unless asked for: one line says how many
there are. Their ids begin "aws-" (AWS Bedrock is "bedrock"). The resource types of AWS CloudFormation are
concepts as well, each by AWS's own name of it ("AWS::S3::Bucket").

Options
  --group <section>      only the concepts of one section: Agents, "Agent processes", People, Channels,
                         Triggers, Workflows, Harnesses, Models, Decisions, Context, Extensions, Tools,
                         "Work and code", CI/CD, Tests, Environments, "Access and safety", Flow,
                         Architecture. Or AWS: the ids of AWS's services, one line a category. Or one
                         of AWS's categories ("Artificial Intelligence", Compute, Storage…): what each
                         of its concepts is. A beginning is enough ("arch", "artificial").
  --search <words>       what matches the words, best first: everything that matches all of them, then
                         what matches some. Everyday words work ("nightly" finds schedule). AWS's
                         services are looked through as well: "lambda" finds aws-lambda and then
                         function. After them come AWS's resource icons that every word names (a
                         bucket, a role, a table: "s3 bucket"), forty at the most. Written as AWS
                         writes a resource type ("AWS::S3"), it also lists that service's types of
                         AWS CloudFormation, forty at the most. A search has 200 letters at the
                         most. Exits with 3 when nothing matches.
  --kinds                only the shape kinds
  --theme <theme>        sizes as this shape theme draws the concepts: tiles (the default for new
                         diagrams), notation, schematic, slate, pictograms, silhouettes,
                         factory-floor, or classic (plain basic shapes). A diagram's theme is
                         in the first lines of "${NAME.command} outline"; a concept a theme has a picture
                         for is listed with the shape "picture".
  --packs                the packs of shapes that come with the app, and its icon sets: each folder
                         with its name, its count of shapes and what it is in one sentence
  --pack <folder>        one pack: what it is, when to use it and what each of its shapes means; its
                         folder (c4, kiro, ci-cd) or its name
  --json                 print { kinds, concepts, groups, categories } (with no filter the whole
                         catalogue: also AWS's services under "aws", the named colours, the values
                         of enumerated fields and the operation names); with --packs { packs, sets },
                         with --pack { pack } or, for an icon set, { set }
  -h, --help             show this help

Examples
  ${NAME.command} catalogue --group Architecture
  ${NAME.command} catalogue --search "vector store"
  ${NAME.command} catalogue --group AWS
  ${NAME.command} catalogue --group "Artificial Intelligence"
  ${NAME.command} catalogue --search "agentcore runtime"
  ${NAME.command} catalogue --search "AWS::S3"
  ${NAME.command} catalogue --kinds --json
  ${NAME.command} catalogue --packs
  ${NAME.command} catalogue --pack c4`,
  options: { group: { type: 'string' }, search: { type: 'string' }, kinds: { type: 'boolean' }, theme: { type: 'string' }, packs: { type: 'boolean' }, pack: { type: 'string' } },
  positionals: [0, 0],
  run: async (_ctx, args) => {
    // A switch that is written off ("--no-packs", "--no-kinds") is not asked for.
    const asked = ['packs', 'pack', 'group', 'search', 'kinds', 'theme'].filter((name) => args.values[name] !== undefined && args.values[name] !== false)
    if (asked[0] === 'packs' || asked[0] === 'pack') {
      if (asked.length > 1) throw new UsageError(`--pack prints one pack's page and --packs lists the packs: ${asked[1] === 'pack' ? 'give one of the two' : `leave --${asked[1]} out`}.`, 'catalogue')
      const pack = text(args, 'pack')
      if (pack !== undefined) {
        const found = findPack(pack)
        return { json: found, text: pageText(found) }
      }
      const listed = listPacks()
      return { json: listed, text: packsText(listed) }
    }
    const theme = text(args, 'theme')
    const full = catalogue(theme)
    if (theme !== undefined && full.theme !== theme) {
      throw new UsageError(`There is no shape theme called ${show(theme)}. Themes: ${full.themes.map((t) => t.id).join(', ')}.`, 'catalogue')
    }
    const query: CatalogueQuery = { group: text(args, 'group'), search: text(args, 'search') }
    if (query.search !== undefined && isTooLongToSearch(query.search)) throw new UsageError(SEARCH_TOO_LONG, 'catalogue')
    const kindsOnly = flag(args, 'kinds') === true
    if (kindsOnly && query.group !== undefined) throw new UsageError('--kinds lists shape kinds, which have no sections: leave --group out.', 'catalogue')
    const picked = selectCatalogue(full, query)
    const selection: CatalogueSelection = kindsOnly
      ? { kinds: query.search?.trim() ? picked.kinds : full.kinds, concepts: [], groups: [], categories: [] }
      : picked
    const unfiltered = !kindsOnly && query.group === undefined && !query.search?.trim()
    const footer = selection.concepts.length > 0 ? `\n\n${plural(selection.concepts.length, 'concept')}. Add one with: ${commandName()} add-shape <diagram> --concept <id> --label "…"` : ''
    const nothing = selection.kinds.length === 0 && selection.concepts.length === 0
    const { kinds, concepts, groups, categories, moreTypes, moreResources } = selection
    return {
      json: unfiltered ? full : { kinds, concepts, groups, categories, ...(moreTypes === undefined ? {} : { moreTypes }), ...(moreResources === undefined ? {} : { moreResources }) },
      text: catalogueText(selection, query) + footer,
      ...(nothing ? { exit: EXIT.notFound } : {}),
    }
  },
}
