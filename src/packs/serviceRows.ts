import { breaksALine, inMarks, isRecord } from '../extend/format'
import { PACK_LIMITS } from '../extend/packs/manifest'
import { cutTo } from '../model/line'
import { isShapeId } from './shape'

/**
 * A pack's table of rows: one JSON file beside the pack's small file that holds the services of a cloud and the
 * parts of those services, a row a line, where a file a shape would be hundreds of files. The text is read here
 * and nothing is made of it: the model says what a row is worth as a shape.
 *
 * A table is read whole or not at all. One that is not there, is no JSON or holds a fault gives two empty lists
 * and one sentence that says why: the app still loads, with none of those shapes. The sentence names a row by
 * its number and its id, in quotation marks and cut to a bound; no other word of the file stands in it.
 */

/** The name of the table in a pack's folder. */
export const ROWS_FILE = 'service-rows.json'

/** The most characters of a table that is read. */
export const ROWS_BOUND = 400_000

/** The most characters of an id that a sentence says. */
const ID_SAID = 60

/** A service: [id, name, label, short, category, like, hint]. */
export type ServiceRow = readonly [id: string, name: string, label: string, short: string, category: string, like: string, hint: string]

/** A part of a service: [id, service, part, category]. */
export type PartRow = readonly [id: string, service: string, part: string, category: string]

/** The two lists of a table, both empty where it was refused, and then why. */
export interface ServiceRowsRead {
  services: readonly ServiceRow[]
  parts: readonly PartRow[]
  fault?: string
}

/** A list of the table: its key, the cells of a row and which of them is the category. */
interface ListOfRows {
  key: 'services' | 'parts'
  cells: number
  category: number
}

const LISTS: readonly ListOfRows[] = [
  { key: 'services', cells: 7, category: 4 },
  { key: 'parts', cells: 4, category: 3 },
]

const refused = (fault: string): ServiceRowsRead => ({ services: [], parts: [], fault })

/** What is wrong with one row, the ids of the rows before it known; undefined for a row that is taken. */
function rowFault(row: unknown, list: ListOfRows, nth: number, ids: Set<string>, categories: readonly string[]): string | undefined {
  const where = `row ${nth} of "${list.key}"`
  if (!Array.isArray(row)) return `${where} must be a list of ${list.cells} texts.`
  const cells: unknown[] = row
  const named = typeof cells[0] === 'string' ? `${where} (${inMarks(cutTo(cells[0], ID_SAID))})` : where
  if (cells.length !== list.cells) return `${named} must hold ${list.cells} cells; it holds ${cells.length}.`
  const notText = cells.findIndex((cell) => typeof cell !== 'string' || breaksALine(cell))
  if (notText >= 0) return `${named}: cell ${notText + 1} must be a text of one line.`
  const texts = cells as string[]
  const id = texts[0]
  if (!isShapeId(id)) return `${named}: an id is lower-case letters, digits and hyphens, ${PACK_LIMITS.fileName} at the most.`
  if (ids.has(id)) return `${named}: an earlier row has this id.`
  if (!categories.includes(texts[list.category])) return `${named}: cell ${list.category + 1} must be one of the categories that these rows can have.`
  ids.add(id)
  return undefined
}

/**
 * The services and the parts that a table's text holds. `text` is undefined where the folder holds no table;
 * `categories` are the ones a row may name, which are the model's and closed: a table cannot add to them.
 */
export function readServiceRows(text: string | undefined, categories: readonly string[]): ServiceRowsRead {
  if (text === undefined) return refused(`There is no ${ROWS_FILE}.`)
  if (text.length > ROWS_BOUND) return refused(`${ROWS_FILE} is longer than ${ROWS_BOUND.toLocaleString('en-US')} characters.`)
  let said: unknown
  try {
    said = JSON.parse(text)
  } catch {
    return refused(`${ROWS_FILE} is not JSON.`)
  }
  if (!isRecord(said)) return refused(`${ROWS_FILE} must be an object with the lists "services" and "parts".`)
  const ids = new Set<string>()
  const read: unknown[][] = []
  for (const list of LISTS) {
    const rows = Object.hasOwn(said, list.key) ? said[list.key] : undefined
    if (!Array.isArray(rows)) return refused(`${ROWS_FILE}: "${list.key}" must be a list of rows.`)
    for (const [at, row] of rows.entries()) {
      const fault = rowFault(row, list, at + 1, ids, categories)
      if (fault !== undefined) return refused(`${ROWS_FILE}: ${fault}`)
    }
    read.push(rows)
  }
  return { services: read[0] as ServiceRow[], parts: read[1] as PartRow[] }
}
