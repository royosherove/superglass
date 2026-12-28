import { awsNameBefore, awsOwnWords } from '../model/aws'
import { cfnTypes } from '../model/cfn'
import { namesCfnType } from '../model/cfnFind'
import { offeredLateShapesLast } from '../model/arrivals'
import { cloudMakers } from '../model/cloudMakers'
import { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, conceptById, CONCEPTS, isAwsIdAway } from '../model/defaults'
import type { ConceptSpec } from '../model/defaults'
import { aProductGivesWay } from '../model/productShapes'
import { nameKey } from '../model/shapeFilter'
import { NAME } from '../name.mjs'
import { packOfCopiedShape } from '../packs/id'
import type { PackStands } from '../packs/packStands'
import { ALSO_CALLED, awsResourceDrawn } from './awsResourceIcons'
import { AWS_PACK_AWAY } from './awsToldAgents'
import { closest, distance, show } from './fields'
import type { Fail } from './fields'
import { batchKeepsAPackShape, packForBatch } from './packsForBatch'
import { isTooLongToSearch } from './searchWords'

/** The one sentence for a concept that is not in the catalogue, with those that were most likely meant; an id of the pack of AWS is told that this copy has no such pack. */
function notInCatalogue(written: string, ids: readonly string[]): string {
  return (
    `"concept" ${show(written)} is not in the catalogue${isAwsIdAway(written) ? `: ${AWS_PACK_AWAY}` : ''}.${ids.length > 0 ? ` Did you mean ${ids.map((id) => `"${id}"`).join(' or ')}?` : ''} ` +
    `Search the concepts with the catalogue command ("${NAME.command} catalogue --search …"), the get_catalogue tool or GET /api/catalogue.`
  )
}

/**
 * What the id of a shape of a pack that a person copied into a workspace (src/packs/id.ts) is said to be where no
 * such shape is laid: the clause of every sentence that refuses such an id. It says the id's form and claims no
 * pack. The folder's name has passed the id's form, so no free text of a stranger is said.
 */
export const copiedShapeForm = (folder: string): string => `has the form of the id of a shape from a pack in the workspace's "packs" folder (a pack "${folder}")`

/** How the pack of such an id stands for the batch that names it, in the words of a sentence: one for each word of `PACK_STANDS`, and one where no pack is read here. */
const PACK_SAID: Record<PackStands | 'none', (folder: string) => string> = {
  none: () => 'no pack is read here',
  away: (folder) => `the workspace has no pack "${folder}"`,
  unreadable: (folder) => `the pack "${folder}" is there and is not read: the list of the packs says why`,
  read: (folder) => `the pack "${folder}" is read and has no such shape`,
}

/** Where the packs of a workspace and the ids of their shapes are listed: what a sentence for such an id says to do, for an asker that works in a workspace. */
const PACKS_LISTED = `The packs of the workspace and the ids of their shapes are listed by the catalogue command ("${NAME.command} catalogue --packs", then "--pack <folder>"), the get_catalogue tool ("packs", then "pack") and GET /api/packs.`

/**
 * What the refusal of a name says before `PACKS_LISTED` where the workspace of the batch keeps a shape of an
 * installed pack: no name places such a shape. A closed sentence: the same words whatever the packs say.
 */
const PLACED_BY_ID = 'A shape of a pack of the workspace is placed by its id and not by a name.'

/** What an asker that works in no workspace does instead: its drawing is a file alone. */
const WORK_IN_A_WORKSPACE = 'Packs are read for a diagram in a workspace: work against a server or with "--dir".'

/**
 * The one sentence of an operation for such an id that no shape is laid for: what the id is, how its pack stands
 * for the asker of the batch, and one thing to do. No id, no name of a pack or of a shape and no shape of the
 * app's is offered.
 */
function copiedShapeSays(written: string, folder: string): string {
  const { stands, workspace } = packForBatch(folder)
  return `"concept" ${show(written)} ${copiedShapeForm(folder)}, and ${PACK_SAID[stands](folder)}. ${workspace ? PACKS_LISTED : WORK_IN_A_WORKSPACE}`
}

