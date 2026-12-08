import type { ScaffoldFile } from '../types'

/** A file as the maker holds it until the list is whole: with what the README's table says it holds. */
export interface Made extends ScaffoldFile {
  holds: string
}
