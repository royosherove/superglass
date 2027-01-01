import { defaultShapeTheme, isShapeTheme, shapeThemes } from '../art/registry'
import { lookAtPackSets } from '../extend/icons/packSetsHere'
import { arrivalOf, cameFirstNamed, leadsOnlyNamed, leavesEverydayWords, olderLeadInSearch, packLettersCountLeast, shapesPastFirstSets, standsBackFor } from '../model/arrivals'
import { AWS_TODAY } from '../model/aws'
import { AWS_RESOURCE_ROWS } from '../model/awsResources'
import { BETWEEN_TYPE_WORDS, cfnTypes } from '../model/cfn'
import { cfnTypesByName, namesCfnType, soughtCfnTypes } from '../model/cfnFind'
import { AWS_CATEGORIES, AWS_CONCEPTS, awsPackLaysShapes, BACKGROUNDS, CONCEPT_GROUPS, conceptById, CONCEPTS, createNode, KINDS, LINE_COLORS, PALETTE, SHIPPED_PACKS } from '../model/defaults'
import { MARK_FORMS } from '../model/choices'
import type { ConceptSpec } from '../model/defaults'
import { colourParts } from '../model/shapeColours'
import { aProductGivesWay, aWholeLabelLeads, MAKER_SHAPES } from '../model/productShapes'
import { isPluralOfAName, shortNamesOf } from '../model/shapeNameWords'
import type { ShapeKind, Size3 } from '../model/types'
import { alsoMeant } from './alsoMeant'
import { awsResourcesNamed } from './awsResourceIcons'
import { show } from './fields'
import { ARROW_HEADS, DASHES, NODE_ROLES, NODE_ROUTINGS, OP_NAMES, ROUTINGS, SHAPE_KINDS, SIDES, VIEW_LOOKS } from './ops'
import { askedOfAws, isTooLongToSearch, LONGEST_SEARCH, wholeText, wordsOf } from './searchWords'

export { isTooLongToSearch, LONGEST_SEARCH }

/**
 * What can be drawn, as plain data: the shape kinds, the concept catalogue (ready-made shapes for software
 * factories and architecture), the named colours and the values the enumerated fields of an op accept.
 * For listing in a CLI, an MCP tool or a prompt.
 */

export interface KindInfo {
  kind: ShapeKind
  name: string
  hint: string
  /** Default size: width (x), depth (z, the "height" in a 2D diagram), height (how tall it stands). */
  size: Size3
  defaultLabel: string
}

export interface ConceptInfo {
  id: string
  name: string
  group: string
  kind: ShapeKind
  label: string
  hint: string
  /** The size a new shape of this concept has in the catalogue's shape theme: what placing by hand needs. */
  size: Size3
  /** True when that theme draws the concept as a picture (an artwork shape, its name underneath) rather than as its basic shape. */
  picture: boolean
  /** True when that picture has a sign on it that `style.markColor` colours. Where it has none, `fill` colours the picture. */
  sign: boolean
  /** Its fill colour, `#rrggbb`. */
  fill: string
}

/**
 * A concept that is a service of AWS, or a part of one. Every shape theme that has pictures draws it with AWS's
 * own icon, at one size (100 by 100); `classic` draws its basic shape. Its `name` is AWS's whole name ("AWS
 * Simple Storage Service"), its `label` what a new shape is labelled ("AWS S3").
 */
export interface AwsConceptInfo extends ConceptInfo {
  /** Where AWS shelves it: one of the catalogue's `aws.categories`. */
  category: string
  /** What people say and type for it: "S3", "Lambda". A search finds it by this; an operation takes its id or its name. */
  short: string
}

export interface NamedColor {
  id: string
  name: string
  color: string
}

export interface ThemeInfo {
  id: string
  name: string
  description: string
}

export interface Catalogue {
  /** The shape theme the concepts' sizes and fills are given for: the one asked for, else the one new diagrams start with. */
  theme: string
  /** Every shape theme a document can be drawn in (`setSettings { shapeTheme }`); `classic` is the plain basic shapes. */
  themes: ThemeInfo[]
  kinds: KindInfo[]
  /** In catalogue order: the software-factory groups first, then Flow and Architecture. */
  concepts: ConceptInfo[]
  groups: string[]
  /**
   * AWS's services and their parts: a list of its own beside `concepts`, which is what it was. The categories in
   * AWS's order, Artificial Intelligence first, and every concept in the order the AWS part of the library lists
   * it. AWS Bedrock, AWS CodePipeline and the SageMaker endpoint are concepts of the catalogue too and stand in
   * both lists, under the ids they always had. Both lists are empty in a copy of the app without the pack of AWS.
   */
  aws: { categories: string[]; concepts: AwsConceptInfo[] }
  /** Names accepted wherever an op takes a fill colour. */
  colors: NamedColor[]
  /** Names accepted for connector, outline and text colours. */
  lineColors: NamedColor[]
  /** Names accepted for the `background` setting. */
  backgrounds: NamedColor[]
  values: {
    sides: readonly string[]
    routings: readonly string[]
    dashes: readonly string[]
    arrowHeads: readonly string[]
    roles: readonly string[]
    nodeRoutings: readonly string[]
    looks: readonly string[]
    /** The forms a mark may give the tile of what leaves a shape (`mark.form`). */
    markForms: readonly string[]
  }
  ops: readonly string[]
}

