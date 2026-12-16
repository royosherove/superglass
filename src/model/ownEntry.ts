import type { ID, SubDiagram } from './types'

/**
 * What a table of a drawing holds under a name, by the table's own entries alone. A name may be any word, so a word
 * that every object answers to is the name of nothing; a table that is not there holds nothing, and a name that is
 * no text is the name of nothing.
 */
export const ownEntry = <T>(table: Readonly<Record<string, T>> | undefined, name: ID | null | undefined): T | undefined =>
  table && typeof name === 'string' && Object.hasOwn(table, name) ? table[name] : undefined

/** A diagram of a drawing by its id. */
export const diagramIn: (diagrams: Readonly<Record<ID, SubDiagram>> | undefined, id: ID | null | undefined) => SubDiagram | undefined = ownEntry