/**
 * The resource types of AWS CloudFormation nearest to a name that the list does not hold: the one written in
 * another case, else those a slip of the pen away, three at the most. A name is measured only against those
 * whose length is within its reach, so a very long text costs nothing.
 */
function nearestCfnTypes(written: string): string[] {
  const wanted = written.trim().toLowerCase()
  const reach = Math.max(2, Math.floor(wanted.length / 3))
  const inReach = new Map(
    cfnTypes()
      .filter(({ type }) => Math.abs(type.length - wanted.length) <= reach)
      .map(({ type }) => [type.toLowerCase(), type]),
  )
  const same = inReach.get(wanted)
  return same ? [same] : closest(wanted, [...inReach.keys()]).flatMap((name) => inReach.get(name) ?? [])
}

let iconsByName: ReadonlyMap<string, ConceptSpec> | undefined

/** A resource icon's name as it is compared: its colon, which parts the service from the part, is read as a blank ("AWS DynamoDB Table", "AWS DynamoDB:Table"). */
function iconNameKey(name: string): string {
  return nameKey(name.replaceAll(':', ' '))
}

/**
 * The resource icon that a written name means, as the app words the name or as AWS does. A text written as AWS
 * writes a resource type's name means no icon: a type answers it. The names are laid out once and looked up.
 */
function iconNamed(written: string): ConceptSpec | undefined {
  if (namesCfnType(written)) return undefined
  iconsByName ??= new Map(AWS_RESOURCE_CONCEPTS.flatMap((icon) => [icon.name, awsOwnWords(icon.id).name ?? icon.name].map((name) => [iconNameKey(name), icon] as const)))
  return iconsByName.get(iconNameKey(written))
}

/** The words of a text as a refusal reads them, without the vendor's: an id that was guessed puts it in front ("aws-s3") and a label carries it ("Amazon S3"). */
function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '' && word !== 'aws' && word !== 'amazon')
}

let iconsByWords: ReadonlyArray<readonly [words: string, icon: ConceptSpec]> | undefined

/** The resource icons whose name says the words written, without the vendor's ("dynamodb table" is "AWS DynamoDB: Table"). */
function iconsSaidBy(plain: string): ConceptSpec[] {
  iconsByWords ??= AWS_RESOURCE_CONCEPTS.map((icon) => [wordsOf(icon.name).join(' '), icon] as const)
  return iconsByWords.filter(([words]) => words === plain).map(([, icon]) => icon)
}

/** A shape of the pack "Identity parts" (builtin/identity-parts): a role, a token, a permission or a group of any cloud. */
const ofIdentityParts = (spec: ConceptSpec): boolean => spec.id.startsWith('identity-parts-')

/**
 * The shape of the catalogue that stands for a part of AWS which AWS drew no icon of, by the word that people call
 * the part: behind the vendor's word it counts as what AWS has for that word ("AWS group" is a security group).
 */
export const DRAWN_FOR_AWS: ReadonlyMap<string, string> = new Map([['group', 'cloud-security-group']])

/** The names whose icon never stands before the shape of no maker behind the vendor's word: the part of AWS that bears the word is a part of another thing (a function of CloudFront, a service of ECS, a database of Backup). */
export const PART_OF_ANOTHER_THING: ReadonlySet<string> = new Set(['function', 'service', 'developer', 'automation', 'database', 'storage'])

/**
 * The names that keep the shape of no maker first behind the vendor's word though one or two services of AWS run like
 * the shape: such a service is one narrow kind of what the name says, so it is not offered before the shape.
 */
export const SERVICE_NARROWER_THAN_NAME: ReadonlySet<string> = new Set([
  'ci pipeline', // the service runs pipelines that train models
  'decision model', // the service decides one kind of question
  'human step', // the service has people label data
  'ide', // the services are helpers inside an editor
  'agent console', // the service is the web app of one product
  'llm gateway', // the service is one feature of a model service
  'automation', // one of the two services runs jobs in a batch
])

/** What a concept is called, each text as a refusal compares it: one of AWS's also by its label and by what people call it. */
const textsOf = (spec: ConceptSpec): string[] => (spec.aws ? [spec.id, spec.name, spec.label, spec.aws.short ?? spec.name] : [spec.id, spec.name])

