import { drawio } from './drawio/format'
import type { ImportFormat } from './format'
import { mermaid } from './mermaid/format'
import { dot } from './dot/format'
import { plantuml } from './plantuml/format'
import { d2 } from './d2/format'
import { definition } from './definition/format'
import { excalidraw } from './excalidraw/format'
import { gliffy } from './gliffy/format'
import { markdown } from './markdown/format'

/** Every format whose files open as a diagram: those of other diagram tools, and last the app's own file of a factory's definition. A format adds its import above and its word here. */
export const FORMATS = [drawio, mermaid, dot, plantuml, d2, excalidraw, gliffy, markdown, definition] as const satisfies readonly ImportFormat[]

/** The word of a row of the list: a union of the words as they are written. */
export type ImportWord = (typeof FORMATS)[number]['word']

const BY_WORD: ReadonlyMap<string, ImportFormat> = new Map(FORMATS.map((row) => [row.word, row]))

/** Whether what a file was told is a format of the list. */
export const isImport = (told: string): told is ImportWord => BY_WORD.has(told)

/** The row of a word. */
export const formatOf = (word: ImportWord): ImportFormat => BY_WORD.get(word) as ImportFormat

/**
 * The row whose ending a name in lower case ends in: an ending that Open offers for the format, or one that
 * tells it besides. An ending that is offered and tells nothing finds no row. Whether the name tells the format
 * is the row's `nameTells`.
 */
export const byEnding = (lowerName: string): ImportFormat | undefined =>
  FORMATS.find((row: ImportFormat) => [...row.endings, ...(row.toldAlso ?? [])].some((ending) => lowerName.endsWith(ending)))
