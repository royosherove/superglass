import { fileNameParts } from '../model/fileEnds'
import { EXTENSION_SUFFIX, SAID, isExtensionId, tooLongToRead } from './format'

/**
 * The examples a kind ships, read from a folder of `*.superglass-ext.json`: each under the name its file says, in
 * the order of the files' names. One way for every kind, so that File, Extensions names them all alike.
 *
 * `files` is what `import.meta.glob('./*.superglass-ext.json', { import: 'default' })` answers in the kind's own
 * `examples/index.ts`, which the kind's row names by a loader: neither the list nor a file of it is in the first
 * download, and each file is read when the examples are asked for.
 */

/** The name an example is offered under: the `name` its file says, else the file's own name. */
function nameOf(extension: unknown, path: string): string {
  const name = typeof extension === 'object' && extension !== null && Object.hasOwn(extension, 'name') ? (extension as { name?: unknown }).name : undefined
  if (typeof name === 'string' && name.trim() !== '') return name.trim()
  const file = path.replace(/^.*\//, '')
  return fileNameParts('extension', file)?.stem ?? file
}

export async function examplesIn(files: Readonly<Record<string, () => Promise<unknown>>>): Promise<{ name: string; extension: unknown }[]> {
  const out: { name: string; extension: unknown }[] = []
  for (const path of Object.keys(files).sort()) {
    const extension = await files[path]()
    out.push({ name: nameOf(extension, path), extension })
  }
  return out
}

/** An example as a file that a person keeps, changes and adds: the name of the file and its text. */
export interface ExampleFile {
  fileName: string
  text: string
}

/**
 * One copy of an example as plain data, written as JSON and read back: it holds no getter and nothing shared
 * with the kind that answered it, so whatever is read from it is read the same every time. Null where the
 * example cannot be written so or is not one object.
 */
function plainCopy(extension: unknown): Record<string, unknown> | null {
  let copy: unknown
  try {
    copy = JSON.parse(JSON.stringify(extension))
  } catch {
    return null
  }
  return typeof copy === 'object' && copy !== null && !Array.isArray(copy) ? (copy as Record<string, unknown>) : null
}

/**
 * The file of an example: named by its id and the ending of an extension, and holding what an extension says of
 * itself with two spaces and a last line break. The stamps are left to whoever keeps the added file. Null where
 * the id is no id of an extension or the text is longer than the door reads: the name of a file is never made
 * of another word of an example.
 */
export function exampleFile(example: { extension: unknown }): ExampleFile | null {
  const copy = plainCopy(example.extension)
  if (copy === null) return null
  const id = Object.hasOwn(copy, 'id') ? copy.id : undefined
  if (!isExtensionId(id)) return null
  const said = Object.fromEntries(SAID.filter((key) => Object.hasOwn(copy, key)).map((key) => [key, copy[key]]))
  const text = `${JSON.stringify(said, null, 2)}\n`
  return tooLongToRead(text.length) === null ? { fileName: `${id}${EXTENSION_SUFFIX}`, text } : null
}