export function listKinds(): KindInfo[] {
  return SHAPE_KINDS.map((kind) => {
    const spec = KINDS[kind]
    return { kind, name: spec.name, hint: spec.hint, size: { ...spec.size }, defaultLabel: spec.label }
  })
}

/** The shape theme a catalogue is for: the one named when it exists, else the one new diagrams start with. */
function themeOf(theme: string | undefined): string {
  return theme !== undefined && isShapeTheme(theme) ? theme : defaultShapeTheme()
}

/** A concept as the catalogue answers it, sized and coloured as a shape theme draws a new shape of it. */
function conceptInfo({ id, name, group, kind, label, hint }: ConceptSpec, themeId: string): ConceptInfo {
  // Made the way addShape makes it, so the size is the one a new shape really has.
  const made = createNode({ concept: id, theme: themeId, layerId: 'catalogue' })
  return { id, name, group, kind, label, hint, size: { ...made.size }, picture: made.kind === 'art', sign: colourParts(made).text.includes('markColor'), fill: made.style.fill }
}

/** The concepts as a shape theme draws them (default: the theme new diagrams start with). */
export function listConcepts(theme?: string): ConceptInfo[] {
  const themeId = themeOf(theme)
  return CONCEPTS.map((spec) => conceptInfo(spec, themeId))
}

let awsOrder: ConceptSpec[] | undefined

/**
 * Every concept of the AWS part in the order the library lists it: the table's rows, with the concepts of the
 * catalogue that are AWS's (AWS Bedrock, AWS CodePipeline, the SageMaker endpoint) at their places.
 */
function awsListed(): readonly ConceptSpec[] {
  if (awsOrder) return awsOrder
  const out = [...AWS_CONCEPTS]
  for (const [id, , , category, before] of AWS_TODAY) {
    const concept = conceptById(id)
    if (!concept) continue
    let at = before === '' ? -1 : out.findIndex((other) => other.id === before)
    // Else the end of its category.
    if (at < 0) at = out.findLastIndex((other) => other.aws?.category === category) + 1 || out.length
    out.splice(at, 0, concept)
  }
  awsOrder = out
  return out
}

/** A concept of AWS's as the catalogue answers it: with where AWS shelves it and what people type for it. */
function awsInfo(spec: ConceptSpec, themeId: string): AwsConceptInfo {
  return { ...conceptInfo(spec, themeId), category: spec.aws?.category ?? AWS_CATEGORIES[0].name, short: spec.aws?.short ?? spec.name }
}

/** AWS's concepts as each shape theme draws them: made once for a theme, and kept. */
const awsMade = new Map<string, AwsConceptInfo[]>()

/**
 * AWS's services and their parts as a shape theme draws them (default: the theme new diagrams start with), in the
 * order the AWS part of the library lists them. A theme that has pictures draws each with AWS's own icon: `picture`
 * is true, the size is 100 by 100 and the fill is AWS's colour of the category; `classic` gives the basic shape.
 * The shapes are made once for a theme and the answer is kept, so a search does not make them again.
 */
export function listAwsConcepts(theme?: string): AwsConceptInfo[] {
  const themeId = themeOf(theme)
  let kept = awsMade.get(themeId)
  if (!kept) {
    kept = awsListed().map((spec) => awsInfo(spec, themeId))
    awsMade.set(themeId, kept)
  }
  // Copies: what is kept is nobody's to change.
  return kept.map((concept) => ({ ...concept, size: { ...concept.size } }))
}

/** True for a concept of AWS's set: it says where AWS shelves it. */
export function isAwsConcept(concept: ConceptInfo): concept is AwsConceptInfo {
  return typeof (concept as Partial<AwsConceptInfo>).category === 'string'
}

/**
 * How many resource types of AWS CloudFormation one answer lists, and how many of AWS's resource icons: whoever
 * asked reads every row, and one service has some 150 types and some 50 icons.
 */
export const TYPES_IN_AN_ANSWER = 40

/** What a longer search is told, by whichever door it came in. It says nothing of the search back. */
export const SEARCH_TOO_LONG = `A search has ${LONGEST_SEARCH} letters at the most: write a few words ("vector store"), or a resource type's name ("AWS::S3").`

