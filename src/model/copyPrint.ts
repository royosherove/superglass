import { LIMITS } from './fileLimits'
import { placeOfLink } from './linkedDiagram'
import type { ID } from './types'

/**
 * THE NOTE OF A COPY, as text: what the diagram inside a shape keeps where it is a copy of a diagram of the
 * workspace (`SubDiagram.copyOf`, `copyPhase`, `copyLevel`, `copyPrint`). This file reads and writes the texts;
 * what a print is reckoned from is said by ./copyNote.ts. A file is anybody's: whatever it says here is held to
 * these forms, and a note only ever names a diagram of the folder that its own drawing lies in.
 */

/** What an entry of a print is of, by its letter. */
export const PRINT_SORTS = { shape: 'n', connector: 'e', loop: 'o', sankey: 'k', layer: 'l', view: 'v', diagram: 'd' } as const
export type PrintSort = keyof typeof PRINT_SORTS

/** The prints of the things of one diagram, each under its letter, a colon and its id. */
export type Prints = ReadonlyMap<string, string>

/** The one entry of a diagram itself: its name. */
export const NAME_ENTRY = `${PRINT_SORTS.diagram}:name`

export const printKey = (sort: PrintSort, id: ID): string => `${PRINT_SORTS[sort]}:${id}`

/** The id of the thing that an entry is of. */
export const idOfKey = (key: string): ID => key.slice(2)

/** How many characters of the hash of a thing its entry keeps. */
export const PRINT_LENGTH = 8

const ENTRY = new RegExp(`^([${Object.values(PRINT_SORTS).join('')}]:[A-Za-z0-9_.:-]{1,80})=([0-9a-f]{${PRINT_LENGTH}})$`)

/** The most entries that one diagram can need: more is no print of a diagram that a file holds. */
const MOST_ENTRIES = LIMITS.nodes + LIMITS.edges + LIMITS.loopsInAll + LIMITS.layers + LIMITS.views + 1_000

/** The longest text that so many entries make. */
const LONGEST_PRINT = MOST_ENTRIES * (2 + 80 + 1 + PRINT_LENGTH + 1)

/** The entries that a print says; undefined for a text that is none. */
export function readPrint(text: unknown): Prints | undefined {
  if (typeof text !== 'string' || text.length > LONGEST_PRINT) return undefined
  const prints = new Map<string, string>()
  if (text === '') return prints
  for (const entry of text.split(' ')) {
    const read = ENTRY.exec(entry)
    if (!read || prints.has(read[1]) || prints.size === MOST_ENTRIES) return undefined
    prints.set(read[1], read[2])
  }
  return prints
}

export const writePrint = (prints: Prints): string => [...prints].map(([key, print]) => `${key}=${print}`).join(' ')

/** What nobody sees in a name, and what turns the letters around it. */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/u

/** True for the id of a diagram of the workspace, as a link of a Diagram shape finds one: no path, no address, no file name. */
export function isOriginalId(value: unknown): value is string {
  if (typeof value !== 'string' || value.startsWith('.') || value.includes('/') || value.includes('\\') || UNSEEN.test(value)) return false
  const place = placeOfLink(value)
  return place.kind === 'file' && (place.id ?? place.file) === value
}
