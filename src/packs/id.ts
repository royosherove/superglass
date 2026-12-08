/**
 * The id of a shape that a pack a person copied into a workspace brings: `x-`, the pack's folder's name, one
 * dot, the name of the shape's file. `x-hello.router` is the shape `shapes/router.json` of the pack `hello`.
 *
 * - It is no id of the app's own: none of those holds a dot, and an extension's id (`x-…`) holds none either.
 * - It is no other pack's: neither half can hold a dot, so the one dot parts them, and a folder holds a name once.
 * - It is no path: it holds no slash and never two dots, and nothing joins it into one. A pack's folder and a
 *   shape's file are asked of the server by their own names, which it looks up among the names it listed.
 *
 * A drawing keeps this id, so a shape is found again whenever its pack is there, on any computer where the
 * folder has the same name. A file of its own that loads nothing: the model, the server and the page all ask it.
 */

/** A pack's folder's name that can stand in an id: lower-case letters, digits and hyphens, 30 at the most. */
const FOLDER = /^[a-z0-9][a-z0-9-]{0,29}$/
/** A shape's file's name without ".json", as the reader of a shape's file takes it: 80 at the most. */
const FILE = /^[a-z0-9][a-z0-9-]{0,79}$/
const COPIED_SHAPE = /^x-([a-z0-9][a-z0-9-]{0,29})\.[a-z0-9][a-z0-9-]{0,79}$/

/** Whether a pack's folder has a name under which a drawing can keep its shapes. */
export function canNameShapes(folder: string): boolean {
  return FOLDER.test(folder)
}

/** The id of a pack's shape; null where the folder's name or the file's cannot stand in one. */
export function copiedShapeId(folder: string, file: string): string | null {
  return FOLDER.test(folder) && FILE.test(file) ? `x-${folder}.${file}` : null
}

export function isCopiedShapeId(value: string | undefined): boolean {
  return value !== undefined && COPIED_SHAPE.test(value)
}

/** The folder's name of the pack a shape of this id comes from; null for any other id. */
export function packOfCopiedShape(id: string): string | null {
  return COPIED_SHAPE.exec(id)?.[1] ?? null
}
