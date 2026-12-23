import { AWS_ROWS } from '../model/aws'
import { AWS_RESOURCE_ROWS } from '../model/awsResources'
import { namesCfnType } from '../model/cfnFind'
import { conceptById } from '../model/defaults'
import type { ConceptSpec } from '../model/defaults'
import { askedOfAws, isTooLongToSearch, wholeText, wordsOf } from './searchWords'

/**
 * The search of AWS's resource icons, the signs that AWS draws for the parts of its services (a bucket, a role,
 * a table): which icons the words of a text name, and which of them is nearest. It imports nothing of the
 * catalogue or of the operations, so that whoever answers a written name may ask it too.
 */

interface ResourceSearched {
  spec: ConceptSpec
  /** The words of its part, which is what stands under a new shape of it ("Bucket", "Lambda Function"). */
  part: string[]
  /** Every word that it is found by: of its part, of its id, and of its service as AWS names it and as people say it ("S3", "IAM"). */
  words: string[]
  /** The words of what people also call its part (`ALSO_CALLED`) that are none of its own: found by them too, after every icon that its own words find. */
  alsoCalled: string[]
  /** Each of those other names whole, by its words ("sts token"): what a refusal holds a written part against. */
  otherNames: string[][]
  /** Its place in AWS's table. */
  row: number
  /** Its name by its words ("ec2 instances"): the same words where AWS writes "Amazon" for "AWS". */
  name: string
}

/** A service's name as two tables are held together by it: its words, without the "and" that AWS writes in one and leaves out in the other. */
function serviceWords(name: string): string {
  return wholeText(name)
    .split(' ')
    .filter((word) => word !== 'and')
    .join(' ')
}

/** A resource icon by its id in AWS's table, with what people also call its part. */
type AlsoCalledRow = readonly [id: string, ...names: string[]]

/** The other names of parts that a search finds icons by. */
export type AlsoCalled = Iterable<AlsoCalledRow>

/**
 * What people also call a part that AWS names otherwise: AWS draws no "policy" of IAM, its sign for one is
 * "Permissions", and what STS hands out is its "Temporary Security Credential".
 */
export const ALSO_CALLED: readonly AlsoCalledRow[] = [
  ['aws-res-identity-access-management-permissions', 'policy'],
  ['aws-res-identity-access-management-temporary-security-credential', 'token', 'sts token'],
]

let resourcesSearched: readonly ResourceSearched[] | undefined

/** What a resource icon is found by (`wordsOfIcons`): for the standing table made once, for another table made for that asking alone. */
function resourcesForSearch(alsoCalled: AlsoCalled): readonly ResourceSearched[] {
  if (alsoCalled !== ALSO_CALLED) return wordsOfIcons(alsoCalled)
  resourcesSearched ??= wordsOfIcons(ALSO_CALLED)
  return resourcesSearched
}

/**
 * What a resource icon is found by, in the order of AWS's table. Its service's short word comes from the table of
 * services, where that table has the service under the name or the label that AWS files the icon under ("Amazon
 * Simple Storage Service" is "S3", "Amazon VPC" is "Virtual Private Cloud"); where it does not ("AWS IoT"), the
 * icon is found by the service's name as its file says it. The other names of a part become words here, and no
 * search reads their table again. The words do not depend on a shape theme.
 */
function wordsOfIcons(alsoCalled: AlsoCalled): ResourceSearched[] {
  const namesOf = new Map<string, string[]>()
  for (const [id, ...names] of alsoCalled) namesOf.set(id, names)
  const services = new Map<string, string>()
  for (const row of AWS_ROWS) for (const filed of [row[1], row[2]]) if (filed !== '') services.set(serviceWords(filed), `${row[1]} ${row[2]} ${row[3]}`)
  return AWS_RESOURCE_ROWS.flatMap(([id, service, part], row) => {
    const spec = conceptById(id)
    if (!spec) return []
    const said = service === '' ? '' : (services.get(serviceWords(service)) ?? '')
    const words = [...new Set(iconWords(`${part} ${id} ${service} ${said}`))]
    const otherNames = (namesOf.get(id) ?? []).map(iconWords)
    const alsoCalledWords = [...new Set(otherNames.flat())].filter((word) => !words.includes(word))
    return [{ spec, part: iconWords(part), words, alsoCalled: alsoCalledWords, otherNames, row, name: iconWords(spec.name).join(' ') }]
  })
}

