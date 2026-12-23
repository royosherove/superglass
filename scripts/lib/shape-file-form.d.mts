/** A shape as the writer reads it: the words of its file. */
export interface ShapeWritten {
  readonly id: string
  readonly name: string
  readonly group: string
  readonly kind: string
  readonly label?: string
  readonly hint?: string
  readonly plain?: boolean
  readonly like?: string
  readonly glyph?: string
  readonly style?: object
  readonly size?: object
  readonly sim?: object
  readonly words?: string
  readonly run?: object
  readonly aws?: object
}

/** A pack as the writer reads it: its shapes and the order that the file of each says. */
export interface PackWritten {
  readonly id: string
  readonly brings: readonly string[]
  readonly shapes: readonly { readonly id: string }[]
  readonly orders: ReadonlyMap<string, number>
}

/** What a standing file says of the shape that it is like: `like` as written, and which of the lent words it says itself. */
export interface LikeSaid {
  readonly like: unknown
  readonly says: readonly string[]
}

/** The properties of an object inside a shape's file, in the order they are written. */
export const INSIDE: Readonly<Record<'style' | 'size' | 'sim' | 'aws', readonly string[]>>

/** What the text of a standing shape's file says of the shape that it is like; undefined for no file and for a file that says no `like`. */
export function likeSaid(text: string | undefined): LikeSaid | undefined

/**
 * The text of a shape's file. `standing` is what its standing file says of the shape that it is like: the words
 * that the shape only borrows from that one are then left out, and `like` is written as the file says it.
 */
export function fileOf(shape: ShapeWritten, order: number | undefined, standing?: LikeSaid): string

/**
 * Every file that the shapes are kept in, each with its place under builtin/ (with "/" between its folders) and
 * its text, in the order of the shapes. `standing` answers the text of the file that stands at such a place.
 */
export function shapeFiles(
  app: { readonly shapes: readonly ShapeWritten[]; readonly groups: readonly string[]; readonly packs: readonly PackWritten[] },
  standing: (file: string) => string | undefined,
): { file: string; text: string }[]