/** The resource types of AWS CloudFormation that a search named. */
export interface CfnTypesFound {
  /** The first forty, as AWS lists them: each a concept by AWS's own name of it. */
  types: AwsConceptInfo[]
  /** How many more the search named. */
  more: number
}

/** How many resource types of AWS CloudFormation are concepts, each by AWS's own name of it. */
export function cfnTypeCount(): number {
  return cfnTypes().length
}

/**
 * The resource types of AWS CloudFormation that a search names, sized as `theme` draws them. Only a search
 * written as AWS writes a type's name finds any: the types of one service where it is that service ("AWS::S3"),
 * else every type whose name holds what was written ("AWS::S3::Buck", "::Bucket"). A search by words finds
 * none: the services answer it, as they did. Nor does a search too long to be a name, which is not read at all:
 * whoever searches may send megabytes.
 */
export function findCfnTypes(query: string, theme?: string): CfnTypesFound {
  if (isTooLongToSearch(query)) return { types: [], more: 0 }
  const written = withoutClosingColons(query.trim().toLowerCase())
  if (!namesCfnType(written)) return { types: [], more: 0 }
  const ofService = soughtCfnTypes().filter(({ name }) => name.startsWith(`${written}${BETWEEN_TYPE_WORDS}`))
  const found = ofService.length > 0 ? ofService : cfnTypesByName(soughtCfnTypes(), written)
  const themeId = themeOf(theme)
  const types = found.slice(0, TYPES_IN_AN_ANSWER).flatMap(({ type }) => {
    const spec = conceptById(type)
    return spec ? [awsInfo(spec, themeId)] : []
  })
  return { types, more: Math.max(0, found.length - TYPES_IN_AN_ANSWER) }
}

/**
 * A text without the colons at its end. Counted off one by one: a pattern for them begins again at every colon
 * of a run that does not reach the end, which costs the square of the run's length.
 */
function withoutClosingColons(text: string): string {
  let end = text.length
  while (end > 0 && text[end - 1] === ':') end -= 1
  return text.slice(0, end)
}

/** The one line of an answer that lists forty resource types, for those it does not list. */
export function moreCfnTypes(more: number): string {
  return `${more.toLocaleString('en-US')} more resource ${more === 1 ? 'type matches' : 'types match'}. Write more of a type's name to see them.`
}

/** AWS's resource icons that a search named: the signs that AWS draws for the parts of its services (a bucket, a role, a table). */
export interface AwsResourcesFound {
  /** The first forty, the nearest first: each a concept, by the id that the app gives AWS's file of it. */
  resources: AwsConceptInfo[]
  /** How many more the search named. */
  more: number
}

/**
 * AWS's resource icons that a search by words names (`awsResourcesNamed`: which, and the nearest first), sized
 * as `theme` draws them: the first forty, and how many more there are.
 */
export function findAwsResources(query: string, theme?: string): AwsResourcesFound {
  const nearest = awsResourcesNamed(query)
  const themeId = themeOf(theme)
  return { resources: nearest.slice(0, TYPES_IN_AN_ANSWER).map((spec) => awsInfo(spec, themeId)), more: Math.max(0, nearest.length - TYPES_IN_AN_ANSWER) }
}

/**
 * How a search's answer heads its rows, by whichever door it is written: the search said back as a refusal says a
 * text (cut, on one line, in letters alone), that the rows are ranked, and that AWS's resource icons follow the
 * others where the answer lists any.
 */
export function searchedSays(search: string, concepts: readonly ConceptInfo[]): string {
  const icons = concepts.some((concept) => isAwsResourceIcon(concept.id)) ? "; then AWS's resource icons that match, the nearest first" : ''
  return `Concepts matching ${show(search)}, best first${icons}`
}

/** The one line of an answer that lists forty resource icons, for those it does not list. */
export function moreAwsResources(more: number): string {
  return `${more.toLocaleString('en-US')} more of AWS's resource icons match. Write another word of the one you look for to see it.`
}

let resourceIds: ReadonlySet<string> | undefined

/** True for the id of one of AWS's resource icons: a part of a service, which no list of the catalogue holds and a search finds. */
function isAwsResourceIcon(id: string): boolean {
  resourceIds ??= new Set(AWS_RESOURCE_ROWS.map(([row]) => row))
  return resourceIds.has(id)
}

/**
 * What a concept is, in one line: its hint. One of AWS's says where AWS shelves it as well, and its name where
 * nobody has written a hint yet; a resource type, whose id is AWS's name of it, says its label; a resource icon
 * says its name, which names its service and its part.
 */
export function conceptAbout(concept: ConceptInfo): string {
  if (!isAwsConcept(concept)) return concept.hint
  if (namesCfnType(concept.id)) return `${concept.name} (AWS CloudFormation, ${concept.category})`
  if (isAwsResourceIcon(concept.id)) return `${concept.name} (AWS resource icon, ${concept.category})`
  return `${concept.hint === '' ? concept.name : concept.hint} (AWS, ${concept.category})`
}