/**
 * The words that name no resource icon, which a search for one passes over as it does the vendor's: the word that
 * follows the vendor's in every icon's id ("aws-res-…"), and the small words of a person's sentence ("an iam
 * role", "bucket of s3", "bucket in s3", "s3 bucket icon"), none of which is a word of an icon's own text. "for",
 * "on" and "with" are words of icons ("Bucket with objects") and are asked as any other word is.
 */
const NAMES_NO_ICON: ReadonlySet<string> = new Set(['res', 'a', 'an', 'the', 'of', 'in', 'to', 'icon', 'icons'])

/** The possessive's mark after a word ("AWS's bucket"): its "s" is no word of a search. */
const POSSESSIVE = /['’]s(?![a-z0-9])/gi

/** The words that a resource icon is looked for by, read alike from a search and from the icon's own texts: without the possessive's mark, the vendor's words and those that name no icon. */
function iconWords(text: string): string[] {
  return askedOfAws(wordsOf(text.replace(POSSESSIVE, ''))).filter((word) => !NAMES_NO_ICON.has(word))
}

/** A word of a search, as a resource icon is asked for it. */
interface AskedWord {
  /** The forms that name a word where they begin it (`namesWord`): as it was written and, where it may be a plural in "s", without that "s". */
  begins: string[]
  /** The forms that name only the word that they are: what a plural in "es" or in "ies" is the plural of. */
  whole: string[]
}

/**
 * How a word of a search is asked, so that a plural finds what its singular finds. A word of four letters or more
 * that ends in "s" is asked without that "s" too ("buckets", "instances"). One that ends in "es" after s, x, z, ch
 * or sh is also asked as the word without its "es" ("addresses", "indexes", "buses"), and one that ends in "ies"
 * as the word with "y" for its "ies" ("policies", "proxies"): those two only where an icon holds that very word,
 * so that "poses" does not find what "pos" begins. A word of three letters is asked as it is ("sqs", "ips").
 */
function askedOf(word: string): AskedWord {
  if (word.length < 4 || !word.endsWith('s')) return { begins: [word], whole: [] }
  const singular = /(?:s|x|z|ch|sh)es$/.test(word) ? word.slice(0, -2) : word.endsWith('ies') ? `${word.slice(0, -3)}y` : undefined
  return { begins: [word, word.slice(0, -1)], whole: singular === undefined ? [] : [singular] }
}

/** The forms of a word that name only the word that they are: the word itself first, then what it may be the plural of. */
function wholeForms(word: AskedWord): string[] {
  return [...word.begins, ...word.whole]
}

/** Whether a form of a word of a search names a word of a resource icon: it begins it, and one or two letters, which say too little to begin with, are it ("s3"). */
function namesWord(asked: string, own: string): boolean {
  return asked.length > 2 ? own.startsWith(asked) : own === asked
}

/** Whether a word of a search names a word of a resource icon, by one of its forms. */
function names(word: AskedWord, own: string): boolean {
  for (const form of word.begins) if (namesWord(form, own)) return true
  return word.whole.includes(own)
}

/**
 * AWS's resource icons that a search by words names, the nearest first: those of which EVERY word of
 * the search names a word (`namesWord`) of the part, of the id or of the service, the service's short word among
 * them: "s3 bucket", "iam role", "dynamodb table". The words of `iconWords` alone are asked, each as `askedOf`
 * says: a plural names what its singular names.
 *
 * The nearest first: the icon whose name the search is, by its words; then those whose part the search names
 * whole ("s3 bucket" finds the bucket before the bucket with objects); then those of which every word of the
 * search is a word, not the beginning of one ("lens" finds the lens before what "len" begins, "bus" the buses
 * before the business data catalog). Within each, the order of AWS's table. After them all, in that order, the
 * icons that are found only with a word of what people also call their part (`alsoCalled`: "iam policy" finds
 * IAM's Permissions): an answer without those names is the beginning of the answer with them.
 *
 * A search written as AWS writes a resource type's name finds none: the types answer it, each with AWS's picture
 * of that resource. Nor does a search too long to be read.
 */
export function awsResourcesNamed(query: string, alsoCalled: AlsoCalled = ALSO_CALLED): ConceptSpec[] {
  const { found, foundAlsoCalled } = searched(query, alsoCalled)
  return [...found, ...foundAlsoCalled].map((entry) => entry.spec)
}

/** What a search by words read and found. */
interface Searched {
  /** The words of the search, each by its forms that name only the word that they are: as it was written first, then what it may be the plural of. */
  words: string[][]
  /** The icons of which every word of the search names a word of their own, the nearest first. */
  found: ResourceSearched[]
  /** The icons that are found only because a word of the search names what people also call their part, in the order of AWS's table. */
  foundAlsoCalled: ResourceSearched[]
}

const NONE_SEARCHED: Searched = { words: [], found: [], foundAlsoCalled: [] }

/** The search itself: what `awsResourcesNamed` hands out, with the words as they were asked. The icons are walked once. */
function searched(query: string, alsoCalled: AlsoCalled): Searched {
  if (isTooLongToSearch(query) || namesCfnType(query)) return NONE_SEARCHED
  const written = iconWords(query)
  if (written.length === 0) return NONE_SEARCHED
  const asked = written.map(askedOf)
  const name = written.join(' ')
  const whole = (entry: ResourceSearched): boolean => entry.part.every((own) => asked.some((word) => names(word, own)))
  const forms = asked.map(wholeForms)
  const inWords = (entry: ResourceSearched): boolean => forms.every((ofWord) => ofWord.some((form) => entry.words.includes(form)))
  const rank = (entry: ResourceSearched): number => (entry.name === name ? 0 : whole(entry) ? 1 : inWords(entry) ? 2 : 3)
  const namedBy = (words: readonly string[]): boolean => asked.every((word) => words.some((own) => names(word, own)))
  const ranked: Array<{ entry: ResourceSearched; rank: number }> = []
  const foundAlsoCalled: ResourceSearched[] = []
  for (const entry of resourcesForSearch(alsoCalled)) {
    if (namedBy(entry.words)) ranked.push({ entry, rank: rank(entry) })
    else if (entry.alsoCalled.length > 0 && namedBy([...entry.words, ...entry.alsoCalled])) foundAlsoCalled.push(entry)
  }
  // Array.prototype.sort is stable: the icons of one rank keep the order of AWS's table.
  const found = ranked.sort((a, b) => a.rank - b.rank).map(({ entry }) => entry)
  return { words: forms, found, foundAlsoCalled }
}

/**
 * The resource icon that AWS drew for the very part that a text names, or none. `services` are the ways to read
 * who the part is of, the first that finds an icon first: each the words of the text that named a service of AWS,
 * or no word where the vendor's word alone said whose the part is. Where AWS drew the part for several services
 * of a reading, the nearest of the search is named.
 *
 * The text is read as a search reads one, but here a word names only the word that it is, never the beginning of
 * one: a word written and a word of a part are the same where one is the other as the search reads a plural
 * ("buckets" for "Bucket", "endpoint" for "Endpoints"). An icon is that part where the words written name every
 * word of its part, every word written but the service's is a word of its part, and the service's are words that
 * the icon is found by: of its service as the table of services says it ("IAM" for an icon that AWS files under
 * "AWS Identity Access Management"), or of its own part ("Amazon RDS Instance", which AWS files under Aurora).
 *
 * What people also call a part (`alsoCalled`) is asked only where a caller hands it, and an own part stands before
 * another name: only where no reading finds a part of AWS's own, the readings are asked again in their order for
 * the icon of which the words written say one other name whole, as they say a part ("IAM policy" is IAM's
 * Permissions, "policies" too; "IAM policy document" is none). Where a reading finds several, the first of AWS's table.
 */
export function awsResourceDrawn(written: string, services: ReadonlyArray<readonly string[]>, alsoCalled?: AlsoCalled): ConceptSpec | undefined {
  const { words, found, foundAlsoCalled } = searched(written, alsoCalled ?? ALSO_CALLED)
  const same = (forms: readonly string[], own: string): boolean => forms.includes(own) || wholeForms(askedOf(own)).includes(forms[0])
  const readings = services
    .map((service) => {
      const ofService = iconWords(service.join(' '))
      return { ofService, others: words.filter(([word]) => !ofService.includes(word)) }
    })
    .filter(({ others }) => others.length > 0)
  /** Whether the words written say a part, or another name of one, whole: they name its every word, and each of them but the service's is a word of it. */
  const says = (others: readonly string[][], its: readonly string[]): boolean =>
    its.every((own) => words.some((forms) => same(forms, own))) && others.every((forms) => its.some((own) => same(forms, own)))
  for (const { ofService, others } of readings) {
    const drawn = found.find((entry) => says(others, entry.part) && ofService.every((word) => entry.words.includes(word)))
    if (drawn) return drawn.spec
  }
  if (alsoCalled === undefined) return undefined
  for (const { ofService, others } of readings) {
    const called = [...found, ...foundAlsoCalled].filter((entry) => entry.otherNames.some((name) => says(others, name)) && ofService.every((word) => entry.words.includes(word)))
    if (called.length > 0) return called.reduce((first, entry) => (entry.row < first.row ? entry : first)).spec
  }
  return undefined
}
