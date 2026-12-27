import { breaksALine, inMarks, isRecord } from '../extend/format'
import { cutTo } from '../model/line'

/**
 * A pack's list of resource types: one JSON file beside the pack's small file that holds the resource types of a
 * cloud's templates, service by service, a row a line. `scripts/cfn-types.mjs` writes it and nobody else does.
 * The text is read here and nothing is made of it: the model says what a type is labelled, runs as and wears.
 *
 * A list is read whole or not at all. One that is not there, is no JSON or holds a fault gives four empty lists
 * and one sentence that says why: the app still loads, with no resource type. The sentence names a row by its
 * number and its first cell, in quotation marks and cut to a bound; no other word of the file stands in it.
 */

/** The name of the list in a pack's folder. */
export const RESOURCE_TYPES_FILE = 'resource-types.json'

/** The most characters of a list that is read: three times the 57,087 of the list of 5 December 2026. */
export const RESOURCE_TYPES_BOUND = 180_000

/** The most letters of a resource type's whole name. */
const LONGEST_TYPE = 80

/** The most characters of the address that the list was read from. */
const LONGEST_SOURCE = 200

/** The most characters of a first cell that a sentence says. */
const CELL_SAID = 60

/** A service: its namespace, the short word its resource types are labelled with, and the concept it belongs to ('' where the app has none). */
export type TypeServiceRow = readonly [namespace: string, short: string, concept: string]

/** A resource type that is a concept itself, with that concept. */
export type TypeConceptRow = readonly [type: string, concept: string]

/** A resource type, or a namespace for every type of it, with the picture that was drawn for the resource itself. */
export type TypePictureRow = readonly [of: string, picture: string]

/** A namespace with the last word of each of its types' names, one space between. */
export type TypesRow = readonly [namespace: string, lasts: string]

/** What a list holds; where it was refused the day and the address are empty, the four lists too, and `fault` says why. */
export interface ResourceTypesRead {
  /** The day the list was read from its source. */
  read: string
  /** The address it was read from. */
  source: string
  services: readonly TypeServiceRow[]
  typeConcepts: readonly TypeConceptRow[]
  pictures: readonly TypePictureRow[]
  types: readonly TypesRow[]
  fault?: string
}

/** The plain patterns of `scripts/cfn-types.mjs`: a text that does not fit one never left that script. */
const NAMESPACE = '[A-Za-z0-9]+::[A-Za-z0-9]+'
const LAST = '[A-Za-z0-9]+'
const CONCEPT = '[a-z0-9]+(?:-[a-z0-9]+)*'
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** What a cell must be: the pattern it fits whole, and how a sentence says it. */
interface Cell {
  fits: RegExp
  says: string
}

const whole = (pattern: string): RegExp => new RegExp(`^(?:${pattern})$`)
const A_NAMESPACE: Cell = { fits: whole(NAMESPACE), says: 'a namespace: two words of letters and digits with "::" between' }
const A_TYPE: Cell = { fits: whole(`${NAMESPACE}::${LAST}`), says: 'a resource type: three words of letters and digits with "::" between' }
/** Whether a text has the form of a resource type's whole name. Its length is asked before its pattern. */
export function hasTypeForm(name: string): boolean {
  return name.length <= LONGEST_TYPE && A_TYPE.fits.test(name)
}

const A_TYPE_OR_NAMESPACE: Cell = { fits: whole(`${NAMESPACE}(?:::${LAST})?`), says: 'a resource type or a namespace: words of letters and digits with "::" between' }
const A_SHORT_WORD: Cell = { fits: whole('[A-Za-z0-9][A-Za-z0-9 .&()/+-]{0,59}'), says: 'a short word: letters, digits, spaces and . & ( ) / + -, 60 at the most' }
const A_CONCEPT: Cell = { fits: whole(CONCEPT), says: 'an id: lower-case letters, digits and hyphens' }
const A_CONCEPT_OR_NONE: Cell = { fits: whole(`(?:${CONCEPT})?`), says: 'an id of lower-case letters, digits and hyphens, or empty' }
const LAST_WORDS: Cell = { fits: whole(`${LAST}(?: ${LAST})*`), says: 'words of letters and digits with one space between' }

type ListKey = 'services' | 'typeConcepts' | 'pictures' | 'types'

/** The four lists of the file, in the order they are read: `types` after `services`, whose namespaces it names. */
const LISTS: ReadonlyArray<{ key: ListKey; cells: readonly Cell[] }> = [
  { key: 'services', cells: [A_NAMESPACE, A_SHORT_WORD, A_CONCEPT_OR_NONE] },
  { key: 'typeConcepts', cells: [A_TYPE, A_CONCEPT] },
  { key: 'pictures', cells: [A_TYPE_OR_NAMESPACE, A_CONCEPT] },
  { key: 'types', cells: [A_NAMESPACE, LAST_WORDS] },
]