/** One number for how each word of a query was found: the concepts that have every word first, then the ones with most. */
function tally(hits: readonly number[]): { score: number; every: boolean } {
  const matched = hits.filter((score) => score > 0).length
  const sum = hits.reduce<number>((total, score) => total + score, 0)
  const every = matched > 0 && matched === hits.length
  return { score: matched === 0 ? 0 : (every ? 1000 : 0) + matched * 20 + sum, every }
}

/** What a shape of the catalogue is found by, in lower case. */
export interface FoundBy {
  /** Its id, its name and its label. */
  title: string
  /** Its section, its hint and its basic shape. */
  rest: string
  /** Its everyday words. */
  everyday: readonly string[]
  /** The id of its pack, which its id begins with, where a word that only those letters hold counts least (`packLettersCountLeast`). */
  pack?: string
}

/**
 * How one word of a query counts for a shape: 4 where its title holds the word, 3 where its title holds what the word stands for, 2 where its other
 * texts hold the word or an everyday word begins with it, 0 where nothing does. Where the shape names its pack, a word that the title holds only inside
 * the letters of the id of the pack counts 1: not the id whole, and not a word that reaches past its letters ("blocks-title"). `written` says that the
 * texts or the table hold the word.
 */
export function wordFound(word: string, { title, rest, everyday, pack }: FoundBy): { count: number; written: boolean } {
  const inTitle = (held: string, count: number): number => {
    if (!title.includes(held)) return 0
    const onlyInPack = pack !== undefined && held !== pack && pack.includes(held) && !title.slice(pack.length).includes(held)
    return onlyInPack ? 1 : count
  }
  // A word found as it was written counts for more than one found through what it stands for.
  const text = Math.max(inTitle(word, 4), rest.includes(word) ? 2 : 0, ...alsoMeant(word).map((other) => inTitle(other, 3)))
  // An everyday word says what the shape is for, as its hint does, and is read from its start, as the library reads it.
  return { count: Math.max(text, everyday.some((own) => own.startsWith(word)) ? 2 : 0), written: text > 0 }
}

/**
 * How well a concept of the catalogue matches the words of a query: a word is found anywhere in its texts, or
 * where it begins one of its everyday words. `written` says that its texts and the table alone hold every word.
 */
function scoreOf(words: readonly string[], by: FoundBy): { score: number; every: boolean; written: boolean } {
  const found = words.map((word) => wordFound(word, by))
  return { ...tally(found.map(({ count }) => count)), written: found.every(({ written }) => written) }
}

let packsOfShapes: ReadonlyMap<string, { arrival: number; pack: string }> | undefined

/**
 * For each shape of a pack of the app whose id begins with the id of its pack and a hyphen: when the pack came (`arrivalOf`) and the id of the pack.
 * Neither changes while the app runs: made once.
 */
function packOfShape(shape: string): { arrival: number; pack: string } | undefined {
  packsOfShapes ??= new Map(
    SHIPPED_PACKS.flatMap((pack) => {
      const arrival = pack.shapes.length > 0 ? arrivalOf(pack.shapes[0].id) : undefined
      const named = pack.shapes.filter((shape) => shape.id.startsWith(`${pack.id}-`))
      return arrival === undefined ? [] : named.map((shape) => [shape.id, { arrival, pack: pack.id }] as const)
    }),
  )
  return packsOfShapes.get(shape)
}

interface AwsSearched {
  id: string
  /** The words of its id, name, label and short word; of its hint; of its category. Lower case, without "Amazon" and "AWS". */
  title: string[]
  hint: string[]
  category: string[]
  short: string
  /** Its label, its name and its id as they are compared whole. */
  names: string[]
  /** What `heldBy` reads of it. */
  said: Parameters<typeof heldBy>[1]
}

let awsSearched: AwsSearched[] | undefined

/** What an AWS concept is found by, in list order. The words do not depend on a shape theme: made once. */
function awsForSearch(): readonly AwsSearched[] {
  awsSearched ??= awsListed().map((spec) => {
    const short = spec.aws?.short ?? spec.name
    return {
      id: spec.id,
      title: [...new Set(wholeText(`${spec.id} ${spec.name} ${spec.label} ${short}`).split(' '))],
      hint: wholeText(spec.hint).split(' '),
      category: wholeText(spec.aws?.category ?? '').split(' '),
      short: wholeText(short),
      names: [wholeText(spec.label), wholeText(spec.name), wholeText(spec.id)],
      said: { name: spec.name, also: `${spec.label} ${short}`, id: spec.id, told: `${spec.hint} ${spec.aws?.category ?? ''}` },
    }
  })
  return awsSearched
}

