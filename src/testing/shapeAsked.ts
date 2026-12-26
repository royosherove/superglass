import { findConcepts } from '../api/catalogue'
import { findConcept } from '../api/conceptNamed'
import { conceptById } from '../model/defaults'
import { awsForLibrary, searchWithAws } from '../ui/rail/aws'
import type { AwsEntry } from '../ui/rail/aws'
import { libraryEntries } from '../ui/rail/library'
import type { LibraryEntry } from '../ui/rail/library'

/**
 * What a typing leads to by each door that finds a shape outside the list of commands: the Library, the search
 * of the catalogue that an agent asks, and a name in an operation: the shape that the name is taken as, or the
 * first of the shapes that its refusal suggests. The answers are of the model as this file loaded it: a test that
 * reads the modules anew, with a draft laid in the folders, loads this file a second time and asks both.
 */

/** A shape that a typing leads to. */
export interface Led {
  id: string
  name: string
}

/** The doors, each with the words that say it in a line. */
export const DOORS = {
  library: 'in the Library',
  search: 'in the search of an agent',
  operation: 'for a name in an operation, taken or suggested first',
} as const

export type Door = keyof typeof DOORS

/** What one typing leads to by each door; nothing where it leads to no shape. */
export type Asked = Record<Door, Led | undefined>

/** The file loaded once, with what it answers. */
export type Asks = Pick<typeof import('./shapeAsked'), 'askedOf' | 'listedFor'>

export const called = (shape: Led): string => `${shape.name} (${shape.id})`

/** How many shapes a row of the labels that a search lists holds. */
const LISTED_MOST = 3

class Refused extends Error {}

function refuse(message: string): never {
  throw new Refused(message)
}

/** What an operation makes of a name: the shape it is taken as, or the first shape that its refusal suggests. */
function inAnOperation(written: string): Led | undefined {
  try {
    return findConcept(refuse, written)
  } catch (error) {
    if (!(error instanceof Refused)) throw error
    const first = /Did you mean "([^"]+)"/.exec(error.message)?.[1]
    return first === undefined ? undefined : { id: first, name: conceptById(first)?.name ?? first }
  }
}

// The rows of the Library, made once: a typing is asked of the same rows as the typing before it.
let shelf: { catalogue: LibraryEntry[]; aws: AwsEntry[] } | undefined

/** What a typing leads to by each door. */
export function askedOf(typed: string): Asked {
  shelf ??= { catalogue: libraryEntries(), aws: awsForLibrary() }
  const found = searchWithAws(shelf.catalogue, shelf.aws, typed)
  return { library: found.best >= 0 ? found.entries[found.best] : undefined, search: findConcepts(typed).at(0), operation: inAnOperation(typed) }
}

/** The ids of the shapes that a search of the catalogue lists first for a typing. */
export function listedFor(typed: string): string[] {
  return findConcepts(typed).slice(0, LISTED_MOST).map((concept) => concept.id)
}
