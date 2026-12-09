/**
 * The examples the kind `view` ships: every `*.superglass-ext.json` of this folder, each under the name its file
 * says. Loaded when an example is asked for (the kind's row names this file by a loader, ../kind.ts), never with
 * the first download: a person who adds nothing downloads neither this list nor a file of it.
 */

/** The files, by their path in this folder: each is read when the examples are asked for, never before. */
const FILES = import.meta.glob('./*.superglass-ext.json', { import: 'default' }) as Record<string, () => Promise<unknown>>

/** The name an example is offered under: the `name` its file says, else the file's own name. */
function nameOf(extension: unknown, path: string): string {
  const name = typeof extension === 'object' && extension !== null && Object.hasOwn(extension, 'name') ? (extension as { name?: unknown }).name : undefined
  return typeof name === 'string' && name.trim() !== '' ? name.trim() : path.replace(/^.*\//, '').replace(/\.superglass-ext\.json$/, '')
}

/** Every example, in the order of the files' names. */
export async function viewExamples(): Promise<{ name: string; extension: unknown }[]> {
  const out: { name: string; extension: unknown }[] = []
  for (const path of Object.keys(FILES).sort()) {
    const extension = await FILES[path]()
    out.push({ name: nameOf(extension, path), extension })
  }
  return out
}