/**
 * The words that a text is read by behind the vendor's word: the plural of a name of `PART_OF_ANOTHER_THING`
 * ("functions") is read as the name and so answered as the name is, not with the part of another thing that bears
 * the plural. A plural that one of these concepts is called by is read as it is written.
 */
function pluralOfPartAsItsName(words: string[], concepts: readonly ConceptSpec[]): string[] {
  const plain = words.join(' ')
  const name = plain.slice(0, -1)
  if (!plain.endsWith('s') || !PART_OF_ANOTHER_THING.has(name)) return words
  const calledSo = concepts.some((spec) => textsOf(spec).some((text) => wordsOf(text).join(' ') === plain))
  return calledSo ? words : wordsOf(name)
}

/**
 * The concept a written id or name means, in the catalogue and in AWS's set; one that is in neither is refused
 * in the one sentence there is for it, with the concepts that were most likely meant. Whoever reads a concept
 * from outside asks here: the operations (src/api/ops.ts) and the reader of a filter (src/api/filterRead.ts).
 */
export function findConcept(fail: Fail, written: string): ConceptSpec {
  // By id from the catalogue and from AWS's set, else by name: the catalogue's concept first where both have one,
  // and a service before a resource icon, which is named by its service and its part ("AWS Lambda: Lambda Function").
  // A name is the app's, or AWS's own where the app words it otherwise ("Amazon Simple Storage Service"). Two names
  // are the same but for their case and their blanks, so what was written may be as long as a text may be: it is
  // read once, not once for each name that it is held against. An icon's name is the same without its colon too.
  const key = nameKey(written)
  const named = (spec: ConceptSpec): boolean => [spec.name, awsOwnWords(spec.id).name, awsNameBefore(spec.id)].some((name) => name !== undefined && nameKey(name) === key)
  const concept = conceptById(written) ?? CONCEPTS.find(named) ?? AWS_CONCEPTS.find(named) ?? iconNamed(written)
  if (concept) return concept
  // The id of a copied pack's shape that is not laid is said as what it is, with how its pack stands: a shape of
  // the app's whose words it holds ("x-acme.database") is not what was meant.
  const folder = packOfCopiedShape(written)
  if (folder !== null) return fail(copiedShapeSays(written, folder))
  // A name written as AWS writes a resource type's can mean nothing else: the types nearest to it are named.
  const types = namesCfnType(written) ? nearestCfnTypes(written) : []
  if (types.length > 0) return fail(notInCatalogue(written, types))
  return fail(`${notInCatalogue(written, offeredFor(written))}${batchKeepsAPackShape() ? ` ${PLACED_BY_ID} ${PACKS_LISTED}` : ''}`)
}

/** How many concepts a refusal offers at the most. */
const MOST_OFFERED = 3

/**
 * The ids of the concepts that a refusal offers for a text which names none, the likeliest first: a shape that came
 * to a growing pack is offered as `offeredLateShapesLast` (src/model/arrivals.ts) says.
 * @param catalogue the shapes of the catalogue: the app's, unless a row lays its own
 * @param past the shapes that stand past the first set of their pack: those of the app, unless a row lays its own
 */
export function offeredFor(written: string, catalogue: readonly ConceptSpec[] = CONCEPTS, past?: ReadonlyMap<string, string>): readonly string[] {
  const words = wordsOf(written)
  const plain = words.join(' ')
  const names = (spec: ConceptSpec): boolean => textsOf(spec).some((text) => wordsOf(text).join(' ') === plain)
  return offeredLateShapesLast(catalogue, (among) => likelyMeant(written, among), { words, names }, past).slice(0, MOST_OFFERED)
}

/**
 * The ids of the concepts that a text which names none most likely meant, the likeliest first: among these shapes
 * of the catalogue and AWS's set. A refusal asks through `offeredFor`.
 */