/**
 * How well one of AWS's matches the words of a query. The set is larger than the catalogue and its names share
 * their words ("Amazon … Service"), so a word is found only where it BEGINS a word: of the concept's id, name,
 * label or short word, or of what it is for; and where it IS a word of its category ("storage" lists Storage,
 * "tool" does not list Developer Tools). One or two letters say too little to look through what things are for:
 * such a word is held against the names alone. The catalogue's stand-in words ("api" for a service) are not
 * tried: one of AWS's is found by what it is called.
 */
function awsScoreOf(words: readonly string[], entry: AwsSearched): { score: number; every: boolean } {
  return tally(
    words.map((word) => {
      if (entry.title.some((own) => own.startsWith(word))) return 4
      if (word.length > 2 && entry.hint.some((own) => own.startsWith(word))) return 2
      return entry.category.includes(word) ? 2 : 0
    }),
  )
}

/** The id of the AWS concept whose short word, label, name or id was typed whole (the short word first), if any. */
function typedWhole(query: string): string | undefined {
  const typed = wholeText(query)
  if (typed === '') return undefined
  const all = awsForSearch()
  return (all.find((entry) => entry.short === typed) ?? all.find((entry) => entry.names.includes(typed)))?.id
}

/** The id of the shape that leads only where it is named (`leadsOnlyNamed`) and whose name or label was typed whole, if any. */
function typedOut(query: string): string | undefined {
  const typed = wholeText(query)
  return CONCEPTS.find((concept) => leadsOnlyNamed(concept.id) && [concept.label, concept.name].some((said) => wholeText(said) === typed))?.id
}

/** The id of the shape that people call for short what was typed whole (`shortNamesOf`), if any: "hub" is `github`, and "aws hub" is not. */
function calledForShort(query: string): string | undefined {
  const typed = query.trim().toLowerCase()
  return CONCEPTS.find((concept) => shortNamesOf(concept).includes(typed))?.id
}

const OF_A_MAKER = MAKER_SHAPES.map(([shape]) => shape)

/**
 * The shapes of a cloud maker's services that came to their pack when the search already answered the words they are found by, in the order of
 * `MAKER_SHAPES`: the sets that `OLDER_LEAD_SINCE` of src/model/arrivals.ts names in the table of sets of src/model/productShapes.ts, and the sets
 * of the same pack after them. A word of such a name ("machine", "disk", "instance") found a general shape, a service of AWS or another maker's
 * before the shape came, and still finds it first (`olderLeads`).
 */
const CAME_LATER: ReadonlySet<string> = new Set(OF_A_MAKER.filter(olderLeadInSearch))

/**
 * True where a shape that came later waits for what was there before it: whatever is typed, but a typing that begins with the name of its maker
 * ("azure files", "azure-files"). For such a typing it waits too where an older shape of that maker is found by every word and the words do not
 * name the later one: "azure api gateway" is Azure API Management, as it was before two gateways of Azure came. A shape that leads only where it
 * is named (`standsBackFor`) waits whatever is typed, the name of its maker too, but for a shape past the first set of its pack where a typed
 * word is the folder of that pack: "abstract" lists the pack as it stands.
 * @param foundWhole the ids of what the typing finds by every word
 */
function waitsForOlder(shape: string, words: readonly string[], foundWhole: readonly string[] = []): boolean {
  if (standsBackFor(shape, words)) return true
  if (!CAME_LATER.has(shape)) return false
  const maker = `${words[0].split('-')[0]}-`
  if (!shape.startsWith(maker)) return true
  const parts = shape.split('-')
  const namesIt = words.every((word) => (word.includes('-') ? shape.includes(word) : parts.some((part) => part.startsWith(word))))
  return !namesIt && foundWhole.some((older) => older.startsWith(maker) && OF_A_MAKER.includes(older) && !CAME_LATER.has(older))
}

/**
 * What was found, with the shapes past the first set of their pack (`shapesPastFirstSets`) that stand back for these words listed behind every
 * other shape that holds as much: those that hold every word behind the others that hold every word, those that hold some behind everything.
 * The order among the others, and among those that stand back, is as it was.
 */
function pastFirstSetsLast<Found extends { concept: Pick<ConceptSpec, 'id'>; every: boolean }>(found: Found[], words: readonly string[]): Found[] {
  const past = shapesPastFirstSets()
  const back = (entry: Found): boolean => past.has(entry.concept.id) && standsBackFor(entry.concept.id, words)
  if (!found.some(back)) return found
  const band = (every: boolean): Found[] => {
    const held = found.filter((entry) => entry.every === every)
    return [...held.filter((entry) => !back(entry)), ...held.filter(back)]
  }
  return [...band(true), ...band(false)]
}

/**
 * What was found, in its order, with the shapes that came later standing right under the first that was there before them, where that one holds
 * every word typed: "machine" lists `computer`, then Azure Virtual Machines. Where no older one holds every word the order stands: "managed disks"
 * and "queue storage" lead with the shape that says them. Where every shape that holds every word leads only where it is named
 * (`standsBackFor`), the one of them that came first leads: "google cloud sec" lists Google Cloud Secret Manager, then Google Cloud Security
 * Command Center.
 */
