import { fileNameParts } from '../model/fileEnds'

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