function likelyMeant(written: string, catalogue: readonly ConceptSpec[]): string[] {
  const concepts = [...catalogue, ...AWS_CONCEPTS]
  // One suggestion per concept: its id, which is what an op takes (the name differs only in case and spaces).
  // One of AWS's is also compared by what people call it ("S3") and by its label ("AWS S3"), which no op takes.
  // A text is read by its words, without the vendor's ("aws-s3", "amazon-sqs" and "Amazon S3" all say "s3").
  // Where the vendor's word was written the list that is asked for is AWS's, else the catalogue's.
  const vendor = /^\s*(?:aws|amazon)(?![a-z0-9])/i.test(written)
  const said = vendor ? pluralOfPartAsItsName(wordsOf(written), concepts) : wordsOf(written)
  const plain = said.join(' ')
  // A text that names exactly one maker is answered with no shape of another: the steps read the rest. AWS is named
  // by the vendor's word, and a pack of one cloud maker's services by a word that is its folder or the first word
  // of its name. A shape of no maker is always read, and a text that names no maker, or two, reads every shape.
  const makers = cloudMakers()
  const makerOf = new Map(makers.flatMap((pack) => pack.shapes.map((shape) => [shape.id, pack] as const)))
  const makersNamed = makers.filter((pack) => [pack.id, wordsOf(pack.name)[0]].some((word) => said.includes(word)))
  const oneMaker = makersNamed.length + Number(vendor) === 1
  const ofNamedMaker = (spec: ConceptSpec): boolean => (vendor ? spec.aws !== undefined : makerOf.get(spec.id) === makersNamed[0])
  const mayBeNamed = (spec: ConceptSpec): boolean => !oneMaker || ofNamedMaker(spec) || (spec.aws === undefined && !makerOf.has(spec.id))
  const all = concepts.filter(mayBeNamed)
  const specOf = new Map<string, ConceptSpec>()
  for (const spec of all) {
    for (const text of textsOf(spec)) {
      if (!specOf.has(text)) specOf.set(text, spec)
    }
  }
  const texts = [...specOf.keys()]
  const specsOf = (found: readonly string[]): ConceptSpec[] => found.flatMap((text) => specOf.get(text) ?? [])
  const ofCatalogue = (spec: ConceptSpec): boolean => catalogue.includes(spec)
  const asked = (spec: ConceptSpec): boolean => (vendor ? spec.aws !== undefined : ofCatalogue(spec))
  const askedFirst = (specs: ConceptSpec[]): ConceptSpec[] => [...specs.filter(asked), ...specs.filter((spec) => !asked(spec))]
  // 1. What was written is exactly what a concept is called: that one is meant, and nothing that only looks like it.
  const exact = said.length > 0 ? askedFirst(specsOf(texts.filter((text) => wordsOf(text).join(' ') === plain))) : []
  // 2. What is ONE letter away is named with it (a plural, a slip of the pen): the catalogue's "guardrail" beside
  //    AWS's "Guardrails". Not for a word of three letters or fewer, where one letter makes another service, and
  //    beside an exact one only from the other list ("ECS Anywhere" is not "EKS Anywhere").
  //    (A text can be one letter away only where its length is: no other is measured, so a very long text costs nothing.)
  const oneAway = (text: string): boolean => {
    const called = wordsOf(text).join(' ')
    return Math.abs(called.length - plain.length) <= 1 && distance(plain, called) === 1
  }
  const aLetterAway = (plain.length > 3 ? askedFirst(specsOf(texts.filter(oneAway))) : []).filter((spec) => exact.every((one) => ofCatalogue(one) !== ofCatalogue(spec)))
  // 3. The concepts whose own words hold every word written, for an id that was guessed with a part left out
  //    ("aws-bedrock-claude", "aws-opensearch"): after an exact one only where that is not of the list asked for.
  const holding = askedFirst(
    all.filter((spec) => {
      const own = new Set(textsOf(spec).flatMap(wordsOf))
      return said.length > 0 && said.every((word) => own.has(word))
    }),
  )
  const ofTheMakerNamed = (spec: ConceptSpec): boolean => oneMaker && !vendor && makerOf.get(spec.id) === makersNamed[0]
  // A shape of the pack "Identity parts" is no slip of the pen where a concept holds the written words whole
  // ("permissions" is a service of AWS, not the shape Permission), and neither is a shape of the maker that is named
  // ("gcp cloud vpc" is Google Cloud VPC, one letter from the id of Google Cloud VPN).
  const nearly = aLetterAway.filter((spec) => !((ofIdentityParts(spec) || ofTheMakerNamed(spec)) && holding.length > 0))
  // 4. And where nothing is called so and no concept holds the words, the nearest by their letters, as always. Not
  //    where nothing but the vendor's word was written (nothing is near an empty text), and a text of fewer than
  //    three letters or digits is near only what is ONE letter away: two letters from it is every two-letter word
  //    ("MQ", "IQ", "S3"). A text is measured only against those whose length is within its reach.
  const reach = Math.max(2, Math.floor(written.length / 3))
  const size = written.toLowerCase().length
  const inReach = texts.filter((text) => Math.abs(text.toLowerCase().length - size) <= reach)
  const byLetters = said.length === 0 ? [] : closest(written, inReach, 6).filter((text) => said.join('').length >= 3 || distance(written, text) <= 1)
  // 5. One word too many, where no step before found a concept ("aws_s3_bucket", "aws-bedrock-nova-pro", "Guardrails
  //    for Amazon Bedrock"): a concept is counted by how many of the written words its own words hold (all of them
  //    where they are one of its words written apart: "open search"), and by one more where a run of the written
  //    words is exactly what it is called. The concepts with the highest count are named, where that is two or
  //    more, those called by a run first; before them only what is two letters away at the most.
  const within = ` ${plain} `
  /** The words of what a concept is called, where a run of the written words is exactly that; no word where none is. */
  const runOf = (spec: ConceptSpec): string[] => textsOf(spec).map(wordsOf).find((words) => words.length > 0 && within.includes(` ${words.join(' ')} `)) ?? []
  // The products of the one cloud maker that a text names are counted apart and stand first: a shape of no maker that
  // holds more of the written words stands behind them ("google load balancer" names Google's before a plain one).
  const byWords = (): ConceptSpec[] => {
    if (said.length < 2 || nearly.length > 0 || holding.length > 0) return []
    const words = new Set(said)
    const whole = said.join('')
    let best = 2
    let most: Array<{ spec: ConceptSpec; run: boolean }> = []
    let bestOfTheMaker = 2
    let mostOfTheMaker: ConceptSpec[] = []
    for (const spec of all) {
      const own = new Set(textsOf(spec).flatMap(wordsOf))
      const held = own.has(whole) ? words.size : [...own].filter((word) => words.has(word)).length
      if (held === 0) continue
      const run = runOf(spec).length > 0
      const count = held + (run ? 1 : 0)
      if (ofTheMakerNamed(spec) && count >= bestOfTheMaker) {
        mostOfTheMaker = count > bestOfTheMaker ? [spec] : [...mostOfTheMaker, spec]
        bestOfTheMaker = count
      }
      if (count > best) most = []
      if (count >= best) most.push({ spec, run })
      best = Math.max(best, count)
    }
    const found = [...askedFirst(most.filter((one) => one.run).map((one) => one.spec)), ...askedFirst(most.filter((one) => !one.run).map((one) => one.spec))]
    return [...mostOfTheMaker, ...found.filter((spec) => !mostOfTheMaker.includes(spec))]
  }
  const worded = byWords()
  // A text is a slip of the pen for a shape near by its letters only where no shape that the words find holds a
  // written word that the near shape lacks ("azure api gateway" is no slip for Azure VPN Gateway: another shape holds
  // "api"): else the near shape stands where the words put it.
  const ownWordsOf = (spec: ConceptSpec): Set<string> => new Set(textsOf(spec).flatMap(wordsOf))
  const wordsNameAnother = (spec: ConceptSpec): boolean =>
    worded.includes(spec) && said.some((word) => !ownWordsOf(spec).has(word) && worded.some((other) => ownWordsOf(other).has(word)))
  const lettered = worded.length > 0 ? byLetters.filter((text) => distance(written, text) <= 2) : byLetters
  // A resource icon whose name the written words say ("DynamoDB Table", "aws-dynamodb-table") is named before every
  // other, and after a concept that is called exactly so: a service before an icon, as where a name is found.
  // Where no icon is named so and no concept is called so, one icon more stands first only where the words name
  // AWS and AWS drew the very part that the other words say ("S3 Bucket", "aws_iam_role", "AWS NAT gateway"): AWS
  // is named by a service that a run of the words calls, as `byWords` reads a run, and then the icon is one of that
  // service; or by the vendor's word. Where AWS drew no part by the words, the icon of the part that people call so
  // is named in its place ("IAM policy" names IAM's Permissions). A text that names no AWS is answered without the
  // icons' search ("the agent").
  const called = iconsSaidBy(plain)
  const drawn = (): ConceptSpec[] => {
    // A text longer than a search reads names no icon: it is not looked through for a service either.
    if (isTooLongToSearch(written)) return []
    const services = all.filter((spec) => spec.aws !== undefined).map(runOf).filter((run) => run.length > 0)
    const readings = vendor ? [...services, []] : services
    const icon = readings.length > 0 ? awsResourceDrawn(written, readings, ALSO_CALLED) : undefined
    return icon ? [icon] : []
  }
  // Behind the vendor's word a shape of no maker that is called exactly so gives its first place to what AWS has for
  // that name ("AWS queue" is the Queue that AWS drew, then the Simple Queue Service, then the shape Queue): the icon
  // of the part, unless it is a part of another thing (`PART_OF_ANOTHER_THING`), then the services that run like the
  // shape and that the steps 2 and 3 find, then every service that runs like the shape where the table of AWS has one
  // or two of them, whatever they are called ("AWS function" is Lambda, then the shape Function), but for a name whose
  // service is narrower than the name (`SERVICE_NARROWER_THAN_NAME`); two in all at the most. Where AWS has none of
  // these, the shape that the app draws for the word (`DRAWN_FOR_AWS`). The shape stands right behind them, and first
  // where AWS has nothing for its name.
  const ofNoMaker = (spec: ConceptSpec): boolean => spec.aws === undefined && !makerOf.has(spec.id)
  const ofNoMakerIsCalled = vendor && exact.length > 0 && exact.every(ofNoMaker)
  const awsMayLead = ofNoMakerIsCalled && !PART_OF_ANOTHER_THING.has(plain)
  const icons = (called.length > 0 || (exact.length > 0 && !awsMayLead) ? called : drawn()).filter(mayBeNamed)
  const runsLikeIt = (spec: ConceptSpec): boolean => exact.some((shape) => spec.aws?.like === shape.id)
  const drawnForAws = (): ConceptSpec[] => [conceptById(DRAWN_FOR_AWS.get(plain))].filter((spec) => spec !== undefined)
  const found = awsMayLead ? [...icons, ...nearly.filter(runsLikeIt), ...holding.filter(runsLikeIt)].slice(0, 2) : []
  const allThatRunLikeIt = ofNoMakerIsCalled && !SERVICE_NARROWER_THAN_NAME.has(plain) ? all.filter(runsLikeIt) : []
  const oneOrTwo = allThatRunLikeIt.length <= 2 ? allThatRunLikeIt.filter((spec) => !found.includes(spec)) : []
  const ofAws = [...found, ...oneOrTwo].slice(0, 2)
  const awsHas = awsMayLead && ofAws.length === 0 ? drawnForAws() : ofAws
  const steps = exact.length > 0 ? [awsHas, exact, icons, nearly, exact.some(asked) ? [] : holding.filter(asked)] : [icons, nearly, holding, ...(holding.length > 0 ? [] : [specsOf(lettered).filter((spec) => !wordsNameAnother(spec)), worded])]
  // Among the concepts that one step finds, a shape that names a product stands after those that name none, unless a
  // word that was written is the product's own (`aProductGivesWay`): "claude" names Claude Code before Claude Duet.
  // A product of the one maker that the text names gives way to none.
  const givesWay = new Set(all.filter((spec) => !ofTheMakerNamed(spec) && said.every((word) => aProductGivesWay(spec.id, word))))
  const generalFirst = (step: ConceptSpec[]): ConceptSpec[] => [...step.filter((spec) => !givesWay.has(spec)), ...step.filter((spec) => givesWay.has(spec))]
  return [...new Set(steps.flatMap(generalFirst).map((spec) => spec.id))]
}