function olderLeads<Found extends { concept: Pick<ConceptSpec, 'id'>; every: boolean }>(found: Found[], words: readonly string[]): Found[] {
  const whole = found.filter((entry) => entry.every).map((entry) => entry.concept.id)
  const older = found.findIndex((entry) => !waitsForOlder(entry.concept.id, words, whole))
  const eldest = whole.every((shape) => standsBackFor(shape, words)) ? cameFirstNamed(whole) : undefined
  const at = older > 0 && found[older].every ? older : found.findIndex((entry) => entry.concept.id === eldest)
  return at > 0 ? [found[at], ...found.slice(0, at), ...found.slice(at + 1)] : found
}

/** A word of fewer letters names no shape. */
const NAME_LETTERS = 2

/**
 * How a shape holds the words of a query: each is a whole word of its name (`named`), or of what it is called (`called`); each at least begins a word of
 * what it is called, of its id or of its kind, or stands for one (`begun`); one is only in what is said about it (`told`), or only inside another word
 * (`letters`).
 */
type Held = 'named' | 'called' | 'begun' | 'told' | 'letters'

/** The words of a text, one with a hyphen whole and in its parts. */
const wordsWithin = (text: string): string[] => [...new Set([...wordsOf(text), ...text.toLowerCase().split(/[^a-z0-9]+/)])].filter(Boolean)

/**
 * How a shape holds the words of a query (`Held`).
 * @param name its name; `also`: its label and its everyday words; `id`: its id and its kind; `told`: what is said about it
 */
function heldBy(words: readonly string[], { name, also, id, told }: Readonly<Record<'name' | 'also' | 'id' | 'told', string>>): Held {
  const inName = wordsWithin(name)
  if (words.every((word) => inName.includes(word))) return 'named'
  const called = [...inName, ...wordsWithin(also)]
  if (words.every((word) => called.includes(word))) return 'called'
  const begun = [...called, ...wordsWithin(id)]
  const begins = (own: readonly string[], word: string): boolean => own.some((one) => one.startsWith(word))
  const rest = words.filter((word) => !isPluralOfAName(name, word) && ![word, ...alsoMeant(word)].some((one) => begins(begun, one)))
  if (rest.length === 0) return 'begun'
  const said = wordsWithin(told)
  return rest.every((word) => begins(said, word)) ? 'told' : 'letters'
}

/** How a shape of the catalogue holds the words of a query. */
const heldInCatalogue = ({ id, name, label, hint, group, kind, words: everyday = '' }: ConceptSpec, words: readonly string[]): Held =>
  heldBy(words, { name, also: `${label} ${everyday}`, id: `${id} ${KINDS[kind].name}`, told: `${hint} ${group} ${kind}` })

/** What was found, with the entries that are `lifted` laid above the first that `givesWay`: no other entry moves. */
function above<Entry>(found: Entry[], lifted: (entry: Entry) => boolean, givesWay: (entry: Entry) => boolean): Entry[] {
  const at = found.findIndex(givesWay)
  if (at < 0) return found
  const under = found.slice(at)
  return [...found.slice(0, at), ...under.filter(lifted), ...under.filter((entry) => !lifted(entry))]
}

/** What `namedFirst` reads of an entry: how it holds the words, its name in small letters, and whether it is one of AWS's or a product that gives way for a typed word. */
interface Named {
  concept: Pick<ConceptSpec, 'id'>
  name: string
  held: Held
  ofAws: boolean
  givesWay: boolean
}

/**
 * What was found, with the shapes of the catalogue that have each typed word whole in their name above every shape that holds a word only in what is said
 * about it or inside another word: "payments" lists `abstract-payments-billing`, then `aws-payment-cryptography`. A service of AWS named so stands above
 * those that only have the letters: "route" lists `aws-route-53` before `openrouter`. A product that gives way for a typed word is not lifted. Where such a
 * shape takes the first place, those that are called so are lifted with it, in their order, but for one that leads only where it is named: "jobs" lists `work-queue`, then `abstract-jobs-and-workflows`.
 * Where no name has the words the order stands.
 */