const refused = (fault: string): ResourceTypesRead => ({ read: '', source: '', services: [], typeConcepts: [], pictures: [], types: [], fault })

/** What is wrong with the types of one namespace; undefined where each is named once and is no longer than a type may be. */
function lastsFault(namespace: string, lasts: string, services: ReadonlySet<string>): string | undefined {
  if (!services.has(namespace)) return '"services" has no row of this namespace.'
  const words = lasts.split(' ')
  if (new Set(words).size < words.length) return 'cell 2 holds a word twice.'
  const tooLong = words.some((word) => namespace.length + 2 + word.length > LONGEST_TYPE)
  return tooLong ? `a resource type's name is ${LONGEST_TYPE} letters at the most.` : undefined
}

/** What is wrong with one row, the first cells of the rows before it in its list known; undefined for a row that is taken. */
function rowFault(row: unknown, key: ListKey, cells: readonly Cell[], nth: number, firsts: Set<string>, services: ReadonlySet<string>): string | undefined {
  const where = `row ${nth} of "${key}"`
  if (!Array.isArray(row)) return `${where} must be a list of ${cells.length} texts.`
  const held: unknown[] = row
  const named = typeof held[0] === 'string' ? `${where} (${inMarks(cutTo(held[0], CELL_SAID))})` : where
  if (held.length !== cells.length) return `${named} must hold ${cells.length} cells; it holds ${held.length}.`
  const notText = held.findIndex((cell) => typeof cell !== 'string' || breaksALine(cell))
  if (notText >= 0) return `${named}: cell ${notText + 1} must be a text of one line.`
  const texts = held as string[]
  const unfit = texts.findIndex((text, at) => !cells[at].fits.test(text))
  if (unfit >= 0) return `${named}: cell ${unfit + 1} must be ${cells[unfit].says}.`
  if (texts[0].length > LONGEST_TYPE) return `${named}: a resource type's name is ${LONGEST_TYPE} letters at the most.`
  if (firsts.has(texts[0])) return `${named}: an earlier row of the list begins with this cell.`
  const fault = key === 'types' ? lastsFault(texts[0], texts[1], services) : undefined
  if (fault !== undefined) return `${named}: ${fault}`
  firsts.add(texts[0])
  return undefined
}

/** The list that a file's text holds. `text` is undefined where the folder holds no such file. */
export function readResourceTypes(text: string | undefined): ResourceTypesRead {
  if (text === undefined) return refused(`There is no ${RESOURCE_TYPES_FILE}.`)
  if (text.length > RESOURCE_TYPES_BOUND) return refused(`${RESOURCE_TYPES_FILE} is longer than ${RESOURCE_TYPES_BOUND.toLocaleString('en-US')} characters.`)
  let said: unknown
  try {
    said = JSON.parse(text)
  } catch {
    return refused(`${RESOURCE_TYPES_FILE} is not JSON.`)
  }
  if (!isRecord(said)) return refused(`${RESOURCE_TYPES_FILE} must be an object with the day "read", the address "source" and four lists of rows.`)
  const table = said
  const own = (key: string): unknown => (Object.hasOwn(table, key) ? table[key] : undefined)
  const [read, source] = [own('read'), own('source')]
  if (typeof read !== 'string' || !DAY.test(read)) return refused(`${RESOURCE_TYPES_FILE}: "read" must be a day: four digits, two and two, with hyphens between.`)
  if (typeof source !== 'string' || source.length > LONGEST_SOURCE || breaksALine(source)) return refused(`${RESOURCE_TYPES_FILE}: "source" must be a text of one line, ${LONGEST_SOURCE} characters at the most.`)
  const firsts: Record<ListKey, Set<string>> = { services: new Set(), typeConcepts: new Set(), pictures: new Set(), types: new Set() }
  const lists: Record<ListKey, unknown[]> = { services: [], typeConcepts: [], pictures: [], types: [] }
  for (const { key, cells } of LISTS) {
    const rows = own(key)
    if (!Array.isArray(rows)) return refused(`${RESOURCE_TYPES_FILE}: "${key}" must be a list of rows.`)
    for (const [at, row] of rows.entries()) {
      const fault = rowFault(row, key, cells, at + 1, firsts[key], firsts.services)
      if (fault !== undefined) return refused(`${RESOURCE_TYPES_FILE}: ${fault}`)
    }
    lists[key] = rows
  }
  return {
    read,
    source,
    services: lists.services as TypeServiceRow[],
    typeConcepts: lists.typeConcepts as TypeConceptRow[],
    pictures: lists.pictures as TypePictureRow[],
    types: lists.types as TypesRow[],
  }
}