function namedFirst<Found extends Named>(found: Found[], words: readonly string[]): Found[] {
  // One letter, or a part of an id ("-block"), names no shape.
  if (words.some((word) => word.length < NAME_LETTERS || word.startsWith('-') || word.endsWith('-'))) return found
  const isNamed = ({ held, givesWay }: Found): boolean => held === 'named' && !givesWay
  const isNamedShape = (entry: Found): boolean => isNamed(entry) && !entry.ofAws
  const gives = ({ held }: Found): boolean => held === 'told' || held === 'letters'
  const leads = found.some(isNamedShape) && gives(found[0])
  const isCalledSo = (entry: Found): boolean => entry.held === 'called' && !entry.ofAws && !entry.givesWay && !standsBackFor(entry.concept.id, words)
  const shapes = above(found, (entry) => isNamedShape(entry) || (leads && isCalledSo(entry)), gives)
  const laid = above(shapes, isNamed, ({ held }) => held === 'letters')
  if (!leads) return laid
  // A name that is the query before one that says more, and last one of a pack that leaves everyday words to the shapes called so ("actor" is User).
  const place = (entry: Found): number => (entry.name === words.join(' ') ? 0 : isNamed(entry) && leavesEverydayWords(arrivalOf(entry.concept.id) ?? 0) ? 2 : 1)
  const end = laid.findIndex(gives)
  return [...laid.slice(0, end).sort((a, b) => place(a) - place(b)), ...laid.slice(end)]
}

/**
 * Concepts that match the words of a query, best matches first, from the catalogue and from AWS's set. A word
 * also matches as the catalogue's own word for it ("nightly" finds `schedule`). A concept of the catalogue is
 * found by its id, name, label, section, hint and basic shape, a word anywhere in them, and by the everyday
 * words of its shape file ("tmux", "kpi"), a word where it begins one of them; one of AWS's by its id,
 * name, label, short word ("S3"), category and hint, a word where it begins one of theirs (`awsScoreOf`).
 * "Amazon" and "AWS" find none of AWS's: with other words they are passed over ("aws lambda" is looked for as
 * "lambda"), so that such a query is answered by AWS's concepts first.
 *
 * Who leads is the rule of the app's library:
 * 1. A concept of the catalogue that the words name (each begins a word of its id, name or label) leads as it
 *    always did ("bedrock", "queue", "claude").
 * 2. Else one of AWS's leads when the query is, whole, its short word, its label, its name or its id, ignoring
 *    case, "Amazon" and "AWS": "s3", "lambda", "agentcore runtime".
 * 3. Then, as it always was: the concepts of the catalogue that match every word, AWS's that match every word,
 *    and those that match some, the catalogue's first. A concept that matches every word only with its everyday
 *    words stands behind AWS's that match every word: "memcached" lists `aws-elasticache`, then `cache`. Among
 *    the catalogue's of one score a concept that names a
 *    product comes after the others, unless a word of the query is the product's own (`aProductGivesWay`: "openc"
 *    lists `opencode`, then `openclaw`), and a product whose whole label of several words is the query comes first
 *    (`aWholeLabelLeads`: "cloud cdn" lists `gcp-cloud-cdn`, then `cloudflare-cdn`); else the order is the
 *    catalogue's. Among AWS's of one score the order is the library's.
 * 4. A shape of a maker's pack that came later takes the first place from none of these (`olderLeads`): it leads where the query begins with the
 *    name of its maker ("azure disk") or where nothing older holds every word. A shape that leads only where it is named (`leadsOnlyNamed` of
 *    src/model/arrivals.ts) leads where its whole name or label was typed, before all of these, and else only where no other shape holds every
 *    word: "secret manager" lists `gcp-secret-manager`, then `aws-secrets-manager`; "secret manage" lists them the other way round. Such a shape
 *    that came to a pack after the first set of that pack is listed behind every other shape that holds as many of the words (`pastFirstSetsLast`),
 *    unless a typed word is the folder of its pack: "abstract" lists the pack in its order.
 * 5. A shape of the pack Text blocks or of a pack that came after it is listed under the shapes that bear a typed word themselves where it holds the
 *    word only in the letters of the id of its pack (`wordFound`, `packLettersCountLeast`): "blocks" lists `human-in-the-loop`, then
 *    `text-blocks-title`. The id of the pack typed whole finds its shapes first as before, and the older packs keep the typings that they took.
 * 6. Last, a shape that has each word whole in its name comes before those that hold one only in what is said about them or inside another word
 *    (`namedFirst`): "payments" lists `abstract-payments-billing`, though rule 4 lists it behind.
 *
 * Before all of these a shape leads whose name for short is the query, whole (`calledForShort`): "hub" is `github`, "lab" `gitlab`.
 *
 * An AWS concept comes as an `AwsConceptInfo` (`isAwsConcept`). An empty query lists the catalogue alone. A query
 * of more than `LONGEST_SEARCH` letters is not read: it is refused (a `RangeError` that says `SEARCH_TOO_LONG`).
 */
export function findConcepts(query: string, theme?: string): ConceptInfo[] {
  if (isTooLongToSearch(query)) throw new RangeError(SEARCH_TOO_LONG)
  const words = wordsOf(query)
  if (words.length === 0) return listConcepts(theme)
  const itsLabelLeads = aWholeLabelLeads(query, (shape) => conceptById(shape)?.label)
  const own = CONCEPTS
    .map((concept) => {
      const title = `${concept.id} ${concept.name} ${concept.label}`.toLowerCase()
      const rest = `${concept.group} ${concept.hint} ${concept.kind}`.toLowerCase()
      // Named, as the library has it: every word begins a word of its id, name or label ("ecr" is in "secret"
      // and names nothing). An id typed with its hyphens is taken as it stands.
      const own = title.split(/[^a-z0-9]+/)
      const named = words.every((word) => (word.includes('-') ? title.includes(word) : own.some((part) => part.startsWith(word))))
      // Where a concept stands among those of its score: a product whose whole label was typed first, a product that gives way last.
      const place = itsLabelLeads(concept.id) ? -1 : Number(words.every((word) => aProductGivesWay(concept.id, word)))
      const everyday = (conceptById(concept.id)?.words ?? '').toLowerCase().split(/[^a-z0-9]+/)
      const from = packOfShape(concept.id)
      const pack = from && packLettersCountLeast(from.arrival) ? from.pack : undefined
      return { concept, named, place, ...scoreOf(words, { title, rest, everyday, pack }) }
    })
    .filter((entry) => entry.score > 0)
    .map((entry) => ({ ...entry, held: heldInCatalogue(entry.concept, words), ofAws: false, givesWay: words.some((word) => aProductGivesWay(entry.concept.id, word)), name: entry.concept.name.toLowerCase() }))
  // Of one score they stand by that place. Array.prototype.sort is stable, so the rest keeps catalogue order (and AWS's the library's).
  own.sort((a, b) => b.score - a.score || a.place - b.place)
  const named = own.some((entry) => entry.named && !waitsForOlder(entry.concept.id, words))

  // AWS's own concepts (the three the catalogue has are found above, as they always were). An id that was
  // typed ("aws-lambda") is looked for by its words.
  const asked = askedOfAws(words)
  const ofCatalogue = new Map(CONCEPTS.map((concept) => [concept.id, concept]))
  const aws =
    asked.length === 0
      ? []
      : awsForSearch()
          .filter((entry) => !ofCatalogue.has(entry.id))
          .map((entry) => ({ concept: entry, ...awsScoreOf(asked, entry) }))
          .filter((entry) => entry.score > 0)
          .map((entry) => ({ ...entry, held: heldBy(asked, entry.concept.said), ofAws: true, givesWay: false, name: entry.concept.said.name.toLowerCase() }))
  aws.sort((a, b) => b.score - a.score)

  const inBands = [
    ...own.filter((entry) => entry.every && entry.written),
    ...aws.filter((entry) => entry.every),
    ...own.filter((entry) => entry.every && !entry.written),
    ...own.filter((entry) => !entry.every),
    ...aws.filter((entry) => !entry.every),
  ]
  const found = namedFirst(olderLeads(pastFirstSetsLast(inBands, words), words), words).map((entry) => entry.concept.id)
  const lead = calledForShort(query) ?? typedOut(query) ?? (named ? undefined : typedWhole(query))
  const answer = lead === undefined ? found : [lead, ...found.filter((id) => id !== lead)]
  // Scored by what a concept says; only what is answered is made as the theme draws it.
  const themeId = themeOf(theme)
  const ofAws = new Map(listAwsConcepts(theme).map((concept) => [concept.id, concept]))
  return answer.flatMap((id) => {
    const spec = ofCatalogue.get(id)
    return (spec ? conceptInfo(spec, themeId) : ofAws.get(id)) ?? []
  })
}

/** The catalogue, with the concepts sized as `theme` draws them (default: the theme new diagrams start with). */
export function catalogue(theme?: string): Catalogue {
  lookAtPackSets()
  const named = (list: readonly NamedColor[]): NamedColor[] => list.map(({ id, name, color }) => ({ id, name, color }))
  return {
    theme: themeOf(theme),
    themes: shapeThemes().map(({ id, name, description }) => ({ id, name, description })),
    kinds: listKinds(),
    concepts: listConcepts(theme),
    groups: [...CONCEPT_GROUPS],
    // Without the pack of AWS the set is empty: the three concepts of AWS that are the app's own stand in `concepts`.
    aws: awsPackLaysShapes() ? { categories: AWS_CATEGORIES.map((category) => category.name), concepts: listAwsConcepts(theme) } : { categories: [], concepts: [] },
    colors: named(PALETTE),
    lineColors: named(LINE_COLORS),
    backgrounds: named(BACKGROUNDS),
    values: {
      sides: SIDES,
      routings: ROUTINGS,
      dashes: DASHES,
      arrowHeads: ARROW_HEADS,
      roles: NODE_ROLES,
      nodeRoutings: NODE_ROUTINGS,
      looks: VIEW_LOOKS,
      markForms: MARK_FORMS,
    },
    ops: OP_NAMES,
  }
}
